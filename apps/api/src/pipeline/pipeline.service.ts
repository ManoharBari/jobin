import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  IngestedContent,
  PipelineStage,
  StageProgress,
  StageStatus,
} from '@jobin/shared';
import { Prisma } from '@prisma/client';
import { IngestionService } from '../ingestion/ingestion.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CONTENT_ANALYSER,
  IContentAnalyser,
  IJobExtractor,
  IRiskScorer,
  IVerificationRunner,
  JOB_EXTRACTOR,
  RISK_SCORER,
  VERIFICATION_RUNNER,
} from './pipeline.interfaces';

export function createInitialStageProgress(): StageProgress {
  return {
    ingest: 'pending',
    extract: 'pending',
    verify: 'pending',
    analyse: 'pending',
    score: 'pending',
  };
}

@Injectable()
export class VerificationPipelineService {
  private readonly logger = new Logger(VerificationPipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestionService: IngestionService,
    @Inject(JOB_EXTRACTOR) private readonly extractor: IJobExtractor,
    @Inject(VERIFICATION_RUNNER) private readonly verifier: IVerificationRunner,
    @Inject(CONTENT_ANALYSER) private readonly analyser: IContentAnalyser,
    @Inject(RISK_SCORER) private readonly scorer: IRiskScorer,
  ) {}

  async enqueue(submissionId: string): Promise<void> {
    setImmediate(() => {
      this.processSubmission(submissionId).catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Verification pipeline failed for ${submissionId}: ${message}`);
      });
    });
  }

  async rerunFromVerification(submissionId: string): Promise<void> {
    setImmediate(() => {
      this.runPostExtractionStages(submissionId).catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Re-run failed for ${submissionId}: ${message}`);
      });
    });
  }

  async runPostExtractionStages(submissionId: string): Promise<void> {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: { extractedJob: true },
    });
    if (!submission || !submission.extractedJob) return;

    const progress = (submission.stageProgress as StageProgress) || createInitialStageProgress();
    const extracted = {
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
    };

    await this.prisma.submission.update({
      where: { id: submissionId },
      data: { status: 'processing', failureReason: null },
    });

    let currentStage: PipelineStage = 'verify';
    try {
      await this.updateStage(submissionId, progress, 'verify', 'running');
      const verifyChecks = await this.verifier.verify(extracted);
      await this.updateStage(submissionId, progress, 'verify', 'completed');

      currentStage = 'analyse';
      await this.updateStage(submissionId, progress, 'analyse', 'running');
      const analyseChecks = await this.analyser.analyse(extracted);
      const allChecks = [...verifyChecks, ...analyseChecks];

      await this.prisma.verificationCheck.deleteMany({ where: { submissionId } });
      if (allChecks.length > 0) {
        await this.prisma.verificationCheck.createMany({
          data: allChecks.map((check) => ({
            submissionId,
            category: check.category,
            name: check.name,
            status: check.status,
            riskContribution: check.riskContribution,
            evidence: check.evidence,
            source: check.source,
            details: check.details as Prisma.InputJsonValue | undefined,
          })),
        });
      }
      await this.updateStage(submissionId, progress, 'analyse', 'completed');

      currentStage = 'score';
      await this.updateStage(submissionId, progress, 'score', 'running');
      const riskResult = await this.scorer.score(extracted, allChecks);
      await this.prisma.riskResult.upsert({
        where: { submissionId },
        create: {
          submissionId,
          score: riskResult.score,
          level: riskResult.level,
          confidence: riskResult.confidence,
          reasons: riskResult.reasons as unknown as Prisma.InputJsonValue,
          recommendations: riskResult.recommendations as unknown as Prisma.InputJsonValue,
          scoringVersion: riskResult.scoringVersion,
        },
        update: {
          score: riskResult.score,
          level: riskResult.level,
          confidence: riskResult.confidence,
          reasons: riskResult.reasons as unknown as Prisma.InputJsonValue,
          recommendations: riskResult.recommendations as unknown as Prisma.InputJsonValue,
          scoringVersion: riskResult.scoringVersion,
        },
      });
      await this.updateStage(submissionId, progress, 'score', 'completed', {
        status: 'completed',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected re-run error';
      await this.updateStage(submissionId, progress, currentStage, 'failed', {
        status: 'failed',
        failureReason: message,
      });
    }
  }

  private async updateStage(
    submissionId: string,
    progress: StageProgress,
    stage: PipelineStage,
    status: StageStatus,
    extraData?: Prisma.SubmissionUpdateInput,
  ): Promise<void> {
    progress[stage] = status;
    await this.prisma.submission.update({
      where: { id: submissionId },
      data: {
        stageProgress: progress as unknown as Prisma.InputJsonValue,
        ...extraData,
      },
    });
  }

  async processSubmission(submissionId: string): Promise<void> {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
    });

    if (!submission) {
      this.logger.warn(`Submission ${submissionId} not found, skipping.`);
      return;
    }

    const progress = (submission.stageProgress as StageProgress) || createInitialStageProgress();

    await this.prisma.submission.update({
      where: { id: submissionId },
      data: { status: 'processing' },
    });

    let currentStage: PipelineStage = 'ingest';

    try {
      // Stage 1: Ingest
      await this.updateStage(submissionId, progress, 'ingest', 'running');
      let ingested: IngestedContent;
      if (submission.inputType === 'url' && submission.sourceUrl) {
        ingested = await this.ingestionService.ingestUrl(submission.sourceUrl);
      } else {
        ingested = {
          normalizedText: submission.normalizedText ?? submission.rawText ?? '',
          finalUrl: submission.finalUrl,
          pageTitle: submission.pageTitle,
          fetchedHtml: submission.fetchedHtml,
          ingestNotice: submission.ingestNotice,
        };
      }

      await this.updateStage(submissionId, progress, 'ingest', 'completed', {
        normalizedText: ingested.normalizedText,
        finalUrl: ingested.finalUrl,
        pageTitle: ingested.pageTitle,
        fetchedHtml: ingested.fetchedHtml,
        ingestNotice: ingested.ingestNotice,
      });

      // Stage 2: Extract
      currentStage = 'extract';
      await this.updateStage(submissionId, progress, 'extract', 'running');
      const extracted = await this.extractor.extract(ingested);
      await this.prisma.extractedJob.upsert({
        where: { submissionId },
        create: {
          submissionId,
          company: extracted.company,
          recruiterName: extracted.recruiterName,
          recruiterTitle: extracted.recruiterTitle,
          email: extracted.email,
          phone: extracted.phone,
          website: extracted.website,
          location: extracted.location,
          salary: extracted.salary,
          jobTitle: extracted.jobTitle,
          description: extracted.description,
          fieldConfidence: extracted.fieldConfidence as Prisma.InputJsonValue,
        },
        update: {
          company: extracted.company,
          recruiterName: extracted.recruiterName,
          recruiterTitle: extracted.recruiterTitle,
          email: extracted.email,
          phone: extracted.phone,
          website: extracted.website,
          location: extracted.location,
          salary: extracted.salary,
          jobTitle: extracted.jobTitle,
          description: extracted.description,
          fieldConfidence: extracted.fieldConfidence as Prisma.InputJsonValue,
        },
      });
      await this.updateStage(submissionId, progress, 'extract', 'completed');

      // Stage 3: Verify
      currentStage = 'verify';
      await this.updateStage(submissionId, progress, 'verify', 'running');
      const verifyChecks = await this.verifier.verify(extracted);
      await this.updateStage(submissionId, progress, 'verify', 'completed');

      // Stage 4: Analyse
      currentStage = 'analyse';
      await this.updateStage(submissionId, progress, 'analyse', 'running');
      const analyseChecks = await this.analyser.analyse(extracted);
      const allChecks = [...verifyChecks, ...analyseChecks];

      await this.prisma.verificationCheck.deleteMany({ where: { submissionId } });
      if (allChecks.length > 0) {
        await this.prisma.verificationCheck.createMany({
          data: allChecks.map((check) => ({
            submissionId,
            category: check.category,
            name: check.name,
            status: check.status,
            riskContribution: check.riskContribution,
            evidence: check.evidence,
            source: check.source,
            details: check.details as Prisma.InputJsonValue | undefined,
          })),
        });
      }
      await this.updateStage(submissionId, progress, 'analyse', 'completed');

      // Stage 5: Score
      currentStage = 'score';
      await this.updateStage(submissionId, progress, 'score', 'running');
      const riskResult = await this.scorer.score(extracted, allChecks);
      await this.prisma.riskResult.upsert({
        where: { submissionId },
        create: {
          submissionId,
          score: riskResult.score,
          level: riskResult.level,
          confidence: riskResult.confidence,
          reasons: riskResult.reasons as unknown as Prisma.InputJsonValue,
          recommendations: riskResult.recommendations as unknown as Prisma.InputJsonValue,
          scoringVersion: riskResult.scoringVersion,
        },
        update: {
          score: riskResult.score,
          level: riskResult.level,
          confidence: riskResult.confidence,
          reasons: riskResult.reasons as unknown as Prisma.InputJsonValue,
          recommendations: riskResult.recommendations as unknown as Prisma.InputJsonValue,
          scoringVersion: riskResult.scoringVersion,
        },
      });

      await this.updateStage(submissionId, progress, 'score', 'completed', {
        status: 'completed',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected pipeline error';
      await this.updateStage(submissionId, progress, currentStage, 'failed', {
        status: 'failed',
        failureReason: message,
      });
      throw err;
    }
  }
}
