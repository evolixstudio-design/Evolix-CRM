import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { prisma } from "../lib/db/prisma";
import { signSessionToken } from "../lib/auth/jwt";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9226;
const BASE_URL = "http://127.0.0.1:3000";
const SCREENSHOT_DIR = path.resolve(process.cwd(), "docs/evolix-audit/screenshots");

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

async function capture() {
  console.log("================================================================================");
  console.log("       EVOLIX OS — SPRINT 6: RESPONSIVE SCREENSHOT CAPTURE (CDP)                ");
  console.log("================================================================================\n");

  const coFounderUser = await prisma.user.findFirstOrThrow({ where: { role: "CO_FOUNDER" } });
  const sessionToken = await signSessionToken({
    userId: coFounderUser.id,
    name: coFounderUser.name,
    email: coFounderUser.email,
    role: "CO_FOUNDER",
  });

  const tempUserDataDir = path.join(process.cwd(), "temp_edge_screenshot_profile");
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

    await cdpClient.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });

    const views = [
      { name: "dashboard_desktop_1440.png", path: "/dashboard", width: 1440, height: 900 },
      { name: "whatsapp_desktop_1440.png", path: "/whatsapp", width: 1440, height: 900 },
      { name: "whatsapp_tablet_768.png", path: "/whatsapp", width: 768, height: 1024 },
      { name: "whatsapp_mobile_390.png", path: "/whatsapp", width: 390, height: 844 },
      { name: "credentials_desktop_1440.png", path: "/credentials", width: 1440, height: 900 },
      { name: "sites_desktop_1440.png", path: "/sites", width: 1440, height: 900 },
      { name: "attendance_mobile_390.png", path: "/attendance", width: 390, height: 844 },
    ];

    for (const v of views) {
      console.log(`📸 Capturing ${v.name} (${v.width}x${v.height}) at ${v.path}...`);
      await cdpClient.send("Emulation.setDeviceMetricsOverride", {
        width: v.width,
        height: v.height,
        deviceScaleFactor: 1,
        mobile: v.width <= 768,
      });

      await cdpClient.send("Page.navigate", { url: `${BASE_URL}${v.path}` });
      await new Promise((r) => setTimeout(r, 2000));

      const screenshot = await cdpClient.send("Page.captureScreenshot", { format: "png" });
      const filePath = path.join(SCREENSHOT_DIR, v.name);
      fs.writeFileSync(filePath, Buffer.from(screenshot.data, "base64"));
      console.log(`   Saved: ${filePath}`);
    }

    console.log("\n✅ All 7 responsive screenshots captured successfully!");
  } finally {
    if (cdpClient) cdpClient.close();
    edgeProcess.kill("SIGKILL");
  }
}

capture()
  .catch((err) => {
    console.error("Capture error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

