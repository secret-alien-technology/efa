# The cell: specification

EFA 0.6.0. This is the format that `cells.mjs` reads. If this file and the checker ever disagree, the checker is right and this file is a bug.

The whole spec of a product lives in two places:
- **U0**, the product cell: a section in `AGENTS.md`;
- **cells**: a header at the top of every code file.

There are no other spec documents.

## 1. U0, the product cell

U0 lives in `AGENTS.md` at the project root. It is the section under a heading whose text starts with `U0`, for example `## U0 Expenses`. The section runs until the next heading of the same or a higher level. Subheadings inside it belong to it.

Inside U0:
- **Goal.** One sentence, in the owner's words.
- **Measures of done.** One per list line, for example `- M-1 I add an expense in under 3 seconds`. The forms `* M-1`, `1. M-1` and a table row `| M-1 |` also work. A measure is something the owner can check: open, do, see. A line outside the U0 section is not a measure, even if it starts with `M-`.
- **Not doing.** The boundaries.
- **Owner's words, verbatim.**
- **Product-wide decisions**, each with its "why".

Measures are the only list of requirements. At least one cell must close each measure.

A fenced code block (```` ``` ```` or `~~~`) in `AGENTS.md` is an example, not part of the document: a heading or a measure inside one does not count.

## 2. The cell

A cell is one code file with a header near the top, within the first 80 lines:

```js
/* @cell U2.1 Save an expense
 * why:     M-2 I add an expense in under 3 seconds
 * in:      {amount > 0, category, date}
 * out:     {id} | error AMOUNT_BAD
 * links:   U3.1
 * test:    test/u2.1.test.js
 * decided: amount kept as integer cents, so there are no rounding errors
 */
```

| Field | Required | Meaning |
|---|---|---|
| `@cell <ID> <name>` | yes | The ID is 1–3 capital letters and a number, with dots allowed: `U1`, `U2.1`, `API3`. `U0` is the product itself and belongs to `AGENTS.md`, never to a file. The name is in plain words. |
| `why` | yes | The measures `M-n` this cell closes, plus a few words. Empty is a violation. |
| `in` / `out` | no | What the cell takes and what it returns, errors included. This is its contract with the cells that use it. |
| `links` | when it has any | IDs of the cells this file uses in code (see §3). |
| `test` | yes, except `.html` / `.css` | Path(s) to the test file(s), relative to the project root. |
| `decided` | no | Decisions with their "why", one per line. Mark the owner's as `owner: …` and the agent's own as `agent: …`. |

Comment styles:
- JS, TS, CSS: `/* … */`, or `//` lines;
- HTML: `<!-- … -->`;
- Python: `#` lines, or a `"""…"""` docstring.

A field may continue on the next line. A field written twice is joined, but one line is clearer: `why: M-1 add; M-3 input errors`.

While a cell is not written yet, its file contains the word `STUB`, anywhere, comments included. Remove the word when the cell is written.

There is no `status` field: only the checker sets statuses. A `status:` line in a header is ignored, and the checker says so in its notes.

## 3. What counts as a link

A link is a use you can see in the code:
- JS / TS: `import … from`, `export … from`, `import()`, `require()` of a project file;
- Python: `import x`, `from x import y`, `from . import y`;
- HTML: `<script src>`, `<link href>`, `import` in an inline module;
- CSS: `@import`;
- a project file name in quotes in code, such as `'index.html'` served by a server. The bare name counts only when no other project file has the same name and the name is at least 4 characters long. Otherwise write the path, from the project folder (`'public/index.html'`) or from the file that names it (`'../public/index.html'`, or `'./index.html'` for a file in the same folder).

An import is found the way TypeScript finds it: `./a.js` may be `a.ts` or `a.tsx`, `./a.mjs` may be `a.mts`, `./a.cjs` may be `a.cts`, and a folder means its `index` file.

Code the product runs must sit in a cell the checker can see. An import of an existing code file that the checker skips (see §6: a dot-folder, a skipped folder such as `test/` or `build/`, a test-named file, a file outside the project folder) is a violation. When the file is skipped only because `cells.json` lists it in `skip`, the owner chose that, and the report shows a note instead.

A dynamic `import()` or `require()` counts only when its argument is a literal string. If the path is built at run time, the checker cannot see the link: name the file in quotes somewhere in the code, or list the file in `entry` in `cells.json`.

These are not links:
- **Comments.** A file name mentioned in a comment or in the header is not a link.
- **Network calls**, such as `fetch('/api/expenses')`. Describe the API path in the `in` and `out` of both cells instead.

## 4. Statuses

Only the checker sets statuses. The agent never sets one.

| Status | When |
|---|---|
| `stub` | the file contains `STUB` |
| `built` | no violations, and tests were not run or the cell has no test |
| `done` | no violations, and all of the cell's tests pass. Only with `--tests` (or `--strict`, `--print`) |
| `test fails` | one of the cell's tests fails, or a test file has no real passing test (see below) |
| `violation` | the checker found a violation in this cell |

A measure is **closed** when every cell that claims it is `done`.

There are two exceptions:
- An `.html` or `.css` cell without a test does not block a measure. It cannot close one on its own, though: at least one cell with passing tests must claim the same measure.
- Without `--tests`, no measure is closed.

And one rule over both: while there is a violation outside any cell (a code file without a header, no entry point), no measure is closed. The map is not whole until that is fixed.

**A real passing test.** A Node test file proves a cell only if at least one real test in it passes. A `test.todo`, a `test.skip`, a `describe` block on its own, and a file with no `node:test` tests at all do not count. An empty test file, or one with only todo tests, gives `test fails`. For a `stub` this is fine: the skeleton's todo tests keep the cell a stub, and the run still exits 0. Tests run with your own runner (`runners` in `cells.json`) are judged by its exit code only.

The checker cannot tell a test that checks something from one that checks nothing. `assert.ok(true)` passes. That is why the owner's own hands are the last step.

## 5. Violations

The code in brackets is the `kind` in `--json` output.

| Violation | Meaning |
|---|---|
| no header (`no-header`) | a code file has no `@cell` header |
| bad ID (`bad-id`) | the ID is `U0`, or is not 1–3 capital letters and a number |
| duplicate (`duplicate`) | two files use the same ID |
| empty why (`why`) | the `why` field is empty |
| measure not in U0 (`measure`) | `why` names a measure that is not in the U0 section |
| measure not closed (`measure`) | no cell names a measure from U0 in its `why` |
| no test (`test`) | a JS / TS / Python cell has an empty `test` field, or a test file listed there does not exist |
| unknown link (`link`) | `links` names an ID that no cell has |
| link on paper (`paper-link`) | `links` names a cell that the code never uses |
| hidden link (`hidden-link`) | the code uses a cell that `links` does not name |
| import of skipped code (`skipped-import`) | the code imports an existing file that the checker skips, so that code is in no cell (see §3) |
| test never touches the cell (`test-unlinked`) | a test file does not itself import the cell's file or name it in a string. Reaching the cell only through other files does not count. Not checked for a `stub` |
| unreachable (`unreachable`) | the entry point cannot reach the cell through links |
| no entry (`no-entry`) | there is no entry point, or the configured one does not exist |

Exit code 1 means: fix it before anyone says "done".

A duplicate ID is reported once, on the second file. The checker does not chase it further.

## 6. The checker

```
node cells.mjs [project-folder] [--tests] [--strict] [--print] [--graph] [--json] [--help]
```

The checker needs Node 18 or newer and nothing else.

| Flag | Effect |
|---|---|
| (none) | structure only: headers, links, measures |
| `--tests` | also run each cell's tests. This is the only way a cell becomes `done` |
| `--strict` | acceptance: run the tests, and exit 1 until there are no violations, no failing tests, every measure is closed and every cell is `done` (an `.html` or `.css` cell without a test may stay `built`). The report says what is still open |
| `--print` | run the tests, then write the cell table into `AGENTS.md` between `<!-- cells:start -->` and `<!-- cells:end -->`, or append a `## Cells` section if the markers are missing |
| `--graph` | print the link graph as a mermaid diagram, to show the owner |
| `--json` | print the full report as JSON. With `--graph`, the diagram is the `graph` field |
| `--help` | print the usage and exit 0 |

Exit codes:
- `0`: no violations and no failing tests;
- `1`: violations or failing tests; with `--strict` also anything not yet accepted;
- `2`: broken setup, such as a folder that does not exist, no U0 in `AGENTS.md`, U0 without measures, or a broken `cells.json`.

When a test fails, the report names each failing test with its message, expected and actual values, and its place. When a test file crashes before it runs, the report shows the error.

**Code files:** `.js .mjs .cjs .jsx .ts .tsx .mts .cts .py .html .htm .css`.

**Skipped:**
- dotfiles and dot-folders;
- `node_modules docs screens test tests __tests__ dist build coverage __pycache__ venv`;
- the folder that holds `cells.mjs`, when it sits inside the project (such as `efa/`);
- test files (`*.test.*`, `*.spec.*`, `test_*.py`, `*_test.py`);
- `cells.mjs` itself.

**Entry point:** `entry` in `cells.json` if it is set. Otherwise `main` from `package.json`. Otherwise the first of these that exists: `server.js server.mjs index.js index.mjs main.js main.py app.py index.html app.js`.

**Tests:** `.js .mjs .cjs` tests run with `node --test`. Other kinds, `.ts .mts .cts` included, need a runner. Without one, the cell stays `built` (so `--strict` does not pass), and the report has a note on how to add one.

Optional `cells.json` in the project folder:

```json
{
  "entry": ["server.js"],
  "skip": ["vendor"],
  "runners": { ".py": "python -m pytest -q {test}" }
}
```

- `entry`, `skip`: a string or a list of strings, paths from the project folder.
- `runners`: a test file extension, such as `.py`, mapped to a command that contains `{test}`. A runner for `.js`, `.mjs` or `.cjs` is not allowed: Node tests always run with `node --test`.
- No other keys. A file that breaks these rules, or is not valid JSON, is a broken setup: exit 2.

Whenever `cells.json` is in use, the report says what it changes, so the owner sees it. `cells.json` and the measures in U0 belong to the owner: the agent changes them only after the owner's "yes".
