# GROW: when the product gets bigger

Cells are built for a product that one person can hold in their head, with an AI agent doing most of the typing. This page covers how to keep that working as the product grows. It does not cover systems built by several teams. For those, this repo has nothing to offer yet.

## 1. More cells

- **One cell, one file, one job.** Split a cell when its `why` names measures that have nothing to do with each other, when its `in` / `out` no longer fit on a line or two, or when you cannot write its test without a long setup.
- **IDs show the shape.** Use dotted children for parts of one area: `U2` for saving data, `U2.1` for saving an expense, `U2.2` for deleting one. Use a letter prefix for each layer if that helps you read the table: `UI1`, `API1`, `DB1`.
- **Split first, then move code.** Write the new cells' headers (with `STUB`), fix the `links` of the cells around them, and run the checker. When it exits 0, move the code across.
- **Look at the graph.** `node efa/cells.mjs --graph` prints the link diagram. A cell with arrows to everything is doing too much. A group of cells that only link to each other may be a separate area. Give it its own ID prefix.

## 2. More measures

- Keep each measure checkable by the owner: open, do, see. "The app is fast" is not a measure. "The list of 1,000 expenses opens in under a second" is one.
- Past about 15 measures, group them under subheadings inside U0, such as `### Adding` and `### Reports`. Subheadings belong to U0, so the checker still reads them.
- A measure no one checks anymore is not deleted quietly. Ask the owner, then move it to "Not doing" with the date and the owner's words.

## 3. More decisions

- A decision about one cell goes into that cell's `decided`, with its "why". The next agent reads it before editing the cell.
- A decision about the whole product goes into U0.
- Mark who decided: `owner: …` or `agent: …`. Owner decisions are never reversed without asking.
- When a bug teaches you something that a file name does not show, add one line to "Traps" in `AGENTS.md`.

## 4. Longer work

- `docs/NOW.md` stays at 30 lines or fewer, whatever the size of the project. Shorten the old parts. Git keeps the history.
- Start every agent session with `NOW.md`, then the headers of the cells you are about to touch and of the cells they link to. A cell header is shorter than its code. That is the point.
- Run `node efa/cells.mjs --strict` before anyone says "done", every time. It exits 1 until every measure is closed and every cell is `done`.

## 5. When it stops fitting

Signs that one U0 is no longer enough:
- the owner cannot read the measures in one sitting;
- different people own different parts and decide different things;
- parts are released on their own schedules.

Then split the product into separate products, each with its own folder, its own U0 and its own measures. Where one product uses another, treat the other as an outside service: describe what you call in `in` / `out`, the way you would describe someone else's API.

## 6. What we do not know yet

On a small project (14 files) we measured cells costing 37.5% more agent actions than plain work, for the same accuracy. We have not measured where, or whether, the extra structure starts to pay off as a project grows. If you measure it, `TRY.md` describes how, and we would like to see the results.
