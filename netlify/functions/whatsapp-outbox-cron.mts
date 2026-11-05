/**
 * Netlify Scheduled Function: WhatsApp Outbox Delivery Worker
 *
 * Frequency: Every minute (* * * * *)
 * Function: Invokes /api/cron/whatsapp-outbox with CRON_SECRET authentication
 * Execution Boundary: Netlify Background/Scheduled Function
 */
export default async (req: Request) => {
  const siteUrl = process.env.URL || process.env.DEPLOY_PRIME_URL || "http://127.0.0.1:3000";
  const cronSecret = process.env.CRON_SECRET || "evolix_cron_default_staging_secret";

  console.log(`[NETLIFY CRON] Triggering WhatsApp Outbox delivery at ${new Date().toISOString()} on ${siteUrl}`);

  try {
    const res = await fetch(`${siteUrl}/api/cron/whatsapp-outbox`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${cronSecret}`,
        "Content-Type": "application/json",
      },
    });

    const data = await res.json();
    return new Response(JSON.stringify({ success: res.ok, status: res.status, data }), {
      status: res.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("[NETLIFY CRON] Outbox trigger failed:", err.message);
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};

export const config = {
  schedule: "* * * * *", // Execute every minute
};

