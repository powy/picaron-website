import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShippingEmail, type ShippedOrder } from './shipping-notification';

const order: ShippedOrder = {
  id: 123,
  public_id: '00000000-0000-4000-8000-000000000000',
  statut: 'shipped',
  mode_livraison: 'mondial_relay',
  langue: 'fr',
  lignes_produits: [{ produit: 'boucaniers', quantite: 1, prix_unitaire_centimes: 6900 }],
  montant_total: '76.99',
  frais_livraison: '7.99',
  email_client: 'jean@exemple.fr',
  telephone_client: null,
  adresse_nom: 'Jean Dupont',
  adresse_code_postal: '75002',
  point_relais_id: '012345',
  point_relais_nom: 'Tabac des Pirates',
  point_relais_adresse: '3 quai des Brumes',
  point_relais_code_postal: '69001',
  point_relais_ville: 'Lyon',
  livraison_nom: null,
  livraison_ligne1: null,
  livraison_ligne2: null,
  livraison_code_postal: null,
  livraison_ville: null,
  livraison_pays: null,
  stripe_payment_intent_id: null,
  email_confirmation_envoye_le: null,
  numero_suivi: '12345678',
};

const colissimo: ShippedOrder = {
  ...order,
  mode_livraison: 'colissimo',
  point_relais_id: null,
  point_relais_nom: null,
  point_relais_adresse: null,
  point_relais_code_postal: null,
  point_relais_ville: null,
  livraison_nom: 'Jean Dupont',
  livraison_ligne1: '8 rue du Port',
  livraison_code_postal: '13002',
  livraison_ville: 'Marseille',
  livraison_pays: 'FR',
  numero_suivi: '6A12345678901',
};

const MONDIAL_RELAY_LINK = 'https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=12345678&codePostal=75002';
const COLISSIMO_LINK = 'https://www.laposte.fr/outils/suivre-vos-envois?code=6A12345678901';

test('BO-R19: in French, the parcel has left, with its number, tracking link and pickup point', () => {
  const email = buildShippingEmail(order);
  assert.equal(email.to, 'jean@exemple.fr');
  assert.match(email.subject, /PIC-000123/);
  assert.match(email.subject, /expédié/);
  for (const text of ['Bonjour Jean Dupont', '12345678', MONDIAL_RELAY_LINK, 'Tabac des Pirates', '3 quai des Brumes', '69001 Lyon']) {
    assert.ok(email.text.includes(text), text);
  }
  assert.match(email.html, /lang="fr"/);
  assert.ok(email.html.includes(MONDIAL_RELAY_LINK.replace('&', '&amp;')));
  assert.ok(email.html.includes('Tabac des Pirates'));
});

test('BO-R19: in English for an English order', () => {
  const email = buildShippingEmail({ ...order, langue: 'en' });
  assert.match(email.subject, /PIC-000123/);
  assert.match(email.subject, /shipped|on its way/);
  for (const text of ['Hello Jean Dupont', '12345678', MONDIAL_RELAY_LINK, 'Tabac des Pirates']) {
    assert.ok(email.text.includes(text), text);
  }
  assert.doesNotMatch(email.text, /Bonjour/);
  assert.match(email.html, /lang="en"/);
});

test("BO-R19: a Colissimo order links to La Poste's tracking, without a pickup point", () => {
  for (const langue of ['fr', 'en']) {
    const email = buildShippingEmail({ ...colissimo, langue });
    assert.ok(email.text.includes(COLISSIMO_LINK), langue);
    assert.ok(email.text.includes('6A12345678901'), langue);
    assert.doesNotMatch(email.text, /mondialrelay|point relais|pickup point/i, langue);
  }
});

test('BO-R19: a tracking number with spaces stays one address', () => {
  const email = buildShippingEmail({ ...colissimo, numero_suivi: '6A 123' });
  assert.ok(email.text.includes('https://www.laposte.fr/outils/suivre-vos-envois?code=6A%20123'));
});

test('BO-R19: what the customer typed cannot add HTML to the email', () => {
  const email = buildShippingEmail({ ...order, adresse_nom: '<img src=x>', point_relais_nom: 'A & <B>' });
  assert.doesNotMatch(email.html, /<img|<B>/);
  assert.ok(email.html.includes('&lt;img src=x&gt;'));
});
