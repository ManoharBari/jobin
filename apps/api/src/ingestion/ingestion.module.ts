import { Module } from '@nestjs/common';
import { FileParserService } from './file-parser.service';
import { IngestionService } from './ingestion.service';
import { SsrfGuard } from './ssrf.guard';

@Module({
  providers: [SsrfGuard, FileParserService, IngestionService],
  exports: [SsrfGuard, FileParserService, IngestionService],
})
export class IngestionModule {}
