CREATE TABLE "password_recovery_requests" (
  "id" TEXT NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "user_id" TEXT,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "code_hash" VARCHAR(100),
  "code_expires_at" TIMESTAMP(3),
  "code_attempts" INTEGER NOT NULL DEFAULT 0,
  "code_used_at" TIMESTAMP(3),
  "reviewed_by_id" TEXT,
  "reviewed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "password_recovery_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "password_recovery_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "password_recovery_requests_status_created_at_idx" ON "password_recovery_requests"("status", "created_at");
CREATE INDEX "password_recovery_requests_email_created_at_idx" ON "password_recovery_requests"("email", "created_at");
CREATE INDEX "password_recovery_requests_user_id_status_idx" ON "password_recovery_requests"("user_id", "status");
