/* @cell U2.3 Expenses: add, month, delete, undo
 * why:     M-2 added — shown in the list at once; M-4 the month's list, newest on top; M-7 everything in the file; M-9 deleting with "Undo"
 * in:      createExpenses({dir, now: () => Date, undoSeconds = 12})
 * out:     {state() → 'ok'|'missing'|'broken';
 *          add({amount, category, date, note}) → expense {id, amount, category, date, note, created};
 *          forMonth('YYYY-MM') → the month's expenses: date descending, within one day the last added is higher;
 *          all() → all expenses, date ascending (within one day — in the order added);
 *          remove(id) → the removed expense; the previous removal becomes final;
 *          undo() → the restored expense (only the last removal, no later than undoSeconds)};
 *          errors — an exception with code and an English message: the U2.1 codes, FILE_BROKEN, NOT_FOUND, NO_UNDO
 * links:   U2.1, U2.2, U2.7
 * test:    test/u2.3.test.mjs
 * decided: owner: deleting at once, "Undo" for 10 seconds, only the last removal
 *          agent: the undo is kept in the server's memory and accepted for up to 12 seconds — 10 seconds on the page, 2 for the request to travel
 *          agent: a category is written as it has already appeared or as a starter one ("food" → "Food") — one category in the report
 *          agent: the id is a random UUID from node:crypto — it will not repeat even after a restore from a backup
 */
import { randomUUID } from 'node:crypto';
import { validate } from './validate.js';
import { createStore } from './store.js';
import { STARTER, ownCategory } from './categories.js';

const TEXT = {
  FILE_BROKEN: "The data file can't be read — restore it from a backup first",
  NOT_FOUND: 'There is no such expense — refresh the page',
  NO_UNDO: 'Nothing to undo: more than 10 seconds have passed or the deletion was already undone',
};

function codedError(code, text = TEXT[code]) {
  return Object.assign(new Error(text), { code });
}

// Earlier in the list means an earlier date, within one day — added earlier.
function byOrder(a, b) {
  return a.date.localeCompare(b.date) || String(a.created).localeCompare(String(b.created));
}

export function createExpenses({ dir, now = () => new Date(), undoSeconds = 12 }) {
  const store = createStore({ dir });
  let last = null; // {expense, when: ms}

  function load() {
    const r = store.read();
    if (r.state === 'broken') throw codedError('FILE_BROKEN');
    return r.expenses;
  }

  function add(input) {
    const v = validate(input);
    if (!v.ok) throw codedError(v.error, v.text);
    const expenses = load();
    const known = [...STARTER, ...expenses.map((e) => e.category)];
    const expense = {
      id: randomUUID(),
      ...v.expense,
      category: ownCategory(v.expense.category, known),
      created: now().toISOString(),
    };
    store.write([...expenses, expense]);
    return expense;
  }

  function forMonth(month) {
    return load()
      .map((e, i) => ({ e, i }))
      .filter(({ e }) => e.date.startsWith(month + '-'))
      .sort((a, b) => byOrder(b.e, a.e) || b.i - a.i)
      .map(({ e }) => e);
  }

  function all() {
    return load().map((e, i) => ({ e, i })).sort((a, b) => byOrder(a.e, b.e) || a.i - b.i).map(({ e }) => e);
  }

  function remove(id) {
    const expenses = load();
    const expense = expenses.find((e) => e.id === id);
    if (!expense) throw codedError('NOT_FOUND');
    store.write(expenses.filter((e) => e.id !== id));
    last = { expense, when: now().getTime() };
    return expense;
  }

  function undo() {
    const expenses = load();
    if (!last || now().getTime() - last.when > undoSeconds * 1000) {
      last = null;
      throw codedError('NO_UNDO');
    }
    const { expense } = last;
    last = null;
    if (!expenses.some((e) => e.id === expense.id)) store.write([...expenses, expense]);
    return expense;
  }

  return { state: () => store.read().state, add, forMonth, all, remove, undo };
}
