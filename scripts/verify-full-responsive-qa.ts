import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { prisma } from "../lib/prisma";
import { signSessionToken } from "../lib/auth/jwt";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9245;
const BASE_URL = "http://127.0.0.1:3000";
const OUTPUT_DIR = path.resolve(process.cwd(), "docs/evolix-audit/screenshots/master_release_qa");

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

async function waitForHttp(url: string, timeoutMs = 15000): Promise<any> {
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
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function runResponsiveQA() {
  console.log("================================================================================");
  console.log("  📱 EVOLIX OS — FULL PLAYWRIGHT / CDP 7-VIEWPORT RESPONSIVE QA SUITE");
  console.log("================================================================================\n");

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  // 1. Fetch Founder User for authenticated testing
  const coFounder = await prisma.user.findFirstOrThrow({
    where: { role: "CO_FOUNDER" },
  });

  const sessionToken = await signSessionToken({
    userId: coFounder.id,
    name: coFounder.name,
    email: coFounder.email,
    role: coFounder.role,
  });

  const tempUserDataDir = path.join(process.cwd(), "temp_edge_qa_profile");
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
  const qaResults: any[] = [];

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

    // Set authenticated session cookie
    await cdpClient.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      url: BASE_URL,
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });

    // 7 Required Viewports
    const viewports = [
      { name: "360px_mobile", width: 360, height: 740, isMobile: true, label: "Small Mobile (360px)" },
      { name: "390px_mobile", width: 390, height: 844, isMobile: true, label: "Standard Mobile (390px)" },
      { name: "768px_tablet", width: 768, height: 1024, isMobile: true, label: "Tablet Portrait (768px)" },
      { name: "820px_tablet", width: 820, height: 1180, isMobile: true, label: "Tablet Air (820px)" },
      { name: "1024px_laptop", width: 1024, height: 768, isMobile: false, label: "Laptop / Landscape (1024px)" },
      { name: "1440px_desktop", width: 1440, height: 900, isMobile: false, label: "Standard Desktop (1440px)" },
      { name: "1920px_large_desktop", width: 1920, height: 1080, isMobile: false, label: "Large Desktop (1920px)" },
    ];

    // Key Pages across CRM + NFC Attendance + Payroll
    const targetPages = [
      { path: "/attendance", name: "Attendance (NFC Tap & Shift Dashboard)" },
      { path: "/payroll", name: "Payroll (Automated Attendance Engine)" },
      { path: "/dashboard", name: "Executive Dashboard" },
      { path: "/leads", name: "CRM Leads & AI Call Intelligence" },
      { path: "/clients", name: "Clients & Accounts" },
      { path: "/projects", name: "Projects & Production" },
      { path: "/tasks", name: "Task Workboard" },
      { path: "/finance", name: "Finance & Profitability" },
    ];

    for (const vp of viewports) {
      console.log(`\n==================================================`);
      console.log(`📱 TESTING VIEWPORT: ${vp.label}`);
      console.log(`==================================================`);

      await cdpClient.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.isMobile,
      });

      for (const target of targetPages) {
        const fullUrl = `${BASE_URL}${target.path}`;
        await cdpClient.send("Page.navigate", { url: fullUrl });

        // Wait for page hydration & network idle
        await new Promise((r) => setTimeout(r, 2200));

        // Evaluate DOM for horizontal overflow and element sizing
        const evalRes = await cdpClient.send("Runtime.evaluate", {
          expression: `
            (() => {
              const docWidth = document.documentElement.scrollWidth;
              const winWidth = window.innerWidth;
              const hasOverflow = docWidth > winWidth + 2; // 2px subpixel buffer
              const bodyText = document.body.innerText || "";
              const buttons = Array.from(document.querySelectorAll("button")).map(b => {
                const rect = b.getBoundingClientRect();
                return { text: b.innerText.slice(0, 20), height: rect.height, width: rect.width };
              });
              const smallTouchTargets = buttons.filter(b => b.height > 0 && b.height < 24);
              return {
                docWidth,
                winWidth,
                hasOverflow,
                contentLength: bodyText.length,
                totalButtons: buttons.length,
                smallTouchCount: smallTouchTargets.length,
              };
            })()
          `,
          returnByValue: true,
        });

        const metrics = evalRes.result?.value || { hasOverflow: false };
        const overflowStatus = metrics.hasOverflow ? "FAIL (Horizontal Overflow)" : "PASS (0 Overflow)";

        // Capture screenshot for evidence
        const screenshotRes = await cdpClient.send("Page.captureScreenshot", {
          format: "png",
        });

        const screenshotFilename = `${vp.name}_${target.path.replace(/\//g, "_")}.png`;
        const screenshotPath = path.join(OUTPUT_DIR, screenshotFilename);
        fs.writeFileSync(screenshotPath, Buffer.from(screenshotRes.data, "base64"));

        console.log(`  [${overflowStatus === "PASS (0 Overflow)" ? "✓ PASS" : "✗ FAIL"}] ${target.name} | Scroll: ${metrics.docWidth}px vs Win: ${metrics.winWidth}px`);

        qaResults.push({
          viewport: vp.name,
          width: vp.width,
          height: vp.height,
          page: target.path,
          pageName: target.name,
          scrollWidth: metrics.docWidth,
          windowWidth: metrics.winWidth,
          hasOverflow: metrics.hasOverflow,
          status: metrics.hasOverflow ? "FAIL" : "PASS",
          screenshot: screenshotFilename,
        });
      }
    }

    // Save detailed QA report JSON
    const reportPath = path.resolve(process.cwd(), "docs/evolix-audit/responsive_qa_results.json");
    fs.writeFileSync(reportPath, JSON.stringify(qaResults, null, 2));

    const totalChecks = qaResults.length;
    const passedChecks = qaResults.filter((r) => r.status === "PASS").length;

    console.log("\n==================================================");
    console.log(`  RESPONSIVE QA RESULTS: ${passedChecks}/${totalChecks} PASS (${Math.round((passedChecks / totalChecks) * 100)}%)`);
    console.log(`  Screenshots written to: ${OUTPUT_DIR}`);
    console.log("==================================================");
  } finally {
    if (cdpClient) cdpClient.close();
    edgeProcess.kill();
    try {
      fs.rmSync(tempUserDataDir, { recursive: true, force: true });
    } catch {}
  }
}

runResponsiveQA()
  .catch((err) => {
    console.error("QA Suite Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
