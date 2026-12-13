-- CreateTable
CREATE TABLE "visit_notes" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "appointmentId" UUID,
    "authorId" TEXT NOT NULL,
    "authorRole" TEXT NOT NULL,
    "department" TEXT,
    "summary" TEXT NOT NULL DEFAULT '',
    "diagnosis" TEXT NOT NULL DEFAULT '',
    "treatment" TEXT NOT NULL DEFAULT '',
    "nextSteps" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "signedAt" TIMESTAMPTZ(3),

    CONSTRAINT "visit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visit_note_corrections" (
    "id" UUID NOT NULL,
    "noteId" UUID NOT NULL,
    "authorId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visit_note_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "visit_notes_patientId_signedAt_idx" ON "visit_notes"("patientId", "signedAt");

-- CreateIndex
CREATE INDEX "visit_notes_authorId_signedAt_idx" ON "visit_notes"("authorId", "signedAt");

-- CreateIndex
CREATE INDEX "visit_notes_appointmentId_idx" ON "visit_notes"("appointmentId");

-- CreateIndex
CREATE INDEX "visit_note_corrections_noteId_createdAt_idx" ON "visit_note_corrections"("noteId", "createdAt");

-- AddForeignKey
ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_note_corrections" ADD CONSTRAINT "visit_note_corrections_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "visit_notes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visit_note_corrections" ADD CONSTRAINT "visit_note_corrections_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (Prisma does not manage these). A signed note is part of the medical record:
-- it is never changed or deleted, not even by a bug or a direct SQL statement. Mistakes are
-- fixed with a correction row, and corrections are never changed or deleted either.
CREATE FUNCTION visit_notes_signed_are_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."signedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'A signed visit note cannot be changed or deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER visit_notes_signed_are_final
  BEFORE UPDATE OR DELETE ON "visit_notes"
  FOR EACH ROW EXECUTE FUNCTION visit_notes_signed_are_final();

CREATE FUNCTION visit_note_corrections_are_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A visit note correction cannot be changed or deleted' USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER visit_note_corrections_are_final
  BEFORE UPDATE OR DELETE ON "visit_note_corrections"
  FOR EACH ROW EXECUTE FUNCTION visit_note_corrections_are_final();

ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_role_valid" CHECK ("authorRole" IN ('doctor', 'nurse'));
ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_signed_has_summary" CHECK ("signedAt" IS NULL OR length(btrim("summary")) > 0);
