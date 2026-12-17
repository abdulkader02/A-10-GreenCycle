export function formatBdtFromMinor(minor: number | null | undefined): string {
  if (minor === null || minor === undefined || !Number.isFinite(minor)) {
    return "Price not set";
  }
  return `BDT ${(minor / 100).toFixed(2)}`;
}
