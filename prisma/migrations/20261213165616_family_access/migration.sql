-- CreateTable
CREATE TABLE "family_access" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "userId" TEXT,
    "level" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "grantedBy" TEXT NOT NULL,
    "grantedById" TEXT,
    "proof" TEXT,
    "inviteEmail" TEXT NOT NULL,
    "tokenHash" TEXT,
    "inviteExpiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),
    "endedBy" TEXT,
    "endedById" TEXT,

    CONSTRAINT "family_access_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "family_access_tokenHash_key" ON "family_access"("tokenHash");

-- CreateIndex
CREATE INDEX "family_access_patientId_endedAt_idx" ON "family_access"("patientId", "endedAt");

-- CreateIndex
CREATE INDEX "family_access_userId_endedAt_idx" ON "family_access"("userId", "endedAt");

-- AddForeignKey
ALTER TABLE "family_access" ADD CONSTRAINT "family_access_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_access" ADD CONSTRAINT "family_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_access" ADD CONSTRAINT "family_access_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written (Prisma does not manage these).
ALTER TABLE "family_access" ADD CONSTRAINT "family_access_values_valid" CHECK (
  "level" IN ('view', 'act')
  AND "grantedBy" IN ('patient', 'reception')
  AND "relation" IN ('parent', 'guardian', 'partner', 'child', 'carer', 'other')
  AND ("endedBy" IS NULL OR "endedBy" IN ('patient', 'reception', 'family_member', 'account_deleted'))
);

-- Family members who act for a patient write messages too.
ALTER TABLE "messages" DROP CONSTRAINT "messages_role_valid";
ALTER TABLE "messages" ADD CONSTRAINT "messages_role_valid" CHECK ("authorRole" IN ('patient', 'family', 'doctor', 'nurse'));
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_roles_valid";
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_roles_valid" CHECK (
  "startedByRole" IN ('patient', 'family', 'doctor', 'nurse') AND "lastAuthorRole" IN ('patient', 'family', 'doctor', 'nurse')
);
