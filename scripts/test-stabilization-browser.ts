import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";

async function main() {
  const database = process.env.DATABASE_URL;
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const baseURL = process.env.EVOLIX_TEST_BASE_URL;
  const output = process.env.EVOLIX_TEST_OUTPUT;
  const password = process.env.EVOLIX_TEST_PASSWORD;
  assert(database && expectedHost?.startsWith("ep-") && new URL(database).hostname === expectedHost, "Explicit isolated database required.");
  assert(baseURL && new URL(baseURL).hostname === "127.0.0.1" && output && password, "Loopback app, evidence folder and synthetic password required.");
  const require = createRequire(import.meta.url);
  const { chromium, firefox, webkit } = require(process.env.EVOLIX_PLAYWRIGHT_MODULE || "playwright");
  const { prisma } = await import("../lib/db/prisma");
  const bcrypt = await import("bcryptjs");
  const run = `browser-${randomUUID()}`;
  const users = ["founder", "partner", "employee", "intern", "restricted"].map((label) => ({
    id: randomUUID(), name: `Synthetic ${label}`, email: `${run}-${label}@example.invalid`,
    role: label === "founder" || label === "partner" ? "CO_FOUNDER" as const : label === "intern" ? "INTERN" as const : "EMPLOYEE" as const,
    isActive: label !== "restricted", label,
  }));
  const cases: Array<{ name: string; status: string; detail?: string }> = [];
  let previousRunErrors: string[] = [];
  if (process.env.EVOLIX_TEST_BROWSER_RESUME) {
    const previous = JSON.parse(await readFile(process.env.EVOLIX_TEST_BROWSER_RESUME, "utf8"));
    assert.equal(previous.buildId, process.env.EVOLIX_TEST_BUILD_ID, "Resume requires the identical production build.");
    cases.push(...previous.cases.filter((item: { name: string; status: string }) =>
      item.status === "PASS" && /(?:loads at|has no page overflow at) \d+px$/.test(item.name)));
    previousRunErrors = previous.errors;
  }
  const completed = new Set(cases.map((item) => item.name));
  const errors: string[] = [];
  const browserExceptions: string[] = [];
  const screenshots = path.join(output, "screenshots");
  await mkdir(screenshots, { recursive: true });
  const check = (condition: unknown, name: string, detail?: string) => {
    cases.push({ name, status: condition ? "PASS" : "FAIL", detail });
    if (!condition) errors.push(`${name}${detail ? `: ${detail}` : ""}`);
    console.log(`${condition ? "PASS" : "FAIL"} ${name}`);
  };
  const browsers: any[] = [];
  async function login(context: any, user: typeof users[number]) {
    const response = await context.request.post("/api/auth/login", { data: { email: user.email, password } });
    check(response.status() === 200, `${user.label} logs in through real authentication`);
    return response;
  }
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.createMany({ data: users.map(({ label, ...user }) => ({ ...user, passwordHash })) });
    const browser = await chromium.launch({ headless: false });
    browsers.push(browser);
    const anonymous = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
    let healthy = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      const health = await anonymous.request.get("/api/health");
      if (health.status() === 200) { healthy = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    assert(healthy, "The isolated application database must be healthy before browser acceptance.");
    const before = await prisma.attendance.count();
    for (const input of [{ email: users[0].email }, { userId: users[0].id }, { email: users[0].email, password: "" }]) {
      const result = await anonymous.request.post("/api/attendance/qr-scan", { data: input });
      check(result.status() === 401 && !result.headers()["set-cookie"], "QR endpoint cannot mint a session without authentication");
    }
    check(await prisma.attendance.count() === before, "Rejected anonymous QR requests create no attendance");
    const inactive = await anonymous.request.post("/api/auth/login", { data: { email: users[4].email, password } });
    check(inactive.status() === 401, "Inactive account cannot authenticate");
    const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } });
    context.setDefaultTimeout(30_000);
    await context.route("**/*", (route: any) => {
      const url = new URL(route.request().url());
      return url.hostname === "127.0.0.1" || url.protocol === "data:" ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.on("pageerror", (error: Error) => { browserExceptions.push(error.message); errors.push(`Browser exception: ${error.message}`); });
    const serverErrors: string[] = [];
    page.on("response", (response: any) => {
      if (response.status() >= 500 && new URL(response.url()).hostname === "127.0.0.1") serverErrors.push(`${response.status()} ${new URL(response.url()).pathname}`);
    });
    await page.goto("/login");
    await page.getByLabel("Email Address", { exact: true }).fill(users[0].email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign In to Evolix OS" }).click();
    await page.waitForURL("**/dashboard", { timeout: 60_000 });
    check((await context.cookies()).some((cookie: any) => cookie.httpOnly), "Founder browser login establishes an HttpOnly session");
    const restore = await context.request.post("/api/backup", { data: { backup: { data: {} } } });
    check(restore.status() === 409, "Founder cannot invoke unsafe legacy restore");
    const malformed = await context.request.post("/api/whatsapp/messages", { data: { phone: {} } });
    check(malformed.status() === 422, "Malformed WhatsApp payload returns validation error");
    const qr = await context.request.post("/api/attendance/qr-scan", { data: {} });
    check(qr.status() === 422, "Authenticated QR punch requires a token");
    const csrf = await context.request.post("/api/attendance/nfc/tap", {
      headers: { origin: "https://untrusted-evolix.example" }, data: { token: randomUUID() },
    });
    check(csrf.status() === 403, "NFC rejects an attacker origin containing the brand name");
    const legacyBefore = await prisma.attendance.count();
    await page.goto(`/attendance/nfc/${randomUUID()}?test=true`);
    await page.getByRole("heading", { name: "Scan NFC inside Attendance" }).waitFor();
    check(await prisma.attendance.count() === legacyBefore, "Legacy NFC GET is non-mutating");
    check(await page.locator('meta[http-equiv="refresh"]').count() === 0, "Legacy NFC GET has no automatic refresh");

    const routes = ["dashboard", "attendance", "payroll", "leads", "clients", "quotations", "invoices", "projects", "tasks", "finance", "sites", "credentials", "settings", "backup", "whatsapp", "workboard", "reports", "activity", "recurring", "onboarding", "team"];
    const endpoints: Record<string, string> = { dashboard: "/api/dashboard", attendance: "/api/attendance/today", payroll: "/api/payroll", leads: "/api/leads", clients: "/api/clients", quotations: "/api/quotations", invoices: "/api/invoices", projects: "/api/projects", tasks: "/api/tasks", finance: "/api/finance/summary", sites: "/api/sites", credentials: "/api/credentials", whatsapp: "/api/whatsapp/conversations", workboard: "/api/workboard", reports: "/api/reports", activity: "/api/activity", recurring: "/api/recurring", onboarding: "/api/onboarding", team: "/api/team" };
    const widths = [360, 390, 430, 768, 820, 1024, 1280, 1440, 1920];
    for (const route of routes) {
      if (endpoints[route]) {
        const data = await context.request.get(endpoints[route]);
        check(data.status() === 200 && (await data.json()).success !== false, `${route} returns real authorized backend data`);
      }
      for (const width of widths) {
        if (completed.has(`${route} loads at ${width}px`) && completed.has(`${route} has no page overflow at ${width}px`)) continue;
        await page.setViewportSize({ width, height: 1000 });
        const response = await page.goto(`/${route}`, { waitUntil: "load", timeout: 60_000 });
        await page.getByRole("heading").first().waitFor({ state: "visible" });
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        check(response?.status() === 200, `${route} loads at ${width}px`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        check(!overflow, `${route} has no page overflow at ${width}px`);
        if (width === 360 || width === 1440) await page.screenshot({ path: path.join(screenshots, `${route}-${width}.png`), fullPage: true });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sites", { waitUntil: "load" });
    const addSite = page.getByRole("button", { name: "Register Site", exact: true });
    await addSite.first().waitFor({ state: "visible", timeout: 15_000 });
    if (await addSite.count()) {
      await addSite.first().click();
      const advanced = page.getByText("Advanced settings (optional)", { exact: true });
      check(await advanced.isVisible(), "Site form exposes optional advanced settings");
      check(await page.getByLabel("Site name *", { exact: true }).isVisible(), "Site form exposes the required accessible name field");
      await page.screenshot({ path: path.join(screenshots, "site-form-390.png"), fullPage: true });
      await page.keyboard.press("Escape");
    } else { check(false, "Site creation button is reachable"); }
    check(serverErrors.length === 0, "Founder journeys return no server errors", serverErrors.join(", "));
    for (const user of users.slice(1, 4)) {
      const roleContext = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
      await login(roleContext, user);
      if (user.role !== "CO_FOUNDER") {
        const payroll = await roleContext.request.get("/api/payroll");
        check(payroll.status() === 403, `${user.label} cannot read team payroll`);
        const backup = await roleContext.request.get("/api/backup");
        check(backup.status() === 403, `${user.label} cannot export backups`);
        const attendance = await roleContext.request.get(`/api/attendance?userId=${users[0].id}`);
        check(attendance.status() === 403, `${user.label} cannot read another person's attendance`);
      }
      await roleContext.close();
    }
    for (const [name, engine] of [["Firefox", firefox], ["WebKit", webkit]] as const) {
      const alternate = await engine.launch({ headless: false }); browsers.push(alternate);
      const alternateContext = await alternate.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
      alternateContext.setDefaultTimeout(30_000);
      await login(alternateContext, users[0]);
      for (const route of ["attendance", "payroll", "backup", "sites", "whatsapp"]) {
        // Give each engine a complete document lifecycle. Replacing a document with
        // pending requests produces WebKit navigation-abort errors in Playwright.
        const alternatePage = await alternateContext.newPage();
        alternatePage.on("pageerror", (error: Error) => { browserExceptions.push(error.message); errors.push(`Browser exception: ${error.message}`); });
        const dataResponse = alternatePage.waitForResponse((response: any) =>
          new URL(response.url()).pathname === (endpoints[route] || "/api/backup/stats") && response.request().method() === "GET", { timeout: 30_000 });
        const response = await alternatePage.goto(`/${route}`, { waitUntil: "load", timeout: 60_000 });
        await alternatePage.getByRole("heading").first().waitFor({ state: "visible" });
        const data = await dataResponse;
        check(data.status() === 200, `${name} ${route} receives authorized backend data`);
        await alternatePage.waitForLoadState("networkidle", { timeout: 30_000 });
        check(response?.status() === 200, `${name} loads ${route}`);
        check(!await alternatePage.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), `${name} ${route} has no mobile overflow`);
        await alternatePage.close();
      }
      await alternate.close();
    }
    check(browserExceptions.length === 0, "No unhandled browser exceptions", browserExceptions.join(", "));
  } catch (failure) {
    errors.push(failure instanceof Error ? failure.message : "Browser suite failed.");
  } finally {
    for (const browser of browsers) { try { await browser.close(); } catch {} }
    await prisma.activityLog.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
    await prisma.notification.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
    await prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
    await prisma.$disconnect();
    const report = { environment: "loopback app + isolated schema-only Neon branch", buildId: process.env.EVOLIX_TEST_BUILD_ID, previousRunErrors, provider: "disabled/mocked; no live provider acceptance", physicalNfc: "NOT RUN: owner has hardware; isolated preview test pending", cases, errors, screenshots };
    await writeFile(path.join(output, "browser-results.json"), JSON.stringify(report, null, 2));
  }
  console.log(`Browser regression: ${cases.filter((test) => test.status === "PASS").length} passed, ${cases.filter((test) => test.status === "FAIL").length} failed; ${errors.length} errors.`);
  assert.equal(errors.length, 0, "See the browser-results.json evidence for failures.");
}
main().catch((error) => { console.error(error instanceof Error ? error.message : "Browser tests failed"); process.exitCode = 1; });
