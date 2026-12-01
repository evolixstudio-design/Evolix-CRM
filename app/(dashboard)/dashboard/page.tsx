import { requireAuth } from "@/lib/permissions";
import { getDashboardData } from "@/lib/services/dashboard.service";
import { CoFounderDashboard } from "@/components/dashboard/cofounder-dashboard";
import { InternDashboard } from "@/components/dashboard/intern-dashboard";
import { ErrorState } from "@/components/ui/error-state";
import {AgencyNextActions} from '@/components/dashboard/agency-next-actions';
import {Suspense} from 'react';
import type {AuthUser} from '@/types';

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireAuth();
  return <div className="space-y-5">
    <Suspense fallback={<p role="status">Loading next actions…</p>}><AgencyNextActions userId={user.id}/></Suspense>
    <Suspense fallback={<p role="status">Loading dashboard totals…</p>}><DashboardMetrics user={user}/></Suspense>
  </div>;
}

async function DashboardMetrics({user}:{user:AuthUser}) {
  try {
    const data = await getDashboardData(user);

    if (data.role === "CO_FOUNDER") {
      return <CoFounderDashboard data={data} />;
    } else {
      return <InternDashboard data={data} />;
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
