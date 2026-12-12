// The fake carrier of BO-S5: what the real adapter will have to look like from outside.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTrackingNumber } from '../../admin/tracking-number';
import { createFakeLabelCarrier } from './fake-label-carrier';
import type { LabelRequest } from './label-carrier';

const request: LabelRequest = {
  reference: 'PIC-000042',
  weightGrams: 900,
  language: 'fr',
  recipient: {
    name: 'Jean Dupont',
    email: 'jean@exemple.fr',
    phone: null,
    address: { line: '2 rue de la Paix', postalCode: '75002', city: 'Paris', country: 'FR' },
  },
  relay: { id: '012345', name: 'Tabac Test', address: '1 rue du Relais', postalCode: '75001', city: 'Paris' },
};

test('BO-R22: the fake makes a shipment number that is a valid tracking number, and a PDF', async () => {
  const carrier = createFakeLabelCarrier();
  assert.equal(carrier.carrier, 'mondial_relay');
  const { shipmentNumber, pdf } = await carrier.createLabel(request);
  assert.equal(parseTrackingNumber(shipmentNumber), shipmentNumber);
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.match(pdf.subarray(-6).toString('latin1'), /%%EOF\s*$/);
  assert.ok(pdf.includes(request.reference), 'the label names the order');
  assert.ok(pdf.includes(shipmentNumber), 'the label shows the shipment number');
});

test('BO-R23: two shipments never share a number', async () => {
  const carrier = createFakeLabelCarrier();
  const numbers = await Promise.all(Array.from({ length: 20 }, async () => (await carrier.createLabel(request)).shipmentNumber));
  assert.equal(new Set(numbers).size, 20);
});
