// What a partner may type as a tracking number, shared by the screens and the API.

/** Size of the column commandes.numero_suivi. */
export const MAX_TRACKING_NUMBER_LENGTH = 50;

/**
 * The tracking number in `value`, without surrounding spaces, or null when it is
 * not one: letters, digits, spaces and hyphens, starting with a letter or a
 * digit, at most 50 characters. It goes into the customer's email and into the
 * carrier's address, hence nothing else.
 */
export function parseTrackingNumber(value: unknown): string | null {
  void value;
  throw new Error('not implemented');
}
