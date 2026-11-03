import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9222;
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

async function run() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const sessionToken = await login();

  const tempUserDataDir = path.join(process.cwd(), "temp_edge_profile");
  if (!fs.existsSync(tempUserDataDir)) {
    fs.mkdirSync(tempUserDataDir, { recursive: true });
  }

  console.log("Starting headless Edge...");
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

    console.log("Connecting to CDP target:", pageTarget.webSocketDebuggerUrl);
    const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.ready();

    await client.send("Network.enable");
    await client.send("Page.enable");

    // Set auth cookie
    await client.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      secure: false,
    });

    const targets = [
      {
        name: "01_founder_dashboard",
        path: "/dashboard",
        title: "Founder Dashboard",
      },
      {
        name: "02_leads_pipeline",
        path: "/leads",
        title: "Leads Pipeline",
      },
      {
        name: "03_projects",
        path: "/projects",
        title: "Projects & Milestones",
      },
      {
        name: "04_attendance",
        path: "/attendance",
        title: "Smart Attendance (NFC / QR / Live)",
      },
    ];

    for (const target of targets) {
      console.log(`\nCapturing [${target.title}] Desktop...`);
      // Desktop Viewport
      await client.send("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 900,
        deviceScaleFactor: 2,
        mobile: false,
      });

      await client.send("Page.navigate", { url: `${BASE_URL}${target.path}` });
      await new Promise((r) => setTimeout(r, 3500));

      const desktopShot = await client.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      const desktopFile = path.join(OUTPUT_DIR, `${target.name}_desktop.png`);
      fs.writeFileSync(desktopFile, Buffer.from(desktopShot.data, "base64"));
      console.log(`Saved: ${desktopFile}`);

      console.log(`Capturing [${target.title}] Mobile...`);
      // Mobile Viewport (iPhone 14 / modern standard 390x844)
      await client.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });

      await new Promise((r) => setTimeout(r, 2000));
      const mobileShot = await client.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      const mobileFile = path.join(OUTPUT_DIR, `${target.name}_mobile.png`);
      fs.writeFileSync(mobileFile, Buffer.from(mobileShot.data, "base64"));
      console.log(`Saved: ${mobileFile}`);
    }

    // Capture Quotation print view
    console.log("\nCapturing Quotation Page & Print Portal...");
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await client.send("Page.navigate", { url: `${BASE_URL}/quotations` });
    await new Promise((r) => setTimeout(r, 3500));
    const quotDesktopShot = await client.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const quotDesktopFile = path.join(OUTPUT_DIR, "05_quotations_list_desktop.png");
    fs.writeFileSync(quotDesktopFile, Buffer.from(quotDesktopShot.data, "base64"));
    console.log(`Saved: ${quotDesktopFile}`);

    // Click to open quotation preview modal
    console.log("Triggering quotation document preview modal...");
    await client.send("Runtime.evaluate", {
      expression: `(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const previewBtn = btns.find(b => b.title && b.title.includes("Proposal"));
        if (previewBtn) {
          previewBtn.click();
          return true;
        }
        return false;
      })()`,
    });
    await new Promise((r) => setTimeout(r, 2000));

    const quotModalShot = await client.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const quotModalFile = path.join(OUTPUT_DIR, "07_quotation_document_preview.png");
    fs.writeFileSync(quotModalFile, Buffer.from(quotModalShot.data, "base64"));
    console.log(`Saved: ${quotModalFile}`);

    // Emulate Print Media on Quotations preview
    console.log("Emulating @media print on quotation document...");
    await client.send("Emulation.setEmulatedMedia", { media: "print" });
    await new Promise((r) => setTimeout(r, 1000));
    const printShot = await client.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const printFile = path.join(OUTPUT_DIR, "06_quotation_print_media.png");
    fs.writeFileSync(printFile, Buffer.from(printShot.data, "base64"));
    console.log(`Saved: ${printFile}`);

    client.close();
    console.log("\nAll authentic screenshots captured successfully!");
  } finally {
    edgeProcess.kill();
    try {
      fs.rmSync(tempUserDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

run().catch((err) => {
  console.error("Screenshot capture failed:", err);
  process.exit(1);
});
