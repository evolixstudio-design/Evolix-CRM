import fs from "fs";
import path from "path";
import { WorkerConfig } from "./types.js";

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf-8");
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"](.*)['"]$/, "$1");
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

// 1. Try local worker .env
loadEnvFile(path.resolve(process.cwd(), "tools/evolix-ai-worker/.env"));
loadEnvFile(path.resolve(process.cwd(), ".env"));

export const config: WorkerConfig = {
  evolixApiUrl: (process.env.EVOLIX_API_URL || "http://localhost:3000").replace(/\/$/, ""),
  workerId: process.env.AI_WORKER_ID || `win-laptop-${process.pid}`,
  workerSecret: process.env.AI_WORKER_SECRET || "evolix-local-ai-worker-dev-secret-key-2026",
  ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, ""),
  ollamaModel: process.env.OLLAMA_TEXT_MODEL || "qwen3.5:4b",
  pollIntervalSeconds: parseInt(process.env.AI_POLL_INTERVAL_SECONDS || "5", 10),
  requestTimeoutSeconds: parseInt(process.env.AI_REQUEST_TIMEOUT_SECONDS || "120", 10),
  leaseSeconds: parseInt(process.env.AI_LEASE_SECONDS || "60", 10),
};

