import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DEMO_MODE } from "@/config/demo";
import { LINK_CODE_MAX_TRIES } from "@/config/patients";
import { audit } from "@/server/audit";
import { contactValues } from "@/server/privacy/profile";
import { getDb } from "@/server/db";
import { requireRole } from "@/server/session";
import { ReceptionRecord } from "@/components/patients/reception-record";

export const metadata: Metadata = { title: "Patient record" };

export default async function Page({ params }: { params: Promise<{ patientId: string }> }) {
  if (DEMO_MODE) notFound();
  const { patientId } = await params;
  const { user } = await requireRole("reception", `/dashboard/reception/${patientId}`);
  const id = z.uuid().safeParse(patientId);
  if (!id.success) notFound();

  const now = new Date();
  const patient = await getDb().patient.findUnique({
    where: { id: id.data },
    select: {
      id: true,
      mrn: true,
      givenName: true,
      familyName: true,
      birthDate: true,
      linkedAt: true,
      user: { select: { contactDetails: true } },
      departmentCare: { where: { endedAt: null }, select: { id: true, department: true, startedAt: true }, orderBy: { startedAt: "asc" } },
      linkCodes: {
        where: { usedAt: null, revokedAt: null, expiresAt: { gt: now }, failedAttempts: { lt: LINK_CODE_MAX_TRIES } },
        select: { createdAt: true, expiresAt: true, idDocument: true, failedAttempts: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
  if (!patient) notFound();
  await audit({ action: "patient.record_viewed", actorId: user.id, actorRole: "reception", targetType: "patient", targetId: patient.id, details: { screen: "reception" } });

  const code = patient.linkCodes[0];
  return (
    <ReceptionRecord
      record={{ id: patient.id, mrn: patient.mrn, name: `${patient.givenName} ${patient.familyName}`, birthDate: patient.birthDate.toISOString().slice(0, 10) }}
      cares={patient.departmentCare.map((c) => ({ id: c.id, department: c.department, startedAt: c.startedAt.toISOString() }))}
      linkedAt={patient.linkedAt?.toISOString() ?? null}
      contact={contactValues(patient.user?.contactDetails)}
      openCode={code ? { createdAt: code.createdAt.toISOString(), expiresAt: code.expiresAt.toISOString(), idDocument: code.idDocument, failedAttempts: code.failedAttempts } : null}
    />
  );
}
