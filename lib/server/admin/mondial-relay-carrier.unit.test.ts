// The Mondial Relay adapter against answers recorded from the public sandbox
// (the refusal below is the sandbox's real answer, 2026-12-12) and answers written
// after the service's description (success, malformed), with no network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { MondialRelayConfig } from './config';
import type { LabelRequest } from './label-carrier';
import {
  buildEnvelope,
  buildFields,
  createMondialRelayCarrier,
  MondialRelayError,
  parseAnswer,
  plain,
  plainPhone,
  resolveLabelUrl,
  securityHash,
} from './mondial-relay-carrier';

const config: MondialRelayConfig = {
  enseigne: 'BDTEST13',
  marque: '11',
  privateKey: 'PrivateK',
  sender: { name: 'Picaron', address: '1 rue du Jeu', postalCode: '75001', city: 'Paris', country: 'FR', phone: null },
};

const request: LabelRequest = {
  reference: 'PIC-000042',
  weightGrams: 900,
  language: 'fr',
  recipient: {
    name: 'Jérôme <Dupont> & fils',
    email: 'jean@exemple.fr',
    phone: '06 12 34 56 78',
    address: { line: "12 rue de l'Église", postalCode: '75002', city: 'Paris', country: 'FR' },
  },
  relay: { id: '12345', name: 'Tabac Test', address: '1 rue du Relais', postalCode: '75001', city: 'Paris' },
};

const soap = (result: string) =>
  `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><WSI2_CreationEtiquetteResponse xmlns="http://www.mondialrelay.fr/webservice/"><WSI2_CreationEtiquetteResult>${result}</WSI2_CreationEtiquetteResult></WSI2_CreationEtiquetteResponse></soap:Body></soap:Envelope>`;

// Recorded from the sandbox account BDTEST13 on 2026-12-12.
const SANDBOX_REFUSED = soap('<STAT>95</STAT>');
const SUCCESS = soap(
  '<STAT>0</STAT><ExpeditionNum>31000042</ExpeditionNum><URL_Etiquette>/ww2/PDF/StickerMaker2.aspx?ens=BDTEST1311&amp;expedition=31000042&amp;lg=FR&amp;format=A4&amp;crc=ABC</URL_Etiquette>'
);
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1');
const LABEL_PATH = '/ww2/PDF/StickerMaker2.aspx?ens=BDTEST1311&expedition=31000042&lg=FR&format=A4&crc=ABC';
const never = new AbortController().signal;

interface Call {
  url: string;
  init: RequestInit;
}

/** A fake network: answers in turn, remembers what it was asked. */
function fakeFetch(...answers: Array<Response | Error>) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = answers[calls.length - 1];
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { calls, impl };
}

const xml = (body: string, status = 200) => new Response(body, { status });
const pdf = (bytes: Buffer = PDF) => new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'application/pdf' } });

const carrierWith = (impl: typeof fetch) => createMondialRelayCarrier(config, { fetch: impl });

/** A network that answers nothing until the call's signal gives up. */
const hangingFetch = (calls: string[]) =>
  (async (url: string, init: RequestInit) => {
    calls.push(url);
    await new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
  }) as unknown as typeof fetch;

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (caught) => caught as Error
  );

async function failure(promise: Promise<unknown>): Promise<MondialRelayError> {
  const error = await promise.then(
    () => null,
    (caught) => caught
  );
  assert.ok(error instanceof MondialRelayError, `a MondialRelayError, got ${error}`);
  return error;
}

test('BO-R22: creating a shipment is one call, answering its number and what to fetch the label with', async () => {
  const net = fakeFetch(xml(SUCCESS));
  const shipment = await carrierWith(net.impl).createShipment(request, never);
  assert.deepEqual(shipment, { shipmentNumber: '31000042', labelReference: LABEL_PATH });
  assert.equal(net.calls[0].url, 'https://api.mondialrelay.com/Web_Services.asmx');
  assert.equal((net.calls[0].init.headers as Record<string, string>).SOAPAction, '"http://www.mondialrelay.fr/webservice/WSI2_CreationEtiquette"');
  assert.equal(net.calls[0].init.method, 'POST');
  assert.equal(net.calls.length, 1, 'the label is not fetched yet');
});

test('BO-R24: the label is fetched with a plain GET at Mondial Relay, as often as asked, without a new shipment', async () => {
  const net = fakeFetch(pdf(), pdf());
  const carrier = carrierWith(net.impl);
  assert.deepEqual(await carrier.fetchLabel(LABEL_PATH, never), PDF);
  assert.deepEqual(await carrier.fetchLabel(LABEL_PATH, never), PDF);
  for (const call of net.calls) {
    assert.equal(call.url, `https://www.mondialrelay.fr${LABEL_PATH}`);
    assert.equal(call.init.method, undefined);
    assert.equal(call.init.body, undefined);
  }
});

test('BO-D35: the destination language is the order\'s when the service knows it, else French', () => {
  const lang = (language: string) => buildFields(config, { ...request, language });
  assert.equal(lang('es').Dest_Langage, 'ES');
  assert.equal(lang('de').Dest_Langage, 'DE');
  assert.equal(lang('en').Dest_Langage, 'FR');
  assert.equal(lang('es').Expe_Langage, 'FR');
});

test('BO-R22: the request names the pickup point, the weight, the order number and a valid hash', async () => {
  const net = fakeFetch(xml(SUCCESS));
  await carrierWith(net.impl).createShipment(request, never);
  const body = String(net.calls[0].init.body);
  for (const part of [
    '<Enseigne>BDTEST13</Enseigne>',
    '<ModeLiv>24R</ModeLiv>',
    '<NDossier>PIC-000042</NDossier>',
    '<Poids>900</Poids>',
    '<LIV_Rel_Pays>FR</LIV_Rel_Pays>',
    '<LIV_Rel>012345</LIV_Rel>',
    '<Dest_Tel1>0612345678</Dest_Tel1>',
    "<Dest_Ad3>12 RUE DE L'EGLISE</Dest_Ad3>",
    '<Dest_Ad1>JEROME DUPONT FILS</Dest_Ad1>',
  ]) {
    assert.ok(body.includes(part), part);
  }
  assert.ok(!body.includes('PrivateK'), 'the private key is not sent');
  const fields = buildFields(config, request);
  assert.ok(body.includes(`<Security>${securityHash(fields, 'PrivateK')}</Security>`));
});

test('the security hash is the capitalised MD5 of the fields in order, then the key', () => {
  const fields = buildFields(config, request);
  const expected = createHash('md5')
    .update(
      [
        'BDTEST13', 'CCC', '24R', 'PIC-000042', '', 'FR', 'PICARON', '', '1 RUE DU JEU', '', 'PARIS', '75001', 'FR', '', '', '',
        'FR', 'JEROME DUPONT FILS', '', "12 RUE DE L'EGLISE", '', 'PARIS', '75002', 'FR', '0612345678', '', 'jean@exemple.fr',
        '900', '', '', '1', '0', '', '', '', '', '', 'FR', '012345', '', '', '', '', '', '', 'PrivateK',
      ].join('')
    )
    .digest('hex')
    .toUpperCase();
  assert.equal(securityHash(fields, 'PrivateK'), expected);
  assert.notEqual(securityHash(fields, 'OtherKey'), expected);
});

test('the values are escaped in the XML and cleaned to what the service accepts', () => {
  const body = buildEnvelope({ ...buildFields(config, request), Dest_Mail: 'a&b<c>@exemple.fr' }, 'X');
  assert.ok(body.includes('<Dest_Mail>a&amp;b&lt;c&gt;@exemple.fr</Dest_Mail>'));
  assert.equal(plain('Zoé  Müller-Çelik <b>', 32), 'ZOE MULLER-CELIK B');
  assert.equal(plain('x'.repeat(50), 32).length, 32);
  assert.equal(plainPhone('+33 6 12 34 56 78'), '+33612345678');
  assert.equal(plainPhone('12345'), '', 'a phone the service would refuse is left out');
  assert.equal(plainPhone(null), '');
});

test('BO-R22: a relay that is not a number is refused before any call', async () => {
  const net = fakeFetch();
  const error = await failure(
    carrierWith(net.impl).createShipment({ ...request, relay: { ...request.relay, id: 'AB12' } }, never)
  );
  assert.equal(error.kind, 'malformed');
  assert.equal(net.calls.length, 0);
});

test('refused: the sandbox answer STAT 95 is a refusal with its code, and no second call', async () => {
  const net = fakeFetch(xml(SANDBOX_REFUSED));
  const error = await failure(carrierWith(net.impl).createShipment(request, never));
  assert.equal(error.kind, 'refused');
  assert.equal(error.code, '95');
  assert.equal(net.calls.length, 1);
  assert.ok(!error.message.includes('PrivateK') && !error.message.includes('Dupont'));
});

test('malformed: answers that cannot be read are refused, whatever the HTTP status says', () => {
  const bad = [
    '',
    'not xml',
    soap(''),
    soap('<STAT>abc</STAT>'),
    soap('<STAT>0</STAT>'),
    soap('<STAT>0</STAT><ExpeditionNum>12/34</ExpeditionNum><URL_Etiquette>/x</URL_Etiquette>'),
  ];
  for (const body of bad) {
    assert.throws(() => parseAnswer(body), (error) => error instanceof MondialRelayError && error.kind === 'malformed', body);
  }
  assert.deepEqual(parseAnswer(SUCCESS).shipmentNumber, '31000042');
});

test('malformed: a label address outside Mondial Relay, or not https, is not fetched', async () => {
  for (const url of ['https://evil.example/label.pdf', 'http://www.mondialrelay.fr/x.pdf', 'https://www.mondialrelay.fr.evil.example/x', '//evil.example/x']) {
    assert.throws(() => resolveLabelUrl(url), (error) => error instanceof MondialRelayError && error.kind === 'malformed', url);
    const net = fakeFetch();
    assert.equal((await failure(carrierWith(net.impl).fetchLabel(url, never))).kind, 'malformed');
    assert.equal(net.calls.length, 0, url);
  }
});

test('BO-R23: an accepted shipment without a label address is still a shipment, with nothing to fetch it with', async () => {
  const net = fakeFetch(xml(soap('<STAT>0</STAT><ExpeditionNum>31000042</ExpeditionNum>')));
  const carrier = carrierWith(net.impl);
  assert.deepEqual(await carrier.createShipment(request, never), { shipmentNumber: '31000042', labelReference: '' });
  assert.equal((await failure(carrier.fetchLabel('', never))).kind, 'malformed');
  assert.equal(net.calls.length, 1);
});

test('BO-R23: a label address that will not be fetched does not lose the shipment', async () => {
  for (const url of ['https://evil.example/x', 'http://www.mondialrelay.fr/x.pdf']) {
    const net = fakeFetch(xml(soap(`<STAT>0</STAT><ExpeditionNum>31000042</ExpeditionNum><URL_Etiquette>${url}</URL_Etiquette>`)));
    const carrier = carrierWith(net.impl);
    const shipment = await carrier.createShipment(request, never);
    assert.equal(shipment.shipmentNumber, '31000042', url);
    assert.equal((await failure(carrier.fetchLabel(shipment.labelReference, never))).kind, 'malformed');
    assert.equal(net.calls.length, 1, url);
  }
});

test('malformed: a label that is not a PDF, or too big, is refused', async () => {
  const html = fakeFetch(new Response('<html>Erreur</html>', { status: 200 }));
  assert.equal((await failure(carrierWith(html.impl).fetchLabel(LABEL_PATH, never))).kind, 'malformed');
  const big = fakeFetch(pdf(Buffer.concat([PDF, Buffer.alloc(2_000_001)])));
  assert.equal((await failure(carrierWith(big.impl).fetchLabel(LABEL_PATH, never))).kind, 'malformed');
});

test('unreachable: a network error or an HTTP error is a failure, a SOAP fault included', async () => {
  const down = fakeFetch(new TypeError('fetch failed'));
  assert.equal((await failure(carrierWith(down.impl).createShipment(request, never))).kind, 'unreachable');
  const fault = fakeFetch(xml('<soap:Fault><faultstring>boom</faultstring></soap:Fault>', 500));
  assert.equal((await failure(carrierWith(fault.impl).createShipment(request, never))).kind, 'unreachable');
  const noLabel = fakeFetch(new Response('', { status: 404 }));
  assert.equal((await failure(carrierWith(noLabel.impl).fetchLabel(LABEL_PATH, never))).kind, 'unreachable');
});

test('BO-R23: a call that times out ends in a TimeoutError and is made once', { timeout: 2000 }, async () => {
  const calls: string[] = [];
  const carrier = carrierWith(hangingFetch(calls));
  assert.equal((await rejection(carrier.createShipment(request, AbortSignal.timeout(30))))?.name, 'TimeoutError');
  assert.equal(calls.length, 1, 'the create call is made once');
  assert.equal((await rejection(carrier.fetchLabel(LABEL_PATH, AbortSignal.timeout(30))))?.name, 'TimeoutError');
  assert.equal(calls.length, 2);
});

test('BO-D35: one request has 15 seconds for all its calls, unless said otherwise', () => {
  assert.equal(createMondialRelayCarrier(config).deadlineMs, 15_000);
  assert.equal(createMondialRelayCarrier(config, { deadlineMs: 30 }).deadlineMs, 30);
});

test('the calls do not follow redirects', async () => {
  const net = fakeFetch(xml(SUCCESS), pdf());
  const carrier = carrierWith(net.impl);
  const { labelReference } = await carrier.createShipment(request, never);
  await carrier.fetchLabel(labelReference, never);
  assert.equal(net.calls[0].init.redirect, 'error');
  assert.equal(net.calls[1].init.redirect, 'error');
});
