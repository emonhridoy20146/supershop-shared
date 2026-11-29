import { describe, expect, it } from "vitest";
import { canonicalJson, sha256Hex } from "./hash";

describe("sha256Hex", () => {
  it("matches the published test vectors", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });

  it("hashes several blocks and non-ASCII text as UTF-8", () => {
    expect(sha256Hex("a".repeat(1000))).toBe(
      "41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3",
    );
    expect(sha256Hex("৳1,25,000.50 — দাম")).toBe(
      "cec6b70f766982b508790ad49f6e8051ebc518da68945c43d8afa06e702d64a8",
    );
    expect(sha256Hex("😀x")).toBe(
      "10f5e9cdd01d869815a52f43599f9c372ffa4b41cda11b5180da85dc0928333c",
    );
    // A lone surrogate is encoded as U+FFFD, like TextEncoder and Node do.
    expect(sha256Hex("\ud800")).toBe(
      "83d544ccc223c057d2bf80d3f2a32982c32c3c0db8e2674820da5064783fb097",
    );
  });
});

describe("canonicalJson", () => {
  it("sorts keys at every level and drops undefined members", () => {
    const a = canonicalJson({ b: 1, a: { d: [1, 2], c: "x" }, e: undefined });
    const b = canonicalJson({ a: { c: "x", d: [1, 2] }, b: 1 });
    expect(a).toBe(b);
    expect(a).toBe('{"a":{"c":"x","d":[1,2]},"b":1}');
  });

  it("keeps array order and encodes primitives like JSON", () => {
    expect(canonicalJson([3, 1, 2])).toBe("[3,1,2]");
    expect(canonicalJson([true, false, null, "é"])).toBe('[true,false,null,"é"]');
    expect(canonicalJson(-0)).toBe("0");
  });

  it("refuses values JSON cannot carry exactly", () => {
    expect(() => canonicalJson(Number.NaN)).toThrow(RangeError);
    expect(() => canonicalJson([undefined])).toThrow(RangeError);
    expect(() => canonicalJson(10n)).toThrow(RangeError);
  });
});
