import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type { Email } from "./emails";
import { serverEnv } from "./env";

const cache = globalThis as unknown as { mailer?: Transporter };

function getMailer(): Transporter {
  if (cache.mailer) return cache.mailer;
  if (!serverEnv.SMTP_HOST || !serverEnv.MAIL_FROM) throw new Error("SMTP_HOST and MAIL_FROM must be set. See .env.example.");
  const secure = serverEnv.SMTP_SECURE === "true";
  const auth = serverEnv.SMTP_USER ? { user: serverEnv.SMTP_USER, pass: serverEnv.SMTP_PASSWORD } : undefined;
  cache.mailer = nodemailer.createTransport({
    host: serverEnv.SMTP_HOST,
    port: serverEnv.SMTP_PORT ?? (secure ? 465 : 587),
    secure,
    auth,
    // With a mail password, insist on encryption (STARTTLS): never send the password in clear text.
    // The local test inbox has no password and no encryption.
    requireTLS: !!auth && !secure,
    // Our emails are plain text and HTML we write ourselves: never read files or fetch URLs.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return cache.mailer;
}

/**
 * Sends one email. Throws when the mail server refuses it, so the caller can
 * decide what the person sees. Logs never contain the address or the content.
 */
export async function sendEmail(to: string, email: Email) {
  try {
    await getMailer().sendMail({ from: serverEnv.MAIL_FROM, to, subject: email.subject, text: email.text, html: email.html });
  } catch (error) {
    console.error("Email not sent:", error instanceof Error ? error.name : "unknown");
    throw error;
  }
}
