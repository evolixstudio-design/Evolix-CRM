import { Prisma } from "@prisma/client";

/**
 * Banker's rounding (half-up at 2 decimal places) over Prisma.Decimal.
 * Never use IEEE-754 float math for monetary or tax calculations.
 */
export function toDecimal(value: Prisma.Decimal | number | string | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined || value === "") {
    return new Prisma.Decimal(0);
  }
  if (value instanceof Prisma.Decimal) {
    return value;
  }
  const clean = typeof value === "string" ? value.replace(/,/g, "").trim() : value;
  if (clean === "") return new Prisma.Decimal(0);
  return new Prisma.Decimal(clean);
}

export function roundDecimal(value: Prisma.Decimal | number | string | null | undefined, scale = 2): Prisma.Decimal {
  const dec = toDecimal(value);
  return new Prisma.Decimal(dec.toFixed(scale, Prisma.Decimal.ROUND_HALF_UP));
}

export function addDecimals(...values: (Prisma.Decimal | number | string | null | undefined)[]): Prisma.Decimal {
  return roundDecimal(
    values.reduce<Prisma.Decimal>((acc, val) => acc.plus(toDecimal(val)), new Prisma.Decimal(0))
  );
}

export function subtractDecimal(
  minuend: Prisma.Decimal | number | string | null | undefined,
  subtrahend: Prisma.Decimal | number | string | null | undefined
): Prisma.Decimal {
  return roundDecimal(toDecimal(minuend).minus(toDecimal(subtrahend)));
}

export function multiplyDecimal(
  a: Prisma.Decimal | number | string | null | undefined,
  b: Prisma.Decimal | number | string | null | undefined
): Prisma.Decimal {
  return roundDecimal(toDecimal(a).times(toDecimal(b)));
}

export function percentOfDecimal(
  base: Prisma.Decimal | number | string | null | undefined,
  percent: Prisma.Decimal | number | string | null | undefined
): Prisma.Decimal {
  return roundDecimal(toDecimal(base).times(toDecimal(percent)).dividedBy(100));
}

export function decimalToNumber(value: Prisma.Decimal | number | string | null | undefined): number {
  return Number(roundDecimal(value).toFixed(2));
}

export function formatInr(value: Prisma.Decimal | number | string | null | undefined): string {
  const num = decimalToNumber(value);
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
