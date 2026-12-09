import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getIP, getSessionFromCtx, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import type { BetterAuthPlugin } from "better-auth";
import { twoFactor } from "better-auth/plugins";
import { PRIVACY_NOTICE_VERSION } from "@/config/legal";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/config/password";
import { isStaff, STAFF_SESSION_HOURS } from "@/config/roles";
import { DEVICE_COOKIE, DEVICE_COOKIE_DAYS, SIGN_IN_PAUSE_MINUTES } from "@/config/sign-in";
import { site } from "@/config/site";
import { describeDevice } from "@/lib/device";
import { audit } from "./audit";
import { getDb } from "./db";
import { verifyJWT } from "better-auth/crypto";
import { accountExists, confirmEmailChange, emailChanged, newDeviceSignIn, passwordChanged, resetPassword, signInPaused, verifyEmail, verifyNewEmail } from "./emails";
import { clientIpHeader } from "./client-ip";
import { serverEnv } from "./env";
import { sendEmail } from "./mail";
import { cancelDeletionOnSignIn } from "./privacy/deletion";
import { checkDevice } from "./security/devices";
import { isPasswordLeaked, LeakCheckUnavailable } from "./security/leaked-passwords";
import { clearWrongPasswords, countWrongPassword, signInPausedUntil } from "./security/sign-in-guard";

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/** Endpoints we do not use. Turned off so they cannot be called directly either. */
const UNUSED_PATHS = [
  "/sign-in/social",
  "/link-social",
  "/unlink-account",
  "/get-access-token",
  "/refresh-token",
  "/account-info",
  // Accounts are deleted after a waiting time by our own code (src/server/privacy/deletion.ts).
  "/delete-user",
  "/delete-user/callback",
  // Two-step login: only the authenticator app. Staff may not turn it off; a lost
  // phone is handled by an admin reset (src/server/staff/actions.ts).
  "/two-factor/disable",
  "/two-factor/get-totp-uri",
  "/two-factor/send-otp",
  "/two-factor/verify-otp",
  // Sessions are listed and ended by our own server actions (src/server/security/actions.ts),
  // which never send session tokens to the browser.
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
];

/** Requests that end with a real, fully signed-in session. */
const SIGN_IN_PATHS = new Set(["/sign-in/email", "/verify-email", "/two-factor/verify-totp", "/two-factor/verify-backup-code"]);

/** Where each request that sets a password carries the new password. */
const NEW_PASSWORD_FIELD: Record<string, string> = { "/sign-up/email": "password", "/reset-password": "newPassword", "/change-password": "newPassword" };

/**
 * Refuses a new password that appeared in a data leak. Runs in the "before" hook, so the
 * call to the outside service happens before Better Auth opens its database transaction:
 * a slow answer used to hold the sign-up transaction open until it expired.
 */
async function refuseLeakedPassword(path: string, body: unknown) {
  const field = NEW_PASSWORD_FIELD[path];
  const password = field ? (body as Record<string, unknown> | undefined)?.[field] : undefined;
  // Too short or too long is refused by the endpoint itself, with its own message.
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) return;
  try {
    if (await isPasswordLeaked(password)) {
      throw new APIError("BAD_REQUEST", { code: "PASSWORD_COMPROMISED", message: "This password has appeared in a data leak. Please choose a different one." });
    }
  } catch (error) {
    if (!(error instanceof LeakCheckUnavailable)) throw error;
    console.error("Leaked-password check: service did not answer in time");
    throw new APIError("SERVICE_UNAVAILABLE", { code: "PASSWORD_CHECK_UNAVAILABLE", message: "We could not check your password just now. Please try again in a minute." });
  }
}

function errorCode(value: unknown) {
  return isAPIError(value) ? (value.body as { code?: string } | undefined)?.code : undefined;
}

function emailFrom(body: unknown) {
  const email = (body as { email?: unknown } | undefined)?.email;
  return typeof email === "string" && email.length <= 320 ? email.trim().toLowerCase() : null;
}

/** Where an email link lands after it is used. Email links are built by Better Auth; we only change the landing page. */
function landingPage(url: string, path: string) {
  const link = new URL(url);
  link.searchParams.set("callbackURL", path);
  return link.toString();
}

/** What an email-check link is for. Better Auth signs these links (JWT) with our secret. */
async function emailLinkPurpose(token: string, secret: string) {
  const payload = await verifyJWT<{ email?: string; updateTo?: string; requestType?: string; userId?: string; iat?: number }>(token, secret);
  return payload ?? null;
}

function utcTime(date: Date) {
  return `${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC`;
}

/**
 * Protects and logs sign-ins. It is a plugin, listed after twoFactor, so it runs
 * after the two-step check: a correct password alone is logged as "second step
 * pending", and only a finished sign-in as "auth.sign_in".
 * - Too many wrong passwords for one email pause sign-in for that email (also for
 *   emails without an account, so the pause tells nobody who has one).
 * - A finished sign-in from a browser the person never used sends them an email.
 */
function signInProtection(siteUrl: string) {
  const secure = siteUrl.startsWith("https://");
  return {
    id: "sign-in-protection",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const email = emailFrom(ctx.body);
            if (email && (await signInPausedUntil(email))) {
              throw new APIError("FORBIDDEN", {
                code: "SIGN_IN_PAUSED",
                message: `Too many wrong passwords. Sign-in is paused for ${SIGN_IN_PAUSE_MINUTES} minutes. Reset your password to sign in now.`,
              });
            }
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => SIGN_IN_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const source = ctx.request ?? ctx.headers;
            const ip = source ? getIP(source, ctx.context.options) : null;
            const email = ctx.path === "/sign-in/email" ? emailFrom(ctx.body) : null;
            const session = ctx.context.newSession;

            if (session) {
              if (email) await clearWrongPasswords(email);
              // Signing in during the waiting time keeps the account.
              await cancelDeletionOnSignIn(session.user.id);
              const device = await checkDevice(session.user.id, ctx.getCookie(DEVICE_COOKIE), session.session.userAgent ?? null);
              ctx.setCookie(DEVICE_COOKIE, device.cookieValue, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: DEVICE_COOKIE_DAYS * DAY });
              const sessionIp = session.session.ipAddress ?? ip;
              await audit({
                action: "auth.sign_in",
                actorId: session.user.id,
                targetType: "session",
                targetId: session.session.id,
                details: { via: ctx.path, device: device.label, newDevice: device.alert },
                ip: sessionIp,
              });
              if (device.alert) {
                const alert = newDeviceSignIn(session.user.name, { device: device.label, when: utcTime(new Date()), ip: sessionIp }, `${siteUrl}/dashboard/settings`);
                void sendEmail(session.user.email, alert).catch(() => {});
              }
              return;
            }

            if (!email) return;
            const returned = ctx.context.returned as { twoFactorRedirect?: boolean } | undefined;
            if (returned && !isAPIError(returned) && returned.twoFactorRedirect) {
              // The password was right; the authenticator code has its own lockout.
              await clearWrongPasswords(email);
              await audit({ action: "auth.sign_in_second_step_pending", details: { via: ctx.path } });
              return;
            }
            if (errorCode(returned) !== "INVALID_EMAIL_OR_PASSWORD") return;

            const pausedUntil = await countWrongPassword(email);
            const user = await getDb().user.findUnique({ where: { email }, select: { id: true, name: true, email: true } });
            const device = describeDevice(ctx.headers?.get("user-agent"));
            if (user) await audit({ action: "auth.sign_in_failed", targetType: "user", targetId: user.id, details: { device }, ip });
            if (pausedUntil) {
              await audit({ action: "auth.sign_in_paused", targetType: user ? "user" : undefined, targetId: user?.id, details: { minutes: SIGN_IN_PAUSE_MINUTES, device }, ip });
              if (user) void sendEmail(user.email, signInPaused(user.name, SIGN_IN_PAUSE_MINUTES, `${siteUrl}/forgot-password`)).catch(() => {});
            }
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}

/**
 * After the new address confirms an email change: tells the old address and logs it.
 * Checked against the database, so a used or failed link does nothing.
 */
async function afterEmailChange(token: unknown) {
  if (typeof token !== "string" || !serverEnv.BETTER_AUTH_SECRET) return;
  const purpose = await emailLinkPurpose(token, serverEnv.BETTER_AUTH_SECRET);
  if (purpose?.requestType !== "change-email-verification" || !purpose.userId || !purpose.email || !purpose.updateTo) return;
  const user = await getDb().user.findUnique({ where: { id: purpose.userId }, select: { id: true, name: true, email: true } });
  if (!user || user.email !== purpose.updateTo.toLowerCase()) return;
  // The same link can be opened twice; act only once per link (the change is logged after the link was made).
  const issuedAt = new Date((purpose.iat ?? 0) * 1000);
  if (await getDb().auditEvent.count({ where: { action: "auth.email_changed", targetId: user.id, at: { gte: issuedAt } } })) return;
  await audit({ action: "auth.email_changed", actorId: user.id, targetType: "user", targetId: user.id });
  await clearWrongPasswords(purpose.email);
  await sendEmail(purpose.email, emailChanged(user.name, user.email)).catch(() => {});
}

function createAuth() {
  const siteUrl = serverEnv.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl || !serverEnv.BETTER_AUTH_SECRET) throw new Error("NEXT_PUBLIC_SITE_URL and BETTER_AUTH_SECRET must be set. See .env.example.");

  return betterAuth({
    appName: site.name,
    baseURL: siteUrl,
    secret: serverEnv.BETTER_AUTH_SECRET,
    database: prismaAdapter(getDb(), { provider: "postgresql", transaction: true }),
    // "info" lines can contain email addresses. Keep only warnings and errors.
    logger: { level: "warn" },
    telemetry: { enabled: false },
    disabledPaths: UNUSED_PATHS,
    // Which header holds the visitor's IP (rate limits, sign-in history). See CLIENT_IP_HEADER.
    advanced: { ipAddress: { ipAddressHeaders: [clientIpHeader()] } },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      // With email checks on, signing up with a known email looks exactly like a new sign-up.
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      resetPasswordTokenExpiresIn: HOUR,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(user.email, resetPassword(user.name, url));
        await audit({ action: "auth.password_reset_requested", actorId: user.id, targetType: "user", targetId: user.id });
      },
      onPasswordReset: async ({ user }) => {
        // Proving the email ends a sign-in pause.
        await clearWrongPasswords(user.email);
        await audit({ action: "auth.password_reset", actorId: user.id, targetType: "user", targetId: user.id });
        await sendEmail(user.email, passwordChanged(user.name)).catch(() => {});
      },
      onExistingUserSignUp: async ({ user }) => {
        await sendEmail(user.email, accountExists(user.name, `${siteUrl}/sign-in`, `${siteUrl}/forgot-password`));
      },
      // The fake reply for a known email must carry the same fields as a real one.
      customSyntheticUser: ({ coreFields, id }) => ({
        ...coreFields,
        roles: ["patient"],
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
        privacyNoticeAcceptedAt: coreFields.createdAt,
        departments: [],
        disabledAt: null,
        twoFactorEnabled: false,
        id,
      }),
    },

    emailVerification: {
      sendOnSignUp: true,
      // Signing in before confirming sends a fresh link.
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: DAY,
      sendVerificationEmail: async ({ user, url, token }) => {
        // Step 2 of an email change goes to the new address and needs its own words.
        const purpose = await emailLinkPurpose(token, serverEnv.BETTER_AUTH_SECRET!);
        if (purpose?.requestType === "change-email-verification") {
          await sendEmail(user.email, verifyNewEmail(user.name, landingPage(url, "/email-change?step=done")));
          return;
        }
        await sendEmail(user.email, verifyEmail(user.name, url));
      },
      afterEmailVerification: async (user) => {
        await audit({ action: "auth.email_verified", actorId: user.id, targetType: "user", targetId: user.id });
      },
    },

    user: {
      // Two links: first the current address confirms, then the new one. A stolen session
      // alone cannot move the account. Staff emails are managed by an admin (hooks.before).
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
          await sendEmail(user.email, confirmEmailChange(user.name, newEmail, landingPage(url, "/email-change?step=check-new")));
          await audit({ action: "auth.email_change_requested", actorId: user.id, targetType: "user", targetId: user.id });
        },
      },
      additionalFields: {
        roles: { type: "string[]", required: false, input: false, defaultValue: () => ["patient"] },
        privacyNoticeVersion: { type: "string", required: false, input: true },
        privacyNoticeAcceptedAt: { type: "date", required: false, input: false },
        departments: { type: "string[]", required: false, input: false, defaultValue: () => [] },
        disabledAt: { type: "date", required: false, input: false },
      },
    },

    session: {
      expiresIn: 7 * DAY,
      updateAge: DAY,
    },

    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 3 },
        "/send-verification-email": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 5 },
        "/change-password": { window: 60, max: 5 },
        "/change-email": { window: 60, max: 3 },
      },
    },

    hooks: {
      // Runs before the email lookup, so a missing consent fails the same way for every email.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/change-email") {
          // The session is not loaded yet at this point; read it here.
          const session = await getSessionFromCtx(ctx);
          if (session && isStaff(session.user.roles as string[] | undefined)) {
            throw new APIError("FORBIDDEN", { code: "STAFF_EMAIL_MANAGED", message: "Staff emails are changed by an admin." });
          }
        }
        if (ctx.path === "/sign-up/email" && ctx.body?.privacyNoticeVersion !== PRIVACY_NOTICE_VERSION) {
          throw new APIError("BAD_REQUEST", { code: "PRIVACY_NOTICE_NOT_ACCEPTED", message: "Please read and accept the privacy notice." });
        }
        await refuseLeakedPassword(ctx.path, ctx.body);
      }),
      // A changed password gets the same alert email as a reset one.
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/verify-email") {
          await afterEmailChange(ctx.query?.token);
          return;
        }
        if (ctx.path !== "/change-password") return;
        const returned = ctx.context.returned;
        const user = ctx.context.session?.user;
        if (!returned || isAPIError(returned) || !user) return;
        await audit({ action: "auth.password_changed", actorId: user.id, targetType: "user", targetId: user.id });
        await sendEmail(user.email, passwordChanged(user.name)).catch(() => {});
      }),
    },

    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            if (ctx?.path !== "/sign-up/email") return;
            // The server sets the time; the form only says which version was shown.
            return { data: { ...user, roles: ["patient"], privacyNoticeAcceptedAt: new Date() } };
          },
          after: async (user, ctx) => {
            await audit({ action: "auth.sign_up", actorId: user.id, targetType: "user", targetId: user.id, details: { via: ctx?.path ?? "server" } });
          },
        },
      },
      session: {
        create: {
          // Every new session passes here, whatever the sign-in route.
          before: async (session) => {
            const user = await getDb().user.findUnique({ where: { id: session.userId }, select: { roles: true, disabledAt: true } });
            if (!user || user.disabledAt) {
              throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: "This account is switched off. Please contact the hospital." });
            }
            if (!isStaff(user.roles)) return;
            // Staff sessions end after one shift at most.
            const shiftEnd = new Date(Date.now() + STAFF_SESSION_HOURS * HOUR * 1000);
            if (new Date(session.expiresAt) > shiftEnd) return { data: { ...session, expiresAt: shiftEnd } };
          },
        },
      },
    },

    plugins: [
      // Authenticator app codes. Required for staff (src/server/session.ts), optional for patients.
      twoFactor({
        issuer: site.name,
        backupCodeOptions: { amount: 10 },
        accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 15 * 60 },
      }),
      // After twoFactor, so it sees whether the second step is still pending.
      signInProtection(siteUrl),
      // Must stay last: lets server actions set cookies.
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const cache = globalThis as unknown as { auth?: Auth };

/** The auth server. Created on first use, so the demo never needs its settings. */
export function getAuth(): Auth {
  cache.auth ??= createAuth();
  return cache.auth;
}
