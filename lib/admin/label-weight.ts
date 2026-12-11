// The weight of a parcel, as a partner types it for a label (BO-R22, BO-Q4).
// Shared by the screens and the API, like lib/admin/tracking-number.ts.

/** Mondial Relay's limit for a parcel, 30 kg. */
export const MAX_WEIGHT_GRAMS = 30_000;

/** `value` when it is a whole number of grams from 1 to the maximum, else null. */
export function parseWeightGrams(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_WEIGHT_GRAMS ? value : null;
}

/** The weight in what a partner typed: digits only (no comma, no unit). */
export function weightFromText(text: string): number | null {
  const digits = text.trim();
  return /^\d{1,5}$/.test(digits) ? parseWeightGrams(Number(digits)) : null;
}
