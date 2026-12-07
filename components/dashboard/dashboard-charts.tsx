"use client";

import * as React from 'react';
import type {DashboardSlice, CoFounderFinancialMetrics} from '@/types/dashboard';
import {BentoCard} from '@/components/ui/bento-card';
import {CountUpValue} from '@/components/ui/count-up-value';
import {formatCurrency} from '@/lib/utils';

const colours = ['#c2410c', '#879875', '#527b96', '#a87e32', '#8a6e99', '#b05d64', '#6e7871', '#9f8c76'];
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase();

function Bars({items, currency = false}: {items: DashboardSlice[]; currency?: boolean}) {
  const maximum = Math.max(0, ...items.map(item => item.value));
  return items.length ? <dl className="space-y-4">{items.map((item, i) => <div key={item.label}>
    <div className="mb-2 flex items-center justify-between gap-3 text-xs"><dt className="capitalize text-stone-600 dark:text-stone-300">{label(item.label)}</dt><dd className="font-semibold"><CountUpValue value={item.value} format={currency ? formatCurrency : undefined}/></dd></div>
    <div className="h-2 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800"><div data-chart-bar className="metric-grow h-full rounded-full" style={{width: `${maximum ? item.value / maximum * 100 : 0}%`, backgroundColor: colours[i % colours.length]}}/></div>
  </div>)}</dl> : <p className="text-sm text-stone-500">No records yet.</p>;
}

export function DashboardCharts({pipeline, tasks, finance}: {pipeline: DashboardSlice[]; tasks: DashboardSlice[]; finance?: CoFounderFinancialMetrics}) {
  const maskId = React.useId();
  const total = tasks.reduce((sum, item) => sum + item.value, 0);
  let offset = 0;
  const segments = tasks.map((item, i) => {
    const fraction = total ? item.value / total * 100 : 0;
    const circle = <circle key={item.label} cx="60" cy="60" r="45" pathLength="100" fill="none" stroke={colours[i % colours.length]} strokeWidth="12" strokeDasharray={`${fraction} ${100 - fraction}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)"/>;
    offset += fraction;
    return circle;
  });
  return <section aria-label="Dashboard charts" className={`grid gap-5 ${finance ? 'xl:grid-cols-3' : 'lg:grid-cols-2'}`}>
    <BentoCard className="justify-start"><h2 className="mb-6 font-semibold">{finance ? 'Lead pipeline' : 'My task pipeline'}</h2><Bars items={pipeline}/></BentoCard>
    {finance && <BentoCard className="justify-start"><h2 className="mb-6 font-semibold">This month · INR</h2><Bars currency items={[{label:'Confirmed receipts', value:finance.monthlyRevenue},{label:'Recorded expenses',value:finance.monthlyExpenses}]}/><p className="mt-4 text-xs text-stone-500">Recorded payments and costs.</p></BentoCard>}
    <BentoCard className="justify-start"><h2 className="mb-5 font-semibold">{finance ? 'Task distribution' : 'My task distribution'}</h2>
      <div className="relative mx-auto mb-5 h-40 w-40"><svg data-chart-donut viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true"><defs><mask id={maskId}><circle cx="60" cy="60" r="45" pathLength="100" fill="none" stroke="white" strokeWidth="14" strokeDasharray="100" transform="rotate(-90 60 60)" className="metric-donut"/></mask></defs><circle cx="60" cy="60" r="45" fill="none" stroke="currentColor" strokeWidth="12" className="text-stone-100 dark:text-stone-800"/><g mask={`url(#${maskId})`}>{segments}</g></svg><div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-semibold"><CountUpValue value={total}/></span><span className="text-xs text-stone-500">tasks</span></div></div>
      <dl aria-label="Task distribution values" className="space-y-2">{tasks.map((item, i) => <div key={item.label} className="flex items-center justify-between gap-2 text-xs"><dt className="flex items-center gap-2 capitalize"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{backgroundColor:colours[i % colours.length]}}/>{label(item.label)}</dt><dd><CountUpValue value={item.value}/></dd></div>)}</dl>{!total && <p className="text-center text-xs text-stone-500">No tasks recorded.</p>}
    </BentoCard>
  </section>;
}
