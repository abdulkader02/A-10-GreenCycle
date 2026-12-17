import { describe, expect, it } from "vitest";
import { formatBdtFromMinor } from "../src/lib/format-money";

describe("formatBdtFromMinor", () => {
  it("formats poisha to BDT with 2 decimals", () => {
    expect(formatBdtFromMinor(0)).toBe("BDT 0.00");
    expect(formatBdtFromMinor(1)).toBe("BDT 0.01");
    expect(formatBdtFromMinor(1500)).toBe("BDT 15.00");
    expect(formatBdtFromMinor(1550)).toBe("BDT 15.50");
    expect(formatBdtFromMinor(99999)).toBe("BDT 999.99");
  });

  it("returns Price not set for null or undefined", () => {
    expect(formatBdtFromMinor(null)).toBe("Price not set");
    expect(formatBdtFromMinor(undefined)).toBe("Price not set");
  });

  it("does not return NaN for invalid numbers", () => {
    expect(formatBdtFromMinor(Number.NaN)).toBe("Price not set");
    expect(formatBdtFromMinor(Number.POSITIVE_INFINITY)).toBe("Price not set");
    expect(formatBdtFromMinor(Number.NEGATIVE_INFINITY)).toBe("Price not set");
  });
});
