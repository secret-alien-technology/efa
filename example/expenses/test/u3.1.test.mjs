// Test of cell U3.1 Look: black background, amber, narrow window — by the "in"/"out" fields of the header of public/style.css.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findBrowser, openWindow } from './window.mjs';
import { start } from '../server.js';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Parsing the CSS into rules {media, selector, props}; @media — one level of nesting.
function parse(source) {
  const out = [];
  let i = 0;
  function block(media) {
    while (i < source.length) {
      const open = source.indexOf('{', i);
      const close = source.indexOf('}', i);
      if (close !== -1 && (open === -1 || close < open)) { i = close + 1; return; }
      if (open === -1) return;
      const selector = source.slice(i, open).trim().replace(/\s+/g, ' ');
      i = open + 1;
      if (selector.startsWith('@media')) { block(selector); continue; }
      const end = source.indexOf('}', i);
      const props = {};
      for (const d of source.slice(i, end).split(';')) {
        const k = d.indexOf(':');
        if (k > 0) props[d.slice(0, k).trim()] = d.slice(k + 1).trim().replace(/\s+/g, ' ');
      }
      i = end + 1;
      out.push({ media, selector, props });
    }
  }
  block(null);
  return out;
}
const rules = parse(css);

// The value of a property of the rule with this selector (among selectors through a comma), outside @media or in the given one.
function prop(selector, property, media = null) {
  const p = rules.filter((r) => r.media === media && r.selector.split(',').map((s) => s.trim()).includes(selector) && property in r.props);
  assert.ok(p.length, `no "${property}" on "${selector}"${media ? ' in ' + media : ''}`);
  return p.at(-1).props[property];
}
function px(v) {
  const m = /^(\d+)px$/.exec(v);
  assert.ok(m, `not pixels: ${v}`);
  return Number(m[1]);
}
const first = (v) => v.split(' ')[0];

test('colours as tokens: background #030303 with no white backing, amber #E8B04A', () => {
  assert.equal(prop(':root', '--bg').toLowerCase(), '#030303');
  assert.equal(prop(':root', '--amber').toLowerCase(), '#e8b04a');
  assert.equal(prop('body', 'background'), 'var(--bg)');
  assert.equal(prop('html', 'background'), 'var(--bg)');
  assert.equal(prop(':root', 'color-scheme'), 'dark', 'scrollbars are dark, not white');
  for (const r of rules) {
    for (const [k, v] of Object.entries(r.props)) {
      if (k.startsWith('background')) assert.doesNotMatch(v, /#fff\b|#ffffff\b|white|255, ?255, ?255/i, `${r.selector}: a white backing`);
    }
  }
});

test('amber only on "Add" and on the focus ring; "×" and the chosen category with no yellow', () => {
  const withAmber = rules.filter((r) => Object.values(r.props).some((v) => /var\(--amber\)|#e8b04a/i.test(v)));
  const selectors = withAmber.map((r) => r.selector);
  assert.ok(selectors.length >= 2, 'amber is not used anywhere');
  for (const s of selectors) assert.match(s, /^(:root|button\.add|:focus-visible)$/, `amber on "${s}"`);
  assert.equal(prop('button.add', 'background'), 'var(--amber)');
  assert.match(prop(':focus-visible', 'outline'), /var\(--amber\)/);
});

test('the font is the system one, nothing is loaded from outside (M-8)', () => {
  assert.match(prop('body', 'font'), /system-ui/);
  assert.doesNotMatch(css, /@import|@font-face|url\(/);
});

test('hidden is hidden: [hidden] is stronger than the display of the toast and rows', () => {
  assert.equal(prop('[hidden]', 'display'), 'none !important');
});

test('the row of frequent does not wrap and scrolls sideways (M-12)', () => {
  assert.equal(prop('.chips', 'display'), 'flex');
  assert.equal(prop('.chips', 'flex-wrap'), 'nowrap');
  assert.equal(prop('.chips', 'overflow-x'), 'auto');
  assert.equal(prop('.chip', 'flex'), 'none');
});

test('up to 860 px one column, from 860 px the report is on the right', () => {
  assert.equal(prop('.main', 'grid-template-columns'), 'minmax(0, 1fr)');
  const wide = '@media (min-width: 860px)';
  assert.match(prop('.main', 'grid-template-columns', wide), /^minmax\(0, [\d.]+fr\) minmax\(0, [\d.]+fr\)$/);
  assert.equal(prop('.report', 'grid-column', wide), '2');
  assert.equal(prop('.report', 'grid-row', wide), '1');
});

const NARROW = '@media (max-width: 511px)';
const vertical = (padding) => { const p = padding.split(' ').map(px); return p[0] + p[p.length > 2 ? 2 : 0]; }; // top + bottom

test('by heights the first list row is at 376–421 px; a two-line toast does not cover it at 375×667 (M-12)', () => {
  assert.equal(prop('*', 'box-sizing'), 'border-box');
  const labelGap = px(prop('label > span', 'margin-bottom'));
  const field = px(prop('label > span', 'line-height')) + labelGap + px(prop('input', 'height')); // label, gap, field
  const gap = px(prop('.form', 'gap'));
  const button = px(prop('button', 'height'));
  const form = field /* amount and date */ + field /* category */ + px(prop('.chips', 'height'))
    + Math.max(field, button) /* note and "Add" */ + 3 * gap;
  const begin = px(first(prop('.page', 'padding'))) + px(prop('header', 'height'))
    + px(prop('.form', 'margin-top')) + form
    + px(prop('.list-head', 'margin-top')) + px(prop('.list-head', 'height'));
  const row = px(prop('.row', 'min-height'));
  assert.equal(form, 256);
  assert.equal(begin, 376);
  assert.equal(begin + row, 421);
  // the focus ring sticks out past the field by the offset + the width and does not touch the label above the field
  const [width] = prop(':focus-visible', 'outline').split(' ');
  assert.ok(px(width) + px(prop(':focus-visible', 'outline-offset')) < labelGap, 'the focus ring touches the label');
  // the toast: wider than 511 px in a row (border + padding + button = 52), up to 511 px in two lines (text, under it the button = 80)
  const border = px(first(prop('.toast', 'border')));
  const toast = px(prop('.toast', 'min-height'));
  assert.equal(2 * border + vertical(prop('.toast', 'padding')) + button, toast);
  assert.equal(toast, 52);
  assert.equal(prop('.toast', 'flex-direction', NARROW), 'column');
  const textLine = Number(/\/(\d+)px/.exec(prop('body', 'font'))[1]);
  const toastNarrow = 2 * border + vertical(prop('.toast', 'padding', NARROW)) + textLine + px(prop('.toast', 'gap', NARROW)) + button;
  assert.equal(toastNarrow, 80);
  const bottom = px(prop('.toast', 'bottom'));
  assert.equal(prop('.toast', 'position'), 'fixed');
  assert.ok(begin + row + bottom + toastNarrow + 16 <= 667, 'at 375×667 the toast covers the first row');
  const roomBelow = px(prop('.page', 'padding').split(' ')[2]);
  assert.ok(roomBelow >= bottom + toast + 16, 'the page has room at the bottom for the toast, the footer is not covered');
  assert.ok(px(prop('.page', 'padding-bottom', NARROW)) >= bottom + toastNarrow + 16, 'narrow: room at the bottom for a two-line toast');
});

test('the toast: the whole text, no ellipsis — the date of the deleted expense is visible', () => {
  const p = rules.filter((r) => r.selector.split(',').some((s) => s.trim().startsWith('.toast')));
  assert.ok(p.length >= 3);
  for (const r of p) {
    assert.notEqual(r.props['text-overflow'], 'ellipsis', `${r.selector}: an ellipsis`);
    assert.notEqual(r.props['white-space'], 'nowrap', `${r.selector}: a one-line text will be cut`);
  }
  assert.equal(prop('.toast span', 'overflow-wrap'), 'anywhere');
});

// ── The live page: Edge/Chrome without a window at 375×667 and 1280×800 (owner: "do not count 375 px as done without a screenshot of the live page").
// The rows of the list and of the report — from the frame screens/main.html plus the longest values that the form lets through
// (a 40-character category without spaces, a 200-character note, an amount in millions).
const browser = findBrowser();
const NO_BROWSER = browser ? false : 'no Edge/Chrome on this computer — the live check is skipped, the CSS calculation above stays';
const LONG = 'RenovationOfTheFlatAndMajorHomePurchases'; // 40 characters
const ROWS = [
  ['26.11', 'Food', 'lunch', '350,50'], ['25.11', 'Transport', 'taxi', '600,00'], ['24.11', 'Entertainment', 'cinema', '1 200,00'],
  ['20.11', 'Food', 'groceries', '2 400,00'], ['15.11', 'Health', 'drugstore', '780,00'], ['10.11', 'Transport', 'monthly pass', '1 500,00'],
  ['01.11', 'Home', 'rent', '9 000,00'], ['01.11', LONG, 'a very long note '.repeat(13).slice(0, 200), '1 234 567,89'],
].map(([d, c, n, a]) => `<div class="row"><span class="date">${d}</span><span>${c}<span class="note">${n}</span></span>`
  + `<span class="amount">${a}&nbsp;₽</span><button class="delete" type="button" aria-label="Delete">×</button></div>`).join('');
const REPORT = [['Home', '9 000,00'], ['Food', '2 750,50'], ['Transport', '2 100,00'], ['Entertainment', '1 200,00'],
  ['Health', '780,00'], [LONG, '1 234 567,89']].map(([c, a]) => `<div class="r"><span>${c}</span><span>${a}&nbsp;₽</span></div>`).join('')
  + '<div class="r total"><span>Total</span><span>1 250 398,39&nbsp;₽</span></div>';

// Fill the page as U3.2 would: the CSV button is visible, the rows as in the frame, the toast is open.
const FILL = `(() => {
  document.getElementById('export').hidden = false;
  document.getElementById('list').innerHTML = ${JSON.stringify(ROWS)};
  document.getElementById('report-rows').innerHTML = ${JSON.stringify(REPORT)};
  document.getElementById('month').textContent = 'November 2026';
  document.getElementById('report-title').textContent = 'Report for november 2026';
  document.getElementById('footer').textContent = 'backups: 30, oldest: 28.10.2026';
  document.getElementById('toast-text').textContent = 'Deleted: 450,00 ₽ · Food · 22.11';
  document.getElementById('undo').textContent = 'Undo · 10';
  document.getElementById('undo').hidden = false;
  document.getElementById('toast').hidden = false;
  return true;
})()`;
// Measurements: the window width without the scrollbar, the content width, the edges of elements, what stuck out past the right edge.
const MEASURE = `(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
  const by = (id) => r(document.getElementById(id));
  const win = document.documentElement.clientWidth;
  const stuckOut = [...document.querySelectorAll('body *')].filter((el) => el.getClientRects().length
    && !el.closest('#chips') && el.getBoundingClientRect().right > win + 0.5)
    .map((el) => (el.id || el.className || el.parentElement.className + ' > ' + el.tagName) + ' «' + el.textContent.slice(0, 20) + '»');
  return {
    win, height: document.documentElement.clientHeight, pageWidth: document.documentElement.scrollWidth, stuckOut,
    ids: Object.fromEntries(['export', 'amount', 'date', 'category', 'chips', 'note', 'add', 'prev', 'month',
      'next', 'list', 'report', 'footer', 'toast', 'form'].map((id) => [id, by(id)])),
    h1: r(document.querySelector('h1')),
    left: r(document.querySelector('.left')),
    chips: [...document.querySelectorAll('#chips .chip')].map(r),
    chipsScroll: [document.getElementById('chips').scrollWidth, document.getElementById('chips').clientWidth],
    rows: [...document.querySelectorAll('#list .row')].map(r),
    toastText: { ...by('toast-text'), text: document.getElementById('toast-text').textContent,
      wider: document.getElementById('toast-text').scrollWidth - document.getElementById('toast-text').clientWidth },
    undo: by('undo'),
    crosses: [...document.querySelectorAll('.delete')].map((b) => getComputedStyle(b).color + ' ' + getComputedStyle(b).outlineStyle),
    amountLabel: r(document.querySelector('#amount').previousElementSibling),
    overlap: [...document.querySelectorAll('#list .row, #report-rows .r')].filter((s) => {
      const [cat, amount] = s.classList.contains('row') ? [s.children[1], s.children[2]] : [s.children[0], s.children[1]];
      return cat.getBoundingClientRect().right > amount.getBoundingClientRect().left + 0.5
        || cat.scrollWidth > cat.clientWidth + 0.5;
    }).map((s) => s.textContent.slice(0, 30)),
  };
})()`;
const fakeApi = { handle: () => false, stop() {} };

test('live page 375×667: nothing is wider than the window, "Export CSV", "Date", "Add" and "›" are fully visible (M-12)', { skip: NO_BROWSER }, async (t) => {
  const srv = await start({ port: 0, api: fakeApi });
  t.after(() => srv.stop());
  const win = await openWindow({ browser, width: 375, height: 667 });
  t.after(() => win.close());
  await win.open(srv.address + '/');
  await win.evaluate(FILL);
  const z = await win.evaluate(MEASURE);
  assert.ok(z.win >= 355 && z.win <= 375, `window width ${z.win}`);
  assert.deepEqual(z.stuckOut, [], 'stuck out past the right edge');
  assert.ok(z.pageWidth <= z.win, `the page is wider than the window: ${z.pageWidth} > ${z.win}`);
  const margin = 16;
  for (const [id, b] of Object.entries(z.ids)) {
    assert.ok(b.l >= margin - 0.5 && b.r <= z.win - margin + 0.5, `${id}: ${b.l.toFixed(1)}–${b.r.toFixed(1)} with the window ${z.win}`);
  }
  assert.ok(z.h1.r < z.ids.export.l, 'the heading and "Export CSV" are in one line, they do not overlap');
  assert.ok(Math.abs(z.ids.date.t - z.ids.amount.t) < 1, '"Amount" and "Date" are side by side');
  assert.ok(z.ids.add.b <= z.height, '"Add" is visible without scrolling');
  const top = z.chips[0].t;
  assert.ok(z.chips.every((c) => Math.abs(c.t - top) < 1), 'the frequent categories are in one row');
  assert.ok(z.chipsScroll[0] > z.chipsScroll[1], 'the row of frequent is wider than the window and scrolls sideways');
  assert.equal(z.rows.length, 8);
  assert.deepEqual(z.overlap, [], 'a category runs into the amount (list, report)');
  assert.ok(Math.abs(z.rows[0].t - 376) <= 1, `the first list row starts at ${z.rows[0].t}`);
  assert.ok(z.rows[0].b <= 422, `the first list row ends at ${z.rows[0].b}`);
  assert.ok(z.ids.toast.t > z.rows[0].b, 'the toast does not cover the first row');
  // a two-line toast: the whole text in one line, under it "Undo · 10"
  assert.equal(z.toastText.text, 'Deleted: 450,00 ₽ · Food · 22.11');
  assert.ok(z.toastText.wider <= 0, 'the toast text is cut');
  assert.ok(z.toastText.b - z.toastText.t <= 21, `the toast text is not in one line: ${z.toastText.b - z.toastText.t}`);
  assert.ok(z.undo.t >= z.toastText.b, '"Undo" is under the text');
  assert.ok(z.undo.b <= z.ids.toast.b && z.undo.r <= z.ids.toast.r, '"Undo" is inside the toast');
  assert.ok(Math.abs(z.ids.toast.b - z.ids.toast.t - 80) <= 1, `toast height ${z.ids.toast.b - z.ids.toast.t}`);
  assert.ok(z.ids.toast.b <= z.height - 15.5, 'the toast is pinned to the bottom of the window and fully visible');
  // the "×" are grey, no focus ring
  assert.equal(z.crosses.length, 8);
  assert.deepEqual([...new Set(z.crosses)], ['rgb(154, 154, 154) none'], 'the "×" is not grey or has a ring');
  // "Amount" in focus (as after "Add"): the focus ring is visible and does not touch the label "Amount, ₽"
  const focus = await win.evaluate(`(() => { document.getElementById('amount').focus(); const el = document.activeElement; const s = getComputedStyle(el);
    return { id: el.id, visible: el.matches(':focus-visible'), reach: parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth), color: s.outlineColor }; })()`);
  assert.equal(focus.id, 'amount');
  assert.ok(focus.visible, '"Amount" has no focus ring');
  assert.equal(focus.color, 'rgb(232, 176, 74)');
  assert.ok(z.ids.amount.t - focus.reach > z.amountLabel.b + 0.5, `the focus ring (${z.ids.amount.t - focus.reach}) touches the label (${z.amountLabel.b})`);
  assert.ok(z.ids.report.t >= z.rows.at(-1).b, 'the report is under the list');
  assert.ok(z.ids.footer.t >= z.ids.report.b, 'the footer is under the report');
});

test("live page 375×667: screen 2 \"The file can't be read\" is not wider than the window (M-10)", { skip: NO_BROWSER }, async (t) => {
  const srv = await start({ port: 0, api: fakeApi });
  t.after(() => srv.stop());
  const win = await openWindow({ browser, width: 375, height: 667 });
  t.after(() => win.close());
  await win.open(srv.address + '/');
  const z = await win.evaluate(`(() => {
    document.getElementById('screen-main').hidden = true;
    document.getElementById('screen-broken').hidden = false;
    document.getElementById('backup-when').textContent = 'from 26.11.2026 14:05';
    const b = document.getElementById('restore').getBoundingClientRect();
    return { win: document.documentElement.clientWidth, width: document.documentElement.scrollWidth, button: [b.left, b.right] };
  })()`);
  assert.ok(z.width <= z.win, `the page is wider than the window: ${z.width} > ${z.win}`);
  assert.ok(z.button[0] >= 15.5 && z.button[1] <= z.win - 15.5, `"Restore from backup": ${z.button}`);
});

test('live page 1280×800: the report is to the right of the form and the list, at the top', { skip: NO_BROWSER }, async (t) => {
  const srv = await start({ port: 0, api: fakeApi });
  t.after(() => srv.stop());
  const win = await openWindow({ browser, width: 1280, height: 800 });
  t.after(() => win.close());
  await win.open(srv.address + '/');
  await win.evaluate(FILL);
  const z = await win.evaluate(MEASURE);
  assert.ok(z.pageWidth <= z.win, `the page is wider than the window: ${z.pageWidth} > ${z.win}`);
  assert.ok(z.ids.report.l > z.left.r, 'the report is on the right');
  assert.ok(z.ids.report.t < z.ids.list.t, 'the report starts above the list');
});
