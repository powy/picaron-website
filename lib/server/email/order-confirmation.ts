// Task 9 — content of the order confirmation email (FR/EN). Pure function:
// sending is done by mailer.ts, triggered from handlePaymentEvent().

import { countryName } from '../../checkout/address';
import { formatOrderReference } from '../../checkout/order';
import { formatPriceCents, type ProductId } from '../../products';
import type { OrderRow } from '../orders/get-order';
import { shippingCents, totalCents } from '../orders/get-order';

const PRODUCT_NAMES: Record<ProductId, { fr: string; en: string }> = {
  boucaniers: { fr: 'Boucaniers', en: 'Boucaniers' },
  armand: { fr: 'Armand ou Les Rêveurs du Nouveau Monde', en: 'Armand ou Les Rêveurs du Nouveau Monde' },
};

const COPY = {
  fr: {
    subject: (ref: string) => `Picaron - Confirmation de votre commande ${ref}`,
    hello: 'Bonjour',
    thanks: 'Merci pour votre commande ! Votre paiement a bien été reçu.',
    order: 'Commande Picaron',
    shipping: 'Livraison',
    total: 'Total',
    relay: 'Livraison en point relais Mondial Relay',
    colissimo: 'Livraison à domicile Colissimo',
    colissimo_europe: 'Livraison à domicile Colissimo Europe',
    delivery: 'Livraison en France : préparation de la commande prévue sous 7 jours (délai indicatif), puis acheminement par le transporteur.',
    deliveryEurope: 'Livraison dans l\'Union européenne : préparation de la commande prévue sous 7 jours (délai indicatif), puis acheminement par le transporteur.',
    questions: 'Des questions ? Répondez simplement à cet email ou écrivez-nous à contact@picaron.fr.',
    withdrawal: 'Droit de rétractation : vous avez 14 jours après la réception pour changer d\'avis. Pour l\'exercer, écrivez-nous à contact@picaron.fr.',
  },
  en: {
    subject: (ref: string) => `Picaron - Your order ${ref} is confirmed`,
    hello: 'Hello',
    thanks: 'Thank you for your order! Your payment has been received.',
    order: 'Picaron order',
    shipping: 'Shipping',
    total: 'Total',
    relay: 'Delivery to a Mondial Relay pickup point',
    colissimo: 'Home delivery by Colissimo',
    colissimo_europe: 'Home delivery by Colissimo Europe',
    delivery: 'Delivery in France: your order is expected to be prepared within 7 days (indicative), then delivered by the carrier.',
    deliveryEurope: 'Delivery in the European Union: your order is expected to be prepared within 7 days (indicative), then delivered by the carrier.',
    questions: 'Questions? Just reply to this email or write to contact@picaron.fr.',
    withdrawal: 'Right of withdrawal: you have 14 days after receiving your order to change your mind. To use it, write to contact@picaron.fr.',
  },
};

export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

export interface EmailMessage {
  to: string;
  /** Where a reply goes (internal notifications: the customer). */
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

export function buildOrderConfirmationEmail(order: OrderRow): EmailMessage {
  const lang = order.langue === 'en' ? 'en' : 'fr';
  const copy = COPY[lang];
  const reference = formatOrderReference(order.id);
  const price = (cents: number) => formatPriceCents(cents, lang);

  const lines = [
    ...order.lignes_produits.map(
      (line) => `${PRODUCT_NAMES[line.produit]?.[lang] ?? line.produit} × ${line.quantite} — ${price(line.quantite * line.prix_unitaire_centimes)}`
    ),
    `${copy.shipping} — ${price(shippingCents(order))}`,
  ];
  const shipping =
    order.mode_livraison === 'mondial_relay'
      ? [copy.relay, `${order.point_relais_nom} — ${order.point_relais_adresse}, ${order.point_relais_code_postal} ${order.point_relais_ville}`]
      : [
          order.mode_livraison === 'colissimo_europe' ? copy.colissimo_europe : copy.colissimo,
          `${order.livraison_nom} — ${[order.livraison_ligne1, order.livraison_ligne2].filter(Boolean).join(', ')}, ${order.livraison_code_postal} ${order.livraison_ville}${
            order.livraison_pays && order.livraison_pays !== 'FR' ? `, ${countryName(order.livraison_pays, lang)}` : ''
          }`,
        ];
  const deliveryNote = order.mode_livraison === 'colissimo_europe' ? copy.deliveryEurope : copy.delivery;

  const text = [
    `${copy.hello} ${order.adresse_nom},`,
    '',
    copy.thanks,
    '',
    copy.order,
    reference,
    ...lines.map((line) => `- ${line}`),
    `${copy.total} : ${price(totalCents(order))}`,
    '',
    ...shipping,
    deliveryNote,
    '',
    copy.questions,
    '',
    copy.withdrawal,
  ].join('\n');

  const html = `<!doctype html>
<html lang="${lang}"><body style="font-family: Georgia, serif; color: #2b1d0e; max-width: 560px; margin: 0 auto;">
  <h1 style="color: #8b1a1a; margin-bottom: 4px;">${escapeHtml(copy.order)}</h1>
  <p style="margin-top: 0;"><strong>${reference}</strong></p>
  <p>${escapeHtml(copy.hello)} ${escapeHtml(order.adresse_nom)},</p>
  <p>${escapeHtml(copy.thanks)}</p>
  <ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
  <p><strong>${escapeHtml(copy.total)} : ${escapeHtml(price(totalCents(order)))}</strong></p>
  <p><strong>${escapeHtml(shipping[0])}</strong><br>${escapeHtml(shipping[1])}</p>
  <p>${escapeHtml(deliveryNote)}</p>
  <p style="font-size: 13px;">${escapeHtml(copy.questions)}</p>
  <p style="font-size: 13px;">${escapeHtml(copy.withdrawal)}</p>
</body></html>`;

  return { to: order.email_client, subject: copy.subject(reference), text, html };
}
