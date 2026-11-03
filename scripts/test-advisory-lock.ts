import { prisma } from "../lib/db/prisma";

async function main() {
  console.log("Testing PostgreSQL advisory transaction lock...");
  await prisma.$transaction(async (tx) => {
    const res = await tx.$executeRawUnsafe(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      "test_sequence_lock"
    );
    console.log("Advisory xact lock executed successfully. Result:", res);
  });
  console.log("Transaction committed cleanly.");
}

main().catch(console.error);

