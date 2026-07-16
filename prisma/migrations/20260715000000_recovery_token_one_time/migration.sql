CREATE TABLE "RecoveryToken" (
    "id" TEXT NOT NULL,
    "jtiHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RecoveryToken_jtiHash_key" ON "RecoveryToken"("jtiHash");
CREATE INDEX "RecoveryToken_email_createdAt_idx" ON "RecoveryToken"("email", "createdAt");
CREATE INDEX "RecoveryToken_expiresAt_idx" ON "RecoveryToken"("expiresAt");
