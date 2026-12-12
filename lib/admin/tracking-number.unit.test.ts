import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTrackingNumber } from './tracking-number';

test('BO-R14: a tracking number is kept as typed, without surrounding spaces', () => {
  assert.equal(parseTrackingNumber('  12345678 '), '12345678');
  assert.equal(parseTrackingNumber('6A 123-456 7890 1'), '6A 123-456 7890 1');
  assert.equal(parseTrackingNumber('A'.repeat(50)), 'A'.repeat(50));
});

test('BO-R14: an empty, too long or strange tracking number is refused', () => {
  for (const value of ['', '   ', 'A'.repeat(51), '<b>12</b>', '12\n34', '12&x=1', '-123', '=1+1', 12345678, null, undefined, {}]) {
    assert.equal(parseTrackingNumber(value), null, JSON.stringify(value));
  }
});
