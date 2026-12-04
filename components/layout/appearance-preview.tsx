"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

const key = 'evolix-appearance-preview';

/** Local/staging-only review control; the server gate keeps it out of production. */
export function AppearancePreview() {
  const [glass, setGlass] = useState(false);
  useEffect(() => {
    try { setGlass(localStorage.getItem(key) === 'glass'); } catch { /* Storage may be disabled. */ }
    return () => { delete document.documentElement.dataset.workspaceAppearance; };
  }, []);
  useEffect(() => {
    if (glass) document.documentElement.dataset.workspaceAppearance = 'glass';
    else delete document.documentElement.dataset.workspaceAppearance;
  }, [glass]);

  function select(enabled: boolean) {
    setGlass(enabled);
    try { localStorage.setItem(key, enabled ? 'glass' : 'original'); } catch { /* Preview still works without persistence. */ }
  }
  return <section aria-label="Appearance preview" className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-300 bg-white p-3 text-stone-900 sm:mx-6 lg:mx-8 dark:border-stone-600 dark:bg-stone-900 dark:text-stone-100">
    <div><p className="text-xs font-semibold">Appearance preview · local / staging</p><p className="mt-1 text-xs text-stone-600 dark:text-stone-400">Choose a surface style. Your navigation, colours and workflows stay the same.</p></div>
    <div className="flex gap-2"><Button size="sm" variant={!glass ? 'primary' : 'outline'} aria-pressed={!glass} onClick={() => select(false)}>Original surfaces</Button><Button size="sm" variant={glass ? 'primary' : 'outline'} aria-pressed={glass} onClick={() => select(true)}>Frosted surfaces</Button></div>
  </section>;
}
