"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Search } from "lucide-react";
import { FormError } from "@/components/auth/account/shared";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";

type SearchInput = { mrn: string } | { familyName: string; birthDate: string };

/** Search by family name + birth date, or by hospital number. Used by reception and by clinicians. */
export function PatientSearchForm<Row>({
  search,
  onResults,
}: {
  search: (input: SearchInput) => Promise<{ ok: true; rows: Row[] } | { ok: false; error: string }>;
  onResults: (rows: Row[] | null) => void;
}) {
  const [by, setBy] = useState<"name" | "mrn">("name");
  const [mrn, setMrn] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      setError("");
      const result = await search(by === "mrn" ? { mrn } : { familyName, birthDate });
      if (result.ok) onResults(result.rows);
      else {
        setError(result.error);
        onResults(null);
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <fieldset className="inline-flex rounded-full bg-muted p-1 text-sm font-semibold">
        <legend className="sr-only">Search by</legend>
        {(
          [
            ["name", "Name and birth date"],
            ["mrn", "Hospital number"],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className="cursor-pointer rounded-full px-4 py-1.5 has-[:checked]:bg-surface has-[:checked]:text-primary has-[:checked]:shadow-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500"
          >
            <input
              type="radio"
              name="search-by"
              value={value}
              className="sr-only"
              checked={by === value}
              onChange={() => {
                setBy(value);
                setError("");
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {by === "mrn" ? (
        <div className="space-y-2">
          <Label htmlFor="rs-mrn">Hospital number</Label>
          <Input id="rs-mrn" value={mrn} onChange={(e) => setMrn(e.target.value)} placeholder="AH12345678" autoComplete="off" className="font-mono uppercase" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="rs-family">Family name</Label>
            <Input id="rs-family" value={familyName} onChange={(e) => setFamilyName(e.target.value)} autoComplete="off" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rs-birth">Birth date</Label>
            <Input id="rs-birth" type="date" max={new Date().toISOString().slice(0, 10)} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
          </div>
        </div>
      )}
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Search aria-hidden />}
        Search
      </Button>
    </form>
  );
}
