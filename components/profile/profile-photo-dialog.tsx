'use client';
import * as React from 'react';
import Image from 'next/image';
import {createPortal} from 'react-dom';
import {Modal} from '@/components/ui/modal';
import {Button} from '@/components/ui/button';
import {UserAvatar} from '@/components/ui/user-avatar';
import type {AuthUser} from '@/types';

async function preparePhoto(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a PNG, JPEG or WebP photo under 8 MB.');
 const image=await createImageBitmap(file);
 try{
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
  const context=canvas.getContext('2d');if(!context)throw Error('Photo preparation is not available in this browser.');
  const side=Math.min(image.width,image.height);context.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,256,256);
  return canvas.toDataURL('image/png');
 }finally{image.close()}
}

export function ProfilePhotoDialog({user,avatarUrl,onClose,onSaved}:{user:AuthUser;avatarUrl:string|null;onClose:()=>void;onSaved:(url:string|null)=>void}){
 const [preview,setPreview]=React.useState<string|null>(null),[error,setError]=React.useState(''),[notice,setNotice]=React.useState(''),[busy,setBusy]=React.useState(false);
 const form=React.useRef<HTMLFormElement>(null),generation=React.useRef(0);const fileId=React.useId();
 React.useEffect(()=>()=>{generation.current++},[]);
 async function choose(file?:File){if(!file)return;const version=++generation.current;setPreview(null);setError('');setNotice('');setBusy(true);try{const image=await preparePhoto(file);if(version===generation.current)setPreview(image)}catch(cause){if(version===generation.current){setError(cause instanceof Error?cause.message:'This photo could not be read. Try another image.');form.current?.dispatchEvent(new Event('evolix:form-saved',{bubbles:true}))}}finally{if(version===generation.current)setBusy(false)}}
 async function save(remove=false){setError('');setNotice('');setBusy(true);try{
  const response=await fetch('/api/profile/photo',{method:remove?'DELETE':'POST',headers:{'Content-Type':'application/json'},...(remove?{}:{body:JSON.stringify({image:preview})})});
  const result=await response.json();if(!response.ok||!result.success)throw Error(result.error?.message||'The photo change was not confirmed. Retry with your selected image.');
  onSaved(result.data.avatarUrl);setPreview(null);setNotice(remove?'Profile photo removed.':'Profile photo saved.');form.current?.dispatchEvent(new Event('evolix:form-saved',{bubbles:true}));
 }catch(cause){setError(cause instanceof Error?cause.message:'Could not save your photo. Your selection is retained; retry Save.')}finally{setBusy(false)}}
 if(typeof document==='undefined')return null;
 return createPortal(<Modal isOpen onClose={onClose} title="Your profile photo" description="Your photo appears in your profile menu and team directory.">
  <form ref={form} onSubmit={event=>{event.preventDefault();void save()}} className="space-y-5">
   <div className="flex items-center gap-4">{preview?<Image unoptimized src={preview} alt="Selected profile photo preview" width={256} height={256} className="h-24 w-24 shrink-0 rounded-full object-cover"/>:<UserAvatar name={user.name} avatarUrl={avatarUrl} className="h-24 w-24 text-3xl"/>}<div className="min-w-0"><p className="break-words font-semibold">{user.name}</p><p className="break-all text-sm text-stone-500">{user.email}</p></div></div>
   <div className="space-y-2"><label htmlFor={fileId} className="block text-sm font-medium">Choose profile photo</label><input id={fileId} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event=>void choose(event.target.files?.[0])} className="block w-full min-w-0 rounded-xl border p-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-2"/><p className="text-xs text-stone-500">PNG, JPEG or WebP, up to 8 MB. The square preview is resized before upload. Image metadata is removed.</p></div>
   {busy&&<p role="status" className="text-sm">Preparing or saving your photo…</p>}{error&&<p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-800">{notice}</p>}
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!preview||busy}>Save photo</Button><Button type="button" variant="outline" disabled={!avatarUrl||busy} onClick={()=>void save(true)}>Remove photo</Button><Button type="button" variant="outline" disabled={busy||Boolean(preview)} onClick={onClose}>Done</Button></div>
  </form>
 </Modal>,document.body);
}
