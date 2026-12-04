"use client";

import { useState, useEffect, useCallback } from "react";
import { Tabs } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { FounderReportsView } from "./founder-reports-view";
import { OperationalReportsView } from "./operational-reports-view";
import { InternReportsView } from "./intern-reports-view";
import { ActivityLogView } from "./activity-log-view";
import { AiWorkerStatusView } from "./ai-worker-status-view";
import { CoFounderReportsData, InternReportsData } from "@/lib/services/report.service";
import { FileText, RefreshCw, BarChart2, Activity, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ReportsContainerProps {
  userRole: string;
}

export function ReportsContainer({ userRole }: ReportsContainerProps) {
  const [activeTab, setActiveTab] = useState("business");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportsData, setReportsData] = useState<CoFounderReportsData | InternReportsData | null>(null);

  const usesReports=userRole!=='CO_FOUNDER'||['business','operational'].includes(activeTab);
  const fetchReports=useCallback(async(signal?:AbortSignal)=>{
    setLoading(true);setError(null);
    try{
      const response=await fetch('/api/reports',{signal,cache:'no-store'});const json=await response.json();
      if(!response.ok||!json.success)throw new Error(json.error?.message||'Could not load reports.');
      if(!signal?.aborted)setReportsData(json.data);
    }catch(error){if(!signal?.aborted)setError(error instanceof Error?error.message:'Could not load reports.')}
    finally{if(!signal?.aborted)setLoading(false)}
  },[]);
  useEffect(()=>{if(!usesReports)return;const controller=new AbortController();void fetchReports(controller.signal);return()=>controller.abort()},[usesReports,fetchReports]);

  const tabs =
    userRole === "CO_FOUNDER"
      ? [
          { id: "business", label: "Business Analytics" },
          { id: "operational", label: "Operational Performance" },
          { id: "activity", label: "Global Activity Log" },
          { id: "ai_worker", label: "Local AI Worker" },
        ]
      : [];

  return (
    <div className="space-y-6">
      {/* HEADER BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-200">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 tracking-tight flex items-center gap-2">
            <FileText className="w-6 h-6 text-orange-600" />
            Reports
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            {userRole === "CO_FOUNDER"
              ? "Agency totals, team workload and reviewed activity."
              : "Your assignments, deadlines and completed work."}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Badge variant={userRole === "CO_FOUNDER" ? "default" : "info"} className="px-3 py-1 font-semibold text-xs">
            {userRole === "CO_FOUNDER" ? "Agency totals" : "My work"}
          </Badge>
          <Button variant="outline" size="sm" onClick={()=>void fetchReports()} disabled={loading||!usesReports} className={usesReports?"h-9":"hidden"}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* CO-FOUNDER TABS */}
      {userRole === "CO_FOUNDER" && (
        <div className="flex justify-start">
          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
        </div>
      )}

      {/* CONTENT VIEWS */}
      {usesReports && loading && reportsData && <p role="status" className="text-xs text-stone-500">Refreshing totals… Displayed values may be older.</p>}
      {usesReports && loading && !reportsData ? (
        <div className="py-16 text-center text-xs text-stone-500 flex flex-col items-center gap-2">
          <RefreshCw className="w-6 h-6 text-orange-600 animate-spin" />
          <span>Loading reports...</span>
        </div>
      ) : usesReports && error ? (
        <div className="py-12 text-center text-xs text-rose-500 font-medium bg-rose-50 rounded-xl p-6 border border-rose-100">
          {error}
        </div>
      ) : userRole === "CO_FOUNDER" ? (
        <>
          {activeTab === "business" && <FounderReportsView data={reportsData as CoFounderReportsData} />}
          {activeTab === "operational" && <OperationalReportsView data={reportsData as CoFounderReportsData} />}
          {activeTab === "activity" && <ActivityLogView />}
          {activeTab === "ai_worker" && <AiWorkerStatusView />}
        </>
      ) : (
        <InternReportsView data={reportsData as InternReportsData} />
      )}
    </div>
  );
}
