import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseListQuery } from './list-query';

const parse = (query: string) => parseListQuery(new URLSearchParams(query));

test('BO-R7: with no parameter the list is "to ship", first page', () => {
  assert.deepEqual(parse(''), {
    ok: true,
    query: { status: 'to_ship', shippingMethod: null, from: null, to: null, search: null, page: 1 },
  });
});

test('BO-R8: status, delivery method and period are read together', () => {
  assert.deepEqual(parse('status=shipped&delivery=colissimo&from=2026-11-01&to=2026-11-30&page=3'), {
    ok: true,
    query: { status: 'shipped', shippingMethod: 'colissimo', from: '2026-11-01', to: '2026-11-30', search: null, page: 3 },
  });
});

test('BO-R9: the search is trimmed, and an empty one is no search', () => {
  const found = parse('q=%20Dupont%20');
  assert.equal(found.ok && found.query.search, 'Dupont');
  const empty = parse('q=%20%20&status=&delivery=&from=&to=&page=');
  assert.deepEqual(empty, parse(''));
});

test('BO-R8: unknown values and impossible dates are reported, not ignored', () => {
  assert.deepEqual(parse('status=lost&delivery=pigeon&from=2026-02-30&to=yesterday&page=0'), {
    ok: false,
    errors: { status: 'invalid', delivery: 'invalid', from: 'invalid', to: 'invalid', page: 'invalid' },
  });
  for (const page of ['-1', '1.5', 'two', '1000000000000']) {
    assert.deepEqual(parse(`page=${page}`), { ok: false, errors: { page: 'invalid' } }, page);
  }
  assert.deepEqual(parse(`q=${'a'.repeat(256)}`), { ok: false, errors: { q: 'invalid' } });
  assert.deepEqual(parse('q=a%00b'), { ok: false, errors: { q: 'invalid' } });
  assert.deepEqual(parse('from=0000-01-01'), { ok: false, errors: { from: 'invalid' } });
});
