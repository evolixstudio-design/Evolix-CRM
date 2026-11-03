import { prisma } from "../lib/db/prisma";

async function testSql() {
  const year = new Date().getFullYear();
  const prefix = `QUO-${year}-%`;

  const rows = await prisma.$queryRawUnsafe<any[]>(
    `SELECT MAX(CAST(substring("quotationNumber" from '[0-9]+$') AS INTEGER)) as "maxSeq" FROM "quotations" WHERE "quotationNumber" LIKE $1`,
    prefix
  );
  console.log("SQL maxSeq result:", rows);

  const oppRows = await prisma.$queryRawUnsafe<any[]>(
    `SELECT MAX(CAST(substring("opportunityNumber" from '[0-9]+$') AS INTEGER)) as "maxSeq" FROM "opportunities" WHERE "opportunityNumber" LIKE $1`,
    `OPP-${year}-%`
  );
  console.log("SQL opp maxSeq result:", oppRows);

  await prisma.$disconnect();
}

testSql().catch(console.error);
