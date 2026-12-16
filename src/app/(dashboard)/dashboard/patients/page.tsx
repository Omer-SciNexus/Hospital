import type { Metadata } from "next";
import { RoleGate } from "@/components/dashboard/role-gate";
import { PatientsScreen } from "@/components/dashboard/clinical/doctor/patients-screen";
import { MyPatients, type ListPatient } from "@/components/patients/my-patients";
import { CLINICAL_ROLES } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { departmentsBySlug } from "@/config/departments";
import { reportedAllergiesFor } from "@/server/allergies/allergies";
import { listMyPatients } from "@/server/patients/access";
import { requireAnyRole } from "@/server/session";
import { vitalsToReviewFor } from "@/server/vitals/vitals";

export const metadata: Metadata = { title: "Patients" };

type Row = { id: string; mrn: string; givenName: string; familyName: string; birthDate: Date };
const toItem = (p: Row, note: string, until?: Date): ListPatient => ({
  id: p.id,
  mrn: p.mrn,
  name: `${p.givenName} ${p.familyName}`,
  birthDate: p.birthDate.toISOString().slice(0, 10),
  note,
  until: until?.toISOString(),
});

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["doctor"]}>
        <PatientsScreen />
      </RoleGate>
    );
  }
  const { user } = await requireAnyRole(CLINICAL_ROLES, "/dashboard/patients");
  const viewer = { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
  const [lists, reported, scores] = await Promise.all([listMyPatients(viewer), reportedAllergiesFor(viewer), vitalsToReviewFor(viewer)]);
  return (
    <MyPatients
      careTeam={lists.careTeam.map((c) => toItem(c.patient, "Care team"))}
      department={lists.department.map((d) => toItem(d.patient, departmentsBySlug[d.department]?.name ?? d.department))}
      emergency={lists.emergency.map((e) => toItem(e.patient, "Emergency", e.expiresAt))}
      scoresToReview={scores.map((s) => toItem(s.patient, `NEWS2 ${s.score} · ${s.bandLabel} · ${s.when}${s.count > 1 ? ` (${s.count} sets)` : ""}`))}
      allergiesToCheck={reported.map((r) => toItem(r.patient, `Reported: ${r.label}`))}
    />
  );
}
