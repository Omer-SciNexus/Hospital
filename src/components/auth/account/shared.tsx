import { MailCheck } from "lucide-react";
import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/config/password";

export const emailField = z.email("Please enter a valid email").trim().toLowerCase();

export const newPasswordField = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters`);

export const PASSWORD_HINT = `At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`;

/** "Check your inbox" panel. Same words whether or not the email has an account. */
export function CheckEmail({ email, children, action }: { email: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mt-8 rounded-3xl border border-border bg-surface p-6 text-center shadow-soft sm:p-8" role="status">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-200">
        <MailCheck className="size-7" aria-hidden />
      </span>
      <h2 className="mt-4 text-2xl font-extrabold">Check your inbox</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        We sent an email to <span className="font-semibold break-all text-foreground">{email}</span>. {children}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">Nothing there after a few minutes? Check your spam folder.</p>
      {action && <div className="mt-6 flex flex-col gap-2">{action}</div>}
    </div>
  );
}

/** Error line under a form, read out by screen readers. */
export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
      {message}
    </p>
  );
}
