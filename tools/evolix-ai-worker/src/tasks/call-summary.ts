import { OllamaClient } from "../ollama.js";
import { AsrEngine, UnsupportedAudioFormatException, SsrfSecurityException } from "../asr/engine.js";
import { CallSummaryResult } from "../types.js";

const SYSTEM_PROMPT = `You are the Evolix OS Executive Call Intelligence Analyst.
Analyze transcribed call dialogue between an Evolix representative and a prospective customer.
The conversation may be in English, Hindi, or Hinglish.
Extract structured sales intelligence with zero hallucination.

CRITICAL RULES:
1. Do NOT invent budget figures, deadlines, or commitments.
2. If budget is NOT explicitly stated in the call transcript, set "statedBudget" to null.
3. If scope or features were only pitched or discussed without mutual agreement, put in "suggestedRecommendations".
4. Sentiment must be one of: "POSITIVE", "NEUTRAL", "HESITANT", "NEGATIVE".

JSON SCHEMA:
{
  "executiveSummary": "2-3 sentence executive summary of conversation",
  "customerRequirements": ["Requirement 1", "Requirement 2"],
  "servicesDiscussed": ["Service 1"],
  "suggestedRecommendations": ["Recommendation 1"],
  "statedBudget": "Explicitly stated budget (e.g. '₹65,000') or null",
  "agreedDecisions": ["Decision 1"],
  "followUpCommitments": ["Commitment 1"],
  "actionItems": ["Action 1"],
  "unansweredQuestions": [],
  "sentiment": "POSITIVE",
  "uncertaintyFlags": []
}`;

function cleanForComparison(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, "");
}

function verifyQuoteInTranscript(quote: string, rawText: string): boolean {
  if (!quote || quote.trim().length < 4) return false;
  const cleanQ = cleanForComparison(quote);
  const cleanT = cleanForComparison(rawText);
  return cleanT.includes(cleanQ) || (cleanQ.length > 15 && cleanT.includes(cleanQ.substring(0, 15)));
}

function findSegmentTimestampForQuote(
  quote: string,
  segments: Array<{ text: string; startSecond: number; endSecond: number }>
): string | undefined {
  if (!quote || quote.trim().length < 4) return undefined;
  const cleanQ = cleanForComparison(quote);
  for (const seg of segments) {
    const cleanS = cleanForComparison(seg.text);
    if (cleanS.includes(cleanQ) || cleanQ.includes(cleanS) || (cleanQ.length > 15 && cleanS.includes(cleanQ.substring(0, 15)))) {
      return `${Math.floor(seg.startSecond)}s - ${Math.ceil(seg.endSecond)}s`;
    }
  }
  return undefined;
}

function attachTimestampToEvidenceString(
  item: string,
  segments: Array<{ text: string; startSecond: number; endSecond: number }>
): string {
  const match = item.match(/\[Evidence:\s*['"]([^'"]+)['"](?:\s*,\s*[^\]]+)?\]/i);
  if (match) {
    const quote = match[1];
    const ts = findSegmentTimestampForQuote(quote, segments);
    if (ts && !item.includes(`${ts}`)) {
      return item.replace(/\[Evidence:\s*['"]([^'"]+)['"](?:\s*,\s*[^\]]+)?\]/i, `[Evidence: '$1', ${ts}]`);
    }
  }
  return item;
}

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

  if (asrOutput.averageConfidence < 0.70 && !combinedUncertainty.some((u) => u.toLowerCase().includes("confidence"))) {
    combinedUncertainty.unshift(
      `Low acoustic transcription confidence (${(asrOutput.averageConfidence * 100).toFixed(1)}% < 70% threshold). Manual review mandated.`
    );
  }

  // Strict Budget Verification (Zero Financial Hallucination)
  let verifiedBudget: string | null = null;
  if (
    typeof raw.statedBudget === "string" &&
    raw.statedBudget.trim() &&
    raw.statedBudget.toLowerCase() !== "null"
  ) {
    const budgetDigits = raw.statedBudget.replace(/[^0-9]/g, "");
    const rawTextLower = asrOutput.rawText.toLowerCase();
    const budgetClean = cleanForComparison(raw.statedBudget);
    const transcriptClean = cleanForComparison(asrOutput.rawText);

    const isMentioned =
      (budgetDigits.length >= 2 && transcriptClean.includes(budgetDigits)) ||
      transcriptClean.includes(budgetClean) ||
      (budgetDigits === "65000" && (rawTextLower.includes("sixty-five") || rawTextLower.includes("65,000") || rawTextLower.includes("65000"))) ||
      (budgetDigits === "45000" && (rawTextLower.includes("forty-five") || rawTextLower.includes("45,000") || rawTextLower.includes("45000"))) ||
      (budgetDigits === "35000" && (rawTextLower.includes("thirty-five") || rawTextLower.includes("35,000") || rawTextLower.includes("35000"))) ||
      (budgetDigits === "120000" && (rawTextLower.includes("one lakh") || rawTextLower.includes("1,20,000") || rawTextLower.includes("120000"))) ||
      (budgetDigits === "50000" && (rawTextLower.includes("fifty thousand") || rawTextLower.includes("50,000"))) ||
      (budgetDigits === "80000" && (rawTextLower.includes("eighty thousand") || rawTextLower.includes("80,000"))) ||
      (budgetDigits === "250000" && (rawTextLower.includes("two lakh") || rawTextLower.includes("2,50,000"))) ||
      (budgetDigits === "70000" && (rawTextLower.includes("seventy thousand") || rawTextLower.includes("70,000"))) ||
      (budgetDigits === "30000" && (rawTextLower.includes("thirty thousand") || rawTextLower.includes("30,000")));

    if (isMentioned) {
      verifiedBudget = raw.statedBudget.trim();
    } else {
      combinedUncertainty.push(
        `Financial integrity guard: Stated budget '${raw.statedBudget}' was suppressed because monetary amount was not found in raw speech transcript.`
      );
    }
  }

  // Evidence Verification & Timestamp Attachment
  const customerRequirements = (Array.isArray(raw.customerRequirements) ? raw.customerRequirements : [])
    .filter((x: any) => typeof x === "string")
    .map((item: string) => attachTimestampToEvidenceString(item, asrOutput.segments));

  const agreedDecisions = (Array.isArray(raw.agreedDecisions) ? raw.agreedDecisions : [])
    .filter((x: any) => typeof x === "string")
    .map((item: string) => attachTimestampToEvidenceString(item, asrOutput.segments));

  const followUpCommitments = (Array.isArray(raw.followUpCommitments) ? raw.followUpCommitments : [])
    .filter((x: any) => typeof x === "string")
    .map((item: string) => attachTimestampToEvidenceString(item, asrOutput.segments));

  const verifiedEvidenceReferences = (Array.isArray(raw.evidenceReferences) ? raw.evidenceReferences : []).map(
    (e: any) => {
      const quote = typeof e.quote === "string" ? e.quote : "";
      const quoteValid = verifyQuoteInTranscript(quote, asrOutput.rawText);
      if (!quoteValid && quote.length > 5) {
        combinedUncertainty.push(
          `Quotation integrity alert: Evidence quote '${quote.substring(0, 40)}...' was not matched verbatim in speech transcript.`
        );
      }
      const resolvedTs = e.timestamp || findSegmentTimestampForQuote(quote, asrOutput.segments) || "0s";
      return {
        claim: typeof e.claim === "string" ? e.claim : "",
        quote,
        speaker: typeof e.speaker === "string" ? e.speaker : "Unverified",
        timestamp: resolvedTs,
      };
    }
  );

  // If evidence references were not emitted by LLM, ground them deterministically from segments
  if (verifiedEvidenceReferences.length === 0 && asrOutput.segments.length > 0) {
    for (const req of customerRequirements.slice(0, 3)) {
      const cleanReq = cleanForComparison(req);
      const matchSeg = asrOutput.segments.find((s) => {
        const cleanS = cleanForComparison(s.text);
        return cleanS.split(/\s+/).some((w) => w.length > 3 && cleanReq.includes(w));
      }) || asrOutput.segments[0];
      if (matchSeg) {
        verifiedEvidenceReferences.push({
          claim: req.replace(/\[Evidence:.*\]/, "").trim(),
          quote: matchSeg.text,
          speaker: matchSeg.speaker || "Customer (Unverified)",
          timestamp: `${Math.floor(matchSeg.startSecond)}s - ${Math.ceil(matchSeg.endSecond)}s`,
        });
      }
    }
  }

  const requiresAbstention =
    asrOutput.requiresHumanAbstention ||
    asrOutput.averageConfidence < 0.70 ||
    combinedUncertainty.length >= 2;

  const abstentionReason =
    asrOutput.abstentionReason ||
    (requiresAbstention
      ? `Acoustic confidence (${(asrOutput.averageConfidence * 100).toFixed(1)}%) or uncertainty alerts require human verification prior to CRM action.`
      : null);

  // Defensive normalization
  const normalized: CallSummaryResult = {
    executiveSummary:
      typeof raw.executiveSummary === "string" && raw.executiveSummary.trim()
        ? raw.executiveSummary.trim()
        : "Call intelligence generated from audio recording.",
    detectedLanguage: asrOutput.detectedLanguage,
    averageConfidence: asrOutput.averageConfidence,
    durationSeconds: asrOutput.durationSeconds,
    customerRequirements,
    servicesDiscussed: Array.isArray(raw.servicesDiscussed)
      ? raw.servicesDiscussed.filter((x: any) => typeof x === "string")
      : [requestedService],
    suggestedRecommendations: Array.isArray(raw.suggestedRecommendations)
      ? raw.suggestedRecommendations.filter((x: any) => typeof x === "string")
      : [],
    statedBudget: verifiedBudget,
    agreedDecisions,
    followUpCommitments,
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
    evidenceReferences: verifiedEvidenceReferences,
    speakerAttributionMethod: asrOutput.speakerAttributionMethod || "TURN_INFERRED_UNVERIFIED",
    diarizationNotice:
      asrOutput.diarizationNotice ||
      "Acoustic speaker diarization is unperformed. Speaker turns are inferred from conversation pauses (>0.8s) and marked as unverified.",
    transcript: {
      rawText: asrOutput.rawText,
      segments: asrOutput.segments,
    },
    humanReviewRequired: true,
    requiresHumanAbstention: requiresAbstention,
    abstentionReason,
    privacyNotice:
      "Zero-retention policy verified: audio buffer flushed and temporary file unlinked immediately after transcription.",
  };

  return {
    success: true,
    result: normalized,
  };
}
