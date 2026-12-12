// BO-R22, BO-Q4: the parcel's weight is typed by the partner, in whole grams.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_WEIGHT_GRAMS, parseWeightGrams, weightFromText } from './label-weight';

test('BO-R22: a weight is a whole number of grams, from 1 to the carrier\'s maximum', () => {
  assert.equal(parseWeightGrams(1), 1);
  assert.equal(parseWeightGrams(1250), 1250);
  assert.equal(parseWeightGrams(MAX_WEIGHT_GRAMS), MAX_WEIGHT_GRAMS);
  for (const bad of [0, -5, MAX_WEIGHT_GRAMS + 1, 1.5, NaN, Infinity, '1250', null, undefined, {}, [], true]) {
    assert.equal(parseWeightGrams(bad), null, String(bad));
  }
});

test('BO-R22: the screen reads the weight from what the partner typed', () => {
  assert.equal(weightFromText(' 1250 '), 1250);
  for (const bad of ['', '  ', '0', '12,5', '1.5', '12a', '-3', '1e3', '99999999999999999999', String(MAX_WEIGHT_GRAMS + 1)]) {
    assert.equal(weightFromText(bad), null, bad);
  }
});
