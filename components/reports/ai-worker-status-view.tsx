"use client";

import { useState, useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import {
  Bot,
  RefreshCw,
  Cpu,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Server,
  Layers,
  Terminal,
} from "lucide-react";

interface AiHealthData {
  workerOnline: boolean;
  lastHeartbeatAt: string | null;
  activeWorkerId: string | null;
  queue: {
    QUEUED: number;
    PROCESSING: number;
    COMPLETED: number;
    FAILED: number;
    CANCELLED: number;
  };
  recentJobs: Array<{
    id: string;
    taskType: string;
    status: string;
    attempts: number;
    createdAt: string;
    completedAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    createdBy: {
      name: string;
    };
  }>;
}

export function AiWorkerStatusView() {
  const [data, setData] = useState<AiHealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/worker/health");
      if (!res.ok) {
        throw new Error(`Failed to load AI worker status (HTTP ${res.status})`);
      }
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load worker health data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(()=>{if(document.visibilityState==='visible')void fetchHealth()}, 30000);
    return () => clearInterval(interval);
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return <Badge variant="success">COMPLETED</Badge>;
      case "PROCESSING":
        return <Badge variant="default" className="bg-orange-600 animate-pulse text-white">PROCESSING</Badge>;
      case "QUEUED":
        return <Badge variant="peach">QUEUED</Badge>;
      case "FAILED":
        return <Badge variant="destructive">FAILED</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* STATUS OVERVIEW HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#171412] p-5 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-2xs">
        <div className="flex items-center space-x-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-600 text-white shadow-sm">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Ollama worker
              </h2>
              {data?.workerOnline ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  Recent job activity
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  No recent job activity
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              The local worker processes CRM jobs. Results require human review. Owner: a founder managing the local worker. If activity is missing, check that worker and its latest failure below before requesting another job.
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchHealth}
          disabled={loading}
          className="text-xs self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Status
        </Button>
      </div>

      {/* METRICS KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Worker Node Card */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-stone-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-stone-400 flex items-center">
            <Server className="h-3.5 w-3.5 mr-1 text-stone-500" />
            Worker Node
          </span>
          <p className="text-sm font-bold text-stone-800 dark:text-stone-200 truncate">
            {data?.activeWorkerId || "Not reported"}
          </p>
          <span className="text-[10px] text-stone-500 block">
            The worker checks its configured model before accepting jobs.
          </span>
        </div>

        {/* Heartbeat Card */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-stone-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-stone-400 flex items-center">
            <Clock className="h-3.5 w-3.5 mr-1 text-stone-500" />
            Last Seen Heartbeat
          </span>
          <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
            {data?.lastHeartbeatAt ? formatDate(data.lastHeartbeatAt) : "No heartbeat recorded"}
          </p>
          <span className="text-[10px] text-stone-500 block">
            Job activity is recent for 90 seconds. This does not verify an idle worker or its model.
          </span>
        </div>

        {/* Active Queue Card */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-stone-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-stone-400 flex items-center">
            <Layers className="h-3.5 w-3.5 mr-1 text-stone-500" />
            Pending / In-Flight
          </span>
          <div className="flex items-baseline space-x-2">
            <span className="text-xl font-bold text-orange-600 dark:text-orange-400">
              {(data?.queue.QUEUED ?? 0) + (data?.queue.PROCESSING ?? 0)}
            </span>
            <span className="text-xs text-stone-400">
              ({data?.queue.QUEUED ?? 0} queued, {data?.queue.PROCESSING ?? 0} processing)
            </span>
          </div>
          <span className="text-[10px] text-stone-500 block">
            Jobs remain queued until a configured worker accepts them.
          </span>
        </div>

        {/* Processed Jobs Card */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-stone-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-stone-400 flex items-center">
            <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-500" />
            Total Processed
          </span>
          <div className="flex items-baseline space-x-2">
            <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {data?.queue.COMPLETED ?? 0}
            </span>
            <span className="text-xs text-rose-500 font-medium">
              ({data?.queue.FAILED ?? 0} failed)
            </span>
          </div>
          <span className="text-[10px] text-stone-500 block">
            Failed jobs retain their recorded error for review.
          </span>
        </div>
      </div>

      {/* QUICK OPERATING INSTRUCTIONS FOR FOUNDER */}
      <div className="p-4 rounded-2xl bg-orange-50/60 dark:bg-orange-950/20 border border-orange-100 dark:border-orange-900/40 text-xs space-y-2">
        <div className="flex items-center space-x-2 text-orange-900 dark:text-orange-200 font-bold">
          <Terminal className="h-4 w-4 text-orange-600" />
          <span>Local worker setup</span>
        </div>
        <p className="text-orange-700 dark:text-orange-300">
          To run the AI worker on your Windows laptop and start processing queued tasks, run in your terminal:
        </p>
        <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
          <span className="px-2.5 py-1 rounded-md bg-white dark:bg-[#171412] border border-orange-200 dark:border-orange-800 text-orange-900 dark:text-orange-200">
            npm run ai:worker:dev
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white dark:bg-[#171412] border border-orange-200 dark:border-orange-800 text-orange-900 dark:text-orange-200">
            npm run ai:worker:health
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white dark:bg-[#171412] border border-orange-200 dark:border-orange-800 text-orange-900 dark:text-orange-200">
            npm run ai:worker:test
          </span>
        </div>
      </div>

      {/* RECENT AI JOBS AUDIT TABLE */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
          Recent jobs
        </h3>

        <div className="bg-white dark:bg-[#171412] rounded-xl border border-stone-200 dark:border-stone-800 overflow-x-auto shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 text-stone-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Job ID</th>
                <th className="px-4 py-3 font-semibold">Task Type</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Attempts</th>
                <th className="px-4 py-3 font-semibold">Created At</th>
                <th className="px-4 py-3 font-semibold">Created By</th>
                <th className="px-4 py-3 font-semibold">Error / Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {data?.recentJobs && data.recentJobs.length > 0 ? (
                data.recentJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-stone-50/50 dark:hover:bg-stone-900/30">
                    <td className="px-4 py-3 font-mono text-[11px] text-stone-600 dark:text-stone-400">
                      {job.id.slice(0, 8)}...
                    </td>
                    <td className="px-4 py-3 font-semibold text-stone-900 dark:text-stone-100">
                      {job.taskType}
                    </td>
                    <td className="px-4 py-3">
                      {getStatusBadge(job.status)}
                    </td>
                    <td className="px-4 py-3 text-stone-600 dark:text-stone-400">
                      {job.attempts}
                    </td>
                    <td className="px-4 py-3 text-stone-500">
                      {formatDate(job.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-stone-700 dark:text-stone-300">
                      {job.createdBy?.name || "System"}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-stone-500">
                      {job.errorMessage ? (
                        <span className="text-rose-600 truncate max-w-xs block" title={job.errorMessage}>
                          {job.errorMessage.slice(0, 45)}...
                        </span>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-stone-400 italic">
                    No recent AI jobs recorded in the queue.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

