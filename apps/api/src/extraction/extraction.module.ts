import { Module } from '@nestjs/common';
import { JobExtractionService } from './job-extraction.service';
import { LLM_EXTRACTOR_PROVIDER } from './llm-extractor.interface';
import { OpenAiCompatibleLlmExtractorProvider } from './llm-extractor.provider';

@Module({
  providers: [
    {
      provide: LLM_EXTRACTOR_PROVIDER,
      useClass: OpenAiCompatibleLlmExtractorProvider,
    },
    JobExtractionService,
  ],
  exports: [JobExtractionService],
})
export class ExtractionModule {}
