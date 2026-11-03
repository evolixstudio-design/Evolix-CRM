/**
 * Evolix Studio — Built-in Native WhatsApp Multi-Device Gateway
 * Runs pure TypeScript/Node.js Baileys engine on port 8080
 * Configured for official Evolix sender: +91 75660 35253
 */

import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import http from "http";
import QRCode from "qrcode";
import fs from "fs";
import path from "path";

const PORT = Number(process.env.WHATSAPP_GATEWAY_PORT) || 8085;
const AUTH_DIR = path.join(process.cwd(), ".whatsapp_auth");

if (!fs.existsSync(AUTH_DIR)) {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
}

let sock: WASocket | null = null;
let currentQR: string | null = null;
let connectionState: "connecting" | "open" | "close" = "connecting";
let isConnected = false;

const logger = pino({ level: "silent" });

async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version, isLatest } = await fetchLatestBaileysVersion().catch(() => ({
    version: [2, 3000, 1015901307] as any,
    isLatest: true,
  }));

  console.log(`[WhatsApp Gateway] Starting Multi-Device Engine (Baileys v${version.join(".")})...`);

  sock = makeWASocket({
    version,
    logger: logger as any,
    printQRInTerminal: true,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger as any),
    },
    browser: ["Evolix OS", "Chrome", "1.0.0"],
    connectTimeoutMs: 60000,
    keepAliveIntervalMs: 25000,
    emitOwnEvents: false,
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      try {
        currentQR = await QRCode.toDataURL(qr, {
          margin: 2,
          width: 320,
          color: { dark: "#0f172a", light: "#ffffff" },
        });
        console.log("[WhatsApp Gateway] 📸 New QR code generated. Ready to scan!");
      } catch (err: any) {
        console.error("[WhatsApp Gateway] Error generating QR data URL:", err.message);
      }
    }

    if (connection === "open") {
      isConnected = true;
      connectionState = "open";
      currentQR = null;
      console.log("\n=======================================================");
      console.log("  ✅ WHATSAPP SESSION CONNECTED & READY!");
      console.log("  Official Evolix Sender: +91 75660 35253");
      console.log("=======================================================\n");
    } else if (connection === "close") {
      isConnected = false;
      connectionState = "close";
      const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.log(`[WhatsApp Gateway] Connection closed (code ${statusCode}). Reconnecting: ${shouldReconnect}`);

      if (shouldReconnect) {
        setTimeout(startWhatsApp, 3000);
      } else {
        console.log("[WhatsApp Gateway] Logged out. Clearing credentials...");
        try {
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        } catch {}
        setTimeout(startWhatsApp, 2000);
      }
    } else if (connection === "connecting") {
      connectionState = "connecting";
    }
  });
}

// REST API Server for Evolix-CRM integration
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  const pathname = url.pathname;
  const method = req.method || "GET";

  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, apikey");

  if (method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // Parse JSON Body
  let body: any = {};
  if (method === "POST" || method === "PUT") {
    try {
      const buffers = [];
      for await (const chunk of req) {
        buffers.push(chunk);
      }
      const dataStr = Buffer.concat(buffers).toString();
      if (dataStr) {
        body = JSON.parse(dataStr);
      }
    } catch {}
  }

  // 1. Instance Status
  if (pathname.includes("/status")) {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        success: true,
        instance: {
          instanceName: "evolix_7566035253",
          state: isConnected ? "open" : "connecting",
        },
        state: isConnected ? "open" : "connecting",
        connected: isConnected,
      })
    );
    return;
  }

  // 2. Instance QR Code
  if (pathname.includes("/qrcode")) {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        success: true,
        qrcode: currentQR,
        data: {
          qrcode: currentQR,
        },
      })
    );
    return;
  }

  // 3. Create Instance
  if (pathname === "/instance/create") {
    if (!sock) {
      startWhatsApp();
    }
    res.writeHead(200);
    res.end(
      JSON.stringify({
        success: true,
        instance: { instanceName: body.instanceName || "evolix_7566035253" },
        qrcode: currentQR,
      })
    );
    return;
  }

  // 4. Send Text Message
  if (pathname === "/message/sendText") {
    if (!isConnected || !sock) {
      res.writeHead(400);
      res.end(
        JSON.stringify({
          success: false,
          error: "WhatsApp session is not connected. Scan the QR code first.",
        })
      );
      return;
    }

    const number = (body.number || "").replace(/[^0-9]/g, "");
    const text = body.text || "";

    if (!number || !text) {
      res.writeHead(400);
      res.end(JSON.stringify({ success: false, error: "Number and text are required." }));
      return;
    }

    try {
      const jid = number.includes("@s.whatsapp.net") ? number : `${number}@s.whatsapp.net`;
      const sent = await sock.sendMessage(jid, { text });
      console.log(`[WhatsApp Gateway] 📤 Sent message to +${number}: "${text.substring(0, 40)}..."`);
      res.writeHead(200);
      res.end(
        JSON.stringify({
          success: true,
          key: sent?.key,
          messageId: sent?.key?.id,
        })
      );
    } catch (err: any) {
      console.error("[WhatsApp Gateway] Error sending text:", err.message);
      res.writeHead(500);
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // 5. Send Media Message
  if (pathname === "/message/sendMedia") {
    if (!isConnected || !sock) {
      res.writeHead(400);
      res.end(JSON.stringify({ success: false, error: "WhatsApp session not connected." }));
      return;
    }

    const number = (body.number || "").replace(/[^0-9]/g, "");
    const mediaUrl = body.mediaUrl || "";

    if (!number || !mediaUrl) {
      res.writeHead(400);
      res.end(JSON.stringify({ success: false, error: "Number and mediaUrl are required." }));
      return;
    }

    try {
      const jid = number.includes("@s.whatsapp.net") ? number : `${number}@s.whatsapp.net`;
      const response = await fetch(mediaUrl);
      const buffer = Buffer.from(await response.arrayBuffer());

      let messagePayload: any = {
        document: buffer,
        mimetype: "application/pdf",
        fileName: body.fileName || "document.pdf",
        caption: body.caption || "",
      };

      if (body.mediaType === "image" || mediaUrl.match(/\.(jpg|jpeg|png|webp)$/i)) {
        messagePayload = { image: buffer, caption: body.caption || "" };
      }

      const sent = await sock.sendMessage(jid, messagePayload);
      res.writeHead(200);
      res.end(
        JSON.stringify({
          success: true,
          key: sent?.key,
          messageId: sent?.key?.id,
        })
      );
    } catch (err: any) {
      res.writeHead(500);
      res.end(JSON.stringify({ success: false, error: err.message }));
    }
    return;
  }

  // 6. Delete Instance / Logout
  if (method === "DELETE") {
    if (sock) {
      await sock.logout().catch(() => {});
      sock = null;
    }
    try {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    } catch {}
    isConnected = false;
    currentQR = null;
    res.writeHead(200);
    res.end(JSON.stringify({ success: true, message: "Logged out." }));
    setTimeout(startWhatsApp, 2000);
    return;
  }

  // Default 404
  res.writeHead(404);
  res.end(JSON.stringify({ error: "Endpoint not found" }));
});

// Start Gateway Server
server.listen(PORT, () => {
  console.log(`\n=======================================================`);
  console.log(`  🚀 EVOLIX NATIVE WHATSAPP GATEWAY ONLINE`);
  console.log(`  Listening on http://localhost:${PORT}`);
  console.log(`  Target Sender: +91 75660 35253`);
  console.log(`=======================================================\n`);
  startWhatsApp();
});
