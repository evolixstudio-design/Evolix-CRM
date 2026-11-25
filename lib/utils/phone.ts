/**
 * Phone Number Normalization & Validation Utility for Evolix CRM
 * Strict E.164 compliance, zero scientific notation, direct WhatsApp/Tel formatting
 */

export interface PhoneValidationResult {
  isValid: boolean;
  e164: string | null;
  display: string | null;
  countryCode?: string | null;
  error?: string;
}

const KNOWN_DIAL_CODES = [
  "971", "966", "974", "965", "968", "973", "977", "880", "852", "886", "234", "254",
  "91", "92", "94", "90", "86", "84", "82", "81", "66", "65", "64", "63", "62", "61", "60",
  "55", "54", "52", "49", "47", "46", "45", "44", "41", "39", "34", "33", "31", "27", "20",
  "7", "1",
];

/**
 * Normalizes any valid phone string to strict E.164 format.
 * - Never casts to Number or Float (prevents precision loss / scientific notation).
 * - Rejects scientific notation (e.g. 9.18E+11), decimals, and truncated/invalid numbers.
 * - Normalizes Indian 10-digit / 0-prefixed / 91-prefixed numbers to +91XXXXXXXXXX.
 * - Preserves international country codes (e.g. +965, +971, +1, +44).
 */
export function normalizePhone(
  rawPhone: string | null | undefined,
  defaultCountryCode = "+91"
): PhoneValidationResult {
  if (!rawPhone || typeof rawPhone !== "string") {
    return { isValid: false, e164: null, display: null, error: "Phone number is required." };
  }

  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { isValid: false, e164: null, display: null, error: "Phone number is required." };
  }

  // Reject scientific notation, floats, or non-phone punctuation noise
  if (/[eE]/.test(trimmed) || /\d+\.\d+/.test(trimmed)) {
    return {
      isValid: false,
      e164: null,
      display: null,
      error: "Scientific notation or decimal phone format is not permitted.",
    };
  }

  // Reject letters anywhere in input
  if (/[a-zA-Z]/.test(trimmed)) {
    return {
      isValid: false,
      e164: null,
      display: null,
      error: "Phone number cannot contain alphabetic characters.",
    };
  }

  // Strip spaces, hyphens, brackets, dots (single-space formatting noise)
  let cleaned = trimmed.replace(/[\s\-\(\)\.]/g, "");

  // Handle leading 00 international prefix -> +
  if (cleaned.startsWith("00")) {
    cleaned = "+" + cleaned.slice(2);
  }

  if (!cleaned.startsWith("+")) {
    // Bare 10-digit subscriber -> apply default country code (India +91 by default)
    if (/^\d{10}$/.test(cleaned)) {
      cleaned = `${defaultCountryCode}${cleaned}`;
    }
    // 11-digit with leading 0 (e.g. 08979053513) -> +91
    else if (/^0\d{10}$/.test(cleaned)) {
      cleaned = `${defaultCountryCode}${cleaned.slice(1)}`;
    }
    // 12-digit starting with 91 (e.g. 918979053513) -> +91
    else if (/^91\d{10}$/.test(cleaned)) {
      cleaned = "+" + cleaned;
    }
    // Explicit international without '+' (e.g. 971..., 965..., 44..., 1...)
    else if (/^[1-9]\d{7,14}$/.test(cleaned) && KNOWN_DIAL_CODES.some((c) => cleaned.startsWith(c))) {
      cleaned = "+" + cleaned;
    } else {
      return {
        isValid: false,
        e164: null,
        display: null,
        error: "Invalid or truncated phone number. Enter a 10-digit Indian number or full country code (+CC...).",
      };
    }
  }

  // General E.164 structural rule: + followed by 8 to 15 digits
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return {
      isValid: false,
      e164: null,
      display: null,
      error: "Invalid or truncated phone number. Must satisfy E.164 (+CountryCodeNumber, 8–15 digits).",
    };
  }

  // Reject obviously fake repeated-zero numbers like +910000000000
  const digitsOnly = cleaned.slice(1);
  if (/^(\d)\1+$/.test(digitsOnly) || digitsOnly.endsWith("0000000000")) {
    return {
      isValid: false,
      e164: null,
      display: null,
      error: "Phone number appears invalid.",
    };
  }

  // Strict per-country length enforcement for India (+91 must have exactly 10 subscriber digits)
  if (cleaned.startsWith("+91") && cleaned.length !== 13) {
    return {
      isValid: false,
      e164: null,
      display: null,
      error: `Invalid Indian number length (${cleaned.length - 3} digits after +91; expected 10).`,
    };
  }

  // Strict NANP (+1 must have 10 digits)
  if (cleaned.startsWith("+1") && cleaned.length !== 12) {
    return {
      isValid: false,
      e164: null,
      display: null,
      error: "Invalid +1 number length (expected 10 digits after +1).",
    };
  }

  const matchedDial = KNOWN_DIAL_CODES.find((c) => digitsOnly.startsWith(c));
  const display = formatPhoneForDisplay(cleaned);

  return {
    isValid: true,
    e164: cleaned,
    display,
    countryCode: matchedDial ? `+${matchedDial}` : null,
  };
}

/**
 * Formats an E.164 or raw phone string for human readability.
 * Example for India: +918979053513 -> "+91 89790 53513"
 * Example for Kuwait: +96555541752 -> "+965 5554 1752"
 */
export function formatPhoneForDisplay(phone: string | null | undefined): string {
  if (!phone || typeof phone !== "string") return "";

  const compact = phone.trim().replace(/[\s\-\(\)\.]/g, "");
  if (!compact) return "";

  const e164 = compact.startsWith("+")
    ? compact
    : /^\d{10}$/.test(compact)
    ? `+91${compact}`
    : /^91\d{10}$/.test(compact)
    ? `+${compact}`
    : compact;

  // Standard Indian formatting (+91 XXXXX XXXXX)
  if (/^\+91\d{10}$/.test(e164)) {
    return `+91 ${e164.slice(3, 8)} ${e164.slice(8, 13)}`;
  }

  // US / Canada (+1 XXX XXX XXXX)
  if (/^\+1\d{10}$/.test(e164)) {
    return `+1 ${e164.slice(2, 5)} ${e164.slice(5, 8)} ${e164.slice(8, 12)}`;
  }

  // Other known dial codes (+CC XXXX XXXX ...)
  if (e164.startsWith("+")) {
    const digits = e164.slice(1);
    const dial = KNOWN_DIAL_CODES.find((c) => digits.startsWith(c));
    if (dial) {
      const rest = digits.slice(dial.length);
      const chunks = rest.match(/.{1,4}/g) || [rest];
      return `+${dial} ${chunks.join(" ")}`;
    }
  }

  return phone.trim();
}

/**
 * Best-effort normalized E.164 lookup key without throwing.
 */
export function toNormalizedPhoneOrNull(rawPhone: string | null | undefined): string | null {
  const res = normalizePhone(rawPhone);
  return res.isValid ? res.e164 : null;
}

/**
 * Returns a direct WhatsApp click-to-chat URL.
 * https://wa.me/<number>?text=<encodedMessage>
 */
export function getWhatsAppLink(phone: string | null | undefined, message?: string): string | null {
  if (!phone) return null;
  const norm = normalizePhone(phone);
  const digits = (norm.isValid && norm.e164 ? norm.e164 : phone).replace(/\D/g, "");
  if (!digits || digits.length < 8) return null;

  const baseUrl = `https://wa.me/${digits}`;
  if (message) {
    return `${baseUrl}?text=${encodeURIComponent(message)}`;
  }
  return baseUrl;
}

/**
 * Returns a direct tel: URI for browser / dialer invocation.
 */
export function getTelLink(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const norm = normalizePhone(phone);
  const clean = norm.isValid && norm.e164 ? norm.e164 : phone.replace(/[^\d+]/g, "");
  return clean ? `tel:${clean}` : null;
}
