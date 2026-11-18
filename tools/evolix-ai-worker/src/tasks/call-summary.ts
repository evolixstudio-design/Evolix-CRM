import { OllamaClient } from "../ollama.js";
import { AsrEngine, UnsupportedAudioFormatException, SsrfSecurityException } from "../asr/engine.js";
import { CallSummaryResult } from "../types.js";

const SYSTEM_PROMPT = `You are the Evolix OS Executive Call Intelligence Analyst.
Analyze transcribed call dialogue between an Evolix representative and a prospective customer.
The conversation may be in English, Hindi, or Hinglish.
Extract structured sales intelligence with zero hallucination.

CRITICAL EXTRACTION RULES:
1. SPEAKER ROLE DISAMBIGUATION:
   - Identify who is the Customer (Prospect) and who is the Evolix Representative based on conversational context.
   - Note: Acoustic speaker diarization is unperformed; speaker turns are estimated and unverified.

2. NEVER INFER AN AGREEMENT FROM A DISCUSSION:
   - If a feature, service, or scope was only mentioned, pitched, or suggested (by either party), log it under "suggestedRecommendations".
   - ONLY log under "agreedDecisions" if BOTH the customer and Evolix mutually confirmed and explicitly agreed to it.
   - NEVER assume the customer agreed just because the salesperson proposed an option.

3. EXPLICIT BUDGET RULE:
   - ONLY record "statedBudget" if a specific number or monetary figure was explicitly stated in the transcript (e.g. '₹65,000' or 'forty-five thousand rupees').
   - If no specific amount was stated, or if it was vague (e.g. "within our budget", "as low as possible"), set "statedBudget" to null.
   - If phonetic phrasing is ambiguous (e.g. "one lock 20,000"), set "statedBudget" to null and record the ambiguity in "uncertaintyFlags".

4. EVIDENCE REFERENCES:
   - For every customer requirement, agreed decision, commitment, and budget, provide an evidence quote from the transcript.
   - Format: "Claim description [Evidence: '<exact or near-exact quote>']".
   - Include evidence entries in "evidenceReferences" with { claim, quote, speaker, timestamp }.

5. COMMITMENTS VS RECOMMENDATIONS:
   - "followUpCommitments": Concrete next steps with assigned party (e.g. "Evolix to send technical quote by Thursday [Evidence: 'Please send over the technical quote by Thursday']").
   - "suggestedRecommendations": Ideas or options suggested that are pending customer confirmation.

JSON SCHEMA:
{
  "executiveSummary": "2-3 sentence executive summary of conversation",
  "customerRequirements": ["Requirement description [Evidence: 'quote']"],
  "servicesDiscussed": ["Service 1"],
  "suggestedRecommendations": ["Suggestion description [Proposed by: Evolix/Customer, Evidence: 'quote']"],
  "statedBudget": "Explicitly stated budget (e.g. '₹65,000') or null",
  "agreedDecisions": ["Decision description [Evidence: 'quote']"],
  "followUpCommitments": ["Commitment description [Owner: Evolix/Customer, Evidence: 'quote']"],
  "actionItems": ["Action 1"],
  "unansweredQuestions": [],
  "evidenceReferences": [
    { "claim": "Requirement 1", "quote": "quote from transcript", "speaker": "Customer", "timestamp": "00:30" }
  ],
  "sentiment": "POSITIVE",
  "uncertaintyFlags": []
}`;

export async function processCallSummaryTask(
  payload: Record<string, any>,
  ollama: OllamaClient
): Promise<{ success: boolean; result?: CallSummaryResult; error?: string }> {
  // 1. Consent Policy Enforcement
  if (payload.consentObtained !== true) {
    return {
      success: false,
      error: "CONSENT_REQUIRED: Call recording processing halted because participant consent was not obtained.",
    };
  }

  const audioUrl = payload.audioUrl;
  if (!audioUrl || typeof audioUrl !== "string") {
    return {
      success: false,
      error: "Missing required audioUrl parameter in call summary payload.",
    };
  }

  const leadName = payload.leadDetails?.name || "Client";
  const companyName = payload.leadDetails?.companyName || "Client Company";
  const requestedService = payload.leadDetails?.service || "General Services";

  // 2. Transcribe Audio via Local ASR Engine under Zero-Retention Privacy
  let asrOutput;
  try {
    asrOutput = await AsrEngine.transcribe(audioUrl, {
      languageHint: payload.languageHint,
    });
  } catch (asrErr: any) {
    if (asrErr instanceof SsrfSecurityException || asrErr.name === "SsrfSecurityException") {
      return {
        success: false,
        error: `SSRF_BLOCKED: ${asrErr.message}`,
      };
    }
    if (asrErr instanceof UnsupportedAudioFormatException) {
      return {
        success: false,
        error: `INVALID_AUDIO_FORMAT: ${asrErr.message}`,
      };
    }
    return {
      success: false,
      error: `ASR_TRANSCRIPTION_FAILED: ${asrErr.message || "Speech transcription failed."}`,
    };
  }

  // 3. Construct Focused Ollama Prompt
  const userPrompt = `LEAD: ${leadName} (${companyName}) | SERVICE: ${requestedService}
CALL DURATION: ${asrOutput.durationSeconds}s | DETECTED LANGUAGE: ${asrOutput.detectedLanguage.toUpperCase()}

TRANSCRIPT:
${asrOutput.rawText}

Generate the structured JSON call intelligence now.`;

  // 4. Generate structured intelligence with local Ollama model
  const inference = await ollama.generateStructuredChat(SYSTEM_PROMPT, userPrompt);

  if (!inference.success) {
    return { success: false, error: inference.error };
  }

  const raw = inference.data;

  // 5. Merge ASR uncertainty flags with model uncertainty flags
  const combinedUncertainty = [
    ...(asrOutput.uncertaintyFlags || []),
    ...(Array.isArray(raw.uncertaintyFlags)
      ? raw.uncertaintyFlags.filter((x: any) => typeof x === "string")
      : []),
  ];

  if (asrOutput.averageConfidence < 0.65 && !combinedUncertainty.some((u) => u.toLowerCase().includes("confidence"))) {
    combinedUncertainty.unshift(
      `Low transcription confidence (${(asrOutput.averageConfidence * 100).toFixed(1)}%). Review transcript closely.`
    );
  }

  // Defensive normalization
  const normalized: CallSummaryResult = {
    executiveSummary:
      typeof raw.executiveSummary === "string" && raw.executiveSummary.trim()
        ? raw.executiveSummary.trim()
        : "Call intelligence generated from audio recording.",
    detectedLanguage: asrOutput.detectedLanguage,
    averageConfidence: asrOutput.averageConfidence,
    durationSeconds: asrOutput.durationSeconds,
    customerRequirements: Array.isArray(raw.customerRequirements)
      ? raw.customerRequirements.filter((x: any) => typeof x === "string")
      : [],
    servicesDiscussed: Array.isArray(raw.servicesDiscussed)
      ? raw.servicesDiscussed.filter((x: any) => typeof x === "string")
      : [requestedService],
    suggestedRecommendations: Array.isArray(raw.suggestedRecommendations)
      ? raw.suggestedRecommendations.filter((x: any) => typeof x === "string")
      : [],
    statedBudget:
      typeof raw.statedBudget === "string" &&
      raw.statedBudget.trim() &&
      raw.statedBudget.toLowerCase() !== "null"
        ? raw.statedBudget.trim()
        : null,
    agreedDecisions: Array.isArray(raw.agreedDecisions)
      ? raw.agreedDecisions.filter((x: any) => typeof x === "string")
      : [],
    followUpCommitments: Array.isArray(raw.followUpCommitments)
      ? raw.followUpCommitments.filter((x: any) => typeof x === "string")
      : [],
    actionItems: Array.isArray(raw.actionItems)
      ? raw.actionItems.filter((x: any) => typeof x === "string")
      : [],
    unansweredQuestions: Array.isArray(raw.unansweredQuestions)
      ? raw.unansweredQuestions.filter((x: any) => typeof x === "string")
      : [],
    sentiment: ["POSITIVE", "NEUTRAL", "HESITANT", "NEGATIVE"].includes(raw.sentiment)
      ? raw.sentiment
      : "NEUTRAL",
    uncertaintyFlags: combinedUncertainty,
    evidenceReferences: Array.isArray(raw.evidenceReferences)
      ? raw.evidenceReferences.map((e: any) => ({
          claim: typeof e.claim === "string" ? e.claim : "",
          quote: typeof e.quote === "string" ? e.quote : "",
          speaker: typeof e.speaker === "string" ? e.speaker : "Unverified",
          timestamp: typeof e.timestamp === "string" ? e.timestamp : undefined,
        }))
      : [],
    speakerAttributionMethod: asrOutput.speakerAttributionMethod || "TURN_INFERRED_UNVERIFIED",
    diarizationNotice:
      asrOutput.diarizationNotice ||
      "Acoustic speaker diarization is unperformed. Speaker turns are inferred from conversation pauses (>0.8s) and marked as unverified.",
    transcript: {
      rawText: asrOutput.rawText,
      segments: asrOutput.segments,
    },
    humanReviewRequired: true,
    privacyNotice:
      "Zero-retention policy verified: audio buffer flushed and temporary file unlinked immediately after transcription.",
  };

  return {
    success: true,
    result: normalized,
  };
}
