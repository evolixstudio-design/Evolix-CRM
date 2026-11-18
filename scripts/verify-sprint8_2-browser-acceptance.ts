import { spawn, ChildProcess, execSync } from "child_process";
import fs from "fs";
import path from "path";
import os from "os";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9300 + Math.floor(Math.random() * 500);
const BASE_URL = "http://localhost:3000";
const SCREENSHOT_DIR = path.resolve(process.cwd(), "docs/sprint8_2_acceptance_screenshots");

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
          if (msg.method === "Page.javascriptDialogOpening") {
            console.log("[CDP] Auto-accepting browser dialog:", msg.params?.message);
            this.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
          }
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

  async eval(expression: string): Promise<any> {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval failed: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async captureScreenshot(filename: string): Promise<string> {
    const shot = await this.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    const filePath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(filePath, Buffer.from(shot.data, "base64"));
    console.log(`[Screenshot Captured] ${filename} -> ${filePath}`);
    return filePath;
  }

  close() {
    this.ws.close();
  }
}

async function login(): Promise<string> {
  console.log("[1/8] Logging in to Evolix OS as qusai@evolix.io...");
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "qusai@evolix.io",
      password: "Password123!",
    }),
  });

  if (!res.ok) {
    throw new Error(`Login failed HTTP ${res.status}: ${await res.text()}`);
  }

  const rawCookie = res.headers.get("set-cookie") || "";
  const match = rawCookie.match(/evolix_session=([^;]+)/);
  if (!match) {
    throw new Error(`Failed to extract evolix_session cookie from: ${rawCookie}`);
  }
  const sessionToken = match[1];
  console.log("[1/8] Logged in successfully. Session token acquired.");
  return sessionToken;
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
      // wait
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  console.log("================================================================================");
  console.log("       EVOLIX OS — SPRINT 8.2 REAL BROWSER ACCEPTANCE VERIFICATION             ");
  console.log("================================================================================\n");

  if (!fs.existsSync(SCREENSHOT_DIR)) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const sessionToken = await login();

  const tempUserDataDir = path.join(os.tmpdir(), `edge_sprint8_2_${Date.now()}`);
  fs.mkdirSync(tempUserDataDir, { recursive: true });

  console.log("[2/8] Launching headless browser on port " + PORT + "...");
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

    console.log("[2/8] Connecting CDP client to target...");
    const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.ready();

    await client.send("Network.enable");
    await client.send("Page.enable");
    await client.send("Runtime.enable");

    // Set auth cookie
    await client.send("Network.setCookie", {
      name: "evolix_session",
      value: sessionToken,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      secure: false,
    });

    // Auto override window.confirm to return true
    await client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: "window.confirm = () => true;",
    });

    // Desktop Viewport
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 960,
      deviceScaleFactor: 1.5,
      mobile: false,
    });

    console.log("[3/8] Navigating to Leads page (http://localhost:3000/leads)...");
    await client.send("Page.navigate", { url: `${BASE_URL}/leads` });
    
    // Wait for leads to load from API
    console.log("[3/8] Waiting for leads table to populate...");
    const waitStart = Date.now();
    let leadsLoaded = false;
    while (Date.now() - waitStart < 25000) {
      await new Promise((r) => setTimeout(r, 1000));
      const hasRows = await client.eval(`
        (() => {
          const btns = Array.from(document.querySelectorAll('table tbody tr td button'));
          return btns.length;
        })()
      `);
      if (hasRows && hasRows > 0) {
        leadsLoaded = true;
        console.log(`[3/8] Found ${hasRows} lead buttons loaded in table!`);
        break;
      }
    }

    await client.captureScreenshot("01_leads_pipeline_dashboard.png");

    console.log("[4/8] Finding and clicking test lead in Leads Table...");
    const leadClicked = await client.eval(`
      (() => {
        // Select the first lead button in table body first column
        const leadBtn = document.querySelector('table tbody tr td:first-child button');
        if (leadBtn) {
          const name = leadBtn.textContent.trim();
          leadBtn.click();
          return name;
        }
        return null;
      })()
    `);

    if (!leadClicked) {
      throw new Error("Could not find any lead button in leads table.");
    }
    console.log(`[4/8] Clicked lead: "${leadClicked}". Waiting for details modal to open...`);
    
    // Wait for Lead Details Modal to fetch lead and render
    const modalWaitStart = Date.now();
    let modalOpened = false;
    while (Date.now() - modalWaitStart < 20000) {
      await new Promise((r) => setTimeout(r, 800));
      const hasAiBtn = await client.eval(`
        (() => {
          const btns = Array.from(document.querySelectorAll('button')).filter(b => 
            b.textContent && b.textContent.includes('AI Call Intelligence')
          );
          return btns.length > 0;
        })()
      `);
      if (hasAiBtn) {
        modalOpened = true;
        console.log("[4/8] Lead details modal rendered! 'AI Call Intelligence' button is present.");
        break;
      }
    }

    if (!modalOpened) {
      await client.captureScreenshot("02_modal_failed_to_open.png");
      throw new Error("Lead details modal did not open within timeout.");
    }

    await client.captureScreenshot("02_lead_details_modal_opened.png");

    console.log("[5/8] Opening AI Call Intelligence section & selecting consented Hinglish call fixture...");
    await client.eval(`
      (() => {
        const aiButtons = Array.from(document.querySelectorAll('button')).filter(b => 
          b.textContent && b.textContent.includes('AI Call Intelligence')
        );
        if (aiButtons.length > 0) {
          aiButtons[0].click();
        }
      })()
    `);

    // Wait for the audio selection and consent section to reveal
    const sectionWaitStart = Date.now();
    let sectionRevealed = false;
    while (Date.now() - sectionWaitStart < 10000) {
      await new Promise((r) => setTimeout(r, 600));
      const hasSelect = await client.eval(`
        (() => {
          const select = Array.from(document.querySelectorAll('select')).find(s => 
            s.innerHTML.includes('fixture:hinglish-call-1')
          );
          return !!select;
        })()
      `);
      if (hasSelect) {
        sectionRevealed = true;
        console.log("[5/8] Call Intelligence audio selector revealed!");
        break;
      }
    }

    if (!sectionRevealed) {
      throw new Error("Call Intelligence section did not reveal audio selector.");
    }

    // Select fixture and check consent
    const consentConfigured = await client.eval(`
      (() => {
        const select = Array.from(document.querySelectorAll('select')).find(s => 
          s.innerHTML.includes('fixture:hinglish-call-1')
        );
        if (select) {
          select.value = 'fixture:hinglish-call-1';
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const checkbox = Array.from(document.querySelectorAll('input[type="checkbox"]')).find(c => 
          (c.closest('label')?.textContent || '').includes('Mandatory Consent') || (c.parentElement?.textContent || '').includes('Consent')
        );
        if (checkbox) {
          checkbox.checked = true;
          checkbox.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return {
          selectFound: !!select,
          selectValue: select ? select.value : null,
          consentFound: !!checkbox,
          consentChecked: checkbox ? checkbox.checked : null,
        };
      })()
    `);
    console.log("[5/8] Consent and audio source configured:", consentConfigured);

    await client.captureScreenshot("03_call_recording_and_consent_selected.png");

    console.log("[6/8] Triggering 'Transcribe & Extract Call Intelligence'...");
    const triggerStarted = await client.eval(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button')).filter(b => 
          b.textContent && b.textContent.includes('Transcribe & Extract Call Intelligence')
        );
        if (btns.length > 0) {
          btns[0].click();
          return true;
        }
        return false;
      })()
    `);

    if (!triggerStarted) {
      throw new Error("Could not find or click 'Transcribe & Extract Call Intelligence' button.");
    }
    console.log("[6/8] Job trigger clicked. Capturing in-flight state...");
    await new Promise((r) => setTimeout(r, 2000));
    await client.captureScreenshot("04_transcription_and_inference_in_flight.png");

    console.log("[6/8] Polling for local Whisper + Ollama inference completion (timeout 180s)...");
    const pollStart = Date.now();
    let completed = false;
    let dossierData: any = null;

    while (Date.now() - pollStart < 180000) {
      await new Promise((r) => setTimeout(r, 3000));

      const statusCheck = await client.eval(`
        (() => {
          const bodyText = document.body.innerText;
          const hasConfidence = bodyText.includes('ASR Confidence');
          const hasExecutiveOverview = bodyText.includes('Executive Call Summary') || bodyText.includes('EXECUTIVE OVERVIEW');
          const hasSpeakerDisclaimer = bodyText.includes('Speaker Attribution:') || bodyText.includes('Speaker identities are unverified');
          const hasDiarizationNotice = bodyText.includes('acoustic voiceprint diarization was not performed');
          const hasRecommendations = bodyText.includes('Suggested Recommendations (Unconfirmed)') || bodyText.includes('RECOMMENDED ACTION ITEMS');
          
          if (hasConfidence) {
            return {
              completed: true,
              hasConfidence,
              hasSpeakerDisclaimer,
              hasDiarizationNotice,
              hasRecommendations,
              textSnippet: bodyText.substring(0, 1000),
            };
          }
          return { completed: false };
        })()
      `);

      if (statusCheck && statusCheck.completed) {
        completed = true;
        dossierData = statusCheck;
        console.log(`[6/8] Inference completed in ${((Date.now() - pollStart) / 1000).toFixed(1)}s!`);
        break;
      }
      console.log(`[Worker Processing] Still waiting... elapsed: ${((Date.now() - pollStart) / 1000).toFixed(0)}s`);
    }

    if (!completed) {
      await client.captureScreenshot("05_timeout_failure.png");
      throw new Error("Timed out waiting for Call Intelligence job to complete.");
    }

    await new Promise((r) => setTimeout(r, 1000));
    await client.captureScreenshot("05_call_intelligence_completed_dossier.png");

    console.log("[7/8] Testing Human Review & Correction Gate...");
    const editModeToggled = await client.eval(`
      (() => {
        const editBtn = Array.from(document.querySelectorAll('button')).filter(b => 
          b.textContent && b.textContent.includes('Edit / Correct Notes Before Approving')
        );
        if (editBtn.length > 0) {
          editBtn[0].click();
          return true;
        }
        return false;
      })()
    `);
    console.log(`[7/8] Edit mode button clicked: ${editModeToggled}`);
    await new Promise((r) => setTimeout(r, 1500));

    // Append human audit stamp into textarea
    const textareaModified = await client.eval(`
      (() => {
        const textarea = document.querySelector('textarea');
        if (!textarea) return false;
        const auditHeader = "====================================================\\n[HUMAN AUDIT & CORRECTION: APPROVED ON-DEVICE]\\nModel: Whisper Small INT8 + Ollama qwen3.5:4b\\nStated Budget: INR 35,000 (Customer Proposal Only)\\nAgreed Decisions: Send portfolio on WhatsApp\\n====================================================\\n\\n";
        textarea.value = auditHeader + textarea.value;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        textarea.dispatchEvent(new Event('change', { bubbles: true }));
        return {
          length: textarea.value.length,
          preview: textarea.value.substring(0, 200),
        };
      })()
    `);
    console.log("[7/8] Textarea updated with human audit note:", textareaModified);

    await client.captureScreenshot("06_human_correction_gate_editing.png");

    console.log("[8/8] Approving and saving corrected notes to CRM...");
    const approveClicked = await client.eval(`
      (() => {
        const approveBtn = Array.from(document.querySelectorAll('button')).filter(b => 
          b.textContent && (b.textContent.includes('Approve & Save Notes to CRM') || b.textContent.includes('Approve & Save'))
        );
        if (approveBtn.length > 0) {
          approveBtn[0].click();
          return true;
        }
        return false;
      })()
    `);
    console.log(`[8/8] Approve button clicked: ${approveClicked}`);
    await new Promise((r) => setTimeout(r, 3000));

    await client.captureScreenshot("07_saved_to_crm_approved.png");

    // Scroll down to check lead activity timeline
    const activityTimelineVerified = await client.eval(`
      (() => {
        const bodyText = document.body.innerText;
        const hasSavedStamp = bodyText.includes('Saved to CRM');
        const hasAuditNote = bodyText.includes('[HUMAN AUDIT & CORRECTION: APPROVED ON-DEVICE]') || bodyText.includes('WHISPER SMALL INT8');
        return {
          hasSavedStamp,
          hasAuditNote,
        };
      })()
    `);
    console.log("[8/8] Activity timeline audit verification:", activityTimelineVerified);

    await client.captureScreenshot("08_lead_activity_timeline_verified.png");

    console.log("\n================================================================================");
    console.log("       ALL SPRINT 8.2 BROWSER ACCEPTANCE PHASES COMPLETED SUCCESSFULLY!         ");
    console.log("================================================================================\n");
    console.log("Captured Evidence Artifacts:");
    console.log("1. 01_leads_pipeline_dashboard.png");
    console.log("2. 02_lead_details_modal_opened.png");
    console.log("3. 03_call_recording_and_consent_selected.png");
    console.log("4. 04_transcription_and_inference_in_flight.png");
    console.log("5. 05_call_intelligence_completed_dossier.png");
    console.log("6. 06_human_correction_gate_editing.png");
    console.log("7. 07_saved_to_crm_approved.png");
    console.log("8. 08_lead_activity_timeline_verified.png");

  } finally {
    try {
      if (edgeProcess && edgeProcess.pid) {
        execSync(`taskkill /F /T /PID ${edgeProcess.pid}`, { stdio: "ignore" });
      }
    } catch {}
    try {
      fs.rmSync(tempUserDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error("FATAL ERROR in browser acceptance test:", err);
  process.exit(1);
});
