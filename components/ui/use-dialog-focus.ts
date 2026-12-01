'use client';
import * as React from 'react';
const openDialogs: HTMLDivElement[]=[];

export function useDialogFocus(isOpen:boolean,onClose:()=>void){
  const dialog=React.useRef<HTMLDivElement>(null),close=React.useRef(onClose);
  React.useEffect(()=>{close.current=onClose},[onClose]);
  React.useEffect(()=>{
    if(!isOpen)return;
    const previous=document.activeElement as HTMLElement|null;
    const current=dialog.current;if(!current)return;
    openDialogs.push(current);
    const focusable=()=>Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')||[]).filter(element=>element.getClientRects().length>0);
    (focusable()[0]||dialog.current)?.focus();
    const handle=(event:KeyboardEvent)=>{
      if(openDialogs.at(-1)!==current)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current();return}
      if(event.key!=='Tab')return;
      const elements=focusable(),first=elements[0],last=elements[elements.length-1];
      if(!first){event.preventDefault();dialog.current?.focus()}
      else if(!current.contains(document.activeElement)){event.preventDefault();first.focus()}
      else if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog.current)){event.preventDefault();last.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    };
    document.addEventListener('keydown',handle);
    return()=>{document.removeEventListener('keydown',handle);const index=openDialogs.lastIndexOf(current);if(index>=0)openDialogs.splice(index,1);if(previous?.isConnected)previous.focus()};
  },[isOpen]);
  return dialog;
}
