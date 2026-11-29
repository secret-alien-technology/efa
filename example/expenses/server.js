/* @cell U1 Server: start and serving the page
 * why:     M-1 ran node server.js — the page is at http://localhost:3000; M-8 this computer only, no internet
 * in:      the variables PORT (default 3000) and EXPENSES_DATA (the data folder, default data next to this file);
 *          start({port, dir, api}) — api defaults to createApi({dir}), a fake in tests;
 *          HTTP: GET / and the page files from the public folder; the /api/… paths go to U2
 * out:     start → Promise<{server, address: 'http://localhost:<port>', stop()}>; listens on 127.0.0.1 only;
 *          a Host that is not localhost or 127.0.0.1, or a foreign Origin → 403 "Only for this computer…", never reaches U2;
 *          GET / → the U3 page; .html .css .js straight from public with the type and charset=utf-8, Cache-Control: no-store,
 *          Content-Security-Policy default-src 'self', X-Content-Type-Options: nosniff;
 *          another extension, a subfolder, a path out of the folder, no such file → 404 "Not found"; not GET/HEAD → 405;
 *          stop() closes the server and stops U2; the port is taken → start rejects with code EADDRINUSE;
 *          started from the command line it prints the address; the port is taken → "Port 3000 is in use: is the program already running? Open
 *          http://localhost:3000 in the browser or choose another port with the PORT variable." and exit code 1
 * links:   U2, U3
 * test:    test/u1.test.mjs
 * decided: agent: listen on 127.0.0.1 only — "for me alone", the page does not open from other devices (M-8)
 *          agent: check Host and Origin — a foreign site in the browser cannot read or change the expenses through localhost
 *          agent: serve only .html .css .js files straight from public, no subfolders — no way out of the folder, the data cannot be downloaded
 *          agent: the page has no external links (fonts, CDN), the CSP lets in only its own files — it works without the internet (M-8)
 */
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createApi } from './src/api.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PAGE = 'index.html';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};
const FILE_NAME = /^[a-z0-9_-]+\.(html|css|js)$/i;
const OWN_HOSTS = new Set(['localhost', '127.0.0.1']);
const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

function sendText(res, status, text, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...HEADERS, ...extra });
  res.end(text);
}

// Is the request our own: Host is localhost or 127.0.0.1 (any port), Origin is absent or the same address on our port.
function isOwn(req, port) {
  const host = req.headers.host;
  if (!host) return false;
  const name = host.replace(/:\d+$/, '').toLowerCase();
  if (!OWN_HOSTS.has(name)) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  return origin === `http://localhost:${port}` || origin === `http://127.0.0.1:${port}`;
}

async function serveFile(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Read only', { Allow: 'GET, HEAD' });
    return;
  }
  let route;
  try {
    route = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    sendText(res, 404, 'Not found');
    return;
  }
  const name = route === '/' ? PAGE : route.slice(1);
  if (!FILE_NAME.test(name)) {
    sendText(res, 404, 'Not found');
    return;
  }
  let body;
  try {
    body = await readFile(path.join(PUBLIC, name));
  } catch {
    sendText(res, 404, 'Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(name).toLowerCase()], ...HEADERS });
  res.end(req.method === 'HEAD' ? undefined : body);
}

export async function start({ port = 3000, dir = path.join(ROOT, 'data'), api } = {}) {
  const u2 = api ?? createApi({ dir });
  const server = http.createServer((req, res) => {
    const ourPort = server.address().port;
    if (!isOwn(req, ourPort)) {
      sendText(res, 403, `Only for this computer: open http://localhost:${ourPort}`);
      return;
    }
    if (u2.handle(req, res)) return;
    serveFile(req, res).catch(() => {
      if (!res.headersSent) sendText(res, 500, 'Server error');
      else res.destroy();
    });
  });
  try {
    await new Promise((ok, fail) => {
      server.once('error', fail);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', fail);
        ok();
      });
    });
  } catch (e) {
    u2.stop();
    throw e;
  }
  const address = `http://localhost:${server.address().port}`;
  const stop = () => new Promise((ok) => {
    u2.stop();
    server.close(() => ok());
    server.closeAllConnections();
  });
  return { server, address, stop };
}

if (import.meta.main) {
  const port = process.env.PORT === undefined || process.env.PORT === '' ? 3000 : Number(process.env.PORT);
  const dir = process.env.EXPENSES_DATA || path.join(ROOT, 'data');
  try {
    const { address } = await start({ port, dir });
    console.log(`My expenses: ${address} — open it in the browser. Stop: Ctrl+C`);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`Port ${port} is in use: is the program already running? Open http://localhost:${port} in the browser `
      + 'or choose another port with the PORT variable.');
    process.exit(1);
  }
}
