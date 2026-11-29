/* @cell U2.2 Data file
 * why:     M-7 restart — everything is in place; M-10 a corrupted file is not lost
 * in:      createStore({dir}); the file dir/expenses.json:
 *          {version:1, expenses:[{id, amount (kopecks), category, date:'YYYY-MM-DD', note, created: ISO time}]}
 * out:     {path; read() → {state:'ok', expenses} | {state:'missing', expenses:[]} | {state:'broken', reason};
 *          write(expenses) — through a temporary file and a rename, creates the folder itself; a failure throws, the old file stays intact;
 *          a broken file → an error with code FILE_BROKEN, the file is not touched;
 *          setAsideBroken(now: Date) → the name expenses.broken-YYYY-MM-DD-HHMMSS.json (the file is renamed, not deleted;
 *             within the same second — with "-2", "-3"…); no file → null}
 * links:   U2.1 (the same date check as the form)
 * test:    test/u2.2.test.mjs
 * decided: agent: "broken" means not JSON or the wrong shape (no expenses array, an expense without an id, amount not an integer > 0, a bad date, an empty category)
 *          agent: the file is read anew on every request — one owner, few expenses, and in return no drift from the disk
 *          agent: before the rename the data is flushed to disk (fsync) — a power cut mid-write leaves the old or the new file, not half
 *          agent: a UTF-8 mark at the start of the file is skipped — a file saved in Notepad stays readable
 */
import fs from 'node:fs';
import path from 'node:path';
import { dateExists } from './validate.js';

const FILE = 'expenses.json';
const two = (n) => String(n).padStart(2, '0');

function codedError(code, text) {
  return Object.assign(new Error(text), { code });
}

// The reason the shape is wrong, or null.
function whatIsWrong(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.expenses)) return 'no expenses list';
  for (const [i, e] of data.expenses.entries()) {
    const where = `expense #${i + 1}`;
    if (!e || typeof e !== 'object') return `${where}: not a record`;
    if (typeof e.id !== 'string' || e.id === '') return `${where}: no id`;
    if (!Number.isInteger(e.amount) || e.amount <= 0) return `${where}: amount is not a whole number of kopecks above 0`;
    if (typeof e.date !== 'string' || !dateExists(e.date)) return `${where}: bad date`;
    if (typeof e.category !== 'string' || e.category.trim() === '') return `${where}: no category`;
  }
  return null;
}

export function createStore({ dir }) {
  const filePath = path.join(dir, FILE);

  function read() {
    let text;
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return { state: 'missing', expenses: [] };
      return { state: 'broken', reason: `cannot be opened: ${e.code || e.message}` };
    }
    let data;
    try {
      data = JSON.parse(text.replace(/^﻿/, ''));
    } catch (e) {
      return { state: 'broken', reason: `not JSON: ${e.message}` };
    }
    const reason = whatIsWrong(data);
    if (reason) return { state: 'broken', reason };
    return { state: 'ok', expenses: data.expenses };
  }

  function write(expenses) {
    if (read().state === 'broken') throw codedError('FILE_BROKEN', "The data file can't be read — restore it from a backup first");
    fs.mkdirSync(dir, { recursive: true });
    const temp = path.join(dir, `${FILE}.${process.pid}.${Date.now()}.tmp`);
    try {
      const fd = fs.openSync(temp, 'w');
      try {
        fs.writeSync(fd, JSON.stringify({ version: 1, expenses }, null, 1));
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(temp, filePath);
    } catch (e) {
      fs.rmSync(temp, { force: true });
      throw e;
    }
  }

  function setAsideBroken(now) {
    if (!fs.existsSync(filePath)) return null;
    const d = now;
    const base = `expenses.broken-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-`
      + `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    let name = `${base}.json`;
    for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${base}-${n}.json`;
    fs.renameSync(filePath, path.join(dir, name));
    return name;
  }

  return { path: filePath, read, write, setAsideBroken };
}
