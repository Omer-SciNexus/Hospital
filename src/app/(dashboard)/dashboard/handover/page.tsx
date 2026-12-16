import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { HandoverScreen } from "@/components/dashboard/clinical/nurse/handover-screen";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { GiveHandover, HandoverHistory, IncomingHandovers, WardPatients } from "@/components/stays/handover-view";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { hasRole } from "@/config/roles";
import { requireSession } from "@/server/session";
import { handoverPage, handoversWaitingFor, handoverWards, logHandoverViews } from "@/server/stays/handover";

export const metadata: Metadata = { title: "Handover" };

type Props = { searchParams: Promise<{ ward?: string }> };

export default async function Page({ searchParams }: Props) {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["nurse"]}>
        <HandoverScreen />
      </RoleGate>
    );
  }

  const { user } = await requireSession("/dashboard/handover");
  // Handover is the nurses' job; doctors see the ward on the ward board.
  if (!hasRole(user.roles, "nurse")) redirect("/dashboard/ward");
  const viewer = { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };

  const [wards, incoming] = await Promise.all([handoverWards(viewer), handoversWaitingFor(viewer)]);
  const asked = (await searchParams).ward;
  const selected = wards.find((w) => w.id === asked) ?? wards[0];
  const page = selected ? await handoverPage(viewer, selected.id) : null;
  // The handovers waiting for me show SBAR notes too: logged like the ward's own patients.
  for (const h of incoming) await logHandoverViews(viewer, viewer.departments.join(","), h.items.map((i) => i.patientId));

  return (
    <div>
      <PageHeader
        eyebrow={selected ? selected.name : "Nurses"}
        title="Handover"
        description="SBAR for every patient, then hand the ward over to the incoming nurse, who confirms. Handovers are kept and never changed."
      />
      {wards.length > 1 && (
        <nav aria-label="Wards" className="mb-6 flex flex-wrap gap-2">
          {wards.map((w) => (
            <Button key={w.id} asChild size="sm" variant={w.id === selected?.id ? "primary" : "outline"}>
              <Link href={`/dashboard/handover?ward=${w.id}`} aria-current={w.id === selected?.id ? "page" : undefined}>
                {w.name}
              </Link>
            </Button>
          ))}
        </nav>
      )}
      <div className="space-y-6">
        <IncomingHandovers handovers={incoming} />
        {page ? (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
            <WardPatients wardName={page.ward.name} patients={page.patients} />
            <div className="space-y-6">
              <GiveHandover wardId={page.ward.id} wardName={page.ward.name} nurses={page.nurses} mine={page.mine} missingSbar={page.patients.filter((p) => !p.sbar).length} />
              <HandoverHistory handovers={page.history} />
            </div>
          </div>
        ) : (
          <Panel title="No ward for your departments" className="max-w-2xl">
            <ClipboardList className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">None of your departments has an open ward. An admin sets up wards and beds.</p>
          </Panel>
        )}
      </div>
    </div>
  );
}
