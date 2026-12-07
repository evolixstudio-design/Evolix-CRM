import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {roundDecimal} from '@/lib/utils/decimal';
import type {AuthUser} from '@/types';
import type {CoFounderDashboardData,DashboardData,InternDashboardData} from '@/types/dashboard';

type FounderSnapshot = Omit<CoFounderDashboardData,'finance'> & {
 finance: {revenue:string;expenses:string;pendingPayments:string;monthlyRevenue:string;monthlyExpenses:string};
};

/** Keep founder financial SQL out of the staff branch; each dashboard uses one database snapshot. */
export async function getDashboardData(user:AuthUser):Promise<DashboardData>{
 if(!user?.isActive)throw AppError.unauthorized('Active authentication required.');
 if(user.role==='CO_FOUNDER')return founderDashboard();
 if(user.role==='INTERN'||user.role==='EMPLOYEE')return staffDashboard(user.id,user.role);
 throw AppError.forbidden('Unrecognized user role.');
}

async function founderDashboard():Promise<CoFounderDashboardData>{
 const [{snapshot:s}]=await prisma.$queryRaw<{snapshot:FounderSnapshot}[]>`
 WITH l AS (SELECT status FROM leads WHERE NOT "isArchived"),
 p AS (SELECT id,"ownerId" FROM projects WHERE NOT "isArchived" AND status='IN_PROGRESS'),
 t AS (SELECT "assignedToId","assignedInternId","dueDate",status FROM tasks WHERE NOT "isArchived"),
 receipts AS (SELECT amount,"invoiceId","paymentDate" FROM payments WHERE NOT "isArchived" AND NOT "isReversed" AND status IN ('PAID','PARTIAL')),
 costs AS (SELECT amount,"expenseDate" FROM expenses WHERE NOT "isArchived" AND NOT "isReversed"),
 month_bounds AS (SELECT date_trunc('month',NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AS start,
   (date_trunc('month',NOW() AT TIME ZONE 'Asia/Kolkata')+INTERVAL '1 month') AT TIME ZONE 'Asia/Kolkata' AS finish)
 SELECT jsonb_build_object(
 'role','CO_FOUNDER',
 'leadPipeline',(SELECT COALESCE(jsonb_agg(row_to_json(stage) ORDER BY stage.label),'[]'::jsonb) FROM (SELECT status::text label,COUNT(*) value FROM l GROUP BY status) stage),
 'taskDistribution',(SELECT COALESCE(jsonb_agg(row_to_json(stage) ORDER BY stage.label),'[]'::jsonb) FROM (SELECT status::text label,COUNT(*) value FROM t GROUP BY status) stage),
 'business',jsonb_build_object(
   'totalLeads',(SELECT COUNT(*) FROM l),'newLeads',(SELECT COUNT(*) FROM l WHERE status='NEW'),
   'leadConversionRate',(SELECT CASE WHEN COUNT(*)=0 THEN 0 ELSE ROUND(COUNT(*) FILTER(WHERE status='WON')*100.0/COUNT(*),1) END FROM l),
   'activeClients',(SELECT COUNT(*) FROM clients WHERE NOT "isArchived" AND status='ACTIVE'),
   'activeProjects',(SELECT COUNT(*) FROM p),
   'pendingTasks',(SELECT COUNT(*) FROM t WHERE status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS','SUBMITTED')),
   'overdueTasks',(SELECT COUNT(*) FROM t WHERE "dueDate"<NOW() AND status NOT IN ('COMPLETED','CANCELLED'))),
 'finance',jsonb_build_object(
   'revenue',(SELECT COALESCE(SUM(amount),0)::text FROM receipts),
   'expenses',(SELECT COALESCE(SUM(amount),0)::text FROM costs),
   'monthlyRevenue',(SELECT COALESCE(SUM(amount),0)::text FROM receipts,month_bounds WHERE "paymentDate">=start AND "paymentDate"<finish),
   'monthlyExpenses',(SELECT COALESCE(SUM(amount),0)::text FROM costs,month_bounds WHERE "expenseDate">=start AND "expenseDate"<finish),
   'pendingPayments',(SELECT COALESCE(SUM(GREATEST(0,i."totalAmount"-COALESCE((SELECT SUM(amount) FROM receipts r WHERE r."invoiceId"=i.id),0))),0)::text
     FROM invoices i WHERE NOT i."isArchived" AND NOT i."isReversed" AND status IN ('SENT','OVERDUE','PARTIALLY_PAID'))),
 'teamWorkload',(SELECT COALESCE(jsonb_agg(row_to_json(team) ORDER BY team.name),'[]'::jsonb) FROM (
   SELECT u.id "userId",u.name,u.role,u."avatarUrl",
     (SELECT COUNT(*) FROM t WHERE (t."assignedToId"=u.id OR t."assignedInternId"=u.id) AND status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS','SUBMITTED')) "activeTasks",
     (SELECT COUNT(*) FROM t WHERE (t."assignedToId"=u.id OR t."assignedInternId"=u.id) AND status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS','SUBMITTED') AND "dueDate"<NOW()) "overdueTasks",
     (SELECT COUNT(*) FROM p WHERE p."ownerId"=u.id OR EXISTS(SELECT 1 FROM project_members pm WHERE pm."projectId"=p.id AND pm."userId"=u.id)) "activeProjects"
   FROM users u WHERE u."isActive") team)
 ) snapshot`;
 const revenue=new Prisma.Decimal(s.finance.revenue),expenses=new Prisma.Decimal(s.finance.expenses);
 const monthlyRevenue=new Prisma.Decimal(s.finance.monthlyRevenue),monthlyExpenses=new Prisma.Decimal(s.finance.monthlyExpenses);
 return {...s,finance:{revenue:roundDecimal(revenue).toNumber(),expenses:roundDecimal(expenses).toNumber(),profit:roundDecimal(revenue.minus(expenses)).toNumber(),pendingPayments:roundDecimal(s.finance.pendingPayments).toNumber(),monthlyRevenue:roundDecimal(monthlyRevenue).toNumber(),monthlyExpenses:roundDecimal(monthlyExpenses).toNumber(),monthlyProfit:roundDecimal(monthlyRevenue.minus(monthlyExpenses)).toNumber()}};
}

async function staffDashboard(userId:string,role:'INTERN'|'EMPLOYEE'):Promise<InternDashboardData>{
 const [{snapshot:s}]=await prisma.$queryRaw<{snapshot:Omit<InternDashboardData,'role'>}[]>`
 WITH my_tasks AS (SELECT status,"dueDate" FROM tasks WHERE NOT "isArchived" AND ("assignedToId"=${userId}::uuid OR "assignedInternId"=${userId}::uuid)),
 my_projects AS (SELECT id FROM projects p WHERE NOT p."isArchived" AND (p."ownerId"=${userId}::uuid OR EXISTS(SELECT 1 FROM project_members pm WHERE pm."projectId"=p.id AND pm."userId"=${userId}::uuid))),
 day_bounds AS (SELECT date_trunc('day',NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AS start,
   (date_trunc('day',NOW() AT TIME ZONE 'Asia/Kolkata')+INTERVAL '1 day') AT TIME ZONE 'Asia/Kolkata' AS finish)
 SELECT jsonb_build_object(
 'taskDistribution',(SELECT COALESCE(jsonb_agg(row_to_json(stage) ORDER BY stage.label),'[]'::jsonb) FROM (SELECT status::text label,COUNT(*) value FROM my_tasks GROUP BY status) stage),
 'operational',jsonb_build_object(
   'myTasksCount',(SELECT COUNT(*) FROM my_tasks),
   'pendingTasksCount',(SELECT COUNT(*) FROM my_tasks WHERE status IN ('ASSIGNED','ACCEPTED','IN_PROGRESS','SUBMITTED')),
   'todaysTasksCount',(SELECT COUNT(*) FROM my_tasks,day_bounds WHERE "dueDate">=start AND "dueDate"<finish),
   'overdueTasksCount',(SELECT COUNT(*) FROM my_tasks,day_bounds WHERE "dueDate"<start AND status NOT IN ('COMPLETED','CANCELLED')),
   'completedTasksCount',(SELECT COUNT(*) FROM my_tasks WHERE status='COMPLETED'),
   'taskProgressPercentage',(SELECT CASE WHEN COUNT(*)=0 THEN 0 ELSE ROUND(COUNT(*) FILTER(WHERE status='COMPLETED')*100.0/COUNT(*)) END FROM my_tasks),
   'myProjectsCount',(SELECT COUNT(*) FROM my_projects),
   'myClientsCount',(SELECT COUNT(*) FROM clients c WHERE NOT c."isArchived" AND (c."assignedToId"=${userId}::uuid OR c."assignedInternId"=${userId}::uuid
     OR EXISTS(SELECT 1 FROM projects p JOIN my_projects mp ON mp.id=p.id WHERE p."clientId"=c.id)
     OR EXISTS(SELECT 1 FROM tasks t WHERE t."clientId"=c.id AND NOT t."isArchived" AND (t."assignedToId"=${userId}::uuid OR t."assignedInternId"=${userId}::uuid))))),
 'notifications',(SELECT COALESCE(jsonb_agg(row_to_json(n) ORDER BY n."createdAt" DESC),'[]'::jsonb) FROM (
   SELECT id,title,message,type,"createdAt" AT TIME ZONE 'UTC' AS "createdAt","isRead" FROM notifications WHERE "userId"=${userId}::uuid ORDER BY "createdAt" DESC LIMIT 5) n)
 ) snapshot`;
 return {...s,role,notifications:s.notifications.map(n=>({...n,createdAt:new Date(n.createdAt).toISOString()}))};
}
