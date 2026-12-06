import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';
import { SafeHttpClient } from '../framework/safe-http.client';

export const URL_REPUTATION_PROVIDER = Symbol('URL_REPUTATION_PROVIDER');

export interface UrlReputationMatch {
  flagged: boolean;
  provider: string;
  threatTypes: string[];
}

export interface IUrlReputationProvider {
  isConfigured(): boolean;
  checkUrl(url: string): Promise<UrlReputationMatch>;
}

@Injectable()
export class GoogleSafeBrowsingProvider implements IUrlReputationProvider {
  constructor(private readonly http: SafeHttpClient) {}

  isConfigured(): boolean {
    return (
      process.env.FEATURE_SAFE_BROWSING !== 'false' &&
      Boolean(process.env.GOOGLE_SAFE_BROWSING_API_KEY)
    );
  }

  async checkUrl(url: string): Promise<UrlReputationMatch> {
    const apiKey = process.env.GOOGLE_SAFE_BROWSING_API_KEY;
    if (!apiKey) {
      throw new Error('provider not configured');
    }

    const endpoint = `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`;
    const res = await this.http.postJson<{ matches?: Array<{ threatType?: string }> }>(endpoint, {
      client: { clientId: 'jobin-verifier', clientVersion: '1.0.0' },
      threatInfo: {
        threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'],
        platformTypes: ['ANY_PLATFORM'],
        threatEntryTypes: ['URL'],
        threatEntries: [{ url }],
      },
    });

    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(`Safe Browsing returned HTTP ${res.statusCode}`);
    }

    const matches = res.data?.matches ?? [];
    return {
      flagged: matches.length > 0,
      provider: 'google-safe-browsing',
      threatTypes: matches.map((m) => m.threatType || 'UNKNOWN'),
    };
  }
}

@Injectable()
export class UrlReputationChecker implements VerificationChecker {
  readonly name = 'url-reputation-checker';
  readonly category = 'website' as const;
  readonly cacheTtlMs = CACHE_TTLS.REPUTATION;

  constructor(
    @Optional()
    @Inject(URL_REPUTATION_PROVIDER)
    private readonly provider?: IUrlReputationProvider,
  ) {}

  getCacheKey(job: ExtractedJob): string | null {
    return job.website;
  }

  async run(job: ExtractedJob): Promise<CheckResult> {
    if (!job.website) {
      return {
        category: 'website',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No website URL to check against reputation feeds.',
        source: 'url-reputation',
      };
    }

    if (!this.provider || !this.provider.isConfigured()) {
      return {
        category: 'website',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'URL reputation lookup skipped: provider not configured.',
        source: 'url-reputation',
      };
    }

    const res = await this.provider.checkUrl(job.website);
    if (res.flagged) {
      return {
        category: 'website',
        name: this.name,
        status: 'failed',
        riskContribution: 65,
        evidence: `URL ${job.website} was flagged by ${res.provider} (${res.threatTypes.join(', ')}).`,
        source: res.provider,
        details: { threatTypes: res.threatTypes },
      };
    }

    return {
      category: 'website',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `No threat matches found for ${job.website} on ${res.provider}.`,
      source: res.provider,
    };
  }
}
