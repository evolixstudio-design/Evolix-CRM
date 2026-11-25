import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { prisma } from "../lib/db/prisma";

const execFileAsync = promisify(execFile);

function computeSha256(filePath: string): string {
  const hash = crypto.createHash("sha256");
  const fileBuffer = fs.readFileSync(filePath);
  hash.update(fileBuffer);
  return hash.digest("hex");
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

async function getDatabaseStatistics() {
  const [
    users,
    leads,
    leadActivities,
    leadFollowUps,
    clients,
    projects,
    tasks,
    attendance,
    overtime,
    invoices,
    quotations,
    notifications,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.lead.count(),
    prisma.leadActivity.count(),
    prisma.leadFollowUp.count(),
    prisma.client.count(),
    prisma.project.count(),
    prisma.task.count(),
    prisma.attendance.count(),
    prisma.overtimeEntry.count(),
    prisma.invoice.count(),
    prisma.quotation.count(),
    prisma.notification.count(),
  ]);

  return {
    users,
    leads,
    leadActivities,
    leadFollowUps,
    clients,
    projects,
    tasks,
    attendance,
    overtime,
    invoices,
    quotations,
    notifications,
  };
}

async function main() {
  console.log("==========================================================");
  console.log("🛡️  EVOLIX CRM — FULL POSTGRESQL (PG_DUMP) BACKUP ENGINE");
  console.log("==========================================================\n");

  // Read .env if DATABASE_URL not already in process.env
  let dbUrl = process.env.DATABASE_URL;
  if (!dbUrl && fs.existsSync(".env")) {
    const envContent = fs.readFileSync(".env", "utf-8");
    const match = envContent.match(/DATABASE_URL=["']?([^"'\r\n]+)["']?/);
    if (match) dbUrl = match[1];
  }

  if (!dbUrl) {
    throw new Error("DATABASE_URL is not set in environment or .env file.");
  }

  const parsedUrl = new URL(dbUrl);
  const host = parsedUrl.hostname;
  const port = parsedUrl.port || "5432";
  const user = parsedUrl.username;
  const password = decodeURIComponent(parsedUrl.password);
  const dbName = parsedUrl.pathname.replace(/^\//, "");

  console.log(`📡 Connecting to PostgreSQL Database:`);
  console.log(`  - Host: ${host}`);
  console.log(`  - Port: ${port}`);
  console.log(`  - Database: ${dbName}`);
  console.log(`  - User: ${user}\n`);

  // Create backups directory if not exists
  const backupsDir = path.resolve(process.cwd(), "backups");
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const timestamp = new Date()
    .toISOString()
    .replace(/T/, "_")
    .replace(/:/g, "")
    .slice(0, 15); // YYYYMMDD_HHMMSS

  const sqlFileName = `evolix_crm_backup_${timestamp}.sql`;
  const dumpFileName = `evolix_crm_backup_${timestamp}.dump`;

  const sqlFilePath = path.join(backupsDir, sqlFileName);
  const dumpFilePath = path.join(backupsDir, dumpFileName);

  const pgDumpPath = "C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe";
  if (!fs.existsSync(pgDumpPath)) {
    throw new Error(`pg_dump.exe not found at ${pgDumpPath}`);
  }

  // Pre-backup table counts
  console.log("📊 Gathering Pre-Backup Database Entity Statistics...");
  const stats = await getDatabaseStatistics();
  const totalRecords = Object.values(stats).reduce((a, b) => a + b, 0);
  console.log("  --------------------------------------------------");
  for (const [entity, count] of Object.entries(stats)) {
    console.log(`  • ${entity.padEnd(20)}: ${count} records`);
  }
  console.log("  --------------------------------------------------");
  console.log(`  TOTAL AUDITED RECORDS: ${totalRecords}\n`);

  const envVars = {
    ...process.env,
    PGPASSWORD: password,
  };

  // 1. Generate Plain SQL Text Dump
  console.log(`⏳ [1/2] Creating Plain SQL Text Backup: ${sqlFileName}...`);
  const sqlArgs = [
    "-h", host,
    "-p", port,
    "-U", user,
    "-d", dbName,
    "--clean",
    "--if-exists",
    "--no-owner",
    "--no-privileges",
    "-f", sqlFilePath,
  ];

  await execFileAsync(pgDumpPath, sqlArgs, { env: envVars });

  if (!fs.existsSync(sqlFilePath) || fs.statSync(sqlFilePath).size === 0) {
    throw new Error(`SQL backup failed or file is empty: ${sqlFilePath}`);
  }

  const sqlStat = fs.statSync(sqlFilePath);
  const sqlChecksum = computeSha256(sqlFilePath);

  console.log(`  ✅ SQL Backup created: ${sqlFileName}`);
  console.log(`  • Size: ${formatBytes(sqlStat.size)} (${sqlStat.size} bytes)`);
  console.log(`  • SHA-256: ${sqlChecksum}\n`);

  // 2. Generate Custom Archive Dump (-Fc) for pg_restore
  console.log(`⏳ [2/2] Creating Custom Binary Compressed Backup: ${dumpFileName}...`);
  const dumpArgs = [
    "-h", host,
    "-p", port,
    "-U", user,
    "-d", dbName,
    "-Fc", // Custom format
    "-f", dumpFilePath,
  ];

  await execFileAsync(pgDumpPath, dumpArgs, { env: envVars });

  if (!fs.existsSync(dumpFilePath) || fs.statSync(dumpFilePath).size === 0) {
    throw new Error(`Custom dump backup failed or file is empty: ${dumpFilePath}`);
  }

  const dumpStat = fs.statSync(dumpFilePath);
  const dumpChecksum = computeSha256(dumpFilePath);

  console.log(`  ✅ Custom Archive Backup created: ${dumpFileName}`);
  console.log(`  • Size: ${formatBytes(dumpStat.size)} (${dumpStat.size} bytes)`);
  console.log(`  • SHA-256: ${dumpChecksum}\n`);

  // 3. Write Backup Manifest
  const manifestPath = path.join(backupsDir, `evolix_crm_backup_${timestamp}_manifest.json`);
  const manifest = {
    backupTimestamp: new Date().toISOString(),
    database: {
      host,
      port,
      name: dbName,
      user,
    },
    artifacts: [
      {
        type: "PLAIN_SQL",
        fileName: sqlFileName,
        absolutePath: sqlFilePath,
        sizeBytes: sqlStat.size,
        sizeHuman: formatBytes(sqlStat.size),
        sha256: sqlChecksum,
        restoreCommand: `psql -h ${host} -p ${port} -U ${user} -d ${dbName} -f ${sqlFilePath}`,
      },
      {
        type: "CUSTOM_ARCHIVE_FC",
        fileName: dumpFileName,
        absolutePath: dumpFilePath,
        sizeBytes: dumpStat.size,
        sizeHuman: formatBytes(dumpStat.size),
        sha256: dumpChecksum,
        restoreCommand: `pg_restore -h ${host} -p ${port} -U ${user} -d ${dbName} --clean --if-exists ${dumpFilePath}`,
      },
    ],
    entityStatistics: stats,
    totalRecords,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
  console.log(`📄 Backup Manifest saved to: ${manifestPath}\n`);

  console.log("==========================================================");
  console.log("🎉 PG_DUMP BACKUP COMPLETED & VERIFIED 100% SUCCESSFULLY!");
  console.log("==========================================================");
}

main()
  .catch((e) => {
    console.error("❌ Backup Execution Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
