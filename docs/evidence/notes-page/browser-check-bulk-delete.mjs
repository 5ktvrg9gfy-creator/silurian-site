// Local browser run of select and delete several notes (notes-bulk-delete, 9 December 2026).
// Run from the repository root:  node docs/evidence/notes-page/browser-check-bulk-delete.mjs
// The real page and the real API over the real Blob adapter on an in-memory stand-in, in
// Chromium through Playwright. A request for a note listed in `refuse` is answered 500 the
// way a storage error is, so partial failure is real on the wire. It proves the page's own
// code and the routes. It does not touch Vercel, and no finger was used (touch is emulated).
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { createNotesApi } from '../../../api/_lib/notes-api.js';
import { createBlobStore } from '../../../api/_lib/store.js';
import { ENVIRONMENT_VARIABLE } from '../../../api/_lib/gate.js';
import { countingSdk } from '../../../notes-tests/counting-sdk.js';

const require = createRequire(existsSync('/opt/node22/lib/node_modules/playwright') ? '/opt/node22/lib/node_modules/' : process.cwd() + '/');
const { chromium } = require('playwright');
const ROOT = new URL('../../../', import.meta.url).pathname;
const password = 'pw-' + randomBytes(12).toString('hex');
const counter = countingSdk({ clock: { get now() { return Date.now(); } } });
const env = { [ENVIRONMENT_VARIABLE]: password };
const fresh = () => createNotesApi({ store: createBlobStore(counter.sdk, { now: () => Date.now() }), env });
const routes = { '/api/login': 'login', '/api/session': 'session', '/api/notes': 'collection', '/api/labels': 'labels', '/api/note': 'item' };
const refuse = new Set();       // note ids whose DELETE answers 500
const types = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };
let deletes = 0;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:8771');
  const name = routes[url.pathname];
  if (name) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    if (req.method === 'DELETE' && name === 'item') {
      deletes += 1;
      if (refuse.has(url.searchParams.get('id'))) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"x"}'); return; }
    }
    const api = fresh();
    const route = name === 'login' ? { POST: api.login } : name === 'session' ? { GET: api.session, DELETE: api.signOut } : api[name];
    const quiet = console.error; console.error = () => {};
    let response;
    try { response = await route[req.method](new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'DELETE'].includes(req.method) ? undefined : body })); } finally { console.error = quiet; }
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  const path = url.pathname === '/notes' ? 'notes/index.html' : url.pathname.slice(1);
  const file = ROOT + path;
  if (!existsSync(file) || path.startsWith('..')) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(8771, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:8771';
let failures = 0; let observed = 0;
const check = (name, ok, detail = '') => { observed += 1; if (!ok) failures += 1; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };

const browser = await chromium.launch({ executablePath: ['/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(existsSync) });
async function device(width = 1100, height = 800, touch = false) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/notes');
  await page.waitForSelector('#login:not([hidden])');
  await page.fill('#password', password);
  await page.click('#login-submit');
  await page.waitForSelector('#list:not([hidden])');
  return { page, context, errors };
}
async function seed(d, count, prefix = 'Note') {
  const ids = [];
  for (let i = 1; i <= count; i += 1) {
    const r = await d.page.evaluate(async (text) => { const x = await fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: text }); return x.json(); }, `${prefix} ${i}\nbody ${i}\n`);
    ids.push(r.id);
  }
  return ids;
}
const reload = async (d) => { await d.page.reload(); await d.page.waitForSelector('#list:not([hidden])'); await d.page.waitForSelector('#notes > li, #empty:not([hidden])'); };
const count = (d) => d.page.locator('#notes > li').count();
const bar = (d) => d.page.locator('#select-bar');

// ---- 1. an empty list has no Select button
const A = await device();
await A.page.waitForSelector('#empty:not([hidden])');
check('no notes: there is no Select button', await A.page.locator('#select-button').isHidden());

// ---- 2. entering selection mode
const ids = await seed(A, 12);
await reload(A);
check('12 notes listed', (await count(A)) === 12);
const head = await A.page.evaluate(() => { const b = document.getElementById('select-button').getBoundingClientRect(); const h = document.getElementById('list-heading').getBoundingClientRect(); return { sameLine: Math.abs((b.top + b.height / 2) - (h.top + h.height / 2)) < 12, text: document.getElementById('select-button').textContent, height: b.height }; });
check('a Select button sits beside the heading, 44px tall', head.sameLine && head.text === 'Select' && head.height >= 44, JSON.stringify(head));
check('the bar is not there before Select', await bar(A).isHidden());
check('the row archive and bin buttons are showing before Select', (await A.page.locator('.row-delete:visible').count()) === 12);
await A.page.click('#select-button');
check('the bar is showing and reads 0 selected', (await bar(A).isVisible()) && (await A.page.textContent('#select-count')) === '0 selected');
check('Delete is off while nothing is ticked', await A.page.locator('#select-delete').isDisabled());
const geom = await A.page.evaluate(() => { const box = document.querySelector('.pick').getBoundingClientRect(); const b = document.getElementById('select-bar').getBoundingClientRect(); return { w: box.width, h: box.height, barBottom: b.bottom, vh: innerHeight, fixed: getComputedStyle(document.getElementById('select-bar')).position, binShown: [...document.querySelectorAll('.row-actions')].some((e) => getComputedStyle(e).display !== 'none') }; });
check('each row shows a 44px tick box', geom.w >= 44 && geom.h >= 44, JSON.stringify(geom));
check('the row archive and bin buttons are hidden in selection mode', !geom.binShown);
check('the bar is fixed at the bottom of the screen', geom.fixed === 'fixed' && Math.abs(geom.barBottom - geom.vh) < 1);
check('the Select button goes while selecting', await A.page.locator('#select-button').isHidden());

// ---- 3. tapping a row ticks it and does not open it
const hashBefore = await A.page.evaluate(() => location.hash);
await A.page.locator('#notes .note-link').nth(0).click();
await A.page.locator('#notes .note-link').nth(1).click();
check('tapping a row ticks it and does not open it', (await A.page.textContent('#select-count')) === '2 selected' && (await A.page.evaluate(() => location.hash)) === hashBefore && await A.page.locator('#list').isVisible());
await A.page.locator('#notes .pick').nth(2).click();
check('the tick box itself ticks once, not twice', (await A.page.textContent('#select-count')) === '3 selected');
await A.page.locator('#notes .note-link').nth(1).click();
check('tapping a ticked row unticks it', (await A.page.textContent('#select-count')) === '2 selected');
check('a partial selection shows Select all as mixed and Delete is on', (await A.page.evaluate(() => document.getElementById('select-all').indeterminate)) && !(await A.page.locator('#select-delete').isDisabled()));

// ---- 4. Select all, Delete asks once
await A.page.check('#select-all');
check('Select all ticks every note in the view', (await A.page.textContent('#select-count')) === '12 selected' && (await A.page.locator('#notes .pick input:checked').count()) === 12);
await A.page.uncheck('#select-all');
check('Select all again clears them', (await A.page.textContent('#select-count')) === '0 selected');
await A.page.locator('#notes .note-link').nth(0).click();
await A.page.click('#select-delete');
check('one note asks "Delete 1 note?"', (await A.page.textContent('#select-confirm-text')) === 'Delete 1 note?' && (await A.page.textContent('#select-confirm-yes')) === 'Delete 1 note');
await A.page.click('#select-keep');
check('Keep closes the question and deletes nothing', (await A.page.locator('#select-confirm').isHidden()) && (await count(A)) === 12 && deletes === 0);
await A.page.check('#select-all');
await A.page.click('#select-delete');
check('twelve ask "Delete 12 notes? This cannot be undone."', (await A.page.textContent('#select-confirm-text')) === 'Delete 12 notes? This cannot be undone.' && (await A.page.textContent('#select-confirm-yes')) === 'Delete 12 notes');
await A.page.keyboard.press('Escape');
check('Escape on the question is Keep: the question closes, the selection stays', (await A.page.locator('#select-confirm').isHidden()) && (await bar(A).isVisible()) && (await A.page.textContent('#select-count')) === '12 selected');
await A.page.keyboard.press('Escape');
check('Escape again cancels selection mode and keeps every note', (await bar(A).isHidden()) && (await count(A)) === 12 && (await A.page.locator('#select-button').isVisible()) && deletes === 0);
check('after Cancel the row buttons are back and nothing is ticked', (await A.page.locator('.row-delete:visible').count()) === 12 && (await A.page.locator('#notes .pick input:checked').count()) === 0);

// ---- 5. partial failure: two refused
refuse.add(ids[3]); refuse.add(ids[7]);
await A.page.click('#select-button');
await A.page.check('#select-all');
await A.page.click('#select-delete');
await A.page.click('#select-confirm-yes');
await A.page.waitForSelector('#select-message:not([hidden])');
const partial = await A.page.textContent('#select-message');
check('partial failure says "10 deleted. 2 could not be deleted."', partial === '10 deleted. 2 could not be deleted.', partial);
check('the two refused stay on screen and still ticked, the bar stays', (await count(A)) === 2 && (await A.page.locator('#notes .pick input:checked').count()) === 2 && (await A.page.textContent('#select-count')) === '2 selected' && (await bar(A).isVisible()));
check('ten were deleted on the server', (await A.page.evaluate(async () => (await (await fetch('/api/notes?view=all')).json()).notes.length)) === 2);
refuse.clear();
await A.page.click('#select-delete');
await A.page.click('#select-confirm-yes');
await A.page.waitForFunction(() => document.getElementById('select-bar').hidden);
check('retrying the two succeeds and ends selection mode', (await count(A)) === 0 && (await A.page.locator('#empty').isVisible()) && /2 notes deleted/.test(await A.page.textContent('#flash-text')), await A.page.textContent('#flash-text'));
check('the message bar says how many were deleted', (await A.page.textContent('#flash-text')) === '2 notes deleted.');

// ---- 6. two devices: B deletes one A has ticked, and edits another
const ids2 = await seed(A, 5, 'Clash');
await reload(A);
const B = await device();
await A.page.click('#select-button');
await A.page.check('#select-all');
// B deletes the first and edits the second after A listed them.
await B.page.evaluate(async (id) => { await fetch('/api/note?id=' + id, { method: 'DELETE' }); }, ids2[0]);
const info = await B.page.evaluate(async (id) => { const r = await fetch('/api/note?id=' + id); await r.text(); return r.headers.get('x-note-updated'); }, ids2[1]);
const edit = await B.page.evaluate(async ({ id, base }) => (await fetch('/api/note?id=' + id, { method: 'PUT', headers: { 'content-type': 'text/plain', 'x-base-updated': base }, body: 'Edited on B\nnew\n' })).status, { id: ids2[1], base: info });
check('device B deleted one and edited one of the five A has ticked', edit === 200);
await A.page.click('#select-delete');
await A.page.click('#select-confirm-yes');
await A.page.waitForFunction(() => document.getElementById('select-bar').hidden);
check('device A deletes all five: the one B deleted counts as deleted, the one B edited is deleted under the existing rule', (await count(A)) === 0 && (await A.page.textContent('#flash-text')) === '5 notes deleted.');
check('nothing is left on the server', (await A.page.evaluate(async () => (await (await fetch('/api/notes?view=all')).json()).notes.length)) === 0);
await B.context.close();

// ---- 7. single archive and delete outside selection mode are unchanged
const ids3 = await seed(A, 3, 'Single');
await reload(A);
await A.page.locator('.row-delete').first().click();
check('single delete still asks its own question', (await A.page.locator('#notes .confirm:visible').count()) === 1 && /Delete this note\?/.test(await A.page.locator('#notes .confirm:visible p').textContent()));
await A.page.locator('#notes .confirm:visible .confirm-yes').click();
await A.page.waitForFunction(() => document.querySelectorAll('#notes > li').length === 2);
await A.page.locator('.row-archive').first().click();
await A.page.waitForFunction(() => document.querySelectorAll('#notes > li').length === 1);
check('single delete and single archive still work', (await A.page.textContent('#flash-text')) === 'Note archived.');

// ---- 8. search results can be selected, the Archive too
await A.page.fill('#search', 'Single');
await A.page.waitForFunction(() => document.getElementById('list-heading').textContent === 'Search results');
await A.page.click('#select-button');
check('Select works on search results and means the notes shown', (await A.page.locator('#notes .pick').count()) >= 1);
await A.page.check('#select-all');
const shown = await count(A);
check('Select all counts the notes in the search result', (await A.page.textContent('#select-count')) === shown + ' selected');
await A.page.click('#select-cancel');
await A.page.fill('#search', '');
await A.page.goto(BASE + '/notes#archive');
await A.page.waitForSelector('#list:not([hidden])');
await A.page.waitForFunction(() => document.getElementById('list-heading').textContent === 'Archive');
await A.page.waitForSelector('#notes > li');
await A.page.click('#select-button');
check('Select works in the Archive', (await bar(A).isVisible()) && (await A.page.textContent('#select-count')) === '0 selected');
await A.page.goto(BASE + '/notes');
await A.page.waitForSelector('#list:not([hidden])');
check('leaving the view ends selection mode', await bar(A).isHidden());
check('no page errors on the wide screen', A.errors.length === 0, A.errors.join(' | '));
await A.context.close();

// ---- 9. phone width: 320px, a finger
const P = await device(320, 640, true);
const pids = await seed(P, 14, 'Phone note with a title long enough to wrap onto more than one line at three twenty');
await reload(P);
const total = await count(P);
await P.page.tap('#select-button');
await P.page.tap('#select-all');
const phone = await P.page.evaluate(() => {
  const b = document.getElementById('select-bar').getBoundingClientRect();
  const rows = [...document.querySelectorAll('#notes > li')];
  const last = rows[rows.length - 1].getBoundingClientRect();
  const targets = [...document.querySelectorAll('#select-bar button, #select-bar label, .pick')].filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.height); });
  return { sideways: document.documentElement.scrollWidth > innerWidth, barTop: b.top, barBottom: b.bottom, barLeft: b.left, barRight: b.right, vh: innerHeight, lastBottomDocument: last.bottom + scrollY, pad: parseFloat(getComputedStyle(document.getElementById('list')).paddingBottom), minTarget: Math.min(...targets), height: b.height, docHeight: document.documentElement.scrollHeight };
});
check('320px: nothing scrolls sideways with the bar showing', !phone.sideways && phone.barLeft === 0 && phone.barRight <= 320, JSON.stringify(phone));
await P.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
const atEnd = await P.page.evaluate(() => { const rows = [...document.querySelectorAll('#notes > li')]; const last = rows[rows.length - 1].getBoundingClientRect(); const b = document.getElementById('select-bar').getBoundingClientRect(); return { lastBottom: last.bottom, barTop: b.top }; });
check('320px: scrolled to the end, the bar does not cover the last row', atEnd.lastBottom <= atEnd.barTop, JSON.stringify(atEnd));
check('320px: every tick box and bar button is at least 44px tall', phone.minTarget >= 44, 'smallest ' + phone.minTarget);
await P.page.tap('#select-delete');
const phoneConfirm = await P.page.evaluate(() => ({ sideways: document.documentElement.scrollWidth > innerWidth, barTop: document.getElementById('select-bar').getBoundingClientRect().top, vh: innerHeight, text: document.getElementById('select-confirm-text').textContent }));
check('320px: the question fits, nothing scrolls sideways', !phoneConfirm.sideways && phoneConfirm.barTop >= 0 && phoneConfirm.text === `Delete ${total} notes? This cannot be undone.`, JSON.stringify(phoneConfirm));
await P.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
const confirmEnd = await P.page.evaluate(() => { const rows = [...document.querySelectorAll('#notes > li')]; return rows[rows.length - 1].getBoundingClientRect().bottom <= document.getElementById('select-bar').getBoundingClientRect().top; });
check('320px: with the question open the bar still does not cover the last row', confirmEnd);
await P.page.tap('#select-confirm-yes');
await P.page.waitForFunction(() => document.getElementById('select-bar').hidden);
check('320px: every note in the view deleted on a phone', (await count(P)) === 0 && (await P.page.textContent('#flash-text')) === `${total} notes deleted.`);
check('320px: no page errors', P.errors.length === 0, P.errors.join(' | '));
await P.context.close();

// ---- 10. idle cost: nothing asks the server while selection mode sits open
const I = await device();
await seed(I, 3, 'Idle');
await reload(I);
await I.page.click('#select-button');
const before = counter.snapshot();
await I.page.waitForTimeout(4000);
const idle = counter.since(before);
check('selection mode open and idle costs nothing', idle.advanced === 0 && idle.simple === 0, JSON.stringify(idle));
await I.context.close();

console.log(`\n${observed} observations, ${failures} failed`);
await browser.close(); server.close();
process.exit(failures || observed < 40 ? 1 : 0);
