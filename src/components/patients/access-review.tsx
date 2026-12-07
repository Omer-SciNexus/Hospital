"use client";

import { useState } from "react";
import { CircleCheck, Eye, LoaderCircle, ShieldAlert } from "lucide-react";
import { BREAK_GLASS_REASONS, REVIEW_OUTCOMES, type BreakGlassReason, type ReviewOutcome } from "@/config/access";
import { formatDateTime } from "@/lib/utils";
import { reviewAccess } from "@/server/patients/access-actions";
import { FormError } from "@/components/auth/account/shared";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label, Textarea } from "@/components/ui/form-controls";
import { useAction } from "./use-action";

export interface AccessRow {
  id: string;
  staff: string;
  staffEmail: string;
  patient: string;
  mrn: string;
  category: string;
  reason: string;
  createdAt: string;
  expiresAt: string;
  active: boolean;
  views: number;
  isOwn: boolean;
  review: { outcome: string; note: string | null; by: string; at: string } | null;
}

/** Admin: check every "break the glass" access. Open ones first. */
export function AccessReview({ toReview, reviewed }: { toReview: AccessRow[]; reviewed: AccessRow[] }) {
  const [open, setOpen] = useState<AccessRow | null>(null);
  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Access review"
        description="Every time a doctor or nurse opens a patient outside their care team and departments, it appears here. Check that each reason fits."
      />
      <div className="space-y-6">
        <AccessList title={`To review (${toReview.length})`} rows={toReview} empty="Nothing to review." onReview={setOpen} />
        <AccessList title="Reviewed in the last 30 days" rows={reviewed} empty="No reviews yet." />
      </div>
      {open && <ReviewDialog row={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function AccessList({ title, rows, empty, onReview }: { title: string; rows: AccessRow[]; empty: string; onReview?: (row: AccessRow) => void }) {
  return (
    <Panel title={title} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border" aria-label={title}>
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 p-5 md:flex-row md:items-start">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {r.staff}
                  <span className="text-sm font-normal text-muted-foreground">opened</span>
                  {r.patient} <span className="font-mono text-sm font-normal">{r.mrn}</span>
                  {r.active && <Badge variant="red">Open now</Badge>}
                  {r.review && <Badge variant={r.review.outcome === "justified" ? "green" : "red"}>{REVIEW_OUTCOMES[r.review.outcome as ReviewOutcome]}</Badge>}
                </p>
                <p className="text-sm">
                  <span className="font-semibold">{BREAK_GLASS_REASONS[r.category as BreakGlassReason] ?? r.category}:</span> {r.reason}
                </p>
                <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground" suppressHydrationWarning>
                  <span>{r.staffEmail}</span>
                  <span>
                    {formatDateTime(r.createdAt)} to {formatDateTime(r.expiresAt)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="size-3.5" aria-hidden /> opened {r.views} {r.views === 1 ? "time" : "times"}
                  </span>
                </p>
                {r.review && (
                  <p className="text-xs text-muted-foreground" suppressHydrationWarning>
                    Reviewed by {r.review.by}, {formatDateTime(r.review.at)}
                    {r.review.note ? `: ${r.review.note}` : ""}
                  </p>
                )}
              </div>
              {onReview &&
                (r.isOwn ? (
                  <p className="text-xs text-muted-foreground">Your own access. Another admin must review it.</p>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => onReview(r)}>
                    <ShieldAlert aria-hidden /> Review
                  </Button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ReviewDialog({ row, onClose }: { row: AccessRow; onClose: () => void }) {
  const [outcome, setOutcome] = useState<ReviewOutcome | "">("");
  const [note, setNote] = useState("");
  const { pending, error, run } = useAction();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>Review emergency access</DialogTitle>
        <DialogDescription>
          {row.staff} opened {row.patient}. Reason: {row.reason}
        </DialogDescription>
        <fieldset className="mt-6 space-y-2">
          <legend className="text-sm font-semibold">Was it justified?</legend>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(REVIEW_OUTCOMES).map(([value, label]) => (
              <label
                key={value}
                className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50 dark:has-[:checked]:bg-brand-950"
              >
                <input type="radio" name="outcome" className="size-4 accent-[var(--primary)]" checked={outcome === value} onChange={() => setOutcome(value as ReviewOutcome)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 space-y-2">
          <Label htmlFor="rv-note">Note {outcome === "not_justified" ? "(needed: what happens next)" : "(optional)"}</Label>
          <Textarea id="rv-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="min-h-20" />
        </div>
        <FormError message={error} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={() => run(() => reviewAccess({ id: row.id, outcome: outcome as ReviewOutcome, note }), "Review saved", onClose)}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <CircleCheck aria-hidden />}
            Save review
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
