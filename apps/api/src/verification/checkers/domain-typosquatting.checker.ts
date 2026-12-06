import { Injectable } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import type { VerificationChecker } from '../framework/checker-metadata';
import {
  extractDomainFromEmail,
  extractDomainFromUrl,
  FREE_SITE_BUILDER_DOMAINS,
  KNOWN_BRAND_DOMAINS,
  levenshteinDistance,
  normalizeConfusables,
  URL_SHORTENER_DOMAINS,
} from '../utils/domain.util';

@Injectable()
export class DomainTyposquattingChecker implements VerificationChecker {
  readonly name = 'domain-typosquatting-checker';
  readonly category = 'website' as const;

  async run(job: ExtractedJob): Promise<CheckResult> {
    const domain = extractDomainFromUrl(job.website) ?? extractDomainFromEmail(job.email);
    if (!domain) {
      return {
        category: 'website',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No domain available for typosquatting or shortener inspection.',
        source: 'typosquat-detector',
      };
    }

    if (URL_SHORTENER_DOMAINS.has(domain)) {
      return {
        category: 'website',
        name: this.name,
        status: 'suspicious',
        riskContribution: 25,
        evidence: `Job link uses a URL shortener (${domain}), which obscures the real destination.`,
        source: 'url-shortener-list',
        details: { domain },
      };
    }

    const freeBuilder = FREE_SITE_BUILDER_DOMAINS.find(
      (b) => domain === b || domain.endsWith(`.${b}`),
    );
    if (freeBuilder) {
      return {
        category: 'website',
        name: this.name,
        status: 'suspicious',
        riskContribution: 20,
        evidence: `Website is hosted on a free site builder (${freeBuilder}), uncommon for established employers.`,
        source: 'free-site-builder-list',
        details: { domain, freeBuilder },
      };
    }

    // Check Unicode homographs & edit distance against known brand domains
    const normalized = normalizeConfusables(domain);
    for (const brand of KNOWN_BRAND_DOMAINS) {
      if (domain === brand) continue;

      if (normalized === brand) {
        return {
          category: 'website',
          name: this.name,
          status: 'failed',
          riskContribution: 55,
          evidence: `Domain "${domain}" appears to be a homograph/confusable impersonation of "${brand}".`,
          source: 'homograph-detector',
          details: { domain, targetBrand: brand },
        };
      }

      const brandBase = brand.split('.')[0] ?? brand;
      const domainBase = normalized.split('.')[0] ?? normalized;
      const dist = levenshteinDistance(domainBase, brandBase);
      if (dist > 0 && dist <= 2 && Math.abs(domainBase.length - brandBase.length) <= 2) {
        return {
          category: 'website',
          name: this.name,
          status: 'failed',
          riskContribution: 45,
          evidence: `Domain "${domain}" is suspiciously similar (edit distance ${dist}) to known brand "${brand}".`,
          source: 'typosquat-detector',
          details: { domain, targetBrand: brand, editDistance: dist },
        };
      }
    }

    return {
      category: 'website',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `Domain "${domain}" is not a known URL shortener, free builder, or brand lookalike.`,
      source: 'typosquat-detector',
      details: { domain },
    };
  }
}
