'use client';

import * as React from 'react';
import { Button } from './button';
import { LookupItem, LookupKind, LookupResult } from '@/lib/validation/lookup';

export function LookupSelect({ kind, label, value, onChange, clientId, projectId, initialLabel, optional = true }: {
  kind: LookupKind; label: string; value: string; onChange: (id: string, item?: LookupItem) => void; clientId?: string; projectId?:string; initialLabel?: string; optional?: boolean;
}) {
  const id = React.useId();
  const [search, setSearch] = React.useState('');
  const [items, setItems] = React.useState<LookupItem[]>([]);
  const [next, setNext] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [retry, setRetry] = React.useState(0);
  const [selected, setSelected] = React.useState<LookupItem | undefined>(value ? { id: value, label: initialLabel || 'Current selection' } : undefined);
  const request = React.useRef<AbortController | null>(null);
  const generation = React.useRef(0);
  const load = React.useCallback(async (cursor?: string) => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const current = ++generation.current; setBusy(true); setError(false);
    try {
      const query = new URLSearchParams({ kind, search, ...(clientId ? { clientId } : {}), ...(projectId ? {projectId}:{}), ...(cursor ? { cursor } : {}) });
      const response = await fetch('/api/lookups?' + query, { signal: controller.signal, cache: 'no-store' });
      const json: { success: boolean; data: LookupResult } = await response.json();
      if (!response.ok || !json.success || !Array.isArray(json.data?.items)) throw new Error('Lookup failed');
      if (current === generation.current) { setItems(previous => cursor ? [...previous, ...json.data.items] : json.data.items); setNext(json.data.nextCursor); }
    } catch (failure) { if (!controller.signal.aborted && current === generation.current) setError(true); }
    finally { if (current === generation.current) setBusy(false); }
  }, [kind, search, clientId, projectId]);
  React.useEffect(() => { const timer = setTimeout(() => void load(), 250); return () => { clearTimeout(timer); request.current?.abort(); }; }, [load, retry]);
  const currentSelection = selected?.id === value ? selected : { id: value, label: initialLabel || 'Current selection' };
  const choices = value && !items.some(item => item.id === value) ? [currentSelection, ...items] : items;
  return <div className="space-y-1.5">
    <label htmlFor={id} className="block text-xs font-medium">{label}</label>
    <input aria-label={`Search ${label.toLowerCase()}`} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={`Search ${label.toLowerCase()}`} className="w-full rounded-lg border border-stone-200 bg-transparent px-3 py-2 text-sm dark:border-stone-700" />
    <select id={id} value={value} required={!optional} aria-busy={busy} onChange={event => { const item = choices.find(choice => choice.id === event.target.value); setSelected(item); onChange(event.target.value, item); }} className="w-full rounded-lg border border-stone-200 bg-transparent px-3 py-2 text-sm dark:border-stone-700">
      <option value="">{optional ? 'None selected' : 'Choose an option'}</option>
      {choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
    {busy && <p role="status" className="text-xs text-stone-500">Loading options…</p>}
    {error && <p role="alert" className="text-xs text-red-700">Could not load options. <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
    {!busy && !error && !items.length && <p className="text-xs text-stone-500">No matches. Try another search.</p>}
    {next && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void load(next)}>More options</Button>}
  </div>;
}

export function LookupMultiSelect({ kind, label, values, onChange, initial = [] }: {
  kind: LookupKind; label: string; values: string[]; onChange: (ids: string[]) => void; initial?: LookupItem[];
}) {
  const [known, setKnown] = React.useState<LookupItem[]>(initial);
  return <div className="space-y-2"><LookupSelect kind={kind} label={label} value="" onChange={(id, item) => {
    if (id && !values.includes(id)) onChange([...values, id]); if (item) setKnown(previous => [...previous.filter(value => value.id !== id), item]);
  }} /><ul className="flex flex-wrap gap-2">{values.map(id => <li key={id} className="flex items-center gap-2 rounded-lg border px-2 py-1 text-xs"><span>{known.find(item => item.id === id)?.label || 'Linked record'}</span><button type="button" aria-label={`Remove ${known.find(item => item.id === id)?.label || 'linked record'}`} onClick={() => onChange(values.filter(value => value !== id))}>×</button></li>)}</ul></div>;
}
