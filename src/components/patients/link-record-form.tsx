"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Link2, LoaderCircle } from "lucide-react";
import { normalizeLinkCode } from "@/lib/link-code";
import { linkMyRecord } from "@/server/patients/actions";
import { FormError } from "@/components/auth/account/shared";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form-controls";

/** The patient types the code from reception and their birth date. */
export function LinkRecordForm({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [birthDate, setBirthDate] = useState("");
  const [codeError, setCodeError] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    // A typo is caught here, so it does not count as a wrong try.
    if (!normalizeLinkCode(code)) {
      setCodeError("The code has 10 letters and numbers, for example 7KQ2M-X9PDA.");
      return;
    }
    setCodeError("");
    if (!birthDate) {
      setError("Please enter your birth date.");
      return;
    }
    start(async () => {
      const result = await linkMyRecord({ code, birthDate });
      if (result.ok) router.replace("/dashboard/link-record?linked=1");
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="lr-code">Code from reception</Label>
        <Input
          id="lr-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          placeholder="XXXXX-XXXXX"
          aria-invalid={!!codeError}
          aria-describedby={codeError ? "lr-code-error" : undefined}
          className="font-mono text-lg uppercase tracking-widest"
        />
        <FieldError id="lr-code-error" message={codeError} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="lr-birth">Your birth date</Label>
        <Input id="lr-birth" type="date" max={new Date().toISOString().slice(0, 10)} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
      </div>
      <FormError message={error} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Link2 aria-hidden />}
        Link my record
      </Button>
    </form>
  );
}
