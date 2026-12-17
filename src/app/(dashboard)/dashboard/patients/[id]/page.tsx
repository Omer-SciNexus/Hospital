import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StaffAllergies } from "@/components/allergies/allergy-forms";
import { RoleGate } from "@/components/dashboard/role-gate";
import { PatientChart } from "@/components/dashboard/clinical/chart/patient-chart";
import { StaffLab } from "@/components/lab/staff-lab";
import { RecordMessages } from "@/components/messages/record-messages";
import { StaffPrescriptions } from "@/components/prescriptions/prescription-forms";
import { StaffNotes } from "@/components/notes/staff-notes";
import { StaffStay } from "@/components/stays/stay-panel";
import { StaffVitals } from "@/components/vitals/vitals-forms";
import { BreakGlass, ClinicalRecord } from "@/components/patients/clinical-record";
import { CLINICAL_ROLES, clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { departmentsBySlug } from "@/config/departments";
import { getClinicalPatient } from "@/data/clinical";
import { allergyOverview } from "@/server/allergies/allergies";
import { audit } from "@/server/audit";
import { contactValues } from "@/server/privacy/profile";
import { getDb } from "@/server/db";
import { listLabOrdersForStaff } from "@/server/lab/lab";
import { listConversationsForRecord } from "@/server/messages/messages";
import { listNotesForStaff, noteVisitChoices } from "@/server/notes/notes";
import { getPatientAccess } from "@/server/patients/access";
import { listPrescriptionsForStaff } from "@/server/prescriptions/prescriptions";
import { letterChoices, staysForStaff, wardChoices } from "@/server/stays/stays";
import { requireAnyRole } from "@/server/session";
import { listVitalsForStaff } from "@/server/vitals/vitals";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  // In real mode the title never shows a patient's name (it lands in browser history).
  if (!DEMO_MODE) return { title: "Patient record" };
  const { id } = await params;
  return { title: getClinicalPatient(id)?.name ?? "Patient chart" };
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ visit?: string; letter?: string }> };

export default async function Page({ params, searchParams }: Props) {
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

  const [departments, careTeam, contact, notes, visits, conversations, labOrders, prescriptions, allergies, vitals, stays, wards, letterStays] = await Promise.all([
    db.departmentCare.findMany({ where: { patientId: patient.id, endedAt: null }, select: { department: true, startedAt: true }, orderBy: { startedAt: "asc" } }),
    db.careTeamMember.findMany({
      where: { patientId: patient.id, endedAt: null },
      select: { role: true, addedAt: true, userId: true, user: { select: { name: true } } },
      orderBy: { addedAt: "asc" },
    }),
    db.patient.findUnique({ where: { id: patient.id }, select: { userId: true, user: { select: { contactDetails: true } } } }),
    listNotesForStaff(user.id, patient.id),
    noteVisitChoices(patient.id),
    role ? listConversationsForRecord({ kind: "staff", userId: user.id, role, viewer }, patient.id) : Promise.resolve([]),
    listLabOrdersForStaff(patient.id),
    listPrescriptionsForStaff(patient.id),
    allergyOverview(patient.id),
    listVitalsForStaff(patient.id),
    staysForStaff(patient.id),
    wardChoices(),
    role === "doctor" ? letterChoices(patient.id) : Promise.resolve([]),
  ]);
  const activeAllergies = allergies.allergies.filter((a) => a.status === "reported" || a.status === "confirmed");
  const safety = {
    allergies: activeAllergies.map((a) => ({ id: a.id, groupCode: a.groupCode, otherName: a.otherName, status: a.status, label: a.label, severity: a.severity })),
    alerts: allergies.alerts.filter((a) => !a.ended).map((a) => (a.note ? `${a.label} (${a.note})` : a.label)),
    checked: !!allergies.lastCheck,
  };
  const myDepartments = viewer.departments.map((slug) => ({ slug, name: departmentsBySlug[slug]?.name ?? slug }));
  // A new note starts on the visit asked for in the link, or else on my latest visit without a note of mine.
  const { visit: asked, letter } = await searchParams;
  const defaultVisitId =
    visits.find((v) => v.id === asked)?.id ?? visits.find((v) => v.doctorId === user.id && !notes.some((n) => n.isMine && n.appointmentId === v.id))?.id ?? null;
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
      allergies={<StaffAllergies patientId={patient.id} overview={allergies} />}
      stay={role ? <StaffStay patientId={patient.id} current={stays.current} past={stays.past} wards={wards} role={role} /> : null}
      vitals={<StaffVitals patientId={patient.id} sets={vitals} isDoctor={role === "doctor"} />}
      notes={
        <StaffNotes
          key={letter ?? "notes"}
          patientId={patient.id}
          notes={notes}
          visits={visits}
          myDepartments={viewer.departments.map((slug) => ({ slug, name: departmentsBySlug[slug]?.name ?? slug }))}
          defaultVisitId={defaultVisitId}
          letterStays={letterStays}
          letterFor={letter ?? null}
        />
      }
      medicines={<StaffPrescriptions patientId={patient.id} prescriptions={prescriptions} myDepartments={myDepartments} isDoctor={role === "doctor"} safety={safety} />}
      lab={<StaffLab patientId={patient.id} orders={labOrders} myDepartments={myDepartments} canRelease={role === "doctor"} />}
      messages={
        <RecordMessages
          patientId={patient.id}
          conversations={conversations}
          myDepartments={viewer.departments.map((slug) => ({ slug, name: departmentsBySlug[slug]?.name ?? slug }))}
          canStart={access.basis !== "emergency" && !!contact?.userId}
          linked={!!contact?.userId}
        />
      }
    />
  );
}
