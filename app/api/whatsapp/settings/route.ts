import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { WhatsAppPlatformService } from "@/lib/services/whatsapp";
import { updateAutomationSettings } from "@/lib/services/whatsapp-automation.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET — WhatsApp Platform Configuration & Diagnostic Health (Founders only)
 * Strictly masks all raw access tokens and secrets.
 */
export async function GET(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);

    const [config, connectionStatus] = await Promise.all([
      WhatsAppPlatformService.getConfigDTO(),
      WhatsAppPlatformService.getConnectionStatus(),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        ...config,
        connectionStatus,
        settings: config.automationRules,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST — Update WhatsApp Configuration & Provider Settings (Founders only)
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireCoFounder(undefined, req);
    const body = await req.json();

    const {
      provider,
      senderPhoneNumber,
      senderPhoneId,
      wabaId,
      apiVersion,
      gatewayBaseUrl,
      webhookUrl,
      isLiveSendingEnabled,
      automationRules,
      // Legacy compatibility:
      senderPhone,
      ...legacyRules
    } = body;

    const isProduction = process.env.NODE_ENV === "production" || process.env.APP_ENV === "production";
    if (provider === "WEBOTAPP_GATEWAY" && isProduction) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Security Policy Violation: WebotApp WhatsGateway is quarantined and strictly forbidden in production environments (Audit Findings: Hardcoded credentials, SSRF vulnerabilities, lack of multi-tenant isolation).",
        },
        { status: 403 }
      );
    }

    const phoneToSet = senderPhoneNumber || senderPhone;

    // Synchronize legacy disk settings for backward compatibility
    if (phoneToSet) {
      updateAutomationSettings({ senderPhone: phoneToSet });
    }
    if (automationRules) {
      updateAutomationSettings(automationRules);
    } else if (Object.keys(legacyRules).length > 0) {
      updateAutomationSettings(legacyRules);
    }

    const updatedConfig = await WhatsAppPlatformService.updateConfig({
      provider,
      senderPhoneNumber: phoneToSet,
      senderPhoneId,
      wabaId,
      apiVersion,
      gatewayBaseUrl,
      webhookUrl,
      isLiveSendingEnabled,
      automationRules: automationRules || legacyRules,
      userId: user.id,
    });

    const connectionStatus = await WhatsAppPlatformService.getConnectionStatus();

    return NextResponse.json({
      success: true,
      data: {
        ...updatedConfig,
        connectionStatus,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
