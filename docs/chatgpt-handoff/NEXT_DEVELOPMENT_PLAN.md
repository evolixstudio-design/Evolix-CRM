# Evolix OS — Next Development Plan & Local Ollama AI Architecture

## 1. Upcoming Milestone Roadmap

1. **Immediate Stabilization:**
   - Deploy recent frontend defensive guards (`/finance`, `/recurring`, `/credentials`) to Vercel production.
   - Confirm with founders whether the 3 pending invoices (`INV-2026-0012`, `INV-2026-0023`, `INV-2026-0028` totaling ₹32,650.00) are paid to reconcile Outstanding Inflow to ₹0.00.
2. **Git History Secret Remediation Plan:**
   - Execute approved git-filter-repo / BFG cleanup on an isolated mirror branch to strip legacy `.env` files from commits `5b17ac4fa` and `629d2fd1`.
3. **Local Ollama AI Integration (Sprint 7):**
   - Implement the hybrid asynchronous local AI worker bridge.

---

## 2. Local Ollama AI Integration Architecture

### 2.1 The Architectural Challenge
- **Constraints:**
  - Vercel Serverless functions have execution limits (10s–60s timeouts) and lack GPU compute.
  - Commercial cloud LLMs (OpenAI, Claude) incur recurring per-token API costs and transmit confidential client proposals and financial data to external third parties.
  - The agency has powerful local workstations (Windows PC with dedicated NVIDIA GPUs) capable of running high-performance local open-source models (Llama 3.1 8B, Mistral, Qwen 2.5, DeepSeek Coder) for free via **Ollama**.

### 2.2 The Asynchronous Queue-Worker Bridge

```
┌────────────────────────────────────────────────────────────────────────┐
│                        CLOUD LAYER (VERCEL)                            │
│                                                                        │
│  User triggers AI task:                                                │
│  • Proposal Drafting                                                   │
│  • Lead Classification                                                 │
│  • Meeting Summary Extraction                                          │
│  • WhatsApp Message Auto-Response                                      │
│                                                                        │
│                      │ POST /api/ai/jobs                               │
│                      ▼                                                 │
│  ┌──────────────────────────────────────────────────────────────┐      │
│  │ API Gateway (Next.js Route Handler)                          │      │
│  │ • Validates payload & enqueues job into database             │      │
│  │ • Returns HTTP 202 Accepted { jobId: "uuid", status: QUEUED } │      │
│  └──────────────────────────────┬───────────────────────────────┘      │
└─────────────────────────────────┼──────────────────────────────────────┘
                                  │
                                  ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        PERSISTENCE LAYER (NEON)                        │
│                                                                        │
│  Table: `ai_job_queue`                                                 │
│  ├── id (UUID PK)                                                      │
│  ├── taskType (e.g. "LEAD_SCORING", "PROPOSAL_DRAFT")                  │
│  ├── payload (JSON input context)                                      │
│  ├── status ("QUEUED", "PROCESSING", "COMPLETED", "FAILED")            │
│  ├── result (JSON output from LLM)                                     │
│  ├── lockedAt, lockedBy, attempts, error                               │
│  └── createdAt, updatedAt                                              │
└─────────────────────────────────▲──────────────────────────────────────┘
                                  │
                                  │ HTTPS Long-Polling / Webhook Stream
                                  │ Token: `AI_WORKER_SECRET` (HMAC SHA-256)
                                  │
┌─────────────────────────────────┴──────────────────────────────────────┐
│                   LOCAL WORKER LAYER (FOUNDER'S PC)                    │
│                                                                        │
│  `evolix-ai-worker` (Node.js / TypeScript daemon running on Windows)   │
│  1. Polls: GET /api/ai/worker/poll (Claim next job via atomic lease)   │
│  2. Dispatches prompt to Local Ollama:                                 │
│     POST http://localhost:11434/api/generate                           │
│     Model: llama3.1:8b-instruct-q8_0 or mistral-nemo                    │
│  3. Formats & validates LLM response using Zod schema                  │
│  4. Submits completion: POST /api/ai/worker/complete                   │
│     Updates DB row to status: COMPLETED with result payload            │
└────────────────────────────────────────────────────────────────────────┘
```

### 2.3 Key Benefits of this Architecture
1. **Zero Cloud Timeout Issues:** Long LLM generations (30s–120s) run on the local GPU without triggering Vercel 15s function timeouts.
2. **Zero Cloud Egress / API Costs:** Unlimited inferences at zero operational cost.
3. **Data Privacy & Client Confidentiality:** Proprietary client data never leaves Evolix Studio's local hardware to third-party AI companies.
4. **Offline Resilience:** If the local worker PC is offline or sleeping, jobs safely queue in PostgreSQL and process automatically once the worker resumes.
5. **No Open Ports or Tunneling Required:** The local worker connects *outbound* via standard HTTPS to the Vercel API. No inbound firewall ports or public tunnels (e.g. ngrok) are required on the local network.

---

## 3. Step-by-Step Implementation Plan for Ollama Integration

### Step 1: Database Schema Expansion
Add `AiJobQueue` model to `prisma/schema.prisma`:
```prisma
enum AiJobStatus {
  QUEUED
  PROCESSING
  COMPLETED
  FAILED
  CANCELLED
}

model AiJob {
  id          String      @id @default(uuid()) @db.Uuid
  taskType    String      // e.g. "PROPOSAL_GEN", "LEAD_ENRICH", "WHATSAPP_REPLY"
  status      AiJobStatus @default(QUEUED)
  payload     Json
  result      Json?
  error       String?
  attempts    Int         @default(0)
  lockedAt    DateTime?
  lockedBy    String?
  createdById String      @db.Uuid
  createdAt   DateTime    @default(now())
  updatedAt   DateTime    @updatedAt

  createdBy   User        @relation(fields: [createdById], references: [id])

  @@index([status, createdAt])
  @@map("ai_jobs")
}
```

### Step 2: Cloud API Endpoints
- `POST /api/ai/jobs`: User/CRM initiates an AI task. Validates payload and enqueues job.
- `GET /api/ai/jobs/[id]`: Frontend polls job status or listens via SSE for completion.
- `POST /api/ai/worker/poll`: Local worker authenticates via `Bearer <AI_WORKER_SECRET>`, claims pending jobs using atomic database leasing (`lockedAt = NOW()`).
- `POST /api/ai/worker/complete`: Local worker submits the generated output and marks job `COMPLETED`.

### Step 3: Local Worker Daemon Setup
- Lightweight Node.js/TypeScript script packaged as a Windows background service (`pm2` or Windows Task Scheduler).
- Calls local Ollama REST API at `http://localhost:11434/api/chat`.

