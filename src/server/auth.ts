import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getIP, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import type { BetterAuthPlugin } from "better-auth";
import { haveIBeenPwned, twoFactor } from "better-auth/plugins";
import { PRIVACY_NOTICE_VERSION } from "@/config/legal";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/config/password";
import { isStaff, STAFF_SESSION_HOURS } from "@/config/roles";
import { DEVICE_COOKIE, DEVICE_COOKIE_DAYS, SIGN_IN_PAUSE_MINUTES } from "@/config/sign-in";
import { site } from "@/config/site";
import { describeDevice } from "@/lib/device";
import { audit } from "./audit";
import { getDb } from "./db";
import { accountExists, newDeviceSignIn, passwordChanged, resetPassword, signInPaused, verifyEmail } from "./emails";
import { serverEnv } from "./env";
import { sendEmail } from "./mail";
import { checkDevice } from "./security/devices";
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
  // Come back with their own safety steps later (step 3).
  "/change-email",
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

function errorCode(value: unknown) {
  return isAPIError(value) ? (value.body as { code?: string } | undefined)?.code : undefined;
}

function emailFrom(body: unknown) {
  const email = (body as { email?: unknown } | undefined)?.email;
  return typeof email === "string" && email.length <= 320 ? email.trim().toLowerCase() : null;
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
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail(user.email, verifyEmail(user.name, url));
      },
      afterEmailVerification: async (user) => {
        await audit({ action: "auth.email_verified", actorId: user.id, targetType: "user", targetId: user.id });
      },
    },

    user: {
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
      },
    },

    hooks: {
      // Runs before the email lookup, so a missing consent fails the same way for every email.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        if (ctx.body?.privacyNoticeVersion !== PRIVACY_NOTICE_VERSION) {
          throw new APIError("BAD_REQUEST", { code: "PRIVACY_NOTICE_NOT_ACCEPTED", message: "Please read and accept the privacy notice." });
        }
      }),
      // A changed password gets the same alert email as a reset one.
      after: createAuthMiddleware(async (ctx) => {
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
      // Sends only the first 5 characters of the password's SHA-1 hash, never the password.
      haveIBeenPwned({
        customPasswordCompromisedMessage: "This password has appeared in a data leak. Please choose a different one.",
      }),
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
