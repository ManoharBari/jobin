-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('user', 'admin');

-- CreateEnum
CREATE TYPE "InputType" AS ENUM ('url', 'text', 'file');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('queued', 'processing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "CheckCategory" AS ENUM ('company', 'recruiter', 'email', 'website', 'content', 'reports');

-- CreateEnum
CREATE TYPE "CheckStatus" AS ENUM ('passed', 'failed', 'suspicious', 'incomplete', 'not_applicable');

-- CreateEnum
CREATE TYPE "RiskLevel" AS ENUM ('low', 'medium', 'high');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'user',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "guest_ip_hash" TEXT,
    "input_type" "InputType" NOT NULL,
    "source_url" TEXT,
    "raw_text" TEXT,
    "file_name" TEXT,
    "file_mime_type" TEXT,
    "file_size_bytes" INTEGER,
    "storage_path" TEXT,
    "normalized_text" TEXT,
    "final_url" TEXT,
    "page_title" TEXT,
    "fetched_html" TEXT,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'queued',
    "stage_progress" JSONB NOT NULL,
    "ingest_notice" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extracted_jobs" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "company" TEXT,
    "recruiter_name" TEXT,
    "recruiter_title" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "location" TEXT,
    "salary" TEXT,
    "job_title" TEXT,
    "description" TEXT NOT NULL,
    "field_confidence" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "extracted_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_checks" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "category" "CheckCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "status" "CheckStatus" NOT NULL,
    "risk_contribution" INTEGER NOT NULL,
    "evidence" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "details" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_results" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "level" "RiskLevel" NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "reasons" JSONB NOT NULL,
    "recommendations" JSONB NOT NULL,
    "scoring_version" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "submissions_user_id_created_at_idx" ON "submissions"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "submissions_guest_ip_hash_created_at_idx" ON "submissions"("guest_ip_hash", "created_at" DESC);

-- CreateIndex
CREATE INDEX "submissions_status_idx" ON "submissions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "extracted_jobs_submission_id_key" ON "extracted_jobs"("submission_id");

-- CreateIndex
CREATE INDEX "verification_checks_submission_id_idx" ON "verification_checks"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "risk_results_submission_id_key" ON "risk_results"("submission_id");

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extracted_jobs" ADD CONSTRAINT "extracted_jobs_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_checks" ADD CONSTRAINT "verification_checks_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_results" ADD CONSTRAINT "risk_results_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
