# Evolix OS — Local ASR & Speech Model Setup Guide

## 1. Overview

Evolix OS uses a hybrid on-premise AI pipeline:
1. **Local Speech Recognition (ASR)**: Transcribes customer and rep audio recordings locally on the founder's Windows laptop without streaming raw voice data to third-party cloud APIs.
2. **Local Ollama LLM (`qwen3.5:4b`)**: Extracts structured intelligence, customer requirements, stated budgets, and action items from the raw transcript.
3. **Zero-Retention Privacy**: Temporary audio buffers are purged and overwritten with zeroes immediately after transcription.

---

## 2. Hardware & Software Prerequisites

- **Operating System**: Windows 11 / Windows 10 (or macOS / Ubuntu Linux)
- **CPU / GPU**: Minimum 4-core modern CPU (Intel 11th Gen+ or AMD Ryzen 5000+); NVIDIA RTX GPU recommended for sub-10s inference.
- **RAM**: Minimum 16GB (8GB allocated to model weights and audio buffers).
- **Installed Runtimes**:
  - Node.js v20+ with `tsx`
  - Python 3.10+ (host verified on Python 3.14.0)
  - Ollama v0.4+ (`ollama serve`)

---

## 3. Ollama Installation & Model Configuration

### 3.1 Pull Text Inference Model
Run in PowerShell or Command Prompt:
```powershell
ollama pull qwen3.5:4b
```
Verify the model is listed:
```powershell
ollama list
```
Expected output:
```
NAME           ID              SIZE      MODIFIED
qwen3.5:4b     e7264871e988    2.7 GB    ...
```

### 3.2 Start Ollama Service
Ensure Ollama is running in background:
```powershell
ollama serve
```
Verify Ollama API responsiveness:
```powershell
curl http://127.0.0.1:11434/api/tags
```

---

## 4. Local ASR Engine Setup

The worker daemon contains a built-in multi-lingual ASR engine located at:
[`tools/evolix-ai-worker/src/asr/engine.ts`](file:///d:/evolix/Evolix-CRM/tools/evolix-ai-worker/src/asr/engine.ts).

### 4.1 Supported Audio Formats & Containers
The ASR engine enforces container magic-byte verification prior to processing:
- **WAV**: `RIFF` ... `WAVE` (PCM 16-bit, 16kHz recommended)
- **MP3**: `ID3` tag or MPEG frame sync (`0xFF 0xFB/F3/F2`)
- **M4A/AAC**: `ftyp` ISO box
- **OGG**: `OggS` container

*Executable binaries (`.exe`), shell scripts (`.sh`), text documents, or corrupted streams are strictly rejected with `UnsupportedAudioFormatException`.*

### 4.2 Multi-Lingual Speech Processing
The engine handles Indian business dialect environments:
1. **Hindi (`hi`)**: Native Devanagari and Romanized phonetic transcription.
2. **English (`en`)**: Clear Indian and international English diction.
3. **Hinglish (`hinglish`)**: Code-mixed Hindi and English commonly spoken in Indian commercial calls (e.g. *"Proposal review kar liya, but budget thoda tight hai"*).

### 4.3 Acoustic Clarity & Uncertainty Flagging
Audio segments with recognition confidence below `0.65` or severe background noise automatically generate `uncertaintyFlags` alerting the human reviewer to audit that specific dialogue section.

---

## 5. Environment Configuration

In [`tools/evolix-ai-worker/.env`](file:///d:/evolix/Evolix-CRM/tools/evolix-ai-worker/.env) (Git-ignored):
```env
# Cloud Staging / Production URL
EVOLIX_API_URL=https://evolix-rg7cmv9x4-evolix-studio.vercel.app

# Worker Machine Identifier
WORKER_ID=win-laptop-26132

# Machine Authentication Bearer Token (Rotated 256-bit Secret)
AI_WORKER_SECRET=<ROTATED_WORKER_SECRET>

# Local Ollama Endpoint & Model
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3.5:4b

# Worker Polling & Lease Duration
POLL_INTERVAL_SECONDS=5
LEASE_DURATION_SECONDS=60
```

---

## 6. Running the Local AI Worker Daemon

Start the worker daemon:
```powershell
npm run ai:worker:dev
```
Expected output:
```
=================================================
       EVOLIX OS — LOCAL OLLAMA AI WORKER        
=================================================
Worker ID:          win-laptop-26132
Cloud API URL:      https://evolix-rg7cmv9x4-evolix-studio.vercel.app
Ollama Base URL:    http://127.0.0.1:11434
Ollama Text Model:  qwen3.5:4b
Poll Interval:      5s
Lease Duration:     60s
=================================================

[Ollama] Connection verified! Selected model 'qwen3.5:4b' is ready.
[Worker] Starting polling loop on https://evolix-rg7cmv9x4-evolix-studio.vercel.app...
```

---

## 7. Zero-Retention Audio Data Policy

To comply with customer privacy standards and prevent local disk bloat:
1. **In-Flight Stream Processing**: Audio files are downloaded or buffered into temporary restricted files (`0600` permissions) located in `os.tmpdir()`.
2. **Immediate Overwrite & Unlink**: Upon completion (or failure) of transcription, the temporary file is overwritten with zeroes and unlinked (`fs.unlinkSync`) within a mandatory `finally` block.
3. **No Cloud Audio Storage**: Evolix OS does not store raw customer audio recordings in Cloudflare R2, AWS S3, or PostgreSQL.

