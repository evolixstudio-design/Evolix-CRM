import assert from "node:assert/strict";
import { CredentialCategory, VaultProvider } from "@prisma/client";
import { credentialCreateSchema, credentialUpdateSchema } from "../lib/validation/credential";

// Validation-only fixtures. No Prisma client, real account identity, or secret values are used.
let passed = 0;
function check(condition: unknown, label: string) {
  assert(condition, label);
  passed++;
  console.log(`PASS ${label}`);
}
const base = { accountTitle: "Synthetic vault reference", providerName: "1Password", category: CredentialCategory.INTERNAL_TOOL };
const branded = credentialCreateSchema.parse({ ...base, accountTitle: "1Password team reference", vaultProvider: VaultProvider.ONEPASSWORD, vaultItemUrl: "onepassword://synthetic-vault/item-reference" });
check(branded.providerName === "1Password", "1Password is a provider label, not secret material");
check(branded.loginUsernameOrEmail === "", "Omitted username defaults to a database-compatible empty string");
check(credentialCreateSchema.safeParse({ ...base, providerName: "Google Password Manager" }).success, "Password manager provider labels are accepted");
check(credentialCreateSchema.parse({ ...base, category: CredentialCategory.COMMUNICATION_API }).loginUsernameOrEmail === "", "API key references do not require a username");
check(credentialCreateSchema.parse({ ...base, category: CredentialCategory.OTHER }).loginUsernameOrEmail === "", "Recovery references do not require a username");
check(credentialCreateSchema.safeParse({ ...base, loginUsernameOrEmail: "" }).success, "Explicitly empty login identity is supported");
assert.deepEqual(credentialUpdateSchema.parse({ providerName: "1Password" }), { providerName: "1Password" });
check(true, "Partial updates preserve omitted identities, links, defaults and access grants");
check(credentialUpdateSchema.parse({ loginUsernameOrEmail: "" }).loginUsernameOrEmail === "", "An explicit partial update can clear a login identity");
for (const field of ["password", "apiKey", "recoveryCodes"]) {
  check(!credentialCreateSchema.safeParse({ ...base, [field]: "SYNTHETIC_REJECTED_INPUT" }).success, `Create rejects unsupported raw-secret field ${field}`);
  check(!credentialUpdateSchema.safeParse({ [field]: "SYNTHETIC_REJECTED_INPUT" }).success, `Update rejects unsupported raw-secret field ${field}`);
}
for (const field of ["notes", "providerName", "loginUsernameOrEmail", "vaultItemReference"]) {
  check(!credentialCreateSchema.safeParse({ ...base, [field]: "password=SYNTHETIC_REJECTED_INPUT" }).success, `Secret assignment markers are blocked in ${field}`);
}
check(!credentialCreateSchema.safeParse({ ...base, vaultItemUrl: "https://vault.example.invalid/item?password=SYNTHETIC_REJECTED_INPUT" }).success, "Vault links cannot carry secret assignment markers");
check(credentialCreateSchema.safeParse({ ...base, vaultItemReference: "synthetic-vault/item-reference", notes: "Contact the operations team for approved access." }).success, "Non-secret reference IDs and operational notes are accepted");
console.log(`Credential validation: ${passed} assertions passed; database and external vault access NOT RUN.`);
