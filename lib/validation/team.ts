import { z } from "zod";

export const teamMemberUpdateSchema = z.object({
  accessReason:z.string().trim().min(10).max(2000).optional(),
  name: z.string().min(1, "Name is required").optional(),
  phone: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  role: z.enum(["CO_FOUNDER", "INTERN", "EMPLOYEE"]).optional(),
});

export const userCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  password: z.string()
    .refine(value => Array.from(value).length >= 15 && value.trim().length > 0, "Use a unique password or passphrase of at least 15 characters.")
    .refine(value => new TextEncoder().encode(value).length <= 72, "Password must not exceed 72 UTF-8 bytes."),
  role: z.enum(["EMPLOYEE", "INTERN"]).default("EMPLOYEE"),
  isActive: z.boolean().default(true),
}).strict();

export const internCreateSchema = userCreateSchema;
