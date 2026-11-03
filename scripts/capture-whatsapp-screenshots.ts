import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { prisma } from "../lib/db/prisma";
import { signSessionToken } from "../lib/auth/jwt";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9225;
const BASE_URL = "http://localhost:3000";
const OUTPUT_DIR = path.resolve(process.cwd(), "docs/evolix-audit/screenshots");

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

  async send(method: string, params: any = {}): Promise<any> {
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
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function captureWhatsAppScreenshots() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  // 1. Generate Co-Founder session token
  const coFounderUser = await prisma.user.findFirstOrThrow({ where: { role: "CO_FOUNDER" } });
  const sessionToken = await signSessionToken({
    userId: coFounderUser.id,
    name: coFounderUser.name,
    email: coFounderUser.email,
    role: "CO_FOUNDER",
  });

  // 2. Launch Headless Edge
  const tempUserDataDir = path.join(process.cwd(), "temp_edge_wa_profile");
  if (!fs.existsSync(tempUserDataDir)) {
    fs.mkdirSync(tempUserDataDir, { recursive: true });
  }

  console.log("1. Launching Edge browser via CDP...");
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

  try {
    const versionInfo = await waitForHttp(`http://127.0.0.1:${PORT}/json/version`);
    const browserWsUrl = versionInfo.webSocketDebuggerUrl;

    const browserCdp = new CdpClient(browserWsUrl);
    await browserCdp.ready();

    // Create target page
    const { targetId } = await browserCdp.send("Target.createTarget", { url: "about:blank" });
    const pageWsUrl = `ws://127.0.0.1:${PORT}/devtools/page/${targetId}`;

    const pageCdp = new CdpClient(pageWsUrl);
    await pageCdp.ready();

    await pageCdp.send("Page.enable");
    await pageCdp.send("Network.enable");

    // Set authenticated session cookie
    await pageCdp.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      secure: false,
    });

    // 1. Desktop Screenshot (1440x900)
    console.log("2. Capturing Desktop WhatsApp Workspace (1440x900)...");
    await pageCdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1.5,
      mobile: false,
    });

    await pageCdp.send("Page.navigate", { url: `${BASE_URL}/whatsapp` });
    await new Promise((r) => setTimeout(r, 4000));

    const desktopCapture = await pageCdp.send("Page.captureScreenshot", { format: "png" });
    const desktopPath = path.join(OUTPUT_DIR, "whatsapp_desktop_workspace.png");
    fs.writeFileSync(desktopPath, Buffer.from(desktopCapture.data, "base64"));
    console.log(`   Saved desktop screenshot: ${desktopPath}`);

    // 2. Mobile Screenshot (390x844 iPhone 14)
    console.log("3. Capturing Mobile WhatsApp Workspace (390x844)...");
    await pageCdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await pageCdp.send("Page.navigate", { url: `${BASE_URL}/whatsapp` });
    await new Promise((r) => setTimeout(r, 3000));

    const mobileCapture = await pageCdp.send("Page.captureScreenshot", { format: "png" });
    const mobilePath = path.join(OUTPUT_DIR, "whatsapp_mobile_workspace.png");
    fs.writeFileSync(mobilePath, Buffer.from(mobileCapture.data, "base64"));
    console.log(`   Saved mobile screenshot: ${mobilePath}`);

    pageCdp.close();
    browserCdp.close();
    console.log("All WhatsApp screenshots captured successfully!");
  } finally {
    edgeProcess.kill("SIGTERM");
    await prisma.$disconnect();
  }
}

captureWhatsAppScreenshots().catch((err) => {
  console.error("Screenshot capture failed:", err);
  process.exit(1);
});
