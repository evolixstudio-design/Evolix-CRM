import { Prisma } from '@prisma/client';
import { AppError } from '@/lib/errors';
export async function requireEmailSender(tx:Prisma.TransactionClient,userId:string,founderOnly=false){
 const user=await tx.user.findUnique({where:{id:userId},select:{id:true,isActive:true,role:true}});
 if(!user?.isActive)throw AppError.unauthorized('Sign in with an active account.');
 if(user.role==='CO_FOUNDER')return user;
 const grant=founderOnly?null:await tx.emailSendGrant.findUnique({where:{userId}});
 if(!grant||grant.expiresAt&&grant.expiresAt<=new Date())throw AppError.forbidden('Ask a founder for individual email access.');
 return user;
}
export function emailHtml(text:string){return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').split('\n').map(line=>`<p>${line||'&nbsp;'}</p>`).join('')}
