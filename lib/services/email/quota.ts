import { Prisma } from '@prisma/client';
import { controlledEmailMode,emailDailyLimit } from './policy';
export async function sendingAllowance(tx:Prisma.TransactionClient,now=new Date()){
 const policy=await tx.emailSendingPolicy.findUnique({where:{id:'agency'}});
 const totalLimit=controlledEmailMode()?emailDailyLimit():Math.min(100,policy?.totalDaily??100);
 const marketingLimit=controlledEmailMode()?0:Math.min(30,policy?.marketingRolling??30);
 const day=new Date(now.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})+'T00:00:00+05:30');
 const rolling=new Date(now.getTime()-86400000);
 // Reservations count until explicitly cancelled or definitively rejected. Uncertain submissions retain quota.
 const counted={status:{notIn:['DRAFT','FAILED'] as ('DRAFT'|'FAILED')[]},direction:'OUTBOUND'};
 const [total,marketing,earliest]=await Promise.all([
  tx.emailMessage.count({where:{...counted,reservedAt:{gte:day}}}),
  tx.emailMessage.count({where:{...counted,isMarketing:true,reservedAt:{gt:rolling}}}),
  tx.emailMessage.findFirst({where:{...counted,isMarketing:true,reservedAt:{gt:rolling}},orderBy:{reservedAt:'asc'},select:{reservedAt:true}})
 ]);
 const nextDay=new Date(day.getTime()+86400000);const marketingReset=earliest?.reservedAt?new Date(earliest.reservedAt.getTime()+86400000+1000):now;
 return {totalLimit,marketingLimit,totalUsed:total,marketingUsed:marketing,totalRemaining:Math.max(0,totalLimit-total),marketingRemaining:Math.max(0,marketingLimit-marketing),nextAllowanceAt:new Date(Math.max(total>=totalLimit?nextDay.getTime():0,marketing>=marketingLimit?marketingReset.getTime():0,now.getTime())),providerBatchMaximum:50,dispatchBatch:5};
}
