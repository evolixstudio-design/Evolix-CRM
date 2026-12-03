'use client';
import * as React from 'react';
import Image from 'next/image';
import {cn} from '@/lib/utils';

export function UserAvatar({name,avatarUrl,className}:{name:string;avatarUrl?:string|null;className?:string}){
 const [failed,setFailed]=React.useState(false);
 React.useEffect(()=>setFailed(false),[avatarUrl]);
 const photo=avatarUrl?.startsWith('/api/profile/photos/')&&!failed;
 return <span className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-stone-900 text-sm font-semibold text-white',className)} role={photo?undefined:'img'} aria-label={photo?undefined:`${name} initials`}>
  {photo?<Image unoptimized src={avatarUrl!} alt={`${name} profile photo`} width={256} height={256} className="h-full w-full object-cover" loading="lazy" onError={()=>setFailed(true)}/>:name.charAt(0).toUpperCase()||'?'}
 </span>;
}
