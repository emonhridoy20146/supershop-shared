/**
 * Zod-free constants of `schemas/compliance.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/compliance.ts` re-exports them.
 */
import type {
  ExpiryState,
  FilingKind,
  FilingStatus,
  InspectionAuthority,
  LicenceKind,
} from "../schemas/compliance";

/** A dated document's state on a day, with the notice window. */
export const EXPIRY_STATES = ["valid", "expiring", "expired", "no_expiry"] as const;

export function expiryState(
  expiresOn: string | null,
  today: string,
  noticeDays: number,
): ExpiryState {
  if (expiresOn === null) return "no_expiry";
  if (expiresOn < today) return "expired";
  const notice = new Date(Date.parse(`${today}T00:00:00Z`) + noticeDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return expiresOn <= notice ? "expiring" : "valid";
}

// CMP-01 / CMP-02: licences ---------------------------------------------------------------------

export const LICENCE_KINDS = [
  "trade_licence",
  "fire_licence",
  "bfsa_registration",
  "bsti_packaging",
  "dbid",
  "environment_clearance",
  "drug_licence",
  "other",
] as const;

export const LICENCE_KIND_LABELS: Readonly<Record<LicenceKind, string>> = {
  trade_licence: "Trade licence",
  fire_licence: "Fire licence",
  bfsa_registration: "BFSA food business registration",
  bsti_packaging: "BSTI packaging / labelling licence",
  dbid: "DBID (e-commerce) registration",
  environment_clearance: "Environmental clearance",
  drug_licence: "Drug licence",
  other: "Other permit",
};

// CMP-02: renewal tasks -----------------------------------------------------------------------

export const COMPLIANCE_TASK_STATUSES = ["open", "done", "cancelled"] as const;

// CMP-04: inspections and fines -----------------------------------------------------------------

export const INSPECTION_AUTHORITIES = [
  "mobile_court",
  "consumer_rights",
  "bsti",
  "bfsa",
  "city_corporation",
  "fire_service",
  "vat",
  "labour",
  "environment",
  "other",
] as const;

export const INSPECTION_AUTHORITY_LABELS: Readonly<Record<InspectionAuthority, string>> = {
  mobile_court: "Mobile court",
  consumer_rights: "Consumer rights (DNCRP)",
  bsti: "BSTI",
  bfsa: "BFSA",
  city_corporation: "City corporation / pourashava",
  fire_service: "Fire service",
  vat: "VAT office",
  labour: "Labour inspection (DIFE)",
  environment: "Department of Environment",
  other: "Other",
};

export const INSPECTION_OUTCOMES = ["no_issue", "warning", "fine", "sealed", "other"] as const;

// CMP-05: filing calendar -----------------------------------------------------------------------

export const FILING_KINDS = [
  "vat_return",
  "vds_deposit",
  "tds_deposit",
  "salary_tax_deposit",
  "tds_quarterly_return",
] as const;

export const FILING_KIND_LABELS: Readonly<Record<FilingKind, string>> = {
  vat_return: "VAT return (Mushak-9.1)",
  vds_deposit: "VDS deposit",
  tds_deposit: "TDS deposit",
  salary_tax_deposit: "Salary tax deposit",
  tds_quarterly_return: "Withholding tax return (quarterly)",
};

/** Filings marked by hand (deposits are known from the books). */
export const MARKED_FILING_KINDS = ["vat_return", "tds_quarterly_return"] as const;

export const FILING_STATUSES = ["done", "upcoming", "due", "overdue"] as const;

/** Due within a week counts as `due`; before that `upcoming`. */
export function filingStatus(dueOn: string, doneOn: string | null, today: string): FilingStatus {
  if (doneOn !== null) return "done";
  if (dueOn < today) return "overdue";
  const week = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return dueOn <= week ? "due" : "upcoming";
}

/** The fiscal quarter (`YYYY-Qn`, year = the fiscal year's start) a month falls in. */
export function fiscalQuarterOf(month: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const fy = m >= 7 ? year : year - 1;
  return `${fy}-Q${Math.floor(((m - 7 + 12) % 12) / 3) + 1}`;
}
