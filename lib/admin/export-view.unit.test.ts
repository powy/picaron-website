import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportFileName, exportProblem } from './view';

test('BO-R21: the exported file is named after the day in French time', () => {
  assert.equal(exportFileName(new Date('2026-11-30T23:30:00.000Z')), 'commandes-2026-12-01.csv');
  assert.equal(exportFileName(new Date('2026-07-14T10:05:00.000Z')), 'commandes-2026-07-14.csv');
});

test('BO-R21: a refused export says access is refused, any other failure says it failed', () => {
  assert.match(exportProblem(401), /Accès refusé/);
  assert.match(exportProblem(403), /Accès refusé/);
  assert.match(exportProblem(500), /L'export a échoué/);
  assert.match(exportProblem(0), /L'export a échoué/);
});
