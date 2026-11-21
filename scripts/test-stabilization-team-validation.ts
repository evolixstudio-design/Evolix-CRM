import assert from "node:assert/strict";
import { userCreateSchema } from "../lib/validation/team";
const base = { name: "Synthetic account", email: "synthetic-team@example.invalid" };
let checks = 0;
const check = (condition: unknown, name: string) => { assert(condition, name); checks++; console.log(`PASS ${name}`); };
for (const password of [undefined, "", "short", " ".repeat(20), "x".repeat(73), "界".repeat(25), "😀".repeat(8)]) {
  check(!userCreateSchema.safeParse({ ...base, ...(password === undefined ? {} : { password }) }).success, "Missing, weak or bcrypt-truncated initial passwords are rejected");
}
const password = "synthetic passphrase for validation";
check(userCreateSchema.safeParse({ ...base, password }).success, "A deliberately entered passphrase is accepted");
check(userCreateSchema.safeParse({ ...base, password: "界".repeat(24) }).success, "Valid Unicode passphrase at exactly 72 UTF-8 bytes is accepted");
check(userCreateSchema.safeParse({ ...base, password: "x".repeat(72) }).success, "Full 72-byte ASCII password is accepted without truncation");
check(!userCreateSchema.safeParse({ ...base, password, role: "CO_FOUNDER" }).success, "Team creation cannot manufacture a founder role");
check(!userCreateSchema.safeParse({ ...base, password, passwordHash: "untrusted" }).success, "Caller-supplied password hashes are rejected");
check(!userCreateSchema.safeParse({ ...base, password, name: "   " }).success, "Whitespace-only names are rejected");
const parsed = userCreateSchema.parse({ ...base, password, email: "  SYNTHETIC-TEAM@EXAMPLE.INVALID  " });
check(parsed.email === base.email && parsed.password === password, "Identity is normalized while password text is preserved");
console.log(`Team validation: ${checks} assertions passed; no database or account writes.`);
