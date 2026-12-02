import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChristmasNoticeVisible } from './christmas-notice';

test('the Christmas notice is visible up to the end of 19 December (Paris)', () => {
  assert.equal(isChristmasNoticeVisible(new Date('2026-12-02T10:00:00+01:00')), true);
  assert.equal(isChristmasNoticeVisible(new Date('2026-12-19T23:30:00+01:00')), true);
});

test('the Christmas notice is hidden from 20 December', () => {
  assert.equal(isChristmasNoticeVisible(new Date('2026-12-20T00:00:01+01:00')), false);
  assert.equal(isChristmasNoticeVisible(new Date('2027-06-01T12:00:00+02:00')), false);
});
