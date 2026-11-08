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
    const interval = setInterval(fetchHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return <Badge variant="success">COMPLETED</Badge>;
      case "PROCESSING":
        return <Badge variant="default" className="bg-indigo-600 animate-pulse text-white">PROCESSING</Badge>;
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#171412] p-5 rounded-2xl border border-slate-200 dark:border-stone-800 shadow-2xs">
        <div className="flex items-center space-x-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Founder Local Ollama AI Infrastructure
              </h2>
              {data?.workerOnline ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  DAEMON ONLINE
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  DAEMON OFFLINE
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Hybrid Asynchronous Bridge • Zero Cloud Egress • Confidential CRM Inference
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
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-slate-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-slate-400 flex items-center">
            <Server className="h-3.5 w-3.5 mr-1 text-slate-500" />
            Worker Node
          </span>
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">
            {data?.activeWorkerId || "founder-windows-laptop"}
          </p>
          <span className="text-[10px] text-slate-500 block">
            Target Model: <span className="font-semibold text-indigo-600 dark:text-indigo-400">qwen3.5:4b</span>
          </span>
        </div>

        {/* Heartbeat Card */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-slate-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-slate-400 flex items-center">
            <Clock className="h-3.5 w-3.5 mr-1 text-slate-500" />
            Last Seen Heartbeat
          </span>
          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
            {data?.lastHeartbeatAt ? formatDate(data.lastHeartbeatAt) : "No heartbeat recorded"}
          </p>
          <span className="text-[10px] text-slate-500 block">
            Heartbeat timeout: 90 seconds
          </span>
        </div>

        {/* Active Queue Card */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-slate-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-slate-400 flex items-center">
            <Layers className="h-3.5 w-3.5 mr-1 text-slate-500" />
            Pending / In-Flight
          </span>
          <div className="flex items-baseline space-x-2">
            <span className="text-xl font-bold text-indigo-600 dark:text-indigo-400">
              {(data?.queue.QUEUED ?? 0) + (data?.queue.PROCESSING ?? 0)}
            </span>
            <span className="text-xs text-slate-400">
              ({data?.queue.QUEUED ?? 0} queued, {data?.queue.PROCESSING ?? 0} processing)
            </span>
          </div>
          <span className="text-[10px] text-slate-500 block">
            Atomic PostgreSQL claim with FOR UPDATE SKIP LOCKED
          </span>
        </div>

        {/* Processed Jobs Card */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-slate-200 dark:border-stone-800 space-y-1.5">
          <span className="text-[11px] font-medium text-slate-400 flex items-center">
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
          <span className="text-[10px] text-slate-500 block">
            Max 3 retry attempts with exponential backoff
          </span>
        </div>
      </div>

      {/* QUICK OPERATING INSTRUCTIONS FOR FOUNDER */}
      <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 text-xs space-y-2">
        <div className="flex items-center space-x-2 text-indigo-900 dark:text-indigo-200 font-bold">
          <Terminal className="h-4 w-4 text-indigo-600" />
          <span>Local Windows AI Daemon Commands</span>
        </div>
        <p className="text-indigo-700 dark:text-indigo-300">
          To run the AI worker on your Windows laptop and start processing queued tasks, run in your terminal:
        </p>
        <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
          <span className="px-2.5 py-1 rounded-md bg-white dark:bg-[#171412] border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200">
            npm run ai:worker:dev
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white dark:bg-[#171412] border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200">
            npm run ai:worker:health
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white dark:bg-[#171412] border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200">
            npm run ai:worker:test
          </span>
        </div>
      </div>

      {/* RECENT AI JOBS AUDIT TABLE */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Recent AI Job Executions & Audit Log
        </h3>

        <div className="bg-white dark:bg-[#171412] rounded-xl border border-slate-200 dark:border-stone-800 overflow-hidden shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-stone-900 border-b border-slate-200 dark:border-stone-800 text-slate-500">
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
            <tbody className="divide-y divide-slate-100 dark:divide-stone-800">
              {data?.recentJobs && data.recentJobs.length > 0 ? (
                data.recentJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50/50 dark:hover:bg-stone-900/30">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {job.id.slice(0, 8)}...
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {job.taskType}
                    </td>
                    <td className="px-4 py-3">
                      {getStatusBadge(job.status)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {job.attempts}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDate(job.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300">
                      {job.createdBy?.name || "System"}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-500">
                      {job.errorMessage ? (
                        <span className="text-rose-600 truncate max-w-xs block" title={job.errorMessage}>
                          {job.errorMessage.slice(0, 45)}...
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400 italic">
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

