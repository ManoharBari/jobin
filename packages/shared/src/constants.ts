export const MAX_FILE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_TEXT_SUBMISSION_LENGTH = 50_000;
export const MIN_TEXT_SUBMISSION_LENGTH = 20;
export const MAX_URL_LENGTH = 2048;

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
] as const;

export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export const PIPELINE_STAGES = ['ingest', 'extract', 'verify', 'analyse', 'score'] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const ADVISORY_DISCLAIMER =
  'Results are advisory indicators based on automated checks and available public signals. A high risk score indicates suspicious patterns, not a legal determination of fraud.';

export const RISK_LEVEL_THRESHOLDS = {
  low: { min: 0, max: 33 },
  medium: { min: 34, max: 66 },
  high: { min: 67, max: 100 },
} as const;
