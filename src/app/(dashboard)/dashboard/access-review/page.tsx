import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccessReview, type AccessRow } from "@/components/patients/access-review";
import { DEMO_MODE } from "@/config/demo";
import { getDb } from "@/server/db";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Access review" };

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function Page() {
  if (DEMO_MODE) notFound();
  const { user: admin } = await requireRole("admin", "/dashboard/access-review");
  const db = getDb();
  const select = {
    id: true,
    category: true,
    reason: true,
    createdAt: true,
    expiresAt: true,
    userId: true,
    patientId: true,
    reviewedAt: true,
    reviewOutcome: true,
    reviewNote: true,
    reviewedById: true,
    user: { select: { name: true, email: true } },
    patient: { select: { givenName: true, familyName: true, mrn: true } },
  } as const;
  const [open, done] = await Promise.all([
    db.emergencyAccess.findMany({ where: { reviewedAt: null }, select, orderBy: { createdAt: "asc" }, take: 200 }),
    db.emergencyAccess.findMany({ where: { reviewedAt: { gt: new Date(Date.now() - 30 * DAY_MS) } }, select, orderBy: { reviewedAt: "desc" }, take: 100 }),
  ]);

  const reviewerIds = [...new Set(done.map((a) => a.reviewedById).filter((id): id is string => !!id))];
  const reviewers = new Map((await db.user.findMany({ where: { id: { in: reviewerIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const now = new Date();

  const toRow = async (a: (typeof open)[number]): Promise<AccessRow> => ({
    id: a.id,
    staff: a.user.name,
    staffEmail: a.user.email,
    patient: `${a.patient.givenName} ${a.patient.familyName}`,
    mrn: a.patient.mrn,
    category: a.category,
    reason: a.reason,
    createdAt: a.createdAt.toISOString(),
    expiresAt: a.expiresAt.toISOString(),
    active: a.expiresAt > now,
    // How often the record was opened during this access helps to judge whether it was more than needed.
    views: await db.auditEvent.count({
      where: { action: "patient.record_viewed", actorId: a.userId, targetId: a.patientId, at: { gte: a.createdAt, lte: a.expiresAt } },
    }),
    isOwn: a.userId === admin.id,
    review: a.reviewedAt
      ? { outcome: a.reviewOutcome ?? "", note: a.reviewNote, by: reviewers.get(a.reviewedById ?? "") ?? "an admin", at: a.reviewedAt.toISOString() }
      : null,
  });

  return <AccessReview toReview={await Promise.all(open.map(toRow))} reviewed={await Promise.all(done.map(toRow))} />;
}
