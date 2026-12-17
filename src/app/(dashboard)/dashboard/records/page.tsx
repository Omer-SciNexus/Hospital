import type { Metadata } from "next";
import Link from "next/link";
import { FileHeart } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { RecordsScreen } from "@/components/dashboard/patient/records-screen";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { NoteView } from "@/components/notes/note-view";
import { PatientStays } from "@/components/stays/patient-stays";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { getDb } from "@/server/db";
import { listNotesForPatient } from "@/server/notes/notes";
import { requireRole } from "@/server/session";
import { staysForPatient } from "@/server/stays/stays";

export const metadata: Metadata = { title: DEMO_MODE ? "Results & records" : "My visit notes" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["patient"]}>
        <RecordsScreen />
      </RoleGate>
    );
  }

  const { user } = await requireRole("patient", "/dashboard/records");
  const record = await getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } });
  const [notes, stays] = record ? await Promise.all([listNotesForPatient(record.id), staysForPatient(record.id)]) : [[], []];

  return (
    <div>
      <PageHeader
        eyebrow="My health"
        title="My visit notes"
        description="What your doctors and nurses wrote after your visits, and your discharge letters after a hospital stay. A note appears here as soon as it is signed. Notes are never changed; corrections are added below with their date."
      />
      <div className="max-w-3xl space-y-4">
        <PatientStays stays={stays} letterWhere="see below" />
        {!record ? (
          <Panel title="Link your hospital record first">
            <FileHeart className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              Visit notes belong to your hospital record. Ask our reception for a code at your next visit, then link your record to see your notes here.
            </p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/link-record">Link my hospital record</Link>
            </Button>
          </Panel>
        ) : notes.length === 0 ? (
          <Panel title="No visit notes yet">
            <p className="text-sm text-muted-foreground">After a visit, your doctor or nurse shares their notes with you here. We send you an email when a new note is ready.</p>
          </Panel>
        ) : (
          notes.map((note) => <NoteView key={note.id} note={note} />)
        )}
      </div>
    </div>
  );
}
