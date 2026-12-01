'use client';
import * as React from 'react';

export function useDialogFocus(isOpen:boolean,onClose:()=>void){
  const dialog=React.useRef<HTMLDivElement>(null),close=React.useRef(onClose);
  React.useEffect(()=>{close.current=onClose},[onClose]);
  React.useEffect(()=>{
    if(!isOpen)return;
    const previous=document.activeElement as HTMLElement|null;
    const focusable=()=>Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')||[]).filter(element=>element.getClientRects().length>0);
    (focusable()[0]||dialog.current)?.focus();
    const handle=(event:KeyboardEvent)=>{
      if((document.activeElement as Element|null)?.closest('[role="dialog"]')!==dialog.current)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current();return}
      if(event.key!=='Tab')return;
      const elements=focusable(),first=elements[0],last=elements[elements.length-1];
      if(!first){event.preventDefault();dialog.current?.focus()}
      else if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){event.preventDefault();last.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    };
    document.addEventListener('keydown',handle);
    return()=>{document.removeEventListener('keydown',handle);if(previous?.isConnected)previous.focus()};
  },[isOpen]);
  return dialog;
}
