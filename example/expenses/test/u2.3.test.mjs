// Test of cell U2.3 Expenses — by the "in"/"out" fields of the header of src/expenses.js.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createExpenses } from '../src/expenses.js';

const dirs = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });

// Expenses on a fresh folder with a clock that the test moves.
function fresh(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expenses-u23-'));
  dirs.push(dir);
  const clock = { t: new Date(2026, 10, 26, 12, 0, 0).getTime() };
  const r = createExpenses({ dir, now: () => new Date(clock.t), ...options });
  return { r, dir, clock, shift: (sec) => { clock.t += sec * 1000; } };
}
const v = (amount, category, date, note = '') => ({ amount, category, date, note });
const errorCode = (fn) => { try { fn(); } catch (e) { return e.code; } return 'no error'; };

test('add → an expense with an id in the file', () => {
  const { r, dir, clock } = fresh();
  assert.equal(r.state(), 'missing');
  const a = r.add(v('350,50', ' Food ', '2026-11-26', 'lunch'));
  assert.equal(typeof a.id, 'string');
  assert.ok(a.id.length >= 8);
  assert.deepEqual({ ...a, id: 'x' }, { id: 'x', amount: 35050, category: 'Food', date: '2026-11-26', note: 'lunch', created: new Date(clock.t).toISOString() });
  assert.equal(r.state(), 'ok');
  const file = JSON.parse(fs.readFileSync(path.join(dir, 'expenses.json'), 'utf8'));
  assert.deepEqual(file.expenses, [a]);
  const b = r.add(v('1', 'Home', '2026-11-01'));
  assert.notEqual(a.id, b.id, 'the ids differ');
});

test('a validation error → an exception with the U2.1 code and text, the file is not created', () => {
  const { r, dir } = fresh();
  assert.throws(() => r.add(v('0', 'Food', '2026-11-26')), { code: 'AMOUNT_NOT_POSITIVE', message: 'The amount must be more than 0' });
  assert.equal(errorCode(() => r.add(v('5', '', '2026-11-26'))), 'CAT_EMPTY');
  assert.equal(fs.existsSync(path.join(dir, 'expenses.json')), false);
});

test('forMonth: only the month, newest on top, within one day the last added is higher', () => {
  const { r, shift } = fresh();
  r.add(v('1', 'Food', '2026-11-05'));
  shift(1); r.add(v('2', 'Food', '2026-11-20'));
  shift(1); r.add(v('3', 'Food', '2026-10-31'));
  shift(1); r.add(v('4', 'Food', '2026-11-20'));
  shift(1); r.add(v('5', 'Food', '2026-12-01'));
  assert.deepEqual(r.forMonth('2026-11').map((x) => x.amount), [400, 200, 100]);
  assert.deepEqual(r.forMonth('2026-10').map((x) => x.amount), [300]);
  assert.deepEqual(r.forMonth('2025-11'), []);
  assert.deepEqual(fresh().r.forMonth('2026-11'), [], 'no file — an empty month');
});

test('all: by date ascending', () => {
  const { r, shift } = fresh();
  r.add(v('1', 'Food', '2026-11-05'));
  shift(1); r.add(v('2', 'Food', '2026-10-01'));
  shift(1); r.add(v('3', 'Food', '2026-11-05'));
  assert.deepEqual(r.all().map((x) => x.amount), [200, 100, 300]);
});

test('remove and undo; the second deletion makes the first final', () => {
  const { r, shift } = fresh();
  const a = r.add(v('1', 'Food', '2026-11-05'));
  const b = r.add(v('2', 'Home', '2026-11-06'));
  const c = r.add(v('3', 'Home', '2026-11-07'));
  assert.deepEqual(r.remove(a.id), a);
  assert.deepEqual(r.forMonth('2026-11').map((x) => x.id), [c.id, b.id]);
  shift(3);
  assert.deepEqual(r.undo(), a);
  assert.deepEqual(r.forMonth('2026-11').map((x) => x.id), [c.id, b.id, a.id], 'came back to its place');
  assert.equal(errorCode(() => r.undo()), 'NO_UNDO', 'nothing to undo a second time');
  r.remove(a.id);
  r.remove(b.id);
  assert.deepEqual(r.undo(), b, 'only the last one is undone');
  assert.equal(errorCode(() => r.undo()), 'NO_UNDO');
  assert.deepEqual(r.forMonth('2026-11').map((x) => x.id), [c.id, b.id], 'the first deletion is final');
  assert.equal(errorCode(() => r.remove('no-such-id')), 'NOT_FOUND');
  assert.equal(errorCode(() => fresh().r.undo()), 'NO_UNDO', 'nothing was deleted');
});

test('undo later than 12 seconds → NO_UNDO', () => {
  const { r, shift } = fresh();
  const a = r.add(v('1', 'Food', '2026-11-05'));
  r.remove(a.id);
  shift(12);
  assert.deepEqual(r.undo(), a, 'exactly 12 seconds — still possible');
  r.remove(a.id);
  shift(12.5);
  assert.equal(errorCode(() => r.undo()), 'NO_UNDO');
  const { r: r2, shift: shift2 } = fresh({ undoSeconds: 1 });
  r2.remove(r2.add(v('1', 'Food', '2026-11-05')).id);
  shift2(2);
  assert.equal(errorCode(() => r2.undo()), 'NO_UNDO', 'the time limit is set from outside');
});

test('a category is written as it already occurred (and as a starter one)', () => {
  const { r } = fresh();
  assert.equal(r.add(v('1', 'food', '2026-11-05')).category, 'Food', 'a starter one');
  assert.equal(r.add(v('1', 'Cafe', '2026-11-05')).category, 'Cafe');
  assert.equal(r.add(v('1', '  cafe ', '2026-11-05')).category, 'Cafe', 'your own, already seen');
});

test('a broken file → FILE_BROKEN, the file is not touched', () => {
  const { r, dir } = fresh();
  const a = r.add(v('1', 'Food', '2026-11-05'));
  r.remove(a.id);
  fs.writeFileSync(path.join(dir, 'expenses.json'), '{corrupted');
  assert.equal(r.state(), 'broken');
  for (const fn of [() => r.add(v('1', 'Food', '2026-11-05')), () => r.forMonth('2026-11'), () => r.all(), () => r.remove('x'), () => r.undo()])
    assert.equal(errorCode(fn), 'FILE_BROKEN');
  assert.equal(fs.readFileSync(path.join(dir, 'expenses.json'), 'utf8'), '{corrupted');
});

test('restart: new expenses on the same folder see everything (M-7)', () => {
  const { r, dir } = fresh();
  r.add(v('1', 'Food', '2026-11-05'));
  r.add(v('2', 'Home', '2026-11-06'));
  assert.equal(createExpenses({ dir }).all().length, 2);
});
