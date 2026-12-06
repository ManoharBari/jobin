import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';

export const COMPLAINTS_PROVIDER = Symbol('COMPLAINTS_PROVIDER');

export interface CompanyComplaintSummary {
  complaintCount: number;
  sourceName: string;
  summary: string;
}

export interface IComplaintsProvider {
  isConfigured(): boolean;
  lookupComplaints(company: string): Promise<CompanyComplaintSummary>;
}

@Injectable()
export class CompanyComplaintsChecker implements VerificationChecker {
  readonly name = 'company-complaints-checker';
  readonly category = 'company' as const;
  readonly cacheTtlMs = CACHE_TTLS.COMPANY_LOOKUP;

  constructor(
    @Optional()
    @Inject(COMPLAINTS_PROVIDER)
    private readonly provider?: IComplaintsProvider,
  ) {}

  getCacheKey(job: ExtractedJob): string | null {
    return job.company ? job.company.trim().toLowerCase() : null;
  }

  async run(job: ExtractedJob): Promise<CheckResult> {
    if (!job.company) {
      return {
        category: 'company',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No company name extracted to check complaint sources.',
        source: 'complaints-adapter',
      };
    }

    if (!this.provider || !this.provider.isConfigured()) {
      return {
        category: 'company',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'Review/complaint lookup skipped: provider not configured.',
        source: 'complaints-adapter',
      };
    }

    const res = await this.provider.lookupComplaints(job.company);
    if (res.complaintCount > 0) {
      return {
        category: 'company',
        name: this.name,
        status: 'suspicious',
        riskContribution: Math.min(35, 10 + res.complaintCount * 5),
        evidence: `${res.complaintCount} complaint(s) found for "${job.company}" via ${res.sourceName}: ${res.summary}`,
        source: res.sourceName,
        details: { complaintCount: res.complaintCount },
      };
    }

    return {
      category: 'company',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `No scam complaints found for "${job.company}" in ${res.sourceName}.`,
      source: res.sourceName,
    };
  }
}
