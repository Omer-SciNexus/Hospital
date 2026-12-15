-- CreateTable
CREATE TABLE "prescriptions" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "medicineCode" TEXT NOT NULL,
    "medicineName" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "form" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "repeatsAllowed" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL DEFAULT '',
    "pharmacyNote" TEXT NOT NULL DEFAULT '',
    "department" TEXT,
    "prescribedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'active',
    "stoppedAt" TIMESTAMPTZ(3),
    "stoppedById" TEXT,
    "stopReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_fills" (
    "id" UUID NOT NULL,
    "prescriptionId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestedById" TEXT,
    "requestedRole" TEXT,
    "decidedAt" TIMESTAMPTZ(3),
    "decidedById" TEXT,
    "declineReason" TEXT NOT NULL DEFAULT '',
    "handledAt" TIMESTAMPTZ(3),
    "handledById" TEXT,
    "pharmacyReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "prescription_fills_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "prescriptions_patientId_createdAt_idx" ON "prescriptions"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "prescription_fills_prescriptionId_createdAt_idx" ON "prescription_fills"("prescriptionId", "createdAt");

-- CreateIndex
CREATE INDEX "prescription_fills_status_createdAt_idx" ON "prescription_fills"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_prescribedById_fkey" FOREIGN KEY ("prescribedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_stoppedById_fkey" FOREIGN KEY ("stoppedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_fills" ADD CONSTRAINT "prescription_fills_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "prescriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_fills" ADD CONSTRAINT "prescription_fills_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_fills" ADD CONSTRAINT "prescription_fills_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_fills" ADD CONSTRAINT "prescription_fills_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written (Prisma does not know these): allowed values.
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_values_valid" CHECK (
  "status" IN ('active', 'stopped')
  AND "quantity" BETWEEN 1 AND 500
  AND "repeatsAllowed" BETWEEN 0 AND 6
  AND length(btrim("dose")) > 0
  AND ("status" <> 'stopped' OR ("stoppedAt" IS NOT NULL AND length(btrim("stopReason")) > 0))
);
ALTER TABLE "prescription_fills" ADD CONSTRAINT "prescription_fills_values_valid" CHECK (
  "kind" IN ('first', 'repeat')
  AND "status" IN ('requested', 'to_dispense', 'dispensed', 'declined', 'not_dispensed', 'cancelled')
  AND ("requestedRole" IS NULL OR "requestedRole" IN ('patient', 'family'))
  AND ("status" <> 'declined' OR length(btrim("declineReason")) > 0)
  AND ("status" <> 'not_dispensed' OR length(btrim("pharmacyReason")) > 0)
  AND ("status" NOT IN ('dispensed', 'not_dispensed') OR "handledAt" IS NOT NULL)
);

-- What was prescribed never changes; an active prescription can only be stopped, and a stopped
-- one stays as it is. Nothing is deleted. Person columns may become NULL (account deleted).
CREATE FUNCTION prescriptions_final() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  people text[] := ARRAY['prescribedById', 'stoppedById'];
  stopping text[] := ARRAY['prescribedById', 'stoppedById', 'status', 'stoppedAt', 'stopReason'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A prescription cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."status" = 'stopped' AND (to_jsonb(NEW) - people) IS DISTINCT FROM (to_jsonb(OLD) - people) THEN
    RAISE EXCEPTION 'A stopped prescription cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF (to_jsonb(NEW) - stopping) IS DISTINCT FROM (to_jsonb(OLD) - stopping) THEN
    RAISE EXCEPTION 'What was prescribed cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER prescriptions_final
  BEFORE UPDATE OR DELETE ON "prescriptions"
  FOR EACH ROW EXECUTE FUNCTION prescriptions_final();

-- Hand-outs: one open hand-out per prescription at a time, only for active prescriptions, and
-- never more repeats than allowed (the prescription row is locked, so two requests at once
-- cannot both pass). Steps: requested -> to_dispense | declined | cancelled;
-- to_dispense -> dispensed | not_dispensed | cancelled. Finished ones never change.
CREATE FUNCTION prescription_fills_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rx record;
  people text[] := ARRAY['requestedById', 'decidedById', 'handledById'];
  moving text[] := ARRAY['requestedById', 'decidedById', 'handledById', 'status', 'decidedAt', 'declineReason', 'handledAt', 'pharmacyReason'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A prescription hand-out cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - moving) IS DISTINCT FROM (to_jsonb(OLD) - moving) THEN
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

CREATE TRIGGER prescription_fills_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "prescription_fills"
  FOR EACH ROW EXECUTE FUNCTION prescription_fills_rules();
