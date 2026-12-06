import { Injectable } from '@nestjs/common';
import type { CheckResult, ExtractedJob, IngestedContent, RiskResult } from '@jobin/shared';
import type {
  IContentAnalyser,
  IJobExtractor,
  IRiskScorer,
  IVerificationRunner,
} from './pipeline.interfaces';

@Injectable()
export class StubJobExtractor implements IJobExtractor {
  async extract(input: IngestedContent): Promise<ExtractedJob> {
    return {
      company: null,
      recruiterName: null,
      recruiterTitle: null,
      email: null,
      phone: null,
      website: input.finalUrl,
      location: null,
      salary: null,
      jobTitle: input.pageTitle,
      description: input.normalizedText,
      fieldConfidence: {
        description: input.normalizedText ? 1 : 0,
      },
    };
  }
}

@Injectable()
export class StubVerificationRunner implements IVerificationRunner {
  async verify(_job: ExtractedJob): Promise<CheckResult[]> {
    return [
      {
        category: 'company',
        name: 'stub-company-verification',
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'Verification checks are stubbed in Module 1 (implemented in Module 3).',
        source: 'stub',
      },
    ];
  }
}

@Injectable()
export class StubContentAnalyser implements IContentAnalyser {
  async analyse(_job: ExtractedJob): Promise<CheckResult[]> {
    return [
      {
        category: 'content',
        name: 'stub-content-analysis',
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'Content scam-pattern analysis is stubbed in Module 1 (implemented in Module 4).',
        source: 'stub',
      },
    ];
  }
}

@Injectable()
export class StubRiskScorer implements IRiskScorer {
  async score(_job: ExtractedJob, checks: CheckResult[]): Promise<RiskResult> {
    return {
      score: 0,
      level: 'low',
      confidence: 0.1,
      reasons: checks.map((c) => ({
        checkName: c.name,
        category: c.category,
        impact: c.riskContribution,
        summary: c.evidence,
        evidence: `Source: ${c.source} (status: ${c.status})`,
      })),
      recommendations: [
        'Full verification and scoring will be available once verification modules are enabled.',
      ],
      scoringVersion: '0.1.0-stub',
    };
  }
}
