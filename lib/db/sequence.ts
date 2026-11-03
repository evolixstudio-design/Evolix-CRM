import { prisma } from "./prisma";
import { Prisma } from "@prisma/client";

export type SequenceType =
  | "QUOTATION"
  | "INVOICE"
  | "OPPORTUNITY"
  | "TICKET"
  | "SUPPORT_TICKET"
  | "CHANGE_REQUEST";

interface SequenceConfig {
  prefix: string;
  tableName: string;
  columnName: string;
}

const SEQUENCE_CONFIGS: Record<SequenceType, SequenceConfig> = {
  QUOTATION: {
    prefix: "QUO",
    tableName: "quotations",
    columnName: "quotationNumber",
  },
  INVOICE: {
    prefix: "INV",
    tableName: "invoices",
    columnName: "invoiceNumber",
  },
  OPPORTUNITY: {
    prefix: "OPP",
    tableName: "opportunities",
    columnName: "opportunityNumber",
  },
  TICKET: {
    prefix: "SUP",
    tableName: "support_tickets",
    columnName: "ticketNumber",
  },
  SUPPORT_TICKET: {
    prefix: "SUP",
    tableName: "support_tickets",
    columnName: "ticketNumber",
  },
  CHANGE_REQUEST: {
    prefix: "CRQ",
    tableName: "change_requests",
    columnName: "changeRequestNumber",
  },
};

/**
 * Atomically allocates the next sequential identifier for a given entity type within a transaction.
 * Uses PostgreSQL transaction-scoped advisory locks (pg_advisory_xact_lock) to serialize
 * number allocations per (type, year) partition, completely preventing concurrency race conditions.
 *
 * Guaranteed properties:
 * 1. Mutual Exclusion: Only one transaction can allocate for (type, year) at any instant.
 * 2. Automatic Release: Lock is released automatically by PostgreSQL on commit or rollback.
 * 3. Fresh committed state: The lock holder reads the true latest committed maximum sequence.
 * 4. Zero schema changes: Leverages PostgreSQL kernel advisory lock space.
 */
export async function allocateNextSequence(
  type: SequenceType,
  tx: Prisma.TransactionClient,
  customYear?: number
): Promise<string> {
  const config = SEQUENCE_CONFIGS[type];
  if (!config) {
    throw new Error(`Unknown sequence type: ${type}`);
  }

  const year = customYear || new Date().getFullYear();
  const partitionPrefix = `${config.prefix}-${year}-`;
  const lockKey = `evolix_seq_${config.tableName}_${year}`;

  // 1. Acquire transaction-level advisory lock on PostgreSQL
  await tx.$executeRawUnsafe(
    "SELECT pg_advisory_xact_lock(hashtext($1))",
    lockKey
  );

  // 2. Query the exact mathematical maximum sequence number for this year
  const searchPattern = `${partitionPrefix}%`;
  const query = `
    SELECT MAX(CAST(substring("${config.columnName}" from '[0-9]+$') AS INTEGER)) as "maxSeq"
    FROM "${config.tableName}"
    WHERE "${config.columnName}" LIKE $1
  `;

  const rows = await tx.$queryRawUnsafe<Array<{ maxSeq: number | null }>>(
    query,
    searchPattern
  );

  const currentMax = rows?.[0]?.maxSeq ?? 0;
  const nextSeq = currentMax + 1;
  const candidate = `${partitionPrefix}${String(nextSeq).padStart(4, "0")}`;

  return candidate;
}

/**
 * Execute an operation that allocates a sequence with bounded retries
 * to handle potential serialization or transient database conflicts.
 */
export async function withSequenceRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 5,
  baseDelayMs = 50
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err: any) {
      attempt++;
      // Check for PostgreSQL serialization failure (40001), deadlock (40P01), or unique conflict (P2002)
      const isRetryable =
        err?.code === "P2002" ||
        err?.code === "P2034" ||
        err?.message?.includes("could not serialize access") ||
        err?.message?.includes("deadlock detected");

      if (isRetryable && attempt < maxRetries) {
        const jitter = Math.floor(Math.random() * baseDelayMs);
        const delay = baseDelayMs * Math.pow(2, attempt - 1) + jitter;
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      throw err;
    }
  }
}
