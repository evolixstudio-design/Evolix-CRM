import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a calendar date.").refine(value => {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return value >= "2020-01-01" && value <= "2050-12-31" && Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}, "Use a real date between 2020 and 2050.");
const category = z.enum(["PAID", "UNPAID", "CASUAL", "SICK"]);
const note = z.string().trim().min(5, "Give a reason of at least 5 characters.").max(2000);

export const leavePreviewSchema=z.object({startDate:date,endDate:date,duration:z.enum(['FULL_DAY','HALF_DAY']).default('FULL_DAY'),userId:z.string().uuid().optional(),excludeRequestId:z.string().uuid().optional()}).strict();

export const leaveCreateSchema = z.object({
  startDate: date, endDate: date, type: category, reason: note,
  duration: z.enum(["FULL_DAY", "HALF_DAY"]).default("FULL_DAY"),
}).strict().superRefine((value, ctx) => {
  const span = (Date.parse(value.endDate) - Date.parse(value.startDate)) / 86_400_000 + 1;
  if (span < 1 || span > 999) ctx.addIssue({ code: "custom", path: ["endDate"], message: "Choose an ordered range of at most 999 calendar dates." });
  if (value.duration === "HALF_DAY" && value.startDate !== value.endDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "Half-day leave must use one date." });
});

export const leaveDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("APPROVE"), type: category, reviewNotes: note, confirmedPayrollImpact: z.literal(true) }).strict(),
  z.object({ action: z.literal("REJECT"), reviewNotes: note }).strict(),
  z.object({ action: z.literal("CANCEL") }).strict(),
  z.object({ action: z.literal("CANCEL_APPROVAL"), reviewNotes: note, confirmedPayrollImpact: z.literal(true) }).strict(),
]);

export const leaveListSchema = z.object({
  userId: z.string().uuid().optional(), status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
