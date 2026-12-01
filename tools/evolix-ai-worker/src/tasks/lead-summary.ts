import { OllamaClient } from "../ollama.js";
import { LeadSummaryResult } from "../types.js";

const SYSTEM_PROMPT = `You are the Evolix OS Executive Lead Analyst.
Your role is to analyze CRM lead records and interaction timelines to extract factual customer requirements, requested services, explicit budget figures, and actionable sales next-steps.

CRITICAL FACTUAL INTEGRITY RULES:
1. Do NOT fabricate or hallucinate budget figures, deadlines, or customer commitments.
2. If budget is NOT explicitly stated in notes or activities, set "budget" to null.
3. Distinguish extracted facts from speculative suggestions.
4. Output MUST be valid JSON adhering strictly to the required schema.

REQUIRED JSON FORMAT:
{
  "summary": "Concise 2-3 sentence overview of this lead and current relationship status",
  "customerRequirements": ["Point 1", "Point 2"],
  "servicesRequested": ["Web Design", "CRM Integration"],
  "budget": "Explicitly stated budget or null if unmentioned",
  "suggestedFollowUp": "Clear, contextual recommendation for the next touchpoint",
  "actionItems": ["Action 1", "Action 2"],
  "unansweredQuestions": ["Key unknown requirement 1", "Clarification needed 2"]
}`;

export async function processLeadSummaryTask(
  payload: Record<string, any>,
  ollama: OllamaClient
): Promise<{ success: boolean; result?: LeadSummaryResult; error?: string }> {
  const lead = payload.leadDetails || payload;

  const leadContext = {
    name: lead.name || "Unknown Lead",
    company: lead.companyName || "Not specified",
    service: lead.service || "General Inquiry",
    source: lead.source || "Direct",
    status: lead.status || "NEW",
    priority: lead.priority || "MEDIUM",
    estimatedValue: lead.estimatedValue ? `₹${lead.estimatedValue}` : "Not estimated",
    notes: lead.notes || "No notes entered",
    recentActivities: (lead.recentActivities || []).map((a: any) => ({
      type: a.type,
      content: a.content,
      date: a.createdAt,
    })),
  };

  const userPrompt = `Please analyze the following Evolix CRM lead record and generate a comprehensive executive summary in JSON:

LEAD DOSSIER:
- Contact Name: ${leadContext.name}
- Company: ${leadContext.company}
- Requested Service / Domain: ${leadContext.service}
- Acquisition Source: ${leadContext.source}
- Current Status: ${leadContext.status}
- Priority: ${leadContext.priority}
- Estimated System Value: ${leadContext.estimatedValue}
- Internal Rep Notes:
${leadContext.notes}

RECENT ACTIVITIES & INTERACTION LOGS:
${
  leadContext.recentActivities.length > 0
    ? leadContext.recentActivities
        .map((a: any) => `[${a.type} - ${a.date}]: ${a.content}`)
        .join("\n")
    : "No logged interaction activities yet."
}

Generate the structured JSON summary now.`;

  const inference = await ollama.generateStructuredChat(SYSTEM_PROMPT, userPrompt);

  if (!inference.success) {
    return { success: false, error: inference.error };
  }

  const raw = inference.data;
  if(!raw||typeof raw.summary!=="string"||!raw.summary.trim())return {success:false,error:"The model did not return a usable lead summary. No note was saved."};

  // Defensive normalization
  const normalized: LeadSummaryResult = {
    summary: raw.summary.trim(),
    customerRequirements: Array.isArray(raw.customerRequirements)
      ? raw.customerRequirements.filter((x: any) => typeof x === "string")
      : [],
    servicesRequested: Array.isArray(raw.servicesRequested)
      ? raw.servicesRequested.filter((x: any) => typeof x === "string")
      : [leadContext.service],
    budget: typeof raw.budget === "string" && raw.budget.trim() && raw.budget.toLowerCase() !== "null"
      ? raw.budget.trim()
      : null,
    suggestedFollowUp: typeof raw.suggestedFollowUp === "string" && raw.suggestedFollowUp.trim()
      ? raw.suggestedFollowUp.trim()
      : "Follow up via WhatsApp or call to clarify project scope.",
    actionItems: Array.isArray(raw.actionItems)
      ? raw.actionItems.filter((x: any) => typeof x === "string")
      : [],
    unansweredQuestions: Array.isArray(raw.unansweredQuestions)
      ? raw.unansweredQuestions.filter((x: any) => typeof x === "string")
      : [],
  };

  return { success: true, result: normalized };
}

