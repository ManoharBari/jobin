import { Injectable } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { VerificationChecker } from '../framework/checker-metadata';

@Injectable()
export class PhoneValidationChecker implements VerificationChecker {
  readonly name = 'phone-validation-checker';
  readonly category = 'email' as const;

  constructor(private readonly prisma: PrismaService) {}

  async run(job: ExtractedJob): Promise<CheckResult> {
    if (!job.phone) {
      return {
        category: 'email',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No phone number was found in the job posting.',
        source: 'internal-phone-check',
      };
    }

    const normalizedDigits = job.phone.replace(/\D/g, '');
    if (normalizedDigits.length < 10 || normalizedDigits.length > 15) {
      return {
        category: 'email',
        name: this.name,
        status: 'suspicious',
        riskContribution: 12,
        evidence: `Extracted phone number "${job.phone}" has an unusual digit length (${normalizedDigits.length}).`,
        source: 'internal-phone-check',
        details: { normalizedDigits },
      };
    }

    const blacklisted = await this.prisma.listEntry.findFirst({
      where: {
        active: true,
        listType: 'blacklist',
        entityType: 'phone',
        OR: [{ value: job.phone.trim() }, { value: normalizedDigits }],
      },
    });

    if (blacklisted) {
      return {
        category: 'email',
        name: this.name,
        status: 'failed',
        riskContribution: 55,
        evidence: `Phone number matched internal blacklist: ${blacklisted.reason || 'previously flagged'}.`,
        source: 'internal-list-entry',
        details: { listEntryId: blacklisted.id },
      };
    }

    return {
      category: 'email',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: 'Phone number format is valid and not on the internal blacklist.',
      source: 'internal-phone-check',
      details: { normalizedDigits },
    };
  }
}
