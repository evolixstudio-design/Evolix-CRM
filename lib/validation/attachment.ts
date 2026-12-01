import { z } from "zod";
import { EntityType } from "@prisma/client";

export const noteAttachmentCreateSchema = z.object({
  entityType: z.nativeEnum(EntityType),
  entityId: z.string().uuid("Invalid entity ID"),
  fileName: z.string().min(1, "File name is required").max(255),
  fileUrl: z.string().max(14 * 1024 * 1024).url("Invalid file URL").refine(value => {
    if (value.startsWith("data:")) return /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.byteLength(value.slice(value.indexOf(",") + 1), "base64") <= 10 * 1024 * 1024;
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }, "Use an HTTPS link or a supported file up to 10 MB."),
  fileSize: z.number().positive("File size must be > 0").optional().nullable(),
  fileType: z.string().optional().nullable(),
});

export const noteAttachmentQuerySchema = z.object({
  entityType: z.nativeEnum(EntityType),
  entityId: z.string().uuid("Invalid entity ID"),
});
