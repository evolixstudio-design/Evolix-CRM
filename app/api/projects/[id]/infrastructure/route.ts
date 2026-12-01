import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {requireAuth} from '@/lib/permissions';
import {workflowActor} from '@/lib/services/project-workflow.service';
import {handleApiError,AppError} from '@/lib/errors';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){try{const actor=await requireAuth(undefined,request);const id=z.string().uuid().parse((await params).id);const data=await prisma.$transaction(async tx=>{
 const fresh=await workflowActor(tx,actor.id);const project=await tx.project.findFirst({where:{id,isArchived:false,...(fresh.role==='CO_FOUNDER'?{}:{OR:[{ownerId:actor.id},{members:{some:{userId:actor.id}}}]})},select:{id:true,clientId:true,infrastructureNotApplicable:true}});if(!project)throw AppError.notFound('Assigned project not found.');
 const sites=await tx.site.findMany({
  where:{projectId:id,isArchived:false},take:100,
  select:{
   id:true,name:true,primaryUrl:true,
   environments:{select:{id:true,name:true}},
   domainLinks:{select:{domain:{select:{id:true,domainName:true,expiresAt:true,renewalResponsibility:true}}}},
   components:{orderBy:{type:'asc'},include:{
    responsibleOwner:{select:{name:true}},environment:{select:{name:true}},
    linkedCredential:{select:{
     id:true,accountTitle:true,accountOwner:true,loginUsernameOrEmail:true,isArchived:true,
     authorizedUsers:{where:{userId:actor.id,OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},select:{id:true}}
    }}
   }}
  }
 });
 return {projectId:id,clientId:project.clientId,notApplicable:project.infrastructureNotApplicable,canManage:fresh.role==='CO_FOUNDER',sites:sites.map(site=>({...site,components:site.components.map(component=>{const account=component.linkedCredential;const canAccess=fresh.role==='CO_FOUNDER'||fresh.role==='EMPLOYEE'&&Boolean(account?.authorizedUsers.length);return {...component,linkedCredential:account?{id:account.id,accountTitle:account.accountTitle,accountOwner:account.accountOwner,login:canAccess&&!account.isArchived?account.loginUsernameOrEmail:undefined,canAccess:canAccess&&!account.isArchived}:null}})}))};
 },{timeout:20000});return NextResponse.json({success:true,data},{headers:{'Cache-Control':'private, no-store'}})}catch(e){return handleApiError(e)}}
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){try{const actor=await requireAuth(undefined,request);assertSameOrigin(request);const id=z.string().uuid().parse((await params).id);const body=z.object({notApplicable:z.boolean()}).strict().parse(await readBoundedJson(request,1000));await prisma.$transaction(async tx=>{await workflowActor(tx,actor.id,true);const sites=await tx.site.count({where:{projectId:id,isArchived:false}});if(body.notApplicable&&sites)throw AppError.conflict('Review linked infrastructure before marking it not applicable.');await tx.project.update({where:{id},data:{infrastructureNotApplicable:body.notApplicable}});await tx.activityLog.create({data:{userId:actor.id,action:'PROJECT_UPDATED',entityType:'PROJECT',entityId:id,metadata:{operation:'INFRASTRUCTURE_APPLICABILITY',notApplicable:body.notApplicable}}})});return NextResponse.json({success:true})}catch(e){return handleApiError(e)}}
