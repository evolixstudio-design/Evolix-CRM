'use client';
import {usePathname,useRouter,useSearchParams} from 'next/navigation';

/** Keep linked drawers responsive to same-page navigation and browser Back. */
export function useRecordLink(parameter:string){
 const search=useSearchParams(),path=usePathname(),router=useRouter();
 const id=search.get(parameter)||search.get('selected');
 const clear=()=>{const next=new URLSearchParams(search.toString());next.delete(parameter);next.delete('selected');router.replace(path+(next.size?'?'+next.toString():''),{scroll:false})};
 return {id,clear};
}
