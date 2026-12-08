import { execFileSync } from "node:child_process";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { resetRequestLimits } from "./db";
import { BASE_URL } from "./env";
import { mailLink } from "./mail";
import { freshCode } from "./totp";

/** A short value that makes names and emails unique per run (old test rows stay in the database). */
export const runId = () => Date.now().toString(36);

export type Staff = { key: string; name: string; roles: string; departments?: string; email: string; pw: string };
export type Patient = { key: string; name: string; email: string; pw: string };

export function staffPerson(key: string, name: string, roles: string, departments = "", run = runId()): Staff {
  return { key, name, roles, departments, email: `${key}.${run}@aurelia.local`, pw: `${key} long pass ${run} word` };
}

export function patientPerson(key: string, name: string, run = runId()): Patient {
  return { key, name, email: `${key}.${run}@example.com`, pw: `${key} long pass ${run} word` };
}

/** Puts a link from an email or the command line on the address under test. */
export const onBase = (link: string) => {
  const url = new URL(link);
  return new URL(`${url.pathname}${url.search}`, BASE_URL).toString();
};

/** Runs one of the npm scripts in package.json, as an operator would. Returns what it printed. */
export function npmScript(name: string, ...args: string[]) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  return execFileSync(npm, ["run", "--silent", name, ...(args.length ? ["--", ...args] : [])], { encoding: "utf8", shell: process.platform === "win32" });
}

/** One browser with its own cookies, like a separate computer or phone. */
export class Device {
  /** The authenticator app secret, for staff. */
  secret = "";

  constructor(
    readonly key: string,
    readonly context: BrowserContext,
    readonly page: Page,
  ) {}

  /** The text a person sees (not the hidden parts). */
  text() {
    return this.page.locator("body").innerText();
  }

  /** Waits until the page shows this text. */
  async see(needle: string, timeout = 30_000) {
    await expect.poll(() => this.text(), { message: `${this.key} sees "${needle}"`, timeout }).toContain(needle);
  }

  async dontSee(needle: string) {
    expect(await this.text(), `${this.key} does not see "${needle}"`).not.toContain(needle);
  }

  /** Opens a page and waits until it has loaded and is ready to type into. Returns the HTTP status. */
  async go(path: string) {
    const res = await this.page.goto(path.startsWith("http") ? path : `${BASE_URL}${path}`, { waitUntil: "networkidle" });
    return res?.status();
  }

  async waitPath(path: string | RegExp, timeout = 60_000) {
    await expect.poll(() => new URL(this.page.url()).pathname, { message: `${this.key} is on ${path}`, timeout }).toMatch(path instanceof RegExp ? path : new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  }

  path() {
    return new URL(this.page.url()).pathname;
  }

  /** Clicks the first enabled button (or link) whose text contains `label`, inside `scope` if given. */
  async click(label: string, scope = "") {
    const s = scope ? `${scope} ` : "";
    await this.page.locator(`${s}button:enabled, ${s}a`).filter({ hasText: label }).first().click();
  }

  /** Clicks a button by the start of its aria-label (icon buttons have no text). */
  async clickLabel(prefix: string) {
    await this.page.locator(`button[aria-label^="${prefix.replace(/"/g, '\\"')}"]:enabled`).first().click();
  }

  /** Waits for the "page not found" screen. */
  async seeNotFound() {
    await expect.poll(() => this.text(), { message: `${this.key} sees the not-found page`, timeout: 15_000 }).toMatch(/wrong turn|could not be found|404/);
  }

  async cookie(name: string) {
    return (await this.context.cookies(BASE_URL)).find((c) => c.name === name);
  }

  /** Fetches a URL inside the page, so it carries this browser's cookies. */
  fetch(url: string) {
    return this.page.evaluate(async (u) => {
      const r = await fetch(u, { cache: "no-store" });
      const bytes = Array.from(new Uint8Array(await r.arrayBuffer()));
      return { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), disposition: r.headers.get("content-disposition"), bytes };
    }, url);
  }

  /**
   * Types email and password and submits. Returns the error shown, or "" when the page
   * moved on (to the dashboard or to the two-step code).
   */
  async signIn(email: string, pw: string) {
    await resetRequestLimits();
    await this.go("/sign-in");
    await this.page.fill("#signin-email", email);
    await this.page.fill("#signin-password", pw);
    await this.page.click("button[type=submit]");
    await this.page.waitForFunction(() => location.pathname !== "/sign-in" || !!document.querySelector("[role=alert]")?.textContent?.trim(), null, { timeout: 30_000 });
    return this.page.evaluate(() => (location.pathname === "/sign-in" ? (document.querySelector<HTMLElement>("[role=alert]")?.innerText.trim() ?? "") : ""));
  }

  /** Signs in a staff member who already set up two-step login. */
  async signInStaff(p: Staff) {
    await this.signIn(p.email, p.pw);
    await this.page.locator("#tf-code").waitFor();
    await this.page.fill("#tf-code", await freshCode(this.secret));
    await this.page.click("button[type=submit]");
    await this.waitPath("/dashboard");
  }

  async signOut() {
    await this.click("Sign out");
    await this.waitPath("/sign-in");
  }
}

/** All browsers of one test file, so page errors can be checked at the end. */
export class Devices {
  readonly errors: string[] = [];
  private readonly all: Device[] = [];

  constructor(private readonly browser: Browser) {}

  async open(key: string) {
    const context = await this.browser.newContext({ baseURL: BASE_URL });
    const page = await context.newPage();
    page.on("pageerror", (e) => this.errors.push(`${key}: ${e.message}`));
    const device = new Device(key, context, page);
    this.all.push(device);
    return device;
  }

  /** A new staff member: invite from the command line, join, set up two-step login. */
  async staff(p: Staff) {
    const d = await this.open(p.key);
    await joinAsStaff(d, p);
    return d;
  }

  /** A new patient account: sign up and confirm the email. */
  async patient(p: Patient) {
    const d = await this.open(p.key);
    await signUp(d, p);
    await d.waitPath("/dashboard");
    return d;
  }

  async close() {
    await Promise.all(this.all.map((d) => d.context.close().catch(() => {})));
  }
}

export function inviteStaff(p: Staff) {
  const out = npmScript("staff:invite", "--email", p.email, "--roles", p.roles, ...(p.departments ? ["--departments", p.departments] : []));
  const link = out.match(/https?:\/\/\S+\/staff\/join\?token=\S+/)?.[0];
  if (!link) throw new Error("staff:invite printed no link");
  return onBase(link);
}

export async function joinAsStaff(d: Device, p: Staff) {
  await d.go(inviteStaff(p));
  await d.page.fill("#inv-name", p.name);
  await d.page.fill("#inv-password", p.pw);
  await d.page.fill("#inv-confirm", p.pw);
  await d.page.click("button[type=submit]");
  await d.see("Account created");

  await d.signIn(p.email, p.pw);
  await d.page.locator("#tfs-password").waitFor({ timeout: 60_000 });
  await d.page.waitForLoadState("networkidle");
  await d.page.fill("#tfs-password", p.pw);
  await d.page.click("button[type=submit]");
  await d.page.locator("details code").waitFor({ state: "attached", timeout: 60_000 });
  d.secret = (await d.page.locator("details code").textContent())!.trim();
  await d.page.fill("#tfs-code", await freshCode(d.secret));
  await d.page.click("button[type=submit]");
  await d.see("I saved my backup codes");
  await d.page.check("input[type=checkbox]");
  await d.click("Done");
  await d.waitPath("/dashboard");
}

/** Signs up and opens the link in the "Confirm your email" email (that also signs in). */
export async function signUp(d: Device, p: { name: string; email: string; pw: string }) {
  await d.go("/sign-up");
  await d.page.fill("#su-name", p.name);
  await d.page.fill("#su-email", p.email);
  await d.page.fill("#su-password", p.pw);
  await d.page.fill("#su-confirm", p.pw);
  await d.page.check("input[type=checkbox]");
  await d.page.click("button[type=submit]");
  await d.see("Check your inbox");
  await d.go(onBase(await mailLink(p.email, "Confirm your email")));
}

/** Reception registers a hospital record and opens it. Returns the record id. */
export async function registerRecord(rec: Device, r: { given: string; family: string; birth: string }) {
  await rec.go("/dashboard/reception");
  await rec.page.fill("#rp-given", r.given);
  await rec.page.fill("#rp-family", r.family);
  await rec.page.fill("#rp-birth", r.birth);
  await rec.click("Register patient");
  await rec.waitPath(/^\/dashboard\/reception\/[0-9a-f-]{36}$/);
  await rec.page.waitForLoadState("networkidle");
  return rec.path().split("/").pop()!;
}
