"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarX, LoaderCircle, Send, UserCheck, UserMinus } from "lucide-react";
import { openPage } from "@/lib/open-page";
import { FAMILY_LEVELS, FAMILY_PROOFS, FAMILY_RELATIONS, type FamilyLevel } from "@/config/family";
import type { FamilyVisit, GrantedAccess } from "@/server/family/family";
import { acceptFamilyInvite, cancelVisitForFamily, endFamilyAccess, endFamilyAtReception, grantFamilyAtReception, inviteFamilyMember } from "@/server/family/actions";
import { FormError } from "@/components/auth/account/shared";
import { useAction } from "@/components/patients/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";

function LevelChoice({ level, setLevel, name }: { level: string; setLevel: (l: FamilyLevel) => void; name: string }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">They may</legend>
      {(Object.keys(FAMILY_LEVELS) as FamilyLevel[]).map((key) => (
        <label key={key} className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm">
          <input type="radio" name={name} className="mt-0.5 accent-[var(--primary)]" checked={level === key} onChange={() => setLevel(key)} />
          <span>
            <span className="font-semibold">{FAMILY_LEVELS[key].label}</span>
            <span className="block text-muted-foreground">{FAMILY_LEVELS[key].description}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** A patient invites someone to their own record. */
export function InviteForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [relation, setRelation] = useState("");
  const [level, setLevel] = useState<FamilyLevel | "">("");
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Invite a family member"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => inviteFamilyMember({ email, relation: relation as never, level: level as FamilyLevel }), "Invite sent", () => {
          setEmail("");
          setRelation("");
          setLevel("");
          router.refresh();
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="fi-email">Their email address</Label>
        <Input id="fi-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="fi-relation">They are my</Label>
        <NativeSelect id="fi-relation" value={relation} onChange={(e) => setRelation(e.target.value)}>
          <option value="">Choose…</option>
          {Object.entries(FAMILY_RELATIONS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <LevelChoice level={level} setLevel={setLevel} name="fi-level" />
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        Send invite
      </Button>
      <p className="text-xs text-muted-foreground">They need an account with this email address to accept. The invite works for 7 days. You can end the access at any time.</p>
    </form>
  );
}

const STATE_LABEL: Record<GrantedAccess["state"], { text: string; variant: "green" | "coral" | "muted" }> = {
  active: { text: "Has access", variant: "green" },
  invited: { text: "Invite sent", variant: "coral" },
  invite_expired: { text: "Invite expired", variant: "muted" },
};

/** People who can see a record. The patient (or reception) can end each one. */
export function GrantedList({ rows, as }: { rows: GrantedAccess[]; as: "patient" | "reception" }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nobody has family access.</p>;
  return (
    <div className="space-y-3">
      <ul className="space-y-3" aria-label="Family access">
        {rows.map((r) => (
          <li key={r.id} className="rounded-2xl border border-border p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{r.who}</p>
                <p className="text-muted-foreground">
                  {r.relation} · {FAMILY_LEVELS[r.level].label} · {r.by === "reception" ? "set up by reception" : "invited online"} · since {r.since}
                </p>
                {r.endsOn && <p className="text-muted-foreground">Ends on {r.endsOn} (16th birthday)</p>}
                {r.state === "active" && <p className="text-muted-foreground">{r.lastOpened ? `Last opened ${r.lastOpened}` : "Not opened yet"}</p>}
              </div>
              <Badge variant={STATE_LABEL[r.state].variant}>{STATE_LABEL[r.state].text}</Badge>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              disabled={pending}
              aria-label={`End access for ${r.who}`}
              onClick={() => {
                if (!window.confirm(`End family access for ${r.who}? They will no longer see anything.`)) return;
                run(() => (as === "patient" ? endFamilyAccess(r.id, "patient") : endFamilyAtReception(r.id)), r.state === "active" ? "Access ended" : "Invite cancelled", () => router.refresh());
              }}
            >
              <UserMinus aria-hidden /> {r.state === "active" ? "End access" : "Cancel invite"}
            </Button>
          </li>
        ))}
      </ul>
      <FormError message={error} />
    </div>
  );
}

/** A family member stops their own access to someone. */
export function LeaveButton({ accessId, name }: { accessId: string; name: string }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  return (
    <div>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Stop your access to ${name}'s record?`)) return;
          run(() => endFamilyAccess(accessId, "family_member"), "Your access ended", () => router.push("/dashboard/family"));
        }}
      >
        <UserMinus aria-hidden /> Stop my access
      </Button>
      <FormError message={error} />
    </div>
  );
}

/** The invited person accepts. On success the person's page opens. */
export function AcceptButton({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="space-y-3">
      <FormError message={error} />
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError("");
            const result = await acceptFamilyInvite(token);
            if (result.ok) return openPage(result.url);
            setError(result.error);
          })
        }
      >
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserCheck aria-hidden />}
        Accept family access
      </Button>
    </div>
  );
}

/** The person's visits, with Cancel for family members who may act. */
export function FamilyVisitList({ accessId, visits, canAct }: { accessId: string; visits: FamilyVisit[]; canAct: boolean }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  if (visits.length === 0) return <p className="text-sm text-muted-foreground">No visits in the last year.</p>;
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border rounded-2xl border border-border" aria-label="Visits">
        {visits.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <span>
              <span className="block font-semibold">{v.when}</span>
              <span className="block text-muted-foreground">
                {v.doctor} · {v.department}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <Badge variant={v.upcoming ? "green" : "muted"}>{v.status}</Badge>
              {canAct && v.canCancel && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={`Cancel visit ${v.when}`}
                  onClick={() => {
                    if (!window.confirm(`Cancel the visit on ${v.when}?`)) return;
                    run(() => cancelVisitForFamily(accessId, v.id), "Visit cancelled", () => router.refresh());
                  }}
                >
                  <CalendarX aria-hidden /> Cancel
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <FormError message={error} />
    </div>
  );
}

/** Reception gives access after checking the family member's ID and the proof of the relationship. */
export function ReceptionFamilyForm({ patientId, child }: { patientId: string; child: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [relation, setRelation] = useState(child ? "parent" : "");
  const [level, setLevel] = useState<FamilyLevel | "">(child ? "act" : "");
  const [proof, setProof] = useState("");
  const [checked, setChecked] = useState(false);
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Give family access"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => grantFamilyAtReception({ patientId, email, relation: relation as never, level: level as FamilyLevel, proof: proof as never, checked: checked as true }),
          "Invite sent",
          () => {
            setEmail("");
            setProof("");
            setChecked(false);
            router.refresh();
          },
        );
      }}
    >
      {child && <p className="rounded-xl bg-muted px-3 py-2 text-xs">This patient is under 16. The access ends by itself on their 16th birthday.</p>}
      <div className="space-y-2">
        <Label htmlFor="rf-email">Family member&apos;s email address</Label>
        <Input id="rf-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="rf-relation">They are the patient&apos;s</Label>
          <NativeSelect id="rf-relation" value={relation} onChange={(e) => setRelation(e.target.value)}>
            <option value="">Choose…</option>
            {Object.entries(FAMILY_RELATIONS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="rf-proof">Proof checked</Label>
          <NativeSelect id="rf-proof" value={proof} onChange={(e) => setProof(e.target.value)}>
            <option value="">Choose…</option>
            {Object.entries(FAMILY_PROOFS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <LevelChoice level={level} setLevel={setLevel} name="rf-level" />
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        I checked this person&apos;s ID and the proof of the relationship, and the patient agreed (or cannot decide for themselves).
      </label>
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        Send invite
      </Button>
    </form>
  );
}
