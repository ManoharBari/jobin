-- CreateEnum
CREATE TYPE "RuleSetKind" AS ENUM ('content_rules', 'scoring_config');

-- CreateEnum
CREATE TYPE "FeedbackLabel" AS ENUM ('false_positive', 'false_negative', 'other');

-- AlterTable
ALTER TABLE "users" ADD COLUMN "suspended" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "scam_reports"
  ADD COLUMN "category" TEXT NOT NULL DEFAULT 'other',
  ADD COLUMN "evidence_path" TEXT,
  ADD COLUMN "merged_into_id" UUID,
  ADD COLUMN "reviewed_by_id" UUID,
  ADD COLUMN "reviewed_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "rule_sets" (
    "id" UUID NOT NULL,
    "kind" "RuleSetKind" NOT NULL,
    "version" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rule_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "actor_email" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "before_state" JSONB,
    "after_state" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedbacks" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "user_id" UUID,
    "label" "FeedbackLabel" NOT NULL DEFAULT 'other',
    "comment" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rule_sets_kind_version_key" ON "rule_sets"("kind", "version");

-- CreateIndex
CREATE INDEX "rule_sets_kind_is_active_idx" ON "rule_sets"("kind", "is_active");

-- CreateIndex
CREATE INDEX "audit_logs_target_type_target_id_idx" ON "audit_logs"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "feedbacks_submission_id_idx" ON "feedbacks"("submission_id");
