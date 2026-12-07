"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { KeyRound, LoaderCircle, Mail, Pencil, Power, Send, ShieldCheck, ShieldOff, X } from "lucide-react";
import { departments } from "@/config/departments";
import { roleLabels, STAFF_ROLES, type StaffRole } from "@/config/roles";
import { cn, formatDate } from "@/lib/utils";
import { inviteStaff, resetTwoFactor, revokeInvite, setAccountDisabled, updateStaffAccess, type ActionResult } from "@/server/staff/actions";
import { FormError } from "@/components/auth/account/shared";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/form-controls";

export interface StaffRow {
  id: string;
  name: string;
  email: string;
  roles: string[];
  departments: string[];
  twoFactorEnabled: boolean;
  disabled: boolean;
  isSelf: boolean;
}

export interface InviteRow {
  id: string;
  email: string;
  roles: string[];
  expiresAt: string;
}

const deptName = Object.fromEntries(departments.map((d) => [d.slug, d.name]));
const staffRolesOf = (roles: string[]) => roles.filter((r): r is StaffRole => (STAFF_ROLES as readonly string[]).includes(r));

/** Admin screen: invite staff, change their access, switch accounts off, reset two-step login. */
export function StaffAdmin({ staff, invites }: { staff: StaffRow[]; invites: InviteRow[] }) {
  return (
    <div>
      <PageHeader eyebrow="Admin" title="Staff accounts" description="Staff join by invitation only. Every change here is written to the audit log." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-6">
          <StaffList staff={staff} />
          {invites.length > 0 && <InviteList invites={invites} />}
        </div>
        <InviteForm />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ shared form */

function AccessFields({ roles, setRoles, depts, setDepts }: { roles: StaffRole[]; setRoles: (r: StaffRole[]) => void; depts: string[]; setDepts: (d: string[]) => void }) {
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Roles</legend>
        <div className="grid grid-cols-2 gap-2">
          {STAFF_ROLES.map((r) => (
            <label key={r} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50 dark:has-[:checked]:bg-brand-950">
              <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={roles.includes(r)} onChange={() => setRoles(toggle(roles, r))} />
              {roleLabels[r]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">
          Departments <span className="font-normal text-muted-foreground">({depts.length} chosen)</span>
        </legend>
        <div className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-2">
          {departments.map((d) => (
            <label key={d.slug} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-muted">
              <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={depts.includes(d.slug)} onChange={() => setDepts(toggle(depts, d.slug))} />
              {d.name}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Doctors and nurses see the patients of these departments.</p>
      </fieldset>
    </>
  );
}

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const run = (action: () => Promise<ActionResult>, success: string, after?: () => void) =>
    start(async () => {
      setError("");
      const result = await action();
      if (result.ok) {
        toast.success(success);
        after?.();
      } else setError(result.error);
    });
  return { pending, error, run, setError };
}

/* ------------------------------------------------------------ invite */

function InviteForm() {
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [depts, setDepts] = useState<string[]>([]);
  const { pending, error, run } = useAction();

  return (
    <Panel title="Invite a staff member" description="They get an email with a link to choose a password." className="h-fit">
      <form
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => inviteStaff({ email, roles, departments: depts }), `Invite sent to ${email}`, () => {
            setEmail("");
            setRoles([]);
            setDepts([]);
          });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="inv-email">Work email</Label>
          <Input id="inv-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <AccessFields roles={roles} setRoles={setRoles} depts={depts} setDepts={setDepts} />
        <FormError message={error} />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          Send invite
        </Button>
      </form>
    </Panel>
  );
}

function InviteList({ invites }: { invites: InviteRow[] }) {
  const { pending, run } = useAction();
  return (
    <Panel title="Waiting invites" description="Not used yet.">
      <ul className="divide-y divide-border">
        {invites.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
            <Mail className="size-4 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{i.email}</p>
              <p className="text-xs text-muted-foreground">
                {staffRolesOf(i.roles).map((r) => roleLabels[r]).join(", ")} · works until {formatDate(i.expiresAt)}
              </p>
            </div>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => revokeInvite(i.id), "Invite cancelled")}>
              <X aria-hidden /> Cancel
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* ------------------------------------------------------------ staff list */

type Pending = { kind: "edit" | "reset" | "disable" | "enable"; row: StaffRow } | null;

function StaffList({ staff }: { staff: StaffRow[] }) {
  const [open, setOpen] = useState<Pending>(null);
  return (
    <Panel title={`Staff (${staff.length})`} bodyClassName="p-0">
      {staff.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">No staff accounts yet. Send the first invite.</p>
      ) : (
        <ul className="divide-y divide-border">
          {staff.map((s) => (
            <li key={s.id} className={cn("flex flex-col gap-3 p-5 md:flex-row md:items-center", s.disabled && "opacity-60")}>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {s.name}
                  {s.isSelf && <Badge variant="muted">You</Badge>}
                  {s.disabled && <Badge variant="red">Switched off</Badge>}
                  {!s.twoFactorEnabled && !s.disabled && <Badge variant="coral">Two-step login not set up</Badge>}
                </p>
                <p className="truncate text-sm text-muted-foreground">{s.email}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {staffRolesOf(s.roles).map((r) => (
                    <Badge key={r}>{roleLabels[r]}</Badge>
                  ))}
                  {s.departments.slice(0, 3).map((d) => (
                    <Badge key={d} variant="outline">
                      {deptName[d] ?? d}
                    </Badge>
                  ))}
                  {s.departments.length > 3 && <Badge variant="outline">+{s.departments.length - 3}</Badge>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button variant="outline" size="sm" onClick={() => setOpen({ kind: "edit", row: s })}>
                  <Pencil aria-hidden /> Access
                </Button>
                {!s.isSelf && s.twoFactorEnabled && (
                  <Button variant="outline" size="sm" onClick={() => setOpen({ kind: "reset", row: s })}>
                    <ShieldOff aria-hidden /> Reset two-step
                  </Button>
                )}
                {!s.isSelf && (
                  <Button variant={s.disabled ? "soft" : "outline"} size="sm" onClick={() => setOpen({ kind: s.disabled ? "enable" : "disable", row: s })}>
                    <Power aria-hidden /> {s.disabled ? "Switch on" : "Switch off"}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {open?.kind === "edit" && <EditAccessDialog row={open.row} onClose={() => setOpen(null)} />}
      {open && open.kind !== "edit" && <ConfirmDialog pending={open} onClose={() => setOpen(null)} />}
    </Panel>
  );
}

function EditAccessDialog({ row, onClose }: { row: StaffRow; onClose: () => void }) {
  const [roles, setRoles] = useState<StaffRole[]>(staffRolesOf(row.roles));
  const [depts, setDepts] = useState<string[]>(row.departments);
  const { pending, error, run } = useAction();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>Access for {row.name}</DialogTitle>
        <DialogDescription>Saving signs them out, so the new access applies at once.</DialogDescription>
        <div className="mt-6 space-y-5">
          <AccessFields roles={roles} setRoles={setRoles} depts={depts} setDepts={setDepts} />
          <FormError message={error} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={() => run(() => updateStaffAccess({ userId: row.id, roles, departments: depts }), "Access saved", onClose)}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const confirmText = {
  reset: {
    title: "Reset two-step login?",
    body: "Use this when someone lost their phone. They are signed out now and set up their authenticator app again at the next sign-in. They get an email about it.",
    button: "Reset two-step login",
    done: "Two-step login reset",
  },
  disable: {
    title: "Switch off this account?",
    body: "They are signed out everywhere at once and cannot sign in until you switch the account on again. They get an email about it.",
    button: "Switch off",
    done: "Account switched off",
  },
  enable: {
    title: "Switch this account on again?",
    body: "They can sign in again with their password and authenticator app.",
    button: "Switch on",
    done: "Account switched on",
  },
} as const;

function ConfirmDialog({ pending: p, onClose }: { pending: NonNullable<Pending>; onClose: () => void }) {
  const kind = p.kind as keyof typeof confirmText;
  const text = confirmText[kind];
  const { pending, error, run } = useAction();
  const action = () => (kind === "reset" ? resetTwoFactor(p.row.id) : setAccountDisabled(p.row.id, kind === "disable"));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogTitle>{text.title}</DialogTitle>
        <DialogDescription>
          {p.row.name} · {p.row.email}
        </DialogDescription>
        <p className="mt-4 text-sm">{text.body}</p>
        <FormError message={error} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={kind === "enable" ? "primary" : "danger"} disabled={pending} onClick={() => run(action, text.done, onClose)}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : kind === "reset" ? <KeyRound aria-hidden /> : <Power aria-hidden />}
            {text.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
