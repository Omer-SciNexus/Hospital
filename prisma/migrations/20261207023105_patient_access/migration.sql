-- CreateTable
CREATE TABLE "department_care" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "department" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedById" TEXT NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "endedById" TEXT,

    CONSTRAINT "department_care_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_team" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "addedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "care_team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_access" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedById" TEXT,
    "reviewOutcome" TEXT,
    "reviewNote" TEXT,

    CONSTRAINT "emergency_access_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "department_care_department_endedAt_idx" ON "department_care"("department", "endedAt");

-- CreateIndex
CREATE INDEX "department_care_patientId_endedAt_idx" ON "department_care"("patientId", "endedAt");

-- CreateIndex
CREATE INDEX "care_team_userId_endedAt_idx" ON "care_team"("userId", "endedAt");

-- CreateIndex
CREATE INDEX "care_team_patientId_endedAt_idx" ON "care_team"("patientId", "endedAt");

-- CreateIndex
CREATE INDEX "emergency_access_userId_patientId_expiresAt_idx" ON "emergency_access"("userId", "patientId", "expiresAt");

-- CreateIndex
CREATE INDEX "emergency_access_reviewedAt_createdAt_idx" ON "emergency_access"("reviewedAt", "createdAt");

-- AddForeignKey
ALTER TABLE "department_care" ADD CONSTRAINT "department_care_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_team" ADD CONSTRAINT "care_team_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_team" ADD CONSTRAINT "care_team_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_access" ADD CONSTRAINT "emergency_access_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_access" ADD CONSTRAINT "emergency_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
