-- Enable pg_trgm for fuzzy scam-report matching (if permitted)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "ListType" AS ENUM ('blacklist', 'whitelist');

-- CreateEnum
CREATE TYPE "ListEntityType" AS ENUM ('email', 'domain', 'phone', 'company');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "list_entries" (
    "id" UUID NOT NULL,
    "list_type" "ListType" NOT NULL,
    "entity_type" "ListEntityType" NOT NULL,
    "value" TEXT NOT NULL,
    "reason" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "list_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scam_reports" (
    "id" UUID NOT NULL,
    "submission_id" UUID,
    "reporter_id" UUID,
    "company" TEXT,
    "recruiter_name" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "domain" TEXT,
    "description" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'pending',
    "moderator_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scam_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "list_entries_entity_type_value_idx" ON "list_entries"("entity_type", "value");

-- CreateIndex
CREATE UNIQUE INDEX "list_entries_list_type_entity_type_value_key" ON "list_entries"("list_type", "entity_type", "value");

-- CreateIndex
CREATE INDEX "scam_reports_status_idx" ON "scam_reports"("status");

-- CreateIndex
CREATE INDEX "scam_reports_email_idx" ON "scam_reports"("email");

-- CreateIndex
CREATE INDEX "scam_reports_domain_idx" ON "scam_reports"("domain");

-- CreateIndex
CREATE INDEX "scam_reports_company_idx" ON "scam_reports"("company");
