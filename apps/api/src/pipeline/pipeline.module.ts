import { Module } from '@nestjs/common';
import { AnalysisModule } from '../analysis/analysis.module';
import { ContentAnalysisService } from '../analysis/content-analysis.service';
import { ExtractionModule } from '../extraction/extraction.module';
import { JobExtractionService } from '../extraction/job-extraction.service';
import { IngestionModule } from '../ingestion/ingestion.module';
import { RiskScoringService } from '../scoring/risk-scoring.service';
import { ScoringModule } from '../scoring/scoring.module';
import { VerificationOrchestratorService } from '../verification/framework/verification-orchestrator.service';
import { VerificationModule } from '../verification/verification.module';
import {
  CONTENT_ANALYSER,
  JOB_EXTRACTOR,
  RISK_SCORER,
  VERIFICATION_RUNNER,
} from './pipeline.interfaces';
import { VerificationPipelineService } from './pipeline.service';

@Module({
  imports: [
    IngestionModule,
    ExtractionModule,
    AnalysisModule,
    VerificationModule,
    ScoringModule,
  ],
  providers: [
    { provide: JOB_EXTRACTOR, useExisting: JobExtractionService },
    { provide: VERIFICATION_RUNNER, useExisting: VerificationOrchestratorService },
    { provide: CONTENT_ANALYSER, useExisting: ContentAnalysisService },
    { provide: RISK_SCORER, useExisting: RiskScoringService },
    VerificationPipelineService,
  ],
  exports: [VerificationPipelineService],
})
export class PipelineModule {}
