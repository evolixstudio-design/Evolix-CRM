export const DEFAULT_TEMPLATES = [
  {
    key: "LEAD_ACKNOWLEDGEMENT",
    channel: "WHATSAPP" as const,
    title: "Lead Initial Acknowledgement",
    body: "Hello {{contactName}}, thank you for reaching out to Evolix Studio! We have received your inquiry regarding {{serviceName}} and our team is reviewing your requirements. We will connect with you shortly.",
    allowedVariables: ["contactName", "serviceName", "companyName"],
  },
  {
    key: "LEAD_FOLLOW_UP",
    channel: "WHATSAPP" as const,
    title: "Lead Follow-Up Message",
    body: "Hello {{contactName}}, following up on our recent discussion regarding {{serviceName}} for {{companyName}}. Please let us know if you have any questions or when would be a good time to connect.",
    allowedVariables: ["contactName", "serviceName", "companyName"],
  },
  {
    key: "QUOTATION_SENT",
    channel: "WHATSAPP" as const,
    title: "Quotation Delivery",
    body: "Hello {{contactName}}, as discussed, quotation {{quotationNumber}} for {{serviceName}} is ready. The professional fees are {{amount}} and the quotation is valid until {{validUntil}}. Please review the proposal and let us know if you need any clarification.",
    allowedVariables: ["contactName", "quotationNumber", "serviceName", "amount", "validUntil", "companyName"],
  },
  {
    key: "PAYMENT_REMINDER",
    channel: "WHATSAPP" as const,
    title: "Invoice Payment Reminder",
    body: "Hello {{contactName}}, this is a friendly reminder that an outstanding amount of {{outstandingAmount}} against invoice {{invoiceNumber}} was due on {{dueDate}}. Please share an update when convenient. Bank / UPI details are available on the invoice.",
    allowedVariables: ["contactName", "outstandingAmount", "invoiceNumber", "dueDate", "companyName"],
  },
  {
    key: "CHANGE_REQUEST_APPROVAL",
    channel: "WHATSAPP" as const,
    title: "Change Request Approval",
    body: "Hello {{contactName}}, the additional scope request '{{changeRequestTitle}}' will add {{additionalAmount}} and approximately {{additionalDays}} working days to {{projectName}}. Please review supplementary quotation {{quotationNumber}} so we can initiate the work.",
    allowedVariables: ["contactName", "changeRequestTitle", "additionalAmount", "additionalDays", "projectName", "quotationNumber"],
  },
  {
    key: "PROJECT_HANDOVER",
    channel: "WHATSAPP" as const,
    title: "Project Handover & Delivery",
    body: "Hello {{contactName}}, we are pleased to inform you that {{projectName}} has been completed and deployed! All project deliverables and access credentials have been prepared. Thank you for partnering with Evolix Studio.",
    allowedVariables: ["contactName", "projectName", "companyName"],
  },
  {
    key: "TESTIMONIAL_REQUEST",
    channel: "WHATSAPP" as const,
    title: "Client Testimonial & Review",
    body: "Hello {{contactName}}, it was a pleasure delivering {{projectName}} for {{companyName}}! We would greatly appreciate a brief 1-2 sentence review of your experience working with Evolix Studio.",
    allowedVariables: ["contactName", "projectName", "companyName"],
  },
];

export function interpolateTemplate(
  templateBody: string,
  variables: Record<string, string | number | undefined | null>
): string {
  let result = templateBody;
  for (const [key, val] of Object.entries(variables)) {
    const placeholder = new RegExp(`{{\\s*${key}\\s*}}`, "g");
    result = result.replace(placeholder, val !== undefined && val !== null ? String(val) : "");
  }
  return result;
}

export function normalizePhoneNumber(phone: string): string {
  let cleaned = phone.replace(/[^0-9+]/g, "");
  if (cleaned.startsWith("+")) {
    cleaned = cleaned.substring(1);
  }
  // Default to India 91 if 10 digits
  if (cleaned.length === 10) {
    cleaned = "91" + cleaned;
  }
  return cleaned;
}

export function generateWhatsAppUrl(phone: string, text: string): string {
  const normalizedPhone = normalizePhoneNumber(phone);
  const encodedText = encodeURIComponent(text);
  return `https://wa.me/${normalizedPhone}?text=${encodedText}`;
}
