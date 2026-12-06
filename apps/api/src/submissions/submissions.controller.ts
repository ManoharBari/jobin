import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  type CreateScamReportDto,
  CreateScamReportSchema,
  MAX_FILE_UPLOAD_BYTES,
  type ResultFeedbackDto,
  ResultFeedbackSchema,
  type UpdateExtractedJobDto,
  UpdateExtractedJobSchema,
} from '@jobin/shared';
import type { Request } from 'express';
import * as multer from 'multer';
import { AuthUser, CurrentUser } from '../auth/auth.decorators';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../auth/auth.guards';
import { extractClientIp, hashIp } from '../common/security.util';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SubmissionsService } from './submissions.service';

@Controller('submissions')
export class SubmissionsController {
  constructor(private readonly submissionsService: SubmissionsService) {}

  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: MAX_FILE_UPLOAD_BYTES },
    }),
  )
  create(
    @CurrentUser() user: AuthUser | null,
    @Req() req: Request,
    @Body() body: unknown,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const guestIpHash = hashIp(extractClientIp(req));
    return this.submissionsService.createSubmission({
      user,
      guestIpHash,
      body,
      file,
    });
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  list(@CurrentUser() user: AuthUser) {
    return this.submissionsService.listUserSubmissions(user);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  getStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser | null,
  ) {
    return this.submissionsService.getSubmissionStatus(id, user);
  }

  @Get(':id/result')
  @UseGuards(OptionalJwtAuthGuard)
  getResult(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser | null,
  ) {
    return this.submissionsService.getSubmissionResult(id, user);
  }

  @Patch(':id/extracted')
  @UseGuards(OptionalJwtAuthGuard)
  updateExtractedAndRerun(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser | null,
    @Body(new ZodValidationPipe(UpdateExtractedJobSchema)) dto: UpdateExtractedJobDto,
  ) {
    return this.submissionsService.updateExtractedAndRerun(id, user, dto);
  }

  @Post(':id/report')
  @UseGuards(OptionalJwtAuthGuard)
  reportAsScam(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser | null,
    @Body(new ZodValidationPipe(CreateScamReportSchema)) dto: CreateScamReportDto,
  ) {
    return this.submissionsService.reportAsScam(id, user, dto.reason);
  }

  @Post(':id/feedback')
  @UseGuards(OptionalJwtAuthGuard)
  submitFeedback(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser | null,
    @Body(new ZodValidationPipe(ResultFeedbackSchema)) dto: ResultFeedbackDto,
  ) {
    return this.submissionsService.submitFeedback(id, user, dto.comment, dto.label);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  deleteSubmission(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.submissionsService.deleteSubmission(id, user);
  }
}
