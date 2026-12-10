# Notes: select and delete several, open questions

Branch `notes-bulk-delete`, 9 December 2026. Three questions, none blocking the Preview.

## Q1. The brief says each note goes through "the existing delete rule and revision check". The existing delete has no revision check.

- **What it blocks.** Nothing built. It decides what a two-device clash means.
- **What is true.** `DELETE /api/note` takes no `X-Base-Updated`. The store's `remove` makes a removed revision on top of whatever is newest, so a note another device edited after this page listed it is deleted anyway, and a note another device already deleted is answered as done with no second revision. Only saves, label changes and archive changes carry a version. So a clash on a selected note has three outcomes, each held by `notes-tests/bulk-delete.test.js` and by the browser check: deleted on the other device first (counted as deleted), edited on the other device (deleted, the edit is under the removed revision), refused by the store (stays ticked and counted in "M could not be deleted").
- **Recommended default.** Keep it. It is the rule a single delete already follows, the confirmation names the notes being deleted, and changing delete to refuse on a newer version would change single delete too, which the brief says stays exactly as now.
- **Cost if wrong.** A note edited on the phone a minute ago is deleted from the PC without a warning. Fixing it means a version on `DELETE` for both single and several, and a clash message, which is a separate change.

## Q2. Blob cost of deleting several.

- **What it blocks.** Nothing.
- **What is true.** Measured on 9 December 2026 on instances that remember nothing: deleting 1 note is 2 advanced and 2 simple operations, 10 notes is 20 and 20, 50 notes is 100 and 100. It is linear because each note is its own DELETE, as the brief asks. The page asks for no list afterwards. An idle window in selection mode costs zero (browser check). The typical day is 73 advanced operations, so one 50-note clear-out is more than a day.
- **Recommended default.** Accept. Clearing out is rare and the Pro plan figure accepted on 25 October 2026 holds it.
- **Cost if wrong.** A habit of clearing hundreds at a time would use the month's operations. The fix is one route that removes many notes in one request and lists once, which this brief does not ask for.

## Q3. After a full success there is no Undo.

- **What it blocks.** Nothing.
- **What is true.** The brief says "This cannot be undone", so the message bar says "N notes deleted." with no Undo, unlike archive.
- **Recommended default.** Keep it as briefed.
- **Cost if wrong.** A wrong tick is final once confirmed. The confirmation names the count only, not the titles.
