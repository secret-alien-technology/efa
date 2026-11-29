/* @cell U2 API: the /api/… paths
 * why:     M-2 add; M-3 input errors; M-4 the month's list; M-5 report; M-6 CSV; M-9 delete and undo;
 *          M-10 file unreadable and restore; M-11 footer with backups
 * in:      createApi({dir, now}) — dir: the data folder; now: () => Date (for tests);
 *          GET /api/state;
 *          GET /api/month?m=YYYY-MM;
 *          POST /api/expenses {amount:'350,50', category, date:'YYYY-MM-DD', note};
 *          DELETE /api/expenses/<id>; POST /api/undo; GET /api/csv; POST /api/restore
 * out:     {handle(req, res) → true if the path is /api or /api/… (the response is sent), otherwise false; stop()};
 *          JSON responses with Cache-Control: no-store; after add, delete and undo — the day's backup, if there is none yet;
 *          state → 200 {file:'ok'|'missing'|'broken', backups:{count, oldest:'YYYY-MM-DD'|null, latest:{date, time:'HH:MM'}|null}};
 *          month → 200 {month, expenses:[{id, amount (kopecks), category, date, note}] newest on top,
 *                  report:{rows:[{category, amount}], total}, categories:[frequent]};
 *          expenses POST → 201 {expense}; DELETE → 200 {deleted: expense}; undo → 200 {restored: expense};
 *          csv → 200 text/csv; charset=utf-8, attachment; filename="expenses-YYYY-MM-DD.csv";
 *          restore → 200 {from: backup name, setAside: name of the set-aside file | null};
 *          errors — JSON {error: CODE, text: in English}: 400 the U2.1 validation codes and BAD_REQUEST (not JSON, not an object,
 *          over 10 KB, a missing or bad month); 404 NOT_FOUND, NO_UNDO, NO_ROUTE (and a wrong method on a known path);
 *          409 FILE_BROKEN (while the file is unreadable, viewing, adding, deleting and exporting are blocked), NO_BACKUPS,
 *          FILE_READABLE (a readable file cannot be restored); 500 FAILURE — the write failed, the reason is in the server window
 * links:   U2.3, U2.4, U2.5, U2.6, U2.7
 * test:    test/u2.test.mjs
 * decided: agent: the request body is at most 10 KB — an expense is small, the excess is dropped (BAD_REQUEST)
 *          agent: the API starts the backups (at once and hourly) — the server only serves the page and the paths
 *          agent: after add, delete and undo the day's backup is checked too — on the first day the first backup
 *             appears with the first expense, not an hour later (the program may be closed sooner)
 *          agent: the page gets an expense without the created field — it is only needed for the order in the list
 *          agent: on a failure (disk full, no rights) the page gets a general text, the detail goes to the window where the server runs
 */
import { createExpenses } from './expenses.js';
import { buildReport } from './report.js';
import { toCsv, fileName } from './csv.js';
import { createBackups } from './backups.js';
import { frequent } from './categories.js';

const LIMIT = 10 * 1024;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const INPUT_CODES = ['AMOUNT_EMPTY', 'AMOUNT_NOT_NUMBER', 'AMOUNT_NOT_POSITIVE', 'CAT_EMPTY', 'CAT_TOO_LONG',
  'DATE_EMPTY', 'DATE_BAD', 'NOTE_TOO_LONG'];
const STATUS = {
  ...Object.fromEntries(INPUT_CODES.map((c) => [c, 400])),
  BAD_REQUEST: 400,
  NOT_FOUND: 404, NO_UNDO: 404, NO_ROUTE: 404,
  FILE_BROKEN: 409, NO_BACKUPS: 409, FILE_READABLE: 409,
};
const TEXT = {
  BAD_REQUEST: 'The request was not understood — refresh the page',
  NO_ROUTE: 'There is no such action',
  FAILURE: "Couldn't save — details are in the window where the program is running",
};

function codedError(code) {
  return Object.assign(new Error(TEXT[code]), { code });
}

const forPage = ({ id, amount, category, date, note }) => ({ id, amount, category, date, note });

function json(res, status, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}

// The request body as an object; over LIMIT, not JSON or not an object → BAD_REQUEST.
function readBody(req) {
  return new Promise((ok, fail) => {
    if (Number(req.headers['content-length']) > LIMIT) {
      req.resume();
      fail(codedError('BAD_REQUEST'));
      return;
    }
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > LIMIT) tooBig = true;
      else chunks.push(c);
    });
    req.on('error', fail);
    req.on('end', () => {
      if (tooBig) return fail(codedError('BAD_REQUEST'));
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
        ok(v);
      } catch {
        fail(codedError('BAD_REQUEST'));
      }
    });
  });
}

export function createApi({ dir, now = () => new Date() }) {
  const expenses = createExpenses({ dir, now });
  const backups = createBackups({ dir, now });
  backups.start();

  // The change is already written; the day's backup comes along, its failure does not spoil the response.
  function withBackup(result) {
    try {
      backups.makeToday();
    } catch (e) {
      console.error('Backup not made:', e.message);
    }
    return result;
  }

  async function reply(req, res, route, query) {
    const m = req.method;
    if (m === 'GET' && route === '/api/state') {
      return json(res, 200, { file: expenses.state(), backups: backups.summary() });
    }
    if (m === 'GET' && route === '/api/month') {
      const month = query.get('m') ?? '';
      if (!MONTH.test(month)) throw codedError('BAD_REQUEST');
      const list = expenses.forMonth(month);
      return json(res, 200, {
        month,
        expenses: list.map(forPage),
        report: buildReport(list),
        categories: frequent(expenses.all()),
      });
    }
    if (m === 'POST' && route === '/api/expenses') {
      const { amount, category, date, note } = await readBody(req);
      return json(res, 201, { expense: forPage(withBackup(expenses.add({ amount, category, date, note }))) });
    }
    if (m === 'DELETE' && route.startsWith('/api/expenses/')) {
      let id;
      try {
        id = decodeURIComponent(route.slice('/api/expenses/'.length));
      } catch {
        throw codedError('BAD_REQUEST');
      }
      return json(res, 200, { deleted: forPage(withBackup(expenses.remove(id))) });
    }
    if (m === 'POST' && route === '/api/undo') {
      return json(res, 200, { restored: forPage(withBackup(expenses.undo())) });
    }
    if (m === 'GET' && route === '/api/csv') {
      const text = toCsv(expenses.all());
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName(now())}"`,
        'Cache-Control': 'no-store',
      });
      return res.end(text);
    }
    if (m === 'POST' && route === '/api/restore') {
      return json(res, 200, backups.restore());
    }
    throw codedError('NO_ROUTE');
  }

  function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const route = url.pathname;
    if (route !== '/api' && !route.startsWith('/api/')) return false;
    reply(req, res, route, url.searchParams).catch((e) => {
      if (res.headersSent) return res.destroy();
      const status = STATUS[e.code];
      if (status) {
        // The body was not read to the end (too big) — close the connection after the response.
        const extra = req.readableEnded ? {} : { Connection: 'close' };
        return json(res, status, { error: e.code, text: e.message }, extra);
      }
      console.error('Failure while handling', req.method, route, '—', e);
      json(res, 500, { error: 'FAILURE', text: TEXT.FAILURE });
    });
    return true;
  }

  return { handle, stop: () => backups.stop() };
}
