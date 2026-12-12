// Cloudflare Pages Function of the back-office, serving every address under
// /api/ (BO-R4). It must stay in admin/functions: the Pages project of the
// back-office has admin/ as its root directory, the public site's does not see it.

import { relayToAdminApi, type RelayEnv } from '../../../lib/admin/relay';

export function onRequest({ request, env }: { request: Request; env: RelayEnv }): Promise<Response> {
  return relayToAdminApi(request, env);
}
