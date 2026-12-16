"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { NewsBand } from "@/config/vitals";
import { chartColors, chartTheme } from "@/lib/chart";
import { pointsOf } from "@/lib/vitals/rules";
import type { PatientVitals, StaffVitals } from "@/server/vitals/vitals";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const BAND_VARIANT: Record<NewsBand, "green" | "coral" | "red"> = { low: "green", low_medium: "coral", medium: "red", high: "red" };

export const isStaffVitals = (v: PatientVitals): v is StaffVitals => "news2" in v;

/** NEWS2 badge, for example "NEWS2 6 · Medium". */
export function NewsBadge({ v }: { v: StaffVitals }) {
  if (v.news2 === null || !v.band) return <Badge variant="muted">No NEWS2 (not all values)</Badge>;
  return (
    <Badge variant={BAND_VARIANT[v.band]}>
      NEWS2 {v.news2} · {v.bandLabel}
    </Badge>
  );
}

/** Staff see values that score NEWS2 points in colour; patients see plain values. */
function tone(points: number | null) {
  if (points === null || points === 0) return "";
  return points >= 3 ? "font-semibold text-red-700 dark:text-red-300" : "font-semibold text-coral-700 dark:text-orange-300";
}

type Item = { label: string; value: string; points: number | null };

export function vitalItems(v: PatientVitals, coloured: boolean): Item[] {
  const p = <T,>(value: T | null, f: (x: T) => number) => (coloured && value !== null ? f(value) : null);
  const items: (Item | null)[] = [
    v.respRate !== null ? { label: "Breathing", value: `${v.respRate}/min`, points: p(v.respRate, pointsOf.respRate) } : null,
    v.spo2 !== null ? { label: "SpO2", value: `${v.spo2}%${v.onOxygen ? " on oxygen" : ""}`, points: p(v.spo2, pointsOf.spo2) } : null,
    v.systolic !== null ? { label: "Blood pressure", value: `${v.systolic}/${v.diastolic} mmHg`, points: p(v.systolic, pointsOf.systolic) } : null,
    v.pulse !== null ? { label: "Pulse", value: `${v.pulse}/min`, points: p(v.pulse, pointsOf.pulse) } : null,
    v.consciousness !== null ? { label: "Awake", value: v.consciousnessLabel ?? v.consciousness, points: p(v.consciousness, pointsOf.consciousness) } : null,
    v.temperature !== null ? { label: "Temperature", value: `${v.temperature.toFixed(1)} °C`, points: p(v.temperature, pointsOf.temperature) } : null,
    v.weightKg !== null ? { label: "Weight", value: `${v.weightKg} kg`, points: null } : null,
    v.painScore !== null ? { label: "Pain", value: `${v.painScore}/10`, points: null } : null,
  ];
  return items.filter((i): i is Item => i !== null);
}

/** One set: when, who, the values, and what happened to it. */
export function VitalsItem({ v, children }: { v: PatientVitals; children?: React.ReactNode }) {
  const staff = isStaffVitals(v) ? v : null;
  const wrong = !!v.enteredInError;
  return (
    <li aria-label={`Vital signs ${v.when}`} className="rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className={cn("text-sm font-semibold", wrong && "text-muted-foreground line-through")}>{v.when}</p>
        <span className="flex flex-wrap gap-1">
          {wrong ? <Badge variant="muted">Entered in error</Badge> : staff && <NewsBadge v={staff} />}
          {staff?.needsReview && <Badge variant="red">Needs review</Badge>}
        </span>
      </div>
      <dl className={cn("mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm", wrong && "text-muted-foreground line-through")}>
        {vitalItems(v, !!staff && !wrong).map((i) => (
          <div key={i.label} className="flex gap-1.5">
            <dt className="text-muted-foreground">{i.label}</dt>
            <dd className={cn("tabular-nums", tone(i.points))}>{i.value}</dd>
          </div>
        ))}
      </dl>
      {v.note && <p className="mt-1 text-sm">Note: {v.note}</p>}
      <p className="mt-1 text-xs text-muted-foreground">
        By {v.recordedBy}
        {v.typedInLater ? ` · typed in ${v.typedInLater}` : ""}
      </p>
      {v.enteredInError && (
        <p className="mt-1 text-xs text-muted-foreground">
          Marked as entered in error {v.enteredInError.when} by {v.enteredInError.by}: {v.enteredInError.reason}
        </p>
      )}
      {staff?.reviewed && (
        <p className="mt-1 text-xs text-muted-foreground">
          Seen by {staff.reviewed.by} {staff.reviewed.when}
          {staff.reviewed.note ? `: ${staff.reviewed.note}` : ""}
        </p>
      )}
      {children}
    </li>
  );
}

/* ------------------------------------------------------------------ charts */

type Series = { key: keyof StaffVitals; name: string; color: string };

function MiniChart({ title, unit, data, series, refLine, domain }: { title: string; unit: string; data: PatientVitals[]; series: Series[]; refLine?: number; domain?: [number, number] }) {
  const points = data.map((v) => ({ ...v, label: v.short }));
  const last = data.at(-1) as StaffVitals | undefined;
  const latest = series.map((s) => last?.[s.key] ?? "–").join("/");
  return (
    <div className="rounded-2xl border border-border p-3">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold">{title}</h3>
        <p className="text-sm font-extrabold tabular-nums">
          {latest} <span className="text-xs font-normal text-muted-foreground">{unit}</span>
        </p>
      </div>
      <div className="h-36" role="img" aria-label={`${title}: ${data.length} readings, latest ${latest} ${unit}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid {...chartTheme.grid} />
            <XAxis dataKey="label" {...chartTheme.axis} fontSize={10} interval="preserveStartEnd" minTickGap={24} />
            <YAxis
              {...chartTheme.axis}
              fontSize={10}
              domain={domain ?? ["auto", "auto"]}
              allowDecimals={unit === "°C" || unit === "kg"}
              tickFormatter={(n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))}
            />
            <Tooltip {...chartTheme.tooltip} cursor={{ stroke: "var(--border)" }} />
            {refLine !== undefined && <ReferenceLine y={refLine} stroke={chartColors.red} strokeDasharray="4 4" />}
            {series.map((s) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} connectNulls isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Line charts of the valid sets, oldest to newest. NEWS2 only for staff. */
export function VitalsCharts({ sets }: { sets: PatientVitals[] }) {
  const valid = sets.filter((v) => !v.enteredInError).reverse();
  const has = (key: keyof PatientVitals) => valid.filter((v) => v[key] !== null).length >= 2;
  const staff = valid.length > 0 && isStaffVitals(valid[0]!);
  const charts = [
    has("pulse") && <MiniChart key="pulse" title="Pulse" unit="/min" data={valid} series={[{ key: "pulse", name: "Pulse", color: chartColors.coral }]} />,
    has("systolic") && (
      <MiniChart
        key="bp"
        title="Blood pressure"
        unit="mmHg"
        data={valid}
        series={[
          { key: "systolic", name: "Top", color: chartColors.blue },
          { key: "diastolic", name: "Bottom", color: chartColors.violet },
        ]}
      />
    ),
    has("spo2") && <MiniChart key="spo2" title="SpO2" unit="%" data={valid} series={[{ key: "spo2", name: "SpO2", color: chartColors.teal }]} />,
    has("temperature") && <MiniChart key="temp" title="Temperature" unit="°C" data={valid} series={[{ key: "temperature", name: "Temperature", color: chartColors.amber }]} />,
    has("respRate") && <MiniChart key="rr" title="Breathing rate" unit="/min" data={valid} series={[{ key: "respRate", name: "Breathing", color: chartColors.green }]} />,
    has("weightKg") && <MiniChart key="weight" title="Weight" unit="kg" data={valid} series={[{ key: "weightKg", name: "Weight", color: chartColors.blue }]} />,
    staff && valid.filter((v) => (v as StaffVitals).news2 !== null).length >= 2 && (
      <MiniChart key="news" title="NEWS2" unit="points" data={valid} series={[{ key: "news2", name: "NEWS2", color: chartColors.red }]} refLine={5} domain={[0, 20]} />
    ),
  ].filter(Boolean);
  if (charts.length === 0) return null;
  return <div className="grid gap-3 md:grid-cols-2">{charts}</div>;
}

/** The newest few sets, then the rest folded away. */
export function VitalsList({ sets, actions }: { sets: PatientVitals[]; actions?: (v: PatientVitals) => React.ReactNode }) {
  const first = sets.slice(0, 5);
  const rest = sets.slice(5);
  return (
    <>
      <ul className="space-y-2" aria-label="Vital signs">
        {first.map((v) => (
          <VitalsItem key={v.id} v={v}>
            {actions?.(v)}
          </VitalsItem>
        ))}
      </ul>
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Older sets ({rest.length})</summary>
          <ul className="mt-2 space-y-2">
            {rest.map((v) => (
              <VitalsItem key={v.id} v={v}>
                {actions?.(v)}
              </VitalsItem>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
