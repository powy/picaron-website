import { SHIPPING_ZONES, type ShippingMethod } from './order';

/** The address step: Colissimo Europe has its own page, with the EU country list. */
export function checkoutAddressPath(method: ShippingMethod): string {
  return SHIPPING_ZONES[method] === 'europe' ? '/commande/adresse-europe' : '/commande/adresse';
}
