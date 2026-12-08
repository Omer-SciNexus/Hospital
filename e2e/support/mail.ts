import { expect } from "@playwright/test";
import { MAIL_URL } from "./env";

type Summary = { ID: string; Subject: string };

/** Emails sent to `to`, newest first. */
export async function mails(to: string): Promise<Summary[]> {
  const res = await fetch(`${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  return ((await res.json()) as { messages?: Summary[] }).messages ?? [];
}

export const mailCount = async (to: string, subject: string) => (await mails(to)).filter((m) => m.Subject.includes(subject)).length;

/** Waits until at least `n` emails with this subject part arrived. */
export async function waitMail(to: string, subject: string, n = 1) {
  await expect.poll(() => mailCount(to, subject), { message: `email "${subject}" to ${to}`, timeout: 20_000 }).toBeGreaterThanOrEqual(n);
}

/** The text of the newest email with this subject part (waits for it). */
export async function mailText(to: string, subject: string) {
  await waitMail(to, subject);
  const hit = (await mails(to)).find((m) => m.Subject.includes(subject))!;
  return ((await (await fetch(`${MAIL_URL}/api/v1/message/${hit.ID}`)).json()) as { Text: string }).Text;
}

export const firstLink = (text: string) => {
  const link = text.match(/https?:\/\/\S+/)?.[0];
  if (!link) throw new Error("No link in the email");
  return link;
};

/** The first link in the newest email with this subject part. */
export const mailLink = async (to: string, subject: string) => firstLink(await mailText(to, subject));
