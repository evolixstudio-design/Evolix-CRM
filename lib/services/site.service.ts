import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import {
  ActivityAction,
  EntityType,
  Prisma,
  SiteHealthStatus,
  SiteVerificationStatus,
} from "@prisma/client";
import {
  siteCreateSchema,
  siteUpdateSchema,
  siteQuerySchema,
  siteEnvironmentCreateSchema,
  siteEnvironmentUpdateSchema,
  siteComponentCreateSchema,
  siteComponentUpdateSchema,
  domainRecordCreateSchema,
  domainRecordUpdateSchema,
  domainQuerySchema,
} from "@/lib/validation/site";
import { performSafeHealthCheck } from "@/lib/utils/ssrf-guard";
import { z } from "zod";
import {workflowActor} from './project-workflow.service';

async function validateSiteContext(tx:Prisma.TransactionClient,clientId:string|null|undefined,projectId:string|null|undefined){
 if(projectId){const project=await tx.project.findFirst({where:{id:projectId,isArchived:false},select:{clientId:true}});if(!project)throw AppError.notFound('Project unavailable.');if(clientId&&clientId!==project.clientId)throw AppError.badRequest('Site client must match its project.');return project.clientId}
 if(clientId&&!await tx.client.findFirst({where:{id:clientId,isArchived:false},select:{id:true}}))throw AppError.notFound('Client unavailable.');return clientId||null;
}
async function validateComponentContext(tx:Prisma.TransactionClient,siteId:string,data:{environmentId?:string|null;linkedCredentialId?:string|null}){
 if(!await tx.site.findFirst({where:{id:siteId,isArchived:false},select:{id:true}}))throw AppError.notFound('Site unavailable.');
 if(data.environmentId&&!await tx.siteEnvironment.findFirst({where:{id:data.environmentId,siteId},select:{id:true}}))throw AppError.badRequest('Environment must belong to this site.');
 if(data.linkedCredentialId&&!await tx.credentialRegistry.findFirst({where:{id:data.linkedCredentialId,isArchived:false},select:{id:true}}))throw AppError.notFound('Provider account unavailable.');
}

type SiteCreateInput = z.infer<typeof siteCreateSchema>;
type SiteUpdateInput = z.infer<typeof siteUpdateSchema>;
type SiteQueryInput = z.infer<typeof siteQuerySchema>;

/**
 * List sites with RBAC scoping and credential data isolation.
 */
export async function listSites(user: AuthUser, query: SiteQueryInput) {
  const {
    page,
    limit,
    search,
    siteType,
    isInternalProduct,
    verificationStatus,
    healthStatus,
    clientId,
    projectId,
    isArchived,
  } = query;

  const skip = (page - 1) * limit;

  const where: Prisma.SiteWhereInput = {
    isArchived: isArchived ?? false,
  };
  if(query.needsAttention)where.AND=[{OR:[{healthStatus:{not:'HEALTHY'}},{components:{some:{OR:[{linkedCredentialId:null},{responsibleOwnerId:null},{renewalDate:{lte:new Date(Date.now()+30*86400000)}}]}}},{domainLinks:{some:{domain:{expiresAt:{lte:new Date(Date.now()+30*86400000)}}}}}]}];

  // RBAC for non-founders
  if (user.role !== "CO_FOUNDER") {
    where.OR = [
      { members: { some: { userId: user.id } } },
      { project: { members: { some: { userId: user.id } } } },
      { project: { ownerId: user.id } },
    ];
  }

  if (siteType) {
    where.siteType = siteType;
  }

  if (typeof isInternalProduct === "boolean") {
    where.isInternalProduct = isInternalProduct;
  }

  if (verificationStatus) {
    where.verificationStatus = verificationStatus;
  }

  if (healthStatus) {
    where.healthStatus = healthStatus;
  }

  if (clientId) {
    where.clientId = clientId;
  }

  if (projectId) {
    where.projectId = projectId;
  }

  if (search && search.trim() !== "") {
    const s = search.trim();
    const searchFilter: Prisma.SiteWhereInput = {
      OR: [
        { name: { contains: s, mode: "insensitive" } },
        { description: { contains: s, mode: "insensitive" } },
        { primaryUrl: { contains: s, mode: "insensitive" } },
      ],
    };

    if (where.OR) {
      where.AND = [...(Array.isArray(where.AND)?where.AND:[]),searchFilter];
    } else {
      where.OR = searchFilter.OR;
    }
  }

  const [total, items] = await Promise.all([
    prisma.site.count({ where }),
    prisma.site.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            companyName: true,
          },
        },
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        environments: {
          orderBy: { createdAt: "asc" },
        },
        components: {
          orderBy: { createdAt: "asc" },
        },
        domainLinks: {
          include: {
            domain: true,
          },
        },
        members: {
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
    data: items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

/**
 * Fetch a single site by ID with complete relations.
 */
export async function getSiteById(user: AuthUser, id: string) {
  const site = await prisma.site.findUnique({
    where: { id },
    include: {
      client: {
        select: {
          id: true,
          name: true,
          companyName: true,
        },
      },
      project: {
        select: {
          id: true,
          name: true,
        },
      },
      environments: {
        orderBy: { createdAt: "asc" },
        include: {
          components: true,
        },
      },
      components: {
        orderBy: { createdAt: "asc" },
        include: {
          responsibleOwner: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
      domainLinks: {
        include: {
          domain: true,
        },
      },
      members: {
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
      createdBy: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      credentialLinks:
        user.role === "CO_FOUNDER"
          ? {
              include: {
                credential: {
                  select: {
                    id: true,
                    accountTitle: true,
                    providerName: true,
                    category: true,
                    loginUsernameOrEmail: true,
                    vaultProvider: true,
                    vaultItemReference: true,
                    vaultItemUrl: true,
                    mfaStatus: true,
                    verificationStatus: true,
                  },
                },
              },
            }
          : false,
    },
  });

  if (!site) {
    throw AppError.notFound("Site not found.");
  }

  // RBAC check for non-founders
  if (user.role !== "CO_FOUNDER") {
    const isMember = site.members.some((m) => m.userId === user.id);
    const projectAccess=site.projectId?await prisma.project.count({where:{id:site.projectId,isArchived:false,OR:[{ownerId:user.id},{members:{some:{userId:user.id}}}]}}):0;
    if (!isMember&&!projectAccess) {
      throw AppError.forbidden("Access denied: You do not have permission to view this site.");
    }
  }

  return site;
}

/**
 * Create a new site (Co-Founder only).
 */
export async function createSite(user: AuthUser, data: SiteCreateInput) {
  await requireCoFounder(user);

  return await prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id,true);
    const clientId=await validateSiteContext(tx,data.clientId,data.projectId);
    const site = await tx.site.create({
      data: {
        name: data.name,
        description: data.description || null,
        primaryUrl: data.primaryUrl,
        siteType: data.siteType,
        isInternalProduct: data.isInternalProduct,
        clientId,
        projectId: data.projectId || null,
        verificationStatus: data.verificationStatus,
        healthStatus: data.healthStatus,
        healthCheckUrl: data.healthCheckUrl || null,
        statusMessage: data.statusMessage || null,
        createdById: user.id,
      },
    });

    // Automatically create a default Production environment
    await tx.siteEnvironment.create({
      data: {
        siteId: site.id,
        name: "Production",
        type: "PRODUCTION",
        url: data.primaryUrl,
        verificationStatus: "UNVERIFIED",
        healthStatus: "UNKNOWN",
      },
    });

    // Add members if specified
    if (data.memberUserIds && data.memberUserIds.length > 0) {
      await tx.siteMember.createMany({
        data: data.memberUserIds.map((userId) => ({
          siteId: site.id,
          userId,
          role: "OPERATOR",
        })),
        skipDuplicates: true,
      });
    }

    // Link domains if specified
    if (data.domainIds && data.domainIds.length > 0) {
      await tx.siteDomain.createMany({
        data: data.domainIds.map((domainId, idx) => ({
          siteId: site.id,
          domainId,
          isPrimary: idx === 0,
        })),
        skipDuplicates: true,
      });
    }

    // Activity log
    await tx.activityLog.create({
      data: {
        userId: user.id,
        action: ActivityAction.SITE_CREATED,
        entityType: EntityType.SITE,
        entityId: site.id,
        metadata: {
          name: site.name,
          primaryUrl: site.primaryUrl,
          siteType: site.siteType,
        },
      },
    });

    return site;
  });
}

/**
 * Update an existing site (Co-Founder only).
 */
export async function updateSite(user: AuthUser, id: string, data: SiteUpdateInput) {
  await requireCoFounder(user);

  const existing = await prisma.site.findUnique({ where: { id } });
  if (!existing) {
    throw AppError.notFound("Site not found.");
  }

  return await prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id,true);
    const clientId=await validateSiteContext(tx,data.clientId===undefined?existing.clientId:data.clientId,data.projectId===undefined?existing.projectId:data.projectId);
    const updated = await tx.site.update({
      where: { id },
      data: {
        name: data.name !== undefined ? data.name : undefined,
        description: data.description !== undefined ? data.description || null : undefined,
        primaryUrl: data.primaryUrl !== undefined ? data.primaryUrl : undefined,
        siteType: data.siteType !== undefined ? data.siteType : undefined,
        isInternalProduct:
          data.isInternalProduct !== undefined ? data.isInternalProduct : undefined,
        clientId,
        projectId: data.projectId !== undefined ? data.projectId || null : undefined,
        verificationStatus:
          data.verificationStatus !== undefined ? data.verificationStatus : undefined,
        healthStatus: data.healthStatus !== undefined ? data.healthStatus : undefined,
        healthCheckUrl:
          data.healthCheckUrl !== undefined ? data.healthCheckUrl || null : undefined,
        statusMessage:
          data.statusMessage !== undefined ? data.statusMessage || null : undefined,
      },
    });

    if (data.memberUserIds) {
      await tx.siteMember.deleteMany({ where: { siteId: id } });
      if (data.memberUserIds.length > 0) {
        await tx.siteMember.createMany({
          data: data.memberUserIds.map((userId) => ({
            siteId: id,
            userId,
            role: "OPERATOR",
          })),
          skipDuplicates: true,
        });
      }
    }

    if (data.domainIds) {
      await tx.siteDomain.deleteMany({ where: { siteId: id } });
      if (data.domainIds.length > 0) {
        await tx.siteDomain.createMany({
          data: data.domainIds.map((domainId, idx) => ({
            siteId: id,
            domainId,
            isPrimary: idx === 0,
          })),
          skipDuplicates: true,
        });
      }
    }

    await tx.activityLog.create({
      data: {
        userId: user.id,
        action: ActivityAction.SITE_UPDATED,
        entityType: EntityType.SITE,
        entityId: id,
        metadata: {
          name: updated.name,
        },
      },
    });

    return updated;
  });
}

/**
 * Archive a site (Co-Founder only).
 */
export async function archiveSite(user: AuthUser, id: string) {
  await requireCoFounder(user);

  const site = await prisma.site.findUnique({ where: { id } });
  if (!site) {
    throw AppError.notFound("Site not found.");
  }

  const archived = await prisma.site.update({
    where: { id },
    data: { isArchived: true },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.SITE_ARCHIVED,
      entityType: EntityType.SITE,
      entityId: id,
      metadata: { name: site.name },
    },
  });

  return archived;
}

/**
 * Ping site health with strict SSRF protection.
 */
export async function pingSiteHealth(
  user: AuthUser,
  siteId: string,
  customUrl?: string
) {
  const site = await prisma.site.findUnique({
    where: { id: siteId },
  });

  if (!site) {
    throw AppError.notFound("Site not found.");
  }

  const targetUrl = customUrl || site.healthCheckUrl || site.primaryUrl;

  const pingResult = await performSafeHealthCheck(targetUrl);

  let newHealth: SiteHealthStatus = SiteHealthStatus.UNKNOWN;
  if (pingResult.ok) {
    newHealth =
      pingResult.latencyMs > 2500
        ? SiteHealthStatus.DEGRADED
        : SiteHealthStatus.HEALTHY;
  } else {
    newHealth = SiteHealthStatus.DOWN;
  }

  const statusMsg = pingResult.error
    ? pingResult.error
    : `HTTP ${pingResult.status || 200} in ${pingResult.latencyMs}ms`;

  const updatedSite = await prisma.site.update({
    where: { id: siteId },
    data: {
      healthStatus: newHealth,
      lastCheckedAt: new Date(),
      statusMessage: statusMsg,
      verificationStatus: pingResult.ok
        ? SiteVerificationStatus.VERIFIED
        : SiteVerificationStatus.FAILED,
      lastVerifiedAt: pingResult.ok ? new Date() : undefined,
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.SITE_HEALTH_CHECKED,
      entityType: EntityType.SITE,
      entityId: siteId,
      metadata: {
        targetUrl,
        latencyMs: pingResult.latencyMs,
        healthStatus: newHealth,
        statusMessage: statusMsg,
      },
    },
  });

  return {
    site: updatedSite,
    pingResult,
  };
}

// ==========================================
// ENVIRONMENT SUB-RESOURCES
// ==========================================

export async function createSiteEnvironment(
  user: AuthUser,
  data: z.infer<typeof siteEnvironmentCreateSchema>
) {
  await requireCoFounder(user);

  return await prisma.siteEnvironment.create({
    data: {
      siteId: data.siteId,
      name: data.name,
      type: data.type,
      url: data.url,
      branchName: data.branchName || null,
      region: data.region || null,
      verificationStatus: data.verificationStatus,
      healthStatus: data.healthStatus,
    },
  });
}

export async function updateSiteEnvironment(
  user: AuthUser,
  id: string,
  data: z.infer<typeof siteEnvironmentUpdateSchema>
) {
  await requireCoFounder(user);

  return await prisma.siteEnvironment.update({
    where: { id },
    data,
  });
}

export async function deleteSiteEnvironment(user: AuthUser, id: string) {
  await requireCoFounder(user);

  return await prisma.siteEnvironment.delete({
    where: { id },
  });
}

// ==========================================
// COMPONENT SUB-RESOURCES
// ==========================================

export async function createSiteComponent(
  user: AuthUser,
  data: z.infer<typeof siteComponentCreateSchema>
) {
  await requireCoFounder(user);

  const component = await prisma.$transaction(async tx=>{
    await workflowActor(tx,user.id,true);await validateComponentContext(tx,data.siteId,data);
    return tx.siteComponent.create({
    data: {
      siteId: data.siteId,
      workspaceName:data.workspaceName,accountOwner:data.accountOwner,billingOwner:data.billingOwner,renewalDate:data.renewalDate,backupLocation:data.backupLocation,handoverResponsibility:data.handoverResponsibility,
      environmentId: data.environmentId || null,
      name: data.name,
      type: data.type,
      provider: data.provider,
      dashboardUrl: data.dashboardUrl || null,
      serviceUrl: data.serviceUrl || null,
      repositoryUrl: data.repositoryUrl || null,
      branchName: data.branchName || null,
      serviceIdentifier: data.serviceIdentifier || null,
      responsibleOwnerId: data.responsibleOwnerId || null,
      linkedCredentialId: data.linkedCredentialId || null,
      verificationStatus: data.verificationStatus,
      notes: data.notes || null,
    },
    });
  },{timeout:20000});

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.COMPONENT_CREATED,
      entityType: EntityType.SITE_COMPONENT,
      entityId: component.id,
      metadata: { name: component.name, provider: component.provider },
    },
  });

  return component;
}

export async function updateSiteComponent(
  user: AuthUser,
  id: string,
  data: z.infer<typeof siteComponentUpdateSchema>
) {
  await requireCoFounder(user);

  const updated = await prisma.$transaction(async tx=>{
    await workflowActor(tx,user.id,true);const existing=await tx.siteComponent.findUnique({where:{id},select:{siteId:true}});if(!existing)throw AppError.notFound('Component unavailable.');await validateComponentContext(tx,existing.siteId,data);
    return tx.siteComponent.update({
    where: { id },
    data,
    });
  },{timeout:20000});

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.COMPONENT_UPDATED,
      entityType: EntityType.SITE_COMPONENT,
      entityId: id,
      metadata: { name: updated.name },
    },
  });

  return updated;
}

export async function deleteSiteComponent(user: AuthUser, id: string) {
  await requireCoFounder(user);

  const deleted = await prisma.siteComponent.delete({
    where: { id },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.COMPONENT_UPDATED,
      entityType: EntityType.SITE_COMPONENT,
      entityId: id,
      metadata: { name: deleted.name, deleted: true },
    },
  });

  return deleted;
}

// ==========================================
// DOMAIN RECORDS
// ==========================================

export async function listDomainRecords(
  user: AuthUser,
  query: z.infer<typeof domainQuerySchema>
) {
  const { page, limit, search, renewalResponsibility, sslStatus, siteId } = query;
  const skip = (page - 1) * limit;

  const where: Prisma.DomainRecordWhereInput = { isArchived: false };

  if (renewalResponsibility) {
    where.renewalResponsibility = renewalResponsibility;
  }

  if (sslStatus) {
    where.sslStatus = sslStatus;
  }

  if (siteId) {
    where.siteLinks = {
      some: { siteId },
    };
  }

  if (search && search.trim() !== "") {
    const s = search.trim();
    where.OR = [
      { domainName: { contains: s, mode: "insensitive" } },
      { registrar: { contains: s, mode: "insensitive" } },
      { dnsProvider: { contains: s, mode: "insensitive" } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.domainRecord.count({ where }),
    prisma.domainRecord.findMany({
      where,
      skip,
      take: limit,
      orderBy: { expiresAt: "asc" },
      include: {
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
      },
    }),
  ]);

  return {
    data: items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getDomainById(user: AuthUser, id: string) {
  const domain = await prisma.domainRecord.findUnique({
    where: { id },
    include: {
      siteLinks: {
        include: {
          site: true,
        },
      },
      linkedCredential:
        user.role === "CO_FOUNDER"
          ? {
              select: {
                id: true,
                accountTitle: true,
                providerName: true,
                category: true,
              },
            }
          : false,
    },
  });

  if (!domain) {
    throw AppError.notFound("Domain record not found.");
  }

  return domain;
}

export async function createDomainRecord(
  user: AuthUser,
  data: z.infer<typeof domainRecordCreateSchema>
) {
  await requireCoFounder(user);

  return await prisma.$transaction(async (tx) => {
    const domain = await tx.domainRecord.create({
      data: {
        domainName: data.domainName.toLowerCase(),
        registrar: data.registrar,
        dnsProvider: data.dnsProvider,
        nameservers: data.nameservers || [],
        registeredAt: data.registeredAt || null,
        expiresAt: data.expiresAt || null,
        autoRenew: data.autoRenew,
        renewalResponsibility: data.renewalResponsibility,
        sslStatus: data.sslStatus,
        sslExpiresAt: data.sslExpiresAt || null,
        verificationStatus: data.verificationStatus,
        accountOwner: data.accountOwner || null,
        linkedCredentialId: data.linkedCredentialId || null,
        notes: data.notes || null,
        createdById: user.id,
      },
    });

    if (data.siteIds && data.siteIds.length > 0) {
      await tx.siteDomain.createMany({
        data: data.siteIds.map((siteId) => ({
          siteId,
          domainId: domain.id,
        })),
        skipDuplicates: true,
      });
    }

    await tx.activityLog.create({
      data: {
        userId: user.id,
        action: ActivityAction.DOMAIN_CREATED,
        entityType: EntityType.DOMAIN,
        entityId: domain.id,
        metadata: {
          domainName: domain.domainName,
          registrar: domain.registrar,
        },
      },
    });

    return domain;
  });
}

export async function updateDomainRecord(
  user: AuthUser,
  id: string,
  data: z.infer<typeof domainRecordUpdateSchema>
) {
  await requireCoFounder(user);

  return await prisma.$transaction(async (tx) => {
    const updated = await tx.domainRecord.update({
      where: { id },
      data: {
        domainName: data.domainName ? data.domainName.toLowerCase() : undefined,
        registrar: data.registrar !== undefined ? data.registrar : undefined,
        dnsProvider: data.dnsProvider !== undefined ? data.dnsProvider : undefined,
        nameservers: data.nameservers !== undefined ? data.nameservers : undefined,
        registeredAt: data.registeredAt !== undefined ? data.registeredAt || null : undefined,
        expiresAt: data.expiresAt !== undefined ? data.expiresAt || null : undefined,
        autoRenew: data.autoRenew !== undefined ? data.autoRenew : undefined,
        renewalResponsibility:
          data.renewalResponsibility !== undefined ? data.renewalResponsibility : undefined,
        sslStatus: data.sslStatus !== undefined ? data.sslStatus : undefined,
        sslExpiresAt: data.sslExpiresAt !== undefined ? data.sslExpiresAt || null : undefined,
        verificationStatus:
          data.verificationStatus !== undefined ? data.verificationStatus : undefined,
        accountOwner: data.accountOwner !== undefined ? data.accountOwner || null : undefined,
        linkedCredentialId:
          data.linkedCredentialId !== undefined ? data.linkedCredentialId || null : undefined,
        notes: data.notes !== undefined ? data.notes || null : undefined,
      },
    });

    if (data.siteIds) {
      await tx.siteDomain.deleteMany({ where: { domainId: id } });
      if (data.siteIds.length > 0) {
        await tx.siteDomain.createMany({
          data: data.siteIds.map((siteId) => ({
            siteId,
            domainId: id,
          })),
          skipDuplicates: true,
        });
      }
    }

    await tx.activityLog.create({
      data: {
        userId: user.id,
        action: ActivityAction.DOMAIN_UPDATED,
        entityType: EntityType.DOMAIN,
        entityId: id,
        metadata: { domainName: updated.domainName },
      },
    });

    return updated;
  });
}

export async function deleteDomainRecord(user: AuthUser, id: string, reason = "Domain record archived") {
  await requireCoFounder(user);

  const { archiveBusinessRecord } = await import("@/lib/services/archive.service");
  const entry = await archiveBusinessRecord(user, {
    entityType: EntityType.DOMAIN,
    entityId: id,
    reason,
  });

  return { id, archived: true, archiveEntryId: entry.id };
}
