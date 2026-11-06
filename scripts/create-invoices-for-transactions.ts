import { PrismaClient, InvoiceStatus, PaymentStatus, Prisma } from "@prisma/client";
import fs from "fs";

// Prefer Vercel Neon DATABASE_URL from .env.vercel.tmp if present, else fallback to process.env.DATABASE_URL
let dbUrl = process.env.DATABASE_URL;
if (fs.existsSync(".env.vercel.tmp")) {
  const envVercel = fs.readFileSync(".env.vercel.tmp", "utf8");
  const match = envVercel.match(/DATABASE_URL=["']?([^"'\r\n]+)/);
  if (match) {
    dbUrl = match[1];
  }
}

if (!dbUrl) {
  console.error("No DATABASE_URL available.");
  process.exit(1);
}

const u = new URL(dbUrl);
console.log(`Connecting to DB: ${u.host}${u.pathname}`);

const prisma = new PrismaClient({
  datasources: { db: { url: dbUrl } },
});

function formatDescription(payment: any): string {
  const pName = payment.project?.name?.trim();
  const notes = payment.notes?.trim();

  if (notes && notes.toLowerCase() !== "ok") {
    return pName ? `${pName} — ${notes}` : notes;
  }
  if (pName) {
    return `${pName} — Digital Services`;
  }
  return "Digital & Professional Services";
}

async function run() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log(`Mode: ${isDryRun ? "DRY-RUN (Simulating)" : "LIVE EXECUTION"}`);

  // 1. Fetch payments without invoices
  const payments = await prisma.payment.findMany({
    where: { invoiceId: null },
    include: { client: true, project: true },
    orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
  });

  console.log(`Found ${payments.length} unlinked payment transaction(s).`);
  if (payments.length === 0) {
    console.log("No unlinked payments found. Everything is up to date.");
    await prisma.$disconnect();
    return;
  }

  // 2. Determine starting sequence number for 2026
  const existing2026Invoices = await prisma.invoice.findMany({
    where: { invoiceNumber: { startsWith: "INV-2026-" } },
    select: { invoiceNumber: true },
  });

  let maxSeq = 0;
  for (const inv of existing2026Invoices) {
    const match = inv.invoiceNumber.match(/INV-2026-(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxSeq) maxSeq = num;
    }
  }

  console.log(`Current highest 2026 invoice sequence: ${maxSeq}`);

  let nextSeq = maxSeq + 1;
  const plan: Array<{
    invoiceNumber: string;
    paymentId: string;
    amount: number;
    paymentStatus: string;
    invoiceStatus: InvoiceStatus;
    issueDate: Date;
    dueDate: Date;
    clientId: string;
    projectId: string | null;
    createdById: string;
    description: string;
    notes: string | null;
  }> = [];

  for (const p of payments) {
    const invNumber = `INV-2026-${String(nextSeq).padStart(4, "0")}`;
    nextSeq++;

    const invStatus: InvoiceStatus =
      p.status === PaymentStatus.PAID ? InvoiceStatus.PAID : InvoiceStatus.SENT;

    const issueDate = new Date(p.paymentDate);
    const dueDate = new Date(issueDate.getTime() + 14 * 24 * 60 * 60 * 1000); // 14 days
    const desc = formatDescription(p);

    plan.push({
      invoiceNumber: invNumber,
      paymentId: p.id,
      amount: Number(p.amount),
      paymentStatus: p.status,
      invoiceStatus: invStatus,
      issueDate,
      dueDate,
      clientId: p.clientId,
      projectId: p.projectId || null,
      createdById: p.recordedById,
      description: desc,
      notes: p.notes || null,
    });
  }

  console.log("\n=== PLANNED INVOICE CREATION ===");
  plan.forEach((item, idx) => {
    console.log(
      `${idx + 1}. ${item.invoiceNumber} -> ₹${item.amount} [${item.invoiceStatus}] (Payment: ${item.paymentStatus}) | Due: ${item.dueDate.toISOString().split("T")[0]} | Desc: "${item.description}"`
    );
  });

  if (isDryRun) {
    console.log("\nDry-run complete. Run without --dry-run to commit changes to database.");
    await prisma.$disconnect();
    return;
  }

  // 3. Execute transactional creation
  console.log("\nExecuting invoice generation...");
  let createdCount = 0;

  for (const item of plan) {
    await prisma.$transaction(async (tx) => {
      // Create invoice
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber: item.invoiceNumber,
          clientId: item.clientId,
          projectId: item.projectId,
          createdById: item.createdById,
          issueDate: item.issueDate,
          dueDate: item.dueDate,
          status: item.invoiceStatus,
          currency: "INR",
          discountAmount: new Prisma.Decimal(0),
          taxRate: new Prisma.Decimal(0),
          subtotal: new Prisma.Decimal(item.amount),
          totalAmount: new Prisma.Decimal(item.amount),
          terms: "Payment due within 14 days of invoice issue date. Bank transfer or UPI accepted.",
          notes: item.notes,
          items: {
            create: [
              {
                description: item.description,
                quantity: 1,
                unitRate: new Prisma.Decimal(item.amount),
                amount: new Prisma.Decimal(item.amount),
                order: 0,
              },
            ],
          },
        },
      });

      // Link payment to this invoice
      await tx.payment.update({
        where: { id: item.paymentId },
        data: { invoiceId: invoice.id },
      });
    });

    createdCount++;
  }

  console.log(`\nSuccessfully created ${createdCount} invoices and linked all payment transactions!`);
  await prisma.$disconnect();
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
