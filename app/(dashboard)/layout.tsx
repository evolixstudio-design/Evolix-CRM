import * as React from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return <DashboardShell user={user} appearancePreview={process.env.APP_ENV === "staging" && process.env.VERCEL_ENV !== "production" && process.env.EVOLIX_GLASS_PREVIEW === "true"}><React.Suspense fallback={<p role="status">Loading workspace...</p>}>{children}</React.Suspense></DashboardShell>;
}
