"use client";

import { useState } from "react";
import { Building2, LoaderCircle, Plus, X } from "lucide-react";
import { departments as allDepartments, departmentsBySlug } from "@/config/departments";
import { formatDateTime } from "@/lib/utils";
import { addDepartmentCare, finishDepartmentCare } from "@/server/patients/access-actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Label, NativeSelect } from "@/components/ui/form-controls";
import { useAction } from "./use-action";

export interface CareRow {
  id: string;
  department: string;
  startedAt: string;
}

/** Reception: which departments are caring for the patient. Their doctors and nurses can then open the record. */
export function DepartmentCarePanel({ patientId, cares }: { patientId: string; cares: CareRow[] }) {
  const [department, setDepartment] = useState("");
  const { pending, error, run } = useAction();
  const open = new Set(cares.map((c) => c.department));

  return (
    <Panel title="Under the care of" description="Doctors and nurses of these departments can open the patient's record.">
      {cares.length === 0 ? (
        <p className="text-sm text-muted-foreground">No department yet.</p>
      ) : (
        <ul className="divide-y divide-border" aria-label="Departments caring">
          {cares.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2 first:pt-0">
              <Building2 className="size-4 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{departmentsBySlug[c.department]?.name ?? c.department}</p>
                <p className="text-xs text-muted-foreground" suppressHydrationWarning>
                  since {formatDateTime(c.startedAt)}
                </p>
              </div>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => finishDepartmentCare({ careId: c.id, patientId }), "Care ended")}>
                <X aria-hidden /> End
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        className="mt-5 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addDepartmentCare({ patientId, department }), "Department added", () => setDepartment(""));
        }}
      >
        <div className="min-w-56 flex-1 space-y-2">
          <Label htmlFor="dc-department">Add a department</Label>
          <NativeSelect id="dc-department" value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">Choose…</option>
            {allDepartments
              .filter((d) => !open.has(d.slug))
              .map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name}
                </option>
              ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="soft" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          Add
        </Button>
      </form>
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </Panel>
  );
}
