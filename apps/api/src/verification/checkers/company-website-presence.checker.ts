import { Injectable } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';
import { SafeHttpClient } from '../framework/safe-http.client';
import {
  extractDomainFromEmail,
  extractDomainFromUrl,
  FREE_EMAIL_PROVIDERS,
  KNOWN_BRAND_DOMAINS,
} from '../utils/domain.util';

@Injectable()
export class CompanyWebsitePresenceChecker implements VerificationChecker {
  readonly name = 'company-website-presence-checker';
  readonly category = 'company' as const;
  readonly cacheTtlMs = CACHE_TTLS.COMPANY_LOOKUP;

  constructor(private readonly http: SafeHttpClient) {}

  getCacheKey(job: ExtractedJob): string | null {
    return extractDomainFromUrl(job.website);
  }

  async run(job: ExtractedJob): Promise<CheckResult> {
    const companyLower = (job.company ?? '').toLowerCase();
    const websiteDomain = extractDomainFromUrl(job.website);
    const emailDomain = extractDomainFromEmail(job.email);

    // Brand impersonation check: claims a major brand name while using unrelated/personal email or domain
    if (companyLower) {
      for (const brandDomain of KNOWN_BRAND_DOMAINS) {
        const brandName = brandDomain.split('.')[0]!;
        if (companyLower.includes(brandName)) {
          const emailMismatch =
            emailDomain &&
            (FREE_EMAIL_PROVIDERS.has(emailDomain) || !emailDomain.includes(brandName));
          const siteMismatch = websiteDomain && !websiteDomain.includes(brandName);

          if (emailMismatch || siteMismatch) {
            return {
              category: 'company',
              name: this.name,
              status: 'failed',
              riskContribution: 45,
              evidence: `Posting references "${job.company}" but contact/website (${emailDomain ?? websiteDomain}) does not belong to ${brandDomain}.`,
              source: 'brand-impersonation-check',
              details: { claimedBrand: brandDomain, emailDomain, websiteDomain },
            };
          }
        }
      }
    }

    if (!job.website) {
      return {
        category: 'company',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No company website URL available to verify live presence.',
        source: 'http-presence',
      };
    }

    const res = await this.http.get(job.website, { timeoutMs: 5000, maxBytes: 128 * 1024 });
    if (res.statusCode >= 200 && res.statusCode < 400) {
      const hasCareersSignal = /careers|jobs|hiring|open\s+positions|about\s+us/i.test(res.body);
      return {
        category: 'company',
        name: this.name,
        status: 'passed',
        riskContribution: 0,
        evidence: `Company website (${websiteDomain}) is reachable (HTTP ${res.statusCode})${hasCareersSignal ? ' with careers/company content.' : '.'}`,
        source: 'http-presence',
        details: { statusCode: res.statusCode, hasCareersSignal },
      };
    }

    return {
      category: 'company',
      name: this.name,
      status: 'suspicious',
      riskContribution: 18,
      evidence: `Company website (${websiteDomain}) returned HTTP ${res.statusCode}.`,
      source: 'http-presence',
      details: { statusCode: res.statusCode },
    };
  }
}
