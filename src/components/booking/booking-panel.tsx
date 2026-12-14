"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { VISIT_REASON_MAX } from "@/config/booking";
import type { SlotDay } from "@/lib/booking/slots";
import { formatDayKey } from "@/lib/booking/time";
import { cn } from "@/lib/utils";
import { bookVisit } from "@/server/booking/visit-actions";
import { FormError } from "@/components/auth/account/shared";
import { Button } from "@/components/ui/button";
import { Label, NativeSelect, Textarea } from "@/components/ui/form-controls";

export type Viewer = "guest" | "patient" | "unverified" | "staff";

const PAGE = 7;

export function BookingPanel({
  doctor,
  days,
  viewer,
  move,
  changeHours,
  family = [],
}: {
  doctor: { slug: string; name: string; visitMinutes: number; departments: { slug: string; name: string }[] };
  days: SlotDay[];
  viewer: Viewer;
  move: { id: string; when: string } | null;
  changeHours: number;
  /** People this patient may book for (family access with "see and act"). */
  family?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const firstFree = Math.max(0, days.findIndex((d) => d.slots.length));
  const [page, setPage] = useState(Math.floor(firstFree / PAGE));
  const [day, setDay] = useState(days[firstFree]?.day ?? "");
  const [start, setStart] = useState("");
  const [department, setDepartment] = useState(doctor.departments[0]?.slug ?? "");
  const [reason, setReason] = useState("");
  const [forAccess, setForAccess] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  // `moved` is kept here: after the move the page reloads, the old visit is gone and `move` becomes null.
  const [done, setDone] = useState<{ ref: string; when: string; moved: boolean; forAccess: string; forName: string } | null>(null);

  const pages = Math.ceil(days.length / PAGE);
  const shown = days.slice(page * PAGE, page * PAGE + PAGE);
  const slots = useMemo(() => days.find((d) => d.day === day)?.slots ?? [], [days, day]);
  const anyFree = days.some((d) => d.slots.length);
  const returnTo = `/doctors/${doctor.slug}${move ? `?move=${move.id}` : ""}#book`;

  async function confirm() {
    setError("");
    if (!start) {
      setError("Please choose a time.");
      return;
    }
    setPending(true);
    const result = await bookVisit({ doctorSlug: doctor.slug, department, start, reason, moveId: move?.id, forAccess: forAccess || undefined });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      if (result.taken) {
        setStart("");
        router.refresh();
      }
      return;
    }
    const time = slots.find((s) => s.start === start)?.time;
    setDone({ ref: result.ref, when: `${formatDayKey(day, "long")} at ${time}`, moved: !!move, forAccess, forName: family.find((f) => f.id === forAccess)?.name ?? "" });
    router.refresh();
  }

  if (done) {
    return (
      <div className="p-6 text-center sm:p-8" role="status">
        <CalendarCheck className="mx-auto size-12 text-primary" aria-hidden />
        <h2 className="mt-3 text-2xl font-extrabold">{done.moved ? "Your visit is moved" : done.forName ? `${done.forName} is booked` : "You're booked"}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {doctor.name} on <span className="font-semibold text-foreground">{done.when}</span>. We sent you an email.
        </p>
        <p className="mt-3 inline-block rounded-full bg-muted px-3 py-1 font-mono text-xs">Reference {done.ref}</p>
        <Button asChild className="mt-6 w-full">
          <Link href={done.forAccess ? `/dashboard/family/${done.forAccess}` : "/dashboard/appointments"}>{done.forAccess ? `See ${done.forName}'s visits` : "See my appointments"}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="p-5 sm:p-6">
      <h2 className="text-xl font-bold">{move ? "Choose a new time" : "Book a visit"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {move ? `Now: ${move.when}. ` : ""}
        {doctor.visitMinutes}-minute visit at the hospital. Times are hospital time.
      </p>

      {!anyFree ? (
        <p className="mt-6 rounded-2xl bg-muted p-4 text-sm">There are no free times online right now. Please call us, or look again in a few days.</p>
      ) : (
        <>
          {doctor.departments.length > 1 && (
            <div className="mt-5 space-y-2">
              <Label htmlFor="bk-department">Department</Label>
              <NativeSelect id="bk-department" value={department} onChange={(e) => setDepartment(e.target.value)}>
                {doctor.departments.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          <div className="mt-5 flex items-center justify-between">
            <p className="text-sm font-semibold" id="bk-day-label">
              Day
            </p>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="icon" aria-label="Earlier days" disabled={page === 0} onClick={() => setPage(page - 1)}>
                <ChevronLeft aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Later days" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
                <ChevronRight aria-hidden />
              </Button>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1.5" role="group" aria-labelledby="bk-day-label">
            {shown.map((d) => {
              const [weekday, date, month] = formatDayKey(d.day).replace(",", "").split(" ");
              const free = d.slots.length > 0;
              return (
                <button
                  key={d.day}
                  type="button"
                  disabled={!free}
                  aria-pressed={d.day === day}
                  aria-label={`${formatDayKey(d.day, "long")}${free ? `, ${d.slots.length} free` : ", no free times"}`}
                  onClick={() => {
                    setDay(d.day);
                    setStart("");
                  }}
                  className={cn(
                    "flex flex-col items-center rounded-xl border py-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                    d.day === day ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-brand-400",
                  )}
                >
                  <span>{weekday}</span>
                  <span className="text-base font-bold">{date}</span>
                  <span>{month}</span>
                </button>
              );
            })}
          </div>

          <p className="mt-5 text-sm font-semibold" id="bk-time-label">
            Time {day && <span className="font-normal text-muted-foreground">· {formatDayKey(day, "long")}</span>}
          </p>
          {slots.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No free times on this day.</p>
          ) : (
            <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-labelledby="bk-time-label">
              {slots.map((s) => (
                <button
                  key={s.start}
                  type="button"
                  aria-pressed={s.start === start}
                  onClick={() => setStart(s.start)}
                  className={cn(
                    "rounded-xl border py-2 text-sm font-semibold transition-colors",
                    s.start === start ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-brand-400",
                  )}
                >
                  {s.time}
                </button>
              ))}
            </div>
          )}

          {viewer === "patient" && (
            <>
              {!move && family.length > 0 && (
                <div className="mt-5 space-y-2">
                  <Label htmlFor="bk-for">Who is the visit for?</Label>
                  <NativeSelect id="bk-for" value={forAccess} onChange={(e) => setForAccess(e.target.value)}>
                    <option value="">Me</option>
                    {family.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}
              {!move && (
                <div className="mt-5 space-y-2">
                  <Label htmlFor="bk-reason">Reason for the visit (optional)</Label>
                  <Textarea id="bk-reason" rows={2} maxLength={VISIT_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="A few words for the doctor" />
                  <p className="text-xs text-muted-foreground">Only the doctor and reception see this.</p>
                </div>
              )}
              <div className="mt-4">
                <FormError message={error} />
              </div>
              <Button type="button" className="mt-4 w-full" disabled={pending || !start} onClick={confirm}>
                {pending && <LoaderCircle className="animate-spin" aria-hidden />}
                {move ? "Move my visit" : "Book this time"}
              </Button>
              <p className="mt-3 text-center text-xs text-muted-foreground">You can change or cancel online until {changeHours} hours before.</p>
            </>
          )}
        </>
      )}

      {viewer === "guest" && (
        <div className="mt-6 space-y-2">
          <Button asChild className="w-full">
            <Link href={`/sign-in?next=${encodeURIComponent(returnTo)}`}>Sign in to book</Link>
          </Button>
          <Button asChild variant="ghost" className="w-full">
            <Link href="/sign-up">New here? Create an account</Link>
          </Button>
        </div>
      )}
      {viewer === "unverified" && <p className="mt-6 rounded-2xl bg-muted p-4 text-sm">Please confirm your email address first. We sent you a link when you signed up.</p>}
      {viewer === "staff" && <p className="mt-6 rounded-2xl bg-muted p-4 text-sm">Staff accounts can&apos;t book visits. To book for yourself, use a patient account.</p>}
    </div>
  );
}
