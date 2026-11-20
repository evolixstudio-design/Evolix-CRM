import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

async function main() {
  const database = process.env.DATABASE_URL;
  const host = process.env.EVOLIX_TEST_DATABASE_HOST;
  const baseURL = process.env.EVOLIX_TEST_BASE_URL;
  const password = process.env.EVOLIX_TEST_PASSWORD;
  const output = process.env.EVOLIX_TEST_OUTPUT;
  assert(database && host?.startsWith("ep-") && new URL(database).hostname === host, "Explicit isolated database required.");
  assert(baseURL && new URL(baseURL).hostname === "127.0.0.1" && password && output, "Loopback app, synthetic password and evidence folder required.");
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.EVOLIX_PLAYWRIGHT_MODULE || "playwright");
  const { prisma } = await import("../lib/db/prisma");
  const bcrypt = await import("bcryptjs");
  const run = `credential-ui-${randomUUID()}`;
  const userId = randomUUID();
  const ids = [randomUUID(), randomUUID()];
  const names = [`Synthetic Alpha ${run}`, `Synthetic Beta ${run}`];
  const secrets = [`SYNTHETIC_ALPHA_${randomUUID()}`, `SYNTHETIC_BETA_${randomUUID()}`];
  const cases: { name: string; status: string }[] = [];
  const check = (condition: unknown, name: string) => { cases.push({ name, status: condition ? "PASS" : "FAIL" }); assert(condition, name); console.log(`PASS ${name}`); };
  let browser: any;
  let release = () => {};
  let stage = "fixture setup";
  let failure: { stage: string; name: string } | undefined;
  try {
    await mkdir(output, { recursive: true });
    await prisma.user.create({ data: { id: userId, name: "Synthetic credential reviewer", email: `${run}@example.invalid`, role: "CO_FOUNDER", passwordHash: await bcrypt.hash(password, 10) } });
    await prisma.credentialRegistry.createMany({ data: ids.map((id, index) => ({ id, accountTitle: names[index], providerName: "Synthetic vault", category: "INTERNAL_TOOL" as const, loginUsernameOrEmail: "", createdById: userId })) });
    stage = "browser launch";
    browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } });
    context.setDefaultTimeout(20_000);
    stage = "browser authentication";
    check((await context.request.post("/api/auth/login", { data: { email: `${run}@example.invalid`, password } })).status() === 200, "Credential reviewer uses real authentication");
    for (const [index, id] of ids.entries()) {
      const response = await context.request.put(`/api/credentials/${id}/secret`, { data: { currentPassword: password, secret: secrets[index] } });
      check(response.status() === 200 && response.headers()["cache-control"].includes("no-store"), "Encrypted secret write uses real API and forbids response caching");
    }
    const status = await context.request.get(`/api/credentials/${ids[0]}/secret`);
    check(status.headers()["cache-control"].includes("no-store") && (await status.json()).data.hasSecret, "Secret presence is exposed without secret material and with no-store caching");
    const page = await context.newPage();
    await page.clock.install();
    stage = "credential interaction";
    await page.goto("/credentials");
    const open = async (index: number) => {
      await page.getByRole("row").filter({ hasText: names[index] }).getByTitle("View Details").click();
      await page.getByRole("button", { name: "Reveal for 30 seconds", exact: true }).waitFor();
    };
    const reveal = async () => {
      await page.bringToFront();
      await page.getByLabel("Your current account password", { exact: true }).fill(password);
      const completed = page.waitForResponse((response: any) => response.url().endsWith(`/api/credentials/${ids[0]}/secret`) || response.url().endsWith(`/api/credentials/${ids[1]}/secret`));
      await page.getByRole("button", { name: "Reveal for 30 seconds", exact: true }).click();
      const response = await completed;
      check(response.status() === 200, `Explicit reveal returns HTTP ${response.status()}`);
      await page.getByLabel("Revealed credential secret", { exact: true }).waitFor();
    };
    await open(0);
    check(await page.getByLabel("Revealed credential secret", { exact: true }).count() === 0, "Stored credential remains masked until explicit password verification");
    await reveal();
    check(await page.getByLabel("Revealed credential secret", { exact: true }).textContent() === secrets[0], "Real reveal response displays only the selected synthetic secret");
    check(await page.getByLabel("Your current account password", { exact: true }).inputValue() === "", "Step-up password clears after submission");
    // Exercise the copy callback without altering the owner's system clipboard.
    stage = "clipboard callback setup";
    await page.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText(value) { window.__syntheticCopied = value; return Promise.resolve(); } } })");
    stage = "clipboard callback";
    await page.getByRole("button", { name: "Copy revealed secret", exact: true }).click();
    check(await page.evaluate(() => (window as any).__syntheticCopied) === secrets[0], "Copy callback receives revealed value (clipboard API explicitly mocked)");
    stage = "expiry cleanup";
    await page.clock.fastForward(31_000);
    check(await page.getByLabel("Revealed credential secret", { exact: true }).count() === 0 && await page.getByRole("button", { name: "Copy revealed secret", exact: true }).isDisabled(), "Thirty-second expiry removes secret and disables copying");
    await reveal();
    stage = "tab privacy cleanup";
    // Playwright's focus emulation keeps pages visible across tab activation.
    // Exercise the visibility handler explicitly; real OS/tab acceptance remains separate.
    await page.evaluate("Object.defineProperty(document, 'visibilityState', { configurable: true, get() { return 'hidden'; } }); document.dispatchEvent(new Event('visibilitychange'))");
    await page.waitForFunction(() => !document.querySelector('[aria-label="Revealed credential secret"]'), null, { polling: 100, timeout: 5000 });
    check(await page.getByLabel("Revealed credential secret", { exact: true }).count() === 0, "Explicitly simulated hidden-page event clears the revealed secret");
    await page.evaluate("delete document.visibilityState");
    stage = "credential close and switch";
    await reveal();
    await page.getByRole("button", { name: "Close Drawer", exact: true }).click();
    await open(1);
    check(await page.getByLabel("Revealed credential secret", { exact: true }).count() === 0, "Closing and switching credentials does not retain the previous secret");
    await reveal();
    check(await page.getByLabel("Revealed credential secret", { exact: true }).textContent() === secrets[1], "Credential change reveals the new credential only");
    await page.getByRole("button", { name: "Close Drawer", exact: true }).click();
    await open(0);
    stage = "delayed response isolation";
    let reached = () => {};
    const reachedResponse = new Promise<void>((resolve) => { reached = resolve; });
    const hold = new Promise<void>((resolve) => { release = resolve; });
    let delivered = () => {};
    const deliveryCompleted = new Promise<void>((resolve) => { delivered = resolve; });
    await page.route(`**/api/credentials/${ids[0]}/secret`, async (route: any) => {
      if (route.request().method() !== "POST") return route.continue();
      const response = await route.fetch(); reached(); await hold;
      try { await route.fulfill({ response }); } catch { /* The component may abort on close. */ } finally { delivered(); }
    });
    await page.getByLabel("Your current account password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Reveal for 30 seconds", exact: true }).click();
    let waitTimer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([reachedResponse, new Promise<never>((_resolve, reject) => { waitTimer = setTimeout(() => reject(new Error("Timed out waiting for synthetic reveal response")), 20_000); })]); }
    finally { if (waitTimer) clearTimeout(waitTimer); }
    await page.getByRole("button", { name: "Close Drawer", exact: true }).click();
    await open(1); release();
    await deliveryCompleted;
    await page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    check(await page.getByLabel("Revealed credential secret", { exact: true }).count() === 0, "A delayed real reveal response cannot populate a different credential after close");
    await page.getByRole("button", { name: "Close Drawer", exact: true }).click();
    await page.screenshot({ path: path.join(output, "credential-secrets-masked.png"), fullPage: true });
    console.log(`Credential secret browser regression: ${cases.length} checks passed. Clipboard and visibility events are mocked; real OS/tab acceptance is not claimed.`);
  } catch (error) {
    failure = { stage, name: error instanceof Error ? error.name : "UnknownError" };
    console.error(`Credential browser failure at ${stage} (${failure.name}); submitted values are excluded.`);
    throw error;
  } finally {
    release();
    await browser?.close();
    await writeFile(path.join(output!, "credential-secret-browser-results.json"), JSON.stringify({ buildId: process.env.EVOLIX_TEST_BUILD_ID, cases, failure, limits: "Clipboard API and hidden-page event explicitly mocked; real OS clipboard/tab acceptance NOT RUN." }, null, 2));
    try {
      await prisma.$transaction(async (tx) => {
        await tx.credentialSecret.deleteMany({ where: { credentialId: { in: ids } } });
        await tx.credentialRegistry.deleteMany({ where: { id: { in: ids } } });
        await tx.activityLog.deleteMany({ where: { userId } });
        await tx.user.deleteMany({ where: { id: userId } });
      });
    } finally { await prisma.$disconnect(); }
  }
}

main().catch(() => { console.error("Credential browser regression failed; inspect the isolated test report. No secret values are logged."); process.exitCode = 1; });
