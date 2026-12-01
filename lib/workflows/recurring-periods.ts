import {Prisma} from '@prisma/client';

export function recurringPeriods(start:Date,durationMonths:number,frequency:'MONTHLY'|'QUARTERLY'|'ANNUALLY',monthlyAmount:Prisma.Decimal) {
  const boundary=(offset:number)=>{
    const date=new Date(start);date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+offset);
    const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
    date.setUTCDate(Math.min(start.getUTCDate(),last));return date;
  };
  const step=frequency==='QUARTERLY'?3:frequency==='ANNUALLY'?12:1;
  return {endDate:boundary(durationMonths),periods:Array.from({length:Math.ceil(durationMonths/step)},(_,index)=>{
    const elapsed=index*step,months=Math.min(step,durationMonths-elapsed),periodStartDate=boundary(elapsed);
    return {periodNumber:index+1,periodStartDate,periodEndDate:new Date(boundary(elapsed+months).getTime()-1),dueDate:periodStartDate,amount:monthlyAmount.mul(months).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_EVEN),status:'PENDING'};
  })};
}
