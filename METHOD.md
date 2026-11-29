# METHOD: how to build with cells (for the AI agent)

The whole spec lives in two places: the product cell `U0` in `AGENTS.md`, and the cell headers in the code files. There are no other spec documents. A script sets the statuses, never the agent.

The exact format is in `CELL.md`. In the commands below the checker sits in `efa/cells.mjs`. Change the path if you put it somewhere else.

## 1. The cell

A cell is one code file with a header at the very top:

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

- `ID`: letters and a number, such as `U1` or `U2.1`. After the ID comes a name in plain words.
- `why`: the measures `M-n` from U0 that this cell closes. It cannot be empty.
- `in` / `out`: what the cell takes and what it returns, errors included. This is the contract.
- `links`: the IDs of the cells this file uses in a way you can see in the code: an import, `require`, `<script src>`, `<link href>`, or a file name in quotes. A network call (`fetch('/api/…')`) is not a link. Describe the API path in the `in` / `out` of both cells instead.
- `test`: the path to the test. `.html` and `.css` cells may go without one.
- `decided`: decisions with their "why", one per line. When the owner decided something, write `owner: …`.
- Until the cell is written, the word `STUB` stands in its file.

## 2. The product cell U0 (in `AGENTS.md`)

The template is `template/AGENTS.md`. U0 holds:
- the goal in one sentence, in the owner's words;
- measures of done as lines `- M-1 …`. Each must be checkable the way the owner will see it: "I open, I press, I see";
- what we are NOT doing (the boundaries);
- the owner's words, verbatim.

The measures are the only list of requirements. At least one cell must close each one.

## 3. The script

```
node efa/cells.mjs            # check; exit 0 clean, 1 violations or failing tests, 2 broken setup
node efa/cells.mjs --tests    # also run the cells' tests; this is the only way a cell becomes "done"
node efa/cells.mjs --print    # write the cell table into AGENTS.md between the markers
node efa/cells.mjs --graph    # link diagram (mermaid), to show the owner
```

The script finds the entry point itself (`server.js`, `index.html` …). You can also set it in `cells.json`: `{"entry": ["server.js"]}`.

Cell statuses:
- `stub`, then `built`, then `done` (only with `--tests`);
- `test fails`;
- `violation`.

Violations:
- a file without a header;
- a duplicate ID;
- an empty `why`;
- a measure that is not in U0;
- a measure no cell closes;
- no test, or a test file that does not exist;
- a link to an unknown cell;
- a link on paper (in the header, not in the code);
- a hidden link (in the code, not in the header);
- a cell the entry point cannot reach;
- no entry point.

Exit code 1 means: fix it before you say "done". The agent never sets a cell's status itself.

## 4. The order of work

**Step 1. The gate "Is this it?"** There is one gate for the whole idea.
From the owner's words, write:
- `U0` in `AGENTS.md`: the goal, the measures, the boundaries;
- one frame per screen: what is visible, which buttons there are, what happens on each press. Plain text, or simple HTML in `screens/`.

Ask only what you cannot start without: at most 5 questions, each with options and your advice.
Show all of it to the owner in one message, then **stop and wait for "yes"**. Put corrections into U0 and the frames, then show again.

**Step 2. The skeleton.** No gate.
Create every cell file with its header and a `STUB` body. The links must be real (the imports exist), and the entry point must run. `cells.mjs` must exit 0.
A stub is checked like a finished cell: the header is complete, the links are real, and the test file exists (create it with `test.todo`).
Then run `--print` to put the table in `AGENTS.md`.

**Step 3. Blocks.** Build 1–3 cells at a time, in the order of the measures.
For each cell: write the test from the `in` / `out` fields, then the code, then run `cells.mjs --tests` until it exits 0.
A block the owner can see (a screen, a button) ends with a gate: what was done, how to check it (the start command, what to press), and what comes next. Then **stop and wait for "yes"**. Blocks the owner cannot see run one after another, with no gate.

**Step 4. Acceptance.**
`cells.mjs --tests` must show every measure closed and every cell `done`.
Give the owner the table "M-n → cells → done", the start command, and `--graph`. Then **stop and wait for "accepted"**.

## 5. Always

- Update `docs/NOW.md` after every step. Keep it to 30 lines or fewer: the step, what was done, the owner's words verbatim, what comes next, what is waiting for an answer. The template is `template/NOW.md`.
- An instruction from the owner goes into `NOW.md` as a line. When it is done, tick it.
- A new decision goes into the `decided` field of the cell it concerns, with its "why". A decision for the whole product goes into U0.
- Before you edit a cell, read its header and the headers of the cells it links to. If its `in` / `out` changed, fix the header and the test in the same step.
- If the owner changes their mind, change U0 and the headers first, then the code.
- Do not invent wishes. If something is not in the owner's words, ask at the next gate, or write it into `decided` as your own, marked `agent:`.
- If the project grows past what fits in one head (dozens of parts, other teams' systems), say so at a gate. See `GROW.md`.
