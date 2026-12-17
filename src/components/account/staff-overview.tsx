import Link from "next/link";
import { BedDouble, CalendarCheck, CalendarClock, ClipboardList, FileSearch, FlaskConical, IdCard, Pill, ShieldCheck, Users } from "lucide-react";
import { STAFF_IDLE_MINUTES, STAFF_SESSION_HOURS } from "@/config/roles";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";

/** Real-mode home for staff. Their work screens appear here as each part gets a real backend. */
export function StaffOverview({
  name,
  isAdmin,
  isReception,
  isClinical,
  isDoctor,
  isLab,
  isPharmacist,
  reviewsWaiting,
  visitsToday,
  labWaiting,
  pharmacyWaiting,
  scoresWaiting,
  isNurse = false,
  handoversWaiting = 0,
}: {
  name: string;
  isAdmin: boolean;
  isReception: boolean;
  isClinical: boolean;
  isDoctor: boolean;
  isLab: boolean;
  isPharmacist: boolean;
  reviewsWaiting: number;
  /** Lab orders waiting for the lab. */
  labWaiting: number;
  /** Hand-outs waiting at the pharmacy. */
  pharmacyWaiting: number;
  /** Patients whose NEWS2 warning score waits for a doctor. */
  scoresWaiting: number;
  isNurse?: boolean;
  /** Handovers given to this nurse that wait for their confirmation. */
  handoversWaiting?: number;
  /** Booked visits today: the doctor's own, or all of them for reception. */
  visitsToday: number;
}) {
  const first = name.trim().split(/\s+/)[0];
  return (
    <div>
      <PageHeader eyebrow="Staff" title={`Hello, ${first}`} description="Your work screens open here step by step, as each part of the system goes live." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {isDoctor && (
          <Panel title="My schedule">
            <CalendarClock className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              {visitsToday === 0 ? "No visits booked with you today." : `${visitsToday} ${visitsToday === 1 ? "visit" : "visits"} booked with you today.`} Set your hours and days off here.
            </p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/schedule">Open my schedule</Link>
            </Button>
          </Panel>
        )}
        {isReception && (
          <Panel title="Visits today">
            <CalendarCheck className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              {visitsToday === 0 ? "No visits booked today." : `${visitsToday} ${visitsToday === 1 ? "visit" : "visits"} booked today.`} Check patients in when they arrive.
            </p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/visits">Open visits</Link>
            </Button>
          </Panel>
        )}
        {isClinical && (
          <Panel title="Patients">
            <Users className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Your care team, your departments&apos; patients, and search.</p>
            {scoresWaiting > 0 && (
              <p className="mt-2 text-sm font-semibold text-red-700 dark:text-red-300">
                {scoresWaiting} {scoresWaiting === 1 ? "patient has a warning score" : "patients have a warning score"} (NEWS2) waiting for a doctor.
              </p>
            )}
            <Button asChild variant={scoresWaiting ? "primary" : "soft"} size="sm" className="mt-4">
              <Link href="/dashboard/patients">Open patients</Link>
            </Button>
          </Panel>
        )}
        {isClinical && (
          <Panel title="Wards">
            <BedDouble className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Beds and patients of your departments&apos; wards{isNurse ? ", and the shift handover" : ""}.</p>
            {handoversWaiting > 0 && (
              <p className="mt-2 text-sm font-semibold text-red-700 dark:text-red-300">
                {handoversWaiting === 1 ? "A handover is" : `${handoversWaiting} handovers are`} waiting for you to confirm.
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="soft" size="sm">
                <Link href="/dashboard/ward">Open ward board</Link>
              </Button>
              {isNurse && (
                <Button asChild variant={handoversWaiting ? "primary" : "outline"} size="sm">
                  <Link href="/dashboard/handover">Open handover</Link>
                </Button>
              )}
            </div>
          </Panel>
        )}
        {isClinical && (
          <Panel title="Lab results">
            <FlaskConical className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              Results from the lab for your patients{isDoctor ? ". Check them and release them to the patient." : ", and the tests you ordered."}
            </p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/results">Open lab results</Link>
            </Button>
          </Panel>
        )}
        {isPharmacist && (
          <Panel title="Pharmacy queue">
            <Pill className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              {pharmacyWaiting === 0 ? "Nothing to hand out." : `${pharmacyWaiting} ${pharmacyWaiting === 1 ? "medicine is" : "medicines are"} waiting to be handed out.`}
            </p>
            <Button asChild variant={pharmacyWaiting ? "primary" : "soft"} size="sm" className="mt-4">
              <Link href="/dashboard/rx-queue">Open pharmacy queue</Link>
            </Button>
          </Panel>
        )}
        {isClinical && (
          <Panel title="Prescriptions">
            <Pill className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              Repeat requests from your patients{isDoctor ? ", to approve or decline. Prescribe on the patient's record." : ". A doctor approves them."}
            </p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/prescriptions">Open prescriptions</Link>
            </Button>
          </Panel>
        )}
        {isLab && (
          <Panel title="Lab queue">
            <FlaskConical className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              {labWaiting === 0 ? "No lab orders waiting." : `${labWaiting} lab ${labWaiting === 1 ? "order is" : "orders are"} waiting.`}
            </p>
            <Button asChild variant={labWaiting ? "primary" : "soft"} size="sm" className="mt-4">
              <Link href="/dashboard/lab-queue">Open lab queue</Link>
            </Button>
          </Panel>
        )}
        {isReception && (
          <Panel title="Reception">
            <ClipboardList className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Find or register patients, check their ID and give them a code to link their online account.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/reception">Open reception</Link>
            </Button>
          </Panel>
        )}
        {isAdmin && (
          <Panel title="Staff accounts">
            <IdCard className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Invite staff, change their access, and reset two-step login for a lost phone.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/staff">Open staff accounts</Link>
            </Button>
          </Panel>
        )}
        {isAdmin && (
          <Panel title="Wards and beds">
            <BedDouble className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Set up wards for each department, add beds, and close a bed for cleaning or repair.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/wards">Open wards and beds</Link>
            </Button>
          </Panel>
        )}
        {isAdmin && (
          <Panel title="Access review">
            <FileSearch className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              {reviewsWaiting === 0
                ? "No emergency access is waiting for review."
                : `${reviewsWaiting} emergency ${reviewsWaiting === 1 ? "access is" : "accesses are"} waiting for review.`}
            </p>
            <Button asChild variant={reviewsWaiting ? "primary" : "soft"} size="sm" className="mt-4">
              <Link href="/dashboard/access-review">Open access review</Link>
            </Button>
          </Panel>
        )}
        <Panel title="Shared computers">
          <ShieldCheck className="size-8 text-primary" aria-hidden />
          <p className="mt-3 text-sm text-muted-foreground">
            You are signed out after {STAFF_IDLE_MINUTES} minutes without activity, and after {STAFF_SESSION_HOURS} hours at most. Always sign out when you leave.
          </p>
        </Panel>
      </div>
    </div>
  );
}
