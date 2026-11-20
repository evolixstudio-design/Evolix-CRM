import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface EncryptedCredentialSecret {
  keyVersion: string;
  ciphertext: string;
  iv: string;
  authTag: string;
}

const unavailable = () => new Error("Credential secret encryption is unavailable.");

/** Versions must be retained while any stored record still uses their key. */
export function parseCredentialEncryptionKey(raw: string | undefined, active: string | undefined, version = active) {
  try {
    if (!raw || !active || !version || !/^[a-zA-Z0-9_-]{1,32}$/.test(active) || !/^[a-zA-Z0-9_-]{1,32}$/.test(version)) throw unavailable();
    const keys: unknown = JSON.parse(raw);
    if (!keys || typeof keys !== "object" || Array.isArray(keys)) throw unavailable();
    const encoded = (keys as Record<string, unknown>)[version];
    if (typeof encoded !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) throw unavailable();
    const key = Buffer.from(encoded, "base64");
    if (key.length !== 32 || key.toString("base64") !== encoded) { key.fill(0); throw unavailable(); }
    return { key, version };
  } catch { throw unavailable(); }
}

export function credentialEncryptionKey(version?: string) {
  return parseCredentialEncryptionKey(process.env.CREDENTIAL_ENCRYPTION_KEYS, process.env.CREDENTIAL_ENCRYPTION_ACTIVE_KEY, version);
}

export function credentialEncryptionConfigured(): boolean {
  try { const { key } = credentialEncryptionKey(); key.fill(0); return true; } catch { return false; }
}

function aad(credentialId: string, version: string) {
  return Buffer.from(`evolix-credential-secret:v1:${credentialId.toLowerCase()}:${version}`, "utf8");
}

export function encryptCredentialSecret(value: string, credentialId: string, key: Buffer, keyVersion: string): EncryptedCredentialSecret {
  const plaintext = Buffer.from(value, "utf8");
  try {
    if (key.length !== 32) throw unavailable();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad(credentialId, keyVersion));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return { keyVersion, ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64") };
  } catch { throw unavailable(); } finally { plaintext.fill(0); }
}

export function decryptCredentialSecret(value: EncryptedCredentialSecret, credentialId: string, key: Buffer): string {
  let plaintext: Buffer | undefined;
  let decoded: Buffer | undefined;
  try {
    const iv = Buffer.from(value.iv, "base64");
    const tag = Buffer.from(value.authTag, "base64");
    if (key.length !== 32 || iv.length !== 12 || tag.length !== 16) throw unavailable();
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(aad(credentialId, value.keyVersion));
    decipher.setAuthTag(tag);
    decoded = decipher.update(Buffer.from(value.ciphertext, "base64"));
    plaintext = Buffer.concat([decoded, decipher.final()]);
    return plaintext.toString("utf8");
  } catch { throw unavailable(); } finally { plaintext?.fill(0); decoded?.fill(0); }
}
