import {NextResponse} from 'next/server';
import {prisma} from '@/lib/db/prisma';
import {evaluatePendingCutoffsAndSafeguards,getCurrentShiftDate} from '@/lib/services/attendance.service';
import {handleApiError} from '@/lib/errors';

export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=45;

export async function GET(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret)return NextResponse.json({success:false,error:{message:'Attendance schedule is not configured.'}},{status:503});
 if(request.headers.get('authorization')!==`Bearer ${secret}`)return NextResponse.json({success:false,error:{message:'Unauthorized schedule request.'}},{status:401});
 try{
  const now=new Date(),shift=getCurrentShiftDate(now);
  const users=await prisma.attendance.findMany({where:{checkOut:null,checkIn:{not:null},date:{gte:new Date(shift.getTime()-86400000)},currentState:{not:'EXCEPTION_REQUIRES_REVIEW'}},distinct:['userId'],select:{userId:true}});
  for(const {userId} of users)await evaluatePendingCutoffsAndSafeguards(now,userId);
  return NextResponse.json({success:true,data:{checkedUsers:users.length,checkedAt:now.toISOString()}},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return handleApiError(error)}
}
