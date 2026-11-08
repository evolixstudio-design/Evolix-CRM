import { config } from "./config.js";
import { OllamaClient } from "./ollama.js";
import { EvolixApiClient } from "./client.js";

async function runHealthCheck() {
  console.log("=== EVOLIX AI WORKER PRE-FLIGHT HEALTH CHECK ===");
  console.log(`Configured Worker ID:   ${config.workerId}`);
  console.log(`Evolix CRM API:         ${config.evolixApiUrl}`);
  console.log(`Ollama Endpoint:        ${config.ollamaBaseUrl}`);
  console.log(`Target Text Model:      ${config.ollamaModel}\n`);

  // 1. Check Ollama
  console.log("1. Checking Local Ollama Daemon...");
  const ollama = new OllamaClient();
  const ollamaStatus = await ollama.verifyModel();
  if (ollamaStatus.ok) {
    console.log(`   [PASS] Ollama is online. Model '${config.ollamaModel}' is verified.`);
  } else {
    console.error(`   [FAIL] Ollama issue: ${ollamaStatus.message}`);
  }

  // 2. Check Evolix Cloud API
  console.log("\n2. Checking Evolix OS Cloud API Health...");
  const client = new EvolixApiClient();
  try {
    const health = await client.checkHealth();
    console.log(`   [PASS] Evolix CRM API responded with status 200 OK.`);
    console.log(`   Queue Status:`);
    console.log(`     - Queued:     ${health.data?.queue?.QUEUED ?? 0}`);
    console.log(`     - Processing: ${health.data?.queue?.PROCESSING ?? 0}`);
    console.log(`     - Completed:  ${health.data?.queue?.COMPLETED ?? 0}`);
    console.log(`     - Failed:     ${health.data?.queue?.FAILED ?? 0}`);
    console.log(`   Worker Online:  ${health.data?.workerOnline ? "YES" : "NO"}`);
    if (health.data?.lastHeartbeatAt) {
      console.log(`   Last Heartbeat: ${health.data.lastHeartbeatAt}`);
    }
  } catch (err: any) {
    console.error(`   [FAIL] Could not connect to Evolix CRM API: ${err.message}`);
  }

  console.log("\n================================================");
}

runHealthCheck();

