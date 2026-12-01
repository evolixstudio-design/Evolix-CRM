import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireProjectAccess, requireTaskAccess } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { NoteAttachmentItem } from "@/types/attachment";
import { EntityType } from "@prisma/client";
import {noteAttachmentCreateSchema} from '@/lib/validation/attachment';
import {
  validateAttachmentFile,
  sanitizeFileName,
} from "@/lib/attachment-utils";

const ATTACHMENT_SELECT = {
  id: true,
  entityType: true,
  entityId: true,
  uploadedById: true,
  fileName: true,
  fileType: true,
  fileSize: true,
  createdAt: true,
  uploadedBy: {
    select: { id: true, name: true, email: true, avatarUrl: true },
  },
};

function formatAttachment(a: any): NoteAttachmentItem {
  return {
    id: a.id,
    entityType: a.entityType,
    entityId: a.entityId,
    uploadedById: a.uploadedById,
    uploadedBy: {
      id: a.uploadedBy.id,
      name: a.uploadedBy.name,
      email: a.uploadedBy.email,
      avatarUrl: a.uploadedBy.avatarUrl,
    },
    fileName: a.fileName,
    fileUrl: `/api/attachments/${a.id}`,
    fileType: a.fileType,
    fileSize: a.fileSize,
    createdAt: a.createdAt.toISOString(),
  };
}

async function requireAttachmentAccess(user: AuthUser, entityType: EntityType, entityId: string) {
  const actor = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true, role: true, isActive: true } });
  if (!actor?.isActive) throw AppError.unauthorized("Sign in with an active account.");
  if (actor.role !== "CO_FOUNDER") {
    if (entityType === EntityType.TASK) await requireTaskAccess(actor.id, entityId, actor.role);
    else if (entityType === EntityType.PROJECT) await requireProjectAccess(actor.id, entityId, actor.role);
    else throw AppError.forbidden("These attachments are restricted to founders.");
  }
  await verifyEntityExists(entityType, entityId);
  return actor;
}

/**
 * Verify that the parent entity exists in the database.
 */
async function verifyEntityExists(entityType: EntityType, entityId: string): Promise<void> {
  let exists = false;

  switch (entityType) {
    case EntityType.LEAD:
      exists = !!(await prisma.lead.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.CLIENT:
      exists = !!(await prisma.client.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.PROJECT:
      exists = !!(await prisma.project.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.ONBOARDING:
      exists = !!(await prisma.onboarding.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.TASK:
      exists = !!(await prisma.task.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.EXPENSE:
      exists = !!(await prisma.expense.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.PAYMENT:
      exists = !!(await prisma.payment.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.INVOICE:
      exists = !!(await prisma.invoice.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    case EntityType.QUOTATION:
      exists = !!(await prisma.quotation.findUnique({ where: { id: entityId }, select: { id: true } }));
      break;
    default:
      throw AppError.unprocessableEntity(`Attachments are not supported for entity type "${entityType}".`);
  }

  if (!exists) {
    throw AppError.notFound(`${entityType} entity not found.`);
  }
}

/**
 * Fetch all attachments for a given entity.
 */
export async function getAttachmentsByEntity(
  user: AuthUser,
  entityType: EntityType,
  entityId: string,
): Promise<NoteAttachmentItem[]> {
  await requireAttachmentAccess(user, entityType, entityId);
  const attachments = await prisma.noteAttachment.findMany({
    where: { entityType, entityId, isArchived: false },
    orderBy: { createdAt: "desc" },
    select: ATTACHMENT_SELECT,
  });

  return attachments.map(formatAttachment);
}

/**
 * Add an attachment to an entity's notes/proof.
 * Validates file metadata, sanitizes filename, and verifies entity existence.
 */
export async function addAttachment(
  user: AuthUser,
  data: {
    entityType: EntityType;
    entityId: string;
    fileName: string;
    fileUrl: string;
    fileSize?: number | null;
    fileType?: string | null;
  },
): Promise<NoteAttachmentItem> {
  if (!user || !user.id) {
    throw AppError.unauthorized("Authentication required");
  }
  data=noteAttachmentCreateSchema.parse(data);

  // Verify entity exists
  await requireAttachmentAccess(user, data.entityType, data.entityId);


  // Sanitize filename
  const safeName = sanitizeFileName(data.fileName);

  // Validate file metadata
  const validation = validateAttachmentFile(safeName, data.fileType, data.fileSize);
  if (!validation.valid) {
    throw AppError.unprocessableEntity(validation.error!);
  }

  const attachment = await prisma.noteAttachment.create({
    data: {
      entityType: data.entityType,
      entityId: data.entityId,
      uploadedById: user.id,
      fileName: safeName,
      fileUrl: data.fileUrl,
      fileType: data.fileType || null,
      fileSize: data.fileSize || null,
    },
    select: ATTACHMENT_SELECT,
  });

  return formatAttachment(attachment);
}

export async function getAttachmentContent(user:AuthUser,id:string) {
  const attachment=await prisma.noteAttachment.findFirst({where:{id,isArchived:false},select:{id:true,entityType:true,entityId:true,fileName:true,fileUrl:true}});
  if(!attachment)throw AppError.notFound('Attachment not found.');
  await requireAttachmentAccess(user,attachment.entityType,attachment.entityId);
  return attachment;
}

/**
 * Founders may archive attachments; assigned staff may archive their own.
 */
export async function deleteAttachment(
  user: AuthUser,
  attachmentId: string,
  reason = "Attachment archived"
): Promise<{ id: string; deleted: boolean; archived: boolean }> {
  const attachment = await prisma.noteAttachment.findUnique({
    where: { id: attachmentId },
    select: { id: true, entityType: true, entityId: true, uploadedById: true },
  });

  if (!attachment) {
    throw AppError.notFound("Attachment not found.");
  }

  const actor = await requireAttachmentAccess(user, attachment.entityType, attachment.entityId);
  if (actor.role !== "CO_FOUNDER" && attachment.uploadedById !== actor.id) {
    throw AppError.forbidden("Only the uploader or a founder may remove this attachment.");
  }

  await prisma.noteAttachment.update({
    where: { id: attachmentId },
    data: {
      isArchived: true,
      archivedAt: new Date(),
      archivedById: user.id,
      archiveReason: reason,
    },
  });

  return { id: attachmentId, deleted: false, archived: true };
}
