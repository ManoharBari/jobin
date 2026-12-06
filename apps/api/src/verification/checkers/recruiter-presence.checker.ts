import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';

export const RECRUITER_NETWORK_PROVIDER = Symbol('RECRUITER_NETWORK_PROVIDER');

export interface RecruiterProfileResult {
  found: boolean;
  headline: string | null;
  currentCompany: string | null;
  sourceName: string;
}

/**
 * Official-API-only professional-network adapter (no ToS-violating scraping).
 */
export interface IRecruiterNetworkProvider {
  isConfigured(): boolean;
  lookupRecruiter(name: string, company?: string | null): Promise<RecruiterProfileResult>;
}

@Injectable()
export class RecruiterPresenceChecker implements VerificationChecker {
  readonly name = 'recruiter-presence-checker';
  readonly category = 'recruiter' as const;
  readonly cacheTtlMs = CACHE_TTLS.COMPANY_LOOKUP;

  constructor(
    @Optional()
    @Inject(RECRUITER_NETWORK_PROVIDER)
    private readonly provider?: IRecruiterNetworkProvider,
  ) {}

  getCacheKey(job: ExtractedJob): string | null {
    if (!job.recruiterName) return null;
    return `${job.recruiterName.toLowerCase()}:${(job.company ?? '').toLowerCase()}`;
  }

  async run(job: ExtractedJob): Promise<CheckResult> {
    if (!job.recruiterName) {
      return {
        category: 'recruiter',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No recruiter name was extracted from the job posting.',
        source: 'recruiter-network',
      };
    }

    if (!this.provider || !this.provider.isConfigured()) {
      return {
        category: 'recruiter',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'Recruiter professional-network lookup skipped: provider not configured.',
        source: 'recruiter-network',
      };
    }

    const profile = await this.provider.lookupRecruiter(job.recruiterName, job.company);
    if (!profile.found) {
      return {
        category: 'recruiter',
        name: this.name,
        status: 'suspicious',
        riskContribution: 15,
        evidence: `Recruiter "${job.recruiterName}" could not be verified on ${profile.sourceName}.`,
        source: profile.sourceName,
      };
    }

    if (
      job.company &&
      profile.currentCompany &&
      !profile.currentCompany.toLowerCase().includes(job.company.toLowerCase())
    ) {
      return {
        category: 'recruiter',
        name: this.name,
        status: 'suspicious',
        riskContribution: 22,
        evidence: `Recruiter "${job.recruiterName}" is listed at "${profile.currentCompany}" on ${profile.sourceName}, not "${job.company}".`,
        source: profile.sourceName,
        details: { ...profile },
      };
    }

    return {
      category: 'recruiter',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `Verified recruiter "${job.recruiterName}" (${profile.headline ?? 'recruiter'}) via ${profile.sourceName}.`,
      source: profile.sourceName,
      details: { ...profile },
    };
  }
}
