// HTTP layer of the back-office API, behind the Scaleway function `admin`
// (functions/admin/handler.ts) and scripts/local-admin-server.ts. Never part of
// the public order API (BO-R2).
//
// Every request needs a valid Cloudflare Access token in the
// Cf-Access-Jwt-Assertion header, else 401 (BO-R3). Shapes: lib/admin/order.ts.
//
//   GET /admin/orders       list: ?status=&delivery=&from=&to=&q=&page=  -> AdminOrderList
//                           status: to_ship (default) | all | pending | paid | failed | shipped | cancelled
//                           delivery: mondial_relay | colissimo | colissimo_europe; from, to: YYYY-MM-DD (French time, included)
//                           q: customer name, email, order number or tracking number
//   GET /admin/orders/:id   detail -> AdminOrderDetail
//   GET /admin/orders/export  every order the list's filters keep, as a CSV file in
//                           AdminOrderExport; same parameters as the list, page ignored
//
// Actions, each answering the order as it is afterwards (AdminOrderDetail) and
// adding one history row (BO-R17). Content-Type must be application/json, and
// when an allowed origin is configured the Origin header must be there.
//
//   POST /admin/orders/:id/ship            ShipOrderRequest: paid -> shipped, then the email
//                                          (shippingEmailSentAt stays null if it did not go out)
//   POST /admin/orders/:id/cancel          {} (body ignored): paid -> cancelled
//   POST /admin/orders/:id/tracking        CorrectTrackingRequest: shipped orders, no email
//   POST /admin/orders/:id/shipping-email  {} (body ignored): sends the email of a shipped order
//                                          that never got it
//
// Labels (BO-R22 to BO-R26), only when ADMIN_LABELS is on, else both are 404 not_found:
//
//   POST /admin/orders/:id/label           CreateLabelRequest: makes the label of a paid Mondial Relay
//                                          order, or returns the one it has (BO-R23). The order stays
//                                          paid; its number becomes the tracking number. For an order
//                                          holding a shipment without its file, fetches the file only
//   GET  /admin/orders/:id/label           AdminLabelFile: the stored PDF, base64 in JSON, read without
//                                          the carrier (BO-R24); 404 label_not_found
//
// Errors: { error: { code, message, details? } } with 400 invalid_query |
// invalid_body | tracking_unchanged, 401 unauthorized, 403 forbidden_origin,
// 404 order_not_found | label_not_found | not_found, 409 order_changed (not what
// the partner saw: reload) | label_not_available (not a paid Mondial Relay order),
// 415 unsupported_media_type, 502 email_not_sent | label_failed (the carrier made
// no label: nothing was stored) | label_not_fetched (the order holds the shipment
// but not its file: asking again fetches it),
// 500 server_misconfigured | internal_error.

import { ORDER_ACTIONS, type AdminOrderExport, type OrderAction } from '../../admin/order';
import { ConfigError } from '../config';
import type { ApiRequest, ApiResponse } from '../http/router';
import { AccessKeysError } from './access-token';
import { parseAction } from './action-request';
import { applyAction, type ActionResult } from './actions';
import { getAdminContext, type AdminContext } from './context';
import { ordersToCsv } from './export-csv';
import { parseListQuery, type OrderListQuery } from './list-query';
import { parseOrderId } from './order-id';
import { getLabelFile } from './labels';
import { getOrderDetail, listOrders, listOrdersToExport } from './orders';

const json = (status: number, body: unknown): ApiResponse => ({ status, headers: {}, body });
const error = (status: number, code: string, message: string, details?: unknown) =>
  json(status, { error: { code, message, ...(details ? { details } : {}) } });

function header(headers: ApiRequest['headers'], name: string): string | undefined {
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

export async function routeAdmin(
  request: ApiRequest,
  getContext: () => AdminContext = getAdminContext
): Promise<ApiResponse> {
  let response: ApiResponse;
  try {
    response = await dispatch(getContext(), request);
  } catch (caught) {
    response = toErrorResponse(caught);
  }
  // Customer data: nothing between the function and the partner may keep it.
  return { ...response, headers: { ...response.headers, 'Cache-Control': 'no-store' } };
}

/**
 * Personal data is never logged: an error's message can quote the value that
 * caused it (a searched email, a column content), so only its name, code and
 * call stack are written.
 */
function toErrorResponse(caught: unknown): ApiResponse {
  if (caught instanceof ConfigError) {
    console.error(`[admin] ${caught.message}`);
    return error(500, 'server_misconfigured', 'Server misconfigured');
  }
  const { name, code, stack } = (caught ?? {}) as { name?: string; code?: string; stack?: string };
  const frames = stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? [];
  // This message is ours and quotes no data: without it, an outage that locks
  // every partner out would not say why.
  const reason = caught instanceof AccessKeysError ? caught.message : '';
  console.error([`[admin] unexpected error: ${name ?? 'unknown'} ${code ?? ''} ${reason}`, ...frames].join('\n'));
  return error(500, 'internal_error', 'Internal error');
}

async function dispatch(ctx: AdminContext, request: ApiRequest): Promise<ApiResponse> {
  // Before anything else, so that an unauthenticated caller learns nothing, not
  // even which routes exist.
  const partner = await ctx.authenticate(header(request.headers, 'cf-access-jwt-assertion'));
  if (!partner) return error(401, 'unauthorized', 'Unauthorized');

  const origin = header(request.headers, 'origin');
  if (origin && ctx.config.allowedOrigin && origin !== ctx.config.allowedOrigin) {
    return error(403, 'forbidden_origin', 'Forbidden origin');
  }

  // The host is a placeholder: request.path is a path, possibly with a query
  // string. Concatenated, so that "//x/..." stays a path and is not read as a host.
  const { pathname, searchParams } = new URL(`http://admin.invalid${request.path}`);
  const [root, resource, id, action, ...rest] = pathname.split('/').filter(Boolean);
  const method = request.method.toUpperCase();
  const notFound = error(404, 'not_found', 'Not found');
  if (root !== 'admin' || resource !== 'orders' || rest.length > 0) return notFound;

  if (action !== undefined) {
    // BO-R26: off, the label routes do not exist.
    // FLAG-CLEANUP(admin-labels): remove the flag once labels are validated in production (BO-S5)
    if (action === 'label') {
      if (!ctx.config.labelsEnabled) return notFound;
      if (method === 'GET') return labelFile(ctx, parseOrderId(id));
    }
    const known = ORDER_ACTIONS.find((name) => name === action);
    return method === 'POST' && known ? act(ctx, request, partner, id, known) : notFound;
  }
  if (method !== 'GET') return notFound;

  if (id !== undefined && id !== 'export') return orderDetail(ctx, parseOrderId(id));

  const parsed = parseListQuery(searchParams);
  if (!parsed.ok) return error(400, 'invalid_query', 'Invalid filters', parsed.errors);
  return id === 'export' ? exportOrders(ctx, parsed.query) : json(200, await listOrders(ctx.pool, parsed.query));
}

async function exportOrders(ctx: AdminContext, query: OrderListQuery): Promise<ApiResponse> {
  const file: AdminOrderExport = { csv: ordersToCsv(await listOrdersToExport(ctx.pool, query)) };
  return json(200, file);
}

const orderNotFound = () => error(404, 'order_not_found', 'Commande introuvable');

async function orderDetail(ctx: AdminContext, orderId: number | null): Promise<ApiResponse> {
  const order = orderId ? await getOrderDetail(ctx.pool, orderId, ctx.config.appEnv, ctx.config.labelsEnabled) : null;
  return order ? json(200, order) : orderNotFound();
}

async function labelFile(ctx: AdminContext, orderId: number | null): Promise<ApiResponse> {
  const file = orderId ? await getLabelFile(ctx.pool, orderId) : null;
  return file ? json(200, file) : error(404, 'label_not_found', 'Aucune étiquette pour cette commande');
}

const REFUSALS: Record<Exclude<ActionResult, 'done'>, () => ApiResponse> = {
  order_not_found: orderNotFound,
  order_changed: () => error(409, 'order_changed', 'The order changed: reload it'),
  email_not_sent: () => error(502, 'email_not_sent', 'The email did not go out'),
  label_not_available: () => error(409, 'label_not_available', 'This order cannot get a label'),
  label_failed: () => error(502, 'label_failed', 'The carrier made no label'),
  label_not_fetched: () => error(502, 'label_not_fetched', 'The shipment exists at the carrier but its label could not be fetched'),
};

async function act(
  ctx: AdminContext,
  request: ApiRequest,
  partnerEmail: string,
  id: string,
  action: OrderAction
): Promise<ApiResponse> {
  // Stricter than for reading, against a page of another site acting with the
  // partner's session: the Origin must be there, and the body declared as JSON,
  // which a browser only lets another site send after asking (and we never agree).
  const { allowedOrigin } = ctx.config;
  if (allowedOrigin && header(request.headers, 'origin') !== allowedOrigin) {
    return error(403, 'forbidden_origin', 'Forbidden origin');
  }
  const contentType = header(request.headers, 'content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return error(415, 'unsupported_media_type', 'Content-Type must be application/json');
  }

  const orderId = parseOrderId(id);
  if (!orderId) return orderNotFound();
  const parsed = parseAction(action, request.body);
  if (!parsed.ok) return error(400, parsed.code, parsed.message);

  const result = await applyAction(
    { pool: ctx.pool, sendEmail: ctx.sendEmail ?? null, labelCarrier: ctx.labelCarrier ?? null, partnerEmail },
    orderId,
    parsed.request
  );
  return result === 'done' ? orderDetail(ctx, orderId) : REFUSALS[result]();
}
