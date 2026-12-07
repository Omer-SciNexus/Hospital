"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Link2, LoaderCircle, Search, UserPlus } from "lucide-react";
import { formatDay } from "@/lib/utils";
import { addPatient, findPatients, type PatientRow } from "@/server/patients/actions";
import { FormError } from "@/components/auth/account/shared";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";

const today = () => new Date().toISOString().slice(0, 10);

/** Reception: find a patient record or register a new one, then open it to make a code. */
export function ReceptionDesk() {
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  return (
    <div>
      <PageHeader
        eyebrow="Reception"
        title="Patient records"
        description="Find the patient's record, check their ID, then give them a one-time code to link their online account."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-6">
          <SearchForm onResults={setRows} />
          {rows && <Results rows={rows} />}
        </div>
        <RegisterForm />
      </div>
    </div>
  );
}

function SearchForm({ onResults }: { onResults: (rows: PatientRow[] | null) => void }) {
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
      const result = await findPatients(by === "mrn" ? { mrn } : { familyName, birthDate });
      if (result.ok) onResults(result.rows);
      else {
        setError(result.error);
        onResults(null);
      }
    });
  }

  return (
    <Panel title="Find a record">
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
              <Input id="rs-birth" type="date" max={today()} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
            </div>
          </div>
        )}
        <FormError message={error} />
        <Button type="submit" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Search aria-hidden />}
          Search
        </Button>
      </form>
    </Panel>
  );
}

function Results({ rows }: { rows: PatientRow[] }) {
  return (
    <Panel title={rows.length === 1 ? "1 record found" : `${rows.length} records found`} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">No record matches. Check the spelling, or register the patient.</p>
      ) : (
        <ul className="divide-y divide-border" aria-label="Search results">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/dashboard/reception/${r.id}`} className="flex items-center gap-3 p-5 hover:bg-muted">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-sm text-muted-foreground">
                    Born {formatDay(r.birthDate)} · <span className="font-mono">{r.mrn}</span>
                  </p>
                </div>
                {r.linked && (
                  <Badge variant="green">
                    <Link2 aria-hidden /> Online account
                  </Badge>
                )}
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RegisterForm() {
  const router = useRouter();
  const [givenName, setGivenName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [error, setError] = useState("");
  const [existingId, setExistingId] = useState<string | undefined>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      setError("");
      setExistingId(undefined);
      const result = await addPatient({ givenName, familyName, birthDate });
      if (result.ok) {
        router.push(`/dashboard/reception/${result.id}`);
        return;
      }
      setError(result.error);
      setExistingId(result.existingId);
    });
  }

  return (
    <Panel title="Register a new patient" description="Search first, so nobody gets two records." className="h-fit">
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="rp-given">First name</Label>
          <Input id="rp-given" value={givenName} onChange={(e) => setGivenName(e.target.value)} autoComplete="off" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="rp-family">Family name</Label>
          <Input id="rp-family" value={familyName} onChange={(e) => setFamilyName(e.target.value)} autoComplete="off" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="rp-birth">Birth date</Label>
          <Input id="rp-birth" type="date" max={today()} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
        </div>
        <p className="text-xs text-muted-foreground">Copy the names exactly as they are written on the ID document.</p>
        <FormError message={error} />
        {existingId && (
          <Button asChild variant="soft" size="sm">
            <Link href={`/dashboard/reception/${existingId}`}>Open the existing record</Link>
          </Button>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
          Register patient
        </Button>
      </form>
    </Panel>
  );
}
