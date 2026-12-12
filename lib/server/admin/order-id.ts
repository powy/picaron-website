/** Largest value of the SERIAL column commandes.id. */
const MAX_ID = 2_147_483_647;

/** The order id written in `text` (digits only), or null when no order can have it. */
export function parseOrderId(text: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(text)) return null;
  const id = Number(text);
  return id <= MAX_ID ? id : null;
}
