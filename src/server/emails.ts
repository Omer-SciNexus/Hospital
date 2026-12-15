import { site } from "@/config/site";

/**
 * Account emails. Each has a plain text and a simple HTML version.
 * Rules: no health details, no passwords, links only to our own site.
 */

export interface Email {
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

function build({ name, intro, button, after }: { name: string; intro: string[]; button?: { label: string; url: string }; after: string[] }): Omit<Email, "subject"> {
  const hello = `Hello ${firstName(name)},`;
  const footer = `${site.name} · ${site.phone}`;

  const text = [hello, "", ...intro, ...(button ? ["", `${button.label}: ${button.url}`] : []), "", ...after, "", "—", footer].join("\n");

  const p = (line: string) => `<p style="margin:0 0 16px">${escapeHtml(line)}</p>`;
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#f4f7f7;font-family:Arial,Helvetica,sans-serif;color:#10302f">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:#0c6c6c">${escapeHtml(site.name)}</p>
<div style="background:#ffffff;border-radius:16px;padding:28px 24px;font-size:15px;line-height:1.5">
${p(hello)}
${intro.map(p).join("\n")}
${
  button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#0c6c6c;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">${escapeHtml(button.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#4a6362">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">${escapeHtml(button.url)}</span></p>`
    : ""
}
${after.map(p).join("\n")}
</div>
<p style="margin:16px 0 0;font-size:12px;color:#4a6362;text-align:center">${escapeHtml(footer)}</p>
</div></body></html>`;

  return { text, html };
}

export function verifyEmail(name: string, url: string): Email {
  return {
    subject: `Confirm your email for ${site.name}`,
    ...build({
      name,
      intro: ["Thanks for creating an account. Please confirm that this is your email address."],
      button: { label: "Confirm my email", url },
      after: ["The link works for 24 hours.", "If you did not create an account, you can ignore this email."],
    }),
  };
}

export function resetPassword(name: string, url: string): Email {
  return {
    subject: `Reset your ${site.name} password`,
    ...build({
      name,
      intro: ["We got a request to reset your password."],
      button: { label: "Choose a new password", url },
      after: [
        "The link works for 1 hour and only once.",
        "If you did not ask for this, ignore this email. Your password stays the same.",
      ],
    }),
  };
}

/**
 * Sent instead of an error when someone signs up with an email that already has
 * an account. The sign-up page shows the same message either way, so nobody can
 * use it to find out who is a patient here.
 */
export function accountExists(name: string, signInUrl: string, resetUrl: string): Email {
  return {
    subject: `You already have a ${site.name} account`,
    ...build({
      name,
      intro: ["Someone tried to create an account with this email address. You already have one, so nothing was changed."],
      button: { label: "Sign in", url: signInUrl },
      after: [`Forgot your password? Reset it here: ${resetUrl}`, "If this was not you, you can ignore this email."],
    }),
  };
}

export function staffInvite(roles: string, url: string, days: number): Email {
  return {
    subject: `You are invited to join ${site.name}`,
    ...build({
      name: "",
      intro: [`You are invited to a ${site.name} staff account (${roles}).`, "Open the link to choose your password."],
      button: { label: "Create my staff account", url },
      after: [
        `The link works for ${days} days and only once.`,
        "At your first sign-in you will set up an authenticator app, such as Google Authenticator or Microsoft Authenticator.",
        "If you did not expect this email, you can ignore it.",
      ],
    }),
  };
}

export function twoFactorWasReset(name: string): Email {
  return {
    subject: `Your ${site.name} two-step login was reset`,
    ...build({
      name,
      intro: ["An admin reset your two-step login, and you were signed out everywhere.", "At your next sign-in, you will set up your authenticator app again."],
      after: [`If you did not ask for this, call us now on ${site.phone}.`],
    }),
  };
}

export function accountDisabled(name: string): Email {
  return {
    subject: `Your ${site.name} account was switched off`,
    ...build({
      name,
      intro: ["An admin switched off your account, and you were signed out everywhere."],
      after: [`If you think this is a mistake, please call us on ${site.phone}.`],
    }),
  };
}

export function passwordChanged(name: string): Email {
  return {
    subject: `Your ${site.name} password was changed`,
    ...build({
      name,
      intro: ["Your password was just changed, and you were signed out on your other devices."],
      after: [`If you did not do this, call us now on ${site.phone}.`],
    }),
  };
}

export function recordLinked(name: string): Email {
  return {
    subject: `Your ${site.name} account is linked to your hospital record`,
    ...build({
      name,
      intro: ["Your online account is now linked to your hospital record, using the code from our reception."],
      after: [`If you did not do this, call us now on ${site.phone}. Someone else may have your code.`],
    }),
  };
}

export function recordUnlinked(name: string): Email {
  return {
    subject: `Your ${site.name} account is no longer linked to a hospital record`,
    ...build({
      name,
      intro: ["Our reception removed the link between your online account and your hospital record."],
      after: [`To link it again, visit reception with your ID. If you did not expect this, call us on ${site.phone}.`],
    }),
  };
}

/** Sent once when wrong passwords pause sign-in to an existing account. */
export function signInPaused(name: string, minutes: number, resetUrl: string): Email {
  return {
    subject: `Sign-in to your ${site.name} account is paused`,
    ...build({
      name,
      intro: [
        "Someone typed a wrong password for your account several times, so we paused sign-in for your safety.",
        `You can sign in again in ${minutes} minutes. To sign in now, reset your password.`,
      ],
      button: { label: "Reset my password", url: resetUrl },
      after: [`If this was not you, please reset your password and call us on ${site.phone}.`],
    }),
  };
}

/** Sent when someone signs in from a browser this account has not used before. */
export function newDeviceSignIn(name: string, sign: { device: string; when: string; ip: string | null }, settingsUrl: string): Email {
  return {
    subject: `New sign-in to your ${site.name} account`,
    ...build({
      name,
      intro: [
        "Your account was just used to sign in from a new device.",
        `Device: ${sign.device}`,
        `Time: ${sign.when}`,
        ...(sign.ip ? [`IP address: ${sign.ip}`] : []),
      ],
      button: { label: "Check where I am signed in", url: settingsUrl },
      after: [
        "If this was you, you do not need to do anything.",
        `If it was not you, change your password now and choose “Sign out everywhere else”. Then call us on ${site.phone}.`,
      ],
    }),
  };
}

/** Step 1 of an email change: sent to the CURRENT address, so a stolen session cannot move the account. */
export function confirmEmailChange(name: string, newEmail: string, url: string): Email {
  return {
    subject: `Confirm the change of your ${site.name} email`,
    ...build({
      name,
      intro: [`You asked to change the email of your account to ${newEmail}.`, "Please confirm that this was you. Then we send one more link to the new address."],
      button: { label: "Yes, change my email", url },
      after: ["The link works for 24 hours.", `If you did not ask for this, ignore this email and change your password. Call us on ${site.phone} if you are worried.`],
    }),
  };
}

/** Step 2 of an email change: sent to the NEW address. */
export function verifyNewEmail(name: string, url: string): Email {
  return {
    subject: `Confirm your new email for ${site.name}`,
    ...build({
      name,
      intro: ["Please confirm that this is your new email address for your account."],
      button: { label: "Confirm my new email", url },
      after: ["The link works for 24 hours. Your old address works until you confirm.", "If you did not expect this, you can ignore this email."],
    }),
  };
}

/** Sent to the OLD address after the change is done. */
export function emailChanged(name: string, newEmail: string): Email {
  return {
    subject: `Your ${site.name} email was changed`,
    ...build({
      name,
      intro: [`The email of your account is now ${newEmail}. We will send account emails there from now on.`],
      after: [`If you did not do this, call us now on ${site.phone}.`],
    }),
  };
}

export function deletionScheduled(name: string, deleteOn: string, signInUrl: string): Email {
  return {
    subject: `Your ${site.name} account will be deleted`,
    ...build({
      name,
      intro: [
        `You asked us to delete your online account. We signed you out everywhere, and we will delete it for good on ${deleteOn}.`,
        "Your hospital record stays with the hospital, because the law requires us to keep medical records.",
      ],
      button: { label: "Changed your mind? Sign in", url: signInUrl },
      after: [`Signing in before ${deleteOn} cancels the deletion.`, `If you did not ask for this, sign in now, change your password and call us on ${site.phone}.`],
    }),
  };
}

export function deletionCancelled(name: string): Email {
  return {
    subject: `Your ${site.name} account will not be deleted`,
    ...build({
      name,
      intro: ["You signed in, so we cancelled the deletion of your account. Everything stays as it was."],
      after: ["To delete it after all, choose “Delete my account” again under Privacy & my data."],
    }),
  };
}

export function accountDeleted(name: string): Email {
  return {
    subject: `Your ${site.name} account was deleted`,
    ...build({
      name,
      intro: [
        "As you asked, we deleted your online account, your contact details and your sign-in data.",
        "Your hospital record stays with the hospital, as the law requires. To see it again online, create a new account and ask reception for a new code.",
      ],
      after: [`Questions? Call us on ${site.phone}.`],
    }),
  };
}

/* ------------------------------------------------------------------ visits
 * Date, time and reference only. No doctor, department or reason: those can
 * say something about a person's health, and email is not private enough.
 */

export interface VisitInfo {
  /** "Wednesday 9 December 2026 at 09:30" */
  when: string;
  ref: string;
}

const visitLines = (v: VisitInfo) => [`When: ${v.when} (hospital time)`, `Reference: ${v.ref}`];

export function visitBooked(name: string, visit: VisitInfo, changeHours: number, url: string): Email {
  return {
    subject: `Your visit at ${site.name} is booked`,
    ...build({
      name,
      intro: ["Your visit is booked.", ...visitLines(visit)],
      button: { label: "See my appointments", url },
      after: [`You can change or cancel it online until ${changeHours} hours before. After that, please call us on ${site.phone}.`],
    }),
  };
}

export function visitMoved(name: string, from: VisitInfo, to: VisitInfo, url: string): Email {
  return {
    subject: `Your visit at ${site.name} has a new time`,
    ...build({
      name,
      intro: ["You moved your visit.", `New time: ${to.when} (hospital time)`, `Old time: ${from.when}`, `Reference: ${to.ref}`],
      button: { label: "See my appointments", url },
      after: [`If you did not do this, call us on ${site.phone}.`],
    }),
  };
}

export function visitCancelled(name: string, visit: VisitInfo, byHospital: { reason: string } | null, url: string): Email {
  return {
    subject: `Your visit at ${site.name} is cancelled`,
    ...build({
      name,
      intro: byHospital
        ? ["We are sorry: we had to cancel your visit.", ...visitLines(visit), `Reason: ${byHospital.reason}`]
        : ["Your visit is cancelled, as you asked.", ...visitLines(visit)],
      button: { label: "Book a new time", url },
      after: byHospital ? [`Questions? Call us on ${site.phone}.`] : [`If you did not cancel it, call us on ${site.phone}.`],
    }),
  };
}

export function visitReminder(name: string, visit: VisitInfo, url: string): Email {
  return {
    subject: `Reminder: your visit at ${site.name}`,
    ...build({
      name,
      intro: ["This is a reminder of your visit.", ...visitLines(visit)],
      button: { label: "See the details", url },
      after: [`Please bring an ID card. If you cannot come, call us on ${site.phone} so someone else can have the time.`],
    }),
  };
}

/* ------------------------------------------------------------------ visit notes
 * Only that something is ready. Never the doctor, department or any part of the note:
 * email is not private enough for health details.
 */

export function visitNoteReady(name: string, url: string): Email {
  return {
    subject: `A new visit note from ${site.name}`,
    ...build({
      name,
      intro: ["Your care team has shared a new visit note with you. You can read it in the patient portal."],
      button: { label: "Read my visit notes", url },
      after: [`Questions about the note? Call us on ${site.phone}.`],
    }),
  };
}

export function visitNoteCorrected(name: string, url: string): Email {
  return {
    subject: `A visit note from ${site.name} has a correction`,
    ...build({
      name,
      intro: ["Your care team added a correction to one of your visit notes. You can read it in the patient portal."],
      button: { label: "Read my visit notes", url },
      after: [`Questions about the correction? Call us on ${site.phone}.`],
    }),
  };
}

/* ------------------------------------------------------------------ secure messages
 * Only that a message is waiting. Never the department, the subject or the text.
 */

export function messageReceived(name: string, url: string): Email {
  return {
    subject: `You have a new message from ${site.name}`,
    ...build({
      name,
      intro: ["Your care team sent you a message. You can read it in the patient portal."],
      button: { label: "Read my messages", url },
      after: [`For emergencies, do not use messages: call ${site.emergencyPhone}.`],
    }),
  };
}

/* ------------------------------------------------------------------ family access
 * Never anything about the patient's health. The invite names who invited, so the person
 * knows it is expected; the link works only for an account with this email address.
 */

export function familyInvite(invitedBy: string | null, url: string, days: number): Email {
  return {
    subject: `You are invited to family access at ${site.name}`,
    ...build({
      name: "",
      intro: [
        invitedBy
          ? `${invitedBy} invited you to see their patient record at ${site.name}, as a family member or carer.`
          : `Our reception set up family access for you to a patient's record at ${site.name}, as you agreed at the desk.`,
        "Sign in with this email address (or create an account with it first), then open the link to accept.",
      ],
      button: { label: "Accept family access", url },
      after: [`The link works for ${days} days and only for an account with this email address. If you did not expect this, you can ignore this email.`],
    }),
  };
}

export function familyAccepted(name: string, url: string): Email {
  return {
    subject: `Someone accepted your family access invite at ${site.name}`,
    ...build({
      name,
      intro: ["The person you invited accepted family access to your record. You can see who has access, and end it at any time."],
      button: { label: "See family access", url },
      after: [`If you did not invite anyone, end the access now and call us on ${site.phone}.`],
    }),
  };
}

export function familyEnded(name: string): Email {
  return {
    subject: `Your family access at ${site.name} has ended`,
    ...build({
      name,
      intro: ["Your access to a family member's patient record has ended. You no longer see their visits, notes or messages."],
      after: [`Questions? Call us on ${site.phone}.`],
    }),
  };
}

export function visitBookedForFamily(name: string, visit: VisitInfo, url: string): Email {
  return {
    subject: `You booked a visit at ${site.name} for a family member`,
    ...build({
      name,
      intro: ["You booked a visit for a family member.", ...visitLines(visit)],
      button: { label: "See family access", url },
      after: [`To change it, cancel it and book a new time, or call us on ${site.phone}.`],
    }),
  };
}

export function visitCancelledForFamily(name: string, visit: VisitInfo, url: string): Email {
  return {
    subject: `You cancelled a visit at ${site.name} for a family member`,
    ...build({
      name,
      intro: ["You cancelled a visit for a family member.", ...visitLines(visit)],
      button: { label: "See family access", url },
      after: [`If you did not do this, call us on ${site.phone}.`],
    }),
  };
}

/* ------------------------------------------------------------------ lab results (never any values) */

export function labResultReady(name: string, url: string): Email {
  return {
    subject: `A new lab result from ${site.name}`,
    ...build({
      name,
      intro: ["A new lab result is ready for you. You can see it in the patient portal."],
      button: { label: "See my lab results", url },
      after: [`Questions about the result? Call us on ${site.phone}.`],
    }),
  };
}

/** To the doctor or nurse who ordered the test. No patient name and no values. */
export function labResultForReview(name: string, url: string): Email {
  return {
    subject: "A lab result is ready for review",
    ...build({
      name,
      intro: ["The lab has finished a test that you ordered. Please check the result and release it to the patient."],
      button: { label: "Open lab results", url },
      after: ["The email has no patient details on purpose. Sign in to see the result."],
    }),
  };
}

/* ------------------------------------------------------------------ prescriptions (never the medicine) */

/** To the doctor who prescribed. No patient name and no medicine. */
export function rxRepeatRequested(name: string, url: string): Email {
  return {
    subject: "A patient asked for a repeat prescription",
    ...build({
      name,
      intro: ["A patient asked for a repeat of a medicine you prescribed. Please approve or decline it."],
      button: { label: "Open prescriptions", url },
      after: ["The email has no patient details on purpose. Sign in to see the request."],
    }),
  };
}

export function rxRepeatDecided(name: string, approved: boolean, url: string): Email {
  return {
    subject: approved ? `Your repeat prescription is approved` : `About your repeat prescription`,
    ...build({
      name,
      intro: approved
        ? ["A doctor approved the repeat you asked for. You can collect the medicine at our hospital pharmacy."]
        : ["A doctor could not approve the repeat you asked for. You can read why in the patient portal."],
      button: { label: "See my medicines", url },
      after: [`Questions? Call us on ${site.phone}.`],
    }),
  };
}
