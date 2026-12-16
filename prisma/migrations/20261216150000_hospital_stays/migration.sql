-- AlterTable
ALTER TABLE "visit_notes" ADD COLUMN     "stayId" UUID;

-- CreateTable
CREATE TABLE "wards" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "wards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "beds" (
    "id" UUID NOT NULL,
    "wardId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "closedReason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "beds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hospital_stays" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "wardId" UUID NOT NULL,
    "bedId" UUID,
    "reason" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'admitted',
    "admittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "admittedById" TEXT,
    "dischargedAt" TIMESTAMPTZ(3),
    "dischargedById" TEXT,
    "destination" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "hospital_stays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stay_moves" (
    "id" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "wardId" UUID NOT NULL,
    "bedId" UUID,
    "movedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "movedById" TEXT,
    "movedRole" TEXT NOT NULL,

    CONSTRAINT "stay_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sbar_notes" (
    "id" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "situation" TEXT NOT NULL DEFAULT '',
    "background" TEXT NOT NULL DEFAULT '',
    "assessment" TEXT NOT NULL DEFAULT '',
    "recommendation" TEXT NOT NULL DEFAULT '',
    "authorId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sbar_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handovers" (
    "id" UUID NOT NULL,
    "wardId" UUID NOT NULL,
    "fromId" TEXT,
    "toId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'given',
    "note" TEXT NOT NULL DEFAULT '',
    "givenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMPTZ(3),
    "withdrawnAt" TIMESTAMPTZ(3),

    CONSTRAINT "handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handover_items" (
    "id" UUID NOT NULL,
    "handoverId" UUID NOT NULL,
    "stayId" UUID NOT NULL,
    "sbarId" UUID,
    "bedLabel" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "handover_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "wards_name_key" ON "wards"("name");

-- CreateIndex
CREATE INDEX "wards_department_idx" ON "wards"("department");

-- CreateIndex
CREATE UNIQUE INDEX "beds_wardId_label_key" ON "beds"("wardId", "label");

-- CreateIndex
CREATE INDEX "hospital_stays_patientId_admittedAt_idx" ON "hospital_stays"("patientId", "admittedAt");

-- CreateIndex
CREATE INDEX "hospital_stays_wardId_status_idx" ON "hospital_stays"("wardId", "status");

-- CreateIndex
CREATE INDEX "stay_moves_stayId_movedAt_idx" ON "stay_moves"("stayId", "movedAt");

-- CreateIndex
CREATE INDEX "sbar_notes_stayId_createdAt_idx" ON "sbar_notes"("stayId", "createdAt");

-- CreateIndex
CREATE INDEX "handovers_toId_status_idx" ON "handovers"("toId", "status");

-- CreateIndex
CREATE INDEX "handovers_wardId_givenAt_idx" ON "handovers"("wardId", "givenAt");

-- CreateIndex
CREATE UNIQUE INDEX "handover_items_handoverId_stayId_key" ON "handover_items"("handoverId", "stayId");

-- CreateIndex
CREATE UNIQUE INDEX "visit_notes_stayId_key" ON "visit_notes"("stayId");

-- AddForeignKey
ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "hospital_stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beds" ADD CONSTRAINT "beds_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "wards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "wards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_admittedById_fkey" FOREIGN KEY ("admittedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_dischargedById_fkey" FOREIGN KEY ("dischargedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_moves" ADD CONSTRAINT "stay_moves_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "hospital_stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_moves" ADD CONSTRAINT "stay_moves_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "wards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_moves" ADD CONSTRAINT "stay_moves_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_moves" ADD CONSTRAINT "stay_moves_movedById_fkey" FOREIGN KEY ("movedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sbar_notes" ADD CONSTRAINT "sbar_notes_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "hospital_stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sbar_notes" ADD CONSTRAINT "sbar_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "wards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_toId_fkey" FOREIGN KEY ("toId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_handoverId_fkey" FOREIGN KEY ("handoverId") REFERENCES "handovers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "hospital_stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_sbarId_fkey" FOREIGN KEY ("sbarId") REFERENCES "sbar_notes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written (Prisma does not know these). Wards, beds and stays are part of the hospital
-- record: never deleted. Locks keyed on the ward and the bed make "close a ward or bed" and
-- "put a patient there" wait for each other, so a closed bed never gets a patient.

ALTER TABLE "wards" ADD CONSTRAINT "wards_values_valid" CHECK (
  length(btrim("name")) BETWEEN 1 AND 60
  AND length("department") BETWEEN 1 AND 64
);

ALTER TABLE "beds" ADD CONSTRAINT "beds_values_valid" CHECK (
  length(btrim("label")) BETWEEN 1 AND 20
  AND "status" IN ('open', 'closed', 'removed')
  AND (CASE WHEN "status" = 'closed' THEN "closedReason" IN ('cleaning', 'repair', 'infection', 'other') ELSE "closedReason" = '' END)
);

ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_values_valid" CHECK (
  "status" IN ('admitted', 'discharged', 'cancelled')
  AND length("reason") <= 300
  AND length("cancelReason") <= 300
  AND ("destination" IS NULL OR "destination" IN ('home', 'other_hospital', 'care_home', 'other'))
  AND (("status" = 'discharged') = ("dischargedAt" IS NOT NULL))
  AND (("status" = 'discharged') = ("destination" IS NOT NULL))
  AND ("dischargedAt" IS NULL OR "dischargedAt" >= "admittedAt")
  AND (("status" = 'cancelled') = ("cancelledAt" IS NOT NULL))
  AND ("status" <> 'cancelled' OR length(btrim("cancelReason")) > 0)
);

-- One open stay per patient, one patient per bed.
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_one_open_per_patient"
  EXCLUDE USING btree ("patientId" WITH =) WHERE ("status" = 'admitted');
ALTER TABLE "hospital_stays" ADD CONSTRAINT "hospital_stays_one_patient_per_bed"
  EXCLUDE USING btree ("bedId" WITH =) WHERE ("status" = 'admitted');

ALTER TABLE "stay_moves" ADD CONSTRAINT "stay_moves_role_valid" CHECK ("movedRole" IN ('doctor', 'nurse'));

ALTER TABLE "sbar_notes" ADD CONSTRAINT "sbar_notes_values_valid" CHECK (
  length("situation") <= 600 AND length("background") <= 600
  AND length("assessment") <= 600 AND length("recommendation") <= 600
  AND length(btrim("situation" || "background" || "assessment" || "recommendation")) > 0
);

ALTER TABLE "handovers" ADD CONSTRAINT "handovers_values_valid" CHECK (
  "status" IN ('given', 'accepted', 'withdrawn')
  AND (("status" = 'accepted') = ("acceptedAt" IS NOT NULL))
  AND (("status" = 'withdrawn') = ("withdrawnAt" IS NOT NULL))
  AND ("fromId" IS NULL OR "toId" IS NULL OR "fromId" <> "toId")
  AND length("note") <= 300
);

-- A nurse has one open handover per ward at a time.
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_one_open_per_nurse"
  EXCLUDE USING btree ("wardId" WITH =, "fromId" WITH =) WHERE ("status" = 'given');

-- A discharge letter is written by a doctor and is about a stay, not a visit.
ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_letter_valid" CHECK (
  "stayId" IS NULL OR ("authorRole" = 'doctor' AND "appointmentId" IS NULL)
);

CREATE FUNCTION wards_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A ward cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (NEW."id", NEW."department", NEW."createdAt") IS DISTINCT FROM (OLD."id", OLD."department", OLD."createdAt") THEN
      RAISE EXCEPTION 'The department of a ward cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    IF OLD."closedAt" IS NULL AND NEW."closedAt" IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended('ward:' || NEW."id"::text, 0));
      IF EXISTS (SELECT 1 FROM "hospital_stays" WHERE "wardId" = NEW."id" AND "status" = 'admitted') THEN
        RAISE EXCEPTION 'A ward with patients cannot be closed' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER wards_rules
  BEFORE UPDATE OR DELETE ON "wards"
  FOR EACH ROW EXECUTE FUNCTION wards_rules();

CREATE FUNCTION beds_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A bed cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'open' THEN
      RAISE EXCEPTION 'A new bed is open' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE
  IF (NEW."id", NEW."wardId", NEW."createdAt") IS DISTINCT FROM (OLD."id", OLD."wardId", OLD."createdAt") OR OLD."status" = 'removed' THEN
    RAISE EXCEPTION 'This bed cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."status" = 'open' AND NEW."status" <> 'open' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('bed:' || NEW."id"::text, 0));
    IF EXISTS (SELECT 1 FROM "hospital_stays" WHERE "bedId" = NEW."id" AND "status" = 'admitted') THEN
      RAISE EXCEPTION 'A bed with a patient cannot be closed' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER beds_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "beds"
  FOR EACH ROW EXECUTE FUNCTION beds_rules();

-- The ward must be open, and the bed (if any) open and in that ward.
CREATE FUNCTION hospital_stay_place_ok(ward uuid, bed uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('ward:' || ward::text, 0));
  IF NOT EXISTS (SELECT 1 FROM "wards" WHERE "id" = ward AND "closedAt" IS NULL) THEN
    RAISE EXCEPTION 'This ward is closed' USING ERRCODE = 'check_violation';
  END IF;
  IF bed IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('bed:' || bed::text, 0));
    IF NOT EXISTS (SELECT 1 FROM "beds" WHERE "id" = bed AND "wardId" = ward AND "status" = 'open') THEN
      RAISE EXCEPTION 'This bed is not open in this ward' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
END;
$$;

CREATE FUNCTION hospital_stays_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  moving text[] := ARRAY['wardId', 'bedId', 'status', 'dischargedAt', 'dischargedById', 'destination', 'cancelledAt', 'cancelledById', 'cancelReason', 'admittedById'];
  people text[] := ARRAY['admittedById', 'dischargedById', 'cancelledById'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A hospital stay cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'admitted' OR NEW."dischargedById" IS NOT NULL OR NEW."cancelledById" IS NOT NULL THEN
      RAISE EXCEPTION 'A new hospital stay is admitted' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM hospital_stay_place_ok(NEW."wardId", NEW."bedId");
    RETURN NEW;
  END IF;

  -- UPDATE. The admitting doctor never changes (only NULL when the account is deleted).
  IF NEW."admittedById" IS DISTINCT FROM OLD."admittedById" AND NEW."admittedById" IS NOT NULL THEN
    RAISE EXCEPTION 'A hospital stay cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."status" <> 'admitted' THEN
    -- Discharged or cancelled: final. Person columns may only become NULL.
    IF (to_jsonb(NEW) - people) IS DISTINCT FROM (to_jsonb(OLD) - people)
      OR (NEW."dischargedById" IS DISTINCT FROM OLD."dischargedById" AND NEW."dischargedById" IS NOT NULL)
      OR (NEW."cancelledById" IS DISTINCT FROM OLD."cancelledById" AND NEW."cancelledById" IS NOT NULL) THEN
      RAISE EXCEPTION 'A finished hospital stay cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - moving) IS DISTINCT FROM (to_jsonb(OLD) - moving) THEN
    RAISE EXCEPTION 'A hospital stay cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF (NEW."wardId", NEW."bedId") IS DISTINCT FROM (OLD."wardId", OLD."bedId") THEN
    IF NEW."status" <> 'admitted' THEN
      RAISE EXCEPTION 'A patient is moved or discharged, not both at once' USING ERRCODE = 'check_violation';
    END IF;
    PERFORM hospital_stay_place_ok(NEW."wardId", NEW."bedId");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER hospital_stays_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "hospital_stays"
  FOR EACH ROW EXECUTE FUNCTION hospital_stays_rules();

-- Moves, SBAR notes and handover items are written once. Only person columns may become NULL.
CREATE FUNCTION stay_moves_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A bed move cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'movedById') IS DISTINCT FROM (to_jsonb(OLD) - 'movedById') OR NEW."movedById" IS NOT NULL THEN
      RAISE EXCEPTION 'A bed move cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- INSERT: the move matches where the open stay is now.
  IF NOT EXISTS (
    SELECT 1 FROM "hospital_stays" s
    WHERE s."id" = NEW."stayId" AND s."status" = 'admitted' AND s."wardId" = NEW."wardId" AND s."bedId" IS NOT DISTINCT FROM NEW."bedId"
  ) THEN
    RAISE EXCEPTION 'A move must match the open stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER stay_moves_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "stay_moves"
  FOR EACH ROW EXECUTE FUNCTION stay_moves_rules();

CREATE FUNCTION sbar_notes_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'An SBAR note cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'authorId') IS DISTINCT FROM (to_jsonb(OLD) - 'authorId') OR NEW."authorId" IS NOT NULL THEN
      RAISE EXCEPTION 'An SBAR note cannot be changed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "hospital_stays" WHERE "id" = NEW."stayId" AND "status" = 'admitted') THEN
    RAISE EXCEPTION 'SBAR notes are written during a stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sbar_notes_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "sbar_notes"
  FOR EACH ROW EXECUTE FUNCTION sbar_notes_rules();

CREATE FUNCTION handovers_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  moving text[] := ARRAY['status', 'acceptedAt', 'withdrawnAt', 'fromId', 'toId'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A handover cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'given' OR NEW."fromId" IS NULL OR NEW."toId" IS NULL THEN
      RAISE EXCEPTION 'A new handover is given from one nurse to another' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE: given -> accepted or withdrawn, once. Person columns may only become NULL.
  IF (to_jsonb(NEW) - moving) IS DISTINCT FROM (to_jsonb(OLD) - moving)
    OR (NEW."fromId" IS DISTINCT FROM OLD."fromId" AND NEW."fromId" IS NOT NULL)
    OR (NEW."toId" IS DISTINCT FROM OLD."toId" AND NEW."toId" IS NOT NULL)
    OR (NEW."status" IS DISTINCT FROM OLD."status" AND OLD."status" <> 'given')
    OR (NEW."status" = OLD."status" AND (NEW."acceptedAt", NEW."withdrawnAt") IS DISTINCT FROM (OLD."acceptedAt", OLD."withdrawnAt")) THEN
    RAISE EXCEPTION 'A handover cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER handovers_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "handovers"
  FOR EACH ROW EXECUTE FUNCTION handovers_rules();

CREATE FUNCTION handover_items_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'A handover cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "handovers" h JOIN "hospital_stays" s ON s."wardId" = h."wardId"
    WHERE h."id" = NEW."handoverId" AND h."status" = 'given' AND s."id" = NEW."stayId" AND s."status" = 'admitted'
  ) THEN
    RAISE EXCEPTION 'A handover lists the patients in its ward' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."sbarId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "sbar_notes" WHERE "id" = NEW."sbarId" AND "stayId" = NEW."stayId") THEN
    RAISE EXCEPTION 'The SBAR note belongs to another stay' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER handover_items_rules
  BEFORE INSERT OR UPDATE OR DELETE ON "handover_items"
  FOR EACH ROW EXECUTE FUNCTION handover_items_rules();
