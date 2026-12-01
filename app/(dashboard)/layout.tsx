import * as React from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  return <DashboardShell user={user}><React.Suspense fallback={<p role="status">Loading workspace...</p>}>{children}</React.Suspense></DashboardShell>;
}
