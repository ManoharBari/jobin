import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { FileParserService } from '../src/ingestion/file-parser.service';
import { SsrfGuard } from '../src/ingestion/ssrf.guard';
import { SubmissionsService } from '../src/submissions/submissions.service';

describe('SubmissionsService & FileParserService', () => {
  let prismaMock: any;
  let ssrfGuard: SsrfGuard;
  let ingestionMock: any;
  let pipelineMock: any;
  let submissionsService: SubmissionsService;

  beforeEach(() => {
    prismaMock = {
      submission: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: '22222222-2222-2222-2222-222222222222',
          userId: data.userId,
          inputType: data.inputType,
          status: data.status,
          stageProgress: data.stageProgress,
          ingestNotice: data.ingestNotice ?? null,
          failureReason: null,
          createdAt: new Date('2026-12-06T00:00:00.000Z'),
        })),
      },
    };
    ssrfGuard = new SsrfGuard(async () => [{ address: '93.184.216.34', family: 4 }]);
    ingestionMock = {
      ingestText: vi.fn().mockReturnValue({
        normalizedText: 'Senior Engineer at Example Corp',
        finalUrl: null,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice: null,
      }),
      ingestFile: vi.fn(),
    };
    pipelineMock = {
      enqueue: vi.fn().mockResolvedValue(undefined),
    };
    const supabaseMock: any = {
      uploadFile: vi.fn().mockResolvedValue('submissions/id/file.pdf'),
    };

    submissionsService = new SubmissionsService(
      prismaMock,
      ssrfGuard,
      ingestionMock,
      pipelineMock,
      supabaseMock,
    );
  });

  it('rejects malicious SSRF URL http://169.254.169.254 on submission', async () => {
    await expect(
      submissionsService.createSubmission({
        user: null,
        guestIpHash: 'hash-1',
        body: { url: 'http://169.254.169.254/latest/meta-data/' },
      }),
    ).rejects.toThrow(BadRequestException);

    expect(pipelineMock.enqueue).not.toHaveBeenCalled();
  });

  it('validates text submission length and enqueues pipeline job', async () => {
    await expect(
      submissionsService.createSubmission({
        user: null,
        guestIpHash: 'hash-1',
        body: { text: 'too short' },
      }),
    ).rejects.toThrow(BadRequestException);

    const created = await submissionsService.createSubmission({
      user: { id: 'user-1', email: 'u@example.com', role: 'user' },
      guestIpHash: 'hash-1',
      body: { text: 'Senior Backend Engineer at Example Corp. Salary $150k. Apply at careers@example.com.' },
    });

    expect(created.status).toBe('queued');
    expect(created.inputType).toBe('text');
    expect(pipelineMock.enqueue).toHaveBeenCalledWith('22222222-2222-2222-2222-222222222222');
  });

  it('enforces guest IP submission rate limit', async () => {
    prismaMock.submission.count.mockResolvedValue(5);

    try {
      await submissionsService.createSubmission({
        user: null,
        guestIpHash: 'hash-1',
        body: { text: 'Senior Backend Engineer at Example Corp. Salary $150k.' },
      });
      expect.fail('Expected rate limit exception');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
  });

  it('validates file magic bytes and max size', () => {
    const parser = new FileParserService();

    expect(() =>
      parser.validateFile({
        originalname: 'fake.pdf',
        mimetype: 'application/pdf',
        size: 100,
        buffer: Buffer.from('not-a-pdf-header'),
      } as Express.Multer.File),
    ).toThrow(BadRequestException);

    expect(() =>
      parser.validateFile({
        originalname: 'huge.pdf',
        mimetype: 'application/pdf',
        size: 6 * 1024 * 1024,
        buffer: Buffer.from('%PDF-1.4'),
      } as Express.Multer.File),
    ).toThrow(BadRequestException);

    expect(
      parser.validateFile({
        originalname: 'valid.pdf',
        mimetype: 'application/pdf',
        size: 100,
        buffer: Buffer.from('%PDF-1.4 sample'),
      } as Express.Multer.File),
    ).toBe('application/pdf');
  });
});
