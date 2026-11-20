import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    // Security: strictly require CRON_SECRET authorization bearer token
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get("authorization");
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    // An absent punch is an exception to review, not evidence of a departure time.
    return NextResponse.json({
      success: false,
      error: { code: "AUTO_CHECKOUT_DISABLED", message: "Automatic checkout is disabled until approved shift rules exist. Review missing punches without inventing worked hours." },
    }, { status: 409 });
  } catch (error: any) {
    console.error("[Auto Checkout Error]", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
