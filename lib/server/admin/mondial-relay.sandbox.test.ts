// One real call to Mondial Relay's public sandbox account (BDTEST13, published in
// their documentation). Off by default and never in CI: it runs only when
// MONDIAL_RELAY_SANDBOX=1, with `npm run test:sandbox`. Nothing here is a secret.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAdminConfig } from './config';
import type { LabelRequest } from './label-carrier';
import { createMondialRelayCarrier } from './mondial-relay-carrier';

const enabled = process.env.MONDIAL_RELAY_SANDBOX === '1';

const SANDBOX = {
  APP_ENV: 'local',
  DATABASE_URL: 'postgres://unused@localhost/unused',
  ADMIN_AUTH: 'mock',
  ADMIN_LABELS: 'true',
  MONDIAL_RELAY_ENSEIGNE: 'BDTEST13',
  MONDIAL_RELAY_MARQUE: '11',
  MONDIAL_RELAY_PRIVATE_KEY: 'PrivateK',
  MONDIAL_RELAY_SENDER_NAME: 'Picaron Test',
  MONDIAL_RELAY_SENDER_ADDRESS: '1 rue du Test',
  MONDIAL_RELAY_SENDER_POSTAL_CODE: '75001',
  MONDIAL_RELAY_SENDER_CITY: 'Paris',
  MONDIAL_RELAY_SENDER_PHONE: '0102030405',
};

const request: LabelRequest = {
  reference: 'PIC-000001',
  weightGrams: 900,
  language: 'fr',
  recipient: {
    name: 'Jean Dupont',
    email: 'jean.dupont@example.com',
    phone: '0612345678',
    address: { line: '2 rue de la Paix', postalCode: '75002', city: 'Paris', country: 'FR' },
  },
  relay: { id: process.env.MONDIAL_RELAY_SANDBOX_RELAY ?? '066974', name: 'Relais Test', address: '', postalCode: '75001', city: 'Paris' },
};

test('sandbox: Mondial Relay makes a shipment and a PDF label', { skip: !enabled && 'set MONDIAL_RELAY_SANDBOX=1' }, async () => {
  const config = loadAdminConfig(SANDBOX).mondialRelay;
  assert.ok(config);
  const carrier = createMondialRelayCarrier(config);
  const signal = AbortSignal.timeout(carrier.deadlineMs);
  const { shipmentNumber, labelReference } = await carrier.createShipment(request, signal);
  const pdf = await carrier.fetchLabel(labelReference, signal);
  console.log(`sandbox shipment ${shipmentNumber}, label ${pdf.length} bytes`);
  assert.match(shipmentNumber, /^[0-9A-Za-z]{1,50}$/);
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
});
