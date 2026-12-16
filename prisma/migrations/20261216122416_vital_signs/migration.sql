-- CreateTable
CREATE TABLE "vital_signs" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "measuredAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT,
    "recordedRole" TEXT NOT NULL,
    "respRate" SMALLINT,
    "spo2" SMALLINT,
    "onOxygen" BOOLEAN NOT NULL DEFAULT false,
    "systolic" SMALLINT,
    "diastolic" SMALLINT,
    "pulse" SMALLINT,
    "consciousness" TEXT,
    "temperature" DECIMAL(3,1),
    "weightKg" DECIMAL(4,1),
    "painScore" SMALLINT,
    "note" TEXT NOT NULL DEFAULT '',
    "news2" SMALLINT,
    "news2Band" TEXT,
    "status" TEXT NOT NULL DEFAULT 'valid',
    "errorAt" TIMESTAMPTZ(3),
    "errorById" TEXT,
    "errorReason" TEXT NOT NULL DEFAULT '',
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "vital_signs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vital_signs_patientId_measuredAt_idx" ON "vital_signs"("patientId", "measuredAt");

-- CreateIndex
CREATE INDEX "vital_signs_news2Band_reviewedAt_idx" ON "vital_signs"("news2Band", "reviewedAt");

-- AddForeignKey
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_errorById_fkey" FOREIGN KEY ("errorById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written (Prisma does not know these): allowed values. Values outside the limits are typing
-- mistakes (the same limits as src/config/vitals.ts).
ALTER TABLE "vital_signs" ADD CONSTRAINT "vital_signs_values_valid" CHECK (
  "recordedRole" IN ('doctor', 'nurse')
  AND "status" IN ('valid', 'entered_in_error')
  AND ("consciousness" IS NULL OR "consciousness" IN ('A', 'C', 'V', 'P', 'U'))
  AND ("respRate" IS NULL OR "respRate" BETWEEN 1 AND 80)
  AND ("spo2" IS NULL OR "spo2" BETWEEN 50 AND 100)
  AND ("systolic" IS NULL OR "systolic" BETWEEN 40 AND 300)
  AND ("diastolic" IS NULL OR "diastolic" BETWEEN 10 AND 200)
  AND (("systolic" IS NULL) = ("diastolic" IS NULL))
  AND ("systolic" IS NULL OR "diastolic" < "systolic")
  AND ("pulse" IS NULL OR "pulse" BETWEEN 20 AND 300)
  AND ("temperature" IS NULL OR "temperature" BETWEEN 25 AND 45)
  AND ("weightKg" IS NULL OR "weightKg" BETWEEN 0.3 AND 500)
  AND ("painScore" IS NULL OR "painScore" BETWEEN 0 AND 10)
  AND num_nonnulls("respRate", "spo2", "systolic", "pulse", "consciousness", "temperature", "weightKg", "painScore") > 0
  AND length("note") <= 200
  AND "measuredAt" <= "createdAt" + interval '5 minutes'
  AND "measuredAt" >= "createdAt" - interval '24 hours'
  -- NEWS2 exactly when the set has every value it needs; the band follows the score.
  AND (("news2" IS NULL) = ("news2Band" IS NULL))
  AND (("news2" IS NOT NULL) = ("respRate" IS NOT NULL AND "spo2" IS NOT NULL AND "systolic" IS NOT NULL AND "pulse" IS NOT NULL AND "consciousness" IS NOT NULL AND "temperature" IS NOT NULL))
  AND ("news2" IS NULL OR "news2" BETWEEN 0 AND 20)
  AND ("news2" IS NULL OR CASE
    WHEN "news2" >= 7 THEN "news2Band" = 'high'
    WHEN "news2" >= 5 THEN "news2Band" = 'medium'
    ELSE "news2Band" IN ('low', 'low_medium')
  END)
  AND (("status" = 'entered_in_error') = ("errorAt" IS NOT NULL))
  AND ("status" = 'valid' OR length(btrim("errorReason")) > 0)
  AND length("errorReason") <= 300
  AND ("reviewedAt" IS NULL OR "news2Band" IN ('low_medium', 'medium', 'high'))
  AND length("reviewNote") <= 300
);

-- Vital signs: never deleted, the values never change. Allowed: marking a valid set as entered
-- in error (once), a doctor marking a set that needs review as seen (once, while it is valid),
-- and person columns becoming NULL when an account is deleted.
CREATE FUNCTION vital_signs_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  moving text[] := ARRAY['recordedById', 'errorById', 'reviewedById', 'status', 'errorAt', 'errorReason', 'reviewedAt', 'reviewNote'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Vital signs cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - moving) IS DISTINCT FROM (to_jsonb(OLD) - moving) THEN
      RAISE EXCEPTION 'Vital signs cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    IF (NEW."status", NEW."errorAt", NEW."errorReason") IS DISTINCT FROM (OLD."status", OLD."errorAt", OLD."errorReason")
      AND NOT (OLD."status" = 'valid' AND NEW."status" = 'entered_in_error') THEN
      RAISE EXCEPTION 'Vital signs cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    IF (NEW."reviewedAt", NEW."reviewNote") IS DISTINCT FROM (OLD."reviewedAt", OLD."reviewNote")
      AND NOT (OLD."reviewedAt" IS NULL AND NEW."reviewedAt" IS NOT NULL AND OLD."status" = 'valid') THEN
      RAISE EXCEPTION 'Vital signs cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  -- INSERT
  IF NEW."status" <> 'valid' OR NEW."reviewedAt" IS NOT NULL OR NEW."reviewedById" IS NOT NULL OR NEW."errorById" IS NOT NULL OR NEW."reviewNote" <> '' THEN
    RAISE EXCEPTION 'A new set of vital signs is valid and not reviewed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER vital_signs_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "vital_signs"
  FOR EACH ROW EXECUTE FUNCTION vital_signs_rules();
