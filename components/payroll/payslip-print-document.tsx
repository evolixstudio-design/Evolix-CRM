'use client';
import {createPortal} from 'react-dom';
import type {Payslip} from '@/types/payroll';

export function PayslipPrintDocument({payslip:p}:{payslip:Payslip}){
 if(typeof document==='undefined')return null;
 const money=(value:string|number|undefined)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2}).format(Number(value||0));
 const earnings=[['Base salary',p.baseSalary],['HRA',p.hra],['Special allowance',p.specialAllowance],['Other allowances / adjustments',p.otherAllowances],['Overtime pay',p.overtimePay]] as const;
 const deductions=[['Reviewed unpaid absence',p.unpaidAbsenceDeduction],['Provident fund',p.pfDeduction],['Professional tax',p.ptDeduction],['TDS',p.tdsDeduction],['Other reviewed deductions',p.otherDeductions]] as const;
 const period=p.payrollRun?new Date(Date.UTC(p.payrollRun.year,p.payrollRun.month-1,1)).toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}):'Period unavailable';
 return createPortal(<article id="payroll-print-portal" className="hidden print:block bg-white text-stone-900 p-8">
  <header className="payroll-print-heading border-b pb-4 mb-5"><h1 className="text-xl font-bold">EVOLIX STUDIO DESIGN</h1><h2 className="text-lg">Payslip · {period}</h2><p>{p.user?.name} · {p.user?.email}</p></header>
  {p.payrollRun?.isShadowMode&&<p className="mb-4 font-bold">SHADOW CALCULATION — NOT A PAYMENT RECORD</p>}
  {!['LOCKED','PAID'].includes(p.payrollRun?.status||'')&&<p className="mb-4 border-2 border-stone-400 p-4 text-center text-2xl font-bold">DRAFT — NOT A FINAL PAYSLIP</p>}
  <p>Payroll: {p.payrollRun?.status||'Status unavailable'} · Payment: {p.paymentStatus}</p>
  <p className="my-3">Scheduled days: {p.scheduledDays} · Payable days: {String(p.payableDays)} · Paid leave: {String(p.paidLeaveDays)}</p>
  <table className="w-full border-collapse text-sm"><thead><tr className="border-b"><th className="py-2 text-left">Component</th><th className="py-2 text-right">Amount</th></tr></thead><tbody>
   {earnings.map(([label,value])=><tr key={label}><td className="py-1">{label}</td><td className="text-right">{money(value)}</td></tr>)}
   <tr className="border-y font-bold"><td className="py-2">Gross earnings</td><td className="text-right">{money(p.grossEarnings)}</td></tr>
   {deductions.map(([label,value])=><tr key={label}><td className="py-1">{label}</td><td className="text-right">{money(value)}</td></tr>)}
   <tr className="border-y font-bold"><td className="py-2">Total deductions</td><td className="text-right">{money(p.totalDeductions)}</td></tr>
   <tr className="font-bold text-lg"><td className="py-3">Net salary</td><td className="text-right">{money(p.netSalary)}</td></tr>
  </tbody></table>
  <p className="mt-4 text-sm">Reviewed backlog credit already applied to absence deduction: {money(p.backlogAdjustmentAmount)}.</p>
  {p.paymentReference&&<p>Payment reference: {p.paymentReference}</p>}
  {p.paidAt&&<p>Recorded payment date: {new Date(p.paidAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</p>}
  <p className="mt-5 text-xs">Record: {p.id}. An unpaid or draft calculation does not confirm payment.</p>
 </article>,document.body);
}
