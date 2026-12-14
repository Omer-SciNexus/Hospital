import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DEMO_MODE } from "@/config/demo";
import { LINK_CODE_MAX_TRIES } from "@/config/patients";
import { audit } from "@/server/audit";
import { contactValues } from "@/server/privacy/profile";
import { getDb } from "@/server/db";
import { requireRole } from "@/server/session";
import { Panel } from "@/components/dashboard/page-header";
import { GrantedList, ReceptionFamilyForm } from "@/components/family/family-forms";
import { ReceptionRecord } from "@/components/patients/reception-record";
import { MIN_AGE_TO_INVITE } from "@/config/family";
import { ageOn } from "@/lib/family/rules";
import { listGranted } from "@/server/family/family";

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
  const family = await listGranted(patient.id);
  const child = ageOn(patient.birthDate) < MIN_AGE_TO_INVITE;
  return (
    <ReceptionRecord
      record={{ id: patient.id, mrn: patient.mrn, name: `${patient.givenName} ${patient.familyName}`, birthDate: patient.birthDate.toISOString().slice(0, 10) }}
      cares={patient.departmentCare.map((c) => ({ id: c.id, department: c.department, startedAt: c.startedAt.toISOString() }))}
      linkedAt={patient.linkedAt?.toISOString() ?? null}
      contact={contactValues(patient.user?.contactDetails)}
      openCode={code ? { createdAt: code.createdAt.toISOString(), expiresAt: code.expiresAt.toISOString(), idDocument: code.idDocument, failedAttempts: code.failedAttempts } : null}
      family={
        <Panel title="Family access" description="People who can see this record, or act for the patient.">
          <GrantedList rows={family} as="reception" />
          <details className="mt-5 border-t border-border pt-4">
            <summary className="cursor-pointer text-sm font-semibold">Give family access</summary>
            <div className="mt-4">
              <ReceptionFamilyForm patientId={patient.id} child={child} />
            </div>
          </details>
        </Panel>
      }
    />
  );
}
