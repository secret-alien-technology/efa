/* @cell U2.7 Categories: starter and frequent
 * why:     M-2 a category from the frequent row or your own
 * in:      frequent(expenses) — an array of {category}; ownCategory(name, known)
 * out:     STARTER = Food, Transport, Home, Health, Entertainment, Other;
 *          frequent → a new array of all categories: by number of expenses descending, ties by starter order, then alphabetically;
 *          the starter ones are always there, even with no expenses;
 *          ownCategory → the spelling from known if it matches ignoring case and edge spaces, otherwise name trimmed
 * links:   —
 * test:    test/u2.7.test.mjs
 * decided: owner: starter categories Food, Transport, Home, Health, Entertainment, Other; you can type your own
 *          agent: frequency is counted over all expenses — simple and predictable
 */
export const STARTER = ['Food', 'Transport', 'Home', 'Health', 'Entertainment', 'Other'];

export function frequent(expenses) {
  const count = new Map(STARTER.map((c) => [c, 0]));
  for (const e of expenses) count.set(e.category, (count.get(e.category) || 0) + 1);
  const place = (c) => { const i = STARTER.indexOf(c); return i < 0 ? STARTER.length : i; };
  return [...count.keys()].sort((a, b) =>
    count.get(b) - count.get(a) || place(a) - place(b) || a.localeCompare(b, 'en'));
}

export function ownCategory(name, known) {
  const n = String(name).trim();
  const key = n.toLowerCase();
  return known.find((c) => c.trim().toLowerCase() === key) ?? n;
}
