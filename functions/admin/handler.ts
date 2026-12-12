// Scaleway Serverless Function entry point of the back-office API (BO-R2).
// Bundled by `npm run build:functions` into functions/dist/admin/handler.js,
// deployed by infra/terraform/admin.tf.

import { routeAdmin } from '../../lib/server/admin/router';

interface ScalewayEvent {
  httpMethod: string;
  /** Without the query string. */
  path: string;
  queryStringParameters?: Record<string, string> | null;
  headers?: Record<string, string | undefined>;
}

export async function handle(event: ScalewayEvent): Promise<{
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}> {
  const query = new URLSearchParams(event.queryStringParameters ?? {}).toString();
  const result = await routeAdmin({
    method: event.httpMethod,
    path: query ? `${event.path}?${query}` : event.path,
    headers: event.headers ?? {},
    // Read-only API: no route takes a body.
    body: '',
  });
  return {
    statusCode: result.status,
    headers: { 'Content-Type': 'application/json', ...result.headers },
    body: JSON.stringify(result.body),
  };
}
