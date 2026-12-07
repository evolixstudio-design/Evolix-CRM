import * as React from 'react';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {DashboardCharts} from '../components/dashboard/dashboard-charts';
const empty=renderToStaticMarkup(<DashboardCharts pipeline={[]} tasks={[]}/>);
assert.match(empty,/No records yet/);assert.match(empty,/No tasks recorded/);assert.doesNotMatch(empty,/NaN|Infinity/);
const chart=renderToStaticMarkup(<DashboardCharts pipeline={[{label:'NEW',value:3},{label:'WON',value:1}]} tasks={[{label:'ASSIGNED',value:3},{label:'COMPLETED',value:1}]} finance={{revenue:0,expenses:0,profit:0,pendingPayments:0,monthlyRevenue:0,monthlyExpenses:0,monthlyProfit:0}}/>);
assert.match(chart,/stroke-dasharray="75 25"/);assert.match(chart,/stroke-dasharray="25 75"/);assert.match(chart,/stroke-dashoffset="-75"/);assert.match(chart,/width:0%/);assert.match(chart,/Task distribution values/);assert.doesNotMatch(chart,/NaN|Infinity/);
console.log('PASS: empty/zero charts, exact 75/25 donut segments and offsets, real zero financial bars and accessible final-value legend.');
