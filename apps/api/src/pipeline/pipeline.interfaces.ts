import type { CheckResult, ExtractedJob, IngestedContent, RiskResult } from '@jobin/shared';

export const JOB_EXTRACTOR = Symbol('JOB_EXTRACTOR');
export const VERIFICATION_RUNNER = Symbol('VERIFICATION_RUNNER');
export const CONTENT_ANALYSER = Symbol('CONTENT_ANALYSER');
export const RISK_SCORER = Symbol('RISK_SCORER');

export interface IJobExtractor {
  extract(input: IngestedContent): Promise<ExtractedJob>;
}

export interface IVerificationRunner {
  verify(job: ExtractedJob): Promise<CheckResult[]>;
}

export interface IContentAnalyser {
  analyse(job: ExtractedJob): Promise<CheckResult[]>;
}

export interface IRiskScorer {
  score(job: ExtractedJob, checks: CheckResult[]): Promise<RiskResult>;
}
