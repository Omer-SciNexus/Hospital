import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { RoleGate } from "@/components/dashboard/role-gate";
import { PatientChart } from "@/components/dashboard/clinical/chart/patient-chart";
import { BreakGlass, ClinicalRecord } from "@/components/patients/clinical-record";
import { CLINICAL_ROLES, clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { departmentsBySlug } from "@/config/departments";
import { getClinicalPatient } from "@/data/clinical";
import { audit } from "@/server/audit";
import { contactValues } from "@/server/privacy/profile";
import { getDb } from "@/server/db";
import { getPatientAccess } from "@/server/patients/access";
import { requireAnyRole } from "@/server/session";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  // In real mode the title never shows a patient's name (it lands in browser history).
  if (!DEMO_MODE) return { title: "Patient record" };
  const { id } = await params;
  return { title: getClinicalPatient(id)?.name ?? "Patient chart" };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["doctor", "nurse"]}>
        <PatientChart id={id} />
      </RoleGate>
    );
  }

  const { user } = await requireAnyRole(CLINICAL_ROLES, `/dashboard/patients/${id}`);
  const patientId = z.uuid().safeParse(id);
  if (!patientId.success) notFound();
  const db = getDb();
  const patient = await db.patient.findUnique({ where: { id: patientId.data }, select: { id: true, mrn: true, givenName: true, familyName: true, birthDate: true } });
  if (!patient) notFound();

  const viewer = { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
  const role = clinicalRoleOf(viewer.roles);
  const shown = { id: patient.id, mrn: patient.mrn, name: `${patient.givenName} ${patient.familyName}`, birthDate: patient.birthDate.toISOString().slice(0, 10) };
  const access = await getPatientAccess(viewer, patient.id);

  if (!access) {
    await audit({ action: "patient.access_blocked", actorId: user.id, actorRole: role, targetType: "patient", targetId: patient.id });
    return <BreakGlass patient={shown} />;
  }

  const [departments, careTeam, contact] = await Promise.all([
    db.departmentCare.findMany({ where: { patientId: patient.id, endedAt: null }, select: { department: true, startedAt: true }, orderBy: { startedAt: "asc" } }),
    db.careTeamMember.findMany({
      where: { patientId: patient.id, endedAt: null },
      select: { role: true, addedAt: true, userId: true, user: { select: { name: true } } },
      orderBy: { addedAt: "asc" },
    }),
    db.patient.findUnique({ where: { id: patient.id }, select: { userId: true, user: { select: { contactDetails: true } } } }),
  ]);
  await audit({
    action: "patient.record_viewed",
    actorId: user.id,
    actorRole: role,
    targetType: "patient",
    targetId: patient.id,
    details: {
      basis: access.basis,
      // Shown to the patient in "Who opened my record" (role + department, never the name).
      departments: (access.basis === "department" ? access.departments : viewer.departments).join(","),
      ...(access.basis === "emergency" ? { accessId: access.accessId } : {}),
    },
  });

  return (
    <ClinicalRecord
      patient={shown}
      basis={access.basis}
      emergencyUntil={access.basis === "emergency" ? access.expiresAt.toISOString() : null}
      departments={departments.map((d) => ({ name: departmentsBySlug[d.department]?.name ?? d.department, since: d.startedAt.toISOString() }))}
      contact={contactValues(contact?.user?.contactDetails)}
      linked={!!contact?.userId}
      careTeam={careTeam.map((m) => ({ name: m.user.name, role: m.role, since: m.addedAt.toISOString(), isMe: m.userId === user.id }))}
    />
  );
}
