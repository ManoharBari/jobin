import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_FILE_UPLOAD_BYTES,
  type AllowedUploadMimeType,
} from '@jobin/shared';
import * as mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { createWorker } from 'tesseract.js';

const MAX_PDF_PAGES = 20;
const OCR_TIMEOUT_MS = 20_000;

export interface ParsedFileResult {
  normalizedText: string;
  pageTitle: string | null;
  notice: string | null;
}

@Injectable()
export class FileParserService {
  validateFile(file: Express.Multer.File): AllowedUploadMimeType {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('Uploaded file is empty');
    }

    if (file.size > MAX_FILE_UPLOAD_BYTES) {
      throw new BadRequestException(
        `File exceeds maximum size of ${MAX_FILE_UPLOAD_BYTES / (1024 * 1024)} MB`,
      );
    }

    if (!ALLOWED_UPLOAD_MIME_TYPES.includes(file.mimetype as AllowedUploadMimeType)) {
      throw new BadRequestException(
        'Unsupported file type. Allowed types: PDF, DOCX, PNG, JPG',
      );
    }

    const mime = file.mimetype as AllowedUploadMimeType;
    if (!this.matchesMagicBytes(file.buffer, mime)) {
      throw new BadRequestException('File contents do not match the declared file type');
    }

    return mime;
  }

  private matchesMagicBytes(buf: Buffer, mime: AllowedUploadMimeType): boolean {
    if (buf.length < 4) return false;
    switch (mime) {
      case 'application/pdf':
        return buf.subarray(0, 5).toString('ascii') === '%PDF-';
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
      case 'image/png':
        return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      case 'image/jpeg':
        return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      default:
        return false;
    }
  }

  async parseFile(file: Express.Multer.File): Promise<ParsedFileResult> {
    const mime = this.validateFile(file);

    let rawText = '';
    let notice: string | null = null;

    if (mime === 'application/pdf') {
      const parsed = await pdfParse(file.buffer, { max: MAX_PDF_PAGES });
      rawText = parsed.text || '';
      if (parsed.numpages > MAX_PDF_PAGES) {
        notice = `PDF had ${parsed.numpages} pages; only the first ${MAX_PDF_PAGES} pages were processed.`;
      }
    } else if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      rawText = result.value || '';
    } else {
      rawText = await this.runOcrWithTimeout(file.buffer);
    }

    const normalizedText = this.normalizeText(rawText);
    if (!normalizedText) {
      notice =
        'No readable text could be extracted from the uploaded file. Please paste the job text instead.';
    }

    return {
      normalizedText,
      pageTitle: file.originalname || null,
      notice,
    };
  }

  private async runOcrWithTimeout(buffer: Buffer): Promise<string> {
    const worker = await createWorker('eng');
    try {
      const ocrPromise = worker.recognize(buffer).then((res) => res.data.text || '');
      const timeoutPromise = new Promise<string>((_, reject) => {
        setTimeout(() => reject(new Error('Image OCR timed out')), OCR_TIMEOUT_MS);
      });
      return await Promise.race([ocrPromise, timeoutPromise]);
    } finally {
      await worker.terminate();
    }
  }

  normalizeText(text: string): string {
    return text
      .replace(/\r\n/g, '\n')
      .replace(/[\t\f\v]+/g, ' ')
      .replace(/[ ]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 50_000);
  }
}
