import { z } from "zod";
import { PayrollCalculationBasis, PayrollPaymentStatus, PayrollRunStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";

const amount = z.union([z.number().finite().multipleOf(0.01), z.string().regex(/^\d+(?:\.\d{1,2})?$/)])
  .refine((value) => Number(value) >= 0 && Number(value) <= 999999999.99, "Amount must be nonnegative and within payroll limits.");
const date = z.union([z.date(), z.string().min(1)]).refine((value) => Number.isFinite(new Date(value).getTime()), "Valid date required.");

export const salarySettingSchema = z.object({
  employmentStartDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  employmentEndDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  salaryProration:z.enum(['CALENDAR_DAYS','WORKING_DAYS','UNCONFIGURED']).optional(),
  deductionProration:z.enum(['FULL_MONTH','PRORATED','UNCONFIGURED']).optional(),
  userId: z.string().uuid(), baseSalary: amount, hra: amount.optional(), specialAllowance: amount.optional(), otherAllowances: amount.optional(),
  effectiveDate: date.optional(), calculationBasis: z.nativeEnum(PayrollCalculationBasis).optional(),
  scheduledDaysBasis: z.number().int().min(1).max(31).optional(), paidLeaveMonthlyQuota: z.number().min(0).max(31).optional(),
  pfDeduction: z.boolean().optional(), pfEmployeeRate: z.number().min(0).max(100).optional(),
  ptDeduction: z.boolean().optional(), ptMonthlyAmount: amount.optional(), tdsMonthlyAmount: amount.optional(),
  isShadowMode: z.boolean().optional(), notes: z.string().max(2000).nullable().optional(), reason: z.string().max(2000).nullable().optional(),
}).strict();

export const payrollPeriodSchema = z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(2020).max(2050) });
export const payrollGenerateSchema = payrollPeriodSchema.extend({ notes: z.string().max(2000).optional(), isShadowMode: z.boolean().optional() }).strict();
export const payrollStatusSchema = z.object({ status: z.nativeEnum(PayrollRunStatus) }).strict();
export const payrollPaymentSchema = z.object({
  status: z.nativeEnum(PayrollPaymentStatus), paymentMethod: z.string().trim().max(100).optional(),
  paymentReference: z.string().trim().max(200).optional(), paidAt: date.optional(), notes: z.string().max(2000).optional(),
}).strict();

export function parsePayrollInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw AppError.unprocessableEntity("Invalid payroll input.", result.error.flatten().fieldErrors as Record<string, string[]>);
  return result.data;
}
