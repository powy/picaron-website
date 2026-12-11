// Local stand-in for the back-office's Cloudflare Pages project: the built
// screens, and the same Pages Function under /api/ as deployed, forwarding to
// ADMIN_API_URL. Used by the e2e tests, and to try a build by hand:
//
//   npm run build:admin
//   npm run admin:api                       (in another terminal)
//   ADMIN_API_URL=http://127.0.0.1:3002 node --import tsx scripts/local-backoffice.ts admin/out

import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { text } from 'node:stream/consumers';
import { onRequest } from '../admin/functions/api/[[path]]';

const PORT = Number(process.env.BACKOFFICE_PORT ?? 3003);
const root = resolve(process.argv[2] ?? 'admin/out');
const env = { ADMIN_API_URL: process.env.ADMIN_API_URL };

const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript',
  '.txt': 'text/plain; charset=utf-8',
};

function findFile(pathname: string): string | null {
  const base = join(root, decodeURIComponent(pathname));
  if (base !== root && !base.startsWith(root + sep)) return null;
  const candidates = [base, `${base}.html`, join(base, 'index.html')];
  return candidates.find((file) => existsSync(file) && statSync(file).isFile()) ?? null;
}

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(`http://127.0.0.1:${PORT}${incoming.url ?? '/'}`);
    if (url.pathname.startsWith('/api/')) {
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (typeof value === 'string') headers.set(name, value);
      }
      // A GET request cannot have a body.
      const body = incoming.method === 'GET' || incoming.method === 'HEAD' ? undefined : await text(incoming);
      const response = await onRequest({ request: new Request(url, { method: incoming.method, headers, body }), env });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
      return;
    }
    const file = findFile(url.pathname);
    if (!file) {
      outgoing.writeHead(404);
      outgoing.end();
      return;
    }
    outgoing.writeHead(200, { 'Content-Type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream' });
    outgoing.end(readFileSync(file));
  } catch (caught) {
    console.error('[local-backoffice]', caught);
    outgoing.writeHead(500);
    outgoing.end();
  }
  // This machine only: behind it, the mock login shows every order.
}).listen(PORT, '127.0.0.1', () => {
  console.log(`[local-backoffice] http://127.0.0.1:${PORT} (site: ${root})`);
});
