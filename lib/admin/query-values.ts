// What GET /admin/orders accepts in its query string, shared so that the screens
// never send a value the API would refuse.

export const MAX_SEARCH_LENGTH = 255;

export const PAGE_NUMBER = /^[1-9]\d{0,5}$/;

/** A real calendar day written YYYY-MM-DD. */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // Date() rolls 30 February over into March: compare to catch it.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
