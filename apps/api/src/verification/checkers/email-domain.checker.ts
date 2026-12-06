import { Injectable } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { VerificationChecker } from '../framework/checker-metadata';
import {
  DISPOSABLE_EMAIL_DOMAINS,
  extractDomainFromEmail,
  extractDomainFromUrl,
  FREE_EMAIL_PROVIDERS,
} from '../utils/domain.util';

@Injectable()
export class EmailDomainChecker implements VerificationChecker {
  readonly name = 'email-domain-checker';
  readonly category = 'email' as const;

  constructor(private readonly prisma: PrismaService) {}

  async run(job: ExtractedJob): Promise<CheckResult> {
    if (!job.email) {
      return {
        category: 'email',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No recruiter or contact email was found in the job posting.',
        source: 'internal-email-policy',
      };
    }

    const emailLower = job.email.trim().toLowerCase();
    const emailDomain = extractDomainFromEmail(emailLower);
    if (!emailDomain) {
      return {
        category: 'email',
        name: this.name,
        status: 'suspicious',
        riskContribution: 15,
        evidence: `Extracted email "${job.email}" has an invalid domain format.`,
        source: 'internal-email-policy',
      };
    }

    // 1. Check internal ListEntry blacklist/whitelist
    const listHit = await this.prisma.listEntry.findFirst({
      where: {
        active: true,
        OR: [
          { entityType: 'email', value: emailLower },
          { entityType: 'domain', value: emailDomain },
        ],
      },
    });

    if (listHit?.listType === 'blacklist') {
      return {
        category: 'email',
        name: this.name,
        status: 'failed',
        riskContribution: 60,
        evidence: `Email/domain (${emailDomain}) matched internal blacklist: ${listHit.reason || 'flagged entity'}.`,
        source: 'internal-list-entry',
        details: { listEntryId: listHit.id, emailDomain },
      };
    }

    // 2. Disposable email check
    if (DISPOSABLE_EMAIL_DOMAINS.has(emailDomain)) {
      return {
        category: 'email',
        name: this.name,
        status: 'failed',
        riskContribution: 50,
        evidence: `Contact email uses a known disposable/temporary email domain (${emailDomain}).`,
        source: 'disposable-domain-list',
        details: { emailDomain },
      };
    }

    // 3. Free webmail provider check
    if (FREE_EMAIL_PROVIDERS.has(emailDomain)) {
      return {
        category: 'email',
        name: this.name,
        status: 'suspicious',
        riskContribution: 22,
        evidence: `Contact email uses a free personal provider (${emailDomain}) rather than a corporate domain.`,
        source: 'free-email-provider-list',
        details: { emailDomain },
      };
    }

    // 4. Compare email domain vs company website domain
    const websiteDomain = extractDomainFromUrl(job.website);
    if (websiteDomain && emailDomain !== websiteDomain && !emailDomain.endsWith(`.${websiteDomain}`)) {
      return {
        category: 'email',
        name: this.name,
        status: 'suspicious',
        riskContribution: 18,
        evidence: `Email domain (${emailDomain}) does not match the stated company website domain (${websiteDomain}).`,
        source: 'domain-consistency',
        details: { emailDomain, websiteDomain },
      };
    }

    return {
      category: 'email',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `Corporate email domain (${emailDomain}) is valid and not on disposable or blacklist registries.`,
      source: 'internal-email-policy',
      details: { emailDomain, websiteDomain },
    };
  }
}
