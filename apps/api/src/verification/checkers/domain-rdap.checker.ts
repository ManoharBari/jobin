import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';
import { SafeHttpClient } from '../framework/safe-http.client';
import { extractDomainFromEmail, extractDomainFromUrl } from '../utils/domain.util';

export const RDAP_PROVIDER = Symbol('RDAP_PROVIDER');

export interface RdapDomainInfo {
  domain: string;
  registeredAt: string | null;
  registrar: string | null;
}

export interface IRdapProvider {
  lookupDomain(domain: string): Promise<RdapDomainInfo>;
}

@Injectable()
export class PublicRdapProvider implements IRdapProvider {
  constructor(private readonly http: SafeHttpClient) {}

  async lookupDomain(domain: string): Promise<RdapDomainInfo> {
    const res = await this.http.get(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      timeoutMs: 6000,
    });

    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(`RDAP returned HTTP ${res.statusCode}`);
    }

    const payload = JSON.parse(res.body) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{ roles?: string[]; vcardArray?: unknown[] }>;
    };

    const regEvent = payload.events?.find((e) => e.eventAction === 'registration');
    const registrarEntity = payload.entities?.find((e) => e.roles?.includes('registrar'));
    let registrar: string | null = null;
    if (registrarEntity && Array.isArray(registrarEntity.vcardArray)) {
      const props = registrarEntity.vcardArray[1];
      if (Array.isArray(props)) {
        const fnProp = props.find((p) => Array.isArray(p) && p[0] === 'fn');
        if (Array.isArray(fnProp) && typeof fnProp[3] === 'string') {
          registrar = fnProp[3];
        }
      }
    }

    return {
      domain,
      registeredAt: regEvent?.eventDate ?? null,
      registrar,
    };
  }
}

@Injectable()
export class DomainRdapChecker implements VerificationChecker {
  readonly name = 'domain-rdap-checker';
  readonly category = 'website' as const;
  readonly cacheTtlMs = CACHE_TTLS.WHOIS_RDAP;

  constructor(
    @Optional()
    @Inject(RDAP_PROVIDER)
    private readonly rdapProvider?: IRdapProvider,
  ) {}

  private targetDomain(job: ExtractedJob): string | null {
    return extractDomainFromUrl(job.website) ?? extractDomainFromEmail(job.email);
  }

  getCacheKey(job: ExtractedJob): string | null {
    return this.targetDomain(job);
  }

  async run(job: ExtractedJob): Promise<CheckResult> {
    const domain = this.targetDomain(job);
    if (!domain) {
      return {
        category: 'website',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No website or corporate domain to inspect via RDAP.',
        source: 'rdap.org',
      };
    }

    if (!this.rdapProvider) {
      return {
        category: 'website',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'RDAP provider not configured.',
        source: 'rdap.org',
      };
    }

    const info = await this.rdapProvider.lookupDomain(domain);
    if (!info.registeredAt) {
      return {
        category: 'website',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: `RDAP record for ${domain} did not include a registration date.`,
        source: 'rdap.org',
        details: { domain, registrar: info.registrar },
      };
    }

    const ageDays = Math.floor(
      (Date.now() - new Date(info.registeredAt).getTime()) / (1000 * 60 * 60 * 24),
    );

    if (ageDays < 30) {
      return {
        category: 'website',
        name: this.name,
        status: 'failed',
        riskContribution: 35,
        evidence: `Domain ${domain} was registered only ${ageDays} days ago (${info.registeredAt}). Newly created domains are a common scam indicator.`,
        source: 'rdap.org',
        details: { domain, ageDays, registeredAt: info.registeredAt, registrar: info.registrar },
      };
    }

    if (ageDays < 180) {
      return {
        category: 'website',
        name: this.name,
        status: 'suspicious',
        riskContribution: 15,
        evidence: `Domain ${domain} is relatively young (${ageDays} days old, registered ${info.registeredAt}).`,
        source: 'rdap.org',
        details: { domain, ageDays, registeredAt: info.registeredAt, registrar: info.registrar },
      };
    }

    return {
      category: 'website',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `Domain ${domain} has been registered for ${ageDays} days (registrar: ${info.registrar ?? 'unknown'}).`,
      source: 'rdap.org',
      details: { domain, ageDays, registeredAt: info.registeredAt, registrar: info.registrar },
    };
  }
}
