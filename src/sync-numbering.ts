/**
 * docs/08 §3 (D-252): a desktop counter numbers its own invoices offline, from its series as the
 * server sent it (`SyncMetaDto.invoiceSeries`), exactly as the server's `issueNumber()` would.
 * Zod-free: the desktop's main process imports it.
 */
import { fiscalYearOf } from "./dates";
import { formatDocumentNumber } from "./numbering";

export interface TerminalInvoiceSeries {
  readonly prefix: string;
  readonly branchCode: string;
  readonly terminalCode: string;
  readonly padding: number;
  readonly fiscalYearStartMonth: number;
}

/** The fiscal-year code (`2627`) a business date numbers in. */
export function invoiceFiscalYearCode(series: TerminalInvoiceSeries, businessDate: string): string {
  return fiscalYearOf(businessDate, series.fiscalYearStartMonth).code;
}

/** `INV-DH-D1-2627-000041`: invoice `number` of the fiscal year `businessDate` falls in. */
export function formatTerminalInvoiceNo(
  series: TerminalInvoiceSeries,
  businessDate: string,
  number: number,
): string {
  return formatDocumentNumber({
    prefix: series.prefix,
    branchCode: series.branchCode,
    terminalCode: series.terminalCode,
    businessDate,
    fiscalYear: invoiceFiscalYearCode(series, businessDate),
    number,
    padding: series.padding,
  });
}
