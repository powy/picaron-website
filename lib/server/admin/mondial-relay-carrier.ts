// The real label adapter (BO-R22): Mondial Relay's SOAP web service
// WSI2_CreationEtiquette, for deliveries to a pickup point (BO-Q1, answered in part).
//
// One call makes the shipment and answers its number and the address of the
// label; a second call, a GET, fetches the PDF. The request carries a security
// hash: MD5 of every field in the order of the service's description, then the
// private key, in capitals. The private key never leaves this file's callers
// (it is a secret of the admin function) and is never logged.
//
// BO-R23 and a call that times out: this service has no idempotency key and no
// lookup, so a call that timed out is not retried here. It throws a TimeoutError,
// the caller stores nothing and the partner may try again; if Mondial Relay had
// made the shipment, it exists without an order, and it is found on Mondial
// Relay's site by the order number sent as the file number (NDossier). See
// BO-D36 in the spec. A failure after the shipment was made (the label's
// download) carries the shipment's number, `shipmentNumber`, so the caller can say
// that the shipment exists and must be checked before another is made.

import { createHash } from 'node:crypto';
import { parseTrackingNumber } from '../../admin/tracking-number';
import type { MondialRelayConfig } from './config';
import type { CreatedLabel, LabelCarrier, LabelRequest } from './label-carrier';

export const MONDIAL_RELAY_ENDPOINT = 'https://api.mondialrelay.com/Web_Services.asmx';
const SOAP_ACTION = 'http://www.mondialrelay.fr/webservice/WSI2_CreationEtiquette';
const LABEL_HOSTS = ['www.mondialrelay.fr', 'www.mondialrelay.com'];
const DEFAULT_LABEL_HOST = 'https://www.mondialrelay.fr';
// Both calls together stay under the 20 seconds the caller waits (labels.ts).
const DEADLINE_MS = 15_000;
const MAX_PDF_BYTES = 2_000_000;

/** Why no label was made. Never carries the carrier's text or the customer's data. */
export class MondialRelayError extends Error {
  constructor(
    /** 'refused' (the service said no), 'malformed' (an answer that cannot be read), 'unreachable' (HTTP or network). */
    readonly kind: 'refused' | 'malformed' | 'unreachable',
    /** The service's STAT code when it refused, else ''. */
    readonly code: string
  ) {
    super(`Mondial Relay ${kind}${code ? ` (STAT ${code})` : ''}`);
    this.name = 'MondialRelayError';
  }
}

// The fields of the request, in the order of the service's description: the
// hash depends on it.
const FIELDS = [
  'Enseigne', 'ModeCol', 'ModeLiv', 'NDossier', 'NClient', 'Expe_Langage', 'Expe_Ad1', 'Expe_Ad2', 'Expe_Ad3',
  'Expe_Ad4', 'Expe_Ville', 'Expe_CP', 'Expe_Pays', 'Expe_Tel1', 'Expe_Tel2', 'Expe_Mail', 'Dest_Langage', 'Dest_Ad1',
  'Dest_Ad2', 'Dest_Ad3', 'Dest_Ad4', 'Dest_Ville', 'Dest_CP', 'Dest_Pays', 'Dest_Tel1', 'Dest_Tel2', 'Dest_Mail',
  'Poids', 'Longueur', 'Taille', 'NbColis', 'CRT_Valeur', 'CRT_Devise', 'Exp_Valeur', 'Exp_Devise', 'COL_Rel_Pays',
  'COL_Rel', 'LIV_Rel_Pays', 'LIV_Rel', 'TAvisage', 'TReprise', 'Montage', 'TRDV', 'Assurance', 'Instructions',
] as const;

type Field = (typeof FIELDS)[number];
export type Fields = Record<Field, string>;

/** Capitals, no accent, only what the service accepts in an address, at most `max` characters. */
export function plain(text: string, max: number): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9'\-/. ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** The service takes a phone as 0612345678 or +33612345678; anything else is left out rather than refused. */
export function plainPhone(phone: string | null): string {
  const compact = (phone ?? '').replace(/[\s.\-()]/g, '');
  return /^(\+|00)\d{9,15}$/.test(compact) || /^0\d{9}$/.test(compact) ? compact : '';
}

function language(code: string): string {
  const upper = code.toUpperCase();
  return ['FR', 'ES', 'NL', 'PT', 'DE'].includes(upper) ? upper : 'FR';
}

/** The relay's number is 6 digits (BO-R22 is for pickup points only). */
function relayNumber(id: string): string {
  const digits = id.trim();
  if (!/^\d{1,6}$/.test(digits)) throw new MondialRelayError('malformed', '');
  return digits.padStart(6, '0');
}

export function buildFields(config: MondialRelayConfig, request: LabelRequest): Fields {
  const { sender } = config;
  return {
    Enseigne: config.enseigne,
    ModeCol: 'CCC',
    ModeLiv: '24R',
    NDossier: plain(request.reference, 15),
    NClient: '',
    Expe_Langage: 'FR',
    Expe_Ad1: plain(sender.name, 32),
    Expe_Ad2: '',
    Expe_Ad3: plain(sender.address, 32),
    Expe_Ad4: '',
    Expe_Ville: plain(sender.city, 26),
    Expe_CP: sender.postalCode,
    Expe_Pays: sender.country,
    Expe_Tel1: plainPhone(sender.phone),
    Expe_Tel2: '',
    Expe_Mail: '',
    Dest_Langage: language(request.language),
    Dest_Ad1: plain(request.recipient.name, 32),
    Dest_Ad2: '',
    Dest_Ad3: plain(request.recipient.address.line, 32),
    Dest_Ad4: '',
    Dest_Ville: plain(request.recipient.address.city, 26),
    Dest_CP: request.recipient.address.postalCode.trim(),
    Dest_Pays: request.recipient.address.country.toUpperCase(),
    Dest_Tel1: plainPhone(request.recipient.phone),
    Dest_Tel2: '',
    Dest_Mail: request.recipient.email,
    Poids: String(request.weightGrams),
    Longueur: '',
    Taille: '',
    NbColis: '1',
    CRT_Valeur: '0',
    CRT_Devise: '',
    Exp_Valeur: '',
    Exp_Devise: '',
    COL_Rel_Pays: '',
    COL_Rel: '',
    LIV_Rel_Pays: 'FR',
    LIV_Rel: relayNumber(request.relay.id),
    TAvisage: '',
    TReprise: '',
    Montage: '',
    TRDV: '',
    Assurance: '',
    Instructions: '',
  };
}

export function securityHash(fields: Fields, privateKey: string): string {
  const text = FIELDS.map((name) => fields[name]).join('') + privateKey;
  return createHash('md5').update(text, 'utf8').digest('hex').toUpperCase();
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function buildEnvelope(fields: Fields, security: string): string {
  const elements = [...FIELDS.map((name) => [name, fields[name]] as const), ['Security', security] as const]
    .map(([name, value]) => `<${name}>${escapeXml(value)}</${name}>`)
    .join('');
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
    `<WSI2_CreationEtiquette xmlns="http://www.mondialrelay.fr/webservice/">${elements}</WSI2_CreationEtiquette>` +
    '</soap:Body></soap:Envelope>'
  );
}

function element(xml: string, name: string): string | null {
  const found = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml);
  return found ? unescapeXml(found[1].trim()) : null;
}

export interface ParsedAnswer {
  shipmentNumber: string;
  labelUrl: string;
}

/** Reads the service's answer. Throws MondialRelayError: 'refused' with its STAT, or 'malformed'. */
export function parseAnswer(xml: string): ParsedAnswer {
  const status = element(xml, 'STAT');
  if (status === null || !/^\d{1,3}$/.test(status)) throw new MondialRelayError('malformed', '');
  if (status !== '0') throw new MondialRelayError('refused', status);
  const number = element(xml, 'ExpeditionNum');
  const url = element(xml, 'URL_Etiquette');
  const shipmentNumber = number && parseTrackingNumber(number);
  if (!shipmentNumber || !url) throw new MondialRelayError('malformed', '');
  return { shipmentNumber, labelUrl: url };
}

/** The label's address, as an https address of Mondial Relay's own hosts (a relative one is theirs too). */
export function resolveLabelUrl(url: string): string {
  let resolved: URL;
  try {
    resolved = new URL(url, DEFAULT_LABEL_HOST);
  } catch {
    throw new MondialRelayError('malformed', '');
  }
  if (resolved.protocol !== 'https:' || !LABEL_HOSTS.includes(resolved.hostname)) {
    throw new MondialRelayError('malformed', '');
  }
  return resolved.toString();
}

async function readPdf(response: Response): Promise<Buffer> {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_PDF_BYTES) throw new MondialRelayError('malformed', '');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_PDF_BYTES || bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new MondialRelayError('malformed', '');
  }
  return bytes;
}

export interface MondialRelayDeps {
  fetch?: typeof fetch;
  endpoint?: string;
  /** Milliseconds for the two calls together. */
  deadlineMs?: number;
}

export function createMondialRelayCarrier(config: MondialRelayConfig, deps: MondialRelayDeps = {}): LabelCarrier {
  const doFetch = deps.fetch ?? fetch;
  const endpoint = deps.endpoint ?? MONDIAL_RELAY_ENDPOINT;
  return {
    carrier: 'mondial_relay',
    async createLabel(request: LabelRequest): Promise<CreatedLabel> {
      const fields = buildFields(config, request);
      const body = buildEnvelope(fields, securityHash(fields, config.privateKey));
      // Stops both calls, a timeout included: the error is a TimeoutError, which the caller logs by name.
      const signal = AbortSignal.timeout(deps.deadlineMs ?? DEADLINE_MS);
      const answer = await call(() =>
        doFetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${SOAP_ACTION}"` },
          body,
          signal,
          redirect: 'error',
        })
      );
      const { shipmentNumber, labelUrl } = parseAnswer(await answer.text());
      // The shipment exists from here on: whatever fails next tells which one.
      try {
        const labelAddress = resolveLabelUrl(labelUrl);
        const file = await call(() => doFetch(labelAddress, { signal, redirect: 'error' }));
        return { shipmentNumber, pdf: await readPdf(file) };
      } catch (caught) {
        if (caught !== null && typeof caught === 'object') (caught as { shipmentNumber?: string }).shipmentNumber = shipmentNumber;
        throw caught;
      }
    },
  };
}

/** A network error or an HTTP status other than 200 is 'unreachable'; a timeout stays a TimeoutError. */
async function call(send: () => Promise<Response>): Promise<Response> {
  let response: Response;
  try {
    response = await send();
  } catch (caught) {
    if ((caught as { name?: string } | null)?.name === 'TimeoutError') throw caught;
    throw new MondialRelayError('unreachable', '');
  }
  // A SOAP fault is a 500 with an XML body: it is not an answer either.
  if (!response.ok) throw new MondialRelayError('unreachable', String(response.status).slice(0, 3));
  return response;
}
