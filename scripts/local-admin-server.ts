// Local stand-in for the Scaleway function `admin`: the back-office API on
// ADMIN_API_PORT (3002), with the same router as deployed.
//
//   npm run admin:api     with APP_ENV=local, DATABASE_URL and ADMIN_AUTH=mock
//                         in .env.local or the environment

import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { routeAdmin } from '../lib/server/admin/router';

const PORT = Number(process.env.ADMIN_API_PORT ?? 3002);

createServer((request, response) => {
  text(request)
    .then((body) =>
      routeAdmin({
        method: request.method ?? 'GET',
        path: request.url ?? '/',
        headers: request.headers as Record<string, string | undefined>,
        body,
      })
    )
    .then((result) => {
      response.writeHead(result.status, { 'Content-Type': 'application/json', ...result.headers });
      response.end(JSON.stringify(result.body));
    })
    .catch((caught) => {
      console.error('[local-admin-server]', caught);
      response.writeHead(500);
      response.end();
    });
  // This machine only: with the mock login, whoever reaches the port sees every order.
}).listen(PORT, '127.0.0.1', () => {
  console.log(`[local-admin-server] http://127.0.0.1:${PORT}/admin/orders`);
});
