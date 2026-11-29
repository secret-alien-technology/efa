// Test of cell U2.2 Data file — by the "in"/"out" fields of the header of src/store.js.
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';

const dirs = [];
function newDir() {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'expenses-u22-'));
  dirs.push(p);
  return p;
}
afterEach(() => {
  mock.restoreAll();
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

const R1 = { id: 'a1', amount: 35050, category: 'Food', date: '2026-11-26', note: 'lunch', created: '2026-11-26T07:05:03.000Z' };
const R2 = { id: 'b2', amount: 60000, category: 'Transport', date: '2026-11-25', note: '', created: '2026-11-25T10:00:00.000Z' };

test('no file → missing; written → ok with the same expenses', () => {
  const dir = path.join(newDir(), 'data');
  const h = createStore({ dir });
  assert.equal(h.path, path.join(dir, 'expenses.json'));
  assert.deepEqual(h.read(), { state: 'missing', expenses: [] });
  h.write([R1, R2]);
  assert.ok(fs.existsSync(h.path), 'created the folder and the file itself');
  assert.deepEqual(h.read(), { state: 'ok', expenses: [R1, R2] });
  assert.deepEqual(JSON.parse(fs.readFileSync(h.path, 'utf8')), { version: 1, expenses: [R1, R2] }, 'the file shape from the header');
  h.write([]);
  assert.deepEqual(h.read(), { state: 'ok', expenses: [] }, 'an empty list is a readable file too');
});

test('a second store on the same folder sees what was written (restart)', () => {
  const dir = newDir();
  createStore({ dir }).write([R1]);
  assert.deepEqual(createStore({ dir }).read().expenses, [R1]);
});

test('writing through a temporary file and a rename', () => {
  const dir = newDir();
  const h = createStore({ dir });
  h.write([R1]);
  const rename = mock.method(fs, 'renameSync');
  h.write([R1, R2]);
  assert.equal(rename.mock.callCount(), 1);
  const [from, to] = rename.mock.calls[0].arguments;
  assert.equal(to, h.path);
  assert.equal(path.dirname(from), dir, 'the temporary file is in the same folder — the rename does not go to another disk');
  assert.notEqual(from, h.path);
  assert.deepEqual(fs.readdirSync(dir), ['expenses.json'], 'no temporary files are left');
});

test('rename failure: the old file is whole, the temporary one is removed', () => {
  const dir = newDir();
  const h = createStore({ dir });
  h.write([R1]);
  const before = fs.readFileSync(h.path, 'utf8');
  mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('busy'), { code: 'EPERM' }); });
  assert.throws(() => h.write([R1, R2]), { code: 'EPERM' });
  mock.restoreAll();
  assert.equal(fs.readFileSync(h.path, 'utf8'), before);
  assert.deepEqual(fs.readdirSync(dir), ['expenses.json']);
});

test('not JSON or the wrong shape → broken with a reason, the file is not touched', () => {
  const bad = [
    '', '{"expenses":[', 'null', '[]', '{"version":1}', '{"expenses":{}}',
    JSON.stringify({ version: 1, expenses: [{ ...R1, id: '' }] }),
    JSON.stringify({ version: 1, expenses: [{ ...R1, id: undefined }] }),
    JSON.stringify({ version: 1, expenses: [{ ...R1, amount: 1.5 }] }),
    JSON.stringify({ version: 1, expenses: [{ ...R1, amount: 0 }] }),
    JSON.stringify({ version: 1, expenses: [{ ...R1, amount: '100' }] }),
    JSON.stringify({ version: 1, expenses: [{ ...R1, date: '2026-02-30' }] }),
    JSON.stringify({ version: 1, expenses: [{ ...R1, category: '' }] }),
    JSON.stringify({ version: 1, expenses: [null] }),
  ];
  for (const text of bad) {
    const dir = newDir();
    const h = createStore({ dir });
    fs.writeFileSync(h.path, text);
    const r = h.read();
    assert.equal(r.state, 'broken', text);
    assert.equal(typeof r.reason, 'string');
    assert.ok(r.reason.length > 0);
    assert.equal(fs.readFileSync(h.path, 'utf8'), text, 'the file is not touched');
  }
});

test('a UTF-8 mark at the start (saved in Notepad) — the file is read', () => {
  const dir = newDir();
  const h = createStore({ dir });
  fs.writeFileSync(h.path, '﻿' + JSON.stringify({ version: 1, expenses: [R1] }));
  assert.deepEqual(h.read(), { state: 'ok', expenses: [R1] });
});

test('write on a broken file → FILE_BROKEN, the file is not touched', () => {
  const dir = newDir();
  const h = createStore({ dir });
  fs.writeFileSync(h.path, '{corrupted');
  assert.throws(() => h.write([R1]), { code: 'FILE_BROKEN' });
  assert.equal(fs.readFileSync(h.path, 'utf8'), '{corrupted');
});

test('setAsideBroken renames, does not delete', () => {
  const dir = newDir();
  const h = createStore({ dir });
  fs.writeFileSync(h.path, '{corrupted');
  const name = h.setAsideBroken(new Date(2026, 10, 26, 14, 5, 3));
  assert.equal(name, 'expenses.broken-2026-11-26-140503.json');
  assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), '{corrupted');
  assert.equal(fs.existsSync(h.path), false);
  assert.equal(h.read().state, 'missing');
  fs.writeFileSync(h.path, '{again');
  const second = h.setAsideBroken(new Date(2026, 10, 26, 14, 5, 3));
  assert.equal(second, 'expenses.broken-2026-11-26-140503-2.json', 'in the same second — does not overwrite the first');
  assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), '{corrupted');
  assert.equal(h.setAsideBroken(new Date()), null, 'there is no file — nothing to set aside');
});
