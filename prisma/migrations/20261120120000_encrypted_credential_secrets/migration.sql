-- Additive: existing external-vault registry rows remain unchanged.
CREATE TABLE "credential_secrets" (
  "credentialId" UUID NOT NULL,
  "keyVersion" TEXT NOT NULL,
  "ciphertext" TEXT NOT NULL,
  "iv" TEXT NOT NULL,
  "authTag" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "credential_secrets_pkey" PRIMARY KEY ("credentialId"),
  CONSTRAINT "credential_secrets_credentialId_fkey" FOREIGN KEY ("credentialId")
    REFERENCES "credential_registries"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
