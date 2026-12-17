export function getCheckoutErrorMessage(code: string | undefined, fallback: string): string {
  if (code === "AMOUNT_BELOW_MINIMUM") {
    return "This pickup fee is too small to pay by card yet. Please contact support.";
  }
  if (code === "AMOUNT_ABOVE_MAXIMUM") {
    return "This pickup fee is too large to pay by card online. Please contact support.";
  }
  return fallback;
}
