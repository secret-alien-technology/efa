// Test of cell U1 Server: start and serving the page — by the "in"/"out" fields of the header of server.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { start } from '../server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// A fake U2: answers /api/… and records what reached it.
function fakeApi() {
  const a = {
    calls: [],
    stopped: false,
    handle(req, res) {
      if (!req.url.startsWith('/api/')) return false;
      a.calls.push(`${req.method} ${req.url}`);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end('{"ok":true}');
      return true;
    },
    stop() { a.stopped = true; },
  };
  return a;
}

// A raw request: its own path (without normalising "..") and its own headers (Host, Origin).
function raw(port, { path: route = '/', method = 'GET', headers = {} } = {}) {
  return new Promise((ok, fail) => {
    const req = http.request({ host: '127.0.0.1', port, path: route, method, headers }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', fail);
    req.end();
  });
}

let srv;
let api;
let port;
let dir;

before(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'u1-'));
  api = fakeApi();
  srv = await start({ port: 0, dir, api });
  port = srv.server.address().port;
});

after(async () => {
  await srv.stop();
  rmSync(dir, { recursive: true, force: true });
});

test('listens on 127.0.0.1 only, the address is http://localhost:<port>', () => {
  assert.equal(srv.server.address().address, '127.0.0.1');
  assert.equal(srv.address, `http://localhost:${port}`);
});

test("it does not open from another address of this computer on the network (M-8)", async (t) => {
  const external = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  if (!external.length) { t.skip('no network address other than 127.0.0.1'); return; }
  for (const host of external) {
    const connected = await new Promise((ok) => {
      const s = net.connect({ host, port, timeout: 1500 });
      s.once('connect', () => { s.destroy(); ok(true); });
      s.once('error', () => ok(false));
      s.once('timeout', () => { s.destroy(); ok(false); });
    });
    assert.equal(connected, false, `connected through ${host}`);
  }
});

test('GET / by the localhost address serves the U3 page', async () => {
  const r = await fetch(srv.address + '/');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const html = await r.text();
  assert.match(html, /<title>My expenses<\/title>/);
  const r2 = await raw(port, { path: '/index.html' });
  assert.equal(r2.status, 200);
  assert.equal(r2.body, html);
});

test('the page files — with their own type and charset=utf-8', async () => {
  const css = await raw(port, { path: '/style.css' });
  assert.equal(css.status, 200);
  assert.equal(css.headers['content-type'], 'text/css; charset=utf-8');
  const js = await raw(port, { path: '/app.js' });
  assert.equal(js.status, 200);
  assert.equal(js.headers['content-type'], 'text/javascript; charset=utf-8');
});

test('the page loads only its own files: the CSP header and nosniff', async () => {
  const r = await raw(port, { path: '/' });
  assert.match(r.headers['content-security-policy'], /default-src 'self'/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
});

test('out of the public folder, a foreign extension, no such file → 404', async () => {
  for (const route of ['/../server.js', '/..%2fserver.js', '/..%5cserver.js', '/%2e%2e/package.json',
    '/server.js', '/package.json', '/src/api.js', '/no-such.html', '/public/index.html', '/%00.html', '/%E0%A4%A.html']) {
    const r = await raw(port, { path: route });
    assert.equal(r.status, 404, route);
    assert.equal(r.body, 'Not found', route);
  }
});

test('not GET on the page files → 405', async () => {
  const r = await raw(port, { path: '/', method: 'POST' });
  assert.equal(r.status, 405);
});

test('the /api/… paths go to U2', async () => {
  const r = await fetch(srv.address + '/api/state');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.ok(api.calls.includes('GET /api/state'));
});

test('a foreign Host or a foreign Origin → 403, it does not reach U2', async () => {
  const before = api.calls.length;
  const r1 = await raw(port, { path: '/api/state', headers: { Host: `evil.example:${port}` } });
  assert.equal(r1.status, 403);
  const r2 = await raw(port, { path: '/', headers: { Host: 'evil.example' } });
  assert.equal(r2.status, 403);
  const r3 = await raw(port, { path: '/api/expenses', method: 'POST', headers: { Origin: 'http://evil.example' } });
  assert.equal(r3.status, 403);
  assert.match(r3.body, /Only for this computer/);
  assert.equal(api.calls.length, before);
  const r4 = await raw(port, { path: '/api/undo', method: 'POST', headers: { Origin: `http://localhost:${port}` } });
  assert.equal(r4.status, 200);
  const r5 = await raw(port, { path: '/', headers: { Host: `127.0.0.1:${port}` } });
  assert.equal(r5.status, 200);
});

test('stop closes the server and stops U2', async () => {
  const a = fakeApi();
  const s = await start({ port: 0, dir, api: a });
  await s.stop();
  assert.equal(a.stopped, true);
  assert.equal(s.server.listening, false);
});

test('the port is taken: start rejects with EADDRINUSE', async () => {
  await assert.rejects(start({ port, dir, api: fakeApi() }), { code: 'EADDRINUSE' });
});

function startProgram(env) {
  return spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, EXPENSES_DATA: dir, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('node server.js: prints the address, the page opens by it (M-1)', async () => {
  const p = startProgram({ PORT: '0' });
  try {
    const address = await new Promise((ok, fail) => {
      let output = '';
      p.stdout.setEncoding('utf8');
      p.stdout.on('data', (c) => {
        output += c;
        const m = output.match(/http:\/\/localhost:\d+/);
        if (m) ok(m[0]);
      });
      p.once('exit', (code) => fail(new Error(`exited with code ${code}: ${output}`)));
    });
    const r = await fetch(address + '/');
    assert.equal(r.status, 200);
    assert.match(await r.text(), /My expenses/);
  } finally {
    p.kill();
  }
});

test('node server.js on a taken port: the "in use" message and exit code 1', async () => {
  const p = startProgram({ PORT: String(port) });
  let errors = '';
  p.stderr.setEncoding('utf8');
  p.stderr.on('data', (c) => { errors += c; });
  const code = await new Promise((ok) => p.once('exit', ok));
  assert.equal(code, 1);
  assert.match(errors, new RegExp(`Port ${port} is in use`));
});
