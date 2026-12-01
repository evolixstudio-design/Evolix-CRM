import {z} from 'zod';
import {createHash} from 'node:crypto';
export const calendarDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value},'Use a real calendar date.');
const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const calendarRules=z.object({weekdays:z.array(z.number().int().min(0).max(6)).min(1).max(7).refine(days=>new Set(days).size===days.length),shiftStart:time,shiftEnd:time,deductionMode:z.literal('REVIEWED_DAYS')}).strict().refine(r=>r.shiftStart>='06:00'&&r.shiftEnd<='22:00'&&r.shiftEnd>r.shiftStart,'Regular shifts must fit inside 06:00–22:00. Night overtime remains separate.');
export type CalendarRules=z.infer<typeof calendarRules>;
export const dateValue=(value:string)=>new Date(calendarDate.parse(value)+'T00:00:00Z');
export const istKey=(value:Date)=>new Date(value.getTime()+330*60000).toISOString().slice(0,10);
export const storedDayKey=(value:Date)=>value.toISOString().slice(0,10);
export function shiftMinutes(start:string,end:string){const minutes=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3));return minutes(end)-minutes(start)}
function canonical(value:unknown):unknown{if(value instanceof Date)return value.toISOString();if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])]));return value}
export function evidenceHash(value:unknown){return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')}
export function calendarDay(key:string,rules:CalendarRules,exception?:{kind:string;shiftStart:string|null;shiftEnd:string|null}){
 let working=rules.weekdays.includes(dateValue(key).getUTCDay());let start=rules.shiftStart,end=rules.shiftEnd;
 if(exception?.kind==='HOLIDAY'||exception?.kind==='OFF')working=false;
 if(exception?.kind==='WORKDAY'||exception?.kind==='SHIFT')working=true;
 if(exception?.kind==='SHIFT'){start=exception.shiftStart!;end=exception.shiftEnd!}
 return {working,holiday:exception?.kind==='HOLIDAY',shiftStart:start,shiftEnd:end,requiredMinutes:working?shiftMinutes(start,end):0};
}
