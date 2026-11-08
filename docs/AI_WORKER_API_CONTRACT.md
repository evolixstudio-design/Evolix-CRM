# Evolix OS — AI Worker API Contract & State Machine

## 1. Overview
This document defines the formal request/response schemas, authentication protocols, concurrency state transitions, and error recovery policies for the Evolix OS Local AI Worker subsystem.

---

## 2. Authentication & Security Policy

### 2.1 User Endpoints (`/api/ai/jobs*`)
- **Transport:** HTTPS
- **Authentication:** Standard Evolix OS session cookie (`auth-token`).
- **Authorization:**
  - `requireAuth()`: Active account check.
  - Co-Founders have full visibility across all agency AI jobs.
  - Employees and interns can only request and inspect jobs for records (leads/projects) assigned to them.
- **Rate Limiting:** Maximum 10 jobs per user per 5 minutes.

### 2.2 Worker Endpoints (`/api/ai/worker/*`)
- **Transport:** HTTPS
- **Authentication:** Dedicated Machine Bearer Token in `Authorization` header:
  `Authorization: Bearer <AI_WORKER_SECRET>`
- **Verification:** Timing-safe SHA-256 hash comparison via `crypto.timingSafeEqual`.
- **Constraint:** Worker tokens cannot authenticate user sessions or access general database tables.

---

## 3. Queue State Machine & Concurrency Lifecycle

```
             ┌───────────┐
             │  QUEUED   │ ◄──────────────────────────────┐
             └─────┬─────┘                                │
                   │                                      │
                   │ (claimPendingJob via                 │
                   │  FOR UPDATE SKIP LOCKED)             │
                   ▼                                      │
             ┌───────────┐                                │
       ┌────►│PROCESSING │                                │
       │     └─────┬─────┘                                │
(renewLease)       │                                      │
       │           ├───────────────┬──────────────────────┤
       └───────────┘               │                      │
                       (completeJob)                      │ (failJob with
                                   │                      │  retryable=true
                                   ▼                      │  and attempts < max)
                             ┌───────────┐                │
                             │ COMPLETED │                │
                             └───────────┘                │
                                   ▲                      ▼
                                   │               ┌─────────────┐
                             (idempotent           │   FAILED    │
                              retry)               └─────────────┘
```

### Allowed Transitions:
1. `QUEUED` ──► `PROCESSING` (only via atomic lease claim with fencing token generation)
2. `PROCESSING` ──► `PROCESSING` (lease renewal via valid heartbeat matching fencing token)
3. `PROCESSING` ──► `COMPLETED` (result submission with valid fencing token)
4. `PROCESSING` ──► `QUEUED` (lease expiry recovery OR retryable failure with attempts < maxAttempts)
5. `PROCESSING` ──► `FAILED` (unrecoverable error OR attempts >= maxAttempts)
6. Any ──► `CANCELLED` (user-initiated cancellation)

---

## 4. API Endpoints

### 4.1 `POST /api/ai/jobs`
Creates a new AI task in the queue.

**Request Headers:**
`Content-Type: application/json`

**Request Body:**
```json
{
  "taskType": "LEAD_SUMMARY",
  "payload": {
    "leadId": "287be847-4e23-4fb5-ad07-b2f59fc240b4"
  },
  "idempotencyKey": "lead-summary-287be847-v1"
}
```

**Success Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "53efc104-a026-4921-968c-918f6cbbf36e",
    "taskType": "LEAD_SUMMARY",
    "status": "QUEUED",
    "createdAt": "2026-11-07T15:07:05.123Z"
  }
}
```

---

### 4.2 `GET /api/ai/jobs/:id`
Polls the execution state and retrieves the validated output.

**Success Response (`200 OK` - Completed):**
```json
{
  "success": true,
  "data": {
    "id": "53efc104-a026-4921-968c-918f6cbbf36e",
    "taskType": "LEAD_SUMMARY",
    "status": "COMPLETED",
    "attempts": 1,
    "maxAttempts": 3,
    "result": {
      "summary": "Nexus Retail Solutions is a high-priority lead seeking a custom headless Next.js e-commerce solution...",
      "customerRequirements": ["Headless Next.js online store", "WhatsApp order alerts"],
      "servicesRequested": ["E-Commerce Web Application", "WhatsApp CRM"],
      "budget": "₹1,20,000 to ₹1,50,000",
      "suggestedFollowUp": "Send detailed scope document and timeline breakdown.",
      "actionItems": ["Prepare custom stack proposal"],
      "unansweredQuestions": ["Specifics on inventory sync protocols"]
    },
    "errorCode": null,
    "errorMessage": null,
    "createdAt": "2026-11-07T15:07:05.123Z",
    "startedAt": "2026-11-07T15:07:05.500Z",
    "completedAt": "2026-11-07T15:08:01.200Z"
  }
}
```

---

### 4.3 `POST /api/ai/worker/claim`
Atomically claims a pending task with lease fencing.

**Request Headers:**
`Authorization: Bearer <AI_WORKER_SECRET>`
`Content-Type: application/json`

**Request Body:**
```json
{
  "workerId": "founder-laptop-worker-01",
  "leaseSeconds": 60,
  "supportedTasks": ["LEAD_SUMMARY", "MEETING_SUMMARY"]
}
```

**Success Response (`200 OK` - Job Claimed):**
```json
{
  "success": true,
  "data": {
    "job": {
      "id": "53efc104-a026-4921-968c-918f6cbbf36e",
      "taskType": "LEAD_SUMMARY",
      "payload": {
        "leadId": "287be847-4e23-4fb5-ad07-b2f59fc240b4",
        "leadDetails": { "name": "Rohan Sharma", "companyName": "Nexus Retail", "notes": "..." }
      },
      "attempts": 1,
      "maxAttempts": 3,
      "leaseToken": "eb7043de-f421-4d1a-8bb6-111122223333",
      "leaseExpiresAt": "2026-11-07T15:08:05.123Z",
      "createdAt": "2026-11-07T15:07:05.123Z"
    }
  }
}
```

*Note: If no jobs are available, `data.job` is `null`.*

---

### 4.4 `POST /api/ai/worker/heartbeat`
Extends lease expiration for a long-running inference job.

**Request Body:**
```json
{
  "jobId": "53efc104-a026-4921-968c-918f6cbbf36e",
  "leaseToken": "eb7043de-f421-4d1a-8bb6-111122223333",
  "leaseSeconds": 60
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "53efc104-a026-4921-968c-918f6cbbf36e",
    "leaseExpiresAt": "2026-11-07T15:09:05.123Z",
    "lastHeartbeatAt": "2026-11-07T15:08:05.123Z"
  }
}
```

**Error Response (`409 Conflict`):**
Returned if lease token has expired or does not match current database lock.

---

### 4.5 `POST /api/ai/worker/complete`
Submits validated inference output.

**Request Body:**
```json
{
  "jobId": "53efc104-a026-4921-968c-918f6cbbf36e",
  "leaseToken": "eb7043de-f421-4d1a-8bb6-111122223333",
  "result": {
    "summary": "...",
    "customerRequirements": ["..."],
    "servicesRequested": ["..."],
    "budget": "...",
    "suggestedFollowUp": "...",
    "actionItems": ["..."],
    "unansweredQuestions": ["..."]
  }
}
```

**Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "53efc104-a026-4921-968c-918f6cbbf36e",
    "status": "COMPLETED",
    "completedAt": "2026-11-07T15:08:01.200Z"
  }
}
```

---

### 4.6 `POST /api/ai/worker/fail`
Reports task execution failure and triggers backoff schedule.

**Request Body:**
```json
{
  "jobId": "53efc104-a026-4921-968c-918f6cbbf36e",
  "leaseToken": "eb7043de-f421-4d1a-8bb6-111122223333",
  "errorCode": "TIMEOUT",
  "errorMessage": "Model inference exceeded 120s limit.",
  "retryable": true
}
```

---

### 4.7 `GET /api/ai/worker/health`
Returns live telemetry and queue counts for founder oversight.

