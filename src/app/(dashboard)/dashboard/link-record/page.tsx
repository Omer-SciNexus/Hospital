import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CircleCheck, IdCard } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { LINK_CODE_HOURS } from "@/config/patients";
import { hasRole } from "@/config/roles";
import { site } from "@/config/site";
import { formatDay } from "@/lib/utils";
import { allergyOverview } from "@/server/allergies/allergies";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { PatientAllergies } from "@/components/allergies/allergy-forms";
import { LinkRecordForm } from "@/components/patients/link-record-form";
import { PageHeader, Panel } from "@/components/dashboard/page-header";

export const metadata: Metadata = { title: "My hospital record" };

export default async function Page({ searchParams }: { searchParams: Promise<{ code?: string; linked?: string }> }) {
  if (DEMO_MODE) notFound();
  const { user } = await requireSession("/dashboard/link-record");
  if (!hasRole(user.roles, "patient")) notFound();
  const { code, linked } = await searchParams;

  const record = await getDb().patient.findUnique({
    where: { userId: user.id },
    select: { id: true, mrn: true, givenName: true, familyName: true, birthDate: true, linkedAt: true },
  });

  if (record) {
    const allergies = await allergyOverview(record.id);
    return (
      <div>
        <PageHeader eyebrow="Patient portal" title="My hospital record" description="Your online account is linked to your record at the hospital." />
        {linked === "1" && (
          <p role="status" className="mb-6 flex items-center gap-2 rounded-2xl bg-green-50 px-4 py-3 text-sm font-medium text-green-800 dark:bg-green-950 dark:text-green-200">
            <CircleCheck className="size-4 shrink-0" aria-hidden /> Done! Your account is now linked to your hospital record.
          </p>
        )}
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Panel title="Linked record" className="h-fit">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-semibold">
                {record.givenName} {record.familyName}
              </dd>
              <dt className="text-muted-foreground">Birth date</dt>
              <dd>{formatDay(record.birthDate.toISOString())}</dd>
              <dt className="text-muted-foreground">Hospital number</dt>
              <dd className="font-mono">{record.mrn}</dd>
            </dl>
            <p className="mt-4 text-sm text-muted-foreground">Something wrong? Please call us on {site.phone} or visit reception.</p>
          </Panel>
          <PatientAllergies overview={allergies} canReport />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader eyebrow="Patient portal" title="Link my hospital record" description="Already a patient here? Link your online account to your record." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title="Type your code" className="max-w-xl">
          <LinkRecordForm initialCode={(code ?? "").slice(0, 20)} />
        </Panel>
        <Panel title="No code yet?" className="h-fit">
          <IdCard className="size-8 text-primary" aria-hidden />
          <p className="mt-3 text-sm text-muted-foreground">
            Visit our reception with a photo ID (passport, ID card, residence permit or driving licence). After checking it, reception gives you a code.
            It works once, for {LINK_CODE_HOURS} hours.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">We check your ID in person so nobody else can see your records.</p>
        </Panel>
      </div>
    </div>
  );
}
