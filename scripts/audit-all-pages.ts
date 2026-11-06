import { chromium } from "playwright";

const BASE_URL = process.env.AUDIT_BASE_URL || "https://crm.evolix-studio.in";

const ROUTES = [
  "/dashboard",
  "/leads",
  "/clients",
  "/onboarding",
  "/projects",
  "/tasks",
  "/workboard",
  "/quotations",
  "/invoices",
  "/recurring",
  "/finance",
  "/team",
  "/attendance",
  "/attendance/kiosk",
  "/reports",
  "/whatsapp",
  "/credentials",
  "/sites",
  "/activity",
  "/backup",
];

interface AuditResult {
  route: string;
  status: "PASS" | "FAIL";
  httpStatus?: number;
  hasCrashText: boolean;
  pageErrors: string[];
  consoleErrors: string[];
  loadTimeMs: number;
}

async function runAudit() {
  console.log(`Starting Playwright Audit on ${BASE_URL}...`);
  // Use installed system browser (msedge or chrome)
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  const page = await context.newPage();

  // 1. Log in via API request to set session cookie in browser context
  console.log("Authenticating via /api/auth/login...");
  const loginRes = await context.request.post(`${BASE_URL}/api/auth/login`, {
    data: {
      email: "qusai@evolix.io",
      password: "Password123!",
    },
  });

  const loginJson = await loginRes.json();
  if (!loginJson.success) {
    throw new Error(`Login API failed: ${JSON.stringify(loginJson)}`);
  }
  console.log(`Authenticated as ${loginJson.data.name} (${loginJson.data.role})!\n`);

  const results: AuditResult[] = [];

  for (const route of ROUTES) {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    const onPageError = (err: Error) => {
      pageErrors.push(err.message);
    };
    const onConsole = (msg: any) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    };

    page.on("pageerror", onPageError);
    page.on("console", onConsole);

    const startTime = Date.now();
    let httpStatus: number | undefined;

    try {
      const response = await page.goto(`${BASE_URL}${route}`, {
        waitUntil: "domcontentloaded",
        timeout: 20000,
      });
      httpStatus = response?.status();

      // Wait a bit for client hydration and data fetches
      await page.waitForTimeout(2500);

      const content = await page.content();
      const hasCrashText =
        content.includes("Application error: a client-side exception has occurred") ||
        content.includes("Internal Server Error") ||
        content.includes("500: Internal Server Error");

      const isPass = !hasCrashText && pageErrors.length === 0 && (httpStatus === 200 || httpStatus === 304);

      results.push({
        route,
        status: isPass ? "PASS" : "FAIL",
        httpStatus,
        hasCrashText,
        pageErrors,
        consoleErrors,
        loadTimeMs: Date.now() - startTime,
      });

      console.log(
        `[${isPass ? " PASS " : " FAIL "}] ${route.padEnd(20)} HTTP ${httpStatus || "???"} (${Date.now() - startTime}ms) ${
          pageErrors.length > 0 ? `| PageErrors: ${pageErrors.length}` : ""
        } ${hasCrashText ? "| CRASH TEXT DETECTED!" : ""}`
      );
    } catch (err: any) {
      results.push({
        route,
        status: "FAIL",
        httpStatus,
        hasCrashText: false,
        pageErrors: [err.message],
        consoleErrors,
        loadTimeMs: Date.now() - startTime,
      });
      console.log(`[ FAIL ] ${route.padEnd(20)} Navigation error: ${err.message}`);
    } finally {
      page.off("pageerror", onPageError);
      page.off("console", onConsole);
    }
  }

  await browser.close();

  console.log("\n================ AUDIT SUMMARY ================");
  const passed = results.filter((r) => r.status === "PASS").length;
  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(`Total Routes: ${results.length}`);
  console.log(`Passed:       ${passed}`);
  console.log(`Failed:       ${failed}`);

  if (failed > 0) {
    console.log("\nFailed Routes Detail:");
    for (const r of results.filter((r) => r.status === "FAIL")) {
      console.log(`\nRoute: ${r.route}`);
      console.log(`  Crash Text: ${r.hasCrashText}`);
      console.log(`  Page Errors: ${JSON.stringify(r.pageErrors)}`);
      console.log(`  Console Errors: ${JSON.stringify(r.consoleErrors)}`);
    }
    process.exit(1);
  } else {
    console.log("\nALL 20 ROUTES PASSED VERIFICATION WITH ZERO CLIENT-SIDE EXCEPTIONS!");
  }
}

runAudit().catch((e) => {
  console.error("Audit runner failed:", e);
  process.exit(1);
});
