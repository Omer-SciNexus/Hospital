import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { Auth } from "@/server/auth";

/** Browser side of sign-in. Talks to /api/auth on the same site. Real mode only. */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<Auth>()],
});

/** Error codes the forms react to. Everything else gets a general message. */
export type AuthErrorCode =
  | "INVALID_EMAIL_OR_PASSWORD"
  | "INVALID_PASSWORD"
  | "EMAIL_NOT_VERIFIED"
  | "PASSWORD_COMPROMISED"
  | "PASSWORD_TOO_SHORT"
  | "INVALID_TOKEN"
  | "PRIVACY_NOTICE_NOT_ACCEPTED";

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
    case "PASSWORD_TOO_SHORT":
      return "This password is too short.";
    case "INVALID_TOKEN":
      return "This link has expired or was already used. Please ask for a new one.";
    case "PRIVACY_NOTICE_NOT_ACCEPTED":
      return "Please read and accept the privacy notice.";
    default:
      return "Something went wrong on our side. Please try again in a moment.";
  }
}
