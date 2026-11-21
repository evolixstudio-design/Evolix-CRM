import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

async function main() {
  assert(process.env.EVOLIX_TEST_BRANCH_ID === "br-noisy-wildflower-azosc1ga" && process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).hostname === process.env.EVOLIX_TEST_DATABASE_HOST, "Explicit isolated database required.");
  const baseURL = process.env.EVOLIX_TEST_BASE_URL;
  const output = process.env.EVOLIX_TEST_OUTPUT;
  assert(baseURL && new URL(baseURL).hostname === "127.0.0.1" && output, "Loopback app and evidence folder required.");
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.EVOLIX_PLAYWRIGHT_MODULE || "playwright");
  const prisma = new PrismaClient({ log: [] });
  const run = `team-ui-${randomUUID()}`;
  const founderId = randomUUID();
  const founderEmail = `${run}-founder@example.invalid`;
  const employeeEmail = `${run}-employee@example.invalid`;
  const password = `synthetic-browser-${randomUUID()}`;
  const cases: { name: string; status: string }[] = [];
  const errors: string[] = [];
  const check = (condition: unknown, name: string) => { cases.push({ name, status: condition ? "PASS" : "FAIL" }); assert(condition, name); console.log(`PASS ${name}`); };
  let browser: any;
  let stage = "fixture setup";
  try {
    await mkdir(output, { recursive: true });
    await prisma.user.create({ data: { id: founderId, name: "Synthetic team reviewer", email: founderEmail, role: "CO_FOUNDER", passwordHash: await bcrypt.hash(password, 10) } });
    browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } });
    context.setDefaultTimeout(25_000);
    check((await context.request.post("/api/auth/login", { data: { email: founderEmail, password } })).status() === 200, "Synthetic founder authenticates through real application API");
    const page = await context.newPage();
    page.on("pageerror", (error: Error) => errors.push(error.name));
    let creations = 0;
    page.on("request", (request: any) => { if (new URL(request.url()).pathname === "/api/team" && request.method() === "POST") creations++; });
    stage = "empty form and close cleanup";
    await page.goto("/team", { waitUntil: "load" });
    await page.getByRole("button", { name: "Add Team Member", exact: true }).first().click();
    const field = page.getByLabel("Initial Password *", { exact: true });
    check(await field.inputValue() === "", "New member form supplies no shared password");
    check(await field.getAttribute("type") === "password" && await field.getAttribute("autocomplete") === "new-password", "Initial password stays masked and uses new-password autofill semantics");
    check(await field.getAttribute("minlength") === "15", "Browser form enforces the new minimum password length");
    await field.fill(password);
    await page.getByRole("button", { name: "Close Drawer", exact: true }).click();
    await page.getByRole("button", { name: "Add Team Member", exact: true }).first().click();
    check(await field.inputValue() === "", "Closing and reopening the form clears the previous password");
    await page.setViewportSize({ width: 390, height: 844 });
    const submit = page.getByRole("button", { name: "Create Employee Account", exact: true });
    await submit.scrollIntoViewIfNeeded();
    const bounds = await submit.boundingBox();
    check(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 845, "Mobile creation action is reachable within the viewport");
    check(!await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), "Mobile account form has no horizontal page overflow");
    await page.screenshot({ path: path.join(output, "team-create-empty-390.png") });
    stage = "real form submission";
    const name = `Synthetic UI employee ${run}`;
    await page.getByLabel("Full Name *", { exact: true }).fill(name);
    await page.getByLabel("Email Address *", { exact: true }).fill(employeeEmail);
    await submit.click();
    check(creations === 0 && await field.evaluate((element: HTMLInputElement) => element.validity.valueMissing), "Missing password prevents submission rather than supplying a fallback");
    for (const [invalidPassword, errorText] of [["界".repeat(25), "Password must not exceed 72 UTF-8 bytes."], ["😀".repeat(8), "Use a unique password or passphrase of at least 15 characters."]]) {
      await field.fill(invalidPassword);
      const rejected = page.waitForResponse((response: any) => new URL(response.url()).pathname === "/api/team" && response.request().method() === "POST");
      await submit.click();
      check((await rejected).status() === 422, "Server rejects Unicode byte/codepoint overflow without a shared fallback");
      await page.getByRole("alert").filter({ hasText: errorText }).waitFor();
      check(await field.getAttribute("aria-invalid") === "true", "Password-specific validation error is visible and accessible");
      check(await page.getByLabel("Full Name *", { exact: true }).inputValue() === name && await page.getByLabel("Email Address *", { exact: true }).inputValue() === employeeEmail, "Rejected password preserves the account draft for correction");
    }
    check(await prisma.user.count({ where: { email: employeeEmail } }) === 0, "Rejected browser passwords create no account records");
    await field.fill(password);
    const completed = page.waitForResponse((response: any) => new URL(response.url()).pathname === "/api/team" && response.request().method() === "POST");
    await submit.click();
    const response = await completed;
    const result = await response.json();
    check(response.status() === 201 && result.success && creations === 3, "Corrected browser form creates one employee after two rejected password attempts");
    await page.getByText("User Created", { exact: true }).waitFor();
    check(await field.count() === 0, "Successful creation closes the form and removes its password input");
    check(!JSON.stringify(result).includes(password) && !("passwordHash" in result.data), "Browser creation response excludes password material");
    const employee = await prisma.user.findUniqueOrThrow({ where: { email: employeeEmail } });
    check(employee.role === "EMPLOYEE" && Boolean(employee.passwordHash && await bcrypt.compare(password, employee.passwordHash)), "New employee persists the chosen password as a matching hash");
    check(await prisma.activityLog.count({ where: { entityId: employee.id, userId: founderId, action: "USER_CREATED" } }) === 1, "Browser creation persists its matching founder audit entry");
    const staff = await browser.newContext({ baseURL, ignoreHTTPSErrors: true });
    check((await staff.request.post("/api/auth/login", { data: { email: employeeEmail, password } })).status() === 200, "New employee can authenticate with the deliberately entered password");
    check((await staff.request.post("/api/team", { data: { name: "Blocked synthetic child", email: `${run}-blocked@example.invalid`, password } })).status() === 403, "New employee still cannot create more team accounts");
    check((await context.request.post("/api/team", { data: { name: "Rejected synthetic child", email: `${run}-missing@example.invalid` } })).status() === 422, "Built application rejects direct API creation without a password");
    check((await context.request.post("/api/team", { headers: { origin: "https://attacker.invalid" }, data: { name: "Rejected synthetic child", email: `${run}-origin@example.invalid`, password } })).status() === 403, "Built application rejects cross-site creation even with a valid founder session");
    check(errors.length === 0, "Account browser workflow produces no unhandled exceptions");
    console.log(`Team browser: ${cases.length} checks passed; real APIs/database, synthetic accounts only.`);
  } catch (error) { errors.push(`${stage}: ${error instanceof Error ? error.name : "Error"}`); }
  finally {
    await browser?.close();
    try {
      const users = await prisma.user.findMany({ where: { email: { startsWith: run, endsWith: "@example.invalid" } }, select: { id: true } });
      await prisma.$transaction(async tx => {
        await tx.activityLog.deleteMany({ where: { userId: { in: users.map(user => user.id) } } });
        await tx.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
      });
    } finally { await prisma.$disconnect(); }
    await writeFile(path.join(output!, "team-browser-results.json"), JSON.stringify({ buildId: process.env.EVOLIX_TEST_BUILD_ID, cases, errors, scope: "Real account creation UI/API; synthetic isolated users, no production/owner preview accounts changed." }, null, 2));
  }
  assert.equal(errors.length, 0, "See sanitized team-browser-results.json.");
}
main().catch(() => { console.error("Team browser regression failed; passwords are omitted."); process.exitCode = 1; });
