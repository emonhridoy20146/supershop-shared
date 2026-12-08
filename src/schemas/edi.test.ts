import { describe, expect, it } from "vitest";
import {
  EDI_DOCUMENT_TYPES,
  EDI_DOCUMENT_TYPE_LABELS,
  EDIFACT_MESSAGE_TYPES,
  createEdiConnectionBodySchema,
  ediInboundDocumentSchema,
  updateEdiConnectionBodySchema,
} from "./edi";

const ID = "0190f0a0-0000-7000-8000-000000000001";

describe("EDI schemas (SRM-12, D-213)", () => {
  it("labels every document type and maps it to an EDIFACT message", () => {
    EDI_DOCUMENT_TYPES.forEach((type) => {
      expect(EDI_DOCUMENT_TYPE_LABELS[type]).toBeTruthy();
      // Six capitals: matches "ORDERS", rejects "Orders" and "DESADV1".
      // https://regex101.com/?regex=%5E%5BA-Z%5D%7B6%7D%24&testString=ORDERS
      expect(EDIFACT_MESSAGE_TYPES[type]).toMatch(/^[A-Z]{6}$/);
    });
  });

  it("defaults a connection to pull mode with prices and no IP list", () => {
    const body = createEdiConnectionBodySchema.parse({
      id: ID,
      supplierId: ID,
      actingUserId: ID,
      format: "edifact",
      partnerId: "8841234500005",
    });
    expect(body).toMatchObject({
      outboundUrl: null,
      sendPrices: true,
      allowedIps: [],
      ourId: null,
    });
    expect(
      createEdiConnectionBodySchema.safeParse({ ...body, partnerId: "ACME LTD" }).success,
    ).toBe(false);
  });

  it("asks why a connection is switched off", () => {
    expect(updateEdiConnectionBodySchema.safeParse({ isActive: false }).success).toBe(false);
    expect(
      updateEdiConnectionBodySchema.safeParse({ isActive: false, reason: "Contract ended" })
        .success,
    ).toBe(true);
  });

  it("reads the three inbound JSON documents", () => {
    const asn = ediInboundDocumentSchema.parse({
      type: "asn",
      ref: "A-1",
      despatchNo: "DN-77",
      orderNumber: "PO-1",
      lines: [{ lineNo: 1, qtyMilli: 12_000 }],
    });
    expect(asn).toMatchObject({ type: "asn", expectedAt: null, vehicleNo: null });
    const invoice = ediInboundDocumentSchema.parse({
      type: "invoice",
      ref: "I-1",
      orderNumber: "PO-1",
      invoiceNo: "INV-9",
      invoiceDate: "2026-12-08",
      subtotalPaisa: 100_000,
      vatPaisa: 15_000,
    });
    expect(invoice).toMatchObject({ receiptNumber: null, mushakNo: null });
    expect(
      ediInboundDocumentSchema.safeParse({
        type: "order_response",
        ref: "R-1",
        orderNumber: "PO-1",
        response: "confirmed",
      }).success,
    ).toBe(true);
    // Money stays integer paisa, as everywhere in the API.
    expect(ediInboundDocumentSchema.safeParse({ ...invoice, vatPaisa: 15.5 }).success).toBe(false);
  });
});
