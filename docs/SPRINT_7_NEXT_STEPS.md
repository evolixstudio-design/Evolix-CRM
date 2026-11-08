# Evolix OS — Sprint 7 Next Steps & AI Roadmap

## 1. Overview
Sprint 7 established the initial end-to-end local AI bridge and delivered the first vertical feature: **AI Lead Summary**. This document outlines the roadmap for upcoming AI capabilities, dedicated hardware migration, and production readiness.

---

## 2. Upcoming AI Feature Pipeline

### 2.1 Meeting & Call Action Item Extraction
- **Scope:** Convert meeting notes, call logs, and customer discovery sessions into structured action items, follow-up schedules, and risk flags.
- **Task Type:** `MEETING_SUMMARY` (already reserved in Prisma enum).
- **Architecture:** Reuses the existing `AiService.createJob` and worker pipeline.

### 2.2 Proposal & Quotation Scope Drafting
- **Scope:** Generate formal scope-of-work drafts and milestone breakdowns based on qualified lead requirements and selected service catalog items.
- **Task Type:** `PROPOSAL_DRAFT` (already reserved in Prisma enum).
- **Guardrail:** Pre-fills the quotation draft for founder review; does not automatically send or price quotations.

### 2.3 Exotel Audio Call Transcription
- **Consideration:** Dedicated audio models (e.g. OpenAI Whisper or Whisper.cpp running locally) are required for speech-to-text.
- **Pre-requisites:**
  1. Test local Whisper model execution on laptop GPU/CPU.
  2. Implement audio stream buffering with size caps (max 25MB).
  3. Audio data retention policy: automatically purge raw `.wav`/`.mp3` recordings after transcription to conserve storage.

### 2.4 WhatsApp Intelligent Reply Suggestions
- **Scope:** In the WhatsApp inbox (`/whatsapp`), generate 2-3 contextual quick-reply drafts for incoming customer messages.
- **Guardrail:** Strict draft-only mode. AI will NEVER automatically send outbound messages without manual rep review and click.

---

## 3. Dedicated Hardware Migration Strategy

Currently, the AI worker operates on the founder's Windows laptop. The architecture was specifically designed for zero-code migration to a dedicated 24/7 AI computer or office server.

### Migration Checklist:
1. **Target Hardware:** Dedicated desktop with NVIDIA RTX 3060/4060 or Apple Silicon Mac.
2. **Install Ollama & Pull Models:**
   ```bash
   ollama pull qwen3.5:4b
   ollama pull llama3.1:8b
   ```
3. **Deploy Worker Daemon:** Clone repository or copy `tools/evolix-ai-worker/`.
4. **Configure Environment:**
   Set `EVOLIX_API_URL=https://crm.evolix-studio.in` and `AI_WORKER_SECRET` in `tools/evolix-ai-worker/.env`.
5. **Daemonization:** Use PM2, systemd, or Windows Task Scheduler for 24/7 persistence.
6. **Zero Cloud Changes:** The cloud API and database require no code modifications; the new worker immediately begins claiming jobs via the standard API contract.

---

## 4. Production Release Checklist
Before deploying Sprint 7 code to production (`crm.evolix-studio.in`):
- [ ] Complete owner-approved Git history credential scrubbing via `git-filter-repo`.
- [ ] Rotate all historical credentials and update Vercel environment variables.
- [ ] Add `AI_WORKER_SECRET` to Vercel production project settings.
- [ ] Apply database migration `20261107000000_sprint7_ai_job_queue` to Neon production database via Neon MCP or console.
- [ ] Verify production health endpoint `/api/ai/worker/health`.
- [ ] Start production worker daemon on dedicated workstation.

