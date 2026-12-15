import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseShopMode } from './shop-mode';

test('the three shop modes are read from the setting', () => {
  assert.equal(parseShopMode('legacy'), 'legacy');
  assert.equal(parseShopMode('hidden-cart'), 'hidden-cart');
  assert.equal(parseShopMode('cart'), 'cart');
});

test('a missing or unknown setting keeps the live Stripe shop alone', () => {
  for (const value of [undefined, '', 'Cart', 'hidden', 'true']) {
    assert.equal(parseShopMode(value), 'legacy');
  }
});
