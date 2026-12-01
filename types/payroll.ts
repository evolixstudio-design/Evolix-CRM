export interface Payslip {
  id: string;
  payrollRunId: string;
  userId: string;
  baseSalary: string | number;
  hra: string | number;
  specialAllowance: string | number;
  otherAllowances: string | number;
  overtimePay?:string|number;
  backlogAdjustmentAmount?:string|number;
  paidLunchMinutes?:number;
  paidBreakMinutes?:number;
  paidAt?:string|null;
  grossEarnings: string | number;
  scheduledDays: number;
  presentDays: string | number;
  halfDays: string | number;
  paidLeaveDays: string | number;
  unpaidLeaveDays: string | number;
  payableDays: string | number;
  unpaidAbsenceDeduction: string | number;
  pfDeduction: string | number;
  ptDeduction: string | number;
  tdsDeduction: string | number;
  otherDeductions: string | number;
  totalDeductions: string | number;
  netSalary: string | number;
  paymentStatus: "UNPAID" | "PROCESSING" | "PAID";
  paymentMethod?: string | null;
  paymentReference?: string | null;
  payrollRun?: { month: number; year: number; status?:string; isShadowMode?:boolean };
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    department?: string | null;
  };
}
