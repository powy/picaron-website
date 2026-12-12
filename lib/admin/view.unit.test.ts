import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changeFilters,
  DEFAULT_FILTERS,
  describeItems,
  filtersToQuery,
  formatDateTime,
  historyActionLabel,
  readFilters,
  statusCount,
} from './view';

const read = (query: string) => readFilters(new URLSearchParams(query));

test('BO-R7: an address without filters is the "to ship" list', () => {
  assert.deepEqual(read(''), DEFAULT_FILTERS);
  assert.equal(DEFAULT_FILTERS.status, 'to_ship');
  assert.equal(filtersToQuery(DEFAULT_FILTERS), '');
});

test('BO-R8: every filter is kept in the address and read back', () => {
  const filters = {
    status: 'shipped',
    delivery: 'colissimo',
    from: '2026-11-01',
    to: '2026-11-30',
    search: 'Jean & Co',
    page: 3,
  } as const;
  const query = filtersToQuery(filters);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(query)), {
    status: 'shipped',
    delivery: 'colissimo',
    from: '2026-11-01',
    to: '2026-11-30',
    q: 'Jean & Co',
    page: '3',
  });
  assert.deepEqual(read(query), filters);
});

test('BO-R8: an unknown value in the address is ignored rather than sent to the API', () => {
  assert.deepEqual(read('status=lost&delivery=pigeon&from=yesterday&to=2026-13&page=0'), DEFAULT_FILTERS);
  assert.deepEqual(read('page=abc'), DEFAULT_FILTERS);
  // The API refuses these with a 400.
  assert.deepEqual(read('from=2026-02-30&to=0000-01-01&page=9999999'), DEFAULT_FILTERS);
});

test('BO-R10: changing a filter goes back to the first page, changing the page keeps the filters', () => {
  const current = { ...DEFAULT_FILTERS, status: 'all', page: 4 } as const;
  assert.deepEqual(changeFilters(current, { delivery: 'colissimo' }), { ...current, delivery: 'colissimo', page: 1 });
  assert.deepEqual(changeFilters(current, { page: 5 }), { ...current, page: 5 });
});

test('BO-R9: a new search from "to ship" looks in all orders', () => {
  assert.equal(changeFilters(DEFAULT_FILTERS, { search: 'dupont' }).status, 'all');
});

test('BO-R9: a search keeps a status the partner chose, and "to ship" can be chosen again', () => {
  const shipped = { ...DEFAULT_FILTERS, status: 'shipped' } as const;
  assert.equal(changeFilters(shipped, { search: 'dupont' }).status, 'shipped');
  const searching = { ...DEFAULT_FILTERS, status: 'all', search: 'dupont' } as const;
  assert.equal(changeFilters(searching, { status: 'to_ship' }).status, 'to_ship');
  // Sending the same search again, or an empty one, changes no status.
  assert.equal(changeFilters({ ...searching, status: 'to_ship' }, { search: 'dupont' }).status, 'to_ship');
  assert.equal(changeFilters(DEFAULT_FILTERS, { search: '' }).status, 'to_ship');
});

test('BO-R10: each status shows its count', () => {
  const counts = { pending: 1, paid: 2, failed: 3, shipped: 4, cancelled: 5 };
  assert.equal(statusCount('to_ship', counts), 2);
  assert.equal(statusCount('paid', counts), 2);
  assert.equal(statusCount('shipped', counts), 4);
  assert.equal(statusCount('all', counts), 15);
});

test('BO-R6: products are listed with their quantities', () => {
  assert.equal(
    describeItems([
      { productId: 'boucaniers', quantity: 1 },
      { productId: 'armand', quantity: 2 },
    ]),
    '1 × Boucaniers, 2 × Armand ou Les Rêveurs du Nouveau Monde'
  );
  assert.equal(describeItems([{ productId: 'old-thing' as 'armand', quantity: 1 }]), '1 × old-thing');
});

test('BO-R11: dates are shown in French time', () => {
  assert.equal(formatDateTime('2026-11-30T23:30:00.000Z'), '01/12/2026 00:30');
  // Summer time.
  assert.equal(formatDateTime('2026-07-14T10:05:00.000Z'), '14/07/2026 12:05');
});

test('BO-R13: history actions are named in French', () => {
  assert.equal(historyActionLabel('shipped'), 'Marquée expédiée');
  assert.equal(historyActionLabel('cancelled'), 'Annulée');
  assert.equal(historyActionLabel('tracking_corrected'), 'Numéro de suivi corrigé');
  assert.equal(historyActionLabel('something_new'), 'something_new');
});
