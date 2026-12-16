import { DEMO_MODE } from "@/config/demo";
import { site } from "@/config/site";
import { describeDevice } from "@/lib/device";
import { audit } from "@/server/audit";
import { getDb } from "@/server/db";
import { listNotesForPatient } from "@/server/notes/notes";
import { staysForPatient } from "@/server/stays/stays";
import { listLabOrdersForPatient } from "@/server/lab/lab";
import { exportConversations } from "@/server/messages/messages";
import { listPrescriptionsForPatient } from "@/server/prescriptions/prescriptions";
import { allergyOverview } from "@/server/allergies/allergies";
import { listVitalsForPatient } from "@/server/vitals/vitals";
import { listGranted, listHeld } from "@/server/family/family";
import { getContactDetails, listRecordAccess } from "@/server/privacy/profile";
import { getSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Only the person's own account activity. Staff work on patient records is not theirs to download here. */
const OWN_ACTIVITY = ["auth.", "account.", "profile.", "appointment.", "doctor."];

/**
 * "Download my data" (GDPR articles 15 and 20): everything the online account holds
 * about the signed-in person, as a JSON file. Logged, like any other access.
 */
export async function GET() {
  if (DEMO_MODE) return new Response("Not found", { status: 404 });
  const session = await getSession();
  if (!session) return new Response("Please sign in", { status: 401 });
  const userId = session.user.id;
  const db = getDb();

  const [user, contact, patient, sessions, devices, activity, visits, doctorProfile] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        emailVerified: true,
        createdAt: true,
        roles: true,
        departments: true,
        privacyNoticeVersion: true,
        privacyNoticeAcceptedAt: true,
        twoFactorEnabled: true,
      },
    }),
    getContactDetails(userId),
    db.patient.findUnique({
      where: { userId },
      select: {
        id: true,
        mrn: true,
        givenName: true,
        familyName: true,
        birthDate: true,
        linkedAt: true,
        departmentCare: { select: { department: true, startedAt: true, endedAt: true }, orderBy: { startedAt: "asc" } },
      },
    }),
    db.session.findMany({ where: { userId }, select: { createdAt: true, expiresAt: true, ipAddress: true, userAgent: true }, orderBy: { createdAt: "desc" } }),
    db.knownDevice.findMany({ where: { userId }, select: { label: true, firstSeenAt: true, lastSeenAt: true }, orderBy: { lastSeenAt: "desc" } }),
    db.auditEvent.findMany({
      where: {
        OR: OWN_ACTIVITY.flatMap((prefix) => [
          { actorId: userId, action: { startsWith: prefix } },
          { targetType: "user", targetId: userId, action: { startsWith: prefix } },
        ]),
      },
      select: { at: true, action: true, ip: true, details: true },
      orderBy: { at: "desc" },
      take: 5000,
    }),
    db.appointment.findMany({
      where: { userId },
      select: {
        ref: true,
        startsAt: true,
        endsAt: true,
        status: true,
        department: true,
        reason: true,
        createdAt: true,
        cancelledAt: true,
        cancelledBy: true,
        cancelReason: true,
        doctor: { select: { name: true, doctorProfile: { select: { displayName: true } } } },
      },
      orderBy: { startsAt: "desc" },
    }),
    db.doctorProfile.findUnique({ where: { userId }, select: { displayName: true, title: true, bio: true, languages: true, education: true, published: true, slug: true } }),
  ]);
  if (!user) return new Response("Please sign in", { status: 401 });

  const now = new Date();
  const data = {
    about: `Your data from your ${site.name} online account, made on ${now.toISOString()}. It includes the signed visit notes, the lab results released to you, your medicines, your allergies and alerts, your vital signs, your hospital stays with their discharge letters and the messages with your care team. The rest of your medical record (for example letters and images) is kept by the hospital; ask our data protection officer at ${site.email} for a copy.`,
    account: user,
    contactDetails: Object.values(contact).some(Boolean) ? contact : null,
    hospitalRecord: patient
      ? {
          hospitalNumber: patient.mrn,
          givenName: patient.givenName,
          familyName: patient.familyName,
          birthDate: patient.birthDate.toISOString().slice(0, 10),
          linkedToThisAccountAt: patient.linkedAt,
          departmentCare: patient.departmentCare,
        }
      : null,
    whoOpenedMyRecord: patient ? await listRecordAccess(patient.id) : [],
    hospitalStays: patient
      ? (await staysForPatient(patient.id)).map((s) => ({
          department: s.department,
          wards: s.wards,
          admitted: s.admitted,
          discharged: s.discharged,
          wentTo: s.destination,
          dischargeLetterSigned: s.letterSigned,
        }))
      : [],
    visitNotes: patient
      ? (await listNotesForPatient(patient.id)).map((n) => ({
          visit: n.visit,
          dischargeLetterFor: n.stay ?? undefined,
          writtenBy: `${n.author}, ${n.authorRole}`,
          department: n.department,
          signed: n.when,
          summary: n.summary,
          diagnosis: n.diagnosis,
          treatmentAndAdvice: n.treatment,
          nextSteps: n.nextSteps,
          corrections: n.corrections.map((c) => ({ added: c.when, by: c.author, text: c.text })),
        }))
      : [],
    // Values only once released, as in the portal; open orders are listed without values.
    labResults: patient
      ? (await listLabOrdersForPatient(patient.id)).map((o) => ({
          tests: o.tests,
          ordered: o.ordered,
          orderedBy: o.orderedBy,
          status: o.status,
          released: o.released,
          comment: o.comment || undefined,
          cancelled: o.cancelled ?? undefined,
          cancelReason: o.cancelReason || undefined,
          values: o.results.flatMap((g) => g.rows.map((r) => ({ test: g.test, name: r.name, value: r.value, unit: r.unit, normalRange: r.range, mark: r.flag }))),
        }))
      : [],
    medicines: patient
      ? (await listPrescriptionsForPatient(patient.id)).map((rx) => ({
          medicine: rx.medicine,
          form: rx.form,
          dose: rx.dose,
          amountEachTime: rx.amount,
          for: rx.reason || undefined,
          prescribed: rx.prescribed,
          prescribedBy: rx.prescribedBy,
          status: rx.status,
          stopped: rx.stopped ?? undefined,
          stopReason: rx.stopReason || undefined,
          repeatsAllowed: rx.repeatsAllowed,
          repeatsLeft: rx.repeatsLeft,
          handOuts: rx.fills.map((f) => ({
            kind: f.kind,
            status: f.statusLabel,
            date: f.when,
            handedOut: f.handled ?? undefined,
            reason: f.declineReason || f.pharmacyReason || undefined,
          })),
        }))
      : [],
    allergiesAndAlerts: patient
      ? await allergyOverview(patient.id).then((o) => ({
          allergies: o.allergies.map((a) => ({
            allergy: a.label,
            reaction: a.reaction || undefined,
            severity: a.severity,
            status: a.statusLabel,
            added: a.added,
            addedBy: a.addedBy,
            confirmed: a.confirmed ?? undefined,
            closed: a.closed ?? undefined,
            reason: a.closeReason || undefined,
          })),
          alerts: o.alerts.map((a) => ({ alert: a.label, note: a.note || undefined, added: a.added, addedBy: a.addedBy, ended: a.ended ?? undefined, reason: a.endReason || undefined })),
          lastChecked: o.lastCheck?.when ?? null,
        }))
      : null,
    vitalSigns: patient
      ? (await listVitalsForPatient(patient.id, 100_000)).map((v) => ({
          measured: v.when,
          breathingPerMinute: v.respRate ?? undefined,
          oxygenSaturationPercent: v.spo2 ?? undefined,
          onOxygen: v.onOxygen || undefined,
          bloodPressure: v.systolic !== null ? `${v.systolic}/${v.diastolic} mmHg` : undefined,
          pulsePerMinute: v.pulse ?? undefined,
          howAwake: v.consciousnessLabel ?? undefined,
          temperatureCelsius: v.temperature ?? undefined,
          weightKg: v.weightKg ?? undefined,
          pain: v.painScore ?? undefined,
          note: v.note || undefined,
          by: v.recordedBy,
          enteredInError: v.enteredInError ?? undefined,
        }))
      : [],
    messages: patient ? await exportConversations(patient.id) : [],
    familyAccess: {
      whoCanSeeMyRecord: patient
        ? (await listGranted(patient.id)).map((a) => ({ who: a.who, relation: a.relation, may: a.level, status: a.state, setUpBy: a.by, since: a.since, endsOn: a.endsOn, lastOpened: a.lastOpened }))
        : [],
      recordsICanSee: (await listHeld(userId)).map((a) => ({ name: a.name, relation: a.relation, may: a.level, endsOn: a.endsOn })),
    },
    visits: visits.map(({ doctor, ...v }) => ({ ...v, doctor: doctor.doctorProfile?.displayName ?? doctor.name })),
    ...(doctorProfile ? { myPublicDoctorProfile: doctorProfile } : {}),
    signedIn: sessions.map((s) => ({ device: describeDevice(s.userAgent), ipAddress: s.ipAddress, signedInAt: s.createdAt, endsAt: s.expiresAt })),
    knownBrowsers: devices.map((d) => ({ device: d.label, firstUsed: d.firstSeenAt, lastUsed: d.lastSeenAt })),
    accountActivity: activity,
  };

  await audit({ action: "account.data_exported", actorId: userId, targetType: "user", targetId: userId });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="my-data-${now.toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
