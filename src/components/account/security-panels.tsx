"use client";

import { useRouter } from "next/navigation";
import { LoaderCircle, LogOut, Monitor } from "lucide-react";
import { SIGN_IN_HISTORY_DAYS } from "@/config/sign-in";
import { formatDateTime } from "@/lib/utils";
import { signOutEverywhereElse, signOutOtherSession } from "@/server/security/actions";
import type { ActiveSession, SignInEvent, SignInEventKind } from "@/server/security/overview";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/patients/use-action";

/** The browsers where you are signed in now, with a way to sign them out. */
export function SessionsPanel({ sessions }: { sessions: ActiveSession[] }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const others = sessions.filter((s) => !s.current).length;

  return (
    <Panel
      title="Where you are signed in"
      description="Do not recognise a device? Sign it out, then change your password."
      className="lg:col-span-2"
      bodyClassName="p-0"
    >
      <ul className="divide-y divide-border" aria-label="Signed-in devices">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 p-5">
            <Monitor className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                {s.device}
                {s.current && <Badge variant="green">This device</Badge>}
              </p>
              <p className="text-sm text-muted-foreground" suppressHydrationWarning>
                Signed in {formatDateTime(s.signedInAt)}
                {s.ip && ` · IP ${s.ip}`}
              </p>
            </div>
            {!s.current && (
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => signOutOtherSession(s.id), "Device signed out", () => router.refresh())}>
                <LogOut aria-hidden /> Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="space-y-3 border-t border-border p-5">
        <FormError message={error} />
        <Button
          variant="soft"
          disabled={pending || others === 0}
          onClick={() => run(signOutEverywhereElse, "Signed out everywhere else", () => router.refresh())}
        >
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <LogOut aria-hidden />}
          Sign out everywhere else
        </Button>
        <p className="text-xs text-muted-foreground">
          {others === 0 ? "You are not signed in anywhere else." : `Signs out ${others === 1 ? "1 other device" : `${others} other devices`}. This device stays signed in.`}
        </p>
      </div>
    </Panel>
  );
}

const KIND: Record<SignInEventKind, { label: string; variant: "green" | "coral" | "red" }> = {
  signed_in: { label: "Signed in", variant: "green" },
  wrong_password: { label: "Wrong password", variant: "coral" },
  paused: { label: "Sign-in paused", variant: "red" },
};

/** Recent sign-ins and wrong passwords on this account. */
export function SignInHistoryPanel({ events }: { events: SignInEvent[] }) {
  return (
    <Panel
      title="Recent sign-ins"
      description={`Sign-ins and wrong passwords on your account in the last ${SIGN_IN_HISTORY_DAYS} days.`}
      className="lg:col-span-2"
      bodyClassName="p-0"
    >
      {events.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ul className="divide-y divide-border" aria-label="Recent sign-ins">
          {events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
              <span className="w-44 shrink-0 text-muted-foreground" suppressHydrationWarning>
                {formatDateTime(e.at)}
              </span>
              <Badge variant={KIND[e.kind].variant}>{KIND[e.kind].label}</Badge>
              <span className="min-w-0 flex-1">
                {e.device ?? "Unknown browser"}
                {e.ip && <span className="text-muted-foreground"> · IP {e.ip}</span>}
              </span>
              {e.newDevice && <Badge variant="blue">New device</Badge>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
