/* @cell U3.2 Page behaviour
 * why:     M-1 opened — the current month; M-2 add; M-3 an error under the form; M-4 list; M-5 report and the month arrows;
 *          M-6 "Export CSV" is visible; M-9 "×" and "Undo" for 10 seconds; M-10 the "The file can't be read" screen and restore;
 *          M-11 footer with backups
 * in:      start({document, fetch, setTimeout, clearTimeout, today: () => 'YYYY-MM-DD'}) — everything from outside, so it can be tested in node;
 *          the U3 markup by id; the U2 paths: GET /api/state, GET /api/month?m=, POST /api/expenses, DELETE /api/expenses/<id>,
 *          POST /api/undo, POST /api/restore
 * out:     the page is filled: the date is today, the month, list, report, frequent, footer; on screen 1 "Export CSV" #export is visible;
 *          "Add"/Enter → the expense is in the list, "Amount" and "Note" are cleared, category and date stay, the cursor is in "Amount";
 *          while the request runs "Add" is inactive; an error → text under the form, the cursor in the field with the error, what was typed is not erased;
 *          a frequent-category button → typed into the field and marked aria-pressed (your own in the field — the mark is off);
 *          ‹ › → another month; a date from another month → switch to it; an answer for an old month after a new one is not drawn;
 *          "×" → the expense is gone, the toast "Deleted: …" and "Undo · 10" counts down to 1 and hides; a new "×" — the count starts over;
 *          "Undo" → the expense is back, the page is on its month; file 'broken' (or 409 on any action) → screen 2
 *          (without "Export CSV"): there is a backup — "Restore from backup dd.mm.yyyy, HH:MM", none — "No backups";
 *          "Restore" → screen 1 and the toast "Restored from backup dd.mm.yyyy, HH:MM" for 10 seconds without "Undo";
 *          the server does not answer → "No connection to the program…" (with the form — under the form, otherwise — a toast without "Undo")
 * links:   U3.3, U3.4
 * test:    test/u3.2.test.mjs
 * decided: agent: after every action the page takes the state and the month from the server again — the list, report, frequent and footer
 *             always match the file
 *          agent: in the browser start is called by itself, in tests — with a fake document
 *          agent: the mark on the frequent ones is changed in place, the buttons are not recreated — keyboard focus is not lost
 *          agent: the toast also serves for messages ("Restored…", "No connection…") — one place at the bottom, the "Undo" button is then hidden
 */
import { listHtml, reportHtml, chipsHtml, footerText, toastText } from './view.js';
import { monthName, monthLower, adjacentMonth, monthOfDate, fullDate } from './format.js';

const SECONDS = 10;
const NO_CONNECTION = 'No connection to the program — is it running? Check the window where you started it';
const ERROR_FIELD = { AMOUNT: 'amount', CAT: 'category', DATE: 'date', NOTE: 'note' };

export function start({ document, fetch, setTimeout, clearTimeout, today }) {
  const el = {};
  for (const id of ['export', 'screen-main', 'form', 'amount', 'date', 'category', 'chips', 'note', 'add',
    'error', 'prev', 'month', 'next', 'list', 'report-title', 'report-rows', 'screen-broken', 'has-backup',
    'restore', 'backup-when', 'no-backup', 'footer', 'toast', 'toast-text', 'undo']) {
    el[id] = document.getElementById(id);
  }

  let month = monthOfDate(today());
  let serial = 0;
  let tick = null;
  let left = 0;

  // A request to U2: {status, body}; no connection — an exception.
  async function request(route, { method = 'GET', body } = {}) {
    const opts = { method };
    if (body !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
    const r = await fetch(route, opts);
    const type = r.headers.get('content-type') || '';
    return { status: r.status, body: type.includes('json') ? await r.json() : null };
  }
  const errorText = (answer) => answer.body?.text || "That didn't work — check the window where the program is running";

  function showScreen(broken) {
    el['screen-main'].hidden = broken;
    el['screen-broken'].hidden = !broken;
    el.export.hidden = broken;
  }

  async function load() {
    const { body } = await request('/api/state');
    el.footer.textContent = footerText(body.backups);
    if (body.file === 'broken') {
      serial += 1; // an answer for the month, if it is still on its way, is no longer needed
      showScreen(true);
      const latest = body.backups.latest;
      el['has-backup'].hidden = !latest;
      el['no-backup'].hidden = Boolean(latest);
      el['backup-when'].textContent = latest ? `${fullDate(latest.date)}, ${latest.time}` : '';
      return;
    }
    showScreen(false);
    await showMonth();
  }

  async function showMonth() {
    const mine = ++serial;
    const m = month;
    el.month.textContent = monthName(m);
    el['report-title'].textContent = `Report for ${monthLower(m)}`;
    const answer = await request(`/api/month?m=${m}`);
    if (mine !== serial) return;
    if (answer.status === 409) return load();
    if (answer.status !== 200) return notify(errorText(answer));
    el.list.innerHTML = listHtml(answer.body.expenses, m);
    el['report-rows'].innerHTML = reportHtml(answer.body.report);
    const shift = el.chips.scrollLeft;
    el.chips.innerHTML = chipsHtml(answer.body.categories, el.category.value);
    el.chips.scrollLeft = shift;
  }

  function markChips() {
    const key = el.category.value.trim().toLowerCase();
    for (const b of el.chips.querySelectorAll('.chip')) {
      b.setAttribute('aria-pressed', String(key !== '' && b.textContent.toLowerCase() === key));
    }
  }

  // The toast: undo of a deletion with a counter, or a message without "Undo".
  function stopTick() {
    if (tick !== null) clearTimeout(tick);
    tick = null;
  }
  function hideToast() {
    stopTick();
    el.toast.hidden = true;
  }
  function showUndo(expense) {
    stopTick();
    left = SECONDS;
    el['toast-text'].textContent = toastText(expense);
    el.undo.textContent = `Undo · ${left}`;
    el.undo.disabled = false;
    el.undo.hidden = false;
    el.toast.hidden = false;
    const step = () => {
      left -= 1;
      if (left <= 0) return hideToast();
      el.undo.textContent = `Undo · ${left}`;
      tick = setTimeout(step, 1000);
    };
    tick = setTimeout(step, 1000);
  }
  function notify(text) {
    stopTick();
    el['toast-text'].textContent = text;
    el.undo.hidden = true;
    el.toast.hidden = false;
    tick = setTimeout(hideToast, SECONDS * 1000);
  }

  function showError(text, code) {
    el.error.textContent = text;
    el.error.hidden = false;
    const field = ERROR_FIELD[String(code).split('_')[0]];
    if (field) el[field].focus();
  }

  // A handler: no connection — a message in the toast.
  const safely = (fn) => (e) => { fn(e).catch(() => notify(NO_CONNECTION)); };

  el.form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (el.add.disabled) return;
    el.add.disabled = true;
    (async () => {
      const expense = { amount: el.amount.value, category: el.category.value, date: el.date.value, note: el.note.value };
      let answer;
      try {
        answer = await request('/api/expenses', { method: 'POST', body: expense });
      } catch {
        showError(NO_CONNECTION);
        return;
      } finally {
        el.add.disabled = false;
      }
      if (answer.status === 201) {
        el.error.hidden = true;
        el.amount.value = '';
        el.note.value = '';
        el.amount.focus();
        month = monthOfDate(answer.body.expense.date);
        await load();
      } else if (answer.status === 409) {
        el.error.hidden = true;
        await load();
      } else {
        showError(errorText(answer), answer.body?.error);
      }
    })().catch(() => notify(NO_CONNECTION));
  });

  el.chips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    el.category.value = chip.textContent;
    markChips();
  });
  el.category.addEventListener('input', markChips);

  const flip = (step) => safely(async () => {
    month = adjacentMonth(month, step);
    await showMonth();
  });
  el.prev.addEventListener('click', flip(-1));
  el.next.addEventListener('click', flip(1));

  el.list.addEventListener('click', safely(async (e) => {
    const button = e.target.closest('.delete');
    if (!button) return;
    button.disabled = true;
    const answer = await request(`/api/expenses/${encodeURIComponent(button.getAttribute('data-id'))}`, { method: 'DELETE' });
    if (answer.status === 200) showUndo(answer.body.deleted);
    else if (answer.status !== 409) notify(errorText(answer));
    await load();
  }));

  el.undo.addEventListener('click', safely(async () => {
    if (el.undo.disabled) return;
    el.undo.disabled = true;
    stopTick();
    const answer = await request('/api/undo', { method: 'POST' });
    if (answer.status === 200) {
      hideToast();
      month = monthOfDate(answer.body.restored.date);
    } else if (answer.status === 409) {
      hideToast();
    } else {
      notify(errorText(answer));
    }
    await load();
  }));

  el.restore.addEventListener('click', safely(async () => {
    if (el.restore.disabled) return;
    el.restore.disabled = true;
    const when = el['backup-when'].textContent;
    try {
      const answer = await request('/api/restore', { method: 'POST' });
      await load();
      notify(answer.status === 200 ? `Restored from backup ${when}` : errorText(answer));
    } finally {
      el.restore.disabled = false;
    }
  }));

  el.date.value = today();
  load().catch(() => notify(NO_CONNECTION));
}

// Today by the computer's clock: 'YYYY-MM-DD'.
function localToday() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  start({
    document,
    fetch: window.fetch.bind(window),
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    today: localToday,
  });
}
