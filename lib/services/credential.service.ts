import { prisma } from "@/lib/db/prisma";
import {workflowActor} from './project-workflow.service';
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import {
  ActivityAction,
  EntityType,
  Prisma,
} from "@prisma/client";
import {
  credentialCreateSchema,
  credentialUpdateSchema,
  credentialQuerySchema,
  containsRawSecret,
  containsRawSecretValue,
} from "@/lib/validation/credential";
import { z } from "zod";

type CredentialCreateInput = z.infer<typeof credentialCreateSchema>;
type CredentialUpdateInput = z.infer<typeof credentialUpdateSchema>;
type CredentialQueryInput = z.infer<typeof credentialQuerySchema>;

/**
 * List credentials according to strict RBAC rules:
 * - INTERN: 403 Forbidden
 * - EMPLOYEE: Only credentials explicitly granted via CredentialAccessMember
 * - CO_FOUNDER: All credentials
 */
async function freshCredentialActor(user:AuthUser){const actor=await prisma.user.findUnique({where:{id:user.id},select:{isActive:true,role:true}});if(!actor?.isActive)throw AppError.unauthorized('Sign in with an active account.');return {...user,role:actor.role};}
function effectiveAccess(user:AuthUser,grants:{userId:string;role:string;expiresAt:Date|null}[]){const grant=grants.find(item=>item.userId===user.id&&(!item.expiresAt||item.expiresAt>new Date()));return {label:user.role==='CO_FOUNDER'?'Manage, reveal and copy':grant?.role==='OPERATOR'?'Reveal/copy with password verification':'Metadata only',expiresAt:grant?.expiresAt||null};}

export async function listCredentials(user: AuthUser, query: CredentialQueryInput) {
  user=await freshCredentialActor(user);
  if (user.role === "INTERN") {
    throw AppError.forbidden("Interns are not authorized to view credential registries.");
  }

  const {
    page,
    limit,
    search,
    category,
    vaultProvider,
    verificationStatus,
    clientId,
    projectId,
    siteId,
    isSharedAgencyAccount,
    isArchived,
  } = query;

  const skip = (page - 1) * limit;

  const where: Prisma.CredentialRegistryWhereInput = {
    isArchived: isArchived ?? false,
  };

  // RBAC scope for Employees
  if (user.role === "EMPLOYEE") {
    where.authorizedUsers = {
      some: {
        userId: user.id,
        OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}],
      },
    };
  }

  if (category) {
    where.category = category;
  }

  if (vaultProvider) {
    where.vaultProvider = vaultProvider;
  }

  if (verificationStatus) {
    where.verificationStatus = verificationStatus;
  }

  if (typeof isSharedAgencyAccount === "boolean") {
    where.isSharedAgencyAccount = isSharedAgencyAccount;
  }

  if (clientId) {
    where.clientLinks = {
      some: {
        clientId,
      },
    };
  }

  if (projectId) {
    where.projectLinks = {
      some: {
        projectId,
      },
    };
  }

  if (siteId) {
    where.siteLinks = {
      some: {
        siteId,
      },
    };
  }

  if (search && search.trim() !== "") {
    const s = search.trim();
    where.OR = [
      { accountTitle: { contains: s, mode: "insensitive" } },
      { providerName: { contains: s, mode: "insensitive" } },
      { loginUsernameOrEmail: { contains: s, mode: "insensitive" } },
      { notes: { contains: s, mode: "insensitive" } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.credentialRegistry.count({ where }),
    prisma.credentialRegistry.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        clientLinks: {
          include: {
            client: {
              select: {
                id: true,
                name: true,
                companyName: true,
              },
            },
          },
        },
        projectLinks: {
          include: {
            project: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        siteLinks: {
          include: {
            site: {
              select: {
                id: true,
                name: true,
                primaryUrl: true,
              },
            },
          },
        },
        componentLinks: {
          include: {
            component: {
              select: {
                id: true,
                name: true,
                type: true,
                provider: true,
              },
            },
          },
        },
        authorizedUsers: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    data: items.map(item=>({...item,effectiveAccess:effectiveAccess(user,item.authorizedUsers)})),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

/**
 * Fetch a single credential by ID with RBAC guards.
 */
export async function getCredentialById(user: AuthUser, id: string) {
  user=await freshCredentialActor(user);
  if (user.role === "INTERN") {
    throw AppError.forbidden("Interns are not authorized to view credential registries.");
  }

  const credential = await prisma.credentialRegistry.findUnique({
    where: { id },
    include: {
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      clientLinks: {
        include: {
          client: {
            select: {
              id: true,
              name: true,
              companyName: true,
            },
          },
        },
      },
      projectLinks: {
        include: {
          project: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      siteLinks: {
        include: {
          site: {
            select: {
              id: true,
              name: true,
              primaryUrl: true,
              isInternalProduct: true,
            },
          },
        },
      },
      componentLinks: {
        include: {
          component: {
            select: {
              id: true,
              name: true,
              type: true,
              provider: true,
            },
          },
        },
      },
      authorizedUsers: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              avatarUrl: true,
            },
          },
        },
      },
    },
  });

  if (!credential) {
    throw AppError.notFound("Credential record not found.");
  }

  // Employee guard: must be explicitly authorized
  if (user.role === "EMPLOYEE") {
    const isAuthorized = credential.authorizedUsers.some(
      (m) => m.userId === user.id && (!m.expiresAt||m.expiresAt>new Date())
    );
    if (!isAuthorized) {
      throw AppError.forbidden("Access denied: You are not authorized to view this credential.");
    }
  }

  // Audit activity log
  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.CREDENTIAL_VIEWED,
      entityType: EntityType.CREDENTIAL,
      entityId: credential.id,
      metadata: {
        accountTitle: credential.accountTitle,
        providerName: credential.providerName,
      },
    },
  });

  return {...credential,effectiveAccess:effectiveAccess(user,credential.authorizedUsers)};
}

/**
 * Create a new credential entry (Co-Founder only).
 */
export async function createCredential(user: AuthUser, data: CredentialCreateInput) {
  await requireCoFounder(user);

  // Security zero-secret enforcement
  if (
    containsRawSecret(data.accountTitle) ||
    containsRawSecretValue(data.providerName) ||
    containsRawSecretValue(data.vaultItemReference) ||
    containsRawSecretValue(data.vaultItemUrl) ||
    containsRawSecret(data.loginUsernameOrEmail) ||
    containsRawSecret(data.notes) ||
    containsRawSecret(data.accountOwner)
  ) {
    throw AppError.badRequest(
      "Security violation: Plaintext passwords or secrets are strictly forbidden. Use an external vault reference."
    );
  }

  return await prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id,true);
    const credential = await tx.credentialRegistry.create({
      data: {
        accountTitle: data.accountTitle,
        providerName: data.providerName,
        category: data.category,
        loginUrl: data.loginUrl || null,
        loginUsernameOrEmail: data.loginUsernameOrEmail,
        vaultProvider: data.vaultProvider,
        vaultItemReference: data.vaultItemReference || null,
        vaultItemUrl: data.vaultItemUrl || null,
        mfaStatus: data.mfaStatus,
        accountOwner: data.accountOwner || null,
        isSharedAgencyAccount: data.isSharedAgencyAccount,
        verificationStatus: data.verificationStatus,
        rotationScheduleDays: data.rotationScheduleDays || null,
        notes: data.notes || null,
        createdById: user.id,
      },
    });

    // Create client join records
    if (data.clientIds && data.clientIds.length > 0) {
      await tx.credentialClient.createMany({
        data: data.clientIds.map((clientId) => ({
          credentialId: credential.id,
          clientId,
        })),
        skipDuplicates: true,
      });
    }

    // Create project join records
    if (data.projectIds && data.projectIds.length > 0) {
      await tx.credentialProject.createMany({
        data: data.projectIds.map((projectId) => ({
          credentialId: credential.id,
          projectId,
        })),
        skipDuplicates: true,
      });
    }

    // Create site join records
    if (data.siteIds && data.siteIds.length > 0) {
      await tx.credentialSite.createMany({
        data: data.siteIds.map((siteId) => ({
          credentialId: credential.id,
          siteId,
        })),
        skipDuplicates: true,
      });
    }

    // Create component join records
    if (data.componentIds && data.componentIds.length > 0) {
      await tx.credentialComponent.createMany({
        data: data.componentIds.map((componentId) => ({
          credentialId: credential.id,
          componentId,
        })),
        skipDuplicates: true,
      });
    }

    // Create authorized member grants
    if (data.authorizedUsers && data.authorizedUsers.length > 0) {
      await tx.credentialAccessMember.createMany({
        data: data.authorizedUsers.map((m) => ({
          credentialId: credential.id,
          userId: m.userId,
          role: m.role || "VIEWER",
          grantedById: user.id,
          notes: m.notes || null,
        })),
        skipDuplicates: true,
      });
    }

    // Activity log
    await tx.activityLog.create({
      data: {
        userId: user.id,
        action: ActivityAction.CREDENTIAL_CREATED,
        entityType: EntityType.CREDENTIAL,
        entityId: credential.id,
        metadata: {
          accountTitle: credential.accountTitle,
          providerName: credential.providerName,
          category: credential.category,
        },
      },
    });

    return {...credential,effectiveAccess:effectiveAccess(user,[])};
  });
}

/**
 * Update an existing credential entry (Co-Founder only).
 */
export async function updateCredential(
  user: AuthUser,
  id: string,
  data: CredentialUpdateInput
) {
  await requireCoFounder(user);

  // Security zero-secret enforcement
  if (
    containsRawSecret(data.accountTitle) ||
    containsRawSecretValue(data.providerName) ||
    containsRawSecretValue(data.vaultItemReference) ||
    containsRawSecretValue(data.vaultItemUrl) ||
    containsRawSecret(data.loginUsernameOrEmail) ||
    containsRawSecret(data.notes) ||
    containsRawSecret(data.accountOwner)
  ) {
    throw AppError.badRequest(
      "Put passwords or tokens in the encrypted secret panel after saving account details."
    );
  }

  const existing = await prisma.credentialRegistry.findUnique({
    where: { id },
  });

  if (!existing) {
    throw AppError.notFound("Credential not found.");
  }

  return await prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id,true);
    const updateData: Prisma.CredentialRegistryUpdateInput = {};

    if (data.accountTitle !== undefined) updateData.accountTitle = data.accountTitle;
    if (data.providerName !== undefined) updateData.providerName = data.providerName;
    if (data.category !== undefined) updateData.category = data.category;
    if (data.loginUrl !== undefined) updateData.loginUrl = data.loginUrl || null;
    if (data.loginUsernameOrEmail !== undefined)
      updateData.loginUsernameOrEmail = data.loginUsernameOrEmail;
    if (data.vaultProvider !== undefined) updateData.vaultProvider = data.vaultProvider;
    if (data.vaultItemReference !== undefined)
      updateData.vaultItemReference = data.vaultItemReference || null;
    if (data.vaultItemUrl !== undefined)
      updateData.vaultItemUrl = data.vaultItemUrl || null;
    if (data.mfaStatus !== undefined) updateData.mfaStatus = data.mfaStatus;
    if (data.accountOwner !== undefined)
      updateData.accountOwner = data.accountOwner || null;
    if (data.isSharedAgencyAccount !== undefined)
      updateData.isSharedAgencyAccount = data.isSharedAgencyAccount;
    if (data.verificationStatus !== undefined)
      updateData.verificationStatus = data.verificationStatus;
    if (data.rotationScheduleDays !== undefined)
      updateData.rotationScheduleDays = data.rotationScheduleDays || null;
    if (data.notes !== undefined) updateData.notes = data.notes || null;

    const updated = await tx.credentialRegistry.update({
      where: { id },
      data: updateData,
    });

    // Update clients if provided
    if (data.clientIds) {
      await tx.credentialClient.deleteMany({ where: { credentialId: id } });
      if (data.clientIds.length > 0) {
        await tx.credentialClient.createMany({
          data: data.clientIds.map((clientId) => ({
            credentialId: id,
            clientId,
          })),
          skipDuplicates: true,
        });
      }
    }

    // Update projects if provided
    if (data.projectIds) {
      await tx.credentialProject.deleteMany({ where: { credentialId: id } });
      if (data.projectIds.length > 0) {
        await tx.credentialProject.createMany({
          data: data.projectIds.map((projectId) => ({
            credentialId: id,
            projectId,
          })),
          skipDuplicates: true,
        });
      }
    }

    // Update sites if provided
    if (data.siteIds) {
      await tx.credentialSite.deleteMany({ where: { credentialId: id } });
      if (data.siteIds.length > 0) {
        await tx.credentialSite.createMany({
          data: data.siteIds.map((siteId) => ({
            credentialId: id,
            siteId,
          })),
          skipDuplicates: true,
        });
      }
    }

    // Update components if provided
    if (data.componentIds) {
      await tx.credentialComponent.deleteMany({ where: { credentialId: id } });
      if (data.componentIds.length > 0) {
        await tx.credentialComponent.createMany({
          data: data.componentIds.map((componentId) => ({
            credentialId: id,
            componentId,
          })),
          skipDuplicates: true,
        });
      }
    }

    // Update authorized users if provided
    if (data.authorizedUsers) {
      await tx.credentialAccessMember.deleteMany({ where: { credentialId: id } });
      if (data.authorizedUsers.length > 0) {
        await tx.credentialAccessMember.createMany({
          data: data.authorizedUsers.map((m) => ({
            credentialId: id,
            userId: m.userId,
            role: m.role || "VIEWER",
            grantedById: user.id,
            notes: m.notes || null,
          })),
          skipDuplicates: true,
        });
      }
    }

    await tx.activityLog.create({
      data: {
        userId: user.id,
        action: ActivityAction.CREDENTIAL_UPDATED,
        entityType: EntityType.CREDENTIAL,
        entityId: id,
        metadata: {
          accountTitle: updated.accountTitle,
          providerName: updated.providerName,
        },
      },
    });

    return updated;
  });
}

/**
 * Soft archive a credential (Co-Founder only).
 */
export async function archiveCredential(user: AuthUser, id: string) {
  await requireCoFounder(user);

  const credential = await prisma.credentialRegistry.findUnique({
    where: { id },
  });

  if (!credential) {
    throw AppError.notFound("Credential not found.");
  }

  const archived = await prisma.credentialRegistry.update({
    where: { id },
    data: { isArchived: true },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.CREDENTIAL_ARCHIVED,
      entityType: EntityType.CREDENTIAL,
      entityId: id,
      metadata: {
        accountTitle: credential.accountTitle,
      },
    },
  });

  return archived;
}

/**
 * Grant access to an employee for a specific credential (Co-Founder only).
 */
export async function grantCredentialAccess(
  user: AuthUser,
  credentialId: string,
  grant: { userId: string; role?: string; notes?: string | null;expiresAt?:string|null }
) {
  await requireCoFounder(user);

  const credential = await prisma.credentialRegistry.findUnique({
    where: { id: credentialId },
  });

  if (!credential) {
    throw AppError.notFound("Credential not found.");
  }

  // Ensure target user is not an intern
  const targetUser = await prisma.user.findUnique({
    where: { id: grant.userId },
  });

  if (!targetUser) {
    throw AppError.notFound("Target user not found.");
  }

  if (targetUser.role === "INTERN") {
    throw AppError.forbidden(
      "Security Policy: Interns cannot be granted access to credential registries."
    );
  }

  return prisma.$transaction(async tx=>{
    await workflowActor(tx,user.id,true);
    const currentTarget=await tx.user.findUnique({where:{id:grant.userId},select:{isActive:true,role:true}});if(!currentTarget?.isActive||currentTarget.role!=="EMPLOYEE")throw AppError.forbidden("Choose an active employee for a scoped grant.");
    const member = await tx.credentialAccessMember.upsert({
    where: {
      credentialId_userId: {
        credentialId,
        userId: grant.userId,
      },
    },
    create: {
      credentialId,
      userId: grant.userId,
      role: grant.role || "VIEWER",
      expiresAt:grant.expiresAt?new Date(grant.expiresAt):null,
      grantedById: user.id,
      notes: grant.notes || null,
    },
    update: {
      role: grant.role || "VIEWER",
      expiresAt:grant.expiresAt?new Date(grant.expiresAt):null,
      notes: grant.notes || null,
      grantedById: user.id,
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      },
    },
  });

  await tx.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.CREDENTIAL_ACCESS_GRANTED,
      entityType: EntityType.CREDENTIAL,
      entityId: credentialId,
      metadata: {
        targetUserId: grant.userId,
        targetEmail: targetUser.email,
      },
    },
  });

    return member;
  },{timeout:20000});
}

/**
 * Revoke an employee's access to a credential (Co-Founder only).
 */
export async function revokeCredentialAccess(
  user: AuthUser,
  credentialId: string,
  targetUserId: string
) {
  await requireCoFounder(user);

  await prisma.$transaction(async tx=>{
    await workflowActor(tx,user.id,true);
  await tx.credentialAccessMember.deleteMany({
    where: {
      credentialId,
      userId: targetUserId,
    },
  });

  await tx.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.CREDENTIAL_ACCESS_REVOKED,
      entityType: EntityType.CREDENTIAL,
      entityId: credentialId,
      metadata: {
        targetUserId,
      },
    },
  });

  },{timeout:20000});
  return { success: true, message: "Access revoked successfully." };
}
