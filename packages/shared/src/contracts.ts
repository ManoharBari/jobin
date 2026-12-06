import { z } from 'zod';
import {
  MAX_TEXT_SUBMISSION_LENGTH,
  MAX_URL_LENGTH,
  MIN_TEXT_SUBMISSION_LENGTH,
} from './constants.js';

export const UserRoleSchema = z.enum(['user', 'admin']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const InputTypeSchema = z.enum(['url', 'text', 'file']);
export type InputType = z.infer<typeof InputTypeSchema>;

export const SubmissionStatusSchema = z.enum(['queued', 'processing', 'completed', 'failed']);
export type SubmissionStatus = z.infer<typeof SubmissionStatusSchema>;

export const StageStatusSchema = z.enum(['pending', 'running', 'completed', 'failed', 'skipped']);
export type StageStatus = z.infer<typeof StageStatusSchema>;

export const StageProgressSchema = z.object({
  ingest: StageStatusSchema,
  extract: StageStatusSchema,
  verify: StageStatusSchema,
  analyse: StageStatusSchema,
  score: StageStatusSchema,
});
export type StageProgress = z.infer<typeof StageProgressSchema>;

export const SubmissionSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid().optional().nullable(),
  inputType: InputTypeSchema,
  status: SubmissionStatusSchema,
  stageProgress: StageProgressSchema.optional(),
  ingestNotice: z.string().optional().nullable(),
  failureReason: z.string().optional().nullable(),
  createdAt: z.string().datetime(),
});
export type Submission = z.infer<typeof SubmissionSchema>;

export const ExtractedJobSchema = z.object({
  company: z.string().nullable(),
  recruiterName: z.string().nullable(),
  recruiterTitle: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  location: z.string().nullable(),
  salary: z.string().nullable(),
  jobTitle: z.string().nullable(),
  description: z.string(),
  fieldConfidence: z.record(z.string(), z.number().min(0).max(1)),
});
export type ExtractedJob = z.infer<typeof ExtractedJobSchema>;

export const CheckCategorySchema = z.enum([
  'company',
  'recruiter',
  'email',
  'website',
  'content',
  'reports',
]);
export type CheckCategory = z.infer<typeof CheckCategorySchema>;

export const CheckStatusSchema = z.enum([
  'passed',
  'failed',
  'suspicious',
  'incomplete',
  'not_applicable',
]);
export type CheckStatus = z.infer<typeof CheckStatusSchema>;

export const CheckResultSchema = z.object({
  category: CheckCategorySchema,
  name: z.string().min(1),
  status: CheckStatusSchema,
  riskContribution: z.number().min(0).max(100),
  evidence: z.string(),
  source: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type CheckResult = z.infer<typeof CheckResultSchema>;

export interface Checker {
  readonly name: string;
  readonly category: CheckCategory;
  run(job: ExtractedJob): Promise<CheckResult>;
}

export const RiskLevelSchema = z.enum(['low', 'medium', 'high']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const ReasonSchema = z.object({
  checkName: z.string(),
  category: CheckCategorySchema,
  impact: z.number().min(0).max(100),
  summary: z.string(),
  evidence: z.string(),
});
export type Reason = z.infer<typeof ReasonSchema>;

export const RiskResultSchema = z.object({
  score: z.number().min(0).max(100),
  level: RiskLevelSchema,
  confidence: z.number().min(0).max(1),
  reasons: z.array(ReasonSchema),
  recommendations: z.array(z.string()),
  scoringVersion: z.string(),
});
export type RiskResult = z.infer<typeof RiskResultSchema>;

// Auth DTO schemas
export const SignupSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255).toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});
export type SignupDto = z.infer<typeof SignupSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255).toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
});
export type LoginDto = z.infer<typeof LoginSchema>;

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});
export type RefreshTokenDto = z.infer<typeof RefreshTokenSchema>;

// Submission DTO schemas
export const CreateUrlSubmissionSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'URL is required')
    .max(MAX_URL_LENGTH, `URL must be at most ${MAX_URL_LENGTH} characters`)
    .url('Invalid URL format')
    .refine((val) => val.startsWith('http://') || val.startsWith('https://'), {
      message: 'Only http and https URLs are supported',
    }),
});
export type CreateUrlSubmissionDto = z.infer<typeof CreateUrlSubmissionSchema>;

export const CreateTextSubmissionSchema = z.object({
  text: z
    .string()
    .trim()
    .min(
      MIN_TEXT_SUBMISSION_LENGTH,
      `Job text must be at least ${MIN_TEXT_SUBMISSION_LENGTH} characters`,
    )
    .max(
      MAX_TEXT_SUBMISSION_LENGTH,
      `Job text must be at most ${MAX_TEXT_SUBMISSION_LENGTH} characters`,
    ),
});
export type CreateTextSubmissionDto = z.infer<typeof CreateTextSubmissionSchema>;

export interface IngestedContent {
  normalizedText: string;
  finalUrl: string | null;
  pageTitle: string | null;
  fetchedHtml: string | null;
  ingestNotice: string | null;
}

export interface SubmissionResultResponse {
  submission: Submission;
  normalizedText?: string | null;
  extractedJob: ExtractedJob | null;
  checks: CheckResult[];
  riskResult: RiskResult | null;
  disclaimer: string;
}

export const UpdateExtractedJobSchema = z.object({
  company: z.string().trim().max(200).nullable().optional(),
  recruiterName: z.string().trim().max(200).nullable().optional(),
  recruiterTitle: z.string().trim().max(200).nullable().optional(),
  email: z.string().trim().max(255).nullable().optional(),
  phone: z.string().trim().max(60).nullable().optional(),
  website: z.string().trim().max(500).nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  salary: z.string().trim().max(200).nullable().optional(),
  jobTitle: z.string().trim().max(200).nullable().optional(),
});
export type UpdateExtractedJobDto = z.infer<typeof UpdateExtractedJobSchema>;

export const CreateScamReportSchema = z.object({
  reason: z.string().trim().min(5, 'Please describe why this looks suspicious').max(2000),
});
export type CreateScamReportDto = z.infer<typeof CreateScamReportSchema>;

export const ResultFeedbackSchema = z.object({
  label: z.enum(['false_positive', 'false_negative', 'other']).default('other'),
  comment: z.string().trim().min(5, 'Please describe what looks wrong').max(2000),
});
export type ResultFeedbackDto = z.infer<typeof ResultFeedbackSchema>;

export const ReportCategorySchema = z.enum([
  'upfront_fee',
  'fake_offer',
  'impersonation',
  'phishing',
  'harassment',
  'other',
]);
export type ReportCategory = z.infer<typeof ReportCategorySchema>;

export const CreatePublicReportSchema = z.object({
  category: ReportCategorySchema.default('other'),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(3000),
  submissionId: z.string().uuid().optional().nullable(),
  company: z.string().trim().max(200).optional().nullable(),
  recruiterName: z.string().trim().max(200).optional().nullable(),
  email: z.string().trim().email().max(255).optional().nullable(),
  phone: z.string().trim().max(60).optional().nullable(),
  domain: z.string().trim().max(255).optional().nullable(),
});
export type CreatePublicReportDto = z.infer<typeof CreatePublicReportSchema>;

export const AdminModerateReportSchema = z.object({
  action: z.enum(['approve', 'reject', 'merge']),
  moderatorNote: z.string().trim().max(1000).optional().nullable(),
  createBlacklist: z.boolean().default(true),
  mergeTargetId: z.string().uuid().optional().nullable(),
});
export type AdminModerateReportDto = z.infer<typeof AdminModerateReportSchema>;

export const CreateListEntrySchema = z.object({
  listType: z.enum(['blacklist', 'whitelist']),
  entityType: z.enum(['email', 'domain', 'phone', 'company']),
  value: z.string().trim().min(2).max(255),
  reason: z.string().trim().max(500).optional().nullable(),
  active: z.boolean().default(true),
});
export type CreateListEntryDto = z.infer<typeof CreateListEntrySchema>;

export const UpdateListEntrySchema = z.object({
  reason: z.string().trim().max(500).optional().nullable(),
  active: z.boolean().optional(),
});
export type UpdateListEntryDto = z.infer<typeof UpdateListEntrySchema>;

export const CreateRuleSetSchema = z.object({
  kind: z.enum(['content_rules', 'scoring_config']),
  version: z.string().trim().min(1).max(40),
  payload: z.record(z.string(), z.unknown()),
  activate: z.boolean().default(true),
});
export type CreateRuleSetDto = z.infer<typeof CreateRuleSetSchema>;
