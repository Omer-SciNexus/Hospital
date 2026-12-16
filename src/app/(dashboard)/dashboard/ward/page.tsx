import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BedDouble } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { WardScreen } from "@/components/dashboard/clinical/nurse/ward-screen";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { WardBoardView } from "@/components/stays/ward-board";
import { Button } from "@/components/ui/button";
import { clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { hasRole } from "@/config/roles";
import { requireSession } from "@/server/session";
import { wardChoices } from "@/server/stays/stays";
import { wardBoard, wardsForStaff, whoIsWhere } from "@/server/stays/wards";

export const metadata: Metadata = { title: "Ward board" };

type Props = { searchParams: Promise<{ ward?: string }> };

export default async function Page({ searchParams }: Props) {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["nurse"]}>
        <WardScreen />
      </RoleGate>
    );
  }

  const { user } = await requireSession("/dashboard/ward");
  const viewer = { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
  const role = clinicalRoleOf(viewer.roles);
  if (!role) {
    if (hasRole(viewer.roles, "reception")) return <Reception />;
    notFound();
  }

  const wards = await wardsForStaff(viewer);
  const asked = (await searchParams).ward;
  const selected = wards.find((w) => w.id === asked) ?? wards[0];
  const [board, choices] = selected ? await Promise.all([wardBoard(viewer, selected.id), wardChoices()]) : [null, []];

  return (
    <div>
      <PageHeader
        eyebrow={selected ? selected.departmentName : "Hospital stays"}
        title={selected ? `Ward board: ${selected.name}` : "Ward board"}
        description="Every bed and who is in it. Tiles have a coloured border when the newest NEWS2 score is raised. Doctors admit and discharge on the patient record."
      />
      {wards.length > 1 && (
        <nav aria-label="Wards" className="mb-6 flex flex-wrap gap-2">
          {wards.map((w) => (
            <Button key={w.id} asChild size="sm" variant={w.id === selected?.id ? "primary" : "outline"}>
              <Link href={`/dashboard/ward?ward=${w.id}`} aria-current={w.id === selected?.id ? "page" : undefined}>
                {w.name} ({w.patients})
              </Link>
            </Button>
          ))}
        </nav>
      )}
      {board ? (
        <WardBoardView board={board} choices={choices} role={role} />
      ) : (
        <Panel title="No ward for your departments" className="max-w-2xl">
          <BedDouble className="size-8 text-primary" aria-hidden />
          <p className="mt-3 text-sm text-muted-foreground">None of your departments has an open ward. An admin sets up wards and beds.</p>
        </Panel>
      )}
    </div>
  );
}

/** The front desk sees who is in which ward and bed. Nothing clinical. */
async function Reception() {
  const wards = await whoIsWhere();
  return (
    <div>
      <PageHeader eyebrow="Reception" title="Who is in which ward" description="Patients in hospital now, by ward. For visitors and phone calls: names and places only." />
      <div className="max-w-4xl space-y-6">
        {wards.length === 0 ? (
          <Panel title="Nobody is in hospital right now">
            <p className="text-sm text-muted-foreground">Doctors admit patients from the patient record.</p>
          </Panel>
        ) : (
          wards.map((w) => (
            <Panel key={w.name} title={`${w.name} · ${w.departmentName}`} description={`${w.patients.length} ${w.patients.length === 1 ? "patient" : "patients"}`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm" aria-label={`Patients in ${w.name}`}>
                  <thead className="text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1.5 pr-3 font-semibold">Name</th>
                      <th className="py-1.5 pr-3 font-semibold">Born</th>
                      <th className="py-1.5 pr-3 font-semibold">Hospital number</th>
                      <th className="py-1.5 pr-3 font-semibold">Bed</th>
                      <th className="py-1.5 font-semibold">Since</th>
                    </tr>
                  </thead>
                  <tbody>
                    {w.patients.map((p) => (
                      <tr key={p.id} className="border-t border-border">
                        <td className="py-2 pr-3 font-semibold">{p.name}</td>
                        <td className="py-2 pr-3">{p.birthDate}</td>
                        <td className="py-2 pr-3">{p.mrn}</td>
                        <td className="py-2 pr-3">{p.bed ?? "Waiting"}</td>
                        <td className="py-2">{p.since}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ))
        )}
      </div>
    </div>
  );
}
