/* @cell U2.6 Backups and restore
 * why:     M-10 restore from a backup, the corrupted file stays next to it; M-11 one backup a day, at most 30, the footer
 * in:      createBackups({dir, now: () => Date, keep = 30}); backups in dir/backups
 * out:     {makeToday() → {made: true|false, name} — a backup, only if the file is readable and there is none for today yet,
 *             then extra old backups beyond keep are deleted; no file or a broken one → {made: false, name: null};
 *          list() → [{name, date:'YYYY-MM-DD', time: Date}] newest first;
 *          summary() → {count, oldest:'YYYY-MM-DD'|null, latest:{date, time:'HH:MM'}|null};
 *          restore() → {from, setAside} — the broken file is set aside, the newest backup becomes the data file
 *             (no file → setAside: null); no backups → an exception with code NO_BACKUPS;
 *             the file is readable → an exception with code FILE_READABLE, nothing is touched;
 *          start() — a backup now and a check every hour; stop()}
 * links:   U2.2
 * test:    test/u2.6.test.mjs
 * decided: owner: 30 daily backups in data/backups; the program deletes only its own backups, never touches the data file
 *          agent: "its own backup" means only the name expenses-YYYY-MM-DD.json; other files in the backups folder are left alone
 *          agent: a backup only from a readable file — a corrupted file will not push out the good backups
 *          agent: the hourly timer does not keep the program alive — if the computer is never switched off, there is still a backup once a day
 *          agent: a backup's time is the time it was written (we set it ourselves), not the data file's time — so screen 2 "backup from <date, time>" is honest
 *          agent: a readable file is not replaced by a restore — a stray request will not swap fresh expenses for an old backup
 *          agent: backups and restores are written through a temporary file and a rename — there is no half-written backup
 */
import fs from 'node:fs';
import path from 'node:path';
import { createStore } from './store.js';

const OWN = /^expenses-(\d{4}-\d{2}-\d{2})\.json$/;
const HOUR = 60 * 60 * 1000;
const two = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

function codedError(code, text) {
  return Object.assign(new Error(text), { code });
}

export function createBackups({ dir, now = () => new Date(), keep = 30 }) {
  const store = createStore({ dir });
  const backupDir = path.join(dir, 'backups');
  let timer = null;

  // Write text to target through a temporary file; the file's time is when.
  function writeWhole(target, text, when) {
    const temp = `${target}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temp, text);
      fs.utimesSync(temp, when, when);
      fs.renameSync(temp, target);
    } catch (e) {
      fs.rmSync(temp, { force: true });
      throw e;
    }
  }

  function list() {
    let names;
    try {
      names = fs.readdirSync(backupDir);
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    const out = [];
    for (const name of names) {
      const m = OWN.exec(name);
      if (!m) continue;
      const st = fs.statSync(path.join(backupDir, name));
      if (st.isFile()) out.push({ name, date: m[1], time: st.mtime });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }

  function makeToday() {
    if (store.read().state !== 'ok') return { made: false, name: null };
    const nowDate = now();
    const name = `expenses-${localDate(nowDate)}.json`;
    if (fs.existsSync(path.join(backupDir, name))) return { made: false, name };
    fs.mkdirSync(backupDir, { recursive: true });
    writeWhole(path.join(backupDir, name), fs.readFileSync(store.path), nowDate);
    for (const extra of list().slice(keep)) fs.rmSync(path.join(backupDir, extra.name));
    return { made: true, name };
  }

  function summary() {
    const s = list();
    if (!s.length) return { count: 0, oldest: null, latest: null };
    const t = s[0].time;
    return { count: s.length, oldest: s.at(-1).date, latest: { date: s[0].date, time: `${two(t.getHours())}:${two(t.getMinutes())}` } };
  }

  function restore() {
    if (store.read().state === 'ok') throw codedError('FILE_READABLE', 'The data file is readable — no need to restore');
    const freshest = list()[0];
    if (!freshest) throw codedError('NO_BACKUPS', 'There are no backups — nothing to restore from');
    const text = fs.readFileSync(path.join(backupDir, freshest.name));
    const nowDate = now();
    const setAside = store.setAsideBroken(nowDate);
    writeWhole(store.path, text, nowDate);
    return { from: freshest.name, setAside };
  }

  function start() {
    const check = () => {
      try {
        makeToday();
      } catch (e) {
        console.error('Backup not made:', e.message);
      }
    };
    check();
    if (!timer) {
      timer = setInterval(check, HOUR);
      timer.unref?.();
    }
  }

  function stop() {
    clearInterval(timer);
    timer = null;
  }

  return { makeToday, list, summary, restore, start, stop };
}
