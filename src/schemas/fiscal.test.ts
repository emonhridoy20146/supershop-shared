import { describe, expect, it } from "vitest";
import {
  FISCAL_MAX_ATTEMPTS,
  FISCAL_RETRY_MINUTES,
  fiscalResultBodySchema,
  registerFiscalDeviceBodySchema,
} from "./fiscal";

const ID = "0190a8b4-7c6e-7d2a-9f3b-1c2d3e4f5a6b";
const PEM = "-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIA==\n-----END PRIVATE KEY-----";
const base = { id: ID, branchId: ID, name: "Till 1 SDC", serialNo: "SDC-0001" };

describe("fiscal device registration", () => {
  it("ties an SDC to a counter", () => {
    expect(registerFiscalDeviceBodySchema.safeParse({ ...base, mode: "sdc" }).success).toBe(false);
    expect(
      registerFiscalDeviceBodySchema.safeParse({ ...base, mode: "sdc", terminalId: ID }).success,
    ).toBe(true);
  });

  it("takes a key only for PKI", () => {
    expect(registerFiscalDeviceBodySchema.safeParse({ ...base, mode: "pki" }).success).toBe(false);
    expect(
      registerFiscalDeviceBodySchema.safeParse({ ...base, mode: "pki", privateKeyPem: PEM })
        .success,
    ).toBe(true);
    expect(
      registerFiscalDeviceBodySchema.safeParse({ ...base, mode: "efd", privateKeyPem: PEM })
        .success,
    ).toBe(false);
    expect(
      registerFiscalDeviceBodySchema.safeParse({ ...base, mode: "pki", privateKeyPem: "abc" })
        .success,
    ).toBe(false);
  });
});

describe("fiscal results", () => {
  it("needs the signed document's hash", () => {
    const signed = {
      outcome: "signed",
      payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      approvalCode: "A1B2-C3D4",
      deviceRef: "SDC-0001/17",
      signedPayload: "c2lnbmF0dXJl",
      signedAt: "2026-12-07T10:00:00+06:00",
    };
    expect(fiscalResultBodySchema.safeParse(signed).success).toBe(true);
    expect(fiscalResultBodySchema.safeParse({ ...signed, payloadHash: "ABC" }).success).toBe(false);
    expect(
      fiscalResultBodySchema.safeParse({ outcome: "failed", error: "Paper out" }).success,
    ).toBe(true);
  });

  it("retries with growing gaps before failing", () => {
    expect(FISCAL_RETRY_MINUTES[0]).toBe(1);
    expect(FISCAL_MAX_ATTEMPTS).toBe(FISCAL_RETRY_MINUTES.length + 1);
    expect([...FISCAL_RETRY_MINUTES].sort((a, b) => a - b)).toEqual([...FISCAL_RETRY_MINUTES]);
  });
});
