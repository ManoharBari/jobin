import {
  Body,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { MAX_FILE_UPLOAD_BYTES } from '@jobin/shared';
import * as multer from 'multer';
import { AuthUser, CurrentUser } from '../auth/auth.decorators';
import { OptionalJwtAuthGuard } from '../auth/auth.guards';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 3600_000 } })
  @UseInterceptors(
    FileInterceptor('evidence', {
      storage: multer.memoryStorage(),
      limits: { fileSize: MAX_FILE_UPLOAD_BYTES },
    }),
  )
  create(
    @CurrentUser() user: AuthUser | null,
    @Body() body: unknown,
    @UploadedFile() evidenceFile?: Express.Multer.File,
  ) {
    return this.reportsService.createReport({ user, body, evidenceFile });
  }
}
