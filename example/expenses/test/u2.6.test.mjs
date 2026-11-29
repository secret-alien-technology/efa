// Test of cell U2.6 Backups — by the "in"/"out" fields of the header of src/backups.js.
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBackups } from '../src/backups.js';

const dirs = [];
afterEach(() => {
  mock.timers.reset();
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

const R = (id) => ({ id, amount: 100, category: 'Food', date: '2026-11-26', note: '', created: '2026-11-26T05:00:00.000Z' });
const fileText = (...id) => JSON.stringify({ version: 1, expenses: id.map(R) });

// The data folder with a file and a clock that the test moves (local time).
function fresh({ file = fileText('a'), keep } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expenses-u26-'));
  dirs.push(dir);
  if (file !== null) fs.writeFileSync(path.join(dir, 'expenses.json'), file);
  const clock = { t: new Date(2026, 10, 26, 9, 30, 0) };
  const k = createBackups({ dir, now: () => new Date(clock.t), ...(keep ? { keep } : {}) });
  const backupDir = path.join(dir, 'backups');
  return { k, dir, backupDir, clock, day: (d, h = 9, m = 30) => { clock.t = new Date(2026, 10, d, h, m, 0); } };
}

test('one backup a day, only from a readable file', () => {
  const { k, dir, backupDir, day } = fresh();
  assert.deepEqual(k.makeToday(), { made: true, name: 'expenses-2026-11-26.json' });
  assert.equal(fs.readFileSync(path.join(backupDir, 'expenses-2026-11-26.json'), 'utf8'), fileText('a'), 'the backup is the same file');
  fs.writeFileSync(path.join(dir, 'expenses.json'), fileText('a', 'b'));
  day(26, 18, 0);
  assert.deepEqual(k.makeToday(), { made: false, name: 'expenses-2026-11-26.json' }, 'on the same day it does not make a second');
  assert.equal(fs.readFileSync(path.join(backupDir, 'expenses-2026-11-26.json'), 'utf8'), fileText('a'));
  day(27);
  assert.equal(k.makeToday().made, true, 'the next day — a new one');
  fs.writeFileSync(path.join(dir, 'expenses.json'), '{corrupted');
  day(28);
  assert.equal(k.makeToday().made, false, 'a broken file is not copied');
  assert.deepEqual(fs.readdirSync(backupDir).sort(), ['expenses-2026-11-26.json', 'expenses-2026-11-27.json']);
  assert.equal(fresh({ file: null }).k.makeToday().made, false, 'there is no file — nothing to copy');
});

test('no more than 30 are kept, other files are not touched, the data file is not touched', () => {
  const { k, dir, backupDir } = fresh();
  fs.mkdirSync(backupDir);
  for (let d = 1; d <= 30; d++) fs.writeFileSync(path.join(backupDir, `expenses-2026-10-${String(d).padStart(2, '0')}.json`), fileText('s'));
  fs.writeFileSync(path.join(backupDir, 'my-note.txt'), 'do not touch');
  fs.writeFileSync(path.join(backupDir, 'expenses-old.json'), 'do not touch');
  fs.writeFileSync(path.join(backupDir, 'expenses-2020-01-01.json.bak'), 'do not touch');
  k.makeToday();
  const own = fs.readdirSync(backupDir).filter((f) => /^expenses-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  assert.equal(own.length, 30);
  assert.equal(own[0], 'expenses-2026-10-02.json', 'the oldest one is deleted');
  assert.equal(own.at(-1), 'expenses-2026-11-26.json');
  for (const f of ['my-note.txt', 'expenses-old.json', 'expenses-2020-01-01.json.bak']) assert.ok(fs.existsSync(path.join(backupDir, f)), f);
  assert.equal(fs.readFileSync(path.join(dir, 'expenses.json'), 'utf8'), fileText('a'));
  const { k: k3, backupDir: kp3, day } = fresh({ keep: 3 });
  for (const d of [20, 21, 22, 23, 24]) { day(d); k3.makeToday(); }
  assert.deepEqual(fs.readdirSync(kp3).sort(), ['expenses-2026-11-22.json', 'expenses-2026-11-23.json', 'expenses-2026-11-24.json'], 'keep is set from outside');
});

test('list and summary: the number, the oldest, the latest with the time', () => {
  const { k, day } = fresh();
  assert.deepEqual(k.list(), []);
  assert.deepEqual(k.summary(), { count: 0, oldest: null, latest: null });
  day(24, 8, 5); k.makeToday();
  day(26, 14, 5); k.makeToday();
  const s = k.list();
  assert.deepEqual(s.map((x) => [x.name, x.date]), [['expenses-2026-11-26.json', '2026-11-26'], ['expenses-2026-11-24.json', '2026-11-24']]);
  assert.ok(s[0].time instanceof Date);
  assert.deepEqual(k.summary(), { count: 2, oldest: '2026-11-24', latest: { date: '2026-11-26', time: '14:05' } });
});

test('restore: the broken one is set aside, the backup became the file; no backups → NO_BACKUPS', () => {
  const { k, dir, backupDir, day } = fresh();
  day(25); k.makeToday();
  fs.writeFileSync(path.join(dir, 'expenses.json'), fileText('a', 'b'));
  day(26, 14, 5); k.makeToday();
  fs.writeFileSync(path.join(dir, 'expenses.json'), '{corrupted');
  day(26, 15, 7);
  const v = k.restore();
  assert.deepEqual(v, { from: 'expenses-2026-11-26.json', setAside: 'expenses.broken-2026-11-26-150700.json' });
  assert.equal(fs.readFileSync(path.join(dir, 'expenses.json'), 'utf8'), fileText('a', 'b'), 'the freshest backup became the file');
  assert.equal(fs.readFileSync(path.join(dir, v.setAside), 'utf8'), '{corrupted', 'the corrupted one lies next to it');
  assert.equal(fs.readdirSync(backupDir).length, 2, 'the backups stayed');

  const { k: k2, dir: d2 } = fresh({ file: '{corrupted' });
  assert.throws(() => k2.restore(), { code: 'NO_BACKUPS' });
  assert.equal(fs.readFileSync(path.join(d2, 'expenses.json'), 'utf8'), '{corrupted', 'without backups the file is not touched');
});

test('restore on a readable file → FILE_READABLE, the file is not touched; no file — the backup is simply put in place', () => {
  const { k, dir } = fresh();
  k.makeToday();
  fs.writeFileSync(path.join(dir, 'expenses.json'), fileText('a', 'b', 'c'));
  assert.throws(() => k.restore(), { code: 'FILE_READABLE' });
  assert.equal(fs.readFileSync(path.join(dir, 'expenses.json'), 'utf8'), fileText('a', 'b', 'c'));
  fs.rmSync(path.join(dir, 'expenses.json'));
  assert.deepEqual(k.restore(), { from: 'expenses-2026-11-26.json', setAside: null });
  assert.equal(fs.readFileSync(path.join(dir, 'expenses.json'), 'utf8'), fileText('a'));
});

test('start: a backup at once and a check every hour; stop stops it', () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { k, backupDir, day } = fresh();
  k.start();
  assert.deepEqual(fs.readdirSync(backupDir), ['expenses-2026-11-26.json'], 'at once');
  day(27, 0, 10);
  mock.timers.tick(60 * 60 * 1000);
  assert.equal(fs.readdirSync(backupDir).length, 2, 'an hour later — the backup of the new day');
  k.stop();
  day(28);
  mock.timers.tick(3 * 60 * 60 * 1000);
  assert.equal(fs.readdirSync(backupDir).length, 2, 'after stop no backups were added');
});
