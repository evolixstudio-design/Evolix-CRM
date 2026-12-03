import {workflowActor} from './project-workflow.service';
import { prisma } from "@/lib/db/prisma";
import { AuthUser } from "@/types";
import { NotificationType, EntityType } from "@prisma/client";

export interface NotificationItem {
  ownerName?:string|null;dueAt?:string|null;
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType: EntityType | null;
  entityId: string | null;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface UserNotificationsResponse {
  notifications: NotificationItem[];
  unreadCount: number;
}

/**
  * Fetch user notifications sorted by newest first
  */
export async function getUserNotifications(user: AuthUser): Promise<UserNotificationsResponse> {
  const actor=await prisma.$transaction(tx=>workflowActor(tx,user.id));
  const [unreadCount, rawNotifications] = await Promise.all([
    prisma.notification.count({
      where: { userId: user.id, isRead: false },
    }),
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  const tasks=await prisma.task.findMany({where:{id:{in:rawNotifications.filter(item=>item.entityType==='TASK'&&item.entityId).map(item=>item.entityId!)},isArchived:false,...(actor.role==='CO_FOUNDER'?{}:{OR:[{assignedToId:actor.id},{assignedInternId:actor.id},{createdById:actor.id}]})},select:{id:true,dueDate:true,assignedTo:{select:{name:true}}}});
  const notifications: NotificationItem[] = rawNotifications.map((n) => ({
    id: n.id,ownerName:tasks.find(task=>task.id===n.entityId)?.assignedTo?.name||null,dueAt:tasks.find(task=>task.id===n.entityId)?.dueDate?.toISOString()||null,
    userId: n.userId,
    type: n.type,
    title: n.title,
    message: n.message,
    entityType: n.entityType,
    entityId: n.entityId,
    actionUrl: n.actionUrl || null,
    isRead: n.isRead,
    createdAt: n.createdAt.toISOString(),
  }));

  return { notifications, unreadCount };
}

/**
  * Create a notification record for a given target user
  */
export async function createNotification(data: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: EntityType;
  entityId?: string;
  actionUrl?: string;
}) {
  return prisma.notification.create({
    data: {
      userId: data.userId,
      type: data.type,
      title: data.title,
      message: data.message,
      entityType: data.entityType,
      entityId: data.entityId,
      actionUrl: data.actionUrl,
    },
  });
}

/**
  * Mark a single notification as read
  */
export async function markNotificationAsRead(user: AuthUser, notificationId: string) {
  await prisma.notification.updateMany({
    where: { id: notificationId, userId: user.id },
    data: { isRead: true },
  });
  return getUserNotifications(user);
}

/**
  * Mark all user notifications as read
  */
export async function markAllNotificationsAsRead(user: AuthUser) {
  await prisma.notification.updateMany({
    where: { userId: user.id, isRead: false },
    data: { isRead: true },
  });
  return getUserNotifications(user);
}
