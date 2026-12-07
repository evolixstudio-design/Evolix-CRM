"use client";

import * as React from 'react';
import Image from 'next/image';

const revealKey = 'evolix-login-reveal';

/** A decorative, one-use flag; never an authentication or authorization signal. */
export function prepareLoginReveal() {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    sessionStorage.setItem(revealKey, '1');
    return true;
  } catch { return false; }
}

export function LoginReveal() {
  const [active, setActive] = React.useState(false);
  const logo = React.useRef<HTMLDivElement>(null);
  const surface = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    try {
      const pending = sessionStorage.getItem(revealKey) === '1';
      sessionStorage.removeItem(revealKey);
      if (pending && location.pathname !== '/login' && !matchMedia('(prefers-reduced-motion: reduce)').matches) setActive(true);
      else delete document.documentElement.dataset.loginReveal;
    } catch { delete document.documentElement.dataset.loginReveal; }
  }, []);

  React.useLayoutEffect(() => {
    if (!active) return;
    document.documentElement.dataset.loginReveal = 'animating';
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-brand-target]')).find(el => el.getBoundingClientRect().width > 0);
    const image = logo.current, background = surface.current;
    if (!target || !image || !background || typeof image.animate !== 'function') { delete document.documentElement.dataset.loginReveal; window.dispatchEvent(new Event('evolix:login-reveal-finished')); setActive(false); return; }
    const rect = target.getBoundingClientRect();
    const priorVisibility = target.style.visibility;
    target.style.visibility = 'hidden';
    const dx = rect.left + rect.width / 2 - innerWidth / 2;
    const dy = rect.top + rect.height / 2 - innerHeight / 2;
    const move = image.animate([
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0 },
      { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 1, offset: .16 },
      { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 1, offset: .28 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${rect.width / 160})`, opacity: 1 },
    ], { duration: 1500, easing: 'ease-in-out', fill: 'forwards' });
    const fade = background.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 900, duration: 600, fill: 'forwards' });
    let ended = false;
    const restore = () => { target.style.visibility = priorVisibility; delete document.documentElement.dataset.loginReveal; window.dispatchEvent(new Event('evolix:login-reveal-finished')); };
    const finish = () => { if (ended) return; ended = true; restore(); setActive(false); };
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => { if (motion.matches) finish(); };
    window.addEventListener('resize', finish);
    motion.addEventListener('change', onMotion);
    void move.finished.then(finish, finish);
    return () => { ended = true; restore(); move.cancel(); fade.cancel(); window.removeEventListener('resize', finish); motion.removeEventListener('change', onMotion); };
  }, [active]);

  return active ? <div data-login-animation aria-hidden="true" className="fixed inset-0 z-[100]">
    <div ref={surface} className="absolute inset-0 bg-[#faf9f5] dark:bg-[#0c0a09]" />
    <div ref={logo} className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl"><Image src="/logo.jpg" alt="" width={160} height={160} unoptimized priority /></div>
  </div> : null;
}
