import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import type { IngestedContent } from '@jobin/shared';
import { SsrfBlockedError, SsrfGuard } from './ssrf.guard';
import { FileParserService } from './file-parser.service';

const LOGIN_WALL_PATTERNS = [
  /sign in to view/i,
  /log in to continue/i,
  /please log in/i,
  /join now to see/i,
  /verify you are human/i,
  /access denied/i,
  /enable javascript and cookies/i,
];

const MAX_STORED_HTML_CHARS = 250_000;

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    private readonly ssrfGuard: SsrfGuard,
    private readonly fileParser: FileParserService,
  ) {}

  ingestText(rawText: string): IngestedContent {
    return {
      normalizedText: this.fileParser.normalizeText(rawText),
      finalUrl: null,
      pageTitle: null,
      fetchedHtml: null,
      ingestNotice: null,
    };
  }

  async ingestFile(file: Express.Multer.File): Promise<IngestedContent> {
    const parsed = await this.fileParser.parseFile(file);
    return {
      normalizedText: parsed.normalizedText,
      finalUrl: null,
      pageTitle: parsed.pageTitle,
      fetchedHtml: null,
      ingestNotice: parsed.notice,
    };
  }

  async ingestUrl(rawUrl: string): Promise<IngestedContent> {
    // 1. Validate URL syntax and SSRF safety upfront
    await this.ssrfGuard.resolveAndValidate(rawUrl);

    // 2. Check robots.txt politely (best-effort, never blocks if robots.txt is missing)
    const robotsBlocked = await this.isBlockedByRobots(rawUrl);
    if (robotsBlocked) {
      return {
        normalizedText: '',
        finalUrl: rawUrl,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice:
          'This website disallows automated fetching in robots.txt. Please paste the job text instead.',
      };
    }

    // 3. Safe fetch with pinned DNS, redirect cap, size cap, timeout
    let fetched;
    try {
      fetched = await this.ssrfGuard.safeFetch(rawUrl);
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        throw err;
      }
      this.logger.warn(`URL fetch failed for ${rawUrl}: ${(err as Error).message}`);
      return {
        normalizedText: '',
        finalUrl: rawUrl,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice:
          'Unable to reach this page automatically. Please paste the job text instead.',
      };
    }

    if (fetched.statusCode === 401 || fetched.statusCode === 403 || fetched.statusCode === 429) {
      return {
        normalizedText: '',
        finalUrl: fetched.finalUrl,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice:
          'This page appears to require login or blocks automated access. Please paste the job text instead.',
      };
    }

    if (fetched.statusCode < 200 || fetched.statusCode >= 400) {
      return {
        normalizedText: '',
        finalUrl: fetched.finalUrl,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice: `Page returned HTTP ${fetched.statusCode}. Please paste the job text instead.`,
      };
    }

    if (fetched.contentType === 'text/plain') {
      return {
        normalizedText: this.fileParser.normalizeText(fetched.body),
        finalUrl: fetched.finalUrl,
        pageTitle: null,
        fetchedHtml: null,
        ingestNotice: null,
      };
    }

    const $ = cheerio.load(fetched.body);
    const pageTitle = $('title').first().text().trim() || null;

    // Remove non-content elements before extracting readable text
    $('script, style, noscript, svg, iframe').remove();
    const bodyText = this.fileParser.normalizeText($('body').text() || $.text());

    const isLoginWalled =
      bodyText.length < 150 ||
      LOGIN_WALL_PATTERNS.some((pattern) => pattern.test(bodyText) || (pageTitle && pattern.test(pageTitle)));

    if (isLoginWalled && bodyText.length < 400) {
      return {
        normalizedText: bodyText,
        finalUrl: fetched.finalUrl,
        pageTitle,
        fetchedHtml: fetched.body.slice(0, MAX_STORED_HTML_CHARS),
        ingestNotice:
          'This page appears to require login or returned minimal job content. Please paste the job text instead.',
      };
    }

    return {
      normalizedText: bodyText,
      finalUrl: fetched.finalUrl,
      pageTitle,
      fetchedHtml: fetched.body.slice(0, MAX_STORED_HTML_CHARS),
      ingestNotice: null,
    };
  }

  private async isBlockedByRobots(rawUrl: string): Promise<boolean> {
    try {
      const parsed = new URL(rawUrl);
      const robotsUrl = `${parsed.protocol}//${parsed.host}/robots.txt`;
      const res = await this.ssrfGuard.safeFetch(robotsUrl, {
        timeoutMs: 3000,
        maxBytes: 64 * 1024,
        maxRedirects: 1,
        allowedContentTypes: ['text/plain'],
      });
      if (res.statusCode !== 200) return false;

      const lines = res.body.split(/\r?\n/);
      let inRelevantGroup = false;
      for (const rawLine of lines) {
        const line = rawLine.split('#')[0]?.trim() ?? '';
        if (!line) continue;
        const [field, ...rest] = line.split(':');
        const key = (field ?? '').trim().toLowerCase();
        const value = rest.join(':').trim();

        if (key === 'user-agent') {
          inRelevantGroup = value === '*' || value.toLowerCase().includes('jobinverifier');
        } else if (inRelevantGroup && key === 'disallow' && value === '/') {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }
}
