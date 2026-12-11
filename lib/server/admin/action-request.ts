// Reads the body of an action (lib/server/admin/router.ts). Pure.

import { parseWeightGrams } from '../../admin/label-weight';
import type { CorrectTrackingRequest, CreateLabelRequest, OrderAction, ShipOrderRequest } from '../../admin/order';
import { parseTrackingNumber } from '../../admin/tracking-number';

export type ActionRequest =
  | ({ action: 'ship' } & ShipOrderRequest)
  | ({ action: 'tracking' } & CorrectTrackingRequest)
  | ({ action: 'label' } & CreateLabelRequest)
  | { action: 'cancel' }
  | { action: 'shipping-email' };

export type ParsedAction =
  | { ok: true; request: ActionRequest }
  | { ok: false; code: 'invalid_body' | 'tracking_unchanged'; message: string };

const invalid: ParsedAction = { ok: false, code: 'invalid_body', message: 'Invalid body' };

function readObject(body: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** cancel and shipping-email take nothing: their body is not read. */
export function parseAction(action: OrderAction, body: string): ParsedAction {
  if (action === 'cancel' || action === 'shipping-email') return { ok: true, request: { action } };

  const values = readObject(body);
  if (action === 'label') {
    const weightGrams = parseWeightGrams(values?.weightGrams);
    return weightGrams ? { ok: true, request: { action, weightGrams } } : invalid;
  }
  const trackingNumber = parseTrackingNumber(values?.trackingNumber);
  if (!values || !trackingNumber) return invalid;
  if (action === 'ship') return { ok: true, request: { action, trackingNumber } };

  const previous = values.previousTrackingNumber;
  if (previous !== null && typeof previous !== 'string') return invalid;
  if (previous === trackingNumber) {
    return { ok: false, code: 'tracking_unchanged', message: 'The tracking number is the same' };
  }
  return { ok: true, request: { action, trackingNumber, previousTrackingNumber: previous } };
}
