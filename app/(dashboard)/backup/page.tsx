import * as React from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { BackupDashboard } from "@/components/backup/backup-dashboard";

export const metadata = {
  title: "Data Backup & Migration | Evolix OS",
};

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  if (user.role !== "CO_FOUNDER") {
    redirect("/dashboard");
  }

  return <BackupDashboard />;
}
