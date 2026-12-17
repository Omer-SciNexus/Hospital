"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarOff, LoaderCircle, Plus, Save, Trash2, X } from "lucide-react";
import { DAY_END_MINUTE, DAY_START_MINUTE, HOURS_STEP_MINUTES, MAX_BLOCKS_PER_DAY, VISIT_LENGTHS, WEEKDAYS } from "@/config/booking";
import { scheduleSchema } from "@/lib/booking/schemas";
import type { HoursBlock } from "@/lib/booking/slots";
import { minuteLabel, parseMinute } from "@/lib/booking/time";
import { addDaysOff, removeDaysOff, saveSchedule } from "@/server/booking/doctor-actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";

type Block = { weekday: number; start: string; end: string };

const toRow = (b: HoursBlock): Block => ({ weekday: b.weekday, start: minuteLabel(b.startMinute), end: minuteLabel(b.endMinute) });

/** Weekly hours and visit length for one doctor. */
export function WeeklyHoursPanel({ doctorId, hours, visitMinutes }: { doctorId: string; hours: HoursBlock[]; visitMinutes: number }) {
  const router = useRouter();
  const [rows, setRows] = useState<Block[]>(() => hours.map(toRow));
  const [length, setLength] = useState(visitMinutes);
  const [dirty, setDirty] = useState(false);
  const { pending, error, setError, run } = useAction();

  const change = (next: Block[]) => {
    setRows(next);
    setDirty(true);
  };

  function save() {
    const blocks = rows.map((r) => ({ weekday: r.weekday, startMinute: parseMinute(r.start) ?? -1, endMinute: parseMinute(r.end) ?? -1 }));
    const bad = blocks.find((b) => b.startMinute < 0 || b.endMinute < 0 || b.startMinute >= b.endMinute);
    if (bad) {
      setError(`${WEEKDAYS[bad.weekday - 1].label}: please enter a start and an end time, the end after the start`);
      return;
    }
    const parsed = scheduleSchema.safeParse({ visitMinutes: length, hours: blocks });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the hours");
      return;
    }
    run(() => saveSchedule(doctorId, parsed.data), "Hours saved", () => {
      setDirty(false);
      router.refresh();
    });
  }

  return (
    <Panel title="Weekly hours" description="When patients can book you, in hospital time. Each block is split into visits.">
      <div className="mb-5 max-w-xs space-y-2">
        <Label htmlFor="visit-length">Length of one visit</Label>
        <NativeSelect
          id="visit-length"
          value={length}
          onChange={(e) => {
            setLength(Number(e.target.value));
            setDirty(true);
          }}
        >
          {VISIT_LENGTHS.map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </NativeSelect>
      </div>

      <ul className="divide-y divide-border" aria-label="Weekly hours">
        {WEEKDAYS.map(({ day, label }) => {
          const dayRows = rows.map((r, i) => ({ ...r, i })).filter((r) => r.weekday === day);
          return (
            <li key={day} className="grid gap-2 py-3 sm:grid-cols-[120px_1fr] sm:items-start">
              <p className="pt-2 text-sm font-semibold">{label}</p>
              <div className="flex flex-col gap-2">
                {dayRows.length === 0 && <p className="pt-2 text-sm text-muted-foreground">No hours</p>}
                {dayRows.map((r) => (
                  <div key={r.i} className="flex flex-wrap items-center gap-2" role="group" aria-label={`${label} hours`}>
                    <Input
                      type="time"
                      aria-label={`${label} from`}
                      step={HOURS_STEP_MINUTES * 60}
                      min={minuteLabel(DAY_START_MINUTE)}
                      max={minuteLabel(DAY_END_MINUTE)}
                      value={r.start}
                      onChange={(e) => change(rows.map((x, j) => (j === r.i ? { ...x, start: e.target.value } : x)))}
                      className="w-32"
                    />
                    <span className="text-sm text-muted-foreground">to</span>
                    <Input
                      type="time"
                      aria-label={`${label} until`}
                      step={HOURS_STEP_MINUTES * 60}
                      min={minuteLabel(DAY_START_MINUTE)}
                      max={minuteLabel(DAY_END_MINUTE)}
                      value={r.end}
                      onChange={(e) => change(rows.map((x, j) => (j === r.i ? { ...x, end: e.target.value } : x)))}
                      className="w-32"
                    />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${label} ${r.start}–${r.end}`} onClick={() => change(rows.filter((_, j) => j !== r.i))}>
                      <X aria-hidden />
                    </Button>
                  </div>
                ))}
                {dayRows.length < MAX_BLOCKS_PER_DAY && (
                  <Button
                    type="button"
                    variant="link"
                    className="w-fit text-sm"
                    onClick={() => {
                      const last = dayRows.at(-1);
                      const from = last ? Math.min((parseMinute(last.end) ?? 780) + 60, DAY_END_MINUTE - 60) : 9 * 60;
                      change([...rows, { weekday: day, start: minuteLabel(from), end: minuteLabel(Math.min(from + 4 * 60, DAY_END_MINUTE)) }]);
                    }}
                  >
                    <Plus aria-hidden /> Add hours on {label}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={save} disabled={pending || !dirty}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          Save hours
        </Button>
        {dirty && <p className="text-sm text-muted-foreground">You have changes that are not saved.</p>}
      </div>
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </Panel>
  );
}

export interface DaysOffRow {
  id: string;
  firstDay: string;
  lastDay: string;
  label: string;
  note: string;
}

/** Whole days without visits: holiday, training, conference. */
export function DaysOffPanel({ doctorId, daysOff, today }: { doctorId: string; daysOff: DaysOffRow[]; today: string }) {
  const router = useRouter();
  const [firstDay, setFirstDay] = useState("");
  const [lastDay, setLastDay] = useState("");
  const [note, setNote] = useState("");
  // Added and removed here, shown at once: the list does not wait for the page refresh.
  const [added, setAdded] = useState<DaysOffRow[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const { pending, error, run } = useAction();
  const rows = [...daysOff, ...added.filter((a) => !daysOff.some((d) => d.id === a.id))]
    .filter((d) => !removed.includes(d.id))
    .sort((a, b) => a.firstDay.localeCompare(b.firstDay));

  return (
    <Panel title="Days off" description="No visits can be booked on these days.">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No days off planned.</p>
      ) : (
        <ul className="divide-y divide-border" aria-label="Days off">
          {rows.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-2 first:pt-0">
              <CalendarOff className="size-4 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{d.label}</p>
                {d.note && <p className="text-xs text-muted-foreground">{d.note}</p>}
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                aria-label={`Remove days off ${d.label}`}
                onClick={() =>
                  run(
                    () => removeDaysOff(doctorId, d.id),
                    "Days off removed",
                    () => {
                      setRemoved((r) => [...r, d.id]);
                      router.refresh();
                    },
                  )
                }
              >
                <Trash2 aria-hidden /> Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            async () => {
              const result = await addDaysOff(doctorId, { firstDay, lastDay: lastDay || firstDay, note });
              if (result.ok && result.row) setAdded((a) => [...a, result.row!]);
              return result;
            },
            "Days off added",
            () => {
              setFirstDay("");
              setLastDay("");
              setNote("");
              router.refresh();
            },
          );
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="off-first">First day</Label>
          <Input id="off-first" type="date" min={today} value={firstDay} onChange={(e) => setFirstDay(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="off-last">Last day</Label>
          <Input id="off-last" type="date" min={firstDay || today} value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="off-note">Note (only staff see it)</Label>
          <Input id="off-note" maxLength={80} placeholder="For example: holiday" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button type="submit" variant="soft" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          Add
        </Button>
      </form>
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </Panel>
  );
}
