# <Product>: map for the agent

We work by EFA: `efa/METHOD.md`, with the exact format in `efa/CELL.md`.
The spec is the U0 cell below plus the `@cell` headers in the code files. Check: `node efa/cells.mjs`.
(If your agent reads its instructions from a different file, put one line there: `Read AGENTS.md.`)

## Start of every session
1. Read `docs/NOW.md`: the current step, what is done, what comes next, what is waiting for the owner.
2. Continue from the step written there. Do not pass a gate without the owner's "yes".

## U0 <Product>
Goal: <one sentence, in the owner's words>

Measures of done (each is closed by at least one cell):
- M-1 <I open → I do → I see>
- M-2 …

Not doing: <boundaries>

Owner's words, verbatim:
- "…"

Product-wide decisions (with "why"):
- …

## Cells
`node efa/cells.mjs --tests --print` writes this table. Do not edit it by hand.
<!-- cells:start -->
<!-- cells:end -->

## Entry point and commands
- start: `…`
- tests: `node --test`
- check cells: `node efa/cells.mjs --tests`

## Traps
Things that are easy to break and that you cannot see from a file name. Add one after every bug you find.
- …
