import { ContactType, SalesStage, LeadPriority, CommercialModel, CampaignStatus } from "@prisma/client";

export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  SALES_PROSPECT: "Direct Sales Prospect",
  REFERRAL_PARTNER: "B2B Referral Partner",
  TECHNOLOGY_PARTNER: "Technology Partner",
  VENDOR: "White-label Vendor",
  WHITE_LABEL_VENDOR: "White-label Vendor",
  MARKETING_VENDOR: "Marketing Vendor",
  EXISTING_CLIENT: "Existing Client",
  JOB_ENQUIRY: "Job Enquiry",
  UNQUALIFIED_ENQUIRY: "Unqualified Enquiry",
};

export const CONTACT_TYPE_OPTIONS: { value: ContactType; label: string }[] = [
  { value: ContactType.SALES_PROSPECT, label: "Direct Sales Prospect" },
  { value: ContactType.REFERRAL_PARTNER, label: "B2B Referral Partner" },
  { value: ContactType.TECHNOLOGY_PARTNER, label: "Technology Partner" },
  { value: ContactType.WHITE_LABEL_VENDOR, label: "White-label Vendor" },
  { value: ContactType.MARKETING_VENDOR, label: "Marketing Vendor" },
  { value: ContactType.EXISTING_CLIENT, label: "Existing Client" },
  { value: ContactType.JOB_ENQUIRY, label: "Job Enquiry" },
  { value: ContactType.UNQUALIFIED_ENQUIRY, label: "Unqualified Enquiry" },
];

export const VENDOR_CONTACT_TYPES: ContactType[] = [
  ContactType.VENDOR,
  ContactType.WHITE_LABEL_VENDOR,
  ContactType.MARKETING_VENDOR,
];

export const PARTNER_CONTACT_TYPES: ContactType[] = [
  ContactType.REFERRAL_PARTNER,
  ContactType.TECHNOLOGY_PARTNER,
];

export const SALES_STAGE_LABELS: Record<SalesStage, string> = {
  NEW: "New",
  QUALIFICATION_PENDING: "Qualification Pending",
  REQUIREMENT_GATHERING: "Requirement Gathering",
  MEETING_SCHEDULED: "Meeting Scheduled",
  MEETING_COMPLETED: "Meeting Completed",
  PROTOTYPE_SHARED: "Prototype Shared",
  QUOTATION_SENT: "Quotation Sent",
  PROPOSAL_DISCUSSION: "Proposal Discussion",
  NEGOTIATION: "Negotiation",
  AWAITING_RESPONSE: "Awaiting Response",
  FUNDING_HOLD: "Funding Hold",
  COMPLIANCE_HOLD: "Compliance Hold",
  UNRESPONSIVE: "Unresponsive",
  DORMANT: "Dormant",
  AWAITING_REFERRALS: "Awaiting Referrals",
  PARTNERSHIP_DEVELOPMENT: "Partnership Development",
  VENDOR_RELATIONSHIP: "Vendor Relationship",
  WON: "Won",
  LOST: "Lost",
  DISQUALIFIED: "Disqualified",
};

export const ALL_SALES_STAGES: SalesStage[] = [
  SalesStage.NEW,
  SalesStage.QUALIFICATION_PENDING,
  SalesStage.REQUIREMENT_GATHERING,
  SalesStage.MEETING_SCHEDULED,
  SalesStage.MEETING_COMPLETED,
  SalesStage.PROTOTYPE_SHARED,
  SalesStage.QUOTATION_SENT,
  SalesStage.PROPOSAL_DISCUSSION,
  SalesStage.NEGOTIATION,
  SalesStage.AWAITING_RESPONSE,
  SalesStage.FUNDING_HOLD,
  SalesStage.COMPLIANCE_HOLD,
  SalesStage.UNRESPONSIVE,
  SalesStage.DORMANT,
  SalesStage.AWAITING_REFERRALS,
  SalesStage.PARTNERSHIP_DEVELOPMENT,
  SalesStage.VENDOR_RELATIONSHIP,
  SalesStage.WON,
  SalesStage.LOST,
  SalesStage.DISQUALIFIED,
];

export const CLOSED_SALES_STAGES: SalesStage[] = [
  SalesStage.WON,
  SalesStage.LOST,
  SalesStage.DISQUALIFIED,
];

export const EXCLUDED_FORECAST_STAGES: SalesStage[] = [
  SalesStage.FUNDING_HOLD,
  SalesStage.COMPLIANCE_HOLD,
  SalesStage.LOST,
  SalesStage.DISQUALIFIED,
];

export const COMMERCIAL_MODEL_LABELS: Record<CommercialModel, string> = {
  ONE_TIME: "One-time Development",
  ANNUAL: "Annual Software Rental",
  MONTHLY: "Monthly Subscription",
  RETAINER: "Retainer",
  CUSTOM_QUOTE: "Custom Quotation",
  PRICE_RANGE: "Price Range",
  ALTERNATIVE_OFFER: "Alternative Commercial Offer",
};

export const PRIORITY_OPTIONS: { value: LeadPriority; label: string }[] = [
  { value: LeadPriority.NONE, label: "None" },
  { value: LeadPriority.LOW, label: "Low" },
  { value: LeadPriority.MEDIUM, label: "Medium" },
  { value: LeadPriority.HIGH, label: "High" },
  { value: LeadPriority.URGENT, label: "Urgent" },
];

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  PAUSED: "Paused",
  COMPLETED: "Completed",
};

export function getSalesStageBadgeClass(stage: SalesStage): string {
  switch (stage) {
    case SalesStage.WON:
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50";
    case SalesStage.LOST:
    case SalesStage.DISQUALIFIED:
      return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50";
    case SalesStage.COMPLIANCE_HOLD:
    case SalesStage.FUNDING_HOLD:
      return "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50";
    case SalesStage.NEGOTIATION:
    case SalesStage.PROPOSAL_DISCUSSION:
    case SalesStage.QUOTATION_SENT:
      return "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/50";
    case SalesStage.AWAITING_REFERRALS:
    case SalesStage.PARTNERSHIP_DEVELOPMENT:
    case SalesStage.VENDOR_RELATIONSHIP:
      return "bg-stone-100 text-stone-700 border-stone-300 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700";
    default:
      return "bg-[#f5f2eb] text-stone-700 border-[#e7e0d3] dark:bg-stone-800/70 dark:text-stone-200 dark:border-stone-700";
  }
}

export function getPriorityBadgeClass(priority: LeadPriority): string {
  switch (priority) {
    case LeadPriority.URGENT:
      return "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
    case LeadPriority.HIGH:
      return "bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300";
    case LeadPriority.MEDIUM:
      return "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300";
    case LeadPriority.LOW:
      return "bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400";
    case LeadPriority.NONE:
    default:
      return "bg-stone-50 text-stone-400 dark:bg-stone-900 dark:text-stone-500";
  }
}
