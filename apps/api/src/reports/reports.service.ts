import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { CreatePublicReportSchema } from '@jobin/shared';
import * as crypto from 'node:crypto';
import { AuthUser } from '../auth/auth.decorators';
import { sanitizeText } from '../common/security.util';
import { FileParserService } from '../ingestion/file-parser.service';
import { PrismaService } from '../prisma/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabase: SupabaseService,
    private readonly fileParser: FileParserService,
  ) {}

  async createReport(params: {
    user: AuthUser | null;
    body: unknown;
    evidenceFile?: Express.Multer.File;
  }) {
    const parsed = CreatePublicReportSchema.safeParse(params.body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    const dto = parsed.data;
    let extractedCompany = dto.company ?? null;
    let extractedRecruiter = dto.recruiterName ?? null;
    let extractedEmail = dto.email ?? null;
    let extractedPhone = dto.phone ?? null;
    let extractedDomain = dto.domain ?? null;

    if (dto.submissionId) {
      const sub = await this.prisma.submission.findUnique({
        where: { id: dto.submissionId },
        include: { extractedJob: true },
      });
      if (sub?.extractedJob) {
        extractedCompany = extractedCompany ?? sub.extractedJob.company;
        extractedRecruiter = extractedRecruiter ?? sub.extractedJob.recruiterName;
        extractedEmail = extractedEmail ?? sub.extractedJob.email;
        extractedPhone = extractedPhone ?? sub.extractedJob.phone;
        if (!extractedDomain && sub.extractedJob.website) {
          try {
            extractedDomain = new URL(sub.extractedJob.website).hostname;
          } catch {
            // ignore
          }
        }
      }
    }

    const normalizedEmail = extractedEmail ? sanitizeText(extractedEmail).toLowerCase() : null;
    const normalizedDomain = extractedDomain
      ? sanitizeText(extractedDomain).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] ?? null
      : normalizedEmail?.split('@')[1] ?? null;
    const normalizedPhone = extractedPhone ? extractedPhone.replace(/\D/g, '') || null : null;
    const normalizedCompany = extractedCompany ? sanitizeText(extractedCompany) : null;
    const normalizedRecruiter = extractedRecruiter ? sanitizeText(extractedRecruiter) : null;
    const cleanDescription = sanitizeText(dto.description);

    // Duplicate detection within 24 hours
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const orDup: Array<Record<string, unknown>> = [];
    if (dto.submissionId) orDup.push({ submissionId: dto.submissionId });
    if (normalizedEmail) orDup.push({ email: normalizedEmail });
    if (normalizedDomain) orDup.push({ domain: normalizedDomain });

    if (orDup.length > 0) {
      const existing = await this.prisma.scamReport.findFirst({
        where: {
          createdAt: { gte: since },
          status: { in: ['pending', 'approved'] },
          OR: orDup,
        },
        select: { id: true, status: true },
      });
      if (existing) {
        throw new ConflictException(
          `A similar scam report (${existing.id}, status: ${existing.status}) was already submitted recently.`,
        );
      }
    }

    let evidencePath: string | null = null;
    if (params.evidenceFile) {
      this.fileParser.validateFile(params.evidenceFile);
      evidencePath = await this.supabase.uploadFile(
        `report_${crypto.randomUUID()}`,
        params.evidenceFile,
      );
    }

    const created = await this.prisma.scamReport.create({
      data: {
        submissionId: dto.submissionId ?? null,
        reporterId: params.user?.id ?? null,
        category: dto.category,
        company: normalizedCompany,
        recruiterName: normalizedRecruiter,
        email: normalizedEmail,
        phone: normalizedPhone,
        domain: normalizedDomain,
        description: cleanDescription,
        evidencePath,
        status: 'pending',
      },
    });

    return {
      id: created.id,
      status: created.status,
      category: created.category,
      createdAt: created.createdAt.toISOString(),
    };
  }
}
