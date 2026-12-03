import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/db/prisma';
import type {AuthUser} from '@/types';
import type {ProjectFilterOptions,ProjectItem,ProjectMemberItem,ClientSummary,UserSummary} from '@/types/project';

type SummaryRow=Prisma.ProjectGetPayload<Record<string,never>>&{
  client:ClientSummary;owner:UserSummary|null;members:ProjectMemberItem[];
  blocker:string|null;nextDeadline:Date|null;taskCount:number;taskCompleted:number;memberCount:number;phaseCount:number;phaseProgress:number|null;
};

/** One bounded read avoids a database round trip for every list relationship. Detailed ledgers remain on the detail endpoint. */
export async function projectSummaryRows(user:AuthUser,options:ProjectFilterOptions,skip:number,limit:number):Promise<ProjectItem[]>{
  const filters=[Prisma.sql`p."isArchived"=false`];
  if(user.role!=='CO_FOUNDER')filters.push(Prisma.sql`(p."ownerId"=${user.id}::uuid OR EXISTS(SELECT 1 FROM project_members access WHERE access."projectId"=p.id AND access."userId"=${user.id}::uuid))`);
  if(options.search){const search='%'+options.search.trim().replace(/[\\%_]/g,'\\$&')+'%';filters.push(Prisma.sql`(p.name ILIKE ${search} OR p.description ILIKE ${search} OR c.name ILIKE ${search})`)}
  if(options.status)filters.push(Prisma.sql`p.status=${options.status}::"ProjectStatus"`);
  if(options.priority)filters.push(Prisma.sql`p.priority=${options.priority}::"ProjectPriority"`);
  if(options.serviceType)filters.push(Prisma.sql`p."serviceType"=${options.serviceType}::"ProjectServiceType"`);
  if(options.clientId)filters.push(Prisma.sql`p."clientId"=${options.clientId}::uuid`);
  if(options.ownerId)filters.push(Prisma.sql`p."ownerId"=${options.ownerId}::uuid`);
  if(options.atRisk)filters.push(Prisma.sql`(p.status NOT IN ('COMPLETED','CANCELLED') AND (p.deadline<NOW() OR p."ownerId" IS NULL OR EXISTS(SELECT 1 FROM project_onboardings o WHERE o."projectId"=p.id AND o."delayReason" IS NOT NULL)))`);
  const rows=await prisma.$queryRaw<SummaryRow[]>(Prisma.sql`
    SELECT p.id,p."clientId",p.name,p.description,p."serviceType",p.status,p.priority,p."startDate",p.deadline,p."completedAt",
      ${user.role==='CO_FOUNDER'?Prisma.sql`p."contractValue"`:Prisma.sql`NULL::numeric`} AS "contractValue",
      COALESCE(o."delayReason",(SELECT item->>'title' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.checklist)='array' THEN o.checklist ELSE '[]'::jsonb END) item WHERE (item->>'required')::boolean AND NOT (item->>'done')::boolean LIMIT 1)) AS blocker,
      COALESCE((SELECT ph."dueDate" FROM project_phases ph WHERE ph."projectId"=p.id AND NOT ph."isArchived" AND ph.status<>'COMPLETED' AND ph."dueDate" IS NOT NULL ORDER BY ph."dueDate" LIMIT 1),p.deadline) AS "nextDeadline",
      p.currency,p."contractType",p.duration,p."ownerId",p."createdAt",p."updatedAt",
      jsonb_build_object('id',c.id,'name',c.name,'companyName',c."companyName") AS client,
      CASE WHEN owner.id IS NULL THEN NULL ELSE jsonb_build_object('id',owner.id,'name',owner.name,'email',owner.email,'avatarUrl',owner."avatarUrl") END AS owner,
      team.members,team."memberCount",work."taskCount",work."taskCompleted",phases."phaseCount",phases."phaseProgress"
    FROM projects p JOIN clients c ON c.id=p."clientId" LEFT JOIN users owner ON owner.id=p."ownerId" LEFT JOIN project_onboardings o ON o."projectId"=p.id
    LEFT JOIN LATERAL (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id',m.id,'projectId',p.id,'userId',m."userId",'role',m.role,'createdAt',m."createdAt",'user',jsonb_build_object('id',m."userId",'name',m.name,'email',m.email,'avatarUrl',m."avatarUrl",'role',m."userRole")) ORDER BY m."createdAt",m.id),'[]'::jsonb) AS members,COALESCE(MAX(m.total),0)::int AS "memberCount"
      FROM (SELECT pm.id,pm."userId",pm.role,pm."createdAt",u.name,u.email,u."avatarUrl",u.role AS "userRole",COUNT(*) OVER() AS total FROM project_members pm JOIN users u ON u.id=pm."userId" WHERE pm."projectId"=p.id ORDER BY pm."createdAt",pm.id LIMIT 4) m
    ) team ON true
    LEFT JOIN LATERAL (SELECT COUNT(*)::int AS "taskCount",COUNT(*) FILTER(WHERE t.status='COMPLETED')::int AS "taskCompleted" FROM tasks t WHERE t."projectId"=p.id AND NOT t."isArchived" AND t.status<>'CANCELLED') work ON true
    LEFT JOIN LATERAL (SELECT COUNT(*)::int AS "phaseCount",AVG(ph.progress)::float8 AS "phaseProgress" FROM project_phases ph WHERE ph."projectId"=p.id AND NOT ph."isArchived") phases ON true
    WHERE ${Prisma.join(filters,' AND ')} ORDER BY p."updatedAt" DESC,p.id DESC LIMIT ${limit} OFFSET ${skip}
  `);
  return rows.map(p=>{
    const taskProgress=p.taskCount?Math.round(p.taskCompleted*100/p.taskCount):0;
    const progress=p.phaseCount?Math.round(p.phaseProgress||0):taskProgress;
    return {id:p.id,blocker:p.blocker,nextDeadline:p.nextDeadline?.toISOString()||null,clientId:p.clientId,client:p.client,name:p.name,description:p.description,serviceType:p.serviceType,status:p.status,priority:p.priority,startDate:p.startDate?.toISOString()||null,deadline:p.deadline?.toISOString()||null,completedAt:p.completedAt?.toISOString()||null,contractValue:user.role==='CO_FOUNDER'&&p.contractValue?Number(p.contractValue):undefined,currency:p.currency,contractType:p.contractType,duration:p.duration,ownerId:p.ownerId,owner:p.owner,members:p.members.map(m=>({...m,createdAt:new Date(m.createdAt).toISOString()})),notes:null,progressPercentage:progress,overallProgress:progress,taskCompletionPercentage:taskProgress,createdAt:p.createdAt.toISOString(),updatedAt:p.updatedAt.toISOString(),_count:{tasks:p.taskCount,members:p.memberCount,phases:p.phaseCount}};
  });
}
