"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Download, Eye, LoaderCircle, Siren, Trash2 } from "lucide-react";
import { ACCOUNT_DELETION_DAYS, ACCESS_LOG_MONTHS } from "@/config/profile";
import { formatDateTime } from "@/lib/utils";
import { deleteMyAccount } from "@/server/privacy/actions";
import type { AccessLogRow } from "@/server/privacy/access-log-rules";
import { FormError } from "@/components/auth/account/shared";
import { PasswordInput } from "@/components/auth/password-input";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/form-controls";

export function PrivacyCenter({
  accessLog,
  linked,
  canDelete,
  dpoEmail,
}: {
  /** Null when the account has no hospital record. */
  accessLog: AccessLogRow[] | null;
  linked: boolean;
  canDelete: boolean;
  dpoEmail: string;
}) {
  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Privacy & my data"
        description="See who opened your record, download your data, or delete your account."
      />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        {linked && <AccessLog rows={accessLog ?? []} />}
        <Panel title="Download my data" description="Everything your online account holds about you, in one file (JSON).">
          <p className="text-sm text-muted-foreground">
            Account details, contact details, your hospital record details, who opened your record, sign-ins and devices. For a copy of your full medical
            record, write to our data protection officer at <a className="font-semibold text-primary hover:underline" href={`mailto:${dpoEmail}`}>{dpoEmail}</a>.
          </p>
          <Button asChild variant="soft" className="mt-4">
            <a href="/api/account/export" download>
              <Download aria-hidden /> Download my data
            </a>
          </Button>
        </Panel>
        <Panel title="Your rights">
          <p className="text-sm text-muted-foreground">
            You can ask to see, correct or delete your data, and you can object to some uses of it. Read the{" "}
            <Link href="/privacy" className="font-semibold text-primary hover:underline">
              privacy notice
            </Link>{" "}
            or write to <a className="font-semibold text-primary hover:underline" href={`mailto:${dpoEmail}`}>{dpoEmail}</a>. You can also complain to your
            national data protection authority.
          </p>
        </Panel>
        {canDelete ? (
          <DeleteAccount />
        ) : (
          <Panel title="Close a staff account">
            <p className="text-sm text-muted-foreground">Staff accounts are closed by an admin. Please ask an admin.</p>
          </Panel>
        )}
      </div>
    </div>
  );
}

function AccessLog({ rows }: { rows: AccessLogRow[] }) {
  return (
    <Panel
      title="Who opened my record"
      description={`Every time staff opened your hospital record in the last ${ACCESS_LOG_MONTHS} months. We show their role and department, not their name.`}
      className="lg:col-span-2"
      bodyClassName="p-0"
    >
      {rows.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">Nobody has opened your record online yet.</p>
      ) : (
        <ul className="divide-y divide-border" aria-label="Who opened my record">
          {rows.map((r) => (
            <li key={`${r.at}-${r.who}-${r.reason}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
              <span className="w-44 shrink-0 text-muted-foreground" suppressHydrationWarning>
                {formatDateTime(r.at)}
              </span>
              {r.emergency ? (
                <Siren className="size-4 shrink-0 text-red-600" aria-label="Emergency access" />
              ) : (
                <Eye className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="font-semibold">{r.who}</span>
              <span className="min-w-0 flex-1 text-muted-foreground">{r.reason}</span>
              {r.views > 1 && <Badge variant="muted">{r.views} times</Badge>}
              {r.emergency && <Badge variant="red">Emergency</Badge>}
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-border p-5 text-xs text-muted-foreground">
        Emergency access is checked by an admin every time. If something looks wrong, write to our data protection officer.
      </p>
    </Panel>
  );
}

function DeleteAccount() {
  const [password, setPassword] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      setError("");
      const result = await deleteMyAccount({ password, understood: understood as true });
      if (!result.ok) {
        setError(result.error);
        setPassword("");
        return;
      }
      // Signed out everywhere already; a full load clears what the browser still shows.
      window.location.assign("/account-closed");
    });
  }

  return (
    <Panel title="Delete my account" description="Closes your online account now and deletes it for good later.">
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>You are signed out everywhere at once.</li>
        <li>
          After {ACCOUNT_DELETION_DAYS} days we delete your login, contact details, devices and sign-in data, and cancel your upcoming visits. Signing in before then cancels the deletion.
        </li>
        <li>Your hospital record stays with the hospital, because the law requires us to keep medical records.</li>
        <li>Want a copy first? Download your data before you delete.</li>
      </ul>
      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="del-password">Your password</Label>
          <PasswordInput id="del-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          I understand that my online account will be deleted after {ACCOUNT_DELETION_DAYS} days.
        </label>
        <FormError message={error} />
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
          Delete my account
        </Button>
      </form>
    </Panel>
  );
}
