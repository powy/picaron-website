import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordersToCsv, type ExportedOrder } from './export-csv';

const ORDER: ExportedOrder = {
  reference: 'PIC-000012',
  // 30 November at 23:30 UTC is already 1 December in France.
  createdAt: '2026-11-30T23:30:00.000Z',
  status: 'shipped',
  customerName: 'Chloé Dupont',
  customerEmail: 'chloe@exemple.fr',
  items: [
    { productId: 'boucaniers', quantity: 1 },
    { productId: 'armand', quantity: 2 },
  ],
  totalCents: 7699,
  shippingCents: 700,
  shippingMethod: 'mondial_relay',
  trackingNumber: 'TRK123',
  shippedAt: '2026-12-02T08:00:00.000Z',
};

const BOM = '﻿';
const HEADER =
  "N° de commande;Date;Statut;Client;E-mail;Produits;Total;Frais de port;Livraison;N° de suivi;Date d'expédition";

/** The line of one order, without the header or the final CRLF. */
const line = (order: Partial<ExportedOrder>) => ordersToCsv([{ ...ORDER, ...order }]).split('\r\n').slice(1, -1).join('\r\n');
const cells = (order: Partial<ExportedOrder>) => line(order).split(';');

test('BO-R21: the file starts with a byte order mark and a header naming every column', () => {
  assert.equal(ordersToCsv([]), `${BOM}${HEADER}\r\n`);
});

test('BO-R21: an order gives every column, in French, separated by ;', () => {
  assert.equal(
    ordersToCsv([ORDER]),
    `${BOM}${HEADER}\r\n` +
      'PIC-000012;01/12/2026 00:30;Expédiée;Chloé Dupont;chloe@exemple.fr;' +
      '1 × Boucaniers, 2 × Armand ou Les Rêveurs du Nouveau Monde;76,99;7,00;Mondial Relay;TRK123;02/12/2026 09:00\r\n'
  );
});

test('BO-R21: one line per order, in the order given', () => {
  const lines = ordersToCsv([ORDER, { ...ORDER, reference: 'PIC-000003' }]).split('\r\n');
  assert.equal(lines.length, 4);
  assert.match(lines[1], /^PIC-000012;/);
  assert.match(lines[2], /^PIC-000003;/);
  assert.equal(lines[3], '');
});

test('BO-R21: an order not shipped has empty tracking number and shipping date', () => {
  assert.deepEqual(cells({ status: 'paid', trackingNumber: null, shippedAt: null }).slice(-2), ['', '']);
});

test('BO-R21: amounts have two decimals and a comma', () => {
  assert.deepEqual(cells({ totalCents: 123405, shippingCents: 0 }).slice(6, 8), ['1234,05', '0,00']);
});

test('BO-R21: a cell starting with =, +, - or @ is neutralised', () => {
  for (const start of ['=', '+', '-', '@']) {
    assert.equal(cells({ customerName: `${start}1+1` })[3], `'${start}1+1`, start);
  }
  assert.equal(cells({ customerEmail: '=cmd@exemple.fr' })[4], "'=cmd@exemple.fr");
  assert.equal(cells({ trackingNumber: '-123' })[9], "'-123");
});

test('BO-R21: a tab or a line break before a formula does not hide it', () => {
  assert.equal(cells({ customerName: '\t=1+1' })[3], "'\t=1+1");
  assert.equal(line({ customerName: '\r=1+1' }).includes(';"\'\r=1+1";'), true);
});

test('BO-R21: =, +, - and @ further in a cell are left as typed', () => {
  assert.equal(cells({ customerName: 'Jean-Paul = @jp +1' })[3], 'Jean-Paul = @jp +1');
});

test('BO-R21: a cell holding ;, a quote or a line break stays one cell', () => {
  assert.ok(line({ customerName: 'Dupont; Jean' }).includes(';"Dupont; Jean";'));
  assert.ok(line({ customerName: 'Jean "JD" Dupont' }).includes(';"Jean ""JD"" Dupont";'));
  assert.ok(line({ customerName: 'Jean\nDupont' }).includes(';"Jean\nDupont";'));
  assert.ok(line({ customerName: 'Jean\r\nDupont' }).includes(';"Jean\r\nDupont";'));
});

test('BO-R21: a formula that also needs quotes is both neutralised and quoted', () => {
  assert.ok(line({ customerName: '=HYPERLINK("x";"y")' }).includes(';"\'=HYPERLINK(""x"";""y"")";'));
});
