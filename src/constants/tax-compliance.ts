/**
 * Zod-free constants of `schemas/tax-compliance.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/tax-compliance.ts` re-exports them.
 */
/** The months of a fiscal-year quarter: fiscal years start in July (Q1 = July–September). */
export function fiscalQuarterRange(
  fiscalYearStart: number,
  quarter: 1 | 2 | 3 | 4,
): { from: string; to: string } {
  const firstMonth = 7 + (quarter - 1) * 3; // 7, 10, 13, 16
  const year = fiscalYearStart + Math.floor((firstMonth - 1) / 12);
  const month = ((firstMonth - 1) % 12) + 1;
  const lastMonth = month + 2;
  const lastDay = new Date(Date.UTC(year, lastMonth, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(lastMonth)}-${pad(lastDay)}`,
  };
}

// Advance tax (FIN-20) ---------------------------------------------------------------------------

export const ADVANCE_TAX_KINDS = ["collected", "adjusted"] as const;
