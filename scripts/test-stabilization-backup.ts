import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { BackupPayload } from "../lib/services/backup.service";

async function main() {
  let databaseCalls = 0;
  let userSelect: Record<string, boolean> | undefined;
  const profile = { id: "synthetic-user", name: "Synthetic User", passwordHash: "SYNTHETIC_HASH", role: "EMPLOYEE" };
  const originalPrisma = (globalThis as any).prisma;
  const failDatabase = () => { databaseCalls++; throw new Error("Database access prohibited in this test"); };
  const fakePrisma = new Proxy({
    user: { findMany: async (args: { select: Record<string, boolean> }) => { userSelect = args.select; return [profile]; } },
  }, {
    get(target, key) {
      if (key in target) return target[key as keyof typeof target];
      if (typeof key === "string" && key.startsWith("$")) return failDatabase;
      return new Proxy({}, { get: () => failDatabase });
    },
  });
  (globalThis as any).prisma = fakePrisma;
  try {
    const { BackupService, RESTORE_DISABLED_MESSAGE } = await import("../lib/services/backup.service");
    const makePayload = (data: unknown) => ({
      metadata: { version: "1.0.0", generatedAt: "2026-11-20T00:00:00.000Z", checksum: createHash("sha256").update(JSON.stringify(data)).digest("hex") },
      data,
    });
    const invalid = [null, [], {}, { data: {} }, "{", makePayload({}), makePayload({ unknown: [] }), makePayload({ users: [null] }), makePayload({ users: "invalid" })];
    for (const input of invalid) assert.equal(BackupService.inspectBackup(input).isValid, false, `Must reject ${JSON.stringify(input)}`);

    const valid = makePayload({ users: [{ id: "synthetic-user", name: "Synthetic User" }] });
    const inspected = BackupService.inspectBackup(JSON.stringify(valid));
    assert.equal(inspected.isValid, true);
    assert.equal(inspected.checksumValid, true);
    assert.equal(inspected.compatibility, "PARTIAL", "Legacy exports must never claim complete recovery coverage");
    assert.equal(inspected.totalRecords, 1);
    valid.data.users[0].name = "Changed";
    assert.equal(BackupService.inspectBackup(valid).isValid, false, "Changed records must invalidate the checksum");

    for (const mode of ["CLEAN_RESTORE", "MERGE"] as const) {
      const result = await BackupService.restoreBackup(makePayload({ users: [profile] }) as BackupPayload, { mode });
      assert.equal(result.success, false);
      assert.deepEqual(result.errors, [RESTORE_DISABLED_MESSAGE]);
      assert.deepEqual(result.recordsProcessed, {});
      assert.equal(result.totalInserted + result.totalUpdated, 0);
    }
    assert.equal(databaseCalls, 0, "Both restore modes must be blocked before any database access");

    const exported = await BackupService.createBackup({ modules: ["users"] });
    assert.ok(userSelect?.id);
    assert.equal(userSelect?.passwordHash, undefined, "Do not select password hashes from the database");
    assert.equal(JSON.stringify(exported).includes("SYNTHETIC_HASH"), false, "Serialization must also omit authentication material");
    assert.equal(exported.metadata.exportScope, "LEGACY_PARTIAL");
    assert.equal(BackupService.inspectBackup(exported).isValid, true, "New exports retain checksum compatibility");
    await assert.rejects(() => BackupService.createBackup({ modules: ["unsupported"] }));
    assert.equal(databaseCalls, 0);
    console.log("PASS: backup inspection, blocked clean/merge restores, user-secret omission, export scope and module validation (no database access).");
  } finally {
    (globalThis as any).prisma = originalPrisma;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
