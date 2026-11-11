const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient({
  datasources: { db: { url: "postgresql://neondb_owner:npg_6BqibRmj7OnH@ep-snowy-cell-azkg7vg0-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require" } }
});
async function check() {
  const users = await prisma.user.findMany({ select: { id: true, email: true, name: true, role: true } });
  console.log("Staging Users:", JSON.stringify(users, null, 2));
  const leads = await prisma.lead.findMany({ take: 5, select: { id: true, name: true, companyName: true } });
  console.log("Staging Leads:", JSON.stringify(leads, null, 2));
  await prisma.$disconnect();
}
check().catch(console.error);
