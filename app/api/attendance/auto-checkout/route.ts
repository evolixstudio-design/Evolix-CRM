import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    // Security: strictly require CRON_SECRET authorization bearer token
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get("authorization");
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();
    
    // Find all active check-ins
    const activeRecords = await prisma.attendance.findMany({
      where: {
        checkIn: { not: null },
        checkOut: null,
      },
    });

    if (activeRecords.length === 0) {
      return NextResponse.json({ success: true, message: "No active check-ins to auto-checkout." });
    }

    let checkedOutCount = 0;

    // Check them out
    for (const record of activeRecords) {
      // Calculate duration
      const diffMs = now.getTime() - new Date(record.checkIn!).getTime();
      const durMins = Math.floor(diffMs / (1000 * 60));

      await prisma.attendance.update({
        where: { id: record.id },
        data: {
          checkOut: now,
          durationMinutes: durMins,
          notes: record.notes ? `${record.notes} [Auto-Checkout]` : "[Auto-Checkout]",
        },
      });
      checkedOutCount++;
    }

    return NextResponse.json({
      success: true,
      message: `Successfully auto-checked out ${checkedOutCount} users.`,
    });
  } catch (error: any) {
    console.error("[Auto Checkout Error]", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
