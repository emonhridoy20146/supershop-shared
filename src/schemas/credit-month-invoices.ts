/**
 * CRD-23 (D-199): the monthly consolidated invoice for institutional credit accounts.
 *
 * One document per customer and month lists every credit sale of the month with its own
 * Mushak-6.3 invoice number, the VAT by rate, the returns, payments and write-offs, and the opening
 * and closing balance, due `termsDays` after it is issued. It is issued once (on demand or by the
 * monthly job for the account types in `credit.monthInvoiceAccountTypes`) and never changes;
 * the sales' own tax invoices stay the VAT documents.
 */
import { z } from "zod";
import { idSchema, listQuerySchema } from "./common";
import { CREDIT_ACCOUNT_TYPES, type CreditAccountType } from "./customers";
import { yearMonthSchema } from "./finance";

export const createCreditMonthInvoiceBodySchema = z.strictObject({
  id: idSchema,
  customerId: idSchema,
  /** `YYYY-MM`; a month that has ended. */
  period: yearMonthSchema,
});

export const creditMonthInvoiceListQuerySchema = listQuerySchema({
  sort: ["period", "number"],
  defaultSort: "-period",
  filters: {
    customerId: idSchema.optional(),
    period: yearMonthSchema.optional(),
    accountType: z.enum(CREDIT_ACCOUNT_TYPES).optional(),
  },
});

export interface CreditMonthInvoiceSaleDto {
  readonly saleId: string;
  /** The sale's own tax invoice (Mushak-6.3) number. */
  readonly invoiceNo: string;
  readonly businessDate: string;
  readonly branch: { readonly id: string; readonly name: string };
  readonly netPaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
  /** On credit (the rest was paid at the counter). */
  readonly creditPaisa: number;
}

export interface CreditMonthInvoiceVatDto {
  readonly vatRateBp: number;
  readonly netPaisa: number;
  readonly vatPaisa: number;
}

export interface CreditMonthInvoiceDto {
  readonly id: string;
  readonly number: string;
  readonly period: string;
  readonly from: string;
  readonly to: string;
  readonly issuedOn: string;
  readonly dueDate: string;
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly bin: string | null;
    readonly accountType: CreditAccountType;
  };
  readonly sales: readonly CreditMonthInvoiceSaleDto[];
  readonly vatByRate: readonly CreditMonthInvoiceVatDto[];
  readonly totals: {
    readonly netPaisa: number;
    readonly vatPaisa: number;
    readonly totalPaisa: number;
    readonly creditPaisa: number;
  };
  /** The customer ledger over the month. */
  readonly account: {
    readonly openingBalancePaisa: number;
    readonly salesPaisa: number;
    readonly returnsPaisa: number;
    readonly paymentsPaisa: number;
    readonly otherPaisa: number;
    readonly closingBalancePaisa: number;
  };
  readonly createdAt: string;
}

export interface CreditMonthInvoiceRunDto {
  readonly period: string;
  readonly issued: number;
  /** Accounts of the chosen types with nothing on credit that month. */
  readonly skipped: number;
}
