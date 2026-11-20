import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "CO_FOUNDER") redirect("/dashboard");
  return (
    <main className="space-y-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Link href="/backup" className="block rounded-xl border bg-card p-5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <h2 className="font-medium">Backup &amp; Restore</h2>
        <p className="mt-2 text-sm text-muted-foreground">Inspect legacy exports and review the controlled database recovery procedure.</p>
      </Link>
    </main>
  );
}
