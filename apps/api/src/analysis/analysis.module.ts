import { Module } from '@nestjs/common';
import { ContentAnalysisService } from './content-analysis.service';
import {
  LLM_CONTENT_CLASSIFIER,
  NoopLlmContentClassifier,
} from './llm-classifier.interface';

@Module({
  providers: [
    {
      provide: LLM_CONTENT_CLASSIFIER,
      useClass: NoopLlmContentClassifier,
    },
    ContentAnalysisService,
  ],
  exports: [ContentAnalysisService],
})
export class AnalysisModule {}
