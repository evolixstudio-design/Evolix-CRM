import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {workflowActor} from './project-workflow.service';
import {PROFILE_PHOTO_MAX_BYTES,profilePhotoSchema} from '@/lib/validation/profile-photo';

const fileName='evolix-profile-photo.png';
const pngSignature=Buffer.from([137,80,78,71,13,10,26,10]);
const photoUrl=(userId:string,photoId:string)=>`/api/profile/photos/${userId}?v=${photoId}`;
async function photoOwner(actorId:string){
 const actor=await workflowActor(prisma,actorId);
 if(!['CO_FOUNDER','EMPLOYEE'].includes(actor.role))throw AppError.forbidden('Profile photo editing is available to founders and employees.');
 return actor;
}

/** Decode and re-encode bounded image bytes; no filename, URL fetch or image metadata is retained. */
export async function setOwnProfilePhoto(actorId:string,raw:unknown){
 await photoOwner(actorId);
 const parsed=profilePhotoSchema.safeParse(raw);
 if(!parsed.success)throw AppError.unprocessableEntity('Choose a readable photo using the profile photo form.');
 const encoded=parsed.data.image.slice('data:image/png;base64,'.length),input=Buffer.from(encoded,'base64');
 if(input.length>PROFILE_PHOTO_MAX_BYTES||input.toString('base64')!==encoded||!input.subarray(0,8).equals(pngSignature))throw AppError.unprocessableEntity('The photo is invalid or too large. Choose another image.');
 let data:Buffer;
 try{
  const {default:sharp}=await import('sharp');
  const image=sharp(input,{limitInputPixels:1024*1024,failOn:'error'});
  const meta=await image.metadata();
  if(meta.format!=='png'||!meta.width||!meta.height||meta.width>1024||meta.height>1024||(meta.pages||1)>1)throw Error('Unsupported image');
  data=await image.rotate().resize(256,256,{fit:'cover'}).png({compressionLevel:9}).toBuffer();
 }catch{throw AppError.unprocessableEntity('This photo could not be read. Choose a PNG, JPEG or WebP image and retry.');}
 if(data.length>PROFILE_PHOTO_MAX_BYTES)throw AppError.unprocessableEntity('The processed photo is too large. Choose a simpler image.');
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM users WHERE id=${actorId}::uuid FOR UPDATE`;
  const actor=await workflowActor(tx,actorId);if(!['CO_FOUNDER','EMPLOYEE'].includes(actor.role))throw AppError.forbidden('Your profile permissions changed. Refresh and retry.');
  await tx.noteAttachment.deleteMany({where:{entityType:'USER',entityId:actorId,uploadedById:actorId,fileName}});
  const id=randomUUID(),avatarUrl=photoUrl(actorId,id);
  await tx.noteAttachment.create({data:{id,entityType:'USER',entityId:actorId,uploadedById:actorId,fileName,fileType:'image/png',fileSize:data.length,fileUrl:'data:image/png;base64,'+data.toString('base64')}});
  await tx.user.update({where:{id:actorId},data:{avatarUrl}});
  await tx.activityLog.create({data:{userId:actorId,entityType:'USER',entityId:actorId,action:'USER_UPDATED',metadata:{operation:'PROFILE_PHOTO_SET',photoId:id,bytes:data.length}}});
  return {avatarUrl};
 },{timeout:15000});
}

export async function removeOwnProfilePhoto(actorId:string){
 await photoOwner(actorId);
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM users WHERE id=${actorId}::uuid FOR UPDATE`;
  const actor=await workflowActor(tx,actorId);if(!['CO_FOUNDER','EMPLOYEE'].includes(actor.role))throw AppError.forbidden('Your profile permissions changed. Refresh and retry.');
  await tx.noteAttachment.deleteMany({where:{entityType:'USER',entityId:actorId,uploadedById:actorId,fileName}});
  await tx.user.update({where:{id:actorId},data:{avatarUrl:null}});
  await tx.activityLog.create({data:{userId:actorId,entityType:'USER',entityId:actorId,action:'USER_UPDATED',metadata:{operation:'PROFILE_PHOTO_REMOVED'}}});
  return {avatarUrl:null};
 },{timeout:15000});
}

export async function getProfilePhotoContent(viewerId:string,userId:string,version:unknown){
 await workflowActor(prisma,viewerId);
 const id=z.string().uuid().safeParse(userId),photo=z.string().uuid().safeParse(version);
 if(!id.success||!photo.success)throw AppError.notFound('Profile photo not available.');
 const stored=await prisma.noteAttachment.findFirst({where:{id:photo.data,entityType:'USER',entityId:id.data,uploadedById:id.data,uploadedBy:{isActive:true,avatarUrl:photoUrl(id.data,photo.data)},fileName,fileType:'image/png',isArchived:false},select:{fileUrl:true}});
 if(!stored||!stored.fileUrl.startsWith('data:image/png;base64,')||stored.fileUrl.length>440000)throw AppError.notFound('Profile photo not available.');
 return Buffer.from(stored.fileUrl.slice('data:image/png;base64,'.length),'base64');
}
