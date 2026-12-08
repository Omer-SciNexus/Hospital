"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { departments, departmentsBySlug } from "@/config/departments";
import type { PublicDoctor } from "@/server/booking/doctors";
import { DoctorCard } from "@/components/marketing/doctor-card";
import { NativeSelect } from "@/components/ui/form-controls";

/** The real doctor list: published profiles from the database. */
export function LiveDoctorDirectory({ doctors, initialDepartment }: { doctors: PublicDoctor[]; initialDepartment: string }) {
  const [q, setQ] = useState("");
  const [department, setDepartment] = useState(departmentsBySlug[initialDepartment] ? initialDepartment : "");
  const [language, setLanguage] = useState("");

  const languages = useMemo(() => [...new Set(doctors.flatMap((d) => d.languages))].sort(), [doctors]);
  const inUse = useMemo(() => new Set(doctors.flatMap((d) => d.departments)), [doctors]);
  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    return doctors.filter((d) => {
      if (department && !d.departments.includes(department)) return false;
      if (language && !d.languages.includes(language)) return false;
      if (!term) return true;
      const depts = d.departments.map((s) => departmentsBySlug[s]);
      return [d.name, d.title, ...depts.flatMap((x) => [x?.name, ...(x?.conditions ?? [])])].join(" ").toLowerCase().includes(term);
    });
  }, [doctors, q, department, language]);
  const filtered = !!(q.trim() || department || language);

  return (
    <section className="container-page py-10">
      <div className="grid gap-3 rounded-3xl border border-border bg-surface p-4 shadow-soft md:grid-cols-[1.4fr_1fr_1fr]">
        <label className="relative">
          <span className="sr-only">Search doctors</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, specialty or condition"
            className="h-11 w-full rounded-xl border border-border bg-surface pl-10 pr-4 text-sm focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15"
          />
        </label>
        <NativeSelect aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">All departments</option>
          {departments
            .filter((d) => inUse.has(d.slug))
            .map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
        </NativeSelect>
        <NativeSelect aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>
          <option value="">Any language</option>
          {languages.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          <span className="font-bold text-foreground">{results.length}</span> {results.length === 1 ? "doctor" : "doctors"}
        </p>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setDepartment("");
              setLanguage("");
            }}
            className="flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            <X className="size-4" aria-hidden /> Clear filters
          </button>
        )}
      </div>

      {results.length ? (
        <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="Doctors">
          {results.map((d) => (
            <li key={d.slug}>
              <DoctorCard doctor={{ id: d.slug, name: d.name, title: d.title, department: department || d.departments[0] || "", photo: d.photo, languages: d.languages }} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-10 rounded-3xl border border-dashed border-border py-16 text-center">
          <h2 className="text-xl font-bold">{doctors.length ? "No doctors match those filters" : "Online booking opens soon"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{doctors.length ? "Try another language or department, or clear the filters." : "Our doctors are setting up their profiles. Until then, please call us to book."}</p>
        </div>
      )}
    </section>
  );
}
