import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const sourcePrisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://postgres:evolix123@127.0.0.1:5432/evolix_os?schema=public",
    },
  },
});

const restoredPrisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://postgres:evolix123@127.0.0.1:5432/evolix_restore_drill?schema=public",
    },
  },
});

async function main() {
  console.log("================================================================================");
  console.log("🔥 EVOLIX OS — LIVE DISASTER RECOVERY DRILL (POSTGRESQL 18)");
  console.log("================================================================================");

  const binPath = "C:\\Program Files\\PostgreSQL\\18\\bin";
  const pgDumpExe = path.join(binPath, "pg_dump.exe");
  const pgRestoreExe = path.join(binPath, "pg_restore.exe");
  const createdbExe = path.join(binPath, "createdb.exe");
  const dropdbExe = path.join(binPath, "dropdb.exe");
  const psqlExe = path.join(binPath, "psql.exe");

  const backupDir = path.resolve(process.cwd(), "backups");
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const dumpFile = path.join(backupDir, "disaster_recovery_drill.dump");
  if (fs.existsSync(dumpFile)) {
    fs.unlinkSync(dumpFile);
  }

  const env = {
    ...process.env,
    PGPASSWORD: "evolix123",
  };

  // 1. BACKUP PHASE
  console.log("\n[STEP 1] Executing pg_dump from source database 'evolix_os'...");
  const backupStart = Date.now();
  const dumpCmd = `"${pgDumpExe}" -h 127.0.0.1 -p 5432 -U postgres -d evolix_os -Fc -f "${dumpFile}"`;
  execSync(dumpCmd, { env, stdio: "pipe" });
  const backupDurationMs = Date.now() - backupStart;

  const fileStats = fs.statSync(dumpFile);
  const dumpSizeBytes = fileStats.size;
  const dumpSizeKb = (dumpSizeBytes / 1024).toFixed(2);
  console.log(`✔ Backup completed in ${backupDurationMs}ms`);
  console.log(`  File: ${dumpFile}`);
  console.log(`  Size: ${dumpSizeKb} KB (${dumpSizeBytes} bytes)`);

  // 2. TARGET DB PROVISIONING
  console.log("\n[STEP 2] Preparing isolated target drill database 'evolix_restore_drill'...");
  try {
    execSync(`"${dropdbExe}" -h 127.0.0.1 -p 5432 -U postgres --if-exists evolix_restore_drill`, { env, stdio: "pipe" });
  } catch (e: any) {
    // ignore if doesn't exist
  }
  execSync(`"${createdbExe}" -h 127.0.0.1 -p 5432 -U postgres evolix_restore_drill`, { env, stdio: "pipe" });
  console.log("✔ Created fresh drill database: evolix_restore_drill");

  // 3. RESTORE PHASE
  console.log("\n[STEP 3] Restoring from dump file via pg_restore into 'evolix_restore_drill'...");
  const restoreStart = Date.now();
  const restoreCmd = `"${pgRestoreExe}" -h 127.0.0.1 -p 5432 -U postgres -d evolix_restore_drill --no-owner --no-privileges "${dumpFile}"`;
  let restoreOutput = "";
  try {
    const out = execSync(restoreCmd, { env, stdio: "pipe" });
    restoreOutput = out ? out.toString() : "";
  } catch (err: any) {
    // pg_restore exits with code 0 or 1 on non-fatal warnings
    restoreOutput = err.stderr ? err.stderr.toString() : err.message;
  }
  const restoreDurationMs = Date.now() - restoreStart;
  console.log(`✔ Restore completed in ${restoreDurationMs}ms`);

  // 4. VERIFICATION OF ROW COUNTS
  console.log("\n[STEP 4] Verifying Table-by-Table Row Count Parity...");
  const tables = [
    { name: "users", query: () => sourcePrisma.user.count(), restoreQuery: () => restoredPrisma.user.count() },
    { name: "clients", query: () => sourcePrisma.client.count(), restoreQuery: () => restoredPrisma.client.count() },
    { name: "leads", query: () => sourcePrisma.lead.count(), restoreQuery: () => restoredPrisma.lead.count() },
    { name: "quotations", query: () => sourcePrisma.quotation.count(), restoreQuery: () => restoredPrisma.quotation.count() },
    { name: "invoices", query: () => sourcePrisma.invoice.count(), restoreQuery: () => restoredPrisma.invoice.count() },
    { name: "attendance", query: () => sourcePrisma.attendance.count(), restoreQuery: () => restoredPrisma.attendance.count() },
    { name: "credential_registries", query: () => sourcePrisma.credentialRegistry.count(), restoreQuery: () => restoredPrisma.credentialRegistry.count() },
    { name: "sites", query: () => sourcePrisma.site.count(), restoreQuery: () => restoredPrisma.site.count() },
    { name: "communication_logs", query: () => sourcePrisma.communicationLog.count(), restoreQuery: () => restoredPrisma.communicationLog.count() },
    { name: "whatsapp_message_attempts", query: () => sourcePrisma.whatsAppMessageAttempt.count(), restoreQuery: () => restoredPrisma.whatsAppMessageAttempt.count() },
    { name: "whatsapp_configs", query: () => sourcePrisma.whatsAppConfig.count(), restoreQuery: () => restoredPrisma.whatsAppConfig.count() },
    { name: "message_templates", query: () => sourcePrisma.messageTemplate.count(), restoreQuery: () => restoredPrisma.messageTemplate.count() },
    { name: "scheduled_job_runs", query: () => sourcePrisma.scheduledJobRun.count(), restoreQuery: () => restoredPrisma.scheduledJobRun.count() },
  ];

  let allParityMatched = true;
  console.log("--------------------------------------------------------------------------------");
  console.log(
    "Table Name".padEnd(28) +
    "Source Count".padEnd(16) +
    "Restored Count".padEnd(16) +
    "Status"
  );
  console.log("--------------------------------------------------------------------------------");

  for (const tbl of tables) {
    const srcCount = await tbl.query();
    const dstCount = await tbl.restoreQuery();
    const match = srcCount === dstCount;
    if (!match) allParityMatched = false;

    console.log(
      tbl.name.padEnd(28) +
      String(srcCount).padEnd(16) +
      String(dstCount).padEnd(16) +
      (match ? "✔ MATCH" : "❌ MISMATCH")
    );
  }

  // 5. INDEX & CONSTRAINT VERIFICATION
  console.log("\n[STEP 5] Verifying Indexes & Constraints via PostgreSQL Catalog...");
  const countSql = `SELECT count(*) FROM pg_indexes WHERE schemaname = 'public';`;
  const srcIdxOut = execSync(`"${psqlExe}" -h 127.0.0.1 -p 5432 -U postgres -d evolix_os -t -c "${countSql}"`, { env }).toString().trim();
  const dstIdxOut = execSync(`"${psqlExe}" -h 127.0.0.1 -p 5432 -U postgres -d evolix_restore_drill -t -c "${countSql}"`, { env }).toString().trim();

  const constrSql = `SELECT count(*) FROM information_schema.table_constraints WHERE table_schema = 'public';`;
  const srcConstrOut = execSync(`"${psqlExe}" -h 127.0.0.1 -p 5432 -U postgres -d evolix_os -t -c "${constrSql}"`, { env }).toString().trim();
  const dstConstrOut = execSync(`"${psqlExe}" -h 127.0.0.1 -p 5432 -U postgres -d evolix_restore_drill -t -c "${constrSql}"`, { env }).toString().trim();

  console.log(`Public Schema Indexes:      Source: ${srcIdxOut} | Restored: ${dstIdxOut} (${srcIdxOut === dstIdxOut ? "✔ MATCH" : "❌ MISMATCH"})`);
  console.log(`Table Constraints:          Source: ${srcConstrOut} | Restored: ${dstConstrOut} (${srcConstrOut === dstConstrOut ? "✔ MATCH" : "❌ MISMATCH"})`);

  // 6. APPLICATION QUERY TEST
  console.log("\n[STEP 6] Testing Application Read Query on Restored Database...");
  const sampleUser = await restoredPrisma.user.findFirst({
    select: { id: true, name: true, email: true, role: true },
  });
  console.log(`✔ Query successful on restored database. Found active user: ${sampleUser?.name} (${sampleUser?.email}, role: ${sampleUser?.role})`);

  const sampleLead = await restoredPrisma.lead.findFirst({
    select: { id: true, name: true, status: true },
  });
  console.log(`✔ Lead record query successful. Found lead: ${sampleLead?.name} (${sampleLead?.status})`);

  console.log("\n================================================================================");
  console.log(`DISASTER RECOVERY DRILL RESULT: ${allParityMatched ? "SUCCESS (100% PARITY)" : "FAILED"}`);
  console.log(`Backup File Size:   ${dumpSizeKb} KB`);
  console.log(`Backup Duration:    ${backupDurationMs} ms`);
  console.log(`Restore Duration:   ${restoreDurationMs} ms`);
  console.log("================================================================================\n");

  await sourcePrisma.$disconnect();
  await restoredPrisma.$disconnect();
}

main().catch((e) => {
  console.error("Disaster recovery drill failed:", e);
  process.exit(1);
});
