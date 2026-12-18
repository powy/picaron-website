// The "your parcel has left" email (BO-R19), in the order's language. Pure
// function: sending is done by mailer.ts, triggered by lib/server/admin/actions.ts.

import { formatOrderReference, type ShippingMethod } from '../../checkout/order';
import type { OrderRow } from '../orders/get-order';
import { escapeHtml, type EmailMessage } from './order-confirmation';

/** A row of `commandes` that has been shipped. */
export type ShippedOrder = OrderRow & {
  numero_suivi: string;
  /** Mondial Relay's tracking page asks for the recipient's postal code. */
  adresse_code_postal: string;
};

const COPY = {
  fr: {
    subject: (ref: string) => `Votre commande ${ref} a été expédiée — Picaron`,
    hello: 'Bonjour',
    left: (ref: string) => `Bonne nouvelle : le colis de votre commande ${ref} est parti.`,
    number: 'Numéro de suivi',
    track: 'Suivre mon colis',
    relay: 'Il vous attendra au point relais Mondial Relay :',
    colissimo: 'Il sera livré à votre adresse par Colissimo.',
    colissimo_europe: 'Il sera livré à votre adresse par Colissimo, puis par la poste de votre pays.',
    questions: 'Des questions ? Répondez simplement à cet email ou écrivez-nous à contact@picaron.fr.',
  },
  en: {
    subject: (ref: string) => `Your order ${ref} has shipped — Picaron`,
    hello: 'Hello',
    left: (ref: string) => `Good news: the parcel of your order ${ref} is on its way.`,
    number: 'Tracking number',
    track: 'Track my parcel',
    relay: 'It will wait for you at this Mondial Relay pickup point:',
    colissimo: 'Colissimo will deliver it to your address.',
    colissimo_europe: 'Colissimo, then your national postal service, will deliver it to your address.',
    questions: 'Questions? Just reply to this email or write to contact@picaron.fr.',
  },
};

const TRACKING_PAGES: Record<ShippingMethod, (order: ShippedOrder) => string> = {
  mondial_relay: (order) =>
    `https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=${encodeURIComponent(order.numero_suivi)}&codePostal=${encodeURIComponent(order.adresse_code_postal)}`,
  colissimo: (order) => `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(order.numero_suivi)}`,
  colissimo_europe: (order) => `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(order.numero_suivi)}`,
};

export function buildShippingEmail(order: ShippedOrder): EmailMessage {
  const lang = order.langue === 'en' ? 'en' : 'fr';
  const copy = COPY[lang];
  const reference = formatOrderReference(order.id);
  const trackingUrl = TRACKING_PAGES[order.mode_livraison](order);
  const delivery =
    order.mode_livraison === 'mondial_relay'
      ? [
          copy.relay,
          `${order.point_relais_nom} — ${order.point_relais_adresse}, ${order.point_relais_code_postal} ${order.point_relais_ville}`,
        ]
      : [order.mode_livraison === 'colissimo_europe' ? copy.colissimo_europe : copy.colissimo];

  const text = [
    `${copy.hello} ${order.adresse_nom},`,
    '',
    copy.left(reference),
    '',
    `${copy.number} : ${order.numero_suivi}`,
    `${copy.track} : ${trackingUrl}`,
    '',
    ...delivery,
    '',
    copy.questions,
  ].join('\n');

  const html = `<!doctype html>
<html lang="${lang}"><body style="font-family: Georgia, serif; color: #2b1d0e; max-width: 560px; margin: 0 auto;">
  <p>${escapeHtml(copy.hello)} ${escapeHtml(order.adresse_nom)},</p>
  <p>${escapeHtml(copy.left(reference))}</p>
  <p>${escapeHtml(copy.number)} : <strong>${escapeHtml(order.numero_suivi)}</strong></p>
  <p><a href="${escapeHtml(trackingUrl)}" style="color: #8b1a1a;">${escapeHtml(copy.track)}</a></p>
  <p>${delivery.map(escapeHtml).join('<br>')}</p>
  <p style="font-size: 13px;">${escapeHtml(copy.questions)}</p>
</body></html>`;

  return { to: order.email_client, subject: copy.subject(reference), text, html };
}
