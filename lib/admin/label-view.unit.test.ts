// What the screens tell the partner about labels (BO-R22, BO-R24).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AdminOrderLabel } from './order';
import { actionProblem, labelFileName, labelPanel } from './view';

const LABEL: AdminOrderLabel = { carrier: 'mondial_relay', shipmentNumber: 'X1', weightGrams: 900, createdAt: '2026-12-01T10:00:00Z', fileStored: true };
const order = (overrides: Partial<Parameters<typeof labelPanel>[0]>) => ({
  labelsEnabled: true,
  label: null,
  status: 'paid' as const,
  shippingMethod: 'mondial_relay' as const,
  ...overrides,
});

test('BO-R26: with ADMIN_LABELS off the screen shows nothing about labels, even for an order that has one', () => {
  assert.equal(labelPanel(order({ labelsEnabled: false })), 'none');
  assert.equal(labelPanel(order({ labelsEnabled: false, label: LABEL })), 'none');
});

test('BO-R22: only a paid Mondial Relay order without a label is offered one', () => {
  assert.equal(labelPanel(order({})), 'create');
  for (const status of ['pending', 'failed', 'shipped', 'cancelled'] as const) {
    assert.equal(labelPanel(order({ status })), 'none', status);
  }
  assert.equal(labelPanel(order({ shippingMethod: 'colissimo' })), 'none');
});

test('BO-R24: an order that has a label offers it again, whatever its status', () => {
  for (const status of ['paid', 'shipped', 'cancelled'] as const) {
    assert.equal(labelPanel(order({ status, label: LABEL })), 'download', status);
  }
});

test('BO-R24: a shipment without its file offers to fetch the label, whatever the status', () => {
  for (const status of ['paid', 'shipped', 'cancelled'] as const) {
    assert.equal(labelPanel(order({ status, label: { ...LABEL, fileStored: false } })), 'fetch', status);
  }
  assert.equal(labelPanel(order({ labelsEnabled: false, label: { ...LABEL, fileStored: false } })), 'none');
});

test('BO-R22: a refused or failed label has its own message, not the generic one', () => {
  const generic = actionProblem(500);
  const unavailable = actionProblem(409, 'label_not_available');
  const failed = actionProblem(502, 'label_failed');
  assert.match(unavailable, /étiquette/);
  assert.match(failed, /Mondial Relay/);
  assert.notEqual(unavailable, generic);
  assert.notEqual(failed, generic);
});

test('BO-R24: the label file is named after the order', () => {
  assert.equal(labelFileName('PIC-000042'), 'etiquette-PIC-000042.pdf');
});

test('BO-R23: when the label could not be fetched, the screen offers to fetch it again, without a second shipment', () => {
  const message = actionProblem(502, 'label_not_fetched');
  assert.match(message, /Récupérer l'étiquette/);
  assert.match(message, /pas de second envoi/);
  assert.doesNotMatch(message, /Ne recommencez pas/);
  assert.match(message, /site de Mondial Relay/);
});
