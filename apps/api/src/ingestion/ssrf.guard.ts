import { Inject, Injectable, Optional } from '@nestjs/common';
import * as dns from 'node:dns/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';

export const SSRF_DNS_RESOLVER = Symbol('SSRF_DNS_RESOLVER');

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

export interface DnsLookupEntry {
  address: string;
  family: number;
}

export type DnsResolverFn = (hostname: string) => Promise<DnsLookupEntry[]>;

export interface SafeFetchResult {
  finalUrl: string;
  statusCode: number;
  contentType: string;
  body: string;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  allowedContentTypes?: string[];
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'instance-data',
]);

const DEFAULT_ALLOWED_CONTENT_TYPES = ['text/html', 'application/xhtml+xml', 'text/plain'];

@Injectable()
export class SsrfGuard {
  private readonly resolver: DnsResolverFn;

  constructor(
    @Optional()
    @Inject(SSRF_DNS_RESOLVER)
    resolver?: DnsResolverFn,
  ) {
    this.resolver =
      resolver ??
      (async (hostname: string) => {
        const results = await dns.lookup(hostname, { all: true, verbatim: true });
        return results.map((r) => ({ address: r.address, family: r.family }));
      });
  }

  validateUrlSyntax(rawUrl: string): URL {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new SsrfBlockedError('Invalid URL syntax');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new SsrfBlockedError(`Unsupported URL protocol: ${parsed.protocol}`);
    }

    if (parsed.username || parsed.password) {
      throw new SsrfBlockedError('Credentials in URL are not allowed');
    }

    if (!parsed.hostname) {
      throw new SsrfBlockedError('URL hostname is missing');
    }

    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
      throw new SsrfBlockedError(`Non-standard port ${parsed.port} is not allowed`);
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      throw new SsrfBlockedError(`Blocked internal hostname: ${hostname}`);
    }

    return parsed;
  }

  isPrivateOrReservedIp(ip: string): boolean {
    const normalized = ip.trim().toLowerCase();
    const version = net.isIP(normalized);
    if (version === 0) return true;

    if (version === 4) {
      return this.isPrivateIpv4(normalized);
    }
    return this.isPrivateIpv6(normalized);
  }

  private isPrivateIpv4(ip: string): boolean {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = parts as [number, number, number, number];

    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
    if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
    if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved

    return false;
  }

  private isPrivateIpv6(ip: string): boolean {
    const clean = ip.split('%')[0] ?? ip;
    if (clean === '::' || clean === '::1' || clean === '0:0:0:0:0:0:0:1' || clean === '0:0:0:0:0:0:0:0') {
      return true;
    }

    // Handle IPv4-mapped IPv6 (e.g. ::ffff:169.254.169.254 or ::ffff:127.0.0.1)
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) {
        return this.isPrivateIpv4(mapped);
      }
      // Hex form e.g. ::ffff:7f00:1 or ::ffff:a9fe:a9fe
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0] ?? '', 16);
        const lo = parseInt(hexParts[1] ?? '', 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return this.isPrivateIpv4(ipv4);
        }
      }
      return true;
    }

    // Expand or inspect first hextet
    const firstSegment = clean.split(':')[0] ?? '';
    const firstHextet = parseInt(firstSegment || '0', 16);
    if (!Number.isNaN(firstHextet)) {
      if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
      if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
      if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    }

    if (clean.startsWith('2001:db8:') || clean.startsWith('100::')) {
      return true;
    }

    return false;
  }

  async resolveAndValidate(rawUrl: string): Promise<{ url: URL; pinnedIp: DnsLookupEntry }> {
    const url = this.validateUrlSyntax(rawUrl);
    const hostname = url.hostname.replace(/^\[|\]$/g, '');

    if (net.isIP(hostname) !== 0) {
      if (this.isPrivateOrReservedIp(hostname)) {
        throw new SsrfBlockedError(`Blocked private/reserved IP address: ${hostname}`);
      }
      return {
        url,
        pinnedIp: { address: hostname, family: net.isIPv6(hostname) ? 6 : 4 },
      };
    }

    let records: DnsLookupEntry[];
    try {
      records = await this.resolver(hostname);
    } catch {
      throw new SsrfBlockedError(`DNS resolution failed for hostname: ${hostname}`);
    }

    if (!records || records.length === 0) {
      throw new SsrfBlockedError(`No DNS records found for hostname: ${hostname}`);
    }

    for (const record of records) {
      if (this.isPrivateOrReservedIp(record.address)) {
        throw new SsrfBlockedError(
          `Blocked DNS resolution to private/reserved IP (${record.address}) for ${hostname}`,
        );
      }
    }

    const first = records[0]!;
    return { url, pinnedIp: first };
  }

  async safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
    const timeoutMs = options.timeoutMs ?? Number(process.env.INGEST_TIMEOUT_MS || 10_000);
    const maxBytes = options.maxBytes ?? Number(process.env.INGEST_MAX_BYTES || 2 * 1024 * 1024);
    const maxRedirects = options.maxRedirects ?? Number(process.env.INGEST_MAX_REDIRECTS || 3);
    const userAgent =
      options.userAgent ?? process.env.INGEST_USER_AGENT ?? 'JobinVerifier/1.0 (+https://jobin.local/bot)';
    const allowedContentTypes = options.allowedContentTypes ?? DEFAULT_ALLOWED_CONTENT_TYPES;

    let currentUrl = rawUrl;
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const { url, pinnedIp } = await this.resolveAndValidate(currentUrl);
      const response = await this.performPinnedRequest(url, pinnedIp, {
        timeoutMs,
        maxBytes,
        userAgent,
      });

      if (
        response.statusCode >= 300 &&
        response.statusCode < 400 &&
        response.locationHeader
      ) {
        if (hop === maxRedirects) {
          throw new SsrfBlockedError(`Exceeded maximum redirects (${maxRedirects})`);
        }
        currentUrl = new URL(response.locationHeader, url.toString()).toString();
        continue;
      }

      const baseContentType = (response.contentType.split(';')[0] ?? '').trim().toLowerCase();
      if (
        response.statusCode >= 200 &&
        response.statusCode < 300 &&
        baseContentType &&
        !allowedContentTypes.includes(baseContentType)
      ) {
        throw new SsrfBlockedError(`Unsupported content type: ${baseContentType}`);
      }

      return {
        finalUrl: url.toString(),
        statusCode: response.statusCode,
        contentType: baseContentType,
        body: response.body,
      };
    }

    throw new SsrfBlockedError('Redirect loop detected');
  }

  private performPinnedRequest(
    url: URL,
    pinnedIp: DnsLookupEntry,
    opts: { timeoutMs: number; maxBytes: number; userAgent: string },
  ): Promise<{
    statusCode: number;
    contentType: string;
    locationHeader?: string;
    body: string;
  }> {
    return new Promise((resolve, reject) => {
      const client = url.protocol === 'https:' ? https : http;
      const req = client.request(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port || (url.protocol === 'https:' ? 443 : 80),
          path: `${url.pathname}${url.search}`,
          method: 'GET',
          headers: {
            'User-Agent': opts.userAgent,
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          timeout: opts.timeoutMs,
          // Pin DNS lookup to the pre-validated IP to prevent DNS-rebinding TOCTOU
          lookup: (_hostname, _options, callback) => {
            callback(null, pinnedIp.address, pinnedIp.family);
          },
        },
        (res) => {
          const statusCode = res.statusCode ?? 0;
          const contentType = String(res.headers['content-type'] ?? '');
          const locationHeader =
            typeof res.headers.location === 'string' ? res.headers.location : undefined;

          if (statusCode >= 300 && statusCode < 400 && locationHeader) {
            res.resume();
            resolve({ statusCode, contentType, locationHeader, body: '' });
            return;
          }

          const chunks: Buffer[] = [];
          let receivedBytes = 0;

          res.on('data', (chunk: Buffer) => {
            receivedBytes += chunk.length;
            if (receivedBytes > opts.maxBytes) {
              req.destroy(new SsrfBlockedError(`Response exceeded max size of ${opts.maxBytes} bytes`));
              return;
            }
            chunks.push(chunk);
          });

          res.on('end', () => {
            resolve({
              statusCode,
              contentType,
              locationHeader,
              body: Buffer.concat(chunks).toString('utf-8'),
            });
          });

          res.on('error', (err) => reject(err));
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Request timed out after ${opts.timeoutMs}ms`));
      });
      req.on('error', (err) => reject(err));
      req.end();
    });
  }
}
