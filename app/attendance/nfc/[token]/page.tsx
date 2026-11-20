import Link from "next/link";
import { Radio } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

// Legacy URL tags are informational only. Attendance writes require the authenticated POST scanner.
export default async function LegacyNfcTagPage() {
  const user = await getCurrentUser();
  return (
    <main className="min-h-screen bg-background px-4 py-12 flex items-center justify-center">
      <section className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm space-y-5">
        <Radio className="h-8 w-8 text-primary" aria-hidden="true" />
        <h1 className="text-xl font-semibold">Scan NFC inside Attendance</h1>
        <p className="text-sm text-muted-foreground">
          Opening this old tag link does not check you in or out. Use the NFC scanner inside
          Evolix OS with a registered NDEF text tag. Ask an administrator to reprogram this URL tag.
        </p>
        <p className="text-sm text-muted-foreground">
          Web NFC requires a compatible Android browser, NFC hardware, and permission. Devices
          without Web NFC need an approved reader or the authorized manual attendance workflow.
        </p>
        <Link href={user ? "/attendance" : "/login"}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          {user ? "Open Attendance" : "Sign in to Evolix OS"}
        </Link>
      </section>
    </main>
  );
}
