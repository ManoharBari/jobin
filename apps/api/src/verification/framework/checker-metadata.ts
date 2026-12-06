import type { Checker, ExtractedJob } from '@jobin/shared';

export interface VerificationChecker extends Checker {
  readonly cacheTtlMs?: number;
  readonly retryCount?: number;
  getCacheKey?(job: ExtractedJob): string | null;
}

export const CACHE_TTLS = {
  WHOIS_RDAP: 24 * 60 * 60 * 1000, // 24 hours
  COMPANY_LOOKUP: 7 * 24 * 60 * 60 * 1000, // 7 days
  DNS_AUTH: 60 * 60 * 1000, // 1 hour
  REPUTATION: 6 * 60 * 60 * 1000, // 6 hours
  SSL: 12 * 60 * 60 * 1000, // 12 hours
} as const;
