import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { SIGN_IN_PAUSE_MINUTES } from "@/config/sign-in";
import type { Auth } from "@/server/auth";

/** Browser side of sign-in. Talks to /api/auth on the same site. Real mode only. */
export const authClient = createAuthClient({
  // The sign-in form handles the second step itself (twoFactorRedirect in the reply).
  plugins: [inferAdditionalFields<Auth>(), twoFactorClient()],
});

/** Error codes the forms react to. Everything else gets a general message. */
export type AuthErrorCode =
  | "INVALID_EMAIL_OR_PASSWORD"
  | "INVALID_PASSWORD"
  | "EMAIL_NOT_VERIFIED"
  | "PASSWORD_COMPROMISED"
  | "PASSWORD_CHECK_UNAVAILABLE"
  | "PASSWORD_TOO_SHORT"
  | "INVALID_TOKEN"
  | "PRIVACY_NOTICE_NOT_ACCEPTED"
  | "ACCOUNT_DISABLED"
  | "SIGN_IN_PAUSED"
  | "STAFF_EMAIL_MANAGED"
  | "INVALID_CODE"
  | "INVALID_BACKUP_CODE"
  | "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE"
  | "ACCOUNT_TEMPORARILY_LOCKED"
  | "INVALID_TWO_FACTOR_COOKIE";

/** A plain message for a failed auth call. Never says whether an email has an account. */
export function authErrorMessage(error: { status?: number; code?: string; message?: string } | null | undefined) {
  if (!error) return "";
  if (error.status === 429) return "Too many tries. Please wait a minute and try again.";
  switch (error.code as AuthErrorCode | undefined) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "The email or password is not right.";
    case "INVALID_PASSWORD":
      return "Your current password is not right.";
    case "EMAIL_NOT_VERIFIED":
      return "Please confirm your email first. We just sent you a new link.";
    case "PASSWORD_COMPROMISED":
      return "This password has appeared in a data leak. Please choose a different one.";
    case "PASSWORD_CHECK_UNAVAILABLE":
      return "We could not check your password just now. Please try again in a minute.";
    case "PASSWORD_TOO_SHORT":
      return "This password is too short.";
    case "INVALID_TOKEN":
      return "This link has expired or was already used. Please ask for a new one.";
    case "PRIVACY_NOTICE_NOT_ACCEPTED":
      return "Please read and accept the privacy notice.";
    case "ACCOUNT_DISABLED":
      return "This account is switched off. Please contact the hospital.";
    case "STAFF_EMAIL_MANAGED":
      return "Staff emails are changed by an admin.";
    case "SIGN_IN_PAUSED":
      return `Too many wrong passwords, so sign-in is paused for ${SIGN_IN_PAUSE_MINUTES} minutes. To sign in now, use “Forgot password?”.`;
    case "INVALID_CODE":
    case "INVALID_BACKUP_CODE":
      return "That code is not right. Please try again.";
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
      return "Too many wrong codes. Please sign in again.";
    case "ACCOUNT_TEMPORARILY_LOCKED":
      return "Too many wrong codes. Please wait 15 minutes and try again.";
    case "INVALID_TWO_FACTOR_COOKIE":
      return "This sign-in took too long. Please sign in again.";
    default:
      return "Something went wrong on our side. Please try again in a moment.";
  }
}
