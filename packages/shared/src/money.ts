import { LIMITS } from "./constants.js";

/**
 * Checks that a weight in kg is a finite number with at most 3 decimal places.
 */
export function hasValidWeightPrecision(weightKg: number): boolean {
  if (!Number.isFinite(weightKg)) return false;
  return Math.abs(Math.round(weightKg * 1000) - weightKg * 1000) < 1e-6;
}

/**
 * Computes integer minor-unit fee for a single item: round(weightKg * unitPricePerKgMinor).
 */
export function computeItemFeeMinor(weightKg: number, unitPricePerKgMinor: number): number {
  return Math.round(weightKg * unitPricePerKgMinor);
}

/**
 * Checks that recyclable + non-recyclable weights match actualWeightKg within +/-0.001 kg.
 */
export function isRecyclingSplitValid(
  actualWeightKg: number,
  recyclableWeightKg: number,
  nonRecyclableWeightKg: number,
): boolean {
  if (recyclableWeightKg < 0 || nonRecyclableWeightKg < 0) return false;
  const sum = recyclableWeightKg + nonRecyclableWeightKg;
  return Math.abs(sum - actualWeightKg) <= LIMITS.RECYCLING_TOLERANCE_KG;
}
