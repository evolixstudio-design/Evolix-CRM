import { z } from "zod";

export const credentialSecretRevealSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
}).strict();

export const credentialSecretStoreSchema = credentialSecretRevealSchema.extend({
  secret: z.string().min(1, "Enter a secret to encrypt.").max(16384),
});
