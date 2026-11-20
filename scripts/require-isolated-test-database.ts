import type { PrismaClient } from "@prisma/client";

/** Legacy suites are restricted to disposable synthetic fixtures. Prefer test-stabilization-*.ts. */
export async function requireIsolatedTestDatabase(prisma: Pick<PrismaClient, "user">): Promise<void> {
  const expectedHost = process.env.EVOLIX_TEST_DATABASE_HOST;
  const databaseUrl = process.env.DATABASE_URL;
  const production = [process.env.NODE_ENV, process.env.APP_ENV, process.env.VERCEL_ENV]
    .some((value) => value?.toLowerCase() === "production");
  if (production || !expectedHost?.startsWith("ep-") || !expectedHost.endsWith(".neon.tech") || !databaseUrl) {
    throw new Error("Legacy tests require an explicit isolated Neon test host outside production. Prefer scripts/test-stabilization-*.ts.");
  }
  let target: URL;
  try { target = new URL(databaseUrl); }
  catch { throw new Error("Legacy tests require a valid explicit isolated DATABASE_URL."); }
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== expectedHost) {
    throw new Error("Legacy tests refuse a database outside EVOLIX_TEST_DATABASE_HOST.");
  }
  const nonSyntheticUser = await prisma.user.findFirst({
    where: { NOT: { email: { endsWith: "@example.invalid", mode: "insensitive" } } },
    select: { id: true },
  });
  if (nonSyntheticUser) {
    throw new Error("Legacy tests refuse databases containing users outside synthetic @example.invalid fixtures. Prefer scripts/test-stabilization-*.ts.");
  }
}
