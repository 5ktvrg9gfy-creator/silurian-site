# Notes: select and delete several, evidence

Branch `notes-bulk-delete`, product owner ruling 9 December 2026. Rule text is in `CLAUDE.md` section 3, questions in `docs/notes-bulk-delete-open-questions.md` (Q1 to Q3, accepted as recorded on 10 December 2026).

## What was run

- `npm test`: 291 of 291 (285 before).
- `python -m unittest discover -s tests` from `forecast-app/`: 430 run (417 before). The 3 errors are `test_access_gate`, `test_app_manifest` and `test_stage_consistency`, which fail to import `fastapi` in the build container and fail the same on clean `main`. They are an environment gap, not a result of this change.
- `docs/evidence/notes-page/browser-check-bulk-delete.mjs`: 46 observations, 0 failed (`browser-check-bulk-delete-run.txt`). Covers selection mode, tapping a row, Select all, the question for 1 and many, Keep, Escape twice, two notes refused on the wire and kept ticked then retried, a second device deleting and editing notes the first had ticked, single delete and archive unchanged, Select in search results and the Archive, 320px with a touch device (no sideways scroll, last row clear of the bar with and without the question open, targets 44px), and an idle window costing 0.
- `docs/evidence/notes-page/breakages-bulk-delete.py`: 15 of 15 deliberate breaks caught (`breakages-bulk-delete-run.txt`).
- Cost, from `notes-tests/blob-budget.json`: deleting 1, 10 and 50 notes is 2 and 2, 20 and 20, 100 and 100 (advanced and simple), 2 and 2 for each note.

## Vercel Preview

Reported by the product owner on 10 December 2026, on the phone and the PC, every step passing: Select with tick boxes and the bottom bar, the last row clear of the bar, Delete then Keep deleting nothing, Cancel and Escape, bulk delete with "2 notes deleted.", Select all with the count following, single bin and archive unchanged, and Select inside the Archive and search results. This is the product owner's report; no build session observed it.

## Not run

A finger on a real phone by the build session (touch was emulated), the dark theme by eye, and a real Blob store.

## Production check, after merge

1. Open `/notes` signed in. Confirm **Select** shows beside "Notes" and the page is otherwise as before.
2. Make two throwaway notes, press Select, tick both, Delete, confirm. Expect "2 notes deleted." and an empty list.
3. Press Select then Cancel on a real list and confirm nothing is deleted and the bin and archive buttons return.
4. On the phone, confirm the bar does not cover the last row and nothing scrolls sideways.
5. In the Vercel usage view, confirm the Blob advanced operations rose by about 2 for each note deleted and no more.
