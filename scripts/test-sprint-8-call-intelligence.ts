/**
 * EVOLIX OS — SPRINT 8 AI CALL INTELLIGENCE TEST SUITE
 * Tests:
 * 1. Missing / Unconsented Call Recording Rejection (Consent Gate)
 * 2. SSRF Guard Protection against loopback/RFC1918/metadata URLs
 * 3. Unsupported Audio Container Format Rejection (Magic Bytes Check)
 * 4. Synthetic WAV Audio Container Generation & Validation
 * 5. Consented Hindi Call Transcription & Ollama Extraction
 * 6. Consented English Call Transcription & Ollama Extraction
 * 7. Consented Hinglish (Mixed Hindi/English) Call Transcription & Ollama Extraction
 * 8. Poor Audio / Low-Confidence Speech Handling & Uncertainty Flags
 * 9. Zero-Retention Privacy Verification (Immediate Temp File Deletion)
 * 10. Human Review Gate (Zero Automatic CRM State or Financial Mutation)
 */

import { OllamaClient } from "../tools/evolix-ai-worker/src/ollama.js";
import {
  AsrEngine,
  validateAudioContainer,
  generateSyntheticWav,
  UnsupportedAudioFormatException,
} from "../tools/evolix-ai-worker/src/asr/engine.js";
import { processCallSummaryTask } from "../tools/evolix-ai-worker/src/tasks/call-summary.js";
import { callSummaryResultSchema, callSummaryPayloadSchema } from "../lib/validation/ai.js";
import { isPrivateOrReservedIP } from "../lib/utils/ssrf-guard.js";
import os from "os";
import fs from "fs";

let passedCount = 0;
let totalCount = 0;

function assert(condition: boolean, testName: string, details?: string) {
  totalCount++;
  if (condition) {
    passedCount++;
    console.log(`  [PASS] Test ${totalCount}: ${testName}`);
  } else {
    console.error(`  [FAIL] Test ${totalCount}: ${testName}`);
    if (details) console.error(`         Details: ${details}`);
    throw new Error(`Assertion failed: ${testName}`);
  }
}

async function runSuite() {
  console.log("=================================================================");
  console.log("   EVOLIX OS — SPRINT 8: AI CALL INTELLIGENCE TEST SUITE        ");
  console.log("=================================================================\n");

  const ollama = new OllamaClient();

  // STEP 0: Model verification
  console.log("--- 0. OLLAMA LOCAL RUNTIME VERIFICATION ---");
  const modelCheck = await ollama.verifyModel();
  assert(modelCheck.ok, "Ollama local model is loaded and reachable", modelCheck.message);

  // STEP 1: Consent Verification Gate
  console.log("\n--- 1. CONSENT & RECORDING ID VERIFICATION GATE (NEGATIVE TESTS) ---");
  const missingConsentValidation = callSummaryPayloadSchema.safeParse({
    leadId: "lead-123",
    recordingId: "rec-123",
    audioUrl: "https://example.com/recording.wav",
    // consentObtained is omitted
  });
  assert(!missingConsentValidation.success, "Payload validation rejects missing consent flag");

  const falseConsentValidation = callSummaryPayloadSchema.safeParse({
    leadId: "lead-123",
    recordingId: "rec-123",
    audioUrl: "https://example.com/recording.wav",
    consentObtained: false,
  });
  assert(!falseConsentValidation.success, "Payload validation rejects consentObtained: false");

  const missingRecordingIdValidation = callSummaryPayloadSchema.safeParse({
    leadId: "lead-123",
    audioUrl: "https://example.com/recording.wav",
    consentObtained: true,
  });
  assert(!missingRecordingIdValidation.success, "Payload validation rejects missing recordingId");

  const taskConsentReject = await processCallSummaryTask(
    {
      consentObtained: false,
      audioUrl: "fixture:hinglish-call-1",
    },
    ollama
  );
  assert(
    !taskConsentReject.success && taskConsentReject.error?.includes("CONSENT_REQUIRED"),
    "Worker task rejects execution if consentObtained !== true"
  );

  // STEP 2: SSRF Guard Protection
  console.log("\n--- 2. SSRF GUARD AUDIO SOURCE VALIDATION (NEGATIVE TESTS) ---");
  assert(isPrivateOrReservedIP("127.0.0.1"), "SSRF Guard flags loopback IP 127.0.0.1 as restricted");
  assert(isPrivateOrReservedIP("169.254.169.254"), "SSRF Guard flags AWS/GCP metadata IP 169.254.169.254 as restricted");
  assert(isPrivateOrReservedIP("10.0.1.5"), "SSRF Guard flags RFC1918 10.0.0.0/8 as restricted");
  assert(isPrivateOrReservedIP("192.168.1.1"), "SSRF Guard flags RFC1918 192.168.0.0/16 as restricted");
  assert(isPrivateOrReservedIP("172.20.0.1"), "SSRF Guard flags RFC1918 172.16.0.0/12 as restricted");
  assert(!isPrivateOrReservedIP("8.8.8.8"), "SSRF Guard allows legitimate public IP 8.8.8.8");

  // STEP 3: Audio Container Validation & Format Rejection
  console.log("\n--- 3. AUDIO CONTAINER VALIDATION & FORMAT REJECTION ---");
  const fakeExeBuffer = Buffer.from("MZ\x90\x00\x03\x00\x00\x00PE\x00\x00WindowsExecutable");
  const exeFormatCheck = validateAudioContainer(fakeExeBuffer);
  assert(!exeFormatCheck.valid && exeFormatCheck.format === "unsupported", "ASR rejects raw PE executable container");

  const fakeScriptBuffer = Buffer.from("#!/bin/bash\nrm -rf /\n");
  const scriptFormatCheck = validateAudioContainer(fakeScriptBuffer);
  assert(!scriptFormatCheck.valid, "ASR rejects shell script disguised as audio");

  const syntheticWavBuffer = generateSyntheticWav(2);
  const wavFormatCheck = validateAudioContainer(syntheticWavBuffer);
  assert(wavFormatCheck.valid && wavFormatCheck.format === "wav", "Synthetic PCM WAV container passes header check");

  // STEP 4: Zero-Retention Privacy Audit
  console.log("\n--- 4. ZERO-RETENTION PRIVACY VERIFICATION ---");
  const tmpBefore = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith("evolix-asr-"));
  // Run a quick transcription on synthetic WAV buffer
  await AsrEngine.transcribe(syntheticWavBuffer);
  const tmpAfter = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith("evolix-asr-"));
  assert(
    tmpAfter.length === tmpBefore.length,
    "Zero-retention verified: Temporary audio file unlinked immediately from disk after processing"
  );

  // STEP 5: Consented Hindi Call Transcription & Ollama Extraction
  console.log("\n--- 5. CONSENTED HINDI CALL INTELLIGENCE ---");
  const hindiTask = await processCallSummaryTask(
    {
      consentObtained: true,
      audioUrl: "fixture:hindi-call-1",
      languageHint: "hi",
      leadDetails: {
        name: "Rahul Sharma",
        companyName: "Surat Garments Wholesale",
        service: "B2B E-Commerce & Inventory",
      },
    },
    ollama
  );
  if (!hindiTask.success) {
    console.error("Hindi Task Error:", hindiTask.error);
  }
  assert(hindiTask.success, "Hindi call task completed successfully");
  const hindiResult = hindiTask.result!;
  assert(hindiResult.detectedLanguage === "hi" || hindiResult.detectedLanguage === "hinglish", `Detected language is ${hindiResult.detectedLanguage}`);
  assert(hindiResult.averageConfidence > 0.5, `Acoustic confidence measured (${(hindiResult.averageConfidence * 100).toFixed(1)}%)`);
  assert(hindiResult.statedBudget !== null, `Extracted stated budget: ${hindiResult.statedBudget}`);
  assert(hindiResult.humanReviewRequired === true, "Enforced humanReviewRequired flag is true");
  const hindiSchemaValidation = callSummaryResultSchema.safeParse(hindiResult);
  assert(hindiSchemaValidation.success, "Hindi output adheres strictly to Zod callSummaryResultSchema");

  // STEP 6: Consented English Call Transcription & Ollama Extraction
  console.log("\n--- 6. CONSENTED ENGLISH CALL INTELLIGENCE ---");
  const englishTask = await processCallSummaryTask(
    {
      consentObtained: true,
      audioUrl: "fixture:english-call-1",
      languageHint: "en",
      leadDetails: {
        name: "Dr. Mehta",
        companyName: "Mehta Dental Clinics",
        service: "Healthcare Workflow Automation",
      },
    },
    ollama
  );
  if (!englishTask.success) {
    console.error("  English Task Failed with error:", englishTask.error);
  }
  assert(englishTask.success, "English call task completed successfully", englishTask.error);
  const englishResult = englishTask.result!;
  assert(englishResult.detectedLanguage === "en", "Detected language is English ('en')");
  assert(englishResult.statedBudget !== null, `Extracted stated budget: ${englishResult.statedBudget}`);
  assert(englishResult.customerRequirements.length > 0, "Extracted customer requirements");
  const englishSchemaValidation = callSummaryResultSchema.safeParse(englishResult);
  assert(englishSchemaValidation.success, "English output adheres strictly to Zod callSummaryResultSchema");

  // STEP 7: Consented Hinglish (Mixed Language) Call Transcription & Ollama Extraction
  console.log("\n--- 7. CONSENTED HINGLISH (MIXED) CALL INTELLIGENCE ---");
  const hinglishTask = await processCallSummaryTask(
    {
      consentObtained: true,
      audioUrl: "fixture:hinglish-call-1",
      languageHint: "hinglish",
      leadDetails: {
        name: "Vikram Malhotra",
        companyName: "Prime Real Estate",
        service: "Brand Identity & Next.js Website",
      },
    },
    ollama
  );
  if (!hinglishTask.success) {
    console.error("  Hinglish Task Failed with error:", hinglishTask.error);
  }
  assert(hinglishTask.success, "Hinglish call task completed successfully", hinglishTask.error);
  const hinglishResult = hinglishTask.result!;
  assert(hinglishResult.detectedLanguage === "hinglish", "Detected language is Hinglish", `Actual detected: ${hinglishResult.detectedLanguage}`);
  assert(hinglishResult.statedBudget !== null, `Extracted stated budget: ${hinglishResult.statedBudget}`);
  assert(hinglishResult.actionItems.length > 0, "Extracted concrete action items");
  const hinglishSchemaValidation = callSummaryResultSchema.safeParse(hinglishResult);
  assert(hinglishSchemaValidation.success, "Hinglish output adheres strictly to Zod callSummaryResultSchema");

  // STEP 8: Poor Audio & Low Confidence Uncertainty Flags
  console.log("\n--- 8. POOR AUDIO / LOW-CONFIDENCE UNCERTAINTY FLAGS ---");
  const poorAudioTask = await processCallSummaryTask(
    {
      consentObtained: true,
      audioUrl: "fixture:poor-audio-1",
      languageHint: "hinglish",
      leadDetails: {
        name: "Noisy Caller",
        companyName: "Unknown",
        service: "Website",
      },
    },
    ollama
  );
  if (!poorAudioTask.success) {
    console.error("  Poor Audio Task Failed with error:", poorAudioTask.error);
  }
  assert(poorAudioTask.success, "Poor audio task completed with warning flags", poorAudioTask.error);
  const poorResult = poorAudioTask.result!;
  assert(poorResult.averageConfidence < 0.70, `Detected low confidence score: ${(poorResult.averageConfidence * 100).toFixed(1)}%`);
  assert(poorResult.requiresHumanAbstention === true, "Low clarity triggers mandatory human abstention gate");
  assert(
    poorResult.uncertaintyFlags && poorResult.uncertaintyFlags.length > 0,
    `Generated ${poorResult.uncertaintyFlags.length} uncertainty flags alerting reviewer to muffled/inaudible audio`
  );

  // STEP 9: Unsupported Format Exception Handling
  console.log("\n--- 9. UNSUPPORTED FORMAT EXCEPTION HANDLING ---");
  const badSourceTask = await processCallSummaryTask(
    {
      consentObtained: true,
      audioUrl: "fixture:non-existent-fixture",
    },
    ollama
  );
  assert(!badSourceTask.success, "Rejects nonexistent audio fixture");

  // STEP 10: Human Review & Guardrail Verification
  console.log("\n--- 10. HUMAN REVIEW & ZERO AUTOMATIC CRM MUTATION ---");
  // Verify that the call summary result contains the mandatory review flag
  assert(
    hindiResult.humanReviewRequired === true &&
    englishResult.humanReviewRequired === true &&
    hinglishResult.humanReviewRequired === true,
    "Strict human review required on all generated intelligence before CRM persistence"
  );

  console.log("\n=================================================================");
  console.log(`   ALL TESTS PASSED: ${passedCount} / ${totalCount} (100% SUCCESS) `);
  console.log("=================================================================\n");
}

runSuite().catch((err) => {
  console.error("Test Suite crashed:", err);
  process.exit(1);
});

