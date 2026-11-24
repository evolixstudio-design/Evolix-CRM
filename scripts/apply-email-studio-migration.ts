import fs from 'fs';
import { prisma } from '../lib/db/prisma';

async function apply() {
  const sql = fs.readFileSync('prisma/migrations/20261124000000_add_sendcorex_email_studio/migration.sql', 'utf8');
  const statements: string[] = [];
  let current = '';
  let inBlock = false;
  
  for (const line of sql.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('--') || !trimmed) continue;
    if (trimmed.includes('DO $$')) inBlock = true;
    current += line + '\n';
    if (inBlock) {
      if (trimmed.endsWith('END $$;') || trimmed.endsWith('$$;')) {
        statements.push(current.trim());
        current = '';
        inBlock = false;
      }
    } else if (trimmed.endsWith(';')) {
      statements.push(current.trim());
      current = '';
    }
  }
  if (current.trim()) statements.push(current.trim());

  console.log(`Executing ${statements.length} migration statements on database...`);
  for (let i = 0; i < statements.length; i++) {
    const s = statements[i];
    try {
      await prisma.$executeRawUnsafe(s);
    } catch (err: any) {
      // If enum or table already exists, ignore and continue
      if (err.message && (err.message.includes("already exists") || err.message.includes("42710") || err.message.includes("42P07"))) {
        console.log(`Statement ${i + 1} notice: already exists. Proceeding.`);
      } else {
        console.error(`Error on statement ${i + 1} (${s.slice(0, 60)}):`, err.message);
        throw err;
      }
    }
  }

  // Verify tables exist
  const tables = await prisma.$queryRawUnsafe<any[]>(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_name IN ('email_configs', 'email_suppressions', 'email_templates', 'email_campaigns', 'email_messages', 'email_webhook_events', 'email_sequences', 'email_sequence_steps');
  `);
  console.log("Verified tables in database:", tables.map(t => t.table_name));
  console.log('Email Studio migration executed successfully!');
  await prisma.$disconnect();
}

apply().catch((err) => {
  console.error(err);
  process.exit(1);
});
