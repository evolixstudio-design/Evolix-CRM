import { z } from "zod";
import {
  CredentialCategory,
  VaultProvider,
  MfaStatus,
  CredentialVerificationStatus,
} from "@prisma/client";

// Regex detecting plaintext passwords, api tokens, or private keys
const SENSITIVE_KEYWORD_REGEX =
  /(?:password|passwd|\bpwd\b|api[-_]?secret|private[-_]?key|bearer\s+[a-z0-9._~+/-]+|ghp_[a-z0-9]{36}|sk_live_[a-z0-9]+|begin\s+(?:rsa|dsa|ec|openssh|encrypted)?\s*private\s+key)/i;

export function containsRawSecret(val?: string | null): boolean {
  if (!val) return false;
  return SENSITIVE_KEYWORD_REGEX.test(val);
}

// Custom vault URI or HTTPS URL
const VAULT_URI_REGEX =
  /^(https:\/\/|bitwarden:\/\/|onepassword:\/\/|keepass:\/\/|vault:\/\/)/i;

export const credentialCreateSchema = z.object({
  accountTitle: z
    .string()
    .min(2, "Account title must be at least 2 characters")
    .refine((val) => !containsRawSecret(val), {
      message: "Security violation: Plaintext passwords or secrets are strictly forbidden.",
    }),
  providerName: z.string().min(2, "Provider name must be at least 2 characters"),
  category: z.nativeEnum(CredentialCategory),
  loginUrl: z.string().url("Login URL must be a valid URL").optional().or(z.literal("")).nullable(),
  loginUsernameOrEmail: z
    .string()
    .min(1, "Username or email is required")
    .refine((val) => !containsRawSecret(val), {
      message: "Security violation: Plaintext passwords or secrets are strictly forbidden.",
    }),
  vaultProvider: z.nativeEnum(VaultProvider).default(VaultProvider.BITWARDEN),
  vaultItemReference: z.string().optional().nullable(),
  vaultItemUrl: z
    .string()
    .refine((val) => !val || VAULT_URI_REGEX.test(val), {
      message:
        "Vault link must be a valid vault URI (e.g. bitwarden://, onepassword://, or https://)",
    })
    .optional()
    .nullable(),
  mfaStatus: z.nativeEnum(MfaStatus).default(MfaStatus.UNKNOWN),
  accountOwner: z
    .string()
    .optional()
    .nullable()
    .refine((val) => !containsRawSecret(val), {
      message: "Security violation: Plaintext passwords or secrets are strictly forbidden.",
    }),
  isSharedAgencyAccount: z.boolean().default(false),
  verificationStatus: z
    .nativeEnum(CredentialVerificationStatus)
    .default(CredentialVerificationStatus.UNVERIFIED),
  rotationScheduleDays: z.coerce.number().int().positive().optional().nullable(),
  notes: z
    .string()
    .optional()
    .nullable()
    .refine((val) => !containsRawSecret(val), {
      message: "Security violation: Plaintext passwords or secrets are strictly forbidden.",
    }),

  clientIds: z.array(z.string().uuid()).optional().default([]),
  projectIds: z.array(z.string().uuid()).optional().default([]),
  siteIds: z.array(z.string().uuid()).optional().default([]),
  componentIds: z.array(z.string().uuid()).optional().default([]),
  authorizedUsers: z
    .array(
      z.object({
        userId: z.string().uuid(),
        role: z.string().default("VIEWER"),
        notes: z.string().optional().nullable(),
      })
    )
    .optional()
    .default([]),
});

export const credentialUpdateSchema = credentialCreateSchema.partial();

export const credentialQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  search: z.string().optional(),
  category: z.nativeEnum(CredentialCategory).optional(),
  vaultProvider: z.nativeEnum(VaultProvider).optional(),
  verificationStatus: z.nativeEnum(CredentialVerificationStatus).optional(),
  clientId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  isSharedAgencyAccount: z.coerce.boolean().optional(),
  isArchived: z.coerce.boolean().optional().default(false),
});

export const credentialGrantAccessSchema = z.object({
  userId: z.string().uuid("Invalid user ID"),
  role: z.string().default("VIEWER"),
  notes: z.string().optional().nullable(),
});
