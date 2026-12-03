import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {writeFileSync} from 'node:fs';
import {prisma} from '../lib/db/prisma';
import {assertLocalPacketDatabase} from './crm-v1-local-test-guard';
import {setOwnProfilePhoto,removeOwnProfilePhoto,getProfilePhotoContent} from '../lib/services/profile-photo.service';
import {safeLoginRedirect} from '../lib/auth/safe-login-redirect';

async function main(){
 await assertLocalPacketDatabase();
 const users=await Promise.all((['CO_FOUNDER','EMPLOYEE','INTERN'] as const).map(role=>prisma.user.create({data:{name:'Fictional photo '+role,email:`photo-${randomUUID()}@example.invalid`,role,passwordHash:'unusable-photo-fixture'}})));
 const [founder,employee,intern]=users;const version=(url:string)=>new URL(url,'http://127.0.0.1').searchParams.get('v');
 const input=await sharp({create:{width:48,height:64,channels:3,background:'#c2410c'}}).withMetadata({orientation:6}).png().toBuffer();
 const image='data:image/png;base64,'+input.toString('base64');
 writeFileSync('../Temp/profile-photo-fictional.png',input);
 writeFileSync('../Temp/profile-photo-fictional.jpg',await sharp(input).jpeg().toBuffer());writeFileSync('../Temp/profile-photo-fictional.webp',await sharp(input).webp().toBuffer());
 try{
  const a=await setOwnProfilePhoto(founder.id,{image}),b=await setOwnProfilePhoto(employee.id,{image});assert.ok(a.avatarUrl.startsWith('/api/profile/photos/'+founder.id));assert.ok(b.avatarUrl.length<120);
  const bytes=await getProfilePhotoContent(employee.id,founder.id,version(a.avatarUrl));const meta=await sharp(bytes).metadata();assert.equal(meta.width,256);assert.equal(meta.height,256);assert.equal(meta.exif,undefined);assert.equal(meta.orientation,undefined);
  assert.equal((await prisma.user.findUniqueOrThrow({where:{id:employee.id}})).avatarUrl,b.avatarUrl);
  await assert.rejects(()=>setOwnProfilePhoto(intern.id,{image}));
  await assert.rejects(()=>setOwnProfilePhoto(founder.id,{image,userId:employee.id}));
  await assert.rejects(()=>setOwnProfilePhoto(founder.id,{image:'https://outside.example.invalid/photo.png'}));
  await assert.rejects(()=>setOwnProfilePhoto(founder.id,{image:'data:image/png;base64,'+Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')}));
  await assert.rejects(()=>setOwnProfilePhoto(founder.id,{image:'data:image/png;base64,'+'A'.repeat(450001)}));
  const large=await sharp({create:{width:1025,height:1025,channels:3,background:'#ffffff'}}).png().toBuffer();await assert.rejects(()=>setOwnProfilePhoto(founder.id,{image:'data:image/png;base64,'+large.toString('base64')}));
  assert.equal((await prisma.user.findUniqueOrThrow({where:{id:founder.id}})).avatarUrl,a.avatarUrl,'Rejected inputs must preserve the current photo');
  await prisma.user.update({where:{id:employee.id},data:{isActive:false}});await assert.rejects(()=>setOwnProfilePhoto(employee.id,{image}));await assert.rejects(()=>getProfilePhotoContent(employee.id,founder.id,version(a.avatarUrl)));await assert.rejects(()=>getProfilePhotoContent(founder.id,employee.id,version(b.avatarUrl)));await prisma.user.update({where:{id:employee.id},data:{isActive:true}});
  const replacements=await Promise.all([setOwnProfilePhoto(founder.id,{image}),setOwnProfilePhoto(founder.id,{image})]);const current=await prisma.user.findUniqueOrThrow({where:{id:founder.id}});assert.ok(replacements.some(item=>item.avatarUrl===current.avatarUrl));assert.equal(await prisma.noteAttachment.count({where:{entityType:'USER',entityId:founder.id,fileName:'evolix-profile-photo.png'}}),1);await assert.rejects(()=>getProfilePhotoContent(employee.id,founder.id,version(a.avatarUrl)));
  await removeOwnProfilePhoto(founder.id);await removeOwnProfilePhoto(founder.id);assert.equal((await prisma.user.findUniqueOrThrow({where:{id:founder.id}})).avatarUrl,null);assert.equal(await prisma.noteAttachment.count({where:{entityType:'USER',entityId:founder.id,fileName:'evolix-profile-photo.png'}}),0);
  const audit=await prisma.activityLog.findMany({where:{userId:{in:users.map(user=>user.id)}}});assert.ok(!JSON.stringify(audit).includes('data:image'));assert.ok(!JSON.stringify(audit).includes(input.toString('base64')));
  const origin='https://crm.example.invalid';for(const callback of [null,'https://outside.example.invalid','//outside.example.invalid','/\\outside.example.invalid','javascript:alert(1)'])assert.equal(safeLoginRedirect(callback,origin),'/dashboard');assert.equal(safeLoginRedirect('/projects?projectId=fixture#delivery',origin),'/projects?projectId=fixture#delivery');
  console.log('PASS founders/employees own photo save/replace/remove and persistence; private current-version read; 256px metadata-stripped PNG; spoofed/remote/oversized/large-pixel images and extra target rejected; inactive/intern writes denied; concurrent replacement leaves one photo; audit contains no image; callback redirects stay on origin.');
 }finally{const ids=users.map(user=>user.id);await prisma.noteAttachment.deleteMany({where:{uploadedById:{in:ids}}});await prisma.activityLog.deleteMany({where:{userId:{in:ids}}});await prisma.user.deleteMany({where:{id:{in:ids}}});}
}
main().catch(error=>{console.error(error.message);process.exitCode=1}).finally(()=>prisma.$disconnect());
