"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Copy, Download, KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { safeNext } from "@/lib/utils";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";
import { FormError } from "./shared";

type Step = { name: "password" } | { name: "scan"; uri: string; qr: string; codes: string[] } | { name: "codes"; codes: string[] };

/** Turns on two-step login: password → scan QR and type one code → save backup codes. */
export function TwoFactorSetup({ next, required }: { next: string | null; required: boolean }) {
  const [step, setStep] = useState<Step>({ name: "password" });

  return (
    <div className="mt-8">
      <ol className="mb-6 flex gap-2 text-xs font-semibold text-muted-foreground" aria-label="Steps">
        {["Confirm it's you", "Scan the code", "Save backup codes"].map((label, i) => {
          const current = ["password", "scan", "codes"].indexOf(step.name);
          return (
            <li key={label} aria-current={i === current ? "step" : undefined} className={i <= current ? "text-primary" : undefined}>
              {i + 1}. {label}
            </li>
          );
        })}
      </ol>
      {step.name === "password" && <PasswordStep onDone={(uri, qr, codes) => setStep({ name: "scan", uri, qr, codes })} />}
      {step.name === "scan" && <ScanStep uri={step.uri} qr={step.qr} onDone={() => setStep({ name: "codes", codes: step.codes })} />}
      {step.name === "codes" && (
        <CodesStep
          codes={step.codes}
          onDone={() => {
            window.location.assign(safeNext(next));
          }}
        />
      )}
      {required && step.name === "password" && (
        <p className="mt-6 text-sm text-muted-foreground">Staff accounts must use two-step login. It protects patient data if your password is ever stolen.</p>
      )}
    </div>
  );
}

function PasswordStep({ onDone }: { onDone: (uri: string, qr: string, codes: string[]) => void }) {
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!password) return setError("Please enter your password.");
    setPending(true);
    setError("");
    const { data, error: failed } = await authClient.twoFactor.enable({ password });
    if (failed || !data || !("totpURI" in data) || !data.totpURI) {
      setPending(false);
      setError(failed?.code === "INVALID_PASSWORD" ? "Your password is not right." : authErrorMessage(failed ?? { code: "UNKNOWN" }));
      return;
    }
    const qr = await QRCode.toDataURL(data.totpURI, { margin: 1, width: 220 });
    onDone(data.totpURI, qr, data.backupCodes ?? []);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="tfs-password">Your password</Label>
        <PasswordInput id="tfs-password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <FormError message={error} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
        Continue
      </Button>
    </form>
  );
}

function ScanStep({ uri, qr, onDone }: { uri: string; qr: string; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const secret = new URL(uri).searchParams.get("secret") ?? "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = code.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(value)) return setError("Type the 6 digits shown in your app.");
    setPending(true);
    setError("");
    const { error: failed } = await authClient.twoFactor.verifyTotp({ code: value });
    setPending(false);
    if (failed) {
      setError(authErrorMessage(failed));
      setCode("");
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Open an authenticator app (for example Google Authenticator or Microsoft Authenticator) and scan this code.
      </p>
      <div className="flex justify-center rounded-2xl bg-white p-4">
        <Image src={qr} alt="QR code for your authenticator app" width={220} height={220} unoptimized />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-primary">Can&apos;t scan? Type this key instead</summary>
        <code className="mt-2 block break-all rounded-xl bg-muted p-3 font-mono">{secret}</code>
      </details>
      <div className="space-y-2">
        <Label htmlFor="tfs-code">6-digit code from the app</Label>
        <Input
          id="tfs-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          className="text-center font-mono text-xl tracking-[0.4em]"
        />
      </div>
      <FormError message={error} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
        Turn on two-step login
      </Button>
    </form>
  );
}

function CodesStep({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = codes.join("\n");

  // Leaving this screen loses the codes for good, so ask before closing the tab.
  useEffect(() => {
    if (saved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  function download() {
    const url = URL.createObjectURL(new Blob([`Backup codes. Each code works once.\n\n${text}\n`], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "backup-codes.txt" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        If you lose your phone, each of these codes lets you sign in once. Keep them somewhere safe, not on the same phone.
        You will not see them again.
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-2xl bg-muted p-4 font-mono text-sm" aria-label="Backup codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Copied"))}>
          <Copy aria-hidden /> Copy
        </Button>
        <Button type="button" variant="outline" onClick={download}>
          <Download aria-hidden /> Download
        </Button>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        I saved my backup codes
      </label>
      <Button size="lg" className="w-full" disabled={!saved} onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
