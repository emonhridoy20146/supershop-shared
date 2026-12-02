import { describe, expect, it } from "vitest";
import {
  barcodeCodeSchema,
  createProductBodySchema,
  hsCodeSchema,
  skuSchema,
  slugify,
  variantBranchBodySchema,
} from "./catalog";
import {
  createAdjustmentBodySchema,
  createRelocationBodySchema,
  createRepackBodySchema,
  createStockCountBodySchema,
  createTransferBodySchema,
} from "./inventory";
import { bulkPriceChangeBodySchema, createPriceChangeBodySchema } from "./pricing";
import {
  createGoodsReceiptBodySchema,
  createPurchaseOrderBodySchema,
  purchaseReturnLineSchema,
} from "./purchasing";
import {
  createSupplierBodySchema,
  routingNumberSchema,
  supplierAccountInputSchema,
} from "./suppliers";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const ID2 = "01890a5d-ac96-774b-bcce-b302099a8058";

const product = (variants: unknown[], saleType = "piece") => ({
  id: ID,
  name: "Miniket rice",
  categoryId: ID,
  baseUnitId: ID,
  saleType,
  vatRateBp: 0,
  variants,
});

describe("catalog schemas", () => {
  it("normalises SKUs, slugs and HS codes and checks barcode check digits", () => {
    expect(skuSchema.parse(" rice-5kg ")).toBe("RICE-5KG");
    expect(slugify("Miniket Rice (5 kg)!")).toBe("miniket-rice-5-kg");
    expect(hsCodeSchema.parse("1006.30.10")).toBe("10063010");
    expect(barcodeCodeSchema.safeParse("4006381333931").success).toBe(true);
    expect(barcodeCodeSchema.safeParse("4006381333932").success).toBe(false);
    expect(barcodeCodeSchema.safeParse("INT-0001").success).toBe(true);
  });

  it("tracks serials only on piece products, with a warranty of 1–120 months (CAT-15)", () => {
    const variant = { id: ID, name: "Phone", pricePaisa: 50_000, mrpPaisa: null };
    const phone = createProductBodySchema.parse({
      ...product([variant]),
      trackSerial: true,
      warrantyMonths: 12,
    });
    expect(phone).toMatchObject({ trackSerial: true, warrantyMonths: 12 });
    expect(createProductBodySchema.parse(product([variant]))).toMatchObject({
      trackSerial: false,
      warrantyMonths: null,
    });
    const weighed = createProductBodySchema.safeParse({
      ...product([variant], "weight"),
      trackSerial: true,
    });
    expect(weighed.error?.issues.some((issue) => issue.path[0] === "trackSerial")).toBe(true);
    expect(
      createProductBodySchema.safeParse({ ...product([variant]), warrantyMonths: 121 }).success,
    ).toBe(false);
  });

  it("keeps prices at or below the MRP and pieces whole", () => {
    const variant = { id: ID, name: "5 kg", pricePaisa: 50_000, mrpPaisa: 52_000 };
    expect(createProductBodySchema.safeParse(product([variant])).success).toBe(true);
    const above = createProductBodySchema.safeParse(product([{ ...variant, pricePaisa: 53_000 }]));
    expect(above.error?.issues[0]?.path).toEqual(["variants", 0, "pricePaisa"]);
    const loose = createProductBodySchema.parse(product([{ ...variant, mrpPaisa: null }]));
    expect(loose.variants[0]?.mrpPaisa).toBeNull();
    const halfPack = createProductBodySchema.safeParse(
      product([{ ...variant, packs: [{ id: ID2, unitId: ID, factorMilli: 1500 }] }]),
    );
    expect(halfPack.success).toBe(false);
    const weighedPack = createProductBodySchema.safeParse(
      product([{ ...variant, packs: [{ id: ID2, unitId: ID, factorMilli: 1500 }] }], "weight"),
    );
    expect(weighedPack.success).toBe(true);
  });

  it("refuses duplicate SKUs, barcodes and defaults within one product", () => {
    const a = {
      id: ID,
      sku: "A1",
      name: "A",
      pricePaisa: 100,
      isDefault: true,
      barcodes: [{ code: "4006381333931" }],
    };
    const b = {
      id: ID2,
      sku: "A1",
      name: "B",
      pricePaisa: 100,
      isDefault: true,
      barcodes: [{ code: "4006381333931" }],
    };
    const messages = createProductBodySchema
      .safeParse(product([a, b]))
      .error?.issues.map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        "Two variants share a SKU",
        "A barcode is listed twice",
        "Only one variant can be the default",
      ]),
    );
  });

  it("keeps branch maximums above minimums", () => {
    const body = { isListed: true, minQtyMilli: 5000, maxQtyMilli: 1000, reorderQtyMilli: null };
    expect(variantBranchBodySchema.safeParse(body).success).toBe(false);
  });
});

describe("pricing schemas", () => {
  it("removes branch overrides but never the base price", () => {
    expect(
      createPriceChangeBodySchema.safeParse({
        id: ID,
        variantId: ID,
        branchId: ID2,
        newPricePaisa: null,
      }).success,
    ).toBe(true);
    expect(
      createPriceChangeBodySchema.safeParse({ id: ID, variantId: ID, newPricePaisa: null }).success,
    ).toBe(false);
    const twice = bulkPriceChangeBodySchema.safeParse({
      changes: [
        { id: ID, variantId: ID, newPricePaisa: 100 },
        { id: ID2, variantId: ID, newPricePaisa: 200 },
      ],
    });
    expect(twice.error?.issues[0]?.message).toBe("This price is changed twice in the same request");
  });
});

describe("supplier and purchasing schemas", () => {
  it("validates bank routing numbers and MFS wallets (PAY-10)", () => {
    expect(routingNumberSchema.parse("090-261-725")).toBe("090261725");
    expect(routingNumberSchema.safeParse("12345").success).toBe(false);
    const bank = supplierAccountInputSchema.safeParse({
      type: "bank",
      bankName: "Sonali Bank",
      branchName: "Gazipur",
      accountName: "ABC Traders",
      accountNo: "0123-4567-89",
      routingNo: "200260739",
    });
    expect(bank.success).toBe(true);
    const wallet = supplierAccountInputSchema.parse({
      type: "mfs",
      provider: "bkash",
      accountName: "ABC Traders",
      accountNo: "+8801712345678",
    });
    expect(wallet.accountNo).toBe("01712345678");
    expect(createSupplierBodySchema.parse({ id: ID, name: "ABC" }).openingBalancePaisa).toBe(0);
  });

  it("takes either a unit cost or a line total on purchase lines", () => {
    const line = { variantId: ID, qtyMilli: 12_000 };
    const po = (lines: unknown[]) =>
      createPurchaseOrderBodySchema.safeParse({ id: ID, supplierId: ID, lines });
    expect(po([{ ...line, lineTotalPaisa: 100_000 }]).success).toBe(true);
    expect(po([{ ...line }]).success).toBe(false);
    expect(po([{ ...line, costPaisa: 1, lineTotalPaisa: 1 }]).success).toBe(false);
    expect(
      po([
        { ...line, costPaisa: 1 },
        { ...line, costPaisa: 2 },
      ]).success,
    ).toBe(false);
    const grn = createGoodsReceiptBodySchema.parse({
      id: ID,
      supplierId: ID,
      lines: [{ ...line, costPaisa: 8333, freeQtyMilli: 1000 }],
    });
    expect(grn.lines[0]).toMatchObject({ freeQtyMilli: 1000, vatPaisa: 0, batchNo: null });
    expect(grn.discountPaisa).toBe(0);
    expect(purchaseReturnLineSchema.safeParse({ variantId: ID, qtyMilli: 1000 }).success).toBe(
      true,
    );
  });
});

describe("inventory schemas", () => {
  it("matches adjustment quantities to the reason's direction", () => {
    const body = (reason: string, qtyMilli: number) =>
      createAdjustmentBodySchema.safeParse({
        id: ID,
        reason,
        lines: [{ variantId: ID, qtyMilli }],
      });
    expect(body("damage", -1000).success).toBe(true);
    expect(body("damage", 1000).success).toBe(false);
    expect(body("found", 1000).success).toBe(true);
    expect(body("found", -1000).success).toBe(false);
    expect(body("other", 1000).success && body("other", -1000).success).toBe(true);
    expect(body("other", 0).success).toBe(false);
  });

  it("needs two different branches or locations and sensible count scopes", () => {
    expect(
      createTransferBodySchema.safeParse({
        id: ID,
        fromBranchId: ID,
        toBranchId: ID,
        lines: [{ variantId: ID, qtyMilli: 1000 }],
      }).success,
    ).toBe(false);
    expect(
      createRelocationBodySchema.safeParse({
        id: ID,
        fromLocationId: ID,
        toLocationId: ID,
        reason: "Restock",
        lines: [{ variantId: ID, qtyMilli: 1000 }],
      }).success,
    ).toBe(false);
    expect(createStockCountBodySchema.safeParse({ id: ID, type: "full" }).success).toBe(true);
    expect(createStockCountBodySchema.safeParse({ id: ID, type: "cycle" }).success).toBe(false);
    expect(
      createStockCountBodySchema.safeParse({ id: ID, type: "full", variantIds: [ID] }).success,
    ).toBe(false);
  });

  it("repacks into different SKUs", () => {
    const repack = (outputVariant: string) =>
      createRepackBodySchema.safeParse({
        id: ID,
        input: { variantId: ID, qtyMilli: 50_000 },
        outputs: [{ variantId: outputVariant, qtyMilli: 48_000, contentMilli: 1000 }],
      });
    expect(repack(ID2).success).toBe(true);
    expect(repack(ID).success).toBe(false);
  });
});
