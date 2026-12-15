-- CreateTable
CREATE TABLE "lab_orders" (
    "id" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "tests" TEXT[],
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT NOT NULL DEFAULT '',
    "department" TEXT,
    "orderedById" TEXT,
    "orderedRole" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'ordered',
    "resultedAt" TIMESTAMPTZ(3),
    "resultedById" TEXT,
    "releasedAt" TIMESTAMPTZ(3),
    "releasedById" TEXT,
    "autoReleased" BOOLEAN NOT NULL DEFAULT false,
    "releaseComment" TEXT NOT NULL DEFAULT '',
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "lab_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_results" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "testCode" TEXT NOT NULL,
    "analyteCode" TEXT NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "unit" TEXT NOT NULL,
    "refLow" DECIMAL(14,4),
    "refHigh" DECIMAL(14,4),
    "flag" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "lab_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lab_orders_patientId_createdAt_idx" ON "lab_orders"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "lab_orders_status_createdAt_idx" ON "lab_orders"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "lab_results_orderId_analyteCode_key" ON "lab_results"("orderId", "analyteCode");

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_orderedById_fkey" FOREIGN KEY ("orderedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_resultedById_fkey" FOREIGN KEY ("resultedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "lab_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (Prisma does not know these): allowed values and the order's steps.
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_values_valid" CHECK (
  "status" IN ('ordered', 'resulted', 'released', 'cancelled')
  AND "orderedRole" IN ('doctor', 'nurse')
  AND cardinality("tests") > 0
  AND ("status" NOT IN ('resulted', 'released') OR "resultedAt" IS NOT NULL)
  AND ("status" <> 'released' OR "releasedAt" IS NOT NULL)
  AND ("status" <> 'cancelled' OR ("cancelledAt" IS NOT NULL AND length(btrim("cancelReason")) > 0))
);
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_flag_valid" CHECK ("flag" IN ('normal', 'low', 'high'));

-- A released or cancelled order never changes and no order is deleted. Only the person
-- columns may become NULL, when a staff account is deleted (ON DELETE SET NULL).
CREATE FUNCTION lab_orders_final() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  people text[] := ARRAY['orderedById', 'resultedById', 'releasedById', 'cancelledById'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A lab order cannot be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."status" IN ('released', 'cancelled') AND (to_jsonb(NEW) - people) IS DISTINCT FROM (to_jsonb(OLD) - people) THEN
    RAISE EXCEPTION 'A released or cancelled lab order cannot be changed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."status" = 'resulted' AND NEW."status" NOT IN ('resulted', 'released') THEN
    RAISE EXCEPTION 'A lab order with results can only be released' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER lab_orders_final
  BEFORE UPDATE OR DELETE ON "lab_orders"
  FOR EACH ROW EXECUTE FUNCTION lab_orders_final();

-- Values can be added, changed or removed only while the order waits for the lab.
CREATE FUNCTION lab_results_open_order_only() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  order_status text;
BEGIN
  SELECT "status" INTO order_status FROM "lab_orders" WHERE "id" = COALESCE(NEW."orderId", OLD."orderId") FOR SHARE;
  IF order_status IS DISTINCT FROM 'ordered' THEN
    RAISE EXCEPTION 'Lab values cannot change after the lab finished the order' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER lab_results_open_order_only
  BEFORE INSERT OR UPDATE OR DELETE ON "lab_results"
  FOR EACH ROW EXECUTE FUNCTION lab_results_open_order_only();
