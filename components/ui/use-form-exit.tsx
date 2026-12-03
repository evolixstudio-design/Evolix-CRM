'use client';
import * as React from 'react';
import {createPortal} from 'react-dom';
import {Button} from './button';
import {useDialogFocus} from './use-dialog-focus';
import {useRouter} from 'next/navigation';
/** Track only the edited form element, never field values or secrets. */
export function useFormExit(isOpen:boolean,onClose:()=>void){
 const router=useRouter(),destination=React.useRef<string|null>(null);
 const [dirty,setDirty]=React.useState(false),[confirming,setConfirming]=React.useState(false);
 const form=React.useRef<HTMLFormElement|null>(null);
 React.useEffect(()=>{if(!isOpen){setDirty(false);setConfirming(false);form.current=null;destination.current=null}},[isOpen]);
 React.useEffect(()=>{if(!isOpen||!dirty)return;const navigate=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!form.current?.isConnected)return;const link=event.target instanceof Element?event.target.closest('a'):null;if(!link||link.target==='_blank'||link.hasAttribute('download'))return;const target=new URL(link.href,location.href);if(target.origin!==location.origin||target.pathname===location.pathname&&target.search===location.search)return;event.preventDefault();event.stopPropagation();destination.current=target.pathname+target.search+target.hash;setConfirming(true)};document.addEventListener('click',navigate,true);return()=>document.removeEventListener('click',navigate,true)},[isOpen,dirty]);
 React.useEffect(()=>{if(!isOpen||!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[isOpen,dirty]);
 React.useEffect(()=>{if(!isOpen)return;const saved=(event:Event)=>{if(event.target===form.current)setDirty(false)};window.addEventListener('evolix:form-saved',saved);return()=>window.removeEventListener('evolix:form-saved',saved)},[isOpen]);
 const track=(event:React.FormEvent<HTMLElement>)=>{const target=event.target;if(target instanceof HTMLElement){const owner=target.closest('form');if(owner){form.current=owner;setDirty(true)}}};
 const requestClose=()=>{if(dirty&&form.current?.isConnected)setConfirming(true);else onClose()};
 const dialog=confirming?<FormExitDialog onContinue={()=>{destination.current=null;setConfirming(false)}} onDiscard={()=>{const target=destination.current;destination.current=null;setDirty(false);setConfirming(false);onClose();if(target)router.push(target)}} onSave={()=>{destination.current=null;setConfirming(false);const active=form.current;if(active?.checkValidity())active.requestSubmit();else active?.reportValidity()}}/>:null;
 return {track,requestClose,dialog};
}
function FormExitDialog({onContinue,onDiscard,onSave}:{onContinue:()=>void;onDiscard:()=>void;onSave:()=>void}){
 const ref=useDialogFocus(true,onContinue);
 return createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-stone-950/60 p-4"><div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="unsaved-form-title" tabIndex={-1} className="w-full max-w-md space-y-4 rounded-2xl border bg-white p-6 text-stone-900 shadow-xl"><h2 id="unsaved-form-title" className="text-lg font-semibold">Keep your unsaved changes?</h2><p className="text-sm">Save uses this form’s existing action. If saving fails, your input stays available.</p><div className="flex flex-wrap gap-2"><Button onClick={onSave}>Save</Button><Button variant="outline" onClick={onDiscard}>Discard changes</Button><Button variant="outline" onClick={onContinue}>Continue editing</Button></div></div></div>,document.body);
}
