"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CheckCheck, Save } from "lucide-react";
import { LAB_CANCEL_REASON_MAX } from "@/config/lab";
import { parseLabValue } from "@/lib/lab/rules";
import { cancelLabTestsAtLab, saveLabResults } from "@/server/lab/actions";
import { FormError } from "@/components/auth/account/shared";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";

export interface LabField {
  code: string;
  name: string;
  test: string;
  unit: string;
  range: string;
  value: string;
}

/**
 * The lab enters the values of one order. "Save" keeps them (the order stays open);
 * "Finish" needs every value and sends the result to the doctor. After that nothing changes.
 */
export function LabEntryForm({ orderId, fields }: { orderId: string; fields: LabField[] }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(fields.map((f) => [f.code, f.value])));
  const { pending, error, setError, run } = useAction();
  const tests = [...new Set(fields.map((f) => f.test))];

  function submit(finish: boolean) {
    // Typos are caught here first; the server checks everything again.
    for (const f of fields) {
      const parsed = parseLabValue(values[f.code] ?? "");
      if (parsed && typeof parsed === "object") return setError(`${f.name}: ${parsed.error}`);
    }
    run(() => saveLabResults({ orderId, values, finish }), finish ? "Sent to the doctor" : "Values saved", () => router.refresh());
  }

  return (
    <form
      noValidate
      aria-label="Lab values"
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      {tests.map((test) => (
        <fieldset key={test} className="rounded-2xl border border-border p-4">
          <legend className="px-1 text-sm font-bold">{test}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields
              .filter((f) => f.test === test)
              .map((f) => (
                <div key={f.code} className="space-y-1.5">
                  <Label htmlFor={`lv-${f.code}`}>
                    {f.name} <span className="font-normal text-muted-foreground">({f.unit})</span>
                  </Label>
                  <Input
                    id={`lv-${f.code}`}
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={12}
                    value={values[f.code] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.code]: e.target.value }))}
                    aria-describedby={`lv-${f.code}-range`}
                  />
                  <p id={`lv-${f.code}-range`} className="text-xs text-muted-foreground">
                    {f.range ? `Normal: ${f.range} ${f.unit}` : "No normal range"}
                  </p>
                </div>
              ))}
          </div>
        </fieldset>
      ))}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={pending}>
          <Save aria-hidden /> Save
        </Button>
        <Button type="button" disabled={pending} onClick={() => submit(true)}>
          <CheckCheck aria-hidden /> Finish and send to the doctor
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">After you finish, the values cannot be changed. The doctor checks them before the patient sees them.</p>
    </form>
  );
}

/** The lab cannot do the test, for example because the sample is unusable. */
export function LabCannotTest({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Ban aria-hidden /> Cannot do this test
      </Button>
    );
  }
  return (
    <form
      noValidate
      aria-label="Cannot do this test"
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => cancelLabTestsAtLab({ orderId, reason }), "Order cancelled", () => router.refresh());
      }}
    >
      <Label htmlFor="lab-cancel-reason">Why? The doctor and the patient see this.</Label>
      <Input id="lab-cancel-reason" maxLength={LAB_CANCEL_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: the sample was clotted" />
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Cancel the order
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Back
        </Button>
      </div>
    </form>
  );
}
