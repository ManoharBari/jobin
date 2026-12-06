import { Injectable } from '@nestjs/common';
import { SsrfGuard, type SafeFetchResult } from '../../ingestion/ssrf.guard';

@Injectable()
export class SafeHttpClient {
  private readonly userAgent =
    process.env.INGEST_USER_AGENT || 'JobinVerifier/1.0 (+https://jobin.local/bot)';

  constructor(private readonly ssrfGuard: SsrfGuard) {}

  async get(
    url: string,
    options?: {
      timeoutMs?: number;
      maxBytes?: number;
      allowedContentTypes?: string[];
    },
  ): Promise<SafeFetchResult> {
    return this.ssrfGuard.safeFetch(url, {
      timeoutMs: options?.timeoutMs ?? 6000,
      maxBytes: options?.maxBytes ?? 512 * 1024,
      maxRedirects: 2,
      userAgent: this.userAgent,
      allowedContentTypes: options?.allowedContentTypes ?? [
        'application/json',
        'application/rdap+json',
        'text/html',
        'application/xhtml+xml',
        'text/plain',
      ],
    });
  }

  async postJson<TResponse = unknown>(
    url: string,
    body: unknown,
    options?: { timeoutMs?: number; headers?: Record<string, string> },
  ): Promise<{ statusCode: number; data: TResponse | null }> {
    await this.ssrfGuard.resolveAndValidate(url);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? 6000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': this.userAgent,
          ...(options?.headers ?? {}),
        },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: controller.signal,
      });
      const data = res.ok ? ((await res.json()) as TResponse) : null;
      return { statusCode: res.status, data };
    } finally {
      clearTimeout(timeout);
    }
  }
}
