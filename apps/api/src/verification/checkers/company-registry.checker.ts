import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';
import { SafeHttpClient } from '../framework/safe-http.client';

export const COMPANY_REGISTRY_PROVIDER = Symbol('COMPANY_REGISTRY_PROVIDER');

export interface CompanyRegistryRecord {
  found: boolean;
  registeredName: string | null;
  jurisdiction: string | null;
  status: string | null;
  registrySource: string;
}

export interface ICompanyRegistryProvider {
  isConfigured(): boolean;
  lookupCompany(name: string, location?: string | null): Promise<CompanyRegistryRecord>;
}

/**
 * India MCA / CIN adapter interface (plug in an official MCA/Karza/Signzy API provider).
 */
export interface IMcaCompanyProvider {
  isConfigured(): boolean;
  lookupByCinOrName(query: string): Promise<CompanyRegistryRecord>;
}

@Injectable()
export class OpenCorporatesProvider implements ICompanyRegistryProvider {
  constructor(private readonly http: SafeHttpClient) {}

  isConfigured(): boolean {
    return (
      process.env.FEATURE_OPENCORPORATES !== 'false' &&
      Boolean(process.env.OPENCORPORATES_API_KEY)
    );
  }

  async lookupCompany(name: string): Promise<CompanyRegistryRecord> {
    const apiKey = process.env.OPENCORPORATES_API_KEY;
    if (!apiKey) {
      throw new Error('provider not configured');
    }

    const url = `https://api.opencorporates.com/v0.4/companies/search?q=${encodeURIComponent(name)}&api_token=${encodeURIComponent(apiKey)}`;
    const res = await this.http.get(url, { timeoutMs: 6000 });
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(`OpenCorporates returned HTTP ${res.statusCode}`);
    }

    const parsed = JSON.parse(res.body) as {
      results?: {
        companies?: Array<{
          company?: { name?: string; jurisdiction_code?: string; current_status?: string };
        }>;
      };
    };

    const first = parsed.results?.companies?.[0]?.company;
    return {
      found: Boolean(first),
      registeredName: first?.name ?? null,
      jurisdiction: first?.jurisdiction_code ?? null,
      status: first?.current_status ?? null,
      registrySource: 'opencorporates',
    };
  }
}

@Injectable()
export class CompanyRegistryChecker implements VerificationChecker {
  readonly name = 'company-registry-checker';
  readonly category = 'company' as const;
  readonly cacheTtlMs = CACHE_TTLS.COMPANY_LOOKUP;

  constructor(
    @Optional()
    @Inject(COMPANY_REGISTRY_PROVIDER)
    private readonly provider?: ICompanyRegistryProvider,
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
        evidence: 'No company name extracted to look up in corporate registries.',
        source: 'company-registry',
      };
    }

    if (!this.provider || !this.provider.isConfigured()) {
      return {
        category: 'company',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'Corporate registry lookup skipped: provider not configured.',
        source: 'company-registry',
      };
    }

    const record = await this.provider.lookupCompany(job.company, job.location);
    if (!record.found) {
      return {
        category: 'company',
        name: this.name,
        status: 'suspicious',
        riskContribution: 20,
        evidence: `No matching corporate registration found for "${job.company}" in ${record.registrySource}.`,
        source: record.registrySource,
      };
    }

    const inactive =
      record.status && /dissolved|inactive|struck\s*off/i.test(record.status);
    if (inactive) {
      return {
        category: 'company',
        name: this.name,
        status: 'failed',
        riskContribution: 40,
        evidence: `Registered entity "${record.registeredName}" is listed as "${record.status}" (${record.jurisdiction}).`,
        source: record.registrySource,
        details: { ...record },
      };
    }

    return {
      category: 'company',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `Matched registered entity "${record.registeredName}" (${record.jurisdiction ?? 'unknown'}, status: ${record.status ?? 'active'}).`,
      source: record.registrySource,
      details: { ...record },
    };
  }
}
