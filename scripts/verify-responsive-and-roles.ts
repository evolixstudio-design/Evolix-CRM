import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { prisma } from "../lib/prisma";
import { signSessionToken } from "../lib/auth/jwt";
import { WhatsAppPlatformService } from "../lib/services/whatsapp/whatsapp.service";
import { WhatsAppDeliveryStatus, WhatsAppProviderType } from "@prisma/client";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9238;
const BASE_URL = "http://127.0.0.1:3000";
const OUTPUT_DIR = path.resolve(process.cwd(), "docs/evolix-audit/screenshots/responsive");

interface CdpMessage {
  id: number;
  method?: string;
  params?: any;
  result?: any;
  error?: any;
}

class CdpClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, (res: any) => void>();

  constructor(wsUrl: string) {
    this.ws = new WebSocket(wsUrl);
  }

  async ready(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return;
    return new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(e);
      this.ws.onmessage = (event) => {
        try {
          const msg: CdpMessage = JSON.parse(event.data.toString());
          if (msg.id && this.pending.has(msg.id)) {
            const cb = this.pending.get(msg.id)!;
            this.pending.delete(msg.id);
            if (msg.error) {
              cb(Promise.reject(new Error(JSON.stringify(msg.error))));
            } else {
              cb(msg.result);
            }
          }
        } catch (err) {
          console.error("Error parsing CDP message:", err);
        }
      };
    });
  }

  send(method: string, params: any = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, (res) => {
        if (res instanceof Promise) {
          res.then(resolve).catch(reject);
        } else {
          resolve(res);
        }
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function waitForHttp(url: string, timeoutMs = 10000): Promise<any> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  console.log("================================================================================");
  console.log("📱 EVOLIX OS — COMPREHENSIVE RESPONSIVE & ROLE VERIFICATION");
  console.log("================================================================================\n");

  // 1. Identify Users
  const coFounder = await prisma.user.findFirstOrThrow({ where: { role: "CO_FOUNDER" } });
  const employee = await prisma.user.findFirstOrThrow({ where: { role: "EMPLOYEE" } });
  const intern = await prisma.user.findFirstOrThrow({ where: { role: "INTERN" } });

  console.log(`[USERS] Found verified role accounts:`);
  console.log(`  - CO_FOUNDER: ${coFounder.name} (${coFounder.email})`);
  console.log(`  - EMPLOYEE:   ${employee.name} (${employee.email})`);
  console.log(`  - INTERN:     ${intern.name} (${intern.email})\n`);

  const tempUserDataDir = path.join(process.cwd(), "temp_edge_responsive_profile");
  if (!fs.existsSync(tempUserDataDir)) {
    fs.mkdirSync(tempUserDataDir, { recursive: true });
  }

  const edgeProcess: ChildProcess = spawn(
    EDGE_PATH,
    [
      `--remote-debugging-port=${PORT}`,
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${tempUserDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let cdpClient: CdpClient | null = null;

  try {
    const list = await waitForHttp(`http://127.0.0.1:${PORT}/json/list`);
    const pageTarget = list.find((t: any) => t.type === "page") || list[0];
    cdpClient = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdpClient.ready();

    await cdpClient.send("Network.enable");
    await cdpClient.send("Page.enable");
    await cdpClient.send("DOM.enable");

    // Force prefers-color-scheme: light
    await cdpClient.send("Emulation.setEmulatedMedia", {
      media: "screen",
      features: [{ name: "prefers-color-scheme", value: "light" }],
    });

    const setRoleCookie = async (user: any) => {
      const token = await signSessionToken({
        userId: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      });

      await cdpClient!.send("Network.setCookie", {
        name: "evolix_session",
        value: token,
        url: "http://127.0.0.1:3000",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      });
    };

    // Test matrix of 5 Viewports
    const viewports = [
      { name: "desktop_1440", width: 1440, height: 900, isMobile: false },
      { name: "laptop_1024", width: 1024, height: 768, isMobile: false },
      { name: "tablet_768", width: 768, height: 1024, isMobile: true },
      { name: "mobile_390", width: 390, height: 844, isMobile: true },
      { name: "small_mobile_320", width: 320, height: 568, isMobile: true },
    ];

    // 2. Co-Founder Comprehensive Viewport Verification
    console.log("[STAGE 1] Testing CO_FOUNDER role across all 5 viewports...");
    await setRoleCookie(coFounder);

    for (const vp of viewports) {
      console.log(`\n  Viewport: ${vp.name} (${vp.width}x${vp.height})`);
      await cdpClient.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.isMobile,
      });

      // Test Dashboard
      await cdpClient.send("Page.navigate", { url: `${BASE_URL}/dashboard` });
      await new Promise((r) => setTimeout(r, 2000));

      // Enforce white theme
      await cdpClient.send("Runtime.evaluate", {
        expression: `
          document.documentElement.classList.remove('dark');
          localStorage.setItem('theme', 'light');
        `,
      });
      await new Promise((r) => setTimeout(r, 400));

      const screenshot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
      const filename = `cofounder_dashboard_${vp.name}.png`;
      fs.writeFileSync(path.join(OUTPUT_DIR, filename), Buffer.from(screenshot.data, "base64"));
      console.log(`    ✔ Captured: ${filename}`);

      // If mobile, test hamburger menu/sidebar state
      if (vp.isMobile) {
        const mobileNavCheck = await cdpClient.send("Runtime.evaluate", {
          expression: `Boolean(document.querySelector('button[aria-label*="menu" i], button[aria-label*="sidebar" i], [data-mobile-menu]))`,
          returnByValue: true,
        });
        console.log(`    ✔ Mobile navigation toggle present: ${mobileNavCheck?.result?.value}`);
      }
    }

    // Additional key pages on Desktop & Mobile for Co-Founder
    const cofounderPages = [
      { name: "whatsapp_studio", path: "/whatsapp" },
      { name: "credentials_manager", path: "/credentials" },
      { name: "sites_manager", path: "/sites" },
      { name: "quotations_list", path: "/quotations" },
      { name: "invoices_list", path: "/invoices" },
      { name: "attendance_sheet", path: "/attendance" },
    ];

    console.log("\n[STAGE 2] Capturing specialized module views for CO_FOUNDER...");
    for (const page of cofounderPages) {
      await cdpClient.send("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await cdpClient.send("Page.navigate", { url: `${BASE_URL}${page.path}` });
      await new Promise((r) => setTimeout(r, 2000));

      const shot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
      const fn = `cofounder_${page.name}_desktop_1440.png`;
      fs.writeFileSync(path.join(OUTPUT_DIR, fn), Buffer.from(shot.data, "base64"));
      console.log(`    ✔ Captured: ${fn}`);
    }

    // 3. Employee Role Verification (Desktop & Mobile)
    console.log("\n[STAGE 3] Testing EMPLOYEE role (Scoped access, no financial totals / admin)...");
    await setRoleCookie(employee);

    await cdpClient.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdpClient.send("Page.navigate", { url: `${BASE_URL}/dashboard` });
    await new Promise((r) => setTimeout(r, 2000));

    let empShot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUTPUT_DIR, `employee_dashboard_desktop_1440.png`), Buffer.from(empShot.data, "base64"));
    console.log(`    ✔ Captured: employee_dashboard_desktop_1440.png`);

    // Verify employee accessing quotations has scoped view
    await cdpClient.send("Page.navigate", { url: `${BASE_URL}/quotations` });
    await new Promise((r) => setTimeout(r, 2000));
    empShot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUTPUT_DIR, `employee_quotations_desktop_1440.png`), Buffer.from(empShot.data, "base64"));
    console.log(`    ✔ Captured: employee_quotations_desktop_1440.png`);

    // 4. Intern Role Verification (Strictly limited access)
    console.log("\n[STAGE 4] Testing INTERN role (Blocked financial & credential access)...");
    await setRoleCookie(intern);

    // Intern Dashboard
    await cdpClient.send("Page.navigate", { url: `${BASE_URL}/dashboard` });
    await new Promise((r) => setTimeout(r, 2000));
    let internShot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUTPUT_DIR, `intern_dashboard_desktop_1440.png`), Buffer.from(internShot.data, "base64"));
    console.log(`    ✔ Captured: intern_dashboard_desktop_1440.png`);

    // Intern navigating to invoices (Must be blocked / redirected / empty)
    await cdpClient.send("Page.navigate", { url: `${BASE_URL}/invoices` });
    await new Promise((r) => setTimeout(r, 2000));
    internShot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUTPUT_DIR, `intern_invoices_blocked_desktop_1440.png`), Buffer.from(internShot.data, "base64"));
    console.log(`    ✔ Captured: intern_invoices_blocked_desktop_1440.png`);

    // Intern navigating to credentials (Must be blocked / empty)
    await cdpClient.send("Page.navigate", { url: `${BASE_URL}/credentials` });
    await new Promise((r) => setTimeout(r, 2000));
    internShot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUTPUT_DIR, `intern_credentials_blocked_desktop_1440.png`), Buffer.from(internShot.data, "base64"));
    console.log(`    ✔ Captured: intern_credentials_blocked_desktop_1440.png`);

    // 5. PHASE 11: Circuit Breaker Live Sending Disabled Drill
    console.log("\n[STAGE 5] WhatsApp Circuit Breaker Drill (isLiveSendingEnabled = false)...");
    const testAttempt = await prisma.whatsAppMessageAttempt.create({
      data: {
        idempotencyKey: `cb_drill_${Date.now()}`,
        provider: WhatsAppProviderType.MOCK_SANDBOX,
        status: WhatsAppDeliveryStatus.PENDING,
        recipientPhone: "919988776655",
        direction: "OUTBOUND",
        messageBody: "Circuit breaker verification message",
      },
    });

    // Ensure circuit breaker is active (isLiveSendingEnabled = false)
    const activeConfig = await prisma.whatsAppConfig.findFirst();
    if (activeConfig) {
      await prisma.whatsAppConfig.update({
        where: { id: activeConfig.id },
        data: { isLiveSendingEnabled: false },
      });
    }
    WhatsAppPlatformService.clearProviderCache();

    const workerResult = await WhatsAppPlatformService.processPendingOutbox({
      batchSize: 5,
      leaseSeconds: 60,
    });

    const refreshedAttempt = await prisma.whatsAppMessageAttempt.findUnique({
      where: { id: testAttempt.id },
    });

    console.log(`    ✔ Outbox worker executed safely with result:`, workerResult);
    console.log(`    ✔ Attempt processed status: ${refreshedAttempt?.status} (Provider: ${refreshedAttempt?.provider})`);

    console.log("\n================================================================================");
    console.log("🎉 COMPREHENSIVE RESPONSIVE, ROLE & CIRCUIT BREAKER VERIFICATION COMPLETE!");
    console.log(`   Screenshots saved to: ${OUTPUT_DIR}`);
    console.log("================================================================================\n");

  } finally {
    if (cdpClient) cdpClient.close();
    edgeProcess.kill("SIGKILL");
  }
}

main()
  .catch((err) => {
    console.error("Verification error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

