import { describe, expect, it } from "vitest";
import { getAuthErrorMessage } from "../src/features/auth/error-messages.js";

describe("getAuthErrorMessage", () => {
  it("maps credential failures to a generic message", () => {
    expect(getAuthErrorMessage({ status: 401 })).toBe("Invalid email or password.");
    expect(getAuthErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD" })).toBe(
      "Invalid email or password.",
    );
  });

  it("maps duplicate account and missing phone errors", () => {
    expect(getAuthErrorMessage({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" })).toBe(
      "An account with this email already exists.",
    );
    expect(getAuthErrorMessage({ code: "PHONE_REQUIRED" })).toBe(
      "A valid phone number is required to create an account.",
    );
  });

  it("maps rate limits and server failures without echoing raw details", () => {
    expect(getAuthErrorMessage({ status: 429 })).toBe(
      "Too many attempts. Please wait a moment and try again.",
    );
    expect(getAuthErrorMessage({ status: 503, message: "internal secret stack" })).toBe(
      "Something went wrong on our side. Please try again.",
    );
    expect(getAuthErrorMessage(null)).toBe("Something went wrong. Please try again.");
  });
});
