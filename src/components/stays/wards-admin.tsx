"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BedDouble, DoorClosed, DoorOpen, Plus } from "lucide-react";
import { departments } from "@/config/departments";
import { BED_CLOSED_REASONS, type BedClosedReason, WARD_NAME_MAX } from "@/config/stays";
import type { AdminWard } from "@/server/stays/wards";
import { addWard, addWardBeds, changeBed, closeWard } from "@/server/stays/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";

export function NewWardForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const { pending, error, run } = useAction();
  return (
    <Panel title="Add a ward">
      <form
        noValidate
        aria-label="Add a ward"
        className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addWard({ name, department }), "Ward added", () => {
            setName("");
            setDepartment("");
            router.refresh();
          });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="ward-name">Name</Label>
          <Input id="ward-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={WARD_NAME_MAX} placeholder="For example Ward 3B" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ward-department">Department</Label>
          <NativeSelect id="ward-department" value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">Choose…</option>
            {departments.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={pending}>
          <Plus aria-hidden /> Add ward
        </Button>
        <div className="sm:col-span-3">
          <FormError message={error} />
          <p className="text-xs text-muted-foreground">The department cannot be changed later: its doctors and nurses look after the ward&apos;s patients.</p>
        </div>
      </form>
    </Panel>
  );
}

const STATUS_VARIANT = { open: "green", closed: "coral", removed: "muted" } as const;

export function WardAdminPanel({ ward }: { ward: AdminWard }) {
  const router = useRouter();
  const [labels, setLabels] = useState("");
  const { pending, error, run } = useAction();
  const beds = ward.beds.filter((b) => b.status !== "removed");
  const removed = ward.beds.length - beds.length;

  return (
    <Panel
      title={
        <span className="flex flex-wrap items-center gap-2">
          {ward.name} <span className="font-normal text-muted-foreground">· {ward.departmentName}</span>
          {ward.closed && <Badge variant="muted">Closed</Badge>}
        </span>
      }
      description={`${ward.patients} ${ward.patients === 1 ? "patient" : "patients"} · ${beds.filter((b) => b.status === "open").length} open beds${removed ? ` · ${removed} removed` : ""}`}
      action={
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => closeWard(ward.id, !ward.closed), ward.closed ? "Ward reopened" : "Ward closed", () => router.refresh())}
        >
          {ward.closed ? <DoorOpen aria-hidden /> : <DoorClosed aria-hidden />} {ward.closed ? "Reopen ward" : "Close ward"}
        </Button>
      }
    >
      <section aria-label={`Ward ${ward.name}`}>
        {beds.length === 0 ? (
          <p className="text-sm text-muted-foreground">No beds yet.</p>
        ) : (
          <ul className="divide-y divide-border" aria-label={`Beds in ${ward.name}`}>
            {beds.map((b) => (
              <BedRow key={b.id} bed={b} />
            ))}
          </ul>
        )}
        <form
          noValidate
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => addWardBeds({ wardId: ward.id, labels }),
              "Beds added",
              () => {
                setLabels("");
                router.refresh();
              },
            );
          }}
        >
          <div className="min-w-48 flex-1 space-y-2">
            <Label htmlFor={`beds-${ward.id}`}>Add beds</Label>
            <Input id={`beds-${ward.id}`} value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="1-12, or A1, A2, Side room" />
          </div>
          <Button type="submit" size="sm" variant="soft" disabled={pending}>
            <BedDouble aria-hidden /> Add beds
          </Button>
        </form>
        <FormError message={error} />
      </section>
    </Panel>
  );
}

function BedRow({ bed }: { bed: AdminWard["beds"][number] }) {
  const router = useRouter();
  const current = bed.status === "closed" ? `closed:${bed.reasonCode || "other"}` : bed.status;
  const [choice, setChoice] = useState(current);
  const { pending, error, run } = useAction();
  const id = `bed-${bed.id}`;
  return (
    <li className="py-2.5">
      <form
        noValidate
        className="flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const [status, reason] = choice.split(":") as ["open" | "closed" | "removed", BedClosedReason | undefined];
          if (status === "removed" && !window.confirm(`Remove bed ${bed.label} for good? This cannot be undone.`)) return;
          run(() => changeBed({ bedId: bed.id, status, reason: reason ?? "" }), "Bed saved", () => router.refresh());
        }}
      >
        <span className="w-24 font-semibold">Bed {bed.label}</span>
        <Badge variant={bed.occupied ? "blue" : STATUS_VARIANT[bed.status]}>{bed.status === "closed" ? `Closed: ${bed.reason}` : bed.occupied ? "Patient in it" : "Open"}</Badge>
        <span className="ml-auto flex items-center gap-2">
          <Label htmlFor={id} className="sr-only">
            Bed {bed.label} status
          </Label>
          <NativeSelect id={id} value={choice} onChange={(e) => setChoice(e.target.value)} className="h-9 w-52" disabled={bed.occupied}>
            <option value="open">Open</option>
            {Object.entries(BED_CLOSED_REASONS).map(([value, label]) => (
              <option key={value} value={`closed:${value}`}>
                Closed: {label}
              </option>
            ))}
            <option value="removed">Remove for good</option>
          </NativeSelect>
          <Button type="submit" size="sm" variant="outline" disabled={pending || bed.occupied || choice === current}>
            Save
          </Button>
        </span>
      </form>
      <FormError message={error} />
    </li>
  );
}
