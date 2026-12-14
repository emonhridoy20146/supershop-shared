import { describe, expect, it } from "vitest";
import { customerLabel, givenNameOf, WALK_IN_LABEL } from "./customer-label";
import { formatBdPhone, isBdMobile, maskPhone, normalizeBdPhone } from "./phone";
import { createCustomerBodySchema, updateCustomerBodySchema } from "./schemas/customers";

describe("normalizeBdPhone", () => {
  it("normalises mobile numbers written in common ways", () => {
    for (const input of [
      "01712345678",
      "01712-345678",
      "01712 345 678",
      "+8801712345678",
      "+880 1712-345678",
      "8801712345678",
      " 01712.345678 ",
    ]) {
      expect(normalizeBdPhone(input), input).toBe("01712345678");
    }
  });

  it("accepts every operator prefix 013–019", () => {
    for (const prefix of ["013", "014", "015", "016", "017", "018", "019"]) {
      expect(normalizeBdPhone(`${prefix}12345678`)).toBe(`${prefix}12345678`);
    }
  });

  it("accepts landline and IP numbers", () => {
    expect(normalizeBdPhone("02-9123456")).toBe("029123456");
    expect(normalizeBdPhone("(02) 55012345")).toBe("0255012345");
    expect(normalizeBdPhone("0721-776655")).toBe("0721776655");
    expect(normalizeBdPhone("09612345678")).toBe("09612345678");
  });

  it("rejects anything that is not a Bangladeshi number", () => {
    for (const input of [
      "",
      "01212345678", // no 012 operator
      "0171234567", // too short
      "017123456789", // too long
      "1712345678", // missing leading zero
      "+447911123456",
      "00447911123456",
      "0171234567a",
      "phone",
    ]) {
      expect(normalizeBdPhone(input), input).toBeNull();
    }
  });
});

describe("isBdMobile", () => {
  it("is true only for normalised mobiles", () => {
    expect(isBdMobile("01712345678")).toBe(true);
    expect(isBdMobile("029123456")).toBe(false);
    expect(isBdMobile("+8801712345678")).toBe(false);
  });
});

describe("formatBdPhone", () => {
  it("formats mobiles as 01712-345678 and Dhaka landlines as 02-…", () => {
    expect(formatBdPhone("01712345678")).toBe("01712-345678");
    expect(formatBdPhone("029123456")).toBe("02-9123456");
    expect(formatBdPhone("0721776655")).toBe("0721776655");
  });
});

describe("maskPhone", () => {
  it("keeps the first four and last three digits", () => {
    expect(maskPhone("01712345123")).toBe("0171****123");
    expect(maskPhone("029123456")).toBe("0291**456");
  });

  it("hides very short values completely", () => {
    expect(maskPhone("12345")).toBe("*****");
  });
});

describe("customerLabel (D-276)", () => {
  it("is the name when one was given", () => {
    expect(customerLabel("Rahima Begum", "01712345678")).toBe("Rahima Begum");
  });
  it("is the masked number for a customer who gave only a number", () => {
    expect(customerLabel(null, "01712345678")).toBe("0171****678");
    expect(customerLabel("  ", "01712345678")).toBe("0171****678");
    expect(customerLabel(null, "0171****678")).toBe("0171****678");
  });
  it("never shows nothing", () => {
    expect(customerLabel(null, null)).toBe(WALK_IN_LABEL);
  });
});

describe("customer bodies (D-276)", () => {
  const id = "01890a5d-ac96-774b-bcce-b302099a8057";
  it("accept a mobile number without a name", () => {
    const body = createCustomerBodySchema.parse({ id, phone: "01712345678" });
    expect(body.name).toBeNull();
  });
  it("need a name or a mobile number", () => {
    expect(createCustomerBodySchema.safeParse({ id }).success).toBe(false);
    expect(createCustomerBodySchema.safeParse({ id, name: "Rahima" }).success).toBe(true);
    expect(updateCustomerBodySchema.safeParse({ name: null, phone: null }).success).toBe(false);
    expect(updateCustomerBodySchema.safeParse({ name: null }).success).toBe(true);
  });
});

describe("givenNameOf (D-276)", () => {
  it("is null when the stored name is only the masked number", () => {
    expect(givenNameOf("0171****678", "01712345678")).toBeNull();
    expect(givenNameOf("0171****678", "0171****678")).toBeNull();
  });
  it("is the name otherwise", () => {
    expect(givenNameOf("Rahima", "01712345678")).toBe("Rahima");
    expect(givenNameOf("Rahima", null)).toBe("Rahima");
  });
});
