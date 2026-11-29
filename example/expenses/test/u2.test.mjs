// Test of cell U2 API — by the "in"/"out" fields of the header of src/api.js. Real HTTP on 127.0.0.1, the port is chosen by the system.
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApi } from '../src/api.js';

const cleanup = [];
afterEach(async () => {
  mock.restoreAll();
  while (cleanup.length) await cleanup.pop()();
});

const R = (id, date = '2026-11-20') => ({ id, amount: 100, category: 'Food', date, note: '', created: '2026-11-20T05:00:00.000Z' });

// A data folder, the test clock and a server that gives U2 everything it takes; the rest — 418.
async function fresh({ file } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expenses-u2-'));
  if (file !== undefined) fs.writeFileSync(path.join(dir, 'expenses.json'), file);
  const clock = { t: new Date(2026, 10, 26, 9, 30, 0) };
  const api = createApi({ dir, now: () => new Date(clock.t) });
  const server = http.createServer((req, res) => {
    if (!api.handle(req, res)) { res.writeHead(418); res.end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  cleanup.push(async () => {
    api.stop();
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (route, { method = 'GET', body, rawBody } = {}) => {
    const r = await fetch(base + route, {
      method,
      headers: body !== undefined || rawBody !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const type = r.headers.get('content-type') || '';
    return { status: r.status, r, json: type.startsWith('application/json') ? await r.json() : null };
  };
  const add = (body) => call('/api/expenses', { method: 'POST', body });
  return { dir, clock, call, add, sec: (s) => { clock.t = new Date(clock.t.getTime() + s * 1000); } };
}

test('GET /api/state: file ok/missing/broken and the backups summary; a backup at once on start or with the first expense', async () => {
  const empty = await fresh();
  let o = await empty.call('/api/state');
  assert.equal(o.status, 200);
  assert.equal(o.r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(o.json, { file: 'missing', backups: { count: 0, oldest: null, latest: null } });
  empty.sec(60);
  await empty.add({ amount: '1', category: 'Food', date: '2026-11-26' });
  o = await empty.call('/api/state');
  assert.deepEqual(o.json, { file: 'ok', backups: { count: 1, oldest: '2026-11-26', latest: { date: '2026-11-26', time: '09:31' } } },
    'the first backup — with the first expense, not an hour later');

  const has = await fresh({ file: JSON.stringify({ version: 1, expenses: [R('a')] }) });
  o = await has.call('/api/state');
  assert.deepEqual(o.json, { file: 'ok', backups: { count: 1, oldest: '2026-11-26', latest: { date: '2026-11-26', time: '09:30' } } });
  fs.writeFileSync(path.join(has.dir, 'expenses.json'), '{corrupted');
  assert.equal((await has.call('/api/state')).json.file, 'broken');
});

test('POST /api/expenses: 201 and the expense; a validation error → 400 {error, text}; not JSON → BAD_REQUEST', async () => {
  const { add, call } = await fresh();
  const o = await add({ amount: '1 200,50', category: ' food ', date: '2026-11-26', note: 'lunch' });
  assert.equal(o.status, 201);
  const { id, ...rest } = o.json.expense;
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(rest, { amount: 120050, category: 'Food', date: '2026-11-26', note: 'lunch' });
  assert.deepEqual((await add({ amount: 'a lot', category: 'Food', date: '2026-11-26' })).json,
    { error: 'AMOUNT_NOT_NUMBER', text: 'The amount is a number, for example 350,50' });
  assert.equal((await add({ amount: '5', category: 'Food', date: '2026-02-30' })).status, 400);
  for (const rawBody of ['{not json', '[1,2]', 'null']) {
    const p = await call('/api/expenses', { method: 'POST', rawBody });
    assert.equal(p.status, 400, rawBody);
    assert.equal(p.json.error, 'BAD_REQUEST');
  }
  const month = await call('/api/month?m=2026-11');
  assert.equal(month.json.expenses.length, 1, 'the wrong ones were not saved');
});

test('GET /api/month?m=: newest on top, the report, the frequent; a bad month → 400', async () => {
  const { add, call } = await fresh();
  await add({ amount: '100', category: 'Transport', date: '2026-11-03' });
  await add({ amount: '350,50', category: 'Food', date: '2026-11-25' });
  await add({ amount: '200', category: 'Food', date: '2026-11-25' });
  await add({ amount: '999', category: 'Food', date: '2026-10-31' });
  const o = await call('/api/month?m=2026-11');
  assert.equal(o.status, 200);
  assert.equal(o.json.month, '2026-11');
  assert.deepEqual(o.json.expenses.map((r) => [r.date, r.amount]), [['2026-11-25', 20000], ['2026-11-25', 35050], ['2026-11-03', 10000]]);
  assert.deepEqual(Object.keys(o.json.expenses[0]).sort(), ['amount', 'category', 'date', 'id', 'note']);
  assert.deepEqual(o.json.report, { rows: [{ category: 'Food', amount: 55050 }, { category: 'Transport', amount: 10000 }], total: 65050 });
  assert.deepEqual(o.json.categories, ['Food', 'Transport', 'Home', 'Health', 'Entertainment', 'Other'], 'the frequent — by all expenses');
  const none = await call('/api/month?m=2025-01');
  assert.deepEqual([none.json.expenses, none.json.report], [[], { rows: [], total: 0 }]);
  for (const m of ['', '?m=2026-13', '?m=2026-1', '?m=november']) {
    const p = await call('/api/month' + m);
    assert.deepEqual([p.status, p.json.error], [400, 'BAD_REQUEST'], m);
  }
});

test('DELETE /api/expenses/<id> and POST /api/undo: only the last, no later than 12 seconds', async () => {
  const { add, call, sec } = await fresh();
  const a = (await add({ amount: '1', category: 'Food', date: '2026-11-26' })).json.expense;
  const b = (await add({ amount: '2', category: 'Home', date: '2026-11-26' })).json.expense;
  const list = async () => (await call('/api/month?m=2026-11')).json.expenses.map((r) => r.id);
  let o = await call(`/api/expenses/${a.id}`, { method: 'DELETE' });
  assert.deepEqual([o.status, o.json.deleted.id], [200, a.id]);
  assert.deepEqual(await list(), [b.id]);
  o = await call('/api/undo', { method: 'POST' });
  assert.deepEqual([o.status, o.json.restored.id], [200, a.id]);
  assert.equal((await list()).length, 2);
  o = await call('/api/undo', { method: 'POST' });
  assert.deepEqual([o.status, o.json.error], [404, 'NO_UNDO']);

  await call(`/api/expenses/${a.id}`, { method: 'DELETE' });
  await call(`/api/expenses/${b.id}`, { method: 'DELETE' });
  sec(5);
  assert.equal((await call('/api/undo', { method: 'POST' })).json.restored.id, b.id, 'only the last one came back');
  assert.deepEqual(await list(), [b.id]);
  await call(`/api/expenses/${b.id}`, { method: 'DELETE' });
  sec(13);
  assert.equal((await call('/api/undo', { method: 'POST' })).json.error, 'NO_UNDO');
  o = await call('/api/expenses/no-such-id', { method: 'DELETE' });
  assert.deepEqual([o.status, o.json.error], [404, 'NOT_FOUND']);
});

test('GET /api/csv: type, file name, the UTF-8 mark, all expenses by date', async () => {
  const { add, call } = await fresh();
  await add({ amount: '350,50', category: 'Food', date: '2026-11-25', note: 'lunch; with a friend' });
  await add({ amount: '999', category: 'Home', date: '2026-10-31' });
  const { status, r } = await call('/api/csv');
  assert.equal(status, 200);
  assert.equal(r.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename="expenses-2026-11-26.csv"');
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(bytes.subarray(3).toString('utf8'),
    'Date;Category;Amount;Note\r\n31.10.2026;Home;999,00;\r\n25.11.2026;Food;350,50;"lunch; with a friend"\r\n');
});

test('the file is broken → 409 FILE_BROKEN; POST /api/restore; readable → FILE_READABLE; no backups → NO_BACKUPS', async () => {
  const { dir, call, add, sec } = await fresh({ file: JSON.stringify({ version: 1, expenses: [R('a')] }) });
  fs.writeFileSync(path.join(dir, 'expenses.json'), '{corrupted');
  for (const [route, method] of [['/api/month?m=2026-11', 'GET'], ['/api/csv', 'GET'], ['/api/expenses/a', 'DELETE']]) {
    const o = await call(route, { method });
    assert.deepEqual([o.status, o.json.error], [409, 'FILE_BROKEN'], route);
    assert.match(o.json.text, /restore it from a backup first/);
  }
  assert.equal((await add({ amount: '1', category: 'Food', date: '2026-11-26' })).status, 409);
  sec(65);
  const v = await call('/api/restore', { method: 'POST' });
  assert.deepEqual([v.status, v.json], [200, { from: 'expenses-2026-11-26.json', setAside: 'expenses.broken-2026-11-26-093105.json' }]);
  assert.equal(fs.readFileSync(path.join(dir, v.json.setAside), 'utf8'), '{corrupted');
  assert.deepEqual((await call('/api/month?m=2026-11')).json.expenses.map((r) => r.id), ['a']);
  const o = await call('/api/restore', { method: 'POST' });
  assert.deepEqual([o.status, o.json.error], [409, 'FILE_READABLE']);

  const without = await fresh({ file: '{corrupted' });
  const n = await without.call('/api/restore', { method: 'POST' });
  assert.deepEqual([n.status, n.json.error], [409, 'NO_BACKUPS']);
});

test('it does not take foreign paths; an unknown /api → 404 NO_ROUTE; a body over 10 KB → 400; a write failure → 500 FAILURE', async () => {
  const { call, add } = await fresh();
  assert.equal((await call('/')).status, 418);
  assert.equal((await call('/apix')).status, 418);
  for (const [route, method] of [['/api/none', 'GET'], ['/api/expenses', 'PUT'], ['/api/csv', 'POST'], ['/api', 'GET']]) {
    const o = await call(route, { method });
    assert.deepEqual([o.status, o.json.error], [404, 'NO_ROUTE'], `${method} ${route}`);
  }
  const big = await call('/api/expenses', { method: 'POST', body: { amount: '1', category: 'Food', date: '2026-11-26', note: 'z'.repeat(11000) } });
  assert.deepEqual([big.status, big.json.error], [400, 'BAD_REQUEST']);
  mock.method(console, 'error', () => {});
  mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); });
  const failure = await add({ amount: '1', category: 'Food', date: '2026-11-26' });
  assert.deepEqual([failure.status, failure.json.error], [500, 'FAILURE']);
  assert.ok(failure.json.text.length > 0);
});
