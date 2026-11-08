# Evolix OS — Windows Local Ollama AI Setup Guide

This guide details how to run the Evolix OS local AI worker on your Windows laptop.

---

## 1. Prerequisites Check

### 1.1 Check Ollama Installation
Ollama is installed on your machine. You can verify it by opening PowerShell and running:

```powershell
ollama --version
```

If Ollama is not installed or requires updating, download the official Windows installer from:
[https://ollama.com/download](https://ollama.com/download)

### 1.2 Verify Ollama Daemon is Running
The Ollama engine listens on local loopback `http://127.0.0.1:11434`.

To start Ollama manually in headless mode if not already running:

```powershell
# Set models directory if custom (e.g. D:\Ollama\models)
$env:OLLAMA_MODELS = "D:\Ollama\models"
& "D:\Ollama\app\ollama.exe" serve
```

Verify in another PowerShell tab:
```powershell
Invoke-RestMethod -Uri http://127.0.0.1:11434/api/tags
```

---

## 2. Model Installation & Verification

Evolix OS uses lightweight, efficient instruction-tuned models for structured CRM extraction.

### Available Models on This Machine:
- `qwen3.5:4b` (Verified & Recommended for local CPU/GPU balance)
- `apna-galla-helper:latest`

### To Pull Alternative Models (Optional):
```powershell
# Lightweight Llama 3.2 3B
ollama pull llama3.2:3b

# Llama 3.1 8B (Requires 8GB+ VRAM/RAM)
ollama pull llama3.1:8b

# Mistral 7B
ollama pull mistral:7b
```

---

## 3. Worker Environment Configuration

Navigate to the project root:
```powershell
cd d:\evolix\Evolix-CRM
```

Ensure `tools/evolix-ai-worker/.env` exists (or copy from `.env.example`):
```powershell
Copy-Item tools\evolix-ai-worker\.env.example tools\evolix-ai-worker\.env
```

Review the values in `tools/evolix-ai-worker/.env`:
```ini
EVOLIX_API_URL=http://localhost:3000
AI_WORKER_ID=founder-laptop-worker-01
AI_WORKER_SECRET=evolix-local-ai-worker-dev-secret-key-2026
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_TEXT_MODEL=qwen3.5:4b
AI_POLL_INTERVAL_SECONDS=5
AI_REQUEST_TIMEOUT_SECONDS=120
AI_LEASE_SECONDS=60
```

> [!NOTE]
> `AI_WORKER_SECRET` must match the `AI_WORKER_SECRET` defined in the root Evolix OS `.env` file.

---

## 4. Starting the Worker

### 4.1 Run Pre-Flight Health Check
Verify both Ollama and the Cloud API with one command:
```powershell
npm run ai:worker:health
```

Expected output:
```
[PASS] Ollama is online. Model 'qwen3.5:4b' is verified.
[PASS] Evolix CRM API responded with status 200 OK.
```

### 4.2 Start the Worker Daemon
```powershell
npm run ai:worker:dev
```

You will see:
```
=================================================
       EVOLIX OS — LOCAL OLLAMA AI WORKER        
=================================================
Worker ID:          founder-laptop-worker-01
Cloud API URL:      http://localhost:3000
Ollama Base URL:    http://127.0.0.1:11434
Ollama Text Model:  qwen3.5:4b
Poll Interval:      5s
Lease Duration:     60s
=================================================

[Ollama] Connection verified! Selected model 'qwen3.5:4b' is ready.
[Worker] Starting polling loop on http://localhost:3000...
```

The worker is now polling for queued jobs. When an authorized user clicks **"Generate AI Summary"** in any Lead record, this worker will automatically:
1. Claim the job with atomic concurrency fencing.
2. Execute inference locally on Ollama.
3. Validate structured JSON.
4. Submit the completed result back to Evolix OS.

### 4.3 Stopping the Worker Safely
Press `Ctrl + C` in the terminal. The worker intercepts `SIGINT`, completes any currently processing inference job, releases the lease, and exits cleanly.

---

## 5. Automated Verification

To run the automated end-to-end integration test on your local hardware:
```powershell
npm run ai:worker:test
```

This creates a temporary synthetic lead, enqueues an AI task, runs real local Ollama inference, validates the Zod output schema, submits the result, verifies DB persistence, and cleans up the test record.

---

## 6. Troubleshooting Common Issues

| Issue | Cause | Resolution |
| :--- | :--- | :--- |
| `Cannot connect to Ollama at http://127.0.0.1:11434` | Ollama background process is not running. | Run `& "D:\Ollama\app\ollama.exe" serve` in a background terminal. |
| `Model 'qwen3.5:4b' is not installed` | Missing model weights in Ollama directory. | Run `ollama pull qwen3.5:4b` or set `OLLAMA_TEXT_MODEL` in `.env`. |
| `401 Unauthorized from /api/ai/worker/claim` | `AI_WORKER_SECRET` mismatch. | Verify `AI_WORKER_SECRET` matches in both root `.env` and `tools/evolix-ai-worker/.env`. |
| `Inference timed out after 120 seconds` | Heavy background load or large prompt. | Increase `AI_REQUEST_TIMEOUT_SECONDS=180` in `tools/evolix-ai-worker/.env`. |

---

## 7. Optional: Run on Startup via Windows Task Scheduler

When you are ready to have the AI worker run in the background upon Windows login:
1. Open PowerShell as Administrator.
2. Create a background task:
```powershell
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c cd /d D:\evolix\Evolix-CRM && npm run ai:worker:dev"
$trigger = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName "EvolixLocalAiWorker" -Action $action -Trigger $trigger -Description "Evolix OS Local Ollama AI Worker Daemon"
```

