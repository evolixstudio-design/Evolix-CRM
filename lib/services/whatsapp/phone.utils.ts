/**
 * Standard phone normalization utility for Evolix WhatsApp Platform.
 * Converts input phone numbers to normalized digit string without '+' or special characters.
 * E.g.:
 * - "+91 75660 35253" -> "917566035253"
 * - "+965 98765432"   -> "96598765432"
 * - "00965 98765432"  -> "96598765432"
 * - "7566035253"      -> "917566035253" (defaults to India +91 if 10 digits)
 */
export function normalizeWhatsAppNumber(rawPhone: string): {
  valid: boolean;
  normalized: string;
  e164Formatted: string;
  error?: string;
} {
  if (!rawPhone || typeof rawPhone !== "string") {
    return { valid: false, normalized: "", e164Formatted: "", error: "Phone number is empty or not a string." };
  }

  let cleaned = rawPhone.trim();

  // Remove whitespace, dashes, parentheses
  cleaned = cleaned.replace(/[\s\-\(\)\.]/g, "");

  // Strip leading 00 or +
  if (cleaned.startsWith("00")) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith("+")) {
    cleaned = cleaned.slice(1);
  }

  // Keep digits only
  const digitsOnly = cleaned.replace(/\D/g, "");

  if (!digitsOnly) {
    return { valid: false, normalized: "", e164Formatted: "", error: "No numeric digits found in phone string." };
  }

  // Default 10 digits to India +91
  let normalized = digitsOnly;
  if (digitsOnly.length === 10) {
    normalized = `91${digitsOnly}`;
  }

  // International WhatsApp numbers typically between 8 and 15 digits
  if (normalized.length < 8 || normalized.length > 15) {
    return {
      valid: false,
      normalized,
      e164Formatted: `+${normalized}`,
      error: `Invalid number length (${normalized.length} digits). Standard E.164 numbers are 8-15 digits with country code.`,
    };
  }

  return {
    valid: true,
    normalized,
    e164Formatted: `+${normalized}`,
  };
}

