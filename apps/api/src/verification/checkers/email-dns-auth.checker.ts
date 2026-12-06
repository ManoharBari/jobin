import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import * as dns from 'node:dns/promises';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';
import { extractDomainFromEmail } from '../utils/domain.util';

export const DNS_RESOLVER_ADAPTER = Symbol('DNS_RESOLVER_ADAPTER');

export interface IDnsResolverAdapter {
  resolveMx(domain: string): Promise<Array<{ exchange: string; priority: number }>>;
  resolveTxt(domain: string): Promise<string[][]>;
}

@Injectable()
export class NodeDnsResolverAdapter implements IDnsResolverAdapter {
  resolveMx(domain: string) {
    return dns.resolveMx(domain);
  }
  resolveTxt(domain: string) {
    return dns.resolveTxt(domain);
  }
}

@Injectable()
export class EmailDnsAuthChecker implements VerificationChecker {
  readonly name = 'email-dns-auth-checker';
  readonly category = 'email' as const;
  readonly cacheTtlMs = CACHE_TTLS.DNS_AUTH;

  constructor(
    @Optional()
    @Inject(DNS_RESOLVER_ADAPTER)
    private readonly dnsAdapter: IDnsResolverAdapter = new NodeDnsResolverAdapter(),
  ) {}

  getCacheKey(job: ExtractedJob): string | null {
    return extractDomainFromEmail(job.email);
  }

  async run(job: ExtractedJob): Promise<CheckResult> {
    const domain = extractDomainFromEmail(job.email);
    if (!domain) {
      return {
        category: 'email',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No email domain to inspect for MX/SPF/DMARC.',
        source: 'dns-txt-mx',
      };
    }

    const [mxRes, txtRes, dmarcRes] = await Promise.allSettled([
      this.dnsAdapter.resolveMx(domain),
      this.dnsAdapter.resolveTxt(domain),
      this.dnsAdapter.resolveTxt(`_dmarc.${domain}`),
    ]);

    const mxRecords = mxRes.status === 'fulfilled' ? mxRes.value : [];
    const txtFlat =
      txtRes.status === 'fulfilled' ? txtRes.value.map((parts) => parts.join('')) : [];
    const dmarcFlat =
      dmarcRes.status === 'fulfilled' ? dmarcRes.value.map((parts) => parts.join('')) : [];

    const hasMx = mxRecords.length > 0;
    const hasSpf = txtFlat.some((r) => r.toLowerCase().includes('v=spf1'));
    const hasDmarc = dmarcFlat.some((r) => r.toLowerCase().includes('v=dmarc1'));

    if (!hasMx) {
      return {
        category: 'email',
        name: this.name,
        status: 'failed',
        riskContribution: 30,
        evidence: `Domain ${domain} has no MX records and cannot receive legitimate email replies.`,
        source: 'dns-txt-mx',
        details: { domain, hasMx, hasSpf, hasDmarc },
      };
    }

    if (!hasSpf && !hasDmarc) {
      return {
        category: 'email',
        name: this.name,
        status: 'suspicious',
        riskContribution: 12,
        evidence: `Domain ${domain} has MX records but lacks both SPF and DMARC authentication policies.`,
        source: 'dns-txt-mx',
        details: { domain, hasMx, hasSpf, hasDmarc },
      };
    }

    return {
      category: 'email',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `Domain ${domain} has valid MX records (${mxRecords.length}), SPF=${hasSpf}, DMARC=${hasDmarc}.`,
      source: 'dns-txt-mx',
      details: { domain, hasMx, hasSpf, hasDmarc },
    };
  }
}
