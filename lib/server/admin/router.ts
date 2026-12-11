// HTTP layer of the back-office API, behind the Scaleway function `admin`
// (functions/admin/handler.ts) and the local server. Never part of the public
// order API (BO-R2).
//
// Every request needs a valid Cloudflare Access token in the
// Cf-Access-Jwt-Assertion header, else 401 (BO-R3). Shapes: lib/admin/order.ts.
//
//   GET /admin/orders       list: ?status=&delivery=&from=&to=&q=&page=  -> AdminOrderList
//                           status: to_ship (default) | all | pending | paid | failed | shipped | cancelled
//                           delivery: mondial_relay | colissimo; from, to: YYYY-MM-DD (French time, included)
//                           q: customer name, email, order number or tracking number
//   GET /admin/orders/:id   detail -> AdminOrderDetail
//
// Errors: { error: { code, message, details? } } with 400 invalid_query,
// 401 unauthorized, 403 forbidden_origin, 404 order_not_found | not_found,
// 500 server_misconfigured | internal_error.

import type { ApiRequest, ApiResponse } from '../http/router';
import { getAdminContext, type AdminContext } from './context';

export async function routeAdmin(
  request: ApiRequest,
  getContext: () => AdminContext = getAdminContext
): Promise<ApiResponse> {
  void request;
  void getContext;
  throw new Error('not implemented');
}
