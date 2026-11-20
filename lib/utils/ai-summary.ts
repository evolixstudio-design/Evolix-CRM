import type { LeadSummaryResult } from "@/lib/validation/ai";

/** Shared draft text so recorded human edits are compared with the actual review text. */
export function formatLeadSummaryNote(result: LeadSummaryResult): string {
  return `[AI LEAD SUMMARY]\n${result.summary}\n\nRequirements: ${result.customerRequirements.join(", ") || "None stated"}\nServices: ${result.servicesRequested.join(", ") || "None stated"}\nBudget: ${result.budget || "Not explicitly specified"}\nSuggested follow-up: ${result.suggestedFollowUp}\nAction items: ${result.actionItems.join("; ") || "None"}\nOpen questions: ${result.unansweredQuestions.join("; ") || "None"}`;
}
