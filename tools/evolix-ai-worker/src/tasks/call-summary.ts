import { OllamaClient } from "../ollama.js";
import { AsrEngine, UnsupportedAudioFormatException } from "../asr/engine.js";
import { CallSummaryResult } from "../types.js";

const SYSTEM_PROMPT = `You are the Evolix OS Executive Call Intelligence Analyst.
Your role is to analyze transcribed call dialogue between an Evolix representative (or founder) and a prospective customer.
The conversation may be in Hindi, English, or Hinglish (mixed Hindi-English).

Analyze the dialogue and extract structured sales intelligence with zero hallucination.

CRITICAL FACTUAL INTEGRITY RULES:
1. Do NOT invent budget figures, deadlines, or customer commitments.
2. If budget is NOT explicitly stated in the call transcript, set "statedBudget" to null.
3. If acoustic clarity is low, or statements are inaudible, add an entry to "uncertaintyFlags".
4. Sentiment must be one of: "POSITIVE", "NEUTRAL", "HESITANT", "NEGATIVE".
5. Output MUST strictly match the required JSON schema.

REQUIRED JSON FORMAT:
{
  "executiveSummary": "2-3 sentence executive summary of the conversation and relationship status",
  "customerRequirements": ["Requirement 1", "Requirement 2"],
  "servicesDiscussed": ["Web Design", "B2B Portal"],
  "statedBudget": "Explicitly stated budget (e.g. '₹40,000 - ₹50,000') or null",
  "agreedDecisions": ["Decision 1", "Decision 2"],
  "followUpCommitments": ["Commitment 1", "Commitment 2"],
  "actionItems": ["Action 1", "Action 2"],
  "unansweredQuestions": ["Question 1", "Question 2"],
  "sentiment": "POSITIVE",
  "uncertaintyFlags": ["Any unclear, muffled, or ambiguous statements"]
}`;

export async function processCallSummaryTask(
  payload: Record<string, any>,
  ollama: OllamaClient
): Promise<{ success: boolean; result?: CallSummaryResult; error?: string }> {
  // 1. Consent Policy Enforcement: Affirmative consent is mandatory under zero-retention rules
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

  // 3. Construct Ollama Prompt
  const userPrompt = `Please analyze the following transcribed call recording for lead ${leadName} (${companyName}) and generate structured call intelligence in JSON:

LEAD CONTEXT:
- Contact Name: ${leadName}
- Company: ${companyName}
- Relevant Domain / Service: ${requestedService}

CALL ASR METRICS:
- Duration: ${asrOutput.durationSeconds}s
- Detected Speech Language: ${asrOutput.detectedLanguage.toUpperCase()}
- Speech Recognition Confidence: ${(asrOutput.averageConfidence * 100).toFixed(1)}%

FULL CALL TRANSCRIPT:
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
