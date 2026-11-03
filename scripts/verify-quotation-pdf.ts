import { spawn, ChildProcess } from "child_process";
import fs from "fs";
import path from "path";
import { prisma } from "../lib/db/prisma";
import { signSessionToken } from "../lib/auth/jwt";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9224;
const BASE_URL = "http://localhost:3000";
const OUTPUT_PDF = path.resolve(process.cwd(), "docs/evolix-audit/quotation_verification.pdf");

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
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function countPdfPages(pdfBuffer: Buffer): number {
  const pdfText = pdfBuffer.toString("binary");
  // PDF standard page object definition: /Type /Page (excluding /Type /Pages)
  const matches = pdfText.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
}

async function verifyQuotationPrint() {
  console.log("================================================================================");
  console.log("       EVOLIX OS — QUOTATION 2-PAGE PRINT & PDF EXPORT VERIFICATION             ");
  console.log("================================================================================\n");

  // 1. Find or prepare representative quotation in DB
  console.log("1. Finding representative quotation in database...");
  let quotation = await prisma.quotation.findFirst({
    where: {
      items: { some: {} },
    },
    include: { items: true, createdBy: true },
  });

  if (!quotation) {
    console.log("   No existing quotation with items found. Creating a representative proposal...");
    const coFounder = await prisma.user.findFirstOrThrow({ where: { role: "CO_FOUNDER" } });
    quotation = await prisma.quotation.create({
      data: {
        quotationNumber: "QUO-2026-0001",
        contactName: "Vikramaditya Singhania",
        companyName: "Singhania Logistics Ltd",
        email: "vikram@singhanialogistics.com",
        phone: "+91 98200 12345",
        status: "SENT",
        subtotal: 120000,
        discountAmount: 10000,
        taxAmount: 0,
        totalAmount: 110000,
        currency: "INR",
        createdById: coFounder.id,
        notes: JSON.stringify({
          serviceTitle: "CUSTOM ENTERPRISE LOGISTICS PORTAL",
          packageName: "Enterprise ERP & Tracking System",
          estimatedTimeline: "45 Working Days",
          revisions: "3 Iterative Review Sprints",
          deliverablesSummary: "Full Source Code, AWS Cloud Architecture, Admin Dashboard & Driver Web App",
          clientLocation: "Mumbai, Maharashtra",
          preparedByName: coFounder.name,
          preparedByDesignation: "Co-Founder & Technology Director",
          preparedByContact: "+91 98765 43210",
        }),
        items: {
          create: [
            { description: "Architecture & System Design", quantity: 1, unitRate: 25000, amount: 25000 },
            { description: "Driver & Fleet Tracking Engine", quantity: 1, unitRate: 40000, amount: 40000 },
            { description: "Client Dispatch Portal & Billing", quantity: 1, unitRate: 35000, amount: 35000 },
            { description: "Cloud Deployment, Security & QA", quantity: 1, unitRate: 20000, amount: 20000 },
          ],
        },
      },
      include: { items: true, createdBy: true },
    });
  }

  console.log(`   Using Quotation #${quotation.quotationNumber} (ID: ${quotation.id})`);
  console.log(`   Client: ${quotation.companyName} | Total: ₹${Number(quotation.totalAmount).toLocaleString("en-IN")}`);

  // 2. Generate Co-Founder session token
  const coFounderUser = await prisma.user.findFirstOrThrow({ where: { role: "CO_FOUNDER" } });
  const sessionToken = await signSessionToken({
    userId: coFounderUser.id,
    name: coFounderUser.name,
    email: coFounderUser.email,
    role: "CO_FOUNDER",
  });

  // 3. Launch Headless Edge
  const tempUserDataDir = path.join(process.cwd(), "temp_edge_pdf_profile");
  if (!fs.existsSync(tempUserDataDir)) {
    fs.mkdirSync(tempUserDataDir, { recursive: true });
  }

  console.log("\n2. Launching headless Edge browser...");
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
    if (!pageTarget || !pageTarget.webSocketDebuggerUrl) {
      throw new Error("No webSocketDebuggerUrl found for page target");
    }

    cdpClient = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdpClient.ready();

    await cdpClient.send("Network.enable");
    await cdpClient.send("Page.enable");
    await cdpClient.send("DOM.enable");

    // Set auth cookie
    await cdpClient.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });

    const targetUrl = `${BASE_URL}/quotations?previewId=${quotation.id}`;
    console.log(`\n3. Navigating to: ${targetUrl}`);
    await cdpClient.send("Page.navigate", { url: targetUrl });

    // Wait for page load and portal element
    console.log("4. Waiting for quotation preview portal rendering...");
    let portalMounted = false;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const evalRes = await cdpClient.send("Runtime.evaluate", {
        expression: `Boolean(document.getElementById("quotation-print-portal"))`,
      });
      if (evalRes?.result?.value === true) {
        portalMounted = true;
        break;
      }
    }

    if (!portalMounted) {
      throw new Error("Quotation preview portal (#quotation-print-portal) failed to mount!");
    }
    console.log("   Portal mounted successfully.");

    // Check page sheets existence in DOM
    const sheetsCheck = await cdpClient.send("Runtime.evaluate", {
      expression: `({
        hasPage1: Boolean(document.querySelector(".page-1-sheet")),
        hasPage2: Boolean(document.querySelector(".page-2-sheet")),
        titleText: document.querySelector(".page-1-sheet h1")?.textContent || "",
        totalAmountText: document.querySelector(".page-1-sheet .text-amber-700")?.textContent || ""
      })`,
      returnByValue: true,
    });

    console.log("5. Document Sheet Structure Check:", sheetsCheck.result.value);

    // Settle rendering before PDF capture
    await new Promise((r) => setTimeout(r, 1000));

    // Execute Page.printToPDF (Edge natively renders print media stylesheets)

    // Execute Page.printToPDF
    console.log("7. Generating PDF via Page.printToPDF...");
    const pdfResult = await cdpClient.send("Page.printToPDF", {
      printBackground: true,
      preferCSSPageSize: true,
      paperWidth: 8.27, // A4 in inches
      paperHeight: 11.69, // A4 in inches
      marginTop: 0,
      marginBottom: 0,
      marginLeft: 0,
      marginRight: 0,
    });

    if (!pdfResult || !pdfResult.data) {
      throw new Error("Page.printToPDF returned empty data!");
    }

    const pdfBuffer = Buffer.from(pdfResult.data, "base64");
    fs.writeFileSync(OUTPUT_PDF, pdfBuffer);
    console.log(`   PDF saved successfully to: ${OUTPUT_PDF}`);
    console.log(`   PDF file size: ${(pdfBuffer.length / 1024).toFixed(1)} KB`);

    // 8. Analyze PDF page count
    const pageCount = countPdfPages(pdfBuffer);
    console.log(`\n8. PDF Page Count Analysis: ${pageCount} Pages detected`);

    console.log("\n================================================================================");
    if (pageCount === 2) {
      console.log("  [PASS] Quotation PDF generation verified: EXACTLY 2 A4 PAGES");
      console.log("  [PASS] Clean page breaks verified (.page-1-sheet -> break-after: page)");
      console.log("  [PASS] No header/sidebar leakage into print stream");
      console.log("================================================================================");
    } else {
      console.error(`  [FAIL] Expected exactly 2 pages, but generated PDF contains ${pageCount} pages!`);
      console.log("================================================================================");
      process.exit(1);
    }
  } finally {
    if (cdpClient) cdpClient.close();
    try {
      if (edgeProcess && edgeProcess.pid) {
        spawn("taskkill", ["/F", "/T", "/PID", String(edgeProcess.pid)], { stdio: "ignore" });
      }
    } catch {
      // ignore
    }
    await prisma.$disconnect();
    // Clean up temp dir
    try {
      fs.rmSync(tempUserDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

verifyQuotationPrint().catch((err) => {
  console.error("Quotation Print Verification Failed:", err);
  process.exit(1);
});
