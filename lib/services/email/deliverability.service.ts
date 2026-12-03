import { prisma } from "@/lib/db/prisma";
import { EmailDeliveryStatus } from "@prisma/client";
import { DeliverabilityHealthCheck, EmailSuppressionReason } from "./types";

/**
 * Common spam trigger words and patterns that cause filters (like Gmail/Outlook) to route to Spam
 */
const SPAM_TRIGGER_WORDS = [
  "100% free",
  "act now",
  "all natural",
  "apply now",
  "as seen on",
  "bad credit",
  "best price",
  "billion",
  "bonus",
  "buy direct",
  "call now",
  "cancel at any time",
  "cash",
  "certified",
  "cheap",
  "claim",
  "clearance",
  "click here",
  "congratulations",
  "credit card offers",
  "cures",
  "deal",
  "dear friend",
  "direct email",
  "direct marketing",
  "discount",
  "double your income",
  "earn extra cash",
  "earn money",
  "eliminate debt",
  "exclusive deal",
  "expect to earn",
  "extra income",
  "fast cash",
  "financial freedom",
  "free consultation",
  "free gift",
  "free info",
  "free membership",
  "free money",
  "free sample",
  "free trial",
  "full refund",
  "get out of debt",
  "get paid",
  "giveaway",
  "guaranteed",
  "hidden assets",
  "income from home",
  "increase sales",
  "instant",
  "investment",
  "join millions",
  "limited time",
  "lowest price",
  "make money",
  "million dollars",
  "miracle",
  "money back",
  "mortgage rates",
  "no catch",
  "no cost",
  "no credit check",
  "no experience",
  "no fees",
  "no gimmick",
  "no hidden costs",
  "no obligation",
  "no purchase necessary",
  "no risk",
  "no strings attached",
  "not spam",
  "once in a lifetime",
  "one time",
  "online marketing",
  "open immediately",
  "order now",
  "passwords",
  "pennies a day",
  "potential earnings",
  "prize",
  "promise",
  "pure profit",
  "quote",
  "refund",
  "remove",
  "reverse aging",
  "risk free",
  "save big",
  "save up to",
  "score",
  "see for yourself",
  "sent in compliance",
  "sign up free",
  "special promotion",
  "stop snoring",
  "terms and conditions",
  "this isn't spam",
  "time limited",
  "unlimited",
  "unsolicited",
  "urgent",
  "valuable",
  "viagra",
  "vicodin",
  "warranty",
  "weight loss",
  "while supplies last",
  "win",
  "winner",
  "winning",
  "work from home",
  "you have been selected",
  "zero risk",
];

/**
 * Deliverability analysis of email content before sending
 */
export function analyzeSpamRisk(subject: string, htmlContent: string): {
  riskScore: number; // 0-100
  score: number;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  findings: string[];
  recommendations: string[];
  suggestions: string[];
  flaggedKeywords: string[];
} {
  const findings: string[] = [];
  const recommendations: string[] = [];
  let score = 0;

  const combinedText = `${subject} ${htmlContent}`.toLowerCase();

  // 1. Check for spam trigger words
  const matchedWords: string[] = [];
  for (const word of SPAM_TRIGGER_WORDS) {
    if (combinedText.includes(word)) {
      matchedWords.push(word);
    }
  }

  if (matchedWords.length > 0) {
    score += Math.min(40, matchedWords.length * 10);
    findings.push(`Contains ${matchedWords.length} high-risk spam keyword(s): "${matchedWords.slice(0, 3).join('", "')}"${matchedWords.length > 3 ? "..." : ""}`);
    recommendations.push("Replace promotional buzzwords with natural, conversational language.");
  }

  // 2. Check for ALL CAPS in subject
  const uppercaseLettersInSubject = (subject.match(/[A-Z]/g) || []).length;
  const totalLettersInSubject = (subject.match(/[a-zA-Z]/g) || []).length;
  if (totalLettersInSubject > 6 && uppercaseLettersInSubject / totalLettersInSubject > 0.45) {
    score += 25;
    findings.push("Subject line contains excessive capital letters (>45% ALL CAPS).");
    recommendations.push("Use standard sentence or title case in subject lines.");
  }

  // 3. Check for excessive exclamation marks or question marks
  const punctuationCount = (subject.match(/[!?$$]/g) || []).length;
  if (punctuationCount > 1) {
    score += 20;
    findings.push(`Subject line contains multiple exclamation/dollar marks (${punctuationCount}).`);
    recommendations.push("Limit punctuation to at most one mark in subject lines.");
  }

  // 4. Check for links count in body
  const linkMatches = (htmlContent.match(/href=["'](https?:\/\/[^"']+)["']/gi) || []).length;
  if (linkMatches > 4) {
    score += 15;
    findings.push(`Email body contains ${linkMatches} links. Heavy link density triggers spam filters.`);
    recommendations.push("Keep links to 1 or 2 clear calls to action (CTA). Avoid shorteners or tracking redirects.");
  }

  // 5. Image-heavy email check (text-to-image ratio)
  const imageCount = (htmlContent.match(/<img[^>]*>/gi) || []).length;
  const rawTextLength = htmlContent.replace(/<[^>]*>/g, "").trim().length;
  if (imageCount > 0 && rawTextLength < 100) {
    score += 25;
    findings.push("Low text-to-image ratio: Email contains images with very little accompanying text.");
    recommendations.push("Ensure at least 2-3 paragraphs of written text accompany any embedded images.");
  }

  // 6. Missing Unsubscribe placeholder in marketing content
  const hasUnsubscribe = combinedText.includes("unsubscribe") || combinedText.includes("opt-out") || combinedText.includes("opt out");
  if (!hasUnsubscribe) {
    findings.push("No clear opt-out or unsubscribe clause detected in body.");
    recommendations.push("Always include an easy, 1-click opt-out link in outreach to comply with CAN-SPAM and Gmail Postmaster guidelines.");
  }

  // Final level determination
  const riskLevel: "LOW" | "MEDIUM" | "HIGH" = score >= 50 ? "HIGH" : score >= 25 ? "MEDIUM" : "LOW";

  const riskScore = Math.min(100, score);
  const deliverabilityScore = Math.max(0, 100 - riskScore);

  return {
    riskScore,
    score: deliverabilityScore,
    riskLevel,
    findings,
    recommendations,
    suggestions: recommendations,
    flaggedKeywords: matchedWords,
  };
}

/**
 * Check if a recipient email is suppressed
 */
export async function checkEmailSuppression(email: string): Promise<{
  isSuppressed: boolean;
  reason?: EmailSuppressionReason;
  suppressedAt?: Date;
  notes?: string | null;
}> {
  const normalized = email.trim().toLowerCase();
  const suppression = await prisma.emailSuppression.findFirst({
    where: { email: { equals: normalized, mode: 'insensitive' } },
  });

  if (suppression) {
    return {
      isSuppressed: true,
      reason: suppression.reason,
      suppressedAt: suppression.createdAt,
      notes: suppression.notes,
    };
  }

  return { isSuppressed: false };
}

/**
 * Add an email to the suppression list (Supports both object and positional signatures)
 */
export async function suppressEmail(
  paramsOrEmail: {
    email: string;
    reason: EmailSuppressionReason;
    leadId?: string;
    clientId?: string;
    providerMessageId?: string;
    notes?: string;
  } | string,
  reasonArg?: EmailSuppressionReason,
  notesArg?: string,
  providerMessageIdArg?: string
): Promise<void> {
  const isObject = typeof paramsOrEmail === "object" && paramsOrEmail !== null;
  const email = isObject ? paramsOrEmail.email : paramsOrEmail;
  const reason = isObject ? paramsOrEmail.reason : (reasonArg || EmailSuppressionReason.MANUAL);
  const notes = isObject ? paramsOrEmail.notes : notesArg;
  const providerMessageId = isObject ? paramsOrEmail.providerMessageId : providerMessageIdArg;
  const leadId = isObject ? paramsOrEmail.leadId : undefined;
  const clientId = isObject ? paramsOrEmail.clientId : undefined;

  if (!email || typeof email !== "string") {
    throw new Error("Invalid email address provided for suppression");
  }

  const normalized = email.trim().toLowerCase();
  await prisma.emailSuppression.upsert({
    where: { email: normalized },
    create: {
      email: normalized,
      reason,
      leadId: leadId || null,
      clientId: clientId || null,
      providerMessageId: providerMessageId || null,
      notes: notes || null,
    },
    update: {
      reason,
      notes: notes || undefined,
    },
  });
}

/**
 * Remove an email from the suppression list (admin override)
 */
export async function unsuppressEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  try {
    await prisma.emailSuppression.delete({
      where: { email: normalized },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Check today's sending volume against Sendcorex account caps (100 total, 30 cold limit)
 */
export async function checkDailySendingLimits(isCold: boolean = false): Promise<{
  allowed: boolean;
  canSend: boolean;
  totalSentToday: number;
  coldSentToday: number;
  dailyLimit: number;
  coldDailyLimit: number;
  remaining: number;
  remainingToday: number;
  reason?: string;
}> {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  // Count emails sent today
  const [totalSentToday, coldSentToday] = await Promise.all([
    prisma.emailMessage.count({
      where: {
        createdAt: { gte: startOfDay },
        status: { notIn: [EmailDeliveryStatus.FAILED] },
      },
    }),
    prisma.emailMessage.count({
      where: {
        createdAt: { gte: startOfDay },
        status: { notIn: [EmailDeliveryStatus.FAILED] },
        metadata: {
          path: ["isColdOutreach"],
          equals: true,
        },
      },
    }),
  ]);

  const dailyLimit = 100;
  const coldDailyLimit = 30;

  if (totalSentToday >= dailyLimit) {
    return {
      allowed: false,
      canSend: false,
      totalSentToday,
      coldSentToday,
      dailyLimit,
      coldDailyLimit,
      remaining: 0,
      remainingToday: 0,
      reason: `Daily Sendcorex limit (${dailyLimit} emails/day) reached. Resumes at midnight IST.`,
    };
  }

  if (isCold && coldSentToday >= coldDailyLimit) {
    return {
      allowed: false,
      canSend: false,
      totalSentToday,
      coldSentToday,
      dailyLimit,
      coldDailyLimit,
      remaining: 0,
      remainingToday: Math.max(0, coldDailyLimit - coldSentToday),
      reason: `Daily cold outreach limit (${coldDailyLimit} cold emails/day) reached to protect domain reputation.`,
    };
  }

  const remaining = isCold
    ? Math.max(0, coldDailyLimit - coldSentToday)
    : Math.max(0, dailyLimit - totalSentToday);

  return {
    allowed: true,
    canSend: true,
    totalSentToday,
    coldSentToday,
    dailyLimit,
    coldDailyLimit,
    remaining,
    remainingToday: remaining,
  };
}

/**
 * Returns authoritative deliverability health report for outreach.evolix-studio.in
 */
export async function getDeliverabilityHealthReport(domain = "outreach.evolix-studio.in"): Promise<DeliverabilityHealthCheck> {
  if (domain !== "outreach.evolix-studio.in") throw new Error("Only the configured sending domain can be checked.");
  const { Resolver } = await import("node:dns/promises");
  const resolver = new Resolver({ timeout: 2500, tries: 1 });
  const txt = async (name: string) => { try { return (await resolver.resolveTxt(name)).map(parts => parts.join("")); } catch { return []; } };
  const [spfRecords, dkimRecords, dmarcRecords, mx] = await Promise.all([
    txt(domain), txt(`sendcorex._domainkey.${domain}`), txt(`_dmarc.${domain}`),
    resolver.resolveMx(domain).catch(() => []),
  ]);
  const spf = spfRecords.find(v => v.startsWith("v=spf1")) || null;
  const dkim = dkimRecords.find(v => v.includes("p=")) || null;
  const dmarc = dmarcRecords.find(v => v.startsWith("v=DMARC1")) || null;
  return {
    domain, senderEmail: "hello@outreach.evolix-studio.in",
    spf: { status: "WARN", record: spf, details: "DNS publication only; message SPF alignment requires received headers." },
    dkim: { status: "WARN", selector: "sendcorex", record: dkim, details: "Published key lookup only; this does not verify a message signature." },
    dmarc: { status: "WARN", record: dmarc, policy: dmarc?.match(/(?:^|;)\s*p=([^;]+)/)?.[1] || null, details: "Policy publication does not establish message alignment or inbox placement." },
    mx: { status: mx.some(v => v.exchange === "bounce.emailsbit.com") ? "CONFIGURED" : "SETUP_REQUIRED", records: mx.map(v => `${v.priority} ${v.exchange}`), details: "Sendcorex currently documents an MX target of bounce.emailsbit.com. DNS is never changed here." },
    warmupStatus: { isActive: false, dailyLimit: 1, coldDailyLimit: 0, recommendedDailyMax: 1, guidance: "Warm-up/account limits have not been verified. Only one approved test recipient; bulk sending disabled." },
    spamRiskAssessment: { riskLevel: "MEDIUM", reasons: ["A prior test reportedly reached Spam; placement remains unverified."], suggestions: ["Inspect received message headers and actual mailbox placement. Content scores do not guarantee Inbox delivery."] },
  };
}
export const getAuthoritativeDnsAudit = getDeliverabilityHealthReport;
