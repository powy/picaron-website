// The relay of the back-office (BO-R4): what the Cloudflare Pages Function under
// /api/ does (admin/functions/api/[[path]].ts), kept here so that it runs and is
// tested outside Cloudflare. Web standard Request and Response only.

export interface RelayEnv {
  /** Address of the Scaleway function `admin` (terraform output admin_api_url). */
  ADMIN_API_URL?: string;
}

/**
 * Forwards GET /api/<rest>?<query> to <ADMIN_API_URL>/admin/<rest>?<query>, with
 * the Cloudflare Access token and the Origin header, and nothing else of the
 * browser's request (no cookie). Returns the API's status and JSON body, never
 * cacheable. Its own errors have the API's shape: 405 method_not_allowed (the
 * back-office only reads), 500 server_misconfigured (no ADMIN_API_URL),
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
  void request;
  void env;
  void fetchApi;
  throw new Error('not implemented');
}
