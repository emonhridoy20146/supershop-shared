/**
 * What a scan at the POS or at receiving means (POS-01, CAT-03, CAT-05, CAT-06, CAT-24): a
 * registered barcode (pack barcodes multiply), a scale label (weight or price embedded), or GS1
 * data from a 2D code (GTIN with batch, expiry, weight or price). The lookups are the caller's:
 * the web POS asks its snapshot, the desktop POS its SQLite copy, the API the database.
 */
import {
  barcodeLookupKeys,
  DEFAULT_SCALE_BARCODE_FORMAT,
  normalizeScannedCode,
  packScanQtyMilli,
  parseScaleBarcode,
  qtyFromLabelPrice,
  type ScaleBarcodeFormat,
} from "./barcode";
import { GS1_SEPARATOR, parseGs1, type Gs1Data } from "./gs1";
import type { SaleType } from "./schemas/catalog";

export interface ScanLookup {
  /** A registered barcode of a SKU (manufacturer, in-house or pack barcode). */
  readonly findBarcode: (
    code: string,
  ) => { readonly variantId: string; readonly packQtyMilli: number } | null;
  /** The SKU a scale code stands for at this branch, with its current unit price. */
  readonly findScaleCode: (scaleCode: string) => {
    readonly variantId: string;
    readonly saleType: SaleType;
    readonly unitPricePaisa: number;
  } | null;
}

export type ScanResult =
  | {
      readonly kind: "barcode";
      readonly code: string;
      readonly variantId: string;
      readonly qtyMilli: number;
    }
  | {
      readonly kind: "scale";
      readonly code: string;
      readonly variantId: string;
      readonly qtyMilli: number;
      /** Price-embedded labels: the line charges exactly this (`CartLine.labelPricePaisa`). */
      readonly labelPricePaisa: number | null;
    }
  | {
      readonly kind: "gs1";
      readonly code: string;
      readonly variantId: string;
      readonly qtyMilli: number;
      readonly labelPricePaisa: number | null;
      readonly batch: string | null;
      readonly expiryDate: string | null;
      readonly serial: string | null;
      readonly gs1: Gs1Data;
    }
  | {
      readonly kind: "unknown";
      readonly code: string;
      readonly reason: "not_found" | "scale_code_unknown" | "scale_unit_mismatch" | "gtin_unknown";
    };

/** A 14-digit GTIN and its shorter forms (EAN-13, UPC-A, EAN-8) when the leading digits are 0. */
export function gtinCandidates(gtin: string): string[] {
  const keys = [gtin];
  for (const length of [13, 12, 8]) {
    if (gtin.length > length && /^0+$/.test(gtin.slice(0, gtin.length - length))) {
      keys.push(gtin.slice(gtin.length - length));
    }
  }
  return keys;
}

function looksLikeGs1(text: string): boolean {
  return (
    /^\](d2|Q3|C1|e0)/.test(text) ||
    text.includes(GS1_SEPARATOR) ||
    text.startsWith("(") ||
    /^https?:\/\//i.test(text)
  );
}

function fromGs1(code: string, gs1: Gs1Data, lookup: ScanLookup, times: number): ScanResult {
  const found =
    gs1.gtin === null ? null : gtinCandidates(gs1.gtin).map(lookup.findBarcode).find(Boolean);
  if (!found) return { kind: "unknown", code, reason: "gtin_unknown" };
  return {
    kind: "gs1",
    code,
    variantId: found.variantId,
    qtyMilli: gs1.netWeightMilli ?? packScanQtyMilli(found.packQtyMilli, times),
    labelPricePaisa: gs1.pricePaisa,
    batch: gs1.batch,
    expiryDate: gs1.expiryDate,
    serial: gs1.serial,
    gs1,
  };
}

/**
 * Resolves one scan. A registered barcode always wins (a shop may register codes that look like
 * scale labels); then scale labels; then GS1 data. `times` is the quantity multiplier typed
 * before the scan ("3 ×").
 */
export function resolveScan(
  raw: string,
  lookup: ScanLookup,
  options: { readonly scaleFormats?: readonly ScaleBarcodeFormat[]; readonly times?: number } = {},
): ScanResult {
  const times = options.times ?? 1;
  const trimmed = raw.trim();
  if (looksLikeGs1(trimmed)) {
    const gs1 = parseGs1(trimmed);
    if (gs1) return fromGs1(trimmed, gs1, lookup, times);
  }
  const code = normalizeScannedCode(raw);
  for (const key of barcodeLookupKeys(code)) {
    const found = lookup.findBarcode(key);
    if (found) {
      return {
        kind: "barcode",
        code,
        variantId: found.variantId,
        qtyMilli: packScanQtyMilli(found.packQtyMilli, times),
      };
    }
  }
  const scale = parseScaleBarcode(code, options.scaleFormats ?? [DEFAULT_SCALE_BARCODE_FORMAT]);
  if (scale) {
    const sku = lookup.findScaleCode(scale.scaleCode);
    if (!sku) return { kind: "unknown", code, reason: "scale_code_unknown" };
    if (scale.qtyMilli !== null) {
      if (sku.saleType === "piece" || scale.qtyMilli === 0) {
        return { kind: "unknown", code, reason: "scale_unit_mismatch" };
      }
      return {
        kind: "scale",
        code,
        variantId: sku.variantId,
        qtyMilli: scale.qtyMilli,
        labelPricePaisa: null,
      };
    }
    const price = scale.pricePaisa ?? 0;
    if (sku.unitPricePaisa <= 0 || price === 0)
      return { kind: "unknown", code, reason: "scale_unit_mismatch" };
    const qtyMilli = qtyFromLabelPrice(price, sku.unitPricePaisa);
    if (qtyMilli === 0 || (sku.saleType === "piece" && qtyMilli % 1000 !== 0)) {
      return { kind: "unknown", code, reason: "scale_unit_mismatch" };
    }
    return { kind: "scale", code, variantId: sku.variantId, qtyMilli, labelPricePaisa: price };
  }
  const gs1 = parseGs1(code);
  if (gs1) return fromGs1(code, gs1, lookup, times);
  return { kind: "unknown", code, reason: "not_found" };
}
