import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { evolutionGoService } from "@/lib/services/evolution-go.service";
import { handleApiError } from "@/lib/errors";
import QRCode from "qrcode";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireCoFounder();

    const senderNumber = evolutionGoService.senderNumber;
    const instanceName = evolutionGoService.defaultInstance;

    if (!evolutionGoService.isConfigured()) {
      return NextResponse.json({
        success: false,
        isGatewayOffline: true,
        error: "Evolution Go is not configured in environment variables (EVOLUTION_GO_API_URL / EVOLUTION_GO_API_KEY).",
        instanceName,
        senderNumber,
      });
    }

    const qrResult = await evolutionGoService.getQRCode();

    if (qrResult.success && qrResult.data) {
      let finalQrImage = qrResult.data.qrcode || qrResult.data.base64 || qrResult.data.code;

      // If the QR code is raw multi-device token (2@...), convert to Data URL
      if (finalQrImage && typeof finalQrImage === "string" && !finalQrImage.startsWith("data:image")) {
        try {
          finalQrImage = await QRCode.toDataURL(finalQrImage, {
            errorCorrectionLevel: "M",
            margin: 2,
            width: 320,
            color: {
              dark: "#0f172a",
              light: "#ffffff",
            },
          });
        } catch {
          // Keep raw string if conversion fails
        }
      }

      return NextResponse.json({
        success: true,
        data: {
          ...qrResult.data,
          qrcode: finalQrImage,
        },
        instanceName,
        senderNumber,
      });
    }

    return NextResponse.json({
      success: false,
      isGatewayOffline: true,
      error: qrResult.error || "Evolution Go gateway is offline at http://localhost:8080. Start the engine to generate live WhatsApp handshake keys.",
      instanceName,
      senderNumber,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
