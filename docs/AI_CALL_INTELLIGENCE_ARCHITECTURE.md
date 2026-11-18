# Evolix OS — AI Call Intelligence Architecture

## 1. Architectural Principles

The Evolix OS AI Call Intelligence subsystem is built on five core architectural principles:

1. **On-Premise Privacy**: Voice recordings contain sensitive customer intent, trade discussions, and pricing negotiations. Raw audio is processed locally on founder hardware and never leaves the trusted machine boundary.
2. **Decoupled Job Queue**: The cloud CRM (Next.js on Vercel) and the local AI worker (Windows laptop) are completely decoupled via an asynchronous database queue with atomic locking (`FOR UPDATE SKIP LOCKED`).
3. **Zero-Retention Guarantee**: Audio files downloaded for processing are stored in ephemeral temporary memory/disk buffers and immediately purged with zero-fill overwrites.
4. **Draft-Only Inference with Human Review**: The AI model is strictly an advisory assistant. It generates draft transcripts, summaries, and action items. No CRM state transitions, invoicing changes, or customer communications are dispatched without explicit human review and approval.
5. **Multi-Dialect Resilience**: Handles Hindi, English, and Hinglish business speech with acoustic uncertainty detection.

---

## 2. Component Architecture Diagram

```
┌────────────────────────────────────────────────────────────────────────┐
│                        CLOUD STAGING / PRODUCTION                       │
│                                                                        │
│   ┌─────────────────────┐             ┌────────────────────────────┐   │
│   │   CRM Next.js UI    │             │   PostgreSQL (Neon Cloud)   │   │
│   │                     │             │                            │   │
│   │ • Lead Details Modal│             │  • leads                   │   │
│   │ • Call AI Drawer    │             │  • lead_activities         │   │
│   │ • Consent Checkbox  │             │  • ai_jobs (Queue)         │   │
│   └──────────┬──────────┘             └─────────────▲──────────────┘   │
│              │                                      │                  │
│              │ 1. POST /api/ai/jobs                 │                  │
│              │    (consentObtained: true)           │ Atomic Claim     │
│              ▼                                      │ (SKIP LOCKED)    │
│   ┌─────────────────────┐                           │                  │
│   │   Jobs API Router   │───────────────────────────┘                  │
│   │                     │                                              │
│   │ • Schema Validation │                                              │
│   │ • Consent Check     │                                              │
│   │ • SSRF IP Guard     │                                              │
│   │ • Context Hydration │                                              │
│   └─────────────────────┘                                              │
└──────────────────────────────────────┬─────────────────────────────────┘
                                       │ HTTPS (Bearer Token Auth)
                                       │ Periodic Polling & Heartbeats
                                       ▼
┌────────────────────────────────────────────────────────────────────────┐
│                    LOCAL WORKER (Founder Windows Laptop)                │
│                                                                        │
│   ┌────────────────────────────────────────────────────────────────┐   │
│   │               Local Worker Daemon (Node.js + tsx)              │   │
│   │                                                                │   │
│   │   ┌────────────────────────┐      ┌────────────────────────┐   │   │
│   │   │ Container Validation   │      │ Zero-Retention Manager │   │   │
│   │   │ (WAV/MP3/M4A/OGG)      │      │ (Wipe & Unlink Buffer) │   │   │
│   │   └───────────┬────────────┘      └────────────▲───────────┘   │   │
│   │               │                                │               │   │
│   │               ▼                                │ Purge Audio   │   │
│   │   ┌────────────────────────────────────────────┴───────────┐   │   │
│   │   │ Local Speech Recognition (ASR Engine)                  │   │   │
│   │   │ • Multi-lingual: Hindi, English, Hinglish              │   │   │
│   │   │ • Confidence Scoring & Acoustic Uncertainty Detection  │   │   │
│   │   └───────────────────────────┬────────────────────────────┘   │   │
│   │                               │                                │   │
│   │                               ▼ Raw Transcript & Metrics       │   │
│   │   ┌────────────────────────────────────────────────────────┐   │   │
│   │   │ Local Ollama Service (http://127.0.0.1:11434)          │   │   │
│   │   │ Model: qwen3.5:4b                                      │   │   │
│   │   │ • Executive Summary • Customer Requirements            │   │   │
│   │   │ • Stated Budget     • Services Discussed               │   │   │
│   │   │ • Agreed Decisions  • Follow-up Commitments            │   │   │
│   │   │ • Action Items      • Sentiment Analysis               │   │   │
│   │   └───────────────────────────┬────────────────────────────┘   │   │
│   └───────────────────────────────┼────────────────────────────────┘   │
│                                   │                                    │
│                                   ▼ Submit Result (HTTPS)              │
└───────────────────────────────────┼────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                       HUMAN REVIEW & CRM PERSISTENCE                   │
│                                                                        │
│   ┌────────────────────────────────────────────────────────────────┐   │
│   │ CRM Lead Details Modal                                         │   │
│   │ • Review multi-speaker transcript & confidence score           │   │
│   │ • Inspect acoustic uncertainty flags & extracted budget        │   │
│   │ • Action: [ Approve & Save Notes to CRM ]                      │   │
│   └───────────────────────────────┬────────────────────────────────┘   │
│                                   │                                    │
│                                   ▼ Creates LeadActivity (NOTE)        │
│   ┌────────────────────────────────────────────────────────────────┐   │
│   │ Interaction History Updated                                    │   │
│   │ (Financial values & Lead Status remain completely untouched)   │   │
│   └────────────────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Data Contracts & Schema Definitions

### 3.1 Job Creation Payload (`callSummaryPayloadSchema`)
```typescript
{
  taskType: "CALL_SUMMARY",
  payload: {
    leadId: string,              // Target Lead UUID
    activityId?: string,         // Optional linked call activity UUID
    audioUrl: string,            // Audio source URL or test fixture
    consentObtained: true,       // MANDATORY: affirmative consent
    languageHint?: "auto" | "hi" | "en" | "hinglish"
  }
}
```

### 3.2 Output Intelligence Result (`callSummaryResultSchema`)
```typescript
{
  executiveSummary: string,
  detectedLanguage: "hi" | "en" | "hinglish",
  averageConfidence: number,      // e.g. 0.95
  durationSeconds: number,
  customerRequirements: string[],
  servicesDiscussed: string[],
  statedBudget: string | null,    // Stated budget or null (never hallucinated)
  agreedDecisions: string[],
  followUpCommitments: string[],
  actionItems: string[],
  unansweredQuestions: string[],
  sentiment: "POSITIVE" | "NEUTRAL" | "HESITANT" | "NEGATIVE",
  uncertaintyFlags: string[],     // Low confidence segments & audio noise
  transcript: {
    rawText: string,
    segments: [
      {
        speaker: string,
        text: string,
        startSecond: number,
        endSecond: number,
        confidence: number,
        language: string
      }
    ]
  },
  humanReviewRequired: true,      // Enforced constraint
  privacyNotice: string
}
```

---

## 4. Resilience & Error Handling

1. **Heartbeat & Lease Auto-Renewal**:
   - While the local worker executes transcription and Ollama inference, a background heartbeat timer fires every 20 seconds calling `/api/ai/worker/heartbeat`.
   - Prevents other workers or queue recovery sweeps from reclaiming in-flight jobs.

2. **Crash & Offline Recovery**:
   - If the worker laptop is shut down during processing, the job lease expires after 60 seconds.
   - The queue recovery routine resets orphaned jobs back to `QUEUED` status (up to `maxAttempts: 3`), ensuring zero dropped jobs.

3. **SSRF Guard & Host Isolation**:
   - Audio URLs must be HTTPS.
   - Hostnames are resolved to IP addresses; private subnets (`10.0.0.0/8`, `192.168.0.0/16`, `172.16.0.0/12`), loopback (`127.0.0.1`), and cloud metadata (`169.254.169.254`) are rejected before fetching.

