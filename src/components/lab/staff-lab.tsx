"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Send, ShieldCheck, X } from "lucide-react";
import { LAB_CANCEL_REASON_MAX, LAB_COMMENT_MAX, LAB_NOTE_MAX, LAB_TESTS } from "@/config/lab";
import type { ShownLabOrder } from "@/server/lab/lab";
import { cancelLabTests, orderLabTests, releaseLabResult } from "@/server/lab/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { LabOrderView } from "./lab-order-view";

/**
 * Lab tests on a patient record, for doctors and nurses who may open it: order tests, see the
 * values once the lab finished, release them to the patient (doctors), cancel open orders.
 */
export function StaffLab({
  patientId,
  orders,
  myDepartments,
  canRelease,
}: {
  patientId: string;
  orders: ShownLabOrder[];
  myDepartments: { slug: string; name: string }[];
  canRelease: boolean;
}) {
  const [ordering, setOrdering] = useState(false);
  return (
    <Panel title="Lab tests">
      {ordering ? (
        <OrderForm patientId={patientId} myDepartments={myDepartments} onDone={() => setOrdering(false)} />
      ) : (
        <Button variant="soft" size="sm" onClick={() => setOrdering(true)}>
          <FlaskConical aria-hidden /> Order lab tests
        </Button>
      )}
      <div className="mt-6 space-y-4">
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No lab tests yet.</p>
        ) : (
          orders.map((o) => (
            <LabOrderView
              key={o.id}
              order={o}
              footer={o.status === "ordered" ? <CancelOrder orderId={o.id} /> : o.status === "resulted" && canRelease ? <ReleaseForm orderId={o.id} /> : null}
            />
          ))
        )}
      </div>
    </Panel>
  );
}

function OrderForm({ patientId, myDepartments, onDone }: { patientId: string; myDepartments: { slug: string; name: string }[]; onDone: () => void }) {
  const router = useRouter();
  const [tests, setTests] = useState<string[]>([]);
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState("");
  const [department, setDepartment] = useState(myDepartments[0]?.slug ?? "");
  const { pending, error, run } = useAction();
  const toggle = (code: string) => setTests((t) => (t.includes(code) ? t.filter((c) => c !== code) : [...t, code]));

  return (
    <form
      noValidate
      aria-label="Order lab tests"
      className="space-y-4 rounded-2xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => orderLabTests({ patientId, tests, urgent, note, department: department || undefined }), "Lab tests ordered", () => {
          onDone();
          router.refresh();
        });
      }}
    >
      <fieldset>
        <legend className="text-sm font-semibold">Tests</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {LAB_TESTS.map((t) => (
            <label key={t.code} className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm">
              <input type="checkbox" name="lab-test" value={t.code} className="mt-0.5 size-4 accent-[var(--primary)]" checked={tests.includes(t.code)} onChange={() => toggle(t.code)} />
              <span>
                <span className="font-semibold">{t.name}</span>
                <span className="block text-xs text-muted-foreground">{t.about}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {myDepartments.length > 1 && (
        <div className="space-y-2">
          <Label htmlFor="lo-department">For department</Label>
          <NativeSelect id="lo-department" value={department} onChange={(e) => setDepartment(e.target.value)}>
            {myDepartments.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="lo-note">Note for the lab (optional)</Label>
        <Input id="lo-note" maxLength={LAB_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: fasting since 8 pm" />
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
        Urgent
      </label>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          <Send aria-hidden /> Send to the lab
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Close
        </Button>
      </div>
    </form>
  );
}

export function ReleaseForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Release to the patient"
      className="mt-4 space-y-3 border-t border-border pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => releaseLabResult({ orderId, comment }), "Result released to the patient", () => router.refresh());
      }}
    >
      <Label htmlFor={`lr-comment-${orderId}`}>Comment for the patient (optional)</Label>
      <Textarea
        id={`lr-comment-${orderId}`}
        rows={2}
        maxLength={LAB_COMMENT_MAX}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="For example: All values are fine. No action needed."
      />
      <FormError message={error} />
      <Button type="submit" size="sm" disabled={pending}>
        <ShieldCheck aria-hidden /> Release to the patient
      </Button>
    </form>
  );
}

function CancelOrder({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  if (!open) {
    return (
      <Button size="sm" variant="ghost" className="mt-3" onClick={() => setOpen(true)}>
        <X aria-hidden /> Cancel order
      </Button>
    );
  }
  return (
    <form
      noValidate
      aria-label="Cancel the lab order"
      className="mt-4 space-y-3 border-t border-border pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => cancelLabTests({ orderId, reason }), "Lab order cancelled", () => router.refresh());
      }}
    >
      <Label htmlFor={`lc-reason-${orderId}`}>Why cancel?</Label>
      <Input id={`lc-reason-${orderId}`} maxLength={LAB_CANCEL_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Cancel order
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Keep it
        </Button>
      </div>
    </form>
  );
}
