-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "department" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "startedById" TEXT,
    "startedByRole" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastMessageAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAuthorRole" TEXT NOT NULL,
    "closedAt" TIMESTAMPTZ(3),
    "closedById" TEXT,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "authorId" TEXT,
    "authorRole" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_reads" (
    "conversationId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conversation_reads_pkey" PRIMARY KEY ("conversationId","userId")
);

-- CreateIndex
CREATE INDEX "conversations_department_lastMessageAt_idx" ON "conversations"("department", "lastMessageAt");

-- CreateIndex
CREATE INDEX "conversations_patientId_lastMessageAt_idx" ON "conversations"("patientId", "lastMessageAt");

-- CreateIndex
CREATE INDEX "messages_conversationId_createdAt_idx" ON "messages"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "messages_authorId_createdAt_idx" ON "messages"("authorId", "createdAt");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conversation_reads_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conversation_reads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written (Prisma does not manage these). Messages are part of the patient's record:
-- they are never changed or deleted. The one change allowed is clearing the author link when
-- a patient's online account is deleted (ON DELETE SET NULL); the text and role stay.
CREATE FUNCTION messages_are_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW."authorId" IS NULL
     AND NEW."id" = OLD."id"
     AND NEW."conversationId" = OLD."conversationId"
     AND NEW."authorRole" = OLD."authorRole"
     AND NEW."body" = OLD."body"
     AND NEW."createdAt" = OLD."createdAt" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A message cannot be changed or deleted' USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER messages_are_final
  BEFORE UPDATE OR DELETE ON "messages"
  FOR EACH ROW EXECUTE FUNCTION messages_are_final();

ALTER TABLE "messages" ADD CONSTRAINT "messages_role_valid" CHECK ("authorRole" IN ('patient', 'doctor', 'nurse'));
ALTER TABLE "messages" ADD CONSTRAINT "messages_body_not_empty" CHECK (length(btrim("body")) > 0);
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_roles_valid" CHECK ("startedByRole" IN ('patient', 'doctor', 'nurse') AND "lastAuthorRole" IN ('patient', 'doctor', 'nurse'));
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_subject_not_empty" CHECK (length(btrim("subject")) > 0);
