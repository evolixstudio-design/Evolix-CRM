import {webUrlSchema} from "./web-url";
import { patchSchema } from "./patch";
import { z } from "zod";
import {
  SiteType,
  SiteVerificationStatus,
  SiteHealthStatus,
  EnvironmentType,
  ComponentType,
  RenewalResponsibility,
  SslStatus,
} from "@prisma/client";

export const siteCreateSchema = z.object({
  name: z.string().min(2, "Site name must be at least 2 characters"),
  description: z.string().optional().nullable(),
  primaryUrl: webUrlSchema,
  siteType: z.nativeEnum(SiteType).default(SiteType.CLIENT_PROJECT),
  isInternalProduct: z.boolean().default(false),
  clientId: z.string().uuid("Invalid client ID").optional().nullable(),
  projectId: z.string().uuid("Invalid project ID").optional().nullable(),
  verificationStatus: z
    .nativeEnum(SiteVerificationStatus)
    .default(SiteVerificationStatus.UNVERIFIED),
  healthStatus: z.nativeEnum(SiteHealthStatus).default(SiteHealthStatus.UNKNOWN),
  healthCheckUrl: webUrlSchema.optional().or(z.literal("")).nullable(),
  statusMessage: z.string().optional().nullable(),
  memberUserIds: z.array(z.string().uuid()).optional().default([]),
  domainIds: z.array(z.string().uuid()).optional().default([]),
});

export const siteUpdateSchema = patchSchema(siteCreateSchema);

export const siteQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  search: z.string().optional(),
  siteType: z.nativeEnum(SiteType).optional(),
  isInternalProduct: z.coerce.boolean().optional(),
  verificationStatus: z.nativeEnum(SiteVerificationStatus).optional(),
  healthStatus: z.nativeEnum(SiteHealthStatus).optional(),
  needsAttention: z.enum(['true','false']).transform(value=>value==='true').optional(),
  clientId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  isArchived: z.coerce.boolean().optional().default(false),
});

export const siteEnvironmentCreateSchema = z.object({
  siteId: z.string().uuid(),
  name: z.string().min(1, "Environment name is required"),
  type: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  url: webUrlSchema,
  branchName: z.string().optional().nullable(),
  region: z.string().optional().nullable(),
  verificationStatus: z
    .nativeEnum(SiteVerificationStatus)
    .default(SiteVerificationStatus.UNVERIFIED),
  healthStatus: z.nativeEnum(SiteHealthStatus).default(SiteHealthStatus.UNKNOWN),
});

export const siteEnvironmentUpdateSchema = patchSchema(siteEnvironmentCreateSchema.omit({ siteId: true }));

export const siteComponentCreateSchema = z.object({
  workspaceName:z.string().trim().max(200).optional().nullable(),
  accountOwner:z.string().trim().max(200).optional().nullable(),
  billingOwner:z.string().trim().max(200).optional().nullable(),
  renewalDate:z.coerce.date().optional().nullable(),
  backupLocation:z.string().trim().max(2000).optional().nullable(),
  handoverResponsibility:z.string().trim().max(500).optional().nullable(),
  siteId: z.string().uuid(),
  environmentId: z.string().uuid().optional().nullable(),
  name: z.string().min(1, "Component name is required"),
  type: z.nativeEnum(ComponentType).default(ComponentType.FRONTEND_HOSTING),
  provider: z.string().min(1, "Provider is required (e.g. Vercel, AWS, Neon)"),
  dashboardUrl: webUrlSchema.optional().or(z.literal("")).nullable(),
  serviceUrl: webUrlSchema.optional().or(z.literal("")).nullable(),
  repositoryUrl: webUrlSchema.optional().or(z.literal("")).nullable(),
  branchName: z.string().optional().nullable(),
  serviceIdentifier: z.string().optional().nullable(),
  responsibleOwnerId: z.string().uuid().optional().nullable(),
  linkedCredentialId: z.string().uuid().optional().nullable(),
  verificationStatus: z
    .nativeEnum(SiteVerificationStatus)
    .default(SiteVerificationStatus.UNVERIFIED),
  notes: z.string().optional().nullable(),
});

export const siteComponentUpdateSchema = patchSchema(siteComponentCreateSchema.omit({ siteId: true }));

export const domainRecordCreateSchema = z.object({
  domainName: z
    .string()
    .min(3, "Domain name is required")
    .regex(
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/i,
      "Invalid domain name format (e.g. domain.com or sub.domain.com)"
    ),
  registrar: z.string().min(1, "Registrar is required"),
  dnsProvider: z.string().min(1, "DNS provider is required"),
  nameservers: z.array(z.string()).optional().default([]),
  registeredAt: z.coerce.date().optional().nullable(),
  expiresAt: z.coerce.date().optional().nullable(),
  autoRenew: z.boolean().default(false),
  renewalResponsibility: z
    .nativeEnum(RenewalResponsibility)
    .default(RenewalResponsibility.EVOLIX_AGENCY),
  sslStatus: z.nativeEnum(SslStatus).default(SslStatus.UNVERIFIED),
  sslExpiresAt: z.coerce.date().optional().nullable(),
  verificationStatus: z
    .nativeEnum(SiteVerificationStatus)
    .default(SiteVerificationStatus.UNVERIFIED),
  accountOwner: z.string().optional().nullable(),
  linkedCredentialId: z.string().uuid().optional().nullable(),
  notes: z.string().optional().nullable(),
  siteIds: z.array(z.string().uuid()).optional().default([]),
});

export const domainRecordUpdateSchema = patchSchema(domainRecordCreateSchema);

export const domainQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  search: z.string().optional(),
  renewalResponsibility: z.nativeEnum(RenewalResponsibility).optional(),
  sslStatus: z.nativeEnum(SslStatus).optional(),
  verificationStatus: z.nativeEnum(SiteVerificationStatus).optional(),
  siteId: z.string().uuid().optional(),
});
