import { describe, expect, it } from "vitest";
import { getCheckoutErrorMessage } from "../src/lib/payment-errors";

describe("getCheckoutErrorMessage", () => {
  it("maps AMOUNT_BELOW_MINIMUM to plain user-facing message", () => {
    expect(getCheckoutErrorMessage("AMOUNT_BELOW_MINIMUM", "raw")).toBe(
      "This pickup fee is too small to pay by card yet. Please contact support.",
    );
  });

  it("maps AMOUNT_ABOVE_MAXIMUM to plain user-facing message", () => {
    expect(getCheckoutErrorMessage("AMOUNT_ABOVE_MAXIMUM", "raw")).toBe(
      "This pickup fee is too large to pay by card online. Please contact support.",
    );
  });

  it("falls back for unknown codes", () => {
    expect(getCheckoutErrorMessage("SOMETHING_ELSE", "fallback")).toBe("fallback");
  });
});
