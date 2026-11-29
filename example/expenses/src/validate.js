/* @cell U2.1 Input validation
 * why:     M-3 entered it wrong — I see what is wrong, the expense was not saved
 * in:      validate({amount, category, date, note}) — strings from the form; amount: "350", "350,50", "350.50", "1 200,50" (a number from JSON too)
 * out:     {ok:true, expense:{amount: kopecks as an integer, category: trimmed, date:'YYYY-MM-DD', note: trimmed}} |
 *          {ok:false, error, text}: AMOUNT_EMPTY "Enter the amount"; AMOUNT_NOT_NUMBER "The amount is a number, for example 350,50";
 *          AMOUNT_NOT_POSITIVE "The amount must be more than 0"; CAT_EMPTY "Choose or type a category";
 *          CAT_TOO_LONG "The category is at most 40 characters"; DATE_EMPTY "Enter the date"; DATE_BAD "No such date";
 *          NOTE_TOO_LONG "The note is at most 200 characters";
 *          dateExists('YYYY-MM-DD') → true if the date exists in the calendar (U2.2 uses it to check the file too)
 * links:   —
 * test:    test/u2.1.test.mjs
 * decided: agent: dot and comma are equal, spaces between digit groups are allowed — that is how people type amounts by hand
 *          agent: at most two digits after the comma and 12 before it — kopecks stay an exact integer
 *          agent: the first error in form order (amount, category, date, note) — one clear line
 *          agent: "1,234" is not a thousand but an error: three digits after the comma; thousands are written with a space
 */

const TEXT = {
  AMOUNT_EMPTY: 'Enter the amount',
  AMOUNT_NOT_NUMBER: 'The amount is a number, for example 350,50',
  AMOUNT_NOT_POSITIVE: 'The amount must be more than 0',
  CAT_EMPTY: 'Choose or type a category',
  CAT_TOO_LONG: 'The category is at most 40 characters',
  DATE_EMPTY: 'Enter the date',
  DATE_BAD: 'No such date',
  NOTE_TOO_LONG: 'The note is at most 200 characters',
};

const failure = (code) => ({ ok: false, error: code, text: TEXT[code] });
const str = (v) => (v === undefined || v === null ? '' : String(v)).trim();
const length = (s) => [...s].length;

// Kopecks as an integer, or an error code.
function amountToKopecks(input) {
  const s = str(input).replace(/(\d)[\s  ]+(?=\d)/g, '$1');
  if (s === '') return 'AMOUNT_EMPTY';
  const m = /^(-?)(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return 'AMOUNT_NOT_NUMBER';
  const kop = Number(m[2]) * 100 + Number((m[3] || '').padEnd(2, '0'));
  if (m[1] === '-' || kop === 0) return 'AMOUNT_NOT_POSITIVE';
  return kop;
}

export function dateExists(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mon, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mon - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mon - 1 && t.getUTCDate() === d;
}

export function validate(input = {}) {
  const amount = amountToKopecks(input.amount);
  if (typeof amount === 'string') return failure(amount);
  const category = str(input.category);
  if (category === '') return failure('CAT_EMPTY');
  if (length(category) > 40) return failure('CAT_TOO_LONG');
  const date = str(input.date);
  if (date === '') return failure('DATE_EMPTY');
  if (!dateExists(date)) return failure('DATE_BAD');
  const note = str(input.note);
  if (length(note) > 200) return failure('NOTE_TOO_LONG');
  return { ok: true, expense: { amount, category, date, note } };
}
