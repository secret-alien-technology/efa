# NOW — "My expenses"

No more than 30 lines. Shorten the old.

**Step:** 4, acceptance — shown to the owner, waiting for "accepted"

## Done
- Step 1: U0 (measures M-1…M-12, "Owner acceptance by hand", decisions), frames in `screens/`; two rounds of corrections. Step 2: skeleton, 14 cells.
- Step 3, blocks 1–5: all 14 cells "done"; the live check `test/window.mjs` (Edge without a window) is in the U3.1 test.
- Block 5 gate corrections (U3.1 `public/style.css`, the U3.1 test, the frame `screens/main.html`): 1) the toast up to 511 px in two lines, the whole text, 80 px; 2) "×" is always grey; the colour in the screenshot came from ClearType, not from focus — screenshots now use `--disable-lcd-text`; 3) field labels +6 px, the focus ring does not touch the label; 4) live page at 375: width 375, nothing sticks out sideways; 5) 375 screenshots in the report order.
- Step 4: the cells check with tests → 0, measures 12/12, cells 14/14 done; `npm test` 109/109; start with `PORT=3001` checked by requests.

## Owner's words, verbatim
- Round 1: "Yes, with corrections". Round 2: "Yes, with corrections. Next — after corrections 1–3." "375 px — a check of the window width, not a phone… Leave M-8 as it is."
- "Check the port before your own start."
- Block 1 gate: "Do not count 375 px as done until there is a screenshot of the live page at 375×667". "Until CSV works, hide the button or make it inactive." The date — "We will check at acceptance."
- Block 5 gate: "Yes, with corrections". "Do corrections 1–3 before acceptance, 4–5 can be in the same pass." "If it is about focus, the cross must have no yellow at all." "Acceptance by hand (P12, do not pass CSV off as 'readable')…" A new showing of block 5 is not needed — the corrections go as screenshots in the acceptance report.

## Owner's assignments
- [ ] Run the project by `../../METHOD.md` (until "accepted")
- [x] Expense tracking: add, list, monthly report, CSV; local, Node.js
- [x] Corrections of rounds 1–2, block 1 gate, block 5 gate (1–5)
- [ ] Owner acceptance by hand: CSV by double-click in Excel, import into Google Sheets, the date field on his Windows

## Next
- After "accepted" — the project is handed over. Acceptance remarks — corrections by section 5 (first U0 and the headers, then the code).

## Waiting for the owner's answer
- "accepted" / corrections; the results of the three checks by hand.
- The "×" gets an amber ring when reached with Tab, like all buttons (the rule "amber on the focus ring"). Removing that too is one line of CSS (a white border on the "×").
