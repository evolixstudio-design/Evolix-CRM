import { prisma } from "../lib/db/prisma";
import { allocateNextSequence, withSequenceRetry } from "../lib/db/sequence";
import { Prisma } from "@prisma/client";

async function main() {
  console.log("================================================================================");
  console.log("        EVOLIX OS — REAL POSTGRESQL CONCURRENT NUMBER ALLOCATION TEST          ");
  console.log("================================================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, msg: string) {
    if (condition) {
      console.log(`[PASS] ${msg}`);
      passed++;
    } else {
      console.error(`[FAIL] ${msg}`);
      failed++;
    }
  }

  // 1. Resolve test actor and client
  const founder = await prisma.user.findFirst({ where: { role: "CO_FOUNDER" } });
  if (!founder) throw new Error("No CO_FOUNDER user found");

  let client = await prisma.client.findFirst();
  if (!client) {
    client = await prisma.client.create({
      data: {
        name: "Concurrency Test Corp",
        companyName: "Concurrency Test Corp",
        email: "test.concurrency@example.com",
        phone: "+91 99999 11111",
        createdById: founder.id,
      },
    });
  }

  // -------------------------------------------------------------------------
  // TEST SUITE 1: 10 SIMULTANEOUS CONCURRENT QUOTATION CREATIONS
  // -------------------------------------------------------------------------
  console.log("\n--- 1. CONCURRENT QUOTATION ALLOCATION (10 SIMULTANEOUS TRANSACTIONS) ---");

  const CONCURRENCY_COUNT = 10;
  const quotPromises = Array.from({ length: CONCURRENCY_COUNT }).map(async (_, idx) => {
    return withSequenceRetry(async () => {
      return prisma.$transaction(async (tx) => {
        const quotationNumber = await allocateNextSequence("QUOTATION", tx);

        const quot = await tx.quotation.create({
          data: {
            quotationNumber,
            clientId: client.id,
            createdById: founder.id,
            contactName: `Concurrent Buyer ${idx}`,
            subtotal: new Prisma.Decimal(10000 + idx * 500),
            totalAmount: new Prisma.Decimal(10000 + idx * 500),
            status: "DRAFT",
          },
        });

        return quot.quotationNumber;
      });
    });
  });

  const generatedQuots = await Promise.all(quotPromises);
  console.log("Allocated Quotation Numbers:", generatedQuots);

  const uniqueQuots = new Set(generatedQuots);
  assert(
    uniqueQuots.size === CONCURRENCY_COUNT,
    `1.1 Exactly ${CONCURRENCY_COUNT} unique quotation numbers allocated with ZERO collisions (got ${uniqueQuots.size})`
  );

  // Check database persistence
  const dbQuots = await prisma.quotation.findMany({
    where: { quotationNumber: { in: generatedQuots } },
  });
  assert(
    dbQuots.length === CONCURRENCY_COUNT,
    `1.2 Database successfully stored all ${CONCURRENCY_COUNT} concurrent quotations without P2002 conflict`
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 2: 10 SIMULTANEOUS CONCURRENT INVOICE CREATIONS
  // -------------------------------------------------------------------------
  console.log("\n--- 2. CONCURRENT INVOICE ALLOCATION (10 SIMULTANEOUS TRANSACTIONS) ---");

  const invPromises = Array.from({ length: CONCURRENCY_COUNT }).map(async (_, idx) => {
    return withSequenceRetry(async () => {
      return prisma.$transaction(async (tx) => {
        const invoiceNumber = await allocateNextSequence("INVOICE", tx);

        const inv = await tx.invoice.create({
          data: {
            invoiceNumber,
            clientId: client.id,
            createdById: founder.id,
            subtotal: new Prisma.Decimal(5000 + idx * 250),
            totalAmount: new Prisma.Decimal(5000 + idx * 250),
            status: "DRAFT",
          },
        });

        return inv.invoiceNumber;
      });
    });
  });

  const generatedInvs = await Promise.all(invPromises);
  console.log("Allocated Invoice Numbers:", generatedInvs);

  const uniqueInvs = new Set(generatedInvs);
  assert(
    uniqueInvs.size === CONCURRENCY_COUNT,
    `2.1 Exactly ${CONCURRENCY_COUNT} unique invoice numbers allocated with ZERO collisions (got ${uniqueInvs.size})`
  );

  const dbInvs = await prisma.invoice.findMany({
    where: { invoiceNumber: { in: generatedInvs } },
  });
  assert(
    dbInvs.length === CONCURRENCY_COUNT,
    `2.2 Database successfully stored all ${CONCURRENCY_COUNT} concurrent invoices without P2002 conflict`
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 3: 10 SIMULTANEOUS CONCURRENT OPPORTUNITY CREATIONS
  // -------------------------------------------------------------------------
  console.log("\n--- 3. CONCURRENT OPPORTUNITY ALLOCATION (10 SIMULTANEOUS TRANSACTIONS) ---");

  const oppPromises = Array.from({ length: CONCURRENCY_COUNT }).map(async (_, idx) => {
    return withSequenceRetry(async () => {
      return prisma.$transaction(async (tx) => {
        const opportunityNumber = await allocateNextSequence("OPPORTUNITY", tx);

        const opp = await tx.opportunity.create({
          data: {
            opportunityNumber,
            clientId: client.id,
            createdById: founder.id,
            title: `Concurrent Deal ${idx}`,
            serviceType: "WEBSITE",
            estimatedValue: new Prisma.Decimal(25000),
          },
        });

        return opp.opportunityNumber;
      });
    });
  });

  const generatedOpps = await Promise.all(oppPromises);
  console.log("Allocated Opportunity Numbers:", generatedOpps);

  const uniqueOpps = new Set(generatedOpps);
  assert(
    uniqueOpps.size === CONCURRENCY_COUNT,
    `3.1 Exactly ${CONCURRENCY_COUNT} unique opportunity numbers allocated with ZERO collisions (got ${uniqueOpps.size})`
  );

  const dbOpps = await prisma.opportunity.findMany({
    where: { opportunityNumber: { in: generatedOpps } },
  });
  assert(
    dbOpps.length === CONCURRENCY_COUNT,
    `3.2 Database successfully stored all ${CONCURRENCY_COUNT} concurrent opportunities without P2002 conflict`
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 4: ROLLBACK SAFETY & ADVISORY LOCK RELEASE
  // -------------------------------------------------------------------------
  console.log("\n--- 4. TRANSACTION ROLLBACK INTEGRITY & ATOMICITY ---");

  let rolledBackNumber: string | null = null;
  try {
    await prisma.$transaction(async (tx) => {
      rolledBackNumber = await allocateNextSequence("QUOTATION", tx);
      // Intentionally force error to trigger transaction rollback
      throw new Error("Simulated intentional business validation failure for rollback test");
    });
  } catch (err: any) {
    assert(
      err.message.includes("Simulated intentional business validation failure"),
      "4.1 Transaction aborted and rolled back as intended"
    );
  }

  // Verify that the rolled back quotation was NEVER persisted
  if (rolledBackNumber) {
    const phantom = await prisma.quotation.findUnique({
      where: { quotationNumber: rolledBackNumber },
    });
    assert(
      phantom === null,
      `4.2 Rolled-back quotation number (${rolledBackNumber}) was not persisted to database`
    );
  }

  // Verify that subsequent allocation completes normally and does not deadlock
  const nextValidNumber = await prisma.$transaction(async (tx) => {
    return allocateNextSequence("QUOTATION", tx);
  });
  assert(
    typeof nextValidNumber === "string" && nextValidNumber.startsWith("QUO-"),
    `4.3 Subsequent allocation after rollback succeeded without deadlock: ${nextValidNumber}`
  );

  // -------------------------------------------------------------------------
  // CLEANUP TEST DATA CREATED IN THIS VERIFICATION
  // -------------------------------------------------------------------------
  console.log("\nCleaning up test records...");
  await prisma.quotation.deleteMany({ where: { quotationNumber: { in: generatedQuots } } });
  await prisma.invoice.deleteMany({ where: { invoiceNumber: { in: generatedInvs } } });
  await prisma.opportunity.deleteMany({ where: { opportunityNumber: { in: generatedOpps } } });

  console.log("\n================================================================================");
  console.log(`CONCURRENT NUMBERING TEST RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("================================================================================");

  await prisma.$disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});

