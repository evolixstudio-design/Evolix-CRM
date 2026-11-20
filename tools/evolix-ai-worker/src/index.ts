import { config } from "./config.js";
import { OllamaClient } from "./ollama.js";
import { EvolixApiClient } from "./client.js";
import { processLeadSummaryTask } from "./tasks/lead-summary.js";
import { processCallSummaryTask } from "./tasks/call-summary.js";

const ollama = new OllamaClient();
const apiClient = new EvolixApiClient();

let isShuttingDown = false;
let isCurrentlyProcessing = false;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Graceful termination handling
process.on("SIGINT", async () => {
  console.log("\n[Worker] Caught SIGINT. Requesting graceful shutdown...");
  isShuttingDown = true;
  if (!isCurrentlyProcessing) {
    console.log("[Worker] No active jobs. Exiting cleanly.");
    process.exit(0);
  } else {
    console.log("[Worker] Waiting for current inference job to complete before exiting...");
  }
});

process.on("SIGTERM", async () => {
  console.log("\n[Worker] Caught SIGTERM. Shutting down...");
  isShuttingDown = true;
  if (!isCurrentlyProcessing) process.exit(0);
});

async function main() {
  if (!config.workerSecret) throw new Error("Configure AI_WORKER_SECRET before starting the worker.");
  console.log("=================================================");
  console.log("       EVOLIX OS — LOCAL OLLAMA AI WORKER        ");
  console.log("=================================================");
  console.log(`Worker ID:          ${config.workerId}`);
  console.log(`Cloud API URL:      ${config.evolixApiUrl}`);
  console.log(`Ollama Base URL:    ${config.ollamaBaseUrl}`);
  console.log(`Ollama Text Model:  ${config.ollamaModel}`);
  console.log(`Poll Interval:      ${config.pollIntervalSeconds}s`);
  console.log(`Lease Duration:     ${config.leaseSeconds}s`);
  console.log("=================================================\n");

  // Verify Ollama connection
  let modelVerified = false;
  while (!modelVerified && !isShuttingDown) {
    const check = await ollama.verifyModel();
    if (check.ok) {
      console.log(`[Ollama] Connection verified! Selected model '${config.ollamaModel}' is ready.`);
      modelVerified = true;
    } else {
      console.warn(`[Ollama] ${check.message}`);
      console.warn(`[Ollama] Retrying connection in 10 seconds...`);
      await sleep(10000);
    }
  }

  console.log(`[Worker] Starting polling loop on ${config.evolixApiUrl}...\n`);

  let consecutiveErrors = 0;

  while (!isShuttingDown) {
    try {
      const job = await apiClient.claimJob();

      if (!job) {
        // Queue is empty. Sleep with minor jitter (0 to 1500ms) to avoid thundering herd
        const jitter = Math.floor(Math.random() * 1500);
        await sleep(config.pollIntervalSeconds * 1000 + jitter);
        consecutiveErrors = 0;
        continue;
      }

      consecutiveErrors = 0;
      isCurrentlyProcessing = true;
      console.log(`[Worker] Claimed job ${job.id} | Task: ${job.taskType} | Attempt: ${job.attempts}/${job.maxAttempts}`);

      // Start periodic lease renewal heartbeat
      const heartbeatIntervalMs = Math.max(Math.floor((config.leaseSeconds * 1000) / 3), 10000);
      const heartbeatTimer = setInterval(async () => {
        const renewed = await apiClient.sendHeartbeat(job.id, job.leaseToken);
        if (renewed) {
          console.log(`[Worker] Lease renewed successfully for job ${job.id}`);
        } else {
          console.warn(`[Worker] Heartbeat lease renewal failed for job ${job.id}`);
        }
      }, heartbeatIntervalMs);

      try {
        let taskResult: { success: boolean; result?: any; error?: string };

        switch (job.taskType) {
          case "LEAD_SUMMARY":
            taskResult = await processLeadSummaryTask(job.payload, ollama);
            break;
          case "CALL_SUMMARY":
            taskResult = await processCallSummaryTask(job.payload, ollama);
            break;
          default:
            taskResult = {
              success: false,
              error: `Unsupported task type '${job.taskType}' on this worker`,
            };
        }

        clearInterval(heartbeatTimer);

        if (taskResult.success) {
          await apiClient.completeJob(job.id, job.leaseToken, taskResult.result);
          console.log(`[Worker] Job ${job.id} COMPLETED and submitted successfully!`);
        } else {
          console.error(`[Worker] Task execution failed for job ${job.id}: ${taskResult.error}`);
          await apiClient.failJob(
            job.id,
            job.leaseToken,
            taskResult.error || "Unknown task error",
            "TASK_EXECUTION_ERROR",
            job.attempts < job.maxAttempts
          );
        }
      } catch (execError: any) {
        clearInterval(heartbeatTimer);
        console.error(`[Worker] Unexpected error executing job ${job.id}:`, execError.message);
        await apiClient.failJob(
          job.id,
          job.leaseToken,
          execError.message,
          "UNHANDLED_EXCEPTION",
          job.attempts < job.maxAttempts
        );
      } finally {
        isCurrentlyProcessing = false;
        if (isShuttingDown) {
          console.log("[Worker] Finished processing active job. Shutting down.");
          process.exit(0);
        }
      }
    } catch (pollErr: any) {
      consecutiveErrors++;
      const backoffSec = Math.min(Math.pow(2, consecutiveErrors), 30);
      console.error(`[Worker] Network or API polling error: ${pollErr.message}. Backing off for ${backoffSec}s...`);
      await sleep(backoffSec * 1000);
    }
  }

  console.log("[Worker] Daemon exited cleanly.");
}

main().catch((err) => {
  console.error("[Worker] Fatal daemon failure:", err);
  process.exit(1);
});

