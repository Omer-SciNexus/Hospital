"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { safeNext } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";
import { FormError } from "./shared";

/** Second sign-in step: the 6-digit code from the authenticator app, or a backup code. */
export function TwoFactorForm() {
  const next = safeNext(useSearchParams().get("next"));
  const [useBackup, setUseBackup] = useState(false);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = code.replace(/\s+/g, "");
    if (!useBackup && !/^\d{6}$/.test(value)) {
      setError("Type the 6 digits shown in your app.");
      return;
    }
    if (useBackup && value.length < 6) {
      setError("Type one of your backup codes.");
      return;
    }
    setPending(true);
    setError("");
    const { error: failed } = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code: value })
      : await authClient.twoFactor.verifyTotp({ code: value });
    setPending(false);
    if (failed) {
      setError(authErrorMessage(failed));
      setCode("");
      return;
    }
    window.location.assign(next);
  }

  return (
    <form onSubmit={submit} noValidate className="mt-8 space-y-5">
      <div className="space-y-2">
        <Label htmlFor="tf-code">{useBackup ? "Backup code" : "6-digit code"}</Label>
        <Input
          id="tf-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode={useBackup ? "text" : "numeric"}
          autoComplete="one-time-code"
          autoFocus
          maxLength={useBackup ? 32 : 7}
          className="text-center font-mono text-xl tracking-[0.4em]"
          aria-describedby="tf-help"
        />
        <p id="tf-help" className="text-sm text-muted-foreground">
          {useBackup ? "Each backup code works once." : "Open your authenticator app and type the code for this site."}
        </p>
      </div>
      <FormError message={error} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
        Continue
      </Button>
      <div className="flex flex-wrap justify-between gap-3 text-sm">
        <button
          type="button"
          className="font-semibold text-primary hover:underline"
          onClick={() => {
            setUseBackup((v) => !v);
            setCode("");
            setError("");
          }}
        >
          {useBackup ? "Use my authenticator app" : "Lost your phone? Use a backup code"}
        </button>
        <Link href="/sign-in" className="font-semibold text-muted-foreground hover:underline">
          Start again
        </Link>
      </div>
    </form>
  );
}
