import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus } from "lucide-react";
import { z } from "zod";
import { PatientAllergies } from "@/components/allergies/allergy-forms";
import { PatientStays } from "@/components/stays/patient-stays";
import { PatientVitalsPanel } from "@/components/vitals/vitals-forms";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { FamilyVisitList, LeaveButton } from "@/components/family/family-forms";
import { LabOrderView } from "@/components/lab/lab-order-view";
import { RepeatButton } from "@/components/prescriptions/prescription-forms";
import { PrescriptionView } from "@/components/prescriptions/prescription-view";
import { ConversationList } from "@/components/messages/conversation-list";
import { NewConversationForm } from "@/components/messages/new-conversation-form";
import { NoteView } from "@/components/notes/note-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { departmentsBySlug } from "@/config/departments";
import { DEMO_MODE } from "@/config/demo";
import { FAMILY_LEVELS, FAMILY_RELATIONS, type FamilyLevel, type FamilyRelation } from "@/config/family";
import { REPLY_PROMISE } from "@/config/messages";
import { allergyOverview } from "@/server/allergies/allergies";
import { staysForPatient } from "@/server/stays/stays";
import { listVitalsForPatient } from "@/server/vitals/vitals";
import { familyVisits, logFamilyView, myAccess } from "@/server/family/family";
import { listLabOrdersForPatient } from "@/server/lab/lab";
import { listPrescriptionsForPatient } from "@/server/prescriptions/prescriptions";
import { hospitalTime } from "@/server/hospital-time";
import { departmentsForPatient, listConversations } from "@/server/messages/messages";
import { listNotesForPatient } from "@/server/notes/notes";
import { requireRole } from "@/server/session";

// The title never shows the person's name (it lands in browser history).
export const metadata: Metadata = { title: "Family member" };

/** What a family member sees of the person they care for: visits, notes, messages. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (DEMO_MODE) notFound();
  const { id } = await params;
  const { user } = await requireRole("patient", `/dashboard/family/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const access = await myAccess(user.id, id);
  if (!access) notFound();

  const canAct = access.level === "act";
  const actor = { kind: "family" as const, userId: user.id, patientId: access.patientId, accessId: access.id, canAct };
  const [visits, notes, conversations, departments, labOrders, medicines, allergies, vitals, stays] = await Promise.all([
    familyVisits(access.patientId, access.patient.userId),
    listNotesForPatient(access.patientId),
    listConversations(actor),
    canAct ? departmentsForPatient(access.patientId) : Promise.resolve([]),
    listLabOrdersForPatient(access.patientId),
    listPrescriptionsForPatient(access.patientId),
    allergyOverview(access.patientId),
    listVitalsForPatient(access.patientId),
    staysForPatient(access.patientId),
  ]);
  await logFamilyView(user.id, access);

  const name = `${access.patient.givenName} ${access.patient.familyName}`;
  const level = FAMILY_LEVELS[access.level as FamilyLevel];
  return (
    <div>
      <Button asChild variant="link" size="sm" className="mb-4">
        <Link href="/dashboard/family">
          <ArrowLeft aria-hidden /> Family access
        </Link>
      </Button>
      <PageHeader
        eyebrow={`${FAMILY_RELATIONS[access.relation as FamilyRelation] ?? access.relation} · family access`}
        title={name}
        description={`${level.description}${access.endsAt ? ` Your access ends on ${hospitalTime(access.endsAt).replace(/ at .*$/, "")}.` : ""}`}
        actions={<Badge variant={canAct ? "green" : "muted"}>{level.label}</Badge>}
      />
      <div className="grid max-w-6xl gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          <Panel title="Visits">
            <FamilyVisitList accessId={access.id} visits={visits} canAct={canAct} />
            {canAct && (
              <Button asChild variant="soft" size="sm" className="mt-4">
                <Link href="/doctors">
                  <CalendarPlus aria-hidden /> Book a visit for {access.patient.givenName}
                </Link>
              </Button>
            )}
            {canAct && <p className="mt-2 text-xs text-muted-foreground">On the doctor&apos;s page, choose {access.patient.givenName} under &ldquo;Who is the visit for?&rdquo;.</p>}
          </Panel>
          <PatientAllergies overview={allergies} canReport={canAct} forAccess={access.id} name={access.patient.givenName} />
          <PatientStays stays={stays} letterWhere="see Visit notes" />
          <PatientVitalsPanel sets={vitals} />
          <Panel title="Medicines">
            <div className="space-y-4">
              {medicines.length === 0 ? (
                <p className="text-sm text-muted-foreground">No medicines yet.</p>
              ) : (
                medicines.map((rx) => <PrescriptionView key={rx.id} rx={rx} forPatient footer={canAct ? <RepeatButton rx={rx} forAccess={access.id} /> : null} />)
              )}
            </div>
          </Panel>
          <Panel title="Lab results">
            <div className="space-y-4">
              {labOrders.length === 0 ? <p className="text-sm text-muted-foreground">No lab tests yet.</p> : labOrders.map((o) => <LabOrderView key={o.id} order={o} forPatient />)}
            </div>
          </Panel>
          <Panel title="Visit notes">
            <div className="space-y-4">
              {notes.length === 0 ? <p className="text-sm text-muted-foreground">No visit notes yet.</p> : notes.map((note) => <NoteView key={note.id} note={note} />)}
            </div>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Messages">
            <ConversationList rows={conversations} empty="No messages yet." />
            {canAct && departments.length > 0 && (
              <div className="mt-5 border-t border-border pt-5">
                <h3 className="mb-3 font-bold">Write for {access.patient.givenName}</h3>
                <NewConversationForm
                  forAccess={access.id}
                  departments={departments.map((slug) => ({ slug, name: departmentsBySlug[slug]?.name ?? slug }))}
                  note={`${REPLY_PROMISE} Your message shows your name.`}
                />
              </div>
            )}
          </Panel>
          <LeaveButton accessId={access.id} name={name} />
        </div>
      </div>
    </div>
  );
}
