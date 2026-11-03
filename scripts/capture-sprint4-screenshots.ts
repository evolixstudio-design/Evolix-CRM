import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9223;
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

async function login(): Promise<string> {
  console.log("Logging in as qusai@evolix.io...");
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "qusai@evolix.io",
      password: "Password123!",
    }),
  });

  const rawCookie = res.headers.get("set-cookie") || "";
  const match = rawCookie.match(/evolix_session=([^;]+)/);
  if (!match) {
    throw new Error(`Failed to extract evolix_session cookie from: ${rawCookie}`);
  }
  const sessionToken = match[1];
  console.log("Logged in successfully. Session token acquired.");
  return sessionToken;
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
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function capture() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const sessionToken = await login();

  const tempUserDataDir = path.join(process.cwd(), "temp_edge_sprint4_profile");
  if (!fs.existsSync(tempUserDataDir)) {
    fs.mkdirSync(tempUserDataDir, { recursive: true });
  }

  console.log("Launching headless Edge for Sprint 4 screenshots...");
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
    const list = await waitForHttp(`http://127.0.0.1:${PORT}/json/list`);
    const pageTarget = list.find((t: any) => t.type === "page") || list[0];
    if (!pageTarget || !pageTarget.webSocketDebuggerUrl) {
      throw new Error("No webSocketDebuggerUrl found for page target");
    }

    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.ready();

    await cdp.send("Network.enable");
    await cdp.send("Page.enable");
    await cdp.send("DOM.enable");

    // Set auth session cookie
    await cdp.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });

    const routes = [
      { name: "credentials", path: "/credentials" },
      { name: "sites", path: "/sites" },
    ];

    for (const r of routes) {
      // Desktop Screenshot (1440x900)
      console.log(`Capturing Desktop: ${r.name}...`);
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 900,
        deviceScaleFactor: 2,
        mobile: false,
      });

      await cdp.send("Page.navigate", { url: `${BASE_URL}${r.path}` });
      await new Promise((resolve) => setTimeout(resolve, 3000));

      const desktopShot = await cdp.send("Page.captureScreenshot", {
        format: "png",
      });
      const desktopPath = path.join(OUTPUT_DIR, `sprint4_${r.name}_desktop.png`);
      fs.writeFileSync(desktopPath, Buffer.from(desktopShot.data, "base64"));
      console.log(`Saved: ${desktopPath}`);

      // Mobile Screenshot (390x844 iPhone 14)
      console.log(`Capturing Mobile: ${r.name}...`);
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 3,
        mobile: true,
      });

      await cdp.send("Page.navigate", { url: `${BASE_URL}${r.path}` });
      await new Promise((resolve) => setTimeout(resolve, 2500));

      const mobileShot = await cdp.send("Page.captureScreenshot", {
        format: "png",
      });
      const mobilePath = path.join(OUTPUT_DIR, `sprint4_${r.name}_mobile.png`);
      fs.writeFileSync(mobilePath, Buffer.from(mobileShot.data, "base64"));
      console.log(`Saved: ${mobilePath}`);
    }

    cdp.close();
    console.log("All Sprint 4 screenshots captured successfully!");
  } finally {
    edgeProcess.kill();
    try {
      fs.rmSync(tempUserDataDir, { recursive: true, force: true });
    } catch {}
  }
}

capture().catch((e) => {
  console.error("Screenshot error:", e);
  process.exit(1);
});
