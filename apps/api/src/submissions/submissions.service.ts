import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ADVISORY_DISCLAIMER,
  CreateTextSubmissionSchema,
  CreateUrlSubmissionSchema,
  type StageProgress,
  type SubmissionResultResponse,
} from '@jobin/shared';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../auth/auth.decorators';
import { sanitizeText } from '../common/security.util';
import { IngestionService } from '../ingestion/ingestion.service';
import { SsrfBlockedError, SsrfGuard } from '../ingestion/ssrf.guard';
import {
  createInitialStageProgress,
  VerificationPipelineService,
} from '../pipeline/pipeline.service';
import { PrismaService } from '../prisma/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class SubmissionsService {
  private readonly guestLimitMax = Number(process.env.GUEST_RATE_LIMIT_MAX || 5);
  private readonly guestLimitTtlSec = Number(process.env.GUEST_RATE_LIMIT_TTL_SEC || 3600);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ssrfGuard: SsrfGuard,
    private readonly ingestionService: IngestionService,
    private readonly pipeline: VerificationPipelineService,
    private readonly supabase: SupabaseService,
  ) {}

  async createSubmission(params: {
    user: AuthUser | null;
    guestIpHash: string;
    body: unknown;
    file?: Express.Multer.File;
  }) {
    const { user, guestIpHash, body, file } = params;

    if (!user) {
      await this.enforceGuestQuota(guestIpHash);
    }

    const stageProgress = createInitialStageProgress();

    if (file) {
      const ingested = await this.ingestionService.ingestFile(file);
      const submission = await this.prisma.submission.create({
        data: {
          userId: user?.id ?? null,
          guestIpHash: user ? null : guestIpHash,
          inputType: 'file',
          fileName: file.originalname,
          fileMimeType: file.mimetype,
          fileSizeBytes: file.size,
          normalizedText: ingested.normalizedText,
          pageTitle: ingested.pageTitle,
          ingestNotice: ingested.ingestNotice,
          status: 'queued',
          stageProgress: stageProgress as unknown as Prisma.InputJsonValue,
        },
      });

      const storagePath = await this.supabase.uploadFile(submission.id, file);
      if (storagePath) {
        await this.prisma.submission.update({
          where: { id: submission.id },
          data: { storagePath },
        });
      }

      await this.pipeline.enqueue(submission.id);
      return this.toSubmissionSummary(submission);
    }

    const payload = (body ?? {}) as Record<string, unknown>;
    if (typeof payload.url === 'string') {
      const parsed = CreateUrlSubmissionSchema.safeParse(payload);
      if (!parsed.success) {
        throw new BadRequestException({
          message: 'Validation failed',
          errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }

      try {
        await this.ssrfGuard.resolveAndValidate(parsed.data.url);
      } catch (err) {
        if (err instanceof SsrfBlockedError) {
          throw new BadRequestException(err.message);
        }
        throw err;
      }

      const submission = await this.prisma.submission.create({
        data: {
          userId: user?.id ?? null,
          guestIpHash: user ? null : guestIpHash,
          inputType: 'url',
          sourceUrl: parsed.data.url,
          status: 'queued',
          stageProgress: stageProgress as unknown as Prisma.InputJsonValue,
        },
      });

      await this.pipeline.enqueue(submission.id);
      return this.toSubmissionSummary(submission);
    }

    if (typeof payload.text === 'string') {
      const parsed = CreateTextSubmissionSchema.safeParse(payload);
      if (!parsed.success) {
        throw new BadRequestException({
          message: 'Validation failed',
          errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }

      const ingested = this.ingestionService.ingestText(parsed.data.text);
      const submission = await this.prisma.submission.create({
        data: {
          userId: user?.id ?? null,
          guestIpHash: user ? null : guestIpHash,
          inputType: 'text',
          rawText: parsed.data.text,
          normalizedText: ingested.normalizedText,
          status: 'queued',
          stageProgress: stageProgress as unknown as Prisma.InputJsonValue,
        },
      });

      await this.pipeline.enqueue(submission.id);
      return this.toSubmissionSummary(submission);
    }

    throw new BadRequestException('Provide either { url }, { text }, or a multipart file');
  }

  async listUserSubmissions(user: AuthUser) {
    const items = await this.prisma.submission.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        riskResult: {
          select: { score: true, level: true },
        },
        extractedJob: {
          select: { jobTitle: true, company: true },
        },
      },
    });

    return items.map((s) => ({
      ...this.toSubmissionSummary(s),
      jobTitle: s.extractedJob?.jobTitle ?? s.pageTitle ?? null,
      company: s.extractedJob?.company ?? null,
      riskScore: s.riskResult?.score ?? null,
      riskLevel: s.riskResult?.level ?? null,
    }));
  }

  async getSubmissionStatus(id: string, user: AuthUser | null) {
    const submission = await this.prisma.submission.findUnique({ where: { id } });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    this.assertCanAccess(submission.userId, user);
    return this.toSubmissionSummary(submission);
  }

  async getSubmissionResult(id: string, user: AuthUser | null): Promise<SubmissionResultResponse> {
    const submission = await this.prisma.submission.findUnique({
      where: { id },
      include: {
        extractedJob: true,
        checks: { orderBy: { createdAt: 'asc' } },
        riskResult: true,
      },
    });

    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    this.assertCanAccess(submission.userId, user);

    return {
      submission: this.toSubmissionSummary(submission),
      normalizedText: submission.normalizedText,
      extractedJob: submission.extractedJob
        ? {
            company: submission.extractedJob.company,
            recruiterName: submission.extractedJob.recruiterName,
            recruiterTitle: submission.extractedJob.recruiterTitle,
            email: submission.extractedJob.email,
            phone: submission.extractedJob.phone,
            website: submission.extractedJob.website,
            location: submission.extractedJob.location,
            salary: submission.extractedJob.salary,
            jobTitle: submission.extractedJob.jobTitle,
            description: submission.extractedJob.description,
            fieldConfidence: submission.extractedJob.fieldConfidence as Record<string, number>,
          }
        : null,
      checks: submission.checks.map((c) => ({
        category: c.category,
        name: c.name,
        status: c.status,
        riskContribution: c.riskContribution,
        evidence: c.evidence,
        source: c.source,
        details: (c.details as Record<string, unknown> | null) ?? undefined,
      })),
      riskResult: submission.riskResult
        ? {
            score: submission.riskResult.score,
            level: submission.riskResult.level,
            confidence: submission.riskResult.confidence,
            reasons: submission.riskResult.reasons as SubmissionResultResponse['riskResult'] extends infer R
              ? R extends { reasons: infer Reasons }
                ? Reasons
                : never
              : never,
            recommendations: submission.riskResult.recommendations as string[],
            scoringVersion: submission.riskResult.scoringVersion,
          }
        : null,
      disclaimer: ADVISORY_DISCLAIMER,
    };
  }

  async updateExtractedAndRerun(
    id: string,
    user: AuthUser | null,
    dto: {
      company?: string | null;
      recruiterName?: string | null;
      recruiterTitle?: string | null;
      email?: string | null;
      phone?: string | null;
      website?: string | null;
      location?: string | null;
      salary?: string | null;
      jobTitle?: string | null;
    },
  ) {
    const submission = await this.prisma.submission.findUnique({
      where: { id },
      include: { extractedJob: true },
    });
    if (!submission || !submission.extractedJob) {
      throw new NotFoundException('Submission or extracted job not found');
    }
    this.assertCanAccess(submission.userId, user);

    await this.prisma.extractedJob.update({
      where: { submissionId: id },
      data: {
        company: dto.company !== undefined ? dto.company : submission.extractedJob.company,
        recruiterName:
          dto.recruiterName !== undefined
            ? dto.recruiterName
            : submission.extractedJob.recruiterName,
        recruiterTitle:
          dto.recruiterTitle !== undefined
            ? dto.recruiterTitle
            : submission.extractedJob.recruiterTitle,
        email: dto.email !== undefined ? dto.email : submission.extractedJob.email,
        phone: dto.phone !== undefined ? dto.phone : submission.extractedJob.phone,
        website: dto.website !== undefined ? dto.website : submission.extractedJob.website,
        location: dto.location !== undefined ? dto.location : submission.extractedJob.location,
        salary: dto.salary !== undefined ? dto.salary : submission.extractedJob.salary,
        jobTitle: dto.jobTitle !== undefined ? dto.jobTitle : submission.extractedJob.jobTitle,
      },
    });

    await this.pipeline.rerunFromVerification(id);
    return { status: 'processing', submissionId: id };
  }

  async reportAsScam(id: string, user: AuthUser | null, reason: string) {
    const submission = await this.prisma.submission.findUnique({
      where: { id },
      include: { extractedJob: true },
    });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }
    this.assertCanAccess(submission.userId, user);

    let domain: string | null = null;
    if (submission.extractedJob?.website) {
      try {
        domain = new URL(submission.extractedJob.website).hostname.replace(/^www\./, '');
      } catch {
        domain = null;
      }
    }

    const report = await this.prisma.scamReport.create({
      data: {
        submissionId: id,
        reporterId: user?.id ?? null,
        company: submission.extractedJob?.company ?? null,
        recruiterName: submission.extractedJob?.recruiterName ?? null,
        email: submission.extractedJob?.email ?? null,
        phone: submission.extractedJob?.phone ?? null,
        domain,
        description: reason,
        status: 'pending',
      },
    });

    return { id: report.id, status: report.status };
  }

  async submitFeedback(
    id: string,
    user: AuthUser | null,
    comment: string,
    label: 'false_positive' | 'false_negative' | 'other' = 'other',
  ) {
    const submission = await this.prisma.submission.findUnique({ where: { id } });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }
    this.assertCanAccess(submission.userId, user);

    const feedback = await this.prisma.feedback.create({
      data: {
        submissionId: id,
        userId: user?.id ?? null,
        label,
        comment: sanitizeText(comment),
      },
    });

    return { ok: true, id: feedback.id };
  }

  async deleteSubmission(id: string, user: AuthUser) {
    const submission = await this.prisma.submission.findUnique({ where: { id } });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }
    this.assertCanAccess(submission.userId, user);
    await this.prisma.submission.delete({ where: { id } });
    return { deleted: true };
  }

  private assertCanAccess(ownerUserId: string | null, requester: AuthUser | null): void {
    if (!ownerUserId) return; // Guest submission accessible by UUID
    if (!requester) {
      throw new ForbiddenException('Authentication required to view this submission');
    }
    if (requester.role !== 'admin' && requester.id !== ownerUserId) {
      throw new ForbiddenException('You do not have access to this submission');
    }
  }

  private async enforceGuestQuota(guestIpHash: string): Promise<void> {
    const windowStart = new Date(Date.now() - this.guestLimitTtlSec * 1000);
    const recentCount = await this.prisma.submission.count({
      where: {
        userId: null,
        guestIpHash,
        createdAt: { gte: windowStart },
      },
    });

    if (recentCount >= this.guestLimitMax) {
      throw new HttpException(
        'Guest submission limit reached. Please sign up or log in for higher limits and saved history.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private toSubmissionSummary(submission: {
    id: string;
    userId: string | null;
    inputType: 'url' | 'text' | 'file';
    status: 'queued' | 'processing' | 'completed' | 'failed';
    stageProgress: unknown;
    ingestNotice: string | null;
    failureReason: string | null;
    createdAt: Date;
  }) {
    return {
      id: submission.id,
      userId: submission.userId,
      inputType: submission.inputType,
      status: submission.status,
      stageProgress: submission.stageProgress as StageProgress,
      ingestNotice: submission.ingestNotice,
      failureReason: submission.failureReason,
      createdAt: submission.createdAt.toISOString(),
    };
  }
}
