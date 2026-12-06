import { Injectable } from '@nestjs/common';
import type { ExtractedJob } from '@jobin/shared';

export interface LlmClassificationResult {
  scamLikelihood: number; // 0..1
  reasons: string[];
}

export const LLM_CONTENT_CLASSIFIER = Symbol('LLM_CONTENT_CLASSIFIER');

export interface ILlmContentClassifier {
  readonly name: string;
  isEnabled(): boolean;
  classify(job: ExtractedJob): Promise<LlmClassificationResult | null>;
}

@Injectable()
export class NoopLlmContentClassifier implements ILlmContentClassifier {
  readonly name = 'noop-llm-classifier';

  isEnabled(): boolean {
    return false;
  }

  async classify(): Promise<LlmClassificationResult | null> {
    return null;
  }
}
