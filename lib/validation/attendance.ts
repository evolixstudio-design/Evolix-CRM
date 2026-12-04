import { z } from "zod";

export const MIN_ATTENDANCE_EDIT_REASON_WORDS = 10;

export function countReasonWords(reason: string): number {
  return reason
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
}

export const checkInSchema = z.object({
  notes: z.string().optional().nullable(),
});

export const checkOutSchema = z.object({
  notes: z.string().optional().nullable(),
});

export const attendanceUpdateSchema = z.object({
  status: z.enum(["PRESENT", "ABSENT", "HALF_DAY", "LEAVE"]).optional(),
  checkIn: z.string().optional().nullable(),
  checkOut: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  reason: z
    .string()
    .trim()
    .min(1, `A documented reason of at least ${MIN_ATTENDANCE_EDIT_REASON_WORDS} words is required to modify attendance.`)
    .refine(
      (val) => countReasonWords(val) >= MIN_ATTENDANCE_EDIT_REASON_WORDS,
      `A documented reason of at least ${MIN_ATTENDANCE_EDIT_REASON_WORDS} words is required to modify attendance.`
    ),
});

export const attendanceQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  userId: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  status: z.enum(["PRESENT", "ABSENT", "HALF_DAY", "LEAVE"]).optional(),
  exception: z.enum(["REVIEW_REQUIRED", "AUTO_CLOSED", "OPEN"]).optional(),
});
