import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ADDRESS, validateAddress, type DeliveryZone } from './address';

const errorsFor = (country: string, postalCode: string, zone: DeliveryZone = 'france') =>
  validateAddress(
    {
      ...DEFAULT_ADDRESS,
      lastName: 'Dupont',
      firstName: 'Jean',
      address: '10 rue de la Paix',
      city: 'Ville',
      email: 'jean@exemple.fr',
      phone: '0612345678',
      country,
      postalCode,
    },
    zone
  );
const withPostalCode = (postalCode: string) => errorsFor('FR', postalCode).postalCode;

test('mainland France postal codes are accepted (Paris, Corsica, last department)', () => {
  for (const code of ['75002', '01000', '20000', '20200', '95000', '13001']) {
    assert.equal(withPostalCode(code), undefined, code);
  }
});

test('Monaco is accepted in the France zone, with a Monaco postal code', () => {
  assert.deepEqual(errorsFor('MC', '98000'), {});
  assert.equal(errorsFor('MC', '75002').postalCode, 'outsideFrance');
});

test('overseas territories and 00xxx are refused with a "contact us" error', () => {
  for (const code of ['97400', '97100', '98000', '98800', '00100', '96000']) {
    assert.equal(withPostalCode(code), 'outsideFrance', code);
  }
});

test('malformed postal codes keep the generic error', () => {
  for (const code of ['7500', 'AB123', '750021']) {
    assert.equal(withPostalCode(code), 'invalidPostalCode', code);
  }
});

test('the France zone refuses any other country, including EU ones', () => {
  for (const country of ['BE', 'DE', 'CH', 'OTHER']) {
    assert.equal(errorsFor(country, '1000').country, 'outsideFrance', country);
  }
});

test('the Europe zone accepts the other EU countries, with their postal code format', () => {
  for (const [country, code] of [
    ['BE', '1000'],
    ['DE', '10115'],
    ['NL', '1012 AB'],
    ['PT', '1100-148'],
    ['IE', 'D02 X285'],
    ['ES', '28001'],
    ['LU', 'L-1009'],
  ]) {
    assert.deepEqual(errorsFor(country, code, 'europe'), {}, country);
  }
  assert.equal(errorsFor('DE', '1011', 'europe').postalCode, 'invalidPostalCode');
});

test('the Europe zone refuses France, Monaco and non-EU countries (Switzerland, United Kingdom, Norway)', () => {
  for (const country of ['FR', 'MC', 'CH', 'GB', 'NO', 'OTHER']) {
    assert.equal(errorsFor(country, '1000', 'europe').country, 'outsideEurope', country);
  }
});

test('the Europe zone refuses places outside the EU customs territory (Canary Islands, Ceuta, Åland)', () => {
  for (const [country, code] of [
    ['ES', '35001'],
    ['ES', '38001'],
    ['ES', '51001'],
    ['FI', '22100'],
    ['IT', '23041'],
    ['IT', '47890'], // San Marino
    ['IT', '00120'], // Vatican
    ['DK', '3900'], // Greenland
    ['DK', 'FO-100'], // Faroe Islands
    ['CY', '99010'], // Northern Cyprus
  ]) {
    assert.equal(errorsFor(country, code, 'europe').postalCode, 'outsideEurope', `${country} ${code}`);
  }
});

test('the Azores, Madeira and mainland Denmark are inside the EU zone', () => {
  for (const [country, code] of [
    ['PT', '9500-321'], // Ponta Delgada, Azores
    ['PT', '9000-018'], // Funchal, Madeira
    ['DK', '1050'], // Copenhagen
    ['IT', '00184'], // Rome
  ]) {
    assert.deepEqual(errorsFor(country, code, 'europe'), {}, `${country} ${code}`);
  }
});

test('a missing country is required', () => {
  assert.equal(errorsFor('', '1000', 'europe').country, 'required');
});
