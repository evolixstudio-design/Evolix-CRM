import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { encryptCredentialSecret, decryptCredentialSecret, parseCredentialEncryptionKey } from "../lib/security/credential-encryption";

const key = randomBytes(32);
const secondKey = randomBytes(32);
const id = randomUUID();
const value = `SYNTHETIC_ONLY_${randomUUID()}\nUnicode: नमस्ते`;
try {
  const first = encryptCredentialSecret(value, id, key, "v1");
  const second = encryptCredentialSecret(value, id, key, "v1");
  assert.equal(decryptCredentialSecret(first, id, key), value);
  assert.equal(decryptCredentialSecret(first, id.toUpperCase(), key), value, "UUID casing must not break record binding");
  assert.notEqual(first.iv, second.iv, "Each encryption needs a new random nonce");
  assert.notEqual(first.ciphertext, second.ciphertext);
  assert.equal(JSON.stringify(first).includes(value), false);
  assert.throws(() => decryptCredentialSecret(first, randomUUID(), key), /unavailable/);
  assert.throws(() => decryptCredentialSecret(first, id, secondKey), /unavailable/);
  const tag = Buffer.from(first.authTag, "base64"); tag[0] ^= 1;
  assert.throws(() => decryptCredentialSecret({ ...first, authTag: tag.toString("base64") }, id, key), /unavailable/);
  const ciphertext = Buffer.from(first.ciphertext, "base64"); ciphertext[0] ^= 1;
  assert.throws(() => decryptCredentialSecret({ ...first, ciphertext: ciphertext.toString("base64") }, id, key), /unavailable/);
  assert.throws(() => decryptCredentialSecret({ ...first, keyVersion: "v2" }, id, key), /unavailable/);
  const raw = JSON.stringify({ v1: key.toString("base64"), v2: secondKey.toString("base64") });
  const old = parseCredentialEncryptionKey(raw, "v2", "v1");
  try { assert.equal(decryptCredentialSecret(first, id, old.key), value, "Rotation must retain decryption with an older version"); }
  finally { old.key.fill(0); }
  for (const malformed of [undefined, "not-json", "[]", JSON.stringify({ v1: "short" }), JSON.stringify({ v1: "!".repeat(44) })]) {
    assert.throws(() => parseCredentialEncryptionKey(malformed, "v1"), /^Error: Credential secret encryption is unavailable\.$/);
  }
  console.log("PASS: credential AES-GCM roundtrip, nonce uniqueness, UUID binding, tamper rejection, old-version decryption and fail-closed key parsing. No database or provider access.");
} finally { key.fill(0); secondKey.fill(0); }
