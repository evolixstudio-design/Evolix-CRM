import { PrismaClient } from "@prisma/client";
import { BackupService, RESTORE_DISABLED_MESSAGE } from "../lib/services/backup.service";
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

    console.log(`\n⏳ Exporting partial legacy CRM records (not a complete recovery point)...`);
    const backup = await BackupService.createBackup({
      modules: ["all"],
      user: {
        id: "cli-system",
        name: "CLI Admin",
        email: "system@evolix.io",
      },
    });

    fs.writeFileSync(outputPath, JSON.stringify(backup, null, 2), "utf-8");
    console.log(`✅ Partial JSON export created; store securely because JSON is not encrypted.`);
    console.log(`📁 File saved to: ${outputPath}`);
    console.log(`📦 Total Records Exported: ${backup.metadata.totalRecords}`);
    console.log(`🔒 SHA-256 Checksum: ${backup.metadata.checksum}\n`);
    return;
  }

  if (command === "import" || command === "restore") {
    console.error(RESTORE_DISABLED_MESSAGE);
    process.exitCode = 1;
    return;
  }

  // Help output
  console.log(`
Usage:
  npx tsx scripts/backup-cli.ts <command> [options]

Commands:
  stats                                   Show row counts across supported legacy tables
  export [--output=filepath.json]         Export supported legacy CRM tables (partial, unencrypted)
  import / restore                        Disabled; use an isolated Neon recovery branch

Examples:
  npx tsx scripts/backup-cli.ts export --output=D:/secure-output/partial-export.json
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
