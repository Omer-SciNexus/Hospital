import Link from "next/link";
import { notFound } from "next/navigation";
import { GraduationCap, Languages, MapPin } from "lucide-react";
import { PATIENT_CHANGE_HOURS } from "@/config/booking";
import { departmentsBySlug } from "@/config/departments";
import { hasRole, isStaff } from "@/config/roles";
import { buildSlots, patientCanChange } from "@/lib/booking/slots";
import { getPublicDoctor, loadSlotRules } from "@/server/booking/doctors";
import { visitWhen } from "@/server/booking/visits";
import { getDb } from "@/server/db";
import { listHeld } from "@/server/family/family";
import { getSession } from "@/server/session";
import { DoctorPortrait } from "@/components/marketing/doctor-card";
import { Breadcrumbs } from "@/components/marketing/page-hero";
import { BookingPanel, type Viewer } from "./booking-panel";

/** Real mode: a published doctor profile from the database, with live free times. */
export async function LiveDoctorPage({ slug, moveId }: { slug: string; moveId?: string }) {
  const doctor = await getPublicDoctor(slug);
  if (!doctor) notFound();
  const session = await getSession();
  const user = session?.user;
  const viewer: Viewer = !user ? "guest" : isStaff(user.roles) || !hasRole(user.roles, "patient") ? "staff" : user.emailVerified ? "patient" : "unverified";

  // "Change time" from My appointments: the visit must be the patient's own and still changeable.
  const moving =
    viewer === "patient" && moveId && /^[0-9a-f-]{36}$/i.test(moveId)
      ? await getDb().appointment.findFirst({ where: { id: moveId, userId: user!.id, status: "booked" }, select: { id: true, startsAt: true, doctorId: true } })
      : null;
  const move = moving && patientCanChange(moving.startsAt) ? moving : null;
  // Family members with "see and act" can book for the people they care for.
  const family = viewer === "patient" && !move ? (await listHeld(user!.id)).filter((a) => a.level === "act").map((a) => ({ id: a.id, name: a.name })) : [];

  const now = new Date();
  const rules = await loadSlotRules(doctor.id, doctor.visitMinutes, now, move?.doctorId === doctor.id ? move.id : undefined);
  const days = buildSlots(rules);
  const depts = doctor.departments.map((s) => departmentsBySlug[s]).filter(Boolean);
  const main = depts[0];

  return (
    <section className="container-page pb-16 pt-8">
      <Breadcrumbs items={[{ label: "Doctors", href: "/doctors" }, { label: doctor.name }]} />
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_420px]">
        <div className="space-y-8">
          <div className="grid gap-6 overflow-hidden rounded-3xl border border-border bg-surface p-4 shadow-soft sm:grid-cols-[240px_1fr] sm:p-5">
            <DoctorPortrait doctor={{ id: doctor.slug, name: doctor.name, title: doctor.title, department: main?.slug ?? "", photo: doctor.photo }} sizes="240px" className="aspect-[4/5] rounded-2xl" />
            <div className="flex flex-col py-2">
              <p className="flex flex-wrap gap-x-3">
                {depts.map((d) => (
                  <Link key={d.slug} href={`/departments/${d.slug}`} className="text-dept w-fit text-xs font-bold uppercase tracking-wider hover:underline" style={{ ["--dept" as string]: d.accent }}>
                    {d.name}
                  </Link>
                ))}
              </p>
              <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{doctor.name}</h1>
              <p className="mt-1 text-muted-foreground">{doctor.title}</p>
              <dl className="mt-auto grid gap-4 pt-6 text-sm sm:grid-cols-2">
                <div>
                  <dt className="flex items-center gap-1.5 text-muted-foreground">
                    <Languages className="size-4" aria-hidden /> Languages
                  </dt>
                  <dd className="mt-1 font-bold">{doctor.languages.join(", ")}</dd>
                </div>
                {main && (
                  <div>
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                      <MapPin className="size-4" aria-hidden /> Location
                    </dt>
                    <dd className="mt-1 font-bold">{main.location}</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>

          {(doctor.bio || doctor.education.length > 0) && (
            <div className="rounded-3xl border border-border bg-surface p-6 shadow-soft sm:p-8">
              {doctor.bio && (
                <>
                  <h2 className="text-xl font-bold">About</h2>
                  <p className="mt-3 whitespace-pre-line leading-relaxed text-muted-foreground">{doctor.bio}</p>
                </>
              )}
              {doctor.education.length > 0 && (
                <>
                  <h3 className="mt-8 flex items-center gap-2 font-bold first:mt-0">
                    <GraduationCap className="size-5 text-primary" aria-hidden /> Qualifications
                  </h3>
                  <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                    {doctor.education.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        <div id="book" className="scroll-mt-24 overflow-hidden rounded-3xl border border-border bg-surface shadow-lift lg:sticky lg:top-24 lg:self-start">
          <BookingPanel
            doctor={{ slug: doctor.slug, name: doctor.name, visitMinutes: doctor.visitMinutes, departments: depts.map((d) => ({ slug: d.slug, name: d.name })) }}
            days={days}
            viewer={viewer}
            move={move ? { id: move.id, when: visitWhen(move.startsAt) } : null}
            changeHours={PATIENT_CHANGE_HOURS}
            family={family}
          />
        </div>
      </div>
    </section>
  );
}
