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
