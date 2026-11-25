import { AppError } from "@/lib/errors";
import { getCurrentUser } from "@/lib/auth/session";
import { AuthUser, UserRole } from "@/types";
import { prisma } from "@/lib/db/prisma";

/**
 * Ensures user is authenticated. Throws AppError.unauthorized if not.
 */
export async function requireAuth(user?: AuthUser, req?: Request): Promise<AuthUser> {
  const currentUser = user || (await getCurrentUser(req));
  if (!currentUser || !currentUser.isActive) {
    throw AppError.unauthorized("Authentication required to access this resource.");
  }
  return currentUser;
}

export const requireUser = requireAuth;

/**
 * Ensures user is authenticated and has CO_FOUNDER role.
 */
export async function requireCoFounder(user?: AuthUser, req?: Request): Promise<AuthUser> {
  const currentUser = await requireAuth(user, req);
  if (currentUser.role !== "CO_FOUNDER") {
    throw AppError.forbidden("Access restricted to Co-Founders.");
  }
  return currentUser;
}

export const CORE_FOUNDER_EMAILS = [
  "taikhum@evolix.io",
  "saifuddin@evolix.io",
  "qusai@evolix.io",
] as const;

export const ATTENDANCE_EDITOR_EMAILS = ["taikhum@evolix.io"] as const;

export function isAttendanceEditorEmail(email?: string | null): boolean {
  if (!email) return false;
  return (ATTENDANCE_EDITOR_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

/**
 * Ensures user is authenticated, has CO_FOUNDER role, and is explicitly authorized
 * to edit attendance statuses (taikhum@evolix.io).
 */
export async function requireAttendanceEditor(user?: AuthUser, req?: Request): Promise<AuthUser> {
  const currentUser = await requireCoFounder(user, req);
  if (!isAttendanceEditorEmail(currentUser.email)) {
    throw AppError.forbidden("Attendance status modification is restricted exclusively to Taikhum (taikhum@evolix.io).");
  }
  return currentUser;
}

/**
 * Ensures user is authenticated and has INTERN, EMPLOYEE, or CO_FOUNDER role.
 */
export async function requireIntern(user?: AuthUser): Promise<AuthUser> {
  const currentUser = await requireAuth(user);
  if (currentUser.role !== "INTERN" && currentUser.role !== "EMPLOYEE" && currentUser.role !== "CO_FOUNDER") {
    throw AppError.forbidden("Access restricted to active team members.");
  }
  return currentUser;
}

export const requireTeamMember = requireIntern;

/**
 * Verifies if user has access to a specific Project.
 * Co-founders have full access.
 * Team members must be project members or project owners.
 */
export async function requireProjectAccess(
  userId: string,
  projectId: string,
  userRole: UserRole
): Promise<boolean> {
  if (userRole === "CO_FOUNDER") {
    return true;
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      ownerId: true,
      members: {
        where: { userId },
        select: { id: true },
      },
    },
  });

  if (!project) {
    throw AppError.notFound("Project not found.");
  }

  const isMember = project.ownerId === userId || project.members.length > 0;
  if (!isMember) {
    throw AppError.forbidden("You do not have access to this project.");
  }

  return true;
}

/**
 * Verifies if user has access to a specific Task.
 * Co-founders have full access.
 * Team members must be assigned to the task or have created it.
 */
export async function requireTaskAccess(
  userId: string,
  taskId: string,
  userRole: UserRole
): Promise<boolean> {
  if (userRole === "CO_FOUNDER") {
    return true;
  }

  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      assignedToId: true,
      assignedInternId: true,
      createdById: true,
    },
  });

  if (!task) {
    throw AppError.notFound("Task not found.");
  }

  const isAssignedOrCreator = task.assignedToId === userId || task.assignedInternId === userId || task.createdById === userId;
  if (!isAssignedOrCreator) {
    throw AppError.forbidden("You do not have access to this task.");
  }

  return true;
}

/**
 * Verifies if user has access to a specific Client.
 * Co-founders have full access.
 * Team members must be assigned to the client or a project/task under it.
 */
export async function requireClientAccess(
  userId: string,
  clientId: string,
  userRole: UserRole
): Promise<boolean> {
  if (userRole === "CO_FOUNDER") {
    return true;
  }

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      assignedToId: true,
      assignedInternId: true,
      projects: {
        where: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } },
          ],
        },
        select: { id: true },
      },
      tasks: {
        where: { OR: [{ assignedToId: userId }, { assignedInternId: userId }, { createdById: userId }] },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!client) {
    throw AppError.notFound("Client not found.");
  }

  const isAssigned = client.assignedToId === userId || client.assignedInternId === userId || client.projects.length > 0 || client.tasks.length > 0;
  if (!isAssigned) {
    throw AppError.forbidden("You do not have access to this client.");
  }

  return true;
}
