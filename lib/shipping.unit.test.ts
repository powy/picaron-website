import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeShippingCents, countFreeNovels } from './shipping';

const game = (quantity: number) => ({ productId: 'boucaniers' as const, quantity });
const novel = (quantity: number) => ({ productId: 'armand' as const, quantity });

test('mondial_relay: one game fee per copy of the game', () => {
  assert.equal(computeShippingCents([game(1)], 'mondial_relay'), 799);
  assert.equal(computeShippingCents([game(3)], 'mondial_relay'), 3 * 799);
});

test('colissimo: one game fee per copy of the game', () => {
  assert.equal(computeShippingCents([game(1)], 'colissimo'), 1179);
  assert.equal(computeShippingCents([game(3)], 'colissimo'), 3 * 1179);
});

test('colissimo_europe: one game fee per copy, one novel fee per paid novel', () => {
  assert.equal(computeShippingCents([game(1)], 'colissimo_europe'), 2339);
  assert.equal(computeShippingCents([novel(1)], 'colissimo_europe'), 1579);
  assert.equal(computeShippingCents([game(1), novel(2)], 'colissimo_europe'), 2339 + 1579);
});

test('novels alone pay one novel fee each', () => {
  assert.equal(computeShippingCents([novel(1)], 'mondial_relay'), 415);
  assert.equal(computeShippingCents([novel(3)], 'mondial_relay'), 3 * 415);
  assert.equal(computeShippingCents([novel(2)], 'colissimo'), 2 * 579);
});

test('each game delivers one novel free', () => {
  assert.equal(computeShippingCents([game(1), novel(1)], 'mondial_relay'), 799);
  assert.equal(computeShippingCents([game(2), novel(1)], 'colissimo'), 2 * 1179);
  assert.equal(computeShippingCents([game(1), novel(3)], 'mondial_relay'), 799 + 2 * 415);
  assert.equal(computeShippingCents([game(2), novel(3)], 'colissimo'), 2 * 1179 + 579);
});

test('free novels are capped by the number of games and of novels', () => {
  assert.equal(countFreeNovels([game(1), novel(3)]), 1);
  assert.equal(countFreeNovels([game(3), novel(1)]), 1);
  assert.equal(countFreeNovels([novel(2)]), 0);
});

test('empty cart has no fee', () => {
  assert.equal(computeShippingCents([], 'mondial_relay'), 0);
  assert.equal(computeShippingCents([], 'colissimo'), 0);
});
