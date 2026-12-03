import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/db/prisma';
import {roundDecimal} from '@/lib/utils/decimal';
import type {CoFounderReportsData} from './report.service';

type Snapshot = {
 sales: Omit<CoFounderReportsData['sales'],'conversionRate'|'estimatedPipelineValue'> & {estimatedPipelineValue:string};
 clients: CoFounderReportsData['clients'];
 projects: Omit<CoFounderReportsData['projects'],'completionRate'>;
 tasks: Omit<CoFounderReportsData['tasks'],'completionRate'>;
 teamWorkload: Omit<CoFounderReportsData['teamWorkload'][number],'completionRate'>[];
 financials: {revenue:string;expenses:string;pendingPayments:string};
};
const percentage=(part:number,total:number)=>total?Math.round(part*1000/total)/10:0;

/** One statement gives the report a consistent snapshot without loading every task and receipt into Node. */
export async function founderReportSummary():Promise<CoFounderReportsData>{
 const [{snapshot:s}]=await prisma.$queryRaw<{snapshot:Snapshot}[]>`
 WITH l AS (SELECT * FROM leads WHERE NOT "isArchived"),
 c AS (SELECT * FROM clients WHERE NOT "isArchived"),
 p AS (SELECT * FROM projects WHERE NOT "isArchived"),
 t AS (SELECT tasks.* FROM tasks JOIN p ON p.id=tasks."projectId" WHERE NOT tasks."isArchived"),
 receipts AS (SELECT * FROM payments WHERE NOT "isArchived" AND NOT "isReversed" AND status IN ('PAID','PARTIAL'))
 SELECT jsonb_build_object(
 'sales',jsonb_build_object(
   'totalLeads',(SELECT COUNT(*) FROM l),'qualifiedLeads',(SELECT COUNT(*) FROM l WHERE status='QUALIFIED'),
   'wonLeads',(SELECT COUNT(*) FROM l WHERE status='WON'),'lostLeads',(SELECT COUNT(*) FROM l WHERE status='LOST'),
   'estimatedPipelineValue',(SELECT COALESCE(SUM("estimatedValue"),0)::text FROM l WHERE status NOT IN ('WON','LOST')),
   'byStatus',(SELECT COALESCE(jsonb_object_agg(status,n),'{}'::jsonb) FROM (SELECT status,COUNT(*) n FROM l GROUP BY status) a),
   'bySource',(SELECT COALESCE(jsonb_object_agg(source,n),'{}'::jsonb) FROM (SELECT source,COUNT(*) n FROM l GROUP BY source) a)),
 'clients',jsonb_build_object(
   'totalClients',(SELECT COUNT(*) FROM c),'activeClients',(SELECT COUNT(*) FROM c WHERE status='ACTIVE'),
   'onboardingClients',(SELECT COUNT(*) FROM c WHERE status='ONBOARDING'),'completedClients',(SELECT COUNT(*) FROM c WHERE status='COMPLETED'),
   'newClientsThisMonth',(SELECT COUNT(*) FROM c WHERE "createdAt">=(date_trunc('month',NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')),
   'byStatus',(SELECT COALESCE(jsonb_object_agg(status,n),'{}'::jsonb) FROM (SELECT status,COUNT(*) n FROM c GROUP BY status) a)),
 'projects',jsonb_build_object(
   'totalProjects',(SELECT COUNT(*) FROM p),'activeProjects',(SELECT COUNT(*) FROM p WHERE status='IN_PROGRESS'),
   'completedProjects',(SELECT COUNT(*) FROM p WHERE status='COMPLETED'),'overdueProjects',(SELECT COUNT(*) FROM p WHERE deadline<NOW() AND status NOT IN ('COMPLETED','CANCELLED')),
   'byStatus',(SELECT COALESCE(jsonb_object_agg(status,n),'{}'::jsonb) FROM (SELECT status,COUNT(*) n FROM p GROUP BY status) a),
   'byServiceType',(SELECT COALESCE(jsonb_object_agg("serviceType",n),'{}'::jsonb) FROM (SELECT "serviceType",COUNT(*) n FROM p GROUP BY "serviceType") a)),
 'tasks',jsonb_build_object(
   'totalTasks',(SELECT COUNT(*) FROM t),'completedTasks',(SELECT COUNT(*) FROM t WHERE status='COMPLETED'),
   'pendingTasks',(SELECT COUNT(*) FROM t WHERE status NOT IN ('COMPLETED','CANCELLED','DECLINED')),
   'overdueTasks',(SELECT COUNT(*) FROM t WHERE "dueDate"<NOW() AND status NOT IN ('COMPLETED','CANCELLED','DECLINED')),
   'byStatus',(SELECT COALESCE(jsonb_object_agg(status,n),'{}'::jsonb) FROM (SELECT status,COUNT(*) n FROM t GROUP BY status) a),
   'byPriority',(SELECT COALESCE(jsonb_object_agg(priority,n),'{}'::jsonb) FROM (SELECT priority,COUNT(*) n FROM t GROUP BY priority) a)),
 'teamWorkload',(SELECT COALESCE(jsonb_agg(row_to_json(team) ORDER BY team."userName"),'[]'::jsonb) FROM (
   SELECT u.id "userId",u.name "userName",u.email "userEmail",u."avatarUrl",u.role,
     (SELECT COUNT(*) FROM t WHERE t."assignedToId"=u.id OR t."assignedInternId"=u.id) "totalAssignedTasks",
     (SELECT COUNT(*) FROM t WHERE (t."assignedToId"=u.id OR t."assignedInternId"=u.id) AND status='COMPLETED') "completedTasks",
     (SELECT COUNT(*) FROM t WHERE (t."assignedToId"=u.id OR t."assignedInternId"=u.id) AND status NOT IN ('COMPLETED','CANCELLED','DECLINED')) "pendingTasks",
     (SELECT COUNT(*) FROM t WHERE (t."assignedToId"=u.id OR t."assignedInternId"=u.id) AND "dueDate"<NOW() AND status NOT IN ('COMPLETED','CANCELLED','DECLINED')) "overdueTasks",
     (SELECT COUNT(*) FROM p WHERE p."ownerId"=u.id OR EXISTS(SELECT 1 FROM project_members pm WHERE pm."projectId"=p.id AND pm."userId"=u.id)) "assignedProjectsCount"
   FROM users u WHERE u."isActive") team),
 'financials',jsonb_build_object(
   'revenue',(SELECT COALESCE(SUM(amount),0)::text FROM receipts),
   'expenses',(SELECT COALESCE(SUM(amount),0)::text FROM expenses WHERE NOT "isArchived" AND NOT "isReversed"),
   'pendingPayments',(SELECT COALESCE(SUM(GREATEST(0,i."totalAmount"-COALESCE((SELECT SUM(amount) FROM receipts r WHERE r."invoiceId"=i.id),0))),0)::text FROM invoices i WHERE i.currency='INR' AND NOT i."isArchived" AND NOT i."isReversed" AND status IN ('SENT','OVERDUE','PARTIALLY_PAID')))
 ) AS snapshot`;
 const revenue=new Prisma.Decimal(s.financials.revenue),expenses=new Prisma.Decimal(s.financials.expenses),profit=revenue.minus(expenses);
 return {
  sales:{...s.sales,estimatedPipelineValue:roundDecimal(s.sales.estimatedPipelineValue).toNumber(),conversionRate:percentage(s.sales.wonLeads,s.sales.totalLeads)},
  clients:s.clients,projects:{...s.projects,completionRate:percentage(s.projects.completedProjects,s.projects.totalProjects)},
  tasks:{...s.tasks,completionRate:percentage(s.tasks.completedTasks,s.tasks.totalTasks)},
  teamWorkload:s.teamWorkload.map(user=>({...user,completionRate:percentage(user.completedTasks,user.totalAssignedTasks)})),
  financials:{revenue:roundDecimal(revenue).toNumber(),expenses:roundDecimal(expenses).toNumber(),pendingPayments:roundDecimal(s.financials.pendingPayments).toNumber(),profit:roundDecimal(profit).toNumber(),profitMargin:revenue.gt(0)?roundDecimal(profit.div(revenue).times(100),1).toNumber():0},
 };
}
