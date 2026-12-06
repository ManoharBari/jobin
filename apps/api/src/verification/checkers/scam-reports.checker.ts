import { Injectable } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { VerificationChecker } from '../framework/checker-metadata';
import { extractDomainFromEmail, extractDomainFromUrl } from '../utils/domain.util';

interface MatchedReportRow {
  id: string;
  company: string | null;
  email: string | null;
  domain: string | null;
  recruiter_name?: string | null;
}

@Injectable()
export class ScamReportsChecker implements VerificationChecker {
  readonly name = 'scam-reports-checker';
  readonly category = 'reports' as const;

  constructor(private readonly prisma: PrismaService) {}

  async run(job: ExtractedJob): Promise<CheckResult> {
    const email = job.email?.trim().toLowerCase() ?? null;
    const domain = extractDomainFromUrl(job.website) ?? extractDomainFromEmail(email);
    const company = job.company?.trim() ?? null;
    const phone = job.phone?.replace(/\D/g, '') ?? null;
    const recruiter = job.recruiterName?.trim() ?? null;

    if (!email && !domain && !company && !phone && !recruiter) {
      return {
        category: 'reports',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No identifying entities available to query historical scam reports.',
        source: 'internal-scam-reports',
      };
    }

    let matches: MatchedReportRow[] = [];

    // Try pg_trgm fuzzy query first when available on PostgreSQL; fall back to Prisma filter
    try {
      const orFilters: Array<Record<string, unknown>> = [];
      if (email) orFilters.push({ email: { equals: email, mode: 'insensitive' } });
      if (domain) orFilters.push({ domain: { equals: domain, mode: 'insensitive' } });
      if (phone) orFilters.push({ phone: { contains: phone } });
      if (company) orFilters.push({ company: { contains: company, mode: 'insensitive' } });
      if (recruiter) orFilters.push({ recruiterName: { contains: recruiter, mode: 'insensitive' } });

      const prismaMatches = await this.prisma.scamReport.findMany({
        where: {
          status: 'approved',
          OR: orFilters,
        },
        take: 5,
        select: {
          id: true,
          company: true,
          email: true,
          domain: true,
          recruiterName: true,
        },
      });

      matches = prismaMatches.map((m) => ({
        id: m.id,
        company: m.company,
        email: m.email,
        domain: m.domain,
        recruiter_name: m.recruiterName,
      }));

      // If no exact/substring match and company is present, try pg_trgm similarity
      if (matches.length === 0 && company && typeof this.prisma.$queryRaw === 'function') {
        const fuzzy = await this.prisma.$queryRaw<MatchedReportRow[]>`
          SELECT id, company, email, domain, recruiter_name
          FROM scam_reports
          WHERE status = 'approved'
            AND company IS NOT NULL
            AND similarity(company, ${company}) >= 0.45
          ORDER BY similarity(company, ${company}) DESC
          LIMIT 5
        `;
        if (Array.isArray(fuzzy)) {
          matches = fuzzy;
        }
      }
    } catch {
      // pg_trgm may not be enabled on a restricted DB; return incomplete rather than crashing
      return {
        category: 'reports',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'Historical scam report lookup encountered a database query error.',
        source: 'internal-scam-reports',
      };
    }

    if (matches.length > 0) {
      return {
        category: 'reports',
        name: this.name,
        status: 'failed',
        riskContribution: Math.min(60, 30 + matches.length * 10),
        evidence: `Previously reported: matched ${matches.length} approved community scam report(s) for this company/contact/domain.`,
        source: 'internal-scam-reports',
        details: {
          matchCount: matches.length,
          reportIds: matches.map((m) => m.id),
        },
      };
    }

    return {
      category: 'reports',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: 'No previously approved scam reports matched this posting.',
      source: 'internal-scam-reports',
    };
  }
}
