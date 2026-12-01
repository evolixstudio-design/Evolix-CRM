import {founderReportSummary} from "./report-summary.service";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { AuthUser } from "@/types";

export interface CoFounderReportsData {
  sales: {
    totalLeads: number;
    qualifiedLeads: number;
    wonLeads: number;
    lostLeads: number;
    conversionRate: number;
    estimatedPipelineValue: number;
    byStatus: Record<string, number>;
    bySource: Record<string, number>;
  };
  clients: {
    totalClients: number;
    activeClients: number;
    onboardingClients: number;
    completedClients: number;
    newClientsThisMonth: number;
    byStatus: Record<string, number>;
  };
  projects: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    overdueProjects: number;
    completionRate: number;
    byStatus: Record<string, number>;
    byServiceType: Record<string, number>;
  };
  tasks: {
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    completionRate: number;
    byPriority: Record<string, number>;
    byStatus: Record<string, number>;
  };
  teamWorkload: Array<{
    userId: string;
    userName: string;
    userEmail: string;
    avatarUrl: string | null;
    role: string;
    totalAssignedTasks: number;
    completedTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    completionRate: number;
    assignedProjectsCount: number;
  }>;
  financials: {
    revenue: number;
    pendingPayments: number;
    expenses: number;
    profit: number;
    profitMargin: number;
  };
}

export interface InternReportsData {
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRate: number;
  onTimeCompletionRate: number;
  assignedProjectsCount: number;
  assignedProjects: Array<{
    id: string;
    name: string;
    status: string;
    serviceType: string;
    deadline: string | null;
    completedTasksCount: number;
    totalTasksCount: number;
  }>;
}

export type ReportsResponseData =
  | { role: "CO_FOUNDER"; data: CoFounderReportsData }
  | { role: "INTERN" | "EMPLOYEE"; data: InternReportsData };

/**
 * Main Entry Point for Reports Service
 * Performs role branching before executing queries.
 */
export async function getReportsData(user: AuthUser): Promise<ReportsResponseData> {
  const actor=await prisma.user.findUnique({where:{id:user.id},select:{id:true,role:true,isActive:true}});
  if(!actor?.isActive)throw AppError.unauthorized('Active authentication required.');
  if(actor.role==='CO_FOUNDER')return {role:'CO_FOUNDER',data:await founderReportSummary()};
  return {role:actor.role,data:await getInternReportsData(actor.id)};
}

/**
 * Intern Reports Database Aggregation
 * Returns strictly personal operational data with NO financial properties.
 */
async function getInternReportsData(userId: string): Promise<InternReportsData> {
  const now = new Date();

  const assigned={isArchived:false,project:{isArchived:false},OR:[{assignedToId:userId},{assignedInternId:userId}]};
  const [allMyTasks,myProjects]=await Promise.all([
    prisma.task.findMany({where:assigned,select:{status:true,dueDate:true,completedAt:true}}),
    prisma.project.findMany({where:{isArchived:false,OR:[{ownerId:userId},{members:{some:{userId}}}]},select:{id:true,name:true,status:true,serviceType:true,deadline:true,tasks:{where:assigned,select:{id:true,status:true}}}}),
  ]);
  const completedTasks=allMyTasks.filter(task=>task.status==='COMPLETED').length;
  const pendingTasks=allMyTasks.filter(task=>!['COMPLETED','CANCELLED','DECLINED'].includes(task.status)).length;
  const overdueTasks=allMyTasks.filter(task=>task.dueDate&&task.dueDate<now&&!['COMPLETED','CANCELLED','DECLINED'].includes(task.status)).length;

  const totalMyTasks = allMyTasks.filter(task=>!['CANCELLED','DECLINED'].includes(task.status)).length;
  const completionRate = totalMyTasks > 0 ? Math.round((completedTasks / totalMyTasks) * 100) : 0;

  const completedTaskList = allMyTasks.filter((t) => t.status === "COMPLETED");
  const onTimeCompletedCount = completedTaskList.filter((t) => {
    if (!t.dueDate) return true;
    if (!t.completedAt) return false;
    return new Date(t.completedAt) <= new Date(t.dueDate);
  }).length;

  const onTimeCompletionRate =
    completedTaskList.length > 0 ? Math.round((onTimeCompletedCount / completedTaskList.length) * 100) : 100;

  const assignedProjects = myProjects.map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    serviceType: p.serviceType,
    deadline: p.deadline ? p.deadline.toISOString() : null,
    completedTasksCount: p.tasks.filter((t) => t.status === "COMPLETED").length,
    totalTasksCount: p.tasks.length,
  }));

  return {
    completedTasks,
    pendingTasks,
    overdueTasks,
    completionRate,
    onTimeCompletionRate,
    assignedProjectsCount: assignedProjects.length,
    assignedProjects,
  };
}
