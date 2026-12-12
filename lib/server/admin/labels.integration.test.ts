// The Mondial Relay label (BO-R22 to BO-R26) against a real Postgres
// (DATABASE_URL, e.g. `npm run db:local:up`), through the router, with a fake
// carrier that counts its calls. Never the real Mondial Relay.

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AdminLabelFile, AdminOrderDetail } from '../../admin/order';
import { getPool } from '../db';
import { createOrder } from '../orders/create-order';
import { findOrderByPublicId, ORDER_ROW_COLUMNS } from '../orders/get-order';
import { ADDRESS, RELAY } from '../test-fixtures';
import { ADMIN_ORDER_COLUMNS } from './columns';
import { loadAdminConfig, type MondialRelayConfig } from './config';
import type { AdminContext } from './context';
import type { LabelCarrier, LabelRequest } from './label-carrier';
import { createMondialRelayCarrier } from './mondial-relay-carrier';
import { routeAdmin } from './router';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set — see scripts/db/README.md');

const pool = getPool(databaseUrl);
const local = { APP_ENV: 'local', DATABASE_URL: databaseUrl, ADMIN_AUTH: 'mock' };
const labelsOn = loadAdminConfig({ ...local, ADMIN_LABELS: 'true' });
const labelsOff = loadAdminConfig(local);
const marker = `Zz${randomBytes(6).toString('hex')}`;
const createdIds: number[] = [];
// Shipment numbers are unique in the table, so across the tests too.
let shipments = 0;
const PARTNER = 'marie@picaron.fr';

before(async () => {
  await pool.query(readFileSync(path.join(process.cwd(), 'scripts/db/schema.sql'), 'utf8'));
});

after(async () => {
  await pool.query('DELETE FROM historique_commandes WHERE commande_id = ANY($1::int[])', [createdIds]);
  await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

async function seed(status = 'paid'): Promise<number> {
  const { id } = await createOrder(pool, {
    locale: 'fr',
    items: [{ productId: 'boucaniers', quantity: 1 }],
    shippingMethod: 'mondial_relay',
    billingAddress: { ...ADDRESS, lastName: marker },
    relay: RELAY,
  });
  createdIds.push(id);
  await pool.query('UPDATE commandes SET statut = $2 WHERE id = $1', [id, status]);
  return id;
}

async function seedColissimo(): Promise<number> {
  const id = await seed();
  await pool.query(
    `UPDATE commandes SET mode_livraison = 'colissimo', livraison_nom = 'X', livraison_ligne1 = '1 rue X',
       livraison_code_postal = '75001', livraison_ville = 'Paris', livraison_pays = 'FR' WHERE id = $1`,
    [id]
  );
  return id;
}

/**
 * A carrier that records its calls, takes a moment (so that two calls overlap),
 * and can fail: `failing` for the shipment, `failingDownloads` for that many
 * downloads to come.
 */
function spyCarrier() {
  const calls: LabelRequest[] = [];
  const downloads: { reference: string; signal: AbortSignal }[] = [];
  const state = { failing: false, failingDownloads: 0 };
  const shipmentSignals: AbortSignal[] = [];
  const pdfs = new Map<string, Buffer>();
  const carrier: LabelCarrier = {
    carrier: 'mondial_relay',
    deadlineMs: 2000,
    async createShipment(request, signal) {
      calls.push(request);
      shipmentSignals.push(signal);
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (state.failing) throw new Error(`Mondial Relay refused ${request.recipient.email}`);
      const shipmentNumber = `${marker}-${++shipments}`;
      pdfs.set(shipmentNumber, Buffer.from(`%PDF-1.4 ${shipmentNumber} %%EOF`));
      return { shipmentNumber, labelReference: `/label/${shipmentNumber}?crc=SECRET` };
    },
    async fetchLabel(reference, signal) {
      downloads.push({ reference, signal });
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (state.failingDownloads > 0) {
        state.failingDownloads--;
        throw Object.assign(new Error('boom exemple.fr'), { name: 'MondialRelayError', kind: 'unreachable', code: '404' });
      }
      return pdfs.get(reference.slice('/label/'.length, reference.indexOf('?')))!;
    },
  };
  return { calls, downloads, shipmentSignals, state, pdfs, carrier };
}

/** Runs `work` with console.error captured, and returns what it logged. */
async function logging<T>(work: () => Promise<T>): Promise<{ result: T; log: string }> {
  const logged: string[] = [];
  const consoleError = mock.method(console, 'error', (...args: unknown[]) => logged.push(args.map(String).join(' ')));
  try {
    return { result: await work(), log: logged.join('\n') };
  } finally {
    consoleError.mock.restore();
  }
}

function api(config: AdminContext['config'], labelCarrier: LabelCarrier | null) {
  const ctx: AdminContext = { config, pool, authenticate: async () => PARTNER, labelCarrier };
  const call = async (method: string, id: number, suffix = '', body: unknown = {}) => {
    const response = await routeAdmin(
      {
        method,
        path: `/admin/orders/${id}${suffix}`,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'POST' ? JSON.stringify(body) : '',
      },
      () => ctx
    );
    return { status: response.status, body: response.body, code: (response.body as { error?: { code: string } }).error?.code };
  };
  return {
    create: async (id: number, weightGrams = 1250) => {
      const answer = await call('POST', id, '/label', { weightGrams });
      return { ...answer, order: answer.body as AdminOrderDetail };
    },
    file: async (id: number) => {
      const answer = await call('GET', id, '/label');
      return { ...answer, label: answer.body as AdminLabelFile };
    },
    detail: async (id: number) => (await call('GET', id)).body as AdminOrderDetail,
    ship: (id: number, trackingNumber: string) => call('POST', id, '/ship', { trackingNumber }),
  };
}

async function stored(id: number) {
  const { rows } = await pool.query(
    `SELECT statut, numero_suivi, date_expedition, transporteur, numero_expedition, poids_grammes, etiquette,
            etiquette_creee_le, etiquette_url FROM commandes WHERE id = $1`,
    [id]
  );
  return rows[0];
}

async function history(id: number) {
  const { rows } = await pool.query(
    'SELECT associe_email, action, details FROM historique_commandes WHERE commande_id = $1 ORDER BY id',
    [id]
  );
  return rows;
}

test('BO-R22: creating a label stores the shipment, the weight and the file, and the number becomes the tracking number', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const { status, order } = await api(labelsOn, spy.carrier).create(id, 1250);
  assert.equal(status, 200);

  assert.equal(spy.calls.length, 1);
  assert.equal(spy.calls[0].weightGrams, 1250);
  assert.equal(spy.calls[0].reference, `PIC-${String(id).padStart(6, '0')}`);
  assert.equal(spy.calls[0].relay.id, RELAY.ID);
  assert.equal(spy.calls[0].recipient.name, `Jean ${marker}`);

  const shipmentNumber = order.label!.shipmentNumber;
  assert.match(shipmentNumber, new RegExp(`^${marker}-\\d+$`));
  assert.equal(order.label?.carrier, 'mondial_relay');
  assert.equal(order.label?.shipmentNumber, shipmentNumber);
  assert.equal(order.label?.weightGrams, 1250);
  assert.ok(order.label && !Number.isNaN(Date.parse(order.label.createdAt)));
  assert.equal(order.trackingNumber, shipmentNumber);

  const row = await stored(id);
  assert.equal(row.transporteur, 'mondial_relay');
  assert.equal(row.numero_expedition, shipmentNumber);
  assert.equal(row.numero_suivi, shipmentNumber);
  assert.equal(row.poids_grammes, 1250);
  assert.deepEqual(row.etiquette, spy.pdfs.get(shipmentNumber));
  assert.ok(row.etiquette_creee_le);

  // BO-R17: one history row, with the shipment number and the weight.
  assert.deepEqual(await history(id), [
    { associe_email: PARTNER, action: 'label_created', details: { shipmentNumber, weightGrams: 1250 } },
  ]);
});

test('BO-R25: creating a label does not mark the order shipped; the partner then ships it with the number', async () => {
  const id = await seed();
  const partner = api(labelsOn, spyCarrier().carrier);
  const { order } = await partner.create(id);
  assert.equal(order.status, 'paid');
  assert.equal(order.shippedAt, null);
  assert.equal((await stored(id)).date_expedition, null);

  const shipped = await partner.ship(id, order.trackingNumber!);
  assert.equal(shipped.status, 200);
  assert.equal((await stored(id)).statut, 'shipped');
  assert.deepEqual((await history(id)).map((row) => row.action), ['label_created', 'shipped']);
});

test('BO-R23: two simultaneous requests make one shipment, and both get its label', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  const [first, second] = await Promise.all([partner.create(id, 800), partner.create(id, 900)]);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(spy.calls.length, 1, 'one call to the carrier');
  assert.equal(first.order.label?.shipmentNumber, second.order.label?.shipmentNumber);
  assert.equal(first.order.label?.weightGrams, second.order.label?.weightGrams);
  assert.equal((await history(id)).length, 1, 'one history row');
});

test('BO-R23: asking again, even later or with another weight, returns the existing label without the carrier', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  const created = await partner.create(id, 800);
  const again = await partner.create(id, 2000);

  assert.equal(again.status, 200);
  assert.equal(spy.calls.length, 1);
  assert.deepEqual(again.order.label, created.order.label);
  assert.equal(again.order.label?.weightGrams, 800);
  assert.equal((await history(id)).length, 1);

  // Once the order is shipped, it still has its label.
  await partner.ship(id, created.order.trackingNumber!);
  const afterShipping = await partner.create(id, 800);
  assert.equal(afterShipping.status, 200);
  assert.equal(afterShipping.order.status, 'shipped');
  assert.equal(spy.calls.length, 1);
});

test('BO-R24: the stored label is read again without calling the carrier', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  const { order } = await partner.create(id);

  const { status, label } = await partner.file(id);
  assert.equal(status, 200);
  assert.equal(label.contentType, 'application/pdf');
  assert.equal(label.fileName, `etiquette-PIC-${String(id).padStart(6, '0')}.pdf`);
  assert.deepEqual(Buffer.from(label.base64, 'base64'), spy.pdfs.get(order.label!.shipmentNumber));

  // With no carrier at all, it still opens.
  const offline = await api(labelsOn, null).file(id);
  assert.equal(offline.status, 200);
  assert.equal(offline.label.base64, label.base64);
  assert.equal(spy.calls.length, 1);
});

test('BO-R24: an order without a label, or without an order, has no file', async () => {
  const id = await seed();
  const partner = api(labelsOn, spyCarrier().carrier);
  const without = await partner.file(id);
  assert.equal(without.status, 404);
  assert.equal(without.code, 'label_not_found');
  const unknown = await partner.file(2_000_000_000);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.code, 'label_not_found');
});

test('BO-R22: only a paid Mondial Relay order gets a label', async () => {
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  for (const [name, id] of [
    ['pending', await seed('pending')],
    ['failed', await seed('failed')],
    ['shipped', await seed('shipped')],
    ['cancelled', await seed('cancelled')],
    ['colissimo', await seedColissimo()],
  ] as const) {
    const answer = await partner.create(id);
    assert.equal(answer.status, 409, name);
    assert.equal(answer.code, 'label_not_available', name);
    assert.equal((await stored(id)).numero_expedition, null, name);
    assert.deepEqual(await history(id), [], name);
  }
  assert.equal(spy.calls.length, 0);

  const unknown = await partner.create(2_000_000_000);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.code, 'order_not_found');
});

test('BO-R22: when the carrier fails nothing is stored, and the partner can try again', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  spy.state.failing = true;
  const logged: string[] = [];
  const consoleError = mock.method(console, 'error', (...args: unknown[]) => logged.push(args.map(String).join(' ')));
  let failed;
  try {
    failed = await partner.create(id);
  } finally {
    consoleError.mock.restore();
  }
  // Personal data is never logged: the carrier's message quotes the address.
  assert.ok(logged.length > 0, 'the failure is logged');
  assert.doesNotMatch(logged.join('\n'), /exemple\.fr/);
  assert.equal(failed.status, 502);
  assert.equal(failed.code, 'label_failed');
  // The carrier's message quotes the customer's address: it is not in the answer.
  assert.doesNotMatch(JSON.stringify(failed.body), /exemple\.fr/);
  const row = await stored(id);
  assert.equal(row.numero_expedition, null);
  assert.equal(row.numero_suivi, null);
  assert.equal(row.etiquette, null);
  assert.deepEqual(await history(id), []);

  spy.state.failing = false;
  const retried = await partner.create(id);
  assert.equal(retried.status, 200);
  assert.equal(spy.calls.length, 2);
});

test('BO-R23: a Mondial Relay call that times out stores nothing, is logged without personal data, and is made once', { timeout: 5000 }, async () => {
  const id = await seed();
  let fetched = 0;
  const hanging = (async (_url: string, init: RequestInit) => {
    fetched++;
    await new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
  }) as unknown as typeof fetch;
  const mondialRelay: MondialRelayConfig = {
    enseigne: 'BDTEST13', marque: '11', privateKey: 'PrivateK',
    sender: { name: 'Picaron', address: '1 rue du Jeu', postalCode: '75001', city: 'Paris', country: 'FR', phone: null },
  };
  const partner = api(labelsOn, createMondialRelayCarrier(mondialRelay, { fetch: hanging, deadlineMs: 30 }));
  const logged: string[] = [];
  const consoleError = mock.method(console, 'error', (...args: unknown[]) => logged.push(args.map(String).join(' ')));
  let failed;
  try {
    failed = await partner.create(id);
  } finally {
    consoleError.mock.restore();
  }
  assert.equal(failed.status, 502);
  assert.equal(failed.code, 'label_failed');
  const row = await stored(id);
  assert.equal(row.numero_expedition, null);
  assert.equal(row.numero_suivi, null);
  assert.equal(row.etiquette, null);
  assert.deepEqual(await history(id), []);
  assert.equal(fetched, 1);
  assert.match(logged.join('\n'), /TimeoutError/);
  assert.doesNotMatch(logged.join('\n'), /exemple\.fr/);
});

test('BO-R23: the shipment is stored, for good, before its label is asked for', async () => {
  const id = await seed();
  const spy = spyCarrier();
  let during: { row: Awaited<ReturnType<typeof stored>>; actions: string[] } | undefined;
  const carrier: LabelCarrier = {
    ...spy.carrier,
    async fetchLabel(reference, signal) {
      // Read through another connection: only what is committed is seen.
      during = { row: await stored(id), actions: (await history(id)).map((entry) => entry.action) };
      return spy.carrier.fetchLabel(reference, signal);
    },
  };
  assert.equal((await api(labelsOn, carrier).create(id, 700)).status, 200);
  assert.ok(during);
  const number = during.row.numero_expedition as string;
  assert.match(number, new RegExp(`^${marker}-\\d+$`));
  assert.equal(during.row.numero_suivi, number);
  assert.equal(during.row.transporteur, 'mondial_relay');
  assert.equal(during.row.poids_grammes, 700);
  assert.ok(during.row.etiquette_creee_le);
  assert.equal(during.row.etiquette, null);
  assert.equal(during.row.etiquette_url, `/label/${number}?crc=SECRET`);
  assert.deepEqual(during.actions, ['label_created']);
  // Once the file is stored, the address it came from is not kept.
  assert.equal((await stored(id)).etiquette_url, null);
});

test('BO-R23: a download that fails once is tried again in the same request, within the same time limit', async () => {
  const id = await seed();
  const spy = spyCarrier();
  spy.state.failingDownloads = 1;
  const { result } = await logging(() => api(labelsOn, spy.carrier).create(id));
  assert.equal(result.status, 200);
  assert.equal(result.order.label?.fileStored, true);
  assert.equal(spy.calls.length, 1);
  assert.equal(spy.downloads.length, 2);
  assert.equal(spy.downloads[0].signal, spy.shipmentSignals[0], 'one time limit for the shipment and its download');
  assert.equal(spy.downloads[1].signal, spy.downloads[0].signal, 'and for the retry');
  assert.deepEqual((await stored(id)).etiquette, spy.pdfs.get(result.order.label!.shipmentNumber));
});

test('BO-R23: a failed download followed by a second request ends with one shipment and its label', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  spy.state.failingDownloads = 2;
  const { result: failed, log } = await logging(() => partner.create(id, 800));
  assert.equal(failed.status, 502);
  assert.equal(failed.code, 'label_not_fetched');
  assert.equal(spy.downloads.length, 2, 'one retry, no more');
  const kept = await stored(id);
  const number = kept.numero_expedition as string;
  assert.ok(number);
  assert.equal(kept.numero_suivi, number);
  assert.equal(kept.etiquette, null);
  // The number is logged; neither the label's address nor the carrier's message is.
  assert.match(log, new RegExp(`shipment ${number}`));
  assert.doesNotMatch(log, /SECRET|exemple\.fr/);

  // The screen learns that the shipment is there and its file is not; nothing to print yet.
  const detail = await partner.detail(id);
  assert.equal(detail.label?.shipmentNumber, number);
  assert.equal(detail.label?.fileStored, false);
  assert.doesNotMatch(JSON.stringify(detail), /SECRET/, 'the label address stays in the database');
  assert.equal(detail.trackingNumber, number);
  assert.equal((await partner.file(id)).code, 'label_not_found');

  const again = await partner.create(id, 2000);
  assert.equal(again.status, 200);
  assert.equal(again.order.label?.fileStored, true);
  assert.equal(again.order.label?.shipmentNumber, number);
  assert.equal(again.order.label?.weightGrams, 800, 'the weight of the shipment');
  assert.equal(spy.calls.length, 1, 'one shipment');
  assert.deepEqual((await stored(id)).etiquette, spy.pdfs.get(number));
  assert.deepEqual((await history(id)).map((entry) => entry.action), ['label_created']);
});

test('BO-R23: while the label cannot be fetched, asking again never makes a shipment, even once the order is shipped', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  spy.state.failingDownloads = 100;
  await logging(async () => {
    assert.equal((await partner.create(id)).code, 'label_not_fetched');
    assert.equal((await partner.create(id)).code, 'label_not_fetched');
  });
  const number = (await stored(id)).numero_expedition;
  assert.equal((await partner.ship(id, number)).status, 200);
  spy.state.failingDownloads = 0;
  const fetched = await partner.create(id);
  assert.equal(fetched.status, 200);
  assert.equal(fetched.order.status, 'shipped');
  assert.equal(fetched.order.label?.fileStored, true);
  assert.equal(spy.calls.length, 1);
});

test('BO-R23: two simultaneous requests whose downloads fail at first still make one shipment', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  spy.state.failingDownloads = 2;
  await logging(() => Promise.all([partner.create(id), partner.create(id)]));
  assert.equal(spy.calls.length, 1);
  assert.equal((await partner.create(id)).status, 200);
  assert.equal(spy.calls.length, 1);
  assert.equal((await history(id)).length, 1);
});

test('BO-R23: two simultaneous requests for a missing file make no shipment and both get the label', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const partner = api(labelsOn, spy.carrier);
  spy.state.failingDownloads = 2;
  await logging(() => partner.create(id));
  const answers = await Promise.all([partner.create(id), partner.create(id)]);
  assert.deepEqual(answers.map((answer) => answer.status), [200, 200]);
  assert.equal(spy.calls.length, 1);
  assert.deepEqual((await stored(id)).etiquette, spy.pdfs.get((await stored(id)).numero_expedition));
});

const mondialRelayConfig: MondialRelayConfig = {
  enseigne: 'BDTEST13', marque: '11', privateKey: 'PrivateK',
  sender: { name: 'Picaron', address: '1 rue du Jeu', postalCode: '75001', city: 'Paris', country: 'FR', phone: null },
};
const soapAnswer = (number: string, labelUrl = '/ww2/PDF/x.aspx?crc=ABC') =>
  `<STAT>0</STAT><ExpeditionNum>${number}</ExpeditionNum>${labelUrl ? `<URL_Etiquette>${labelUrl}</URL_Etiquette>` : ''}`;
// Digits only, as Mondial Relay's numbers, and unique across runs.
const mondialRelayNumber = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

test('BO-R23: with the real adapter, a download that outlasts the time limit keeps the shipment, and the next request only fetches', { timeout: 5000 }, async () => {
  const id = await seed();
  const number = mondialRelayNumber();
  const methods: string[] = [];
  let hanging = true;
  const network = (async (_url: string, init: RequestInit) => {
    methods.push(init.method ?? 'GET');
    if (init.method === 'POST') return new Response(soapAnswer(number));
    if (!hanging) return new Response('%PDF-1.4 %%EOF');
    await new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
  }) as unknown as typeof fetch;
  const partner = api(labelsOn, createMondialRelayCarrier(mondialRelayConfig, { fetch: network, deadlineMs: 100 }));

  const { result: failed, log } = await logging(() => partner.create(id));
  assert.equal(failed.code, 'label_not_fetched');
  assert.match(log, /TimeoutError/);
  assert.deepEqual(methods, ['POST', 'GET'], 'no retry once the time is up');
  assert.equal((await stored(id)).numero_expedition, number);

  hanging = false;
  const again = await partner.create(id);
  assert.equal(again.status, 200);
  assert.equal(again.order.label?.fileStored, true);
  assert.deepEqual(methods, ['POST', 'GET', 'GET'], 'one shipment');
});

test('BO-R23: a shipment answered without a label address is kept, and never made again', async () => {
  const id = await seed();
  const number = mondialRelayNumber();
  let posts = 0;
  const network = (async () => {
    posts++;
    return new Response(soapAnswer(number, ''));
  }) as unknown as typeof fetch;
  const partner = api(labelsOn, createMondialRelayCarrier(mondialRelayConfig, { fetch: network }));
  await logging(async () => {
    assert.equal((await partner.create(id)).code, 'label_not_fetched');
    assert.equal((await partner.create(id)).code, 'label_not_fetched');
  });
  assert.equal((await stored(id)).numero_expedition, number);
  assert.equal(posts, 1);
});

test('BO-R26: with ADMIN_LABELS off nothing is created or read, and the detail shows no label', async () => {
  const id = await seed();
  const spy = spyCarrier();
  const off = api(labelsOff, spy.carrier);
  const created = await off.create(id);
  assert.equal(created.status, 404);
  assert.equal(spy.calls.length, 0);
  assert.equal((await stored(id)).numero_expedition, null);

  // An order that has a label keeps it in the database, but the API shows none.
  await api(labelsOn, spy.carrier).create(id);
  assert.equal((await off.file(id)).status, 404);
  const detail = await off.detail(id);
  assert.equal(detail.labelsEnabled, false);
  assert.equal(detail.label, null);
});

test('BO-R25: shipping an order that has a label refuses another number than the label\'s', async () => {
  const id = await seed();
  const partner = api(labelsOn, spyCarrier().carrier);
  const { order } = await partner.create(id);
  const refused = await partner.ship(id, 'SOMETHING-ELSE');
  assert.equal(refused.status, 409);
  assert.equal((await stored(id)).statut, 'paid');
  assert.equal((await partner.ship(id, order.trackingNumber!)).status, 200);
});

test('BO-R26: with ADMIN_LABELS on the detail says so, before and after the label', async () => {
  const id = await seed();
  const partner = api(labelsOn, spyCarrier().carrier);
  const before = await partner.detail(id);
  assert.equal(before.labelsEnabled, true);
  assert.equal(before.label, null);
  assert.equal((await partner.detail(id)).label, null);
  await partner.create(id);
  assert.ok((await partner.detail(id)).label);
});

test('BO-R22: the lists and details never read the label file', async () => {
  // Every column of `commandes` the admin queries select, but the file itself.
  const { rows } = await pool.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'commandes' AND table_schema = current_schema()`
  );
  const all = rows.map((row) => row.column_name).filter((name) => name !== 'etiquette');
  assert.deepEqual([...ADMIN_ORDER_COLUMNS].sort(), all.sort());
});

test("the shop's own read of an order names its columns and never loads the label file", async () => {
  const id = await seed();
  assert.equal((await api(labelsOn, spyCarrier().carrier).create(id)).status, 200);
  const { rows } = await pool.query<{ public_id: string }>('SELECT public_id FROM commandes WHERE id = $1', [id]);
  const order = await findOrderByPublicId(pool, rows[0].public_id);
  assert.ok(order);
  assert.equal('etiquette' in order, false);
  assert.deepEqual(Object.keys(order).sort(), [...ORDER_ROW_COLUMNS].sort());
});

test('the history of an order is indexed by its order', async () => {
  const { rows } = await pool.query<{ indexdef: string }>(
    `SELECT indexdef FROM pg_indexes WHERE tablename = 'historique_commandes' AND schemaname = current_schema()`
  );
  assert.ok(rows.some((row) => /\(commande_id\)/.test(row.indexdef)), 'an index on (commande_id)');
});
