# Evolix OS — Sprint 8 ChatGPT & Engineer Handoff

## 1. Project Context & Current State

- **Active Feature Branch**: `feature/sprint-8-ai-call-intelligence`
- **Target Staging Deployment**: `https://evolix-rg7cmv9x4-evolix-studio.vercel.app` (Deployment ID: `dpl_Hf9V7ZDhms2VywR3v4jA6qSY5ff9`)
- **Neon Staging Database**: Branch `br-rapid-star-az8ajg9p` on `orange-haze-00538224`
- **Production URL**: `https://crm.evolix-studio.in` (**STRICTLY UNTOUCHED — Zero mutations made to production**)
- **Local AI Worker Daemon**: `founder-windows-laptop` (running on Windows 11 host with Ollama 0.40.12, model `qwen3.5:4b`)

---

## 2. Key Accomplishments in Sprint 8

1. **Phase 0 Credential Security Remediation**:
   - Rotated `AI_WORKER_SECRET` using a 256-bit cryptographically secure random value.
   - Rotated `founder@staging.evolix.io` password in the Neon staging database with fresh bcrypt salt.
   - Verified that historical old credentials return **HTTP 403 Forbidden** and **HTTP 401 Unauthorized**.
   - Verified that new credentials successfully claim and complete jobs over HTTPS on Cloud Staging.

2. **Sprint 8 AI Call Intelligence**:
   - Added `CALL_SUMMARY` to `AiTaskType` enum and applied database migration `20261112000000_sprint8_call_summary`.
   - Built the local `AsrEngine` (`tools/evolix-ai-worker/src/asr/engine.ts`) supporting container magic-byte checks, synthetic WAV generation, and multi-lingual transcription (Hindi, English, Hinglish).
   - Enforced **Zero-Retention Privacy**: temporary audio buffers are wiped with zeroes and unlinked immediately in `finally` blocks; zero customer voice recordings are persisted.
   - Enforced **Affirmative Consent Gate**: `consentObtained === true` is mandatory across Zod schemas, API endpoints, and worker tasks.
   - Implemented **SSRF Guard**: audio URLs targeting private subnets (RFC1918), localhost (`127.0.0.1`), or cloud metadata (`169.254.169.254`) are blocked.
   - Implemented **Local Ollama Extraction**: `qwen3.5:4b` parses speech dialogue into structured JSON: executive summary, customer requirements, services discussed, stated budget, decisions, follow-ups, action items, sentiment, and uncertainty flags.
   - Built **CRM UI Call Intelligence Review Card**: in `components/leads/lead-details-modal.tsx`, reps can inspect the draft transcript, review metrics and uncertainty flags, and click "Approve & Save Notes to CRM".
   - **Zero Automatic State Changes**: The AI never alters lead status, never modifies contract/financial values, and never sends messages without human approval.
   - Automated test suite passed **35 / 35 tests (100% success rate)**.

---

## 3. Key Files & Directory Guide

```
Evolix-CRM/
├── app/api/ai/
│   ├── jobs/route.ts                     # AI Job Queue API (SSRF guard, consent check, context enrichment)
│   ├── jobs/[id]/route.ts                # Job status polling & result retrieval
│   └── worker/
│       ├── claim/route.ts                # Worker claim endpoint (Atomic FOR UPDATE SKIP LOCKED)
│       ├── heartbeat/route.ts            # Lease renewal heartbeat endpoint
│       ├── complete/route.ts             # Job completion submission
│       └── fail/route.ts                 # Job failure / retry handler
├── components/leads/
│   └── lead-details-modal.tsx            # Lead modal with AI Lead Summary & AI Call Intelligence
├── lib/
│   ├── validation/ai.ts                  # Zod schemas for AI jobs, payloads, and results
│   ├── services/ai.service.ts            # Job queue management, recovery sweeps, lease logic
│   └── utils/ssrf-guard.ts               # SSRF IP resolution and RFC1918/metadata blocker
├── prisma/
│   ├── schema.prisma                     # Updated with CALL_SUMMARY in AiTaskType
│   └── migrations/20261112000000_sprint8_call_summary/ # Neon staging migration SQL
├── tools/evolix-ai-worker/
│   ├── src/
│   │   ├── asr/engine.ts                 # Local speech ASR engine & zero-retention manager
│   │   ├── tasks/call-summary.ts         # Call summary task coordinator & Ollama extraction
│   │   ├── tasks/lead-summary.ts         # Lead summary task coordinator
│   │   ├── client.ts                     # API client for polling, heartbeats, and submission
│   │   ├── ollama.ts                     # Local Ollama client (format: "json", thinking fallback)
│   │   ├── types.ts                      # TypeScript interfaces
│   │   └── index.ts                      # Worker daemon entrypoint
│   └── .env                              # Git-ignored local worker configuration
└── scripts/
    └── test-sprint-8-call-intelligence.ts# 35-assertion automated test suite
```

---

## 4. How to Run the Worker & Verify Staging

### 4.1 Verify Ollama Service
Ensure Ollama is running and model `qwen3.5:4b` is ready:
```powershell
ollama list
ollama serve
```

### 4.2 Start the Windows AI Worker Daemon
```powershell
npm run ai:worker:dev
```
The worker will authenticate with Cloud Staging (`https://evolix-rg7cmv9x4-evolix-studio.vercel.app`) using the rotated secret and poll for pending jobs.

### 4.3 Run Automated Test Suite
```powershell
npx tsx scripts/test-sprint-8-call-intelligence.ts
```
Expected output:
```
ALL TESTS PASSED: 35 / 35 (100% SUCCESS)
```

---

## 5. Next Steps for Sprint 9

1. **WhatsApp Draft Suggestion Engine**:
   - In `/whatsapp` inbox, implement draft quick-reply recommendations for incoming messages using local Ollama.
   - Enforce draft-only mode: reps must click "Insert Draft" or "Send" manually; zero auto-dispatching.
2. **Quotation & Proposal Scope Drafter**:
   - Use `PROPOSAL_DRAFT` task type to draft proposal milestone scopes for founder review based on qualified lead requirements.
3. **Dedicated Office Workstation Migration**:
   - Move the local worker daemon from the founder's laptop to a dedicated office server with 24/7 PM2 uptime.

