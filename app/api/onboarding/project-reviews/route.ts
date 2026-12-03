import {NextResponse} from 'next/server';
import {requireCoFounder} from '@/lib/permissions';
import {workflowActor} from '@/lib/services/project-workflow.service';
import {prisma} from '@/lib/db/prisma';
import {checklistSchema} from '@/lib/workflows/project-readiness';
import {handleApiError} from '@/lib/errors';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{const actor=await requireCoFounder(undefined,request);const data=await prisma.$transaction(async tx=>{await workflowActor(tx,actor.id,true);const projects=await tx.project.findMany({where:{isArchived:false,status:{notIn:['COMPLETED','CANCELLED']},onboardingWorkflow:{isNot:null}},orderBy:{updatedAt:'desc'},take:50,select:{id:true,name:true,owner:{select:{name:true}},onboardingWorkflow:{select:{checklist:true,clientSubmission:true}}}});return projects.map(project=>{const checklist=checklistSchema.parse(project.onboardingWorkflow!.checklist).filter(item=>item.required);const submission=project.onboardingWorkflow!.clientSubmission;const received=Boolean(submission&&typeof submission==='object'&&!Array.isArray(submission)&&typeof submission.submittedAt==='string');return {id:project.id,name:project.name,owner:project.owner?.name||null,received,required:checklist.length,verified:checklist.filter(item=>item.done).length}})});return NextResponse.json({success:true,data},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return handleApiError(error);}}
