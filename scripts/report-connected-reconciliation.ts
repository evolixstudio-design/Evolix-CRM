import {writeFileSync} from 'node:fs';
import {resolve,isAbsolute} from 'node:path';
import {prisma} from '../lib/db/prisma';

async function main(){
  const output=process.env.CONNECTED_RECONCILIATION_OUTPUT;
  if(!output||!isAbsolute(output)||!resolve(output).toLowerCase().startsWith('d:\\codex output\\'))throw new Error('Choose an absolute report path inside D:/Codex Output/.');
  const report=await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const [legacyProjects,unlinkedConversions,sites,missingLeadEmail,unconfiguredSalaries]=await Promise.all([
      tx.project.findMany({where:{isArchived:false,status:{notIn:['COMPLETED','CANCELLED']},onboardingWorkflow:null},select:{id:true,clientId:true,status:true}}),
      tx.quotation.findMany({where:{isArchived:false,status:'CONVERTED',convertedProjectId:null},select:{id:true,clientId:true}}),
      tx.site.findMany({where:{isArchived:false,projectId:{not:null}},select:{id:true,clientId:true,projectId:true,project:{select:{clientId:true}}}}),
      tx.lead.count({where:{isArchived:false,OR:[{email:null},{email:''}]}}),
      tx.employeeSalarySetting.findMany({where:{OR:[{salaryProration:'UNCONFIGURED'},{deductionProration:'UNCONFIGURED'},{employmentStartDate:null}]},select:{id:true,userId:true}})
    ]);
    return {generatedAt:new Date().toISOString(),mode:'READ_ONLY',changesApplied:0,ownerReviewRequired:true,
      legacyProjects:{reason:'Review the original agreement and receipts; initialise through the project workflow form.',records:legacyProjects},
      unlinkedConversions:{reason:'Match against source evidence before linking an existing project. Do not convert again or guess.',records:unlinkedConversions},
      mismatchedSites:{reason:'Review the intended business and project before editing site relationships.',records:sites.filter(site=>site.clientId&&site.project&&site.clientId!==site.project.clientId).map(({project,...site})=>site)},
      leadsWithoutEmail:{count:missingLeadEmail,reason:'Valid phone-only leads may remain. Add a verified email when email outreach is needed.'},
      unconfiguredSalaries:{reason:'Configure and approve employment, calendar and deduction/proration rules before finalizing payroll.',records:unconfiguredSalaries},
      notInferred:['Missing emails','Historical receipts','Client identity merges','Approvals','Attendance punches','Work calendar or deduction rules']};
  },{timeout:30000});
  writeFileSync(output,JSON.stringify(report,null,2));console.log('Read-only relationship reconciliation report saved. No records changed.');
}
main().catch(()=>{console.error('Reconciliation reporting failed. Check the guarded database connection and report path.');process.exitCode=1}).finally(()=>prisma.$disconnect());
