import { prisma } from "../lib/db/prisma";

async function inspect() {
  const opps = await prisma.opportunity.findMany({ select: { opportunityNumber: true }, take: 5, orderBy: { createdAt: "desc" } });
  const quots = await prisma.quotation.findMany({ select: { quotationNumber: true }, take: 5, orderBy: { createdAt: "desc" } });
  const invs = await prisma.invoice.findMany({ select: { invoiceNumber: true }, take: 5, orderBy: { createdAt: "desc" } });
  const tickets = await prisma.supportTicket.findMany({ select: { ticketNumber: true }, take: 5, orderBy: { createdAt: "desc" } });
  const crqs = await prisma.changeRequest.findMany({ select: { changeRequestNumber: true }, take: 5, orderBy: { createdAt: "desc" } });
  console.log("Existing sequence samples:", JSON.stringify({ opps, quots, invs, tickets, crqs }, null, 2));
  await prisma.$disconnect();
}

inspect().catch((err) => {
  console.error("Inspection error:", err);
  process.exit(1);
});

