"""Proves the controls on select-and-delete-several can fail (notes-bulk-delete, 9 December 2026).

Each case makes one deliberate break in the page or the store, runs the suites that
should notice it, records which tests failed, and puts the file back from its bytes.
Only the new rules are broken, as asked. Run from the repository root:

    python docs/evidence/notes-page/breakages-bulk-delete.py [words to pick cases]
"""

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SUITES = {
    "page": ([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", "test_notes_page.py", "-k", "SelectAndDelete"], ROOT / "forecast-app"),
    "browser": (["node", "docs/evidence/notes-page/browser-check-bulk-delete.mjs"], ROOT),
    "node": (["node", "--test", "notes-tests/bulk-delete.test.js", "notes-tests/blob-store.test.js"], ROOT),
    "budget": (["node", "--test", "notes-tests/blob-budget.test.js"], ROOT),
}


def run(name: str) -> list[str]:
    command, cwd = SUITES[name]
    try:
        result = subprocess.run(command, cwd=cwd, capture_output=True, text=True, timeout=400)
    except subprocess.TimeoutExpired:
        return ["the run did not finish"]
    out = result.stdout + result.stderr
    if name == "page":
        return re.findall(r"^(?:FAIL|ERROR): (\w+)", out, re.MULTILINE)
    if name == "browser":
        red = re.findall(r"^FAIL (.+)$", out, re.MULTILINE)
        return red or (["the run stopped early"] if result.returncode != 0 else [])
    return re.findall(r"^\s*not ok \d+ - (.+)$", out, re.MULTILINE)


P = "notes/index.html"
S = "api/_lib/store.js"
CASES = [
    ("page: Escape no longer cancels selection mode", P, 'if (event.key !== "Escape" || !selecting || bulkBusy) { return; }', 'if (event.key !== "Esc" || !selecting || bulkBusy) { return; }', ["page", "browser"]),
    ("page: a refused note is unticked", P, "if (!response.ok) { failed.push(id); return; }", "if (!response.ok) { failed.push(id); delete picked[id]; return; }", ["page", "browser"]),
    ("page: selection mode ends even when some fail", P, "      if (failed.length === 0) {\n        endSelect();", "      if (true) {\n        endSelect();", ["page", "browser"]),
    ("page: the partial failure message changes its words", P, 'done + " deleted. "', 'done + " removed. "', ["page", "browser"]),
    ("page: Delete is on while nothing is ticked", P, '$("select-delete").disabled = ids.length === 0 || bulkBusy;', '$("select-delete").disabled = bulkBusy;', ["page", "browser"]),
    ("page: the count includes notes out of view", P, "function pickedIds() { return shownIds.filter(function (id) { return picked[id] === true; }); }", "function pickedIds() { return Object.keys(picked); }", ["page"]),
    ("page: the list is not padded for the bar", P, '$("list").style.paddingBottom = selecting && !bar.hidden ? bar.offsetHeight + 16 + "px" : "";', '$("list").style.paddingBottom = "";', ["page", "browser"]),
    ("page: tapping a row opens it as well as ticking it", P, '    event.preventDefault();\n    var id = li.getAttribute("data-id");', '    var id = li.getAttribute("data-id");', ["page", "browser"]),
    ("page: one note asks the plural question", P, '$("select-confirm-text").textContent = n === 1 ? "Delete 1 note?" :', '$("select-confirm-text").textContent = n === 1 ? "Delete 1 notes? This cannot be undone." :', ["page", "browser"]),
    ("page: every delete is sent at once", P, "var BULK_AT_ONCE = 4;", "var BULK_AT_ONCE = 500;", ["page"]),
    ("page: the row buttons stay in selection mode", P, '  #list[data-selecting="true"] .row-actions { display: none; }\n', "", ["page", "browser"]),
    ("page: changing view leaves selection mode on", P, "    routeSeq += 1;\n    endSelect();", "    routeSeq += 1;", ["page"]),
    ("page: Select all takes only the first note", P, 'shownIds.forEach(function (id) { picked[id] = true; }); }\n    $("select-confirm").hidden = true;', 'picked[shownIds[0]] = true; }\n    $("select-confirm").hidden = true;', ["browser"]),
    ("store: a note already deleted is an error to delete again", S, "        if (!newest || newest.deleted) return;", "        if (!newest) return;\n        if (newest.deleted) throw new Error(\"already\");", ["node"]),
    ("store: a delete costs a second read of the note", S, '        const newest = await newestOf(id, { atLeast: "9999" });\n        if (!newest || newest.deleted) return;', '        await newestOf(id, { atLeast: "9999" });\n        const newest = await newestOf(id, { atLeast: "9999" });\n        if (!newest || newest.deleted) return;', ["budget"]),
]


def main() -> int:
    only = sys.argv[1:]
    for name in SUITES:
        failing = run(name)
        if failing:
            print(f"BASE {name} is not green: {failing}")
            return 2
    print("base: every suite is green before any break\n")
    missed = ran = 0
    for what, file, find, replace, suites in CASES:
        if only and not any(word in what for word in only):
            continue
        ran += 1
        path = ROOT / file
        original = path.read_bytes()
        text = original.decode("utf-8")
        if text.count(find) != 1:
            print(f"SKIP  {what}: the text to break was found {text.count(find)} times")
            missed += 1
            continue
        try:
            path.write_text(text.replace(find, replace), encoding="utf-8")
            failing = []
            for name in suites:
                failing += run(name)
        finally:
            path.write_bytes(original)
        if not failing:
            missed += 1
        print(f"{'CAUGHT' if failing else 'MISSED'} {what}\n         {len(failing)} failed: {'; '.join(failing[:3])}{' ...' if len(failing) > 3 else ''}")
    print(f"\n{ran - missed} of {ran} deliberate breaks were caught")
    return 1 if missed else 0


if __name__ == "__main__":
    sys.exit(main())
