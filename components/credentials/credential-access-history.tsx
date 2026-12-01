'use client';
import * as React from 'react';
export function CredentialAccessHistory({id}:{id:string}){
 const [history,setHistory]=React.useState<any[]>([]),[error,setError]=React.useState(false),[retry,setRetry]=React.useState(0);
 React.useEffect(()=>{const c=new AbortController();setError(false);fetch(`/api/credentials/${id}/history`,{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error();setHistory(j.data)}).catch(()=>{if(!c.signal.aborted)setError(true)});return()=>c.abort()},[id,retry]);
 return <details className="space-y-2 rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-medium">Access history</summary>{error?<p>History unavailable. <button className="underline" onClick={()=>setRetry(x=>x+1)}>Retry</button></p>:<ul className="space-y-1">{history.map(h=><li key={h.id}>{new Date(h.createdAt).toLocaleString()} · {h.user.name} · {(h.metadata?.operation||h.action).replaceAll('_',' ').toLowerCase()}</li>)}</ul>}</details>
}
