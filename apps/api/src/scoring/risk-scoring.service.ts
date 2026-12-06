import { Injectable } from '@nestjs/common';
import type { CheckResult, ExtractedJob, RiskResult } from '@jobin/shared';
import type { IRiskScorer } from '../pipeline/pipeline.interfaces';
import { computeRiskResult } from './risk-scoring.pure';
import { ScoringConfigSchema, type ScoringConfig } from './scoring-config.schema';
import scoringConfigJson from './scoring-config.v1.json';

@Injectable()
export class RiskScoringService implements IRiskScorer {
  private readonly config: ScoringConfig;

  constructor() {
    this.config = ScoringConfigSchema.parse(scoringConfigJson);
  }

  async score(job: ExtractedJob, checks: CheckResult[]): Promise<RiskResult> {
    return computeRiskResult(job, checks, this.config);
  }
}
