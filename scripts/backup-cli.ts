import { PrismaClient } from "@prisma/client";
import { BackupService, BackupPayload } from "../lib/services/backup.service";
import * as fs from "fs";
import * as path from "path";

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || "help";

  console.log("=========================================");
  console.log("🚀 EVOLIX CRM DATA BACKUP & MIGRATION CLI");
  console.log("=========================================");

  if (command === "stats") {
    console.log("\n📊 Querying current database statistics...");
    const stats = await BackupService.getDatabaseStats();
    let total = 0;
    console.log("-----------------------------------------");
    for (const [table, count] of Object.entries(stats)) {
      console.log(`  • ${table.padEnd(25)}: ${count}`);
      total += count;
    }
    console.log("-----------------------------------------");
    console.log(`  TOTAL RECORDS            : ${total}`);
    console.log("-----------------------------------------\n");
    return;
  }

  if (command === "export") {
    const outputArg = args.find((a) => a.startsWith("--output="))?.split("=")[1];
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    
    const backupsDir = path.resolve(process.cwd(), "backups");
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }

    const defaultFilename = `evolix-backup-${timestamp}.json`;
    const outputPath = outputArg ? path.resolve(process.cwd(), outputArg) : path.join(backupsDir, defaultFilename);

    console.log(`\n⏳ Exporting full database records across all 28 tables...`);
    const backup = await BackupService.createBackup({
      modules: ["all"],
      user: {
        id: "cli-system",
        name: "CLI Admin",
        email: "system@evolix.io",
      },
    });

    fs.writeFileSync(outputPath, JSON.stringify(backup, null, 2), "utf-8");
    console.log(`✅ Backup successfully created!`);
    console.log(`📁 File saved to: ${outputPath}`);
    console.log(`📦 Total Records Exported: ${backup.metadata.totalRecords}`);
    console.log(`🔒 SHA-256 Checksum: ${backup.metadata.checksum}\n`);
    return;
  }

  if (command === "import" || command === "restore") {
    const fileArg = args.find((a) => a.startsWith("--file="))?.split("=")[1];
    const modeArg = args.find((a) => a.startsWith("--mode="))?.split("=")[1]?.toUpperCase();
    const mode = modeArg === "MERGE" ? "MERGE" : "CLEAN_RESTORE";

    if (!fileArg) {
      console.error("❌ Error: Please specify backup file using --file=path/to/backup.json");
      process.exit(1);
    }

    const filePath = path.resolve(process.cwd(), fileArg);
    if (!fs.existsSync(filePath)) {
      console.error(`❌ Error: Backup file not found at: ${filePath}`);
      process.exit(1);
    }

    console.log(`\n📖 Reading backup file: ${filePath}`);
    const fileContent = fs.readFileSync(filePath, "utf-8");
    const payload: BackupPayload = JSON.parse(fileContent);

    console.log(`🔍 Inspecting backup integrity...`);
    const inspection = BackupService.inspectBackup(payload);
    if (!inspection.isValid) {
      console.error(`❌ Invalid backup format: ${inspection.notes.join("; ")}`);
      process.exit(1);
    }

    console.log(`📦 Found ${inspection.totalRecords} records created on ${inspection.generatedAt}`);
    console.log(`⚡ Execution Mode: ${mode === "CLEAN_RESTORE" ? "CLEAN RESTORE (Wipe & Restore)" : "MERGE (Upsert)"}`);
    console.log(`\n⏳ Restoring records in topological order...`);

    const result = await BackupService.restoreBackup(payload, {
      mode,
      preserveUsers: true,
      actingUserEmail: "cli@evolix.io",
    });

    if (!result.success) {
      console.error(`❌ Restore failed: ${result.errors.join("; ")}`);
      process.exit(1);
    }

    console.log(`\n🎉 DATABASE RESTORE COMPLETED SUCCESSFULLY!`);
    console.log(`⏱️ Duration: ${(result.durationMs / 1000).toFixed(2)}s`);
    console.log(`📥 Total Records Inserted: ${result.totalInserted}`);
    console.log(`🔄 Total Records Updated : ${result.totalUpdated}`);
    if (result.warnings.length > 0) {
      console.log(`⚠️ Warnings (${result.warnings.length}):`);
      result.warnings.slice(0, 5).forEach((w) => console.log(`   - ${w}`));
    }
    console.log("-----------------------------------------\n");
    return;
  }

  // Help output
  console.log(`
Usage:
  npx tsx scripts/backup-cli.ts <command> [options]

Commands:
  stats                                   Show row counts across all 28 tables
  export [--output=filepath.json]         Export all data to a JSON backup file
  import --file=filepath.json [--mode=clean|merge]   Restore data from JSON backup file

Examples:
  npm run db:backup
  npm run db:restore -- --file=backups/my-backup.json --mode=clean
  npx tsx scripts/backup-cli.ts stats
`);
}

main()
  .catch((e) => {
    console.error("❌ Fatal CLI Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
