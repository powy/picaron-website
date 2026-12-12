// The fake carrier of BO-S5: what the real adapter has to look like from outside.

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
const signal = new AbortController().signal;

test('BO-R22: the fake makes a shipment number that is a valid tracking number, and then its PDF', async () => {
  const carrier = createFakeLabelCarrier();
  assert.equal(carrier.carrier, 'mondial_relay');
  const { shipmentNumber, labelReference } = await carrier.createShipment(request, signal);
  assert.equal(parseTrackingNumber(shipmentNumber), shipmentNumber);
  const pdf = await carrier.fetchLabel(labelReference, signal);
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.match(pdf.subarray(-6).toString('latin1'), /%%EOF\s*$/);
  assert.ok(pdf.includes('ETIQUETTE DE TEST'), 'it says it is a test');
  assert.ok(pdf.includes(request.reference), 'the label names the order');
  assert.ok(pdf.includes(shipmentNumber), 'the label shows the shipment number');
});

test('BO-R24: the label of a shipment can be fetched again, by another instance too', async () => {
  const { labelReference } = await createFakeLabelCarrier().createShipment(request, signal);
  const first = await createFakeLabelCarrier().fetchLabel(labelReference, signal);
  const again = await createFakeLabelCarrier().fetchLabel(labelReference, signal);
  assert.deepEqual(again, first);
});

test('BO-R23: two shipments never share a number', async () => {
  const carrier = createFakeLabelCarrier();
  const numbers = await Promise.all(
    Array.from({ length: 20 }, async () => (await carrier.createShipment(request, signal)).shipmentNumber)
  );
  assert.equal(new Set(numbers).size, 20);
});
