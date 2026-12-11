// The relay of the back-office (BO-R4): what the Cloudflare Pages Function under
// /api/ does (admin/functions/api/[[path]].ts), kept here so that it runs and is
// tested outside Cloudflare. Web standard Request and Response only.

import { ORDER_ACTIONS } from './order';

export interface RelayEnv {
  /** Address of the Scaleway function `admin` (terraform output admin_api_url). */
  ADMIN_API_URL?: string;
}

/** The only headers of the browser's request the API gets; an action adds its Content-Type. */
const FORWARDED_HEADERS = ['cf-access-jwt-assertion', 'origin'];

/** The only addresses that can be posted to. */
const ACTION_PATH = new RegExp(`^/api/orders/[1-9]\\d*/(${ORDER_ACTIONS.join('|')})$`);

const NEVER_CACHED = { 'Cache-Control': 'no-store' };

// https, or this machine: over plain http the partner's token travels in clear.
const SAFE_API_URL = /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$))/;

const error = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status, headers: NEVER_CACHED });

const unreachable = () => error(502, 'api_unreachable', 'The admin API did not answer');

/**
 * Forwards GET /api/<rest>?<query> to <ADMIN_API_URL>/admin/<rest>?<query>, with
 * the Cloudflare Access token and the Origin header, and nothing else of the
 * browser's request (no cookie). The actions (POST /api/orders/<id>/<action>)
 * are forwarded too, with their body and its Content-Type. Returns the API's
 * status and JSON body, never cacheable. Its own errors have the API's shape:
 * 405 method_not_allowed (anything else), 500 server_misconfigured (ADMIN_API_URL missing or
 * not https, plain http being accepted for this machine only),
 * 502 api_unreachable. A redirect from the API is not followed: it is a 502, as
 * is any answer that is not JSON (a gateway's error page).
 *
 * fetchApi is called as (url, init).
 */
export async function relayToAdminApi(
  request: Request,
  env: RelayEnv,
  fetchApi: typeof fetch = fetch
): Promise<Response> {
  // URL has already resolved any "..", so the path cannot climb out of /admin/.
  const { pathname, search } = new URL(request.url);
  const isAction = request.method === 'POST' && ACTION_PATH.test(pathname);
  if (request.method !== 'GET' && !isAction) return error(405, 'method_not_allowed', 'Method not allowed');
  const apiUrl = env.ADMIN_API_URL?.trim().replace(/\/+$/, '');
  if (!apiUrl || !SAFE_API_URL.test(apiUrl)) {
    console.error('[relay] ADMIN_API_URL is not set, or is not an https address');
    return error(500, 'server_misconfigured', 'Server misconfigured');
  }

  const target = `${apiUrl}/admin/${pathname.replace(/^\/api\/?/, '')}${search}`;
  const headers = new Headers();
  for (const name of isAction ? [...FORWARDED_HEADERS, 'content-type'] : FORWARDED_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  try {
    // 'manual': following a redirect would send the token to another address.
    const post = isAction ? { method: 'POST', body: await request.text() } : {};
    const answer = await fetchApi(target, { ...post, headers, redirect: 'manual' });
    const contentType = answer.headers.get('content-type') ?? '';
    if (!contentType.startsWith('application/json')) {
      console.error(`[relay] the admin API answered ${answer.status} without JSON`);
      return unreachable();
    }
    return new Response(await answer.text(), {
      status: answer.status,
      headers: { 'Content-Type': contentType, ...NEVER_CACHED },
    });
  } catch (caught) {
    // The name only: a message could quote the address, and so the search typed.
    console.error(`[relay] the admin API is unreachable: ${caught instanceof Error ? caught.name : 'unknown'}`);
    return unreachable();
  }
}
