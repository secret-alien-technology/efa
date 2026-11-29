// Test of cell U3.2 Behaviour — by the "in"/"out" fields of the header of public/app.js.
// The document, fetch and timers are fake: the page is checked in node without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../public/app.js';

const NB = String.fromCharCode(0xa0); // non-breaking space
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (z) => ENTITIES[z]);

// A fake element: the properties that U3.2 touches, and the buttons inside innerHTML (for the frequent and the "×").
function element(id, props = {}) {
  const listeners = {};
  let html = '';
  const el = {
    id, hidden: false, value: '', textContent: '', disabled: false, scrollLeft: 0, kids: [], attrs: {},
    ...props,
    get innerHTML() { return html; },
    set innerHTML(v) {
      html = v;
      // The buttons from the U3.3 pieces: attributes and text.
      el.kids = [...v.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(([, at, text]) => {
        const attrs = Object.fromEntries([...at.matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, k, z]) => [k, decode(z)]));
        return element(null, { attrs, textContent: decode(text), parent: el });
      });
    },
    getAttribute: (k) => el.attrs[k] ?? null,
    setAttribute: (k, z) => { el.attrs[k] = String(z); },
    closest: (sel) => (sel.startsWith('.') && (el.attrs.class || '').split(' ').includes(sel.slice(1)) ? el : null),
    querySelectorAll: (sel) => el.kids.filter((d) => d.closest(sel)),
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    focus: () => { doc.activeElement = el; },
    // An event as in a browser: the handlers of the element and (bubbling) of its parent.
    fire(type, extra = {}) {
      const e = { type, target: el, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
      for (const fn of listeners[type] || []) fn(e);
      if (el.parent) el.parent.fire(type, { target: el });
      return e;
    },
  };
  return el;
}

const IDS = ['export', 'screen-main', 'form', 'amount', 'date', 'category', 'chips', 'note', 'add', 'error',
  'prev', 'month', 'next', 'list', 'report', 'report-title', 'report-rows', 'screen-broken', 'has-backup', 'restore',
  'backup-when', 'no-backup', 'footer', 'toast', 'toast-text', 'undo'];
let doc;
// The U3 markup in its initial form: what is hidden in index.html is hidden.
function makeDocument() {
  doc = { activeElement: null, el: {} };
  for (const id of IDS) doc.el[id] = element(id);
  for (const id of ['export', 'screen-broken', 'no-backup', 'error', 'toast']) doc.el[id].hidden = true;
  doc.getElementById = (id) => doc.el[id] ?? null;
  return doc;
}

// A fake clock: setTimeout/clearTimeout and pass(ms).
function clock() {
  let t = 0;
  let n = 0;
  const queue = new Map();
  return {
    setTimeout: (fn, ms) => { queue.set(++n, { fn, when: t + ms }); return n; },
    clearTimeout: (k) => { queue.delete(k); },
    async pass(ms) {
      const end = t + ms;
      for (;;) {
        const [k, z] = [...queue].filter(([, z]) => z.when <= end).sort((a, b) => a[1].when - b[1].when)[0] || [];
        if (!k) break;
        queue.delete(k);
        t = z.when;
        z.fn();
        await settle();
      }
      t = end;
    },
    pending: () => queue.size,
  };
}

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };

// A fake server: the state as in U2, answers by paths, all requests are recorded.
function server({ file = 'ok', expenses = [], backups = { count: 0, oldest: null, latest: null } } = {}) {
  const s = { file, expenses: [...expenses], backups, requests: [], undo: null, addError: null, offline: false };
  const categories = ['Food', 'Transport', 'Home', 'Health', 'Entertainment', 'Other'];
  const answer = (status, body) => ({
    status, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null) },
    json: async () => body,
  });
  s.fetch = async (route, opts = {}) => {
    const method = opts.method || 'GET';
    s.requests.push({ method, route, body: opts.body ? JSON.parse(opts.body) : undefined });
    if (s.offline) throw new TypeError('Failed to fetch');
    if (route === '/api/state') return answer(200, { file: s.file, backups: s.backups });
    if (s.file === 'broken' && route !== '/api/restore') return answer(409, { error: 'FILE_BROKEN', text: "The file can't be read" });
    if (route.startsWith('/api/month?m=')) {
      const m = route.slice(-7);
      const list = s.expenses.filter((r) => r.date.startsWith(m)).sort((a, b) => b.date.localeCompare(a.date));
      const total = list.reduce((x, r) => x + r.amount, 0);
      const rows = [...new Set(list.map((r) => r.category))]
        .map((k) => ({ category: k, amount: list.filter((r) => r.category === k).reduce((x, r) => x + r.amount, 0) }))
        .sort((a, b) => b.amount - a.amount);
      return answer(200, { month: m, expenses: list, report: { rows, total }, categories });
    }
    if (method === 'POST' && route === '/api/expenses') {
      if (s.addError) return answer(400, s.addError);
      const t = JSON.parse(opts.body);
      const r = { id: 'id' + (s.expenses.length + 1), amount: Math.round(Number(t.amount.replace(',', '.')) * 100), category: t.category, date: t.date, note: t.note };
      s.expenses.push(r);
      return answer(201, { expense: r });
    }
    if (method === 'DELETE' && route.startsWith('/api/expenses/')) {
      const id = decodeURIComponent(route.slice('/api/expenses/'.length));
      const r = s.expenses.find((x) => x.id === id);
      if (!r) return answer(404, { error: 'NOT_FOUND', text: 'No such expense' });
      s.expenses = s.expenses.filter((x) => x !== r);
      s.undo = r;
      return answer(200, { deleted: r });
    }
    if (method === 'POST' && route === '/api/undo') {
      if (!s.undo) return answer(404, { error: 'NO_UNDO', text: 'Nothing to undo' });
      s.expenses.push(s.undo);
      const r = s.undo;
      s.undo = null;
      return answer(200, { restored: r });
    }
    if (method === 'POST' && route === '/api/restore') {
      if (!s.backups.count) return answer(409, { error: 'NO_BACKUPS', text: 'There are no backups' });
      s.file = 'ok';
      return answer(200, { from: 'expenses-2026-11-26.json', setAside: 'expenses.broken-2026-11-26-101500.json' });
    }
    return answer(404, { error: 'NO_ROUTE', text: 'No such action' });
  };
  return s;
}

const NOVEMBER = [
  { id: 'a', amount: 35050, category: 'Food', date: '2026-11-26', note: 'lunch' },
  { id: 'b', amount: 900000, category: 'Home', date: '2026-11-01', note: 'rent' },
  { id: 'c', amount: 60000, category: 'Transport', date: '2026-10-30', note: '' },
];
const BACKUPS = { count: 3, oldest: '2026-11-24', latest: { date: '2026-11-26', time: '09:14' } };

async function open(setup) {
  const s = server(setup);
  const d = makeDocument();
  const c = clock();
  start({ document: d, fetch: s.fetch, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, today: () => '2026-11-26' });
  await settle();
  return { s, d, c, el: d.el };
}

const deleteButton = (el, id) => el.list.kids.find((b) => b.getAttribute('data-id') === id);
const chip = (el, name) => el.chips.kids.find((b) => b.textContent === name);

test('opened → the current month, the list, the report, the frequent, the footer; "Export CSV" is visible on screen 1', async () => {
  const { el, s } = await open({ expenses: NOVEMBER, backups: BACKUPS });
  assert.deepEqual(s.requests.map((z) => z.route), ['/api/state', '/api/month?m=2026-11']);
  assert.equal(el.date.value, '2026-11-26', 'the date is today');
  assert.equal(el['screen-main'].hidden, false);
  assert.equal(el['screen-broken'].hidden, true);
  assert.equal(el.export.hidden, false);
  assert.equal(el.month.textContent, 'November 2026');
  assert.equal(el['report-title'].textContent, 'Report for november 2026');
  assert.deepEqual(el.list.kids.map((b) => b.getAttribute('data-id')), ['a', 'b'], 'only November, the newest on top');
  assert.match(el['report-rows'].innerHTML, new RegExp(`Total</span><span>9${NB}350,50${NB}₽`));
  assert.deepEqual(el.chips.kids.map((b) => b.textContent), ['Food', 'Transport', 'Home', 'Health', 'Entertainment', 'Other']);
  assert.equal(el.footer.textContent, 'backups: 3, oldest: 24.11.2026');
});

test('the first start: an empty month and "no backups yet"', async () => {
  const { el } = await open();
  assert.equal(el.list.innerHTML, '<p class="empty">No expenses for november 2026</p>');
  assert.match(el['report-rows'].innerHTML, /Total/);
  assert.equal(el.footer.textContent, 'no backups yet');
});

test('a frequent category → typed into the field and marked; your own in the field — the mark is off', async () => {
  const { el } = await open();
  chip(el, 'Home').fire('click');
  assert.equal(el.category.value, 'Home');
  assert.deepEqual(el.chips.kids.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent), ['Home']);
  const homeButton = chip(el, 'Home');
  el.category.value = 'Gifts';
  el.category.fire('input');
  assert.equal(el.chips.kids.filter((b) => b.getAttribute('aria-pressed') === 'true').length, 0);
  assert.equal(chip(el, 'Home'), homeButton, 'the buttons are not recreated — keyboard focus is not lost');
  el.category.value = 'food';
  el.category.fire('input');
  assert.equal(chip(el, 'Food').getAttribute('aria-pressed'), 'true');
});

test('"Add" → POST, the expense is in the list; "Amount" and "Note" are cleared, category and date stay, the cursor is in "Amount"', async () => {
  const { el, s } = await open({ backups: BACKUPS });
  el.amount.value = '350,50';
  chip(el, 'Food').fire('click');
  el.note.value = 'lunch';
  const e = el.form.fire('submit');
  assert.equal(e.defaultPrevented, true, 'the page is not reloaded');
  assert.equal(el.add.disabled, true, 'while the request runs "Add" is inactive — a double click will not add twice');
  await settle();
  assert.deepEqual(s.requests.find((z) => z.method === 'POST').body, { amount: '350,50', category: 'Food', date: '2026-11-26', note: 'lunch' });
  assert.equal(el.add.disabled, false);
  assert.equal(el.amount.value, '');
  assert.equal(el.note.value, '');
  assert.equal(el.category.value, 'Food');
  assert.equal(el.date.value, '2026-11-26');
  assert.equal(doc.activeElement, el.amount);
  assert.equal(el.error.hidden, true);
  assert.deepEqual(el.list.kids.map((b) => b.getAttribute('data-id')), ['id1']);
  assert.match(el['report-rows'].innerHTML, new RegExp(`Food</span><span>350,50${NB}₽`));
  assert.deepEqual(s.requests.slice(-2).map((z) => z.route), ['/api/state', '/api/month?m=2026-11'], 'the footer and the month again');
});

test('an error → text under the form, the cursor in the field with the error; the next good input removes it', async () => {
  const { el, s } = await open();
  s.addError = { error: 'CAT_EMPTY', text: 'Choose or type a category' };
  el.amount.value = '100';
  el.form.fire('submit');
  await settle();
  assert.equal(el.error.hidden, false);
  assert.equal(el.error.textContent, 'Choose or type a category');
  assert.equal(el.amount.value, '100', 'what was typed is not erased');
  assert.equal(doc.activeElement, el.category);
  s.addError = null;
  el.category.value = 'Food';
  el.form.fire('submit');
  await settle();
  assert.equal(el.error.hidden, true);
});

test('the month arrows; a date from another month → switch to it', async () => {
  const { el, s } = await open({ expenses: NOVEMBER });
  el.prev.fire('click');
  await settle();
  assert.equal(el.month.textContent, 'October 2026');
  assert.equal(el['report-title'].textContent, 'Report for october 2026');
  assert.deepEqual(el.list.kids.map((b) => b.getAttribute('data-id')), ['c']);
  el.next.fire('click');
  el.next.fire('click');
  await settle();
  assert.equal(el.month.textContent, 'December 2026');
  assert.match(el.list.innerHTML, /No expenses for december 2026/);
  el.amount.value = '500';
  el.category.value = 'Food';
  el.date.value = '2027-01-03';
  el.form.fire('submit');
  await settle();
  assert.equal(el.month.textContent, 'January 2027');
  assert.equal(s.requests.at(-1).route, '/api/month?m=2027-01');
  assert.equal(el.list.kids.length, 1);
});

test('an answer for an old month that came later than the new one does not redraw the screen', async () => {
  const s = server({ expenses: NOVEMBER });
  const d = makeDocument();
  const c = clock();
  const held = [];
  const fetch = (route, o) => (route === '/api/month?m=2026-10'
    ? new Promise((ok) => held.push(() => ok(s.fetch(route, o))))
    : s.fetch(route, o));
  start({ document: d, fetch, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, today: () => '2026-11-26' });
  await settle();
  d.el.prev.fire('click');
  d.el.next.fire('click');
  await settle();
  held.forEach((f) => f());
  await settle();
  assert.equal(d.el.month.textContent, 'November 2026');
  assert.deepEqual(d.el.list.kids.map((b) => b.getAttribute('data-id')), ['a', 'b']);
});

test('"×" → the expense is gone, the toast "Undo · 10" counts down to 0 and hides', async () => {
  const { el, s, c } = await open({ expenses: NOVEMBER });
  deleteButton(el, 'a').fire('click');
  await settle();
  assert.deepEqual(s.requests.find((z) => z.method === 'DELETE'), { method: 'DELETE', route: '/api/expenses/a', body: undefined });
  assert.deepEqual(el.list.kids.map((b) => b.getAttribute('data-id')), ['b']);
  assert.equal(el.toast.hidden, false);
  assert.equal(el['toast-text'].textContent, `Deleted: 350,50${NB}₽ · Food · 26.11`);
  assert.equal(el.undo.hidden, false);
  assert.equal(el.undo.textContent, 'Undo · 10');
  await c.pass(1000);
  assert.equal(el.undo.textContent, 'Undo · 9');
  await c.pass(8000);
  assert.equal(el.undo.textContent, 'Undo · 1');
  assert.equal(el.toast.hidden, false);
  await c.pass(1000);
  assert.equal(el.toast.hidden, true);
  assert.equal(c.pending(), 0, 'the timer is stopped');
});

test('"Undo" → POST /api/undo, the expense is back (and the month is its month); a second "×" starts the count over', async () => {
  const { el, s, c } = await open({ expenses: NOVEMBER });
  deleteButton(el, 'a').fire('click');
  await settle();
  await c.pass(3000);
  deleteButton(el, 'b').fire('click');
  await settle();
  assert.equal(el.undo.textContent, 'Undo · 10');
  assert.match(el['toast-text'].textContent, /Home · 01\.11/);
  el.prev.fire('click');
  await settle();
  el.undo.fire('click');
  await settle();
  assert.equal(s.requests.filter((z) => z.route === '/api/undo').length, 1);
  assert.equal(el.toast.hidden, true);
  assert.equal(el.month.textContent, 'November 2026');
  assert.deepEqual(el.list.kids.map((b) => b.getAttribute('data-id')), ['b'], 'only the last one came back');
  assert.equal(c.pending(), 0);
});

test("file 'broken' → screen 2 without \"Export CSV\", the date of the backup; \"Restore\" → screen 1 and the toast \"Restored from backup …\"", async () => {
  const { el, s, c } = await open({ file: 'broken', expenses: NOVEMBER, backups: BACKUPS });
  assert.equal(el['screen-main'].hidden, true);
  assert.equal(el['screen-broken'].hidden, false);
  assert.equal(el.export.hidden, true);
  assert.equal(el['has-backup'].hidden, false);
  assert.equal(el['no-backup'].hidden, true);
  assert.equal(el['backup-when'].textContent, '26.11.2026, 09:14');
  assert.equal(el.footer.textContent, 'backups: 3, oldest: 24.11.2026');
  assert.ok(!s.requests.some((z) => z.route.startsWith('/api/month')), 'the month is not asked while the file can\'t be read');
  el.restore.fire('click');
  await settle();
  assert.ok(s.requests.some((z) => z.method === 'POST' && z.route === '/api/restore'));
  assert.equal(el['screen-main'].hidden, false);
  assert.equal(el['screen-broken'].hidden, true);
  assert.equal(el.export.hidden, false);
  assert.deepEqual(el.list.kids.map((b) => b.getAttribute('data-id')), ['a', 'b']);
  assert.equal(el.toast.hidden, false);
  assert.equal(el['toast-text'].textContent, 'Restored from backup 26.11.2026, 09:14');
  assert.equal(el.undo.hidden, true, 'there is nothing to undo a restore with');
  await c.pass(10000);
  assert.equal(el.toast.hidden, true);
});

test('the file got corrupted while the page was open: adding gets 409 → screen 2', async () => {
  const { el, s } = await open({ backups: BACKUPS });
  s.file = 'broken';
  el.amount.value = '100';
  el.category.value = 'Food';
  el.form.fire('submit');
  await settle();
  assert.equal(el['screen-broken'].hidden, false);
  assert.equal(el.error.hidden, true);
});

test('no backups → "No backups", the restore button is not visible', async () => {
  const { el } = await open({ file: 'broken' });
  assert.equal(el['screen-broken'].hidden, false);
  assert.equal(el['has-backup'].hidden, true);
  assert.equal(el['no-backup'].hidden, false);
});

test('the server does not answer → the toast "No connection to the program…" without "Undo"', async () => {
  const s = server();
  s.offline = true;
  const d = makeDocument();
  const c = clock();
  start({ document: d, fetch: s.fetch, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, today: () => '2026-11-26' });
  await settle();
  assert.equal(d.el.toast.hidden, false);
  assert.match(d.el['toast-text'].textContent, /^No connection to the program/);
  assert.equal(d.el.undo.hidden, true);
  s.offline = false;
  d.el.amount.value = '1';
  d.el.category.value = 'Food';
  s.offline = true;
  d.el.form.fire('submit');
  await settle();
  assert.equal(d.el.add.disabled, false, '"Add" is active again');
  assert.match(d.el.error.textContent, /^No connection to the program/);
});
