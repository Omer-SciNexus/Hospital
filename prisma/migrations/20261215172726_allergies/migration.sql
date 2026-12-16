-- AlterTable
ALTER TABLE "prescription_fills" ADD COLUMN     "allergyOverride" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "prescriptions" ADD COLUMN     "allergyOverride" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "allergyOverrideFor" UUID[] DEFAULT ARRAY[]::UUID[];

-- CreateTable
CREATE TABLE "allergies" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "groupCode" TEXT,
    "otherName" TEXT NOT NULL DEFAULT '',
    "reaction" TEXT NOT NULL DEFAULT '',
    "severity" TEXT NOT NULL DEFAULT 'unknown',
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "addedById" TEXT,
    "addedRole" TEXT NOT NULL,
    "confirmedAt" TIMESTAMPTZ(3),
    "confirmedById" TEXT,
    "closedAt" TIMESTAMPTZ(3),
    "closedById" TEXT,
    "closeReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "allergies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergy_checks" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "checkedById" TEXT,
    "checkedRole" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "allergy_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_alerts" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "addedById" TEXT,
    "addedRole" TEXT NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "endedById" TEXT,
    "endReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "patient_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "allergies_patientId_createdAt_idx" ON "allergies"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "allergies_status_createdAt_idx" ON "allergies"("status", "createdAt");

-- CreateIndex
CREATE INDEX "allergy_checks_patientId_createdAt_idx" ON "allergy_checks"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "patient_alerts_patientId_createdAt_idx" ON "patient_alerts"("patientId", "createdAt");

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergy_checks" ADD CONSTRAINT "allergy_checks_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergy_checks" ADD CONSTRAINT "allergy_checks_checkedById_fkey" FOREIGN KEY ("checkedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_alerts" ADD CONSTRAINT "patient_alerts_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_alerts" ADD CONSTRAINT "patient_alerts_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_alerts" ADD CONSTRAINT "patient_alerts_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written (Prisma does not know these): allowed values.
ALTER TABLE "allergies" ADD CONSTRAINT "allergies_values_valid" CHECK (
  "status" IN ('reported', 'confirmed', 'not_confirmed', 'removed')
  AND "severity" IN ('severe', 'moderate', 'mild', 'unknown')
  AND "addedRole" IN ('doctor', 'nurse', 'patient', 'family')
  AND (("groupCode" IS NULL) = (length(btrim("otherName")) > 0))
  AND length("otherName") <= 80
  AND length("reaction") <= 120
  AND ("status" NOT IN ('confirmed', 'removed') OR "confirmedAt" IS NOT NULL)
  AND ("status" NOT IN ('not_confirmed', 'removed') OR ("closedAt" IS NOT NULL AND length(btrim("closeReason")) > 0))
);
ALTER TABLE "allergy_checks" ADD CONSTRAINT "allergy_checks_values_valid" CHECK ("checkedRole" IN ('doctor', 'nurse'));
ALTER TABLE "patient_alerts" ADD CONSTRAINT "patient_alerts_values_valid" CHECK (
  "code" IN ('pregnant', 'breastfeeding', 'anticoagulants', 'kidney', 'implant', 'fall_risk', 'interpreter', 'isolation')
  AND "addedRole" IN ('doctor', 'nurse')
  AND length("note") <= 120
);
-- An override always says why, and a reason only comes with an override.
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_allergy_override_valid" CHECK (
  (cardinality(coalesce("allergyOverrideFor", '{}')) = 0) = (length(btrim("allergyOverride")) = 0)
);

-- Allergies: never deleted, what it is never changes. Steps: reported -> confirmed (reaction and
-- severity may be corrected) | not_confirmed; confirmed -> removed. Staff add confirmed ones,
-- patients and family members add reported ones. One active entry per allergy and patient
-- (a lock per patient, so two at once cannot both pass). Person columns may become NULL.
CREATE FUNCTION allergies_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  people text[] := ARRAY['addedById', 'confirmedById', 'closedById'];
  confirming text[] := ARRAY['addedById', 'confirmedById', 'closedById', 'status', 'confirmedAt', 'reaction', 'severity'];
  closing text[] := ARRAY['addedById', 'confirmedById', 'closedById', 'status', 'closedAt', 'closeReason'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'An allergy cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW."status" = OLD."status" THEN
      IF (to_jsonb(NEW) - people) IS DISTINCT FROM (to_jsonb(OLD) - people) THEN
        RAISE EXCEPTION 'An allergy cannot be changed' USING ERRCODE = 'restrict_violation';
      END IF;
    ELSIF OLD."status" = 'reported' AND NEW."status" = 'confirmed' THEN
      IF (to_jsonb(NEW) - confirming) IS DISTINCT FROM (to_jsonb(OLD) - confirming) THEN
        RAISE EXCEPTION 'An allergy cannot be changed' USING ERRCODE = 'restrict_violation';
      END IF;
    ELSIF (OLD."status" = 'reported' AND NEW."status" = 'not_confirmed') OR (OLD."status" = 'confirmed' AND NEW."status" = 'removed') THEN
      IF (to_jsonb(NEW) - closing) IS DISTINCT FROM (to_jsonb(OLD) - closing) THEN
        RAISE EXCEPTION 'An allergy cannot be changed' USING ERRCODE = 'restrict_violation';
      END IF;
    ELSE
      RAISE EXCEPTION 'This allergy step is not allowed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  -- INSERT
  IF NOT ((NEW."addedRole" IN ('doctor', 'nurse') AND NEW."status" = 'confirmed') OR (NEW."addedRole" IN ('patient', 'family') AND NEW."status" = 'reported')) THEN
    RAISE EXCEPTION 'Staff add allergies, patients report them' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('allergies:' || NEW."patientId"::text, 0));
  IF EXISTS (
    SELECT 1 FROM "allergies"
    WHERE "patientId" = NEW."patientId" AND "status" IN ('reported', 'confirmed')
      AND (("groupCode" IS NOT NULL AND "groupCode" = NEW."groupCode")
        OR ("groupCode" IS NULL AND NEW."groupCode" IS NULL AND lower(btrim("otherName")) = lower(btrim(NEW."otherName"))))
  ) THEN
    RAISE EXCEPTION 'This allergy is already on the record' USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER allergies_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "allergies"
  FOR EACH ROW EXECUTE FUNCTION allergies_rules();

-- Allergy list checks are a log: never changed or deleted, except a person column becoming NULL.
CREATE FUNCTION allergy_checks_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (to_jsonb(NEW) - 'checkedById') IS DISTINCT FROM (to_jsonb(OLD) - 'checkedById') THEN
    RAISE EXCEPTION 'An allergy check cannot be changed or deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER allergy_checks_final
  BEFORE UPDATE OR DELETE ON "allergy_checks"
  FOR EACH ROW EXECUTE FUNCTION allergy_checks_final();

-- Alerts: never deleted; an active alert can only be ended, once. One active alert per code and patient.
CREATE FUNCTION patient_alerts_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  people text[] := ARRAY['addedById', 'endedById'];
  ending text[] := ARRAY['addedById', 'endedById', 'endedAt', 'endReason'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'An alert cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD."endedAt" IS NOT NULL OR NEW."endedAt" IS NULL THEN
      IF (to_jsonb(NEW) - people) IS DISTINCT FROM (to_jsonb(OLD) - people) THEN
        RAISE EXCEPTION 'An alert cannot be changed' USING ERRCODE = 'restrict_violation';
      END IF;
    ELSIF (to_jsonb(NEW) - ending) IS DISTINCT FROM (to_jsonb(OLD) - ending) THEN
      RAISE EXCEPTION 'An alert cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- INSERT
  IF NEW."endedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'A new alert is active' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('alerts:' || NEW."patientId"::text, 0));
  IF EXISTS (SELECT 1 FROM "patient_alerts" WHERE "patientId" = NEW."patientId" AND "code" = NEW."code" AND "endedAt" IS NULL) THEN
    RAISE EXCEPTION 'This alert is already on the record' USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER patient_alerts_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "patient_alerts"
  FOR EACH ROW EXECUTE FUNCTION patient_alerts_rules();

-- Hand-outs: as before, plus the doctor's reason for approving a repeat despite an allergy,
-- which is set only with the approval (requested -> to_dispense).
CREATE OR REPLACE FUNCTION prescription_fills_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rx record;
  people text[] := ARRAY['requestedById', 'decidedById', 'handledById'];
  moving text[] := ARRAY['requestedById', 'decidedById', 'handledById', 'status', 'decidedAt', 'declineReason', 'allergyOverride', 'handledAt', 'pharmacyReason'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A prescription hand-out cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - moving) IS DISTINCT FROM (to_jsonb(OLD) - moving) THEN
      RAISE EXCEPTION 'A prescription hand-out cannot be moved or changed' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW."allergyOverride" IS DISTINCT FROM OLD."allergyOverride" AND NOT (OLD."status" = 'requested' AND NEW."status" = 'to_dispense') THEN
      RAISE EXCEPTION 'A prescription hand-out cannot be moved or changed' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW."status" = OLD."status" THEN
      IF OLD."status" NOT IN ('requested', 'to_dispense') AND (to_jsonb(NEW) - people) IS DISTINCT FROM (to_jsonb(OLD) - people) THEN
        RAISE EXCEPTION 'A finished prescription hand-out cannot be changed' USING ERRCODE = 'restrict_violation';
      END IF;
      RETURN NEW;
    END IF;
    IF NOT (
      (OLD."status" = 'requested' AND NEW."status" IN ('to_dispense', 'declined', 'cancelled'))
      OR (OLD."status" = 'to_dispense' AND NEW."status" IN ('dispensed', 'not_dispensed', 'cancelled'))
    ) THEN
      RAISE EXCEPTION 'This prescription hand-out step is not allowed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  -- INSERT
  SELECT "status", "repeatsAllowed" INTO rx FROM "prescriptions" WHERE "id" = NEW."prescriptionId" FOR UPDATE;
  IF rx IS NULL OR rx."status" <> 'active' THEN
    RAISE EXCEPTION 'The prescription is not active' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM "prescription_fills" WHERE "prescriptionId" = NEW."prescriptionId" AND "status" IN ('requested', 'to_dispense')) THEN
    RAISE EXCEPTION 'The prescription already has an open hand-out' USING ERRCODE = 'unique_violation';
  END IF;
  IF NEW."kind" = 'first' THEN
    IF NEW."status" <> 'to_dispense' OR EXISTS (SELECT 1 FROM "prescription_fills" WHERE "prescriptionId" = NEW."prescriptionId" AND "kind" = 'first') THEN
      RAISE EXCEPTION 'A prescription has one first hand-out' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF NEW."status" <> 'requested' THEN
      RAISE EXCEPTION 'A repeat starts as a request' USING ERRCODE = 'check_violation';
    END IF;
    IF (SELECT count(*) FROM "prescription_fills" WHERE "prescriptionId" = NEW."prescriptionId" AND "kind" = 'repeat' AND "status" IN ('requested', 'to_dispense', 'dispensed')) >= rx."repeatsAllowed" THEN
      RAISE EXCEPTION 'No repeats left on this prescription' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
