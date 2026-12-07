"use client";

import { DashboardCharts } from "./dashboard-charts";
import { CountUpValue } from '@/components/ui/count-up-value';

import * as React from "react";
import Link from "next/link";
import {
  CheckSquare,
  Clock,
  AlertCircle,
  CheckCircle2,
  FolderKanban,
  Users,
  Bell,
  ArrowUpRight,
  UserCheck,
} from "lucide-react";
import { BentoCard, BentoStatCard } from "@/components/ui/bento-card";
import { Badge } from "@/components/ui/badge";
import { Button,buttonVariants } from "@/components/ui/button";
import { InternDashboardData } from "@/types/dashboard";
import { formatDate } from "@/lib/utils";

export interface InternDashboardProps {
  data: InternDashboardData;
}

export function InternDashboard({ data }: InternDashboardProps) {
  const { operational, notifications } = data;

  return (
    <div className="space-y-8 dashboard-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#ede8df] dark:border-stone-800 pb-5">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-white">
              My Workspace
            </h1>

          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 font-medium">
            Personal task tracking, assigned projects, and client deadlines.
          </p>
        </div>
        <div className="flex items-center space-x-2.5">
          <Badge variant="peach" className="text-xs px-3 py-1 font-bold">
            {data.role === "EMPLOYEE" ? "EMPLOYEE" : "INTERN"}
          </Badge>
          <Link href="/attendance" className={buttonVariants({variant:"primary",size:"sm"})}>
              <UserCheck className="w-3.5 h-3.5 mr-1" />
              <span>Attendance Portal</span>
            </Link>
        </div>
      </div>

      {/* 1. My Work Bento Grid */}
      <section className="space-y-4">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          My Operational Tasks
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <BentoStatCard
            title="Assigned Tasks"
            value={operational.pendingTasksCount}
            icon={CheckSquare}
            iconBg="bg-sky-50 dark:bg-sky-950/50"
            iconColor="text-sky-700 dark:text-sky-400"
            subtitle="Pending deliverables"
          />

          <BentoStatCard
            title="Due Today"
            value={operational.todaysTasksCount}
            icon={Clock}
            iconBg="bg-amber-50 dark:bg-amber-950/50"
            iconColor="text-amber-700 dark:text-amber-400"
            subtitle="Requires immediate attention"
          />

          <BentoStatCard
            title="Overdue Tasks"
            value={operational.overdueTasksCount}
            icon={AlertCircle}
            iconBg="bg-rose-50 dark:bg-rose-950/50"
            iconColor="text-rose-700 dark:text-rose-400"
            subtitle="Past target deadline"
          />

          <BentoStatCard
            title="Completed Work"
            value={operational.completedTasksCount}
            icon={CheckCircle2}
            iconBg="bg-emerald-50 dark:bg-emerald-950/50"
            iconColor="text-emerald-700 dark:text-emerald-400"
            subtitle="Finished deliverables"
          />
        </div>
      </section>

      <DashboardCharts pipeline={data.taskDistribution} tasks={data.taskDistribution} />

      {/* 2. Progress & Assigned Deliverables */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <BentoCard variant="hero" span={1} className="p-6">
          <span className="text-xs font-bold uppercase tracking-wider text-[#9a3412] dark:text-orange-300">
            Task Completion Pace
          </span>
          <div className="my-4">
            <div className="text-4xl font-black text-stone-950 dark:text-white tracking-tight">
              <CountUpValue value={operational.taskProgressPercentage} format={value => `${value}%`} />
            </div>
            <p className="text-xs text-[#c2410c] dark:text-orange-400 font-semibold mt-1">
              Overall completion rate
            </p>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/60 dark:bg-stone-800">
            <div
              className="h-full bg-gradient-to-r from-[#c2410c] to-[#ea580c] rounded-full metric-grow"
              style={{ width: `${operational.taskProgressPercentage}%` }}
            />
          </div>
        </BentoCard>

        <BentoCard variant="default" span={1} className="p-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Assigned Projects
            </span>
            <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-700 dark:text-indigo-400">
              <FolderKanban className="w-5 h-5" />
            </div>
          </div>
          <div className="my-4">
            <div className="text-3xl font-extrabold text-stone-900 dark:text-white">
              <CountUpValue value={operational.myProjectsCount} />
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 font-medium mt-1">
              Active projects participated in
            </p>
          </div>
          <Link href="/projects" className={buttonVariants({variant:"ghost",size:"sm"})}>
              View My Projects →
            </Link>
        </BentoCard>

        <BentoCard variant="default" span={1} className="p-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Associated Clients
            </span>
            <div className="w-10 h-10 rounded-full bg-sky-50 dark:bg-sky-950/50 flex items-center justify-center text-sky-700 dark:text-sky-400">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="my-4">
            <div className="text-3xl font-extrabold text-stone-900 dark:text-white">
              <CountUpValue value={operational.myClientsCount} />
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 font-medium mt-1">
              Client accounts for assigned tasks
            </p>
          </div>
          <Link href="/tasks" className={buttonVariants({variant:"ghost",size:"sm"})}>
              View tasks →
            </Link>
        </BentoCard>
      </div>

      {/* 3. Recent Personal Notifications Feed */}
      <details className="rounded-2xl border border-stone-200 p-4 dark:border-stone-800"><summary className="cursor-pointer text-sm font-semibold">Notifications</summary><section className="space-y-4">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Personal Notifications
        </h2>

        <BentoCard variant="default" className="p-2 sm:p-4">
          <div className="divide-y divide-[#ede8df] dark:divide-stone-800">
            {notifications.length > 0 ? (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start space-x-3.5 p-3.5 hover:bg-[#faf9f5] dark:hover:bg-stone-800/40 rounded-2xl transition-colors"
                >
                  <div className="w-9 h-9 rounded-full bg-[#f4f1ea] dark:bg-stone-800 flex items-center justify-center text-[#c2410c] dark:text-orange-400 shrink-0 mt-0.5">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-stone-900 dark:text-white truncate">
                        {n.title}
                      </h4>
                      {!n.isRead && (
                        <Badge variant="orange" className="text-[9px]">
                          New
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5">
                      {n.message}
                    </p>
                    <p className="text-[10px] text-stone-400 font-medium mt-1">
                      {formatDate(n.createdAt)}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-stone-500 dark:text-stone-400">
                No recent notifications.
              </div>
            )}
          </div>
        </BentoCard>
      </section></details>
    </div>
  );
}
