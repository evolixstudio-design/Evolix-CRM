import { requireAuth } from "@/lib/permissions";
import { getDashboardData } from "@/lib/services/dashboard.service";
import { CoFounderDashboard } from "@/components/dashboard/cofounder-dashboard";
import { InternDashboard } from "@/components/dashboard/intern-dashboard";
import { ErrorState } from "@/components/ui/error-state";
import {AgencyNextActions} from '@/components/dashboard/agency-next-actions';
import {Suspense} from 'react';

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  try {
    const user = await requireAuth();
    const data = await getDashboardData(user);

    if (data.role === "CO_FOUNDER") {
      return <div className="space-y-5"><Suspense fallback={<p role="status">Loading next actions…</p>}><AgencyNextActions userId={user.id}/></Suspense><CoFounderDashboard data={data} /></div>;
    } else {
      return <div className="space-y-5"><Suspense fallback={<p role="status">Loading your work…</p>}><AgencyNextActions userId={user.id}/></Suspense><InternDashboard data={data} /></div>;
    }
  } catch (error) {
    return (
      <ErrorState
        title="Failed to load dashboard"
        message="An unexpected error occurred while fetching your dashboard metrics. Please refresh or try again."
      />
    );
  }
}
