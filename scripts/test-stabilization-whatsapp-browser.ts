import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

async function main() {
  const database = process.env.DATABASE_URL;
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const baseURL = process.env.EVOLIX_TEST_BASE_URL;
  const output = process.env.EVOLIX_TEST_OUTPUT;
  const password = process.env.EVOLIX_TEST_PASSWORD;
  assert(database && expectedHost?.startsWith("ep-") && new URL(database).hostname === expectedHost, "Explicit isolated database required.");
  assert(baseURL && new URL(baseURL).hostname === "127.0.0.1" && output && password, "Loopback app, evidence folder and synthetic password required.");
  assert(process.env.WHATSAPP_PROVIDER === "MOCK_SANDBOX", "The isolated app and test process must use MOCK_SANDBOX; live provider checks are prohibited.");
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.EVOLIX_PLAYWRIGHT_MODULE || "playwright");
  const { prisma } = await import("../lib/db/prisma");
  const bcrypt = await import("bcryptjs");
  const run = `whatsapp-browser-${randomUUID()}`;
  const userId = randomUUID();
  const leadIds = [randomUUID(), randomUUID()];
  const logIds = [randomUUID(), randomUUID()];
  const names = [`Synthetic Alpha ${run}`, `Synthetic Beta ${run}`];
  const bodies = [`ALPHA_MESSAGE_${run}`, `BETA_MESSAGE_${run}`];
  const phoneBase = randomInt(10000000, 99999990);
  const phones = [`1555${phoneBase}`, `1555${phoneBase}9`];
  const cases: Array<{ name: string; status: string }> = [];
  const errors: string[] = [];
  let browser: any;
  let releaseAlpha = () => {};
  let releaseConsent = () => {};
  let outboundRequests = 0;
  const check = (condition: unknown, name: string) => {
    cases.push({ name, status: condition ? "PASS" : "FAIL" });
    assert(condition, name);
    console.log(`PASS ${name}`);
  };
  const within = async (promise: Promise<void>, label: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([promise, new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(label)), 20000);
      })]);
    } finally { if (timer) clearTimeout(timer); }
  };
  await mkdir(output, { recursive: true });
  try {
    const existingConfig = await prisma.whatsAppConfig.findFirst({ orderBy: { updatedAt: "desc" }, select: { provider: true } });
    assert(!existingConfig || existingConfig.provider === "MOCK_SANDBOX", "An existing real-provider configuration cannot be used for this focused browser regression.");
    await prisma.user.create({ data: { id: userId, name: "Synthetic WhatsApp reviewer", email: `${run}@example.invalid`, role: "CO_FOUNDER", passwordHash: await bcrypt.hash(password, 10) } });
    await prisma.lead.createMany({ data: leadIds.map((id, index) => ({ id, name: names[index], phone: phones[index], source: "OTHER" as const, assignedToId: userId })) });
    await prisma.communicationLog.createMany({ data: logIds.map((id, index) => ({
      id, leadId: leadIds[index], preparedById: userId, channel: "WHATSAPP" as const, direction: "INBOUND",
      recipientName: names[index], recipientPhone: `+${phones[index]}`, renderedBody: bodies[index], status: "DELIVERED" as const,
      createdAt: new Date(Date.now() - index * 1000),
    })) });
    // Opposite real synthetic consent states make stale consent observable without sending anything.
    await prisma.whatsAppConsent.createMany({ data: phones.map((phoneNumber, index) => ({ phoneNumber, leadId: leadIds[index], status: index ? "OPTED_OUT" as const : "OPTED_IN" as const, consentSource: "SYNTHETIC_BROWSER_TEST" })) });
    browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } });
    context.setDefaultTimeout(20_000);
    const login = await context.request.post("/api/auth/login", { data: { email: `${run}@example.invalid`, password } });
    check(login.status() === 200, "Synthetic founder authenticates through the real API");
    for (const variant of [phones[0], `+${phones[0]}`]) {
      const response = await context.request.get(`/api/whatsapp/messages?phone=${encodeURIComponent(variant)}`);
      const result = await response.json();
      check(response.status() === 200 && result.success && result.data.messages.some((message: { id: string }) => message.id === logIds[0]) && !result.data.messages.some((message: { id: string }) => message.id === logIds[1]), "Real conversation API isolates overlapping numbers for normalized/e164 input");
    }
    const heldAlpha = new Promise<void>((resolve) => { releaseAlpha = resolve; });
    let alphaReceived = () => {};
    const alphaReady = new Promise<void>((resolve) => { alphaReceived = resolve; });
    const alphaCompletions: Array<Promise<void>> = [];
    let holdAlpha = true;
    let failBetaOnce = false;
    let holdConsent = false;
    let consentReceived = () => {};
    const consentReady = new Promise<void>((resolve) => { consentReceived = resolve; });
    const heldConsent = new Promise<void>((resolve) => { releaseConsent = resolve; });
    let consentComplete = () => {};
    const consentFinished = new Promise<void>((resolve) => { consentComplete = resolve; });
    await context.route("**/*", async (route: any) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== new URL(baseURL).origin && url.protocol !== "data:") return route.abort();
      if (url.pathname === "/api/whatsapp/messages" && request.method() === "POST") {
        outboundRequests++;
        return route.abort();
      }
      if (url.pathname === "/api/whatsapp/consent" && request.method() === "POST" && holdConsent) {
        holdConsent = false;
        try {
          const actualResponse = await route.fetch();
          assert.equal(actualResponse.status(), 200, "Held consent update must succeed in the real backend.");
          consentReceived();
          await heldConsent;
          await route.fulfill({ response: actualResponse });
        } finally { consentComplete(); }
        return;
      }
      if (url.pathname === "/api/whatsapp/messages" && request.method() === "GET") {
        if (url.searchParams.get("phone") === phones[1] && failBetaOnce) {
          failBetaOnce = false;
          return route.abort("failed");
        }
        if (url.searchParams.get("phone") === phones[0] && holdAlpha) {
          let complete = () => {};
          alphaCompletions.push(new Promise<void>((resolve) => { complete = resolve; }));
          try {
            const actualResponse = await route.fetch();
            assert.equal(actualResponse.status(), 200, "Delayed Alpha response must come from the real backend.");
            alphaReceived();
            await heldAlpha;
            // Keep the real response unchanged; only transport timing is controlled.
            try { await route.fulfill({ response: actualResponse }); }
            catch { /* Switching contacts may correctly abort this browser request. */ }
          } finally { complete(); }
          return;
        }
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.goto("/whatsapp", { waitUntil: "domcontentloaded" });
    const alphaRow = page.getByRole("button", { name: `Open conversation with ${names[0]}`, exact: true });
    const betaRow = page.getByRole("button", { name: `Open conversation with ${names[1]}`, exact: true });
    const stream = page.getByRole("log", { name: "Conversation messages" });
    await alphaRow.waitFor({ state: "visible" });
    await within(alphaReady, "Alpha's actual API response was not captured.");
    check(alphaCompletions.length > 0, "Actual Alpha response is held while the user switches contacts");
    await betaRow.focus();
    check(await betaRow.evaluate((element: HTMLElement) => element === document.activeElement), "Conversation row receives keyboard focus");
    await betaRow.press("Enter");
    check(await betaRow.getAttribute("aria-pressed") === "true", "Enter selects the Beta conversation");
    await stream.getByText(bodies[1], { exact: true }).waitFor({ state: "visible" });
    check((await page.getByLabel("WhatsApp connection status", { exact: true }).textContent())?.includes("Mock provider — no delivery"), "Mock provider is labelled as a simulation without delivery claims");
    check(await page.getByText("Verified Adapter", { exact: true }).count() === 0, "Disconnected or unchecked adapters are never labelled verified");
    check(await stream.getByText(bodies[0], { exact: true }).count() === 0, "Selected Beta stream clears Alpha's previous messages");
    check(await page.getByPlaceholder("Recipient opted out of WhatsApp messages.", { exact: true }).isDisabled(), "Beta's real opt-out state disables its composer");
    holdAlpha = false;
    releaseAlpha();
    await within(Promise.all(alphaCompletions).then(() => undefined), "Delayed Alpha route did not settle.");
    await page.waitForLoadState("networkidle", { timeout: 20000 });
    check(await stream.getByText(bodies[1], { exact: true }).isVisible() && await stream.getByText(bodies[0], { exact: true }).count() === 0, "Late Alpha response cannot overwrite Beta's message stream");
    check(await page.getByPlaceholder("Recipient opted out of WhatsApp messages.", { exact: true }).isDisabled(), "Late Alpha response cannot overwrite Beta's consent");
    await alphaRow.press("Space");
    await stream.getByText(bodies[0], { exact: true }).waitFor({ state: "visible" });
    check(await alphaRow.getAttribute("aria-pressed") === "true", "Space selects a conversation without a mouse");
    check(await stream.getByText(bodies[1], { exact: true }).count() === 0, "Shorter conversation number never includes the longer contact's message");
    await page.getByPlaceholder(`Message +${phones[0]}...`, { exact: true }).fill("Synthetic Alpha-only draft — never send to Beta");
    failBetaOnce = true;
    await betaRow.press("Enter");
    await stream.getByRole("alert").waitFor({ state: "visible" });
    check(await stream.getByText(bodies[0], { exact: true }).count() === 0, "Failed Beta load still clears Alpha history");
    check(await page.getByPlaceholder(`Message +${phones[1]}...`, { exact: true }).inputValue() === "", "Changing contacts clears Alpha's draft before it can be sent to Beta");
    await stream.getByRole("button", { name: "Retry loading conversation" }).click();
    await stream.getByText(bodies[1], { exact: true }).waitFor({ state: "visible" });
    check(await stream.getByRole("alert").count() === 0, "Retry recovers the selected conversation from the real backend");

    await alphaRow.press("Enter");
    await stream.getByText(bodies[0], { exact: true }).waitFor({ state: "visible" });
    await page.getByPlaceholder("When and how did the customer give permission?", { exact: true }).fill("Synthetic consent race fixture evidence");
    holdConsent = true;
    await page.getByRole("button", { name: "Opt-Out", exact: true }).click();
    await within(consentReady, "Actual consent update response was not captured.");
    await betaRow.press("Enter");
    await stream.getByText(bodies[1], { exact: true }).waitFor({ state: "visible" });
    const newerConsent = await context.request.post("/api/whatsapp/consent", { data: { phone: phones[0], leadId: leadIds[0], status: "OPTED_IN", notes: "Synthetic newer consent evidence" } });
    check(newerConsent.status() === 200 && (await newerConsent.json()).success, "A newer synthetic consent state commits through the real API");
    await alphaRow.press("Enter");
    await stream.getByText(bodies[0], { exact: true }).waitFor({ state: "visible" });
    check(await page.getByPlaceholder(`Message +${phones[0]}...`, { exact: true }).isEnabled(), "Returning to Alpha loads its latest consent state");
    releaseConsent();
    await within(consentFinished, "Held consent response did not settle.");
    await page.waitForLoadState("networkidle", { timeout: 20000 });
    check(await page.getByPlaceholder(`Message +${phones[0]}...`, { exact: true }).isEnabled(), "An old Alpha consent response cannot overwrite newer state after A-B-A navigation");
    check(outboundRequests === 0 && await prisma.communicationLog.count({ where: { preparedById: userId, direction: "OUTBOUND" } }) === 0, "Regression sends no messages and creates no outbound records");
    check(errors.length === 0, "Conversation switching has no unhandled browser exceptions");
    await page.screenshot({ path: path.join(output, "whatsapp-conversation-switch.png"), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Back to inbox", exact: true }).click();
    check(await betaRow.isVisible() && !await stream.isVisible(), "Mobile Back to inbox shows the list instead of stacking the thread");
    await betaRow.focus();
    await betaRow.press("Enter");
    await stream.getByText(bodies[1], { exact: true }).waitFor({ state: "visible" });
    check(await stream.getByText(bodies[1], { exact: true }).isVisible() && !await betaRow.isVisible(), "Explicit mobile conversation activation opens only its thread");
    check(await page.getByRole("button", { name: "Back to inbox", exact: true }).isVisible() && !await page.getByText("Contact Context", { exact: true }).isVisible(), "Mobile thread has a clear return control and hides desktop details");
    check(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), "Mobile inbox and thread avoid horizontal page overflow");
    await page.screenshot({ path: path.join(output, "whatsapp-conversation-switch-390.png"), fullPage: true });
    await context.close();
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "WhatsApp browser regression failed.");
  } finally {
    releaseAlpha();
    releaseConsent();
    try { await browser?.close(); } catch {}
    try {
      await prisma.$transaction(async (tx) => {
        await tx.communicationLog.deleteMany({ where: { id: { in: logIds } } });
        await tx.whatsAppConsent.deleteMany({ where: { phoneNumber: { in: phones } } });
        await tx.lead.deleteMany({ where: { id: { in: leadIds } } });
        await tx.activityLog.deleteMany({ where: { userId } });
        await tx.user.deleteMany({ where: { id: userId } });
      });
    } finally { await prisma.$disconnect(); }
    await writeFile(path.join(output, "whatsapp-conversation-browser-results.json"), JSON.stringify({
      environment: "loopback production build + isolated Neon database", buildId: process.env.EVOLIX_TEST_BUILD_ID,
      backend: "real database/API; actual message/consent responses delayed and one network request aborted; no fabricated response data",
      provider: "NOT RUN; no sends", cases, errors,
    }, null, 2));
  }
  console.log(`WhatsApp browser regression: ${cases.filter((item) => item.status === "PASS").length} passed; ${errors.length} errors.`);
  assert.equal(errors.length, 0, "Inspect whatsapp-conversation-browser-results.json for the failure evidence.");
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "WhatsApp browser regression failed"); process.exitCode = 1; });
