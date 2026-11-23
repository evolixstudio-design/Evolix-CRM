import fs from 'fs';
import { prisma } from '../lib/db/prisma';

async function apply() {
  const sql = fs.readFileSync('prisma/migrations/20261123160000_smart_nfc_break_lunch_overtime/migration.sql', 'utf8');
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
      console.error(`Error on statement ${i + 1} (${s.slice(0, 60)}):`, err.message);
      throw err;
    }
  }
  console.log('Migration executed successfully!');
  await prisma.$disconnect();
}

apply().catch((err) => {
  console.error(err);
  process.exit(1);
});
