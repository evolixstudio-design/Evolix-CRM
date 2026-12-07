"use client";

import * as React from 'react';

const plainNumber = (value: number) => String(value);

/** Display-only animation. The original value and formatter always supply the final text. */
export function CountUpValue({ value, format = plainNumber, missing = '—' }: {
  value: number | null | undefined;
  format?: (value: number) => string;
  missing?: string;
}) {
  const available = typeof value === 'number' && Number.isFinite(value);
  const finalText = available ? format(value) : missing;
  const visual = React.useRef<HTMLSpanElement>(null);
  const animated = React.useRef(false);

  React.useEffect(() => {
    const element = visual.current;
    if (!element) return;
    if (typeof value !== 'number' || !Number.isFinite(value)) { element.textContent = missing; return; }
    const final = format(value);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const finish = () => { cancelAnimationFrame(frame); element.textContent = final; };
    const start = () => {
      if (animated.current || motion.matches || document.visibilityState !== 'visible' || value === 0) {
        animated.current = true; finish(); return;
      }
      animated.current = true;
      const began = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - began) / 2000);
        if (progress === 1) { finish(); return; }
        const current = value * ((1 - Math.cos(Math.PI * progress)) / 2);
        element.textContent = format(Number.isInteger(value) ? Math.round(current) : Number(current.toFixed(2)));
        frame = requestAnimationFrame(tick);
      };
      element.textContent = format(0);
      frame = requestAnimationFrame(tick);
    };
    const onMotion = () => { if (motion.matches) finish(); };
    const onVisibility = () => { if (document.visibilityState !== 'visible') finish(); };
    if (document.documentElement.hasAttribute('data-login-reveal')) window.addEventListener('evolix:login-reveal-finished', start, {once: true});
    else start();
    motion.addEventListener('change', onMotion);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('evolix:login-reveal-finished', start); motion.removeEventListener('change', onMotion); document.removeEventListener('visibilitychange', onVisibility); };

  }, [value, format, missing]);

  return <span data-kpi-value className="relative inline-block whitespace-nowrap align-baseline tabular-nums" aria-live="off">
    <span aria-hidden="true" className="invisible">{finalText}</span>
    <span ref={visual} aria-hidden="true" className="absolute inset-0">{available ? format(0) : missing}</span>
    <span className="sr-only">{finalText}</span>
  </span>;
}
