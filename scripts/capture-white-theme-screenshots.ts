import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { prisma } from "../lib/db/prisma";
import { signSessionToken } from "../lib/auth/jwt";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9230;
const BASE_URL = "http://127.0.0.1:3000";
const OUTPUT_DIR = path.resolve(process.cwd(), "docs/evolix-audit/screenshots/white-theme");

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

async function captureWhiteThemeScreenshots() {
  console.log("================================================================================");
  console.log("       EVOLIX OS — CAPTURE WHITE THEME SCREENSHOTS (CDP)                        ");
  console.log("================================================================================\n");

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const coFounderUser = await prisma.user.findFirstOrThrow({ where: { role: "CO_FOUNDER" } });
  const sessionToken = await signSessionToken({
    userId: coFounderUser.id,
    name: coFounderUser.name,
    email: coFounderUser.email,
    role: "CO_FOUNDER",
  });

  const tempUserDataDir = path.join(process.cwd(), "temp_edge_white_theme_profile");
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

    // Force prefers-color-scheme: light in browser emulation
    await cdpClient.send("Emulation.setEmulatedMedia", {
      media: "screen",
      features: [{ name: "prefers-color-scheme", value: "light" }],
    });

    // Set authentication session cookie
    await cdpClient.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      url: "http://127.0.0.1:3000",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });

    const pages = [
      { name: "01_dashboard_desktop_1440.png", path: "/dashboard", width: 1440, height: 900, waitMs: 3500 },
      { name: "02_whatsapp_studio_desktop_1440.png", path: "/whatsapp", width: 1440, height: 900, waitMs: 3500 },
      { name: "03_whatsapp_studio_tablet_768.png", path: "/whatsapp", width: 768, height: 1024, waitMs: 3000 },
      { name: "04_whatsapp_studio_mobile_390.png", path: "/whatsapp", width: 390, height: 844, waitMs: 3000 },
      { name: "05_leads_pipeline_desktop_1440.png", path: "/leads", width: 1440, height: 900, waitMs: 3500 },
      { name: "06_projects_desktop_1440.png", path: "/projects", width: 1440, height: 900, waitMs: 3500 },
      { name: "07_quotations_desktop_1440.png", path: "/quotations", width: 1440, height: 900, waitMs: 3500 },
      { name: "08_invoices_desktop_1440.png", path: "/invoices", width: 1440, height: 900, waitMs: 3500 },
      { name: "09_clients_desktop_1440.png", path: "/clients", width: 1440, height: 900, waitMs: 3500 },
      { name: "10_credentials_desktop_1440.png", path: "/credentials", width: 1440, height: 900, waitMs: 3500 },
      { name: "11_sites_desktop_1440.png", path: "/sites", width: 1440, height: 900, waitMs: 3500 },
      { name: "12_attendance_desktop_1440.png", path: "/attendance", width: 1440, height: 900, waitMs: 3500 },
      { name: "13_attendance_mobile_390.png", path: "/attendance", width: 390, height: 844, waitMs: 3000 },
      { name: "14_team_desktop_1440.png", path: "/team", width: 1440, height: 900, waitMs: 3500 },
    ];

    for (const p of pages) {
      console.log(`📸 Capturing ${p.name} (${p.width}x${p.height}) at ${p.path}...`);
      await cdpClient.send("Emulation.setDeviceMetricsOverride", {
        width: p.width,
        height: p.height,
        deviceScaleFactor: 1,
        mobile: p.width <= 768,
      });

      await cdpClient.send("Page.navigate", { url: `${BASE_URL}${p.path}` });
      await new Promise((r) => setTimeout(r, p.waitMs));

      // Enforce white theme state: remove 'dark' class and set theme to light
      await cdpClient.send("Runtime.evaluate", {
        expression: `
          document.documentElement.classList.remove('dark');
          localStorage.setItem('theme', 'light');
        `,
      });
      await new Promise((r) => setTimeout(r, 600));

      const evalTheme = await cdpClient.send("Runtime.evaluate", {
        expression: `({
          isDark: document.documentElement.classList.contains('dark'),
          bodyBg: window.getComputedStyle(document.body).backgroundColor,
          themeKey: localStorage.getItem('theme')
        })`,
        returnByValue: true,
      });
      const themeVal = evalTheme?.result?.value;
      console.log(`   Theme check: isDark=${themeVal?.isDark}, bg=${themeVal?.bodyBg}, localStorage=${themeVal?.themeKey}`);

      const screenshot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
      const filePath = path.join(OUTPUT_DIR, p.name);
      fs.writeFileSync(filePath, Buffer.from(screenshot.data, "base64"));
      console.log(`   ✅ Saved: ${filePath} (${Math.round(fs.statSync(filePath).size / 1024)} KB)`);
    }

    console.log(`\n================================================================================`);
    console.log(`   🎉 ALL ${pages.length} WHITE THEME SCREENSHOTS CAPTURED SUCCESSFULLY!`);
    console.log(`   Folder: ${OUTPUT_DIR}`);
    console.log(`================================================================================`);
  } finally {
    if (cdpClient) cdpClient.close();
    edgeProcess.kill("SIGKILL");
  }
}

captureWhiteThemeScreenshots()
  .catch((err) => {
    console.error("Capture failure:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

