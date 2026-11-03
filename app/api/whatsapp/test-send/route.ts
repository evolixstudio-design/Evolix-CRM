import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { sendCommunicationDirect, normalizePhoneNumber } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * Normalizes phone numbers with country codes:
 * - "+91 75660 35253" -> "917566035253"
 * - "+965 98765432"   -> "96598765432"
 * - "00965 98765432"  -> "96598765432"
 * - "7566035253" (10 digits) -> defaults to "917566035253" (India)
 */
function parseAndValidatePhone(raw: string): { original: string; normalized: string; valid: boolean; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { original: raw, normalized: "", valid: false, error: "Empty phone entry" };
  }

  // Remove whitespace, dashes, parentheses
  let digits = trimmed.replace(/[^\d+]/g, "");

  // Handle leading "+" or "00"
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("+")) {
    digits = digits.slice(1);
  }

  // Pure digits now
  const cleanDigits = digits.replace(/\D/g, "");

  // Validate length
  if (cleanDigits.length < 8 || cleanDigits.length > 15) {
    return {
      original: trimmed,
      normalized: cleanDigits,
      valid: false,
      error: `Invalid length (${cleanDigits.length} digits). Please include country code (e.g. +91 for India, +965 for Kuwait).`,
    };
  }

  // If 10 digits without country code, default to India +91
  let finalNumber = cleanDigits;
  if (cleanDigits.length === 10) {
    finalNumber = `91${cleanDigits}`;
  }

  return {
    original: trimmed,
    normalized: finalNumber,
    valid: true,
  };
}

export async function POST(req: Request) {
  try {
    const user = await requireCoFounder();
    const body = await req.json();

    if (!body.phone || !body.message) {
      return NextResponse.json(
        { success: false, error: "Recipient phone(s) and message are required" },
        { status: 400 }
      );
    }

    // Split input by comma or newline for multi-recipient support
    const rawList = String(body.phone)
      .split(/[,;\n]+/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (rawList.length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid recipient numbers provided." },
        { status: 400 }
      );
    }

    const results: Array<{
      phone: string;
      normalized: string;
      success: boolean;
      messageId?: string;
      error?: string;
    }> = [];

    let sentCount = 0;
    let failedCount = 0;

    for (const rawPhone of rawList) {
      const parsed = parseAndValidatePhone(rawPhone);

      if (!parsed.valid) {
        results.push({
          phone: parsed.original,
          normalized: parsed.normalized,
          success: false,
          error: parsed.error || "Invalid phone number format or missing country code.",
        });
        failedCount++;
        continue;
      }

      try {
        const sendRes = await sendCommunicationDirect({
          userId: user.id,
          prepareParams: {
            customBody: body.message,
            recipientName: body.recipientName || `Contact (+${parsed.normalized})`,
            recipientPhone: `+${parsed.normalized}`,
            preparedById: user.id,
          },
        });

        results.push({
          phone: parsed.original,
          normalized: parsed.normalized,
          success: sendRes.success,
          messageId: sendRes.messageId || (sendRes.data as any)?.id,
          error: sendRes.error,
        });

        if (sendRes.success) {
          sentCount++;
        } else {
          failedCount++;
        }
      } catch (err: any) {
        results.push({
          phone: parsed.original,
          normalized: parsed.normalized,
          success: false,
          error: err.message || "Failed to dispatch message",
        });
        failedCount++;
      }
    }

    const allSucceeded = failedCount === 0;
    const partialSuccess = sentCount > 0 && failedCount > 0;

    return NextResponse.json({
      success: allSucceeded || partialSuccess,
      data: {
        totalRecipients: rawList.length,
        sentCount,
        failedCount,
        results,
      },
      error: !allSucceeded ? `${failedCount} of ${rawList.length} deliveries failed.` : undefined,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
