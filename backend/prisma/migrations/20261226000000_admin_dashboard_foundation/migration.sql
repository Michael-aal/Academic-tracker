-- Strictly additive migration for Study Tracer Admin Dashboard.
-- Preserves all existing users, academic records, sessions, notifications, and prior migrations.

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "suspended_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "suspension_reason" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "last_login_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "last_active_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "users_status_idx" ON "users"("status");
CREATE INDEX IF NOT EXISTS "users_created_at_idx" ON "users"("created_at");

CREATE TABLE IF NOT EXISTS "password_recovery_requests" (
  "id" TEXT NOT NULL,
  "requested_email" VARCHAR(254) NOT NULL,
  "user_id" TEXT,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "requester_note" VARCHAR(500),
  "verification_method" VARCHAR(80),
  "admin_note" VARCHAR(500),
  "reviewed_by_id" TEXT,
  "reviewed_at" TIMESTAMP(3),
  "reset_token_hash" VARCHAR(64),
  "reset_token_expires_at" TIMESTAMP(3),
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "password_recovery_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "password_recovery_requests_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "password_recovery_requests_reviewed_by_id_fkey"
    FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "password_recovery_requests_reset_token_hash_key"
  ON "password_recovery_requests"("reset_token_hash");
CREATE INDEX IF NOT EXISTS "password_recovery_requests_status_created_at_idx"
  ON "password_recovery_requests"("status", "created_at");
CREATE INDEX IF NOT EXISTS "password_recovery_requests_requested_email_created_at_idx"
  ON "password_recovery_requests"("requested_email", "created_at");
CREATE INDEX IF NOT EXISTS "password_recovery_requests_user_id_idx"
  ON "password_recovery_requests"("user_id");

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
  "id" TEXT NOT NULL,
  "actor_id" TEXT,
  "actor_email" VARCHAR(254) NOT NULL,
  "actor_role" VARCHAR(20) NOT NULL,
  "action" VARCHAR(60) NOT NULL,
  "target_type" VARCHAR(40) NOT NULL,
  "target_id" VARCHAR(120) NOT NULL,
  "summary" VARCHAR(500) NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_audit_logs_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_at_idx" ON "admin_audit_logs"("created_at");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_action_created_at_idx" ON "admin_audit_logs"("action", "created_at");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_target_type_target_id_idx" ON "admin_audit_logs"("target_type", "target_id");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_actor_id_idx" ON "admin_audit_logs"("actor_id");

CREATE TABLE IF NOT EXISTS "announcements" (
  "id" TEXT NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "body" VARCHAR(4000) NOT NULL,
  "category" VARCHAR(30) NOT NULL DEFAULT 'ANNOUNCEMENT',
  "audience" VARCHAR(20) NOT NULL DEFAULT 'ALL',
  "target_user_ids" JSONB,
  "status" VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  "published_at" TIMESTAMP(3),
  "unpublished_at" TIMESTAMP(3),
  "recipient_count" INTEGER NOT NULL DEFAULT 0,
  "created_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "announcements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "announcements_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "announcements_status_created_at_idx" ON "announcements"("status", "created_at");

CREATE TABLE IF NOT EXISTS "platform_settings" (
  "key" VARCHAR(80) NOT NULL,
  "value" JSONB NOT NULL,
  "updated_by_id" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("key"),
  CONSTRAINT "platform_settings_updated_by_id_fkey"
    FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
