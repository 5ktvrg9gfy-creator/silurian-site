// Select and delete several notes (9 December 2026). The page sends one DELETE for each
// ticked note and nothing else: there is no bulk route. These tests hold what that means
// for the API, on the real Blob adapter and on the stand-in store: a refused note leaves
// the others deleted, a note another device already deleted counts as deleted, a note
// another device edited is deleted all the same (the existing delete rule, which asks for
// no version and goes on top of whatever is newest), and every delete needs the cookie.

import assert from "node:assert/strict";
import { test } from "node:test";
import { build, call, signedInCookie } from "./helpers.js";

async function make(t, cookie, count) {
  const ids = [];
  for (let i = 0; i < count; i += 1) {
    t.clock.now += 1000;
    const r = await call(t.api.collection.POST, { method: "POST", cookie, body: `Note ${i}\nbody\n` });
    ids.push((await r.json()).id);
  }
  return ids;
}
const del = (t, cookie, id) => call(t.api.item.DELETE, { method: "DELETE", path: `/api/note?id=${id}`, cookie });
const titles = async (t, cookie) => (await (await call(t.api.collection.GET, { path: "/api/notes?view=all", cookie })).json()).notes.map((n) => n.title).sort();

test("ten notes deleted one request each are all gone and the rest are untouched", async () => {
  const t = build();
  const cookie = signedInCookie(t.password);
  const ids = await make(t, cookie, 12);
  for (const id of ids.slice(0, 10)) assert.equal((await del(t, cookie, id)).status, 200);
  assert.deepEqual(await titles(t, cookie), ["Note 10", "Note 11"]);
});

test("a delete that fails leaves that note and does not stop the others", async () => {
  const t = build();
  const cookie = signedInCookie(t.password);
  const ids = await make(t, cookie, 5);
  const real = t.store.remove;
  t.store.remove = async (id, ...rest) => { if (id === ids[2]) throw new Error("storage down"); return real(id, ...rest); };
  const quiet = console.error; console.error = () => {};
  let statuses;
  try { statuses = await Promise.all(ids.map((id) => del(t, cookie, id).then((r) => r.status))); } finally { console.error = quiet; }
  assert.deepEqual(statuses, [200, 200, 500, 200, 200]);
  assert.deepEqual(await titles(t, cookie), ["Note 2"], "only the refused note is left");
  const refused = await del(t, cookie, ids[2]);
  assert.equal(refused.status, 500);
});

test("a note another device deleted first is answered as deleted and nothing is made twice", async () => {
  const t = build();
  const cookie = signedInCookie(t.password);
  const [id] = await make(t, cookie, 1);
  assert.equal((await del(t, cookie, id)).status, 200);
  assert.equal((await del(t, cookie, id)).status, 200, "the same note deleted again is already done");
  assert.deepEqual(await titles(t, cookie), []);
});

test("a note another device edited after the page listed it is still deleted: delete asks for no version", async () => {
  const t = build();
  const cookie = signedInCookie(t.password);
  const [id] = await make(t, cookie, 1);
  const listed = (await (await call(t.api.collection.GET, { path: "/api/notes?view=all", cookie })).json()).notes[0];
  t.clock.now += 60_000;
  const edited = await call(t.api.item.PUT, { method: "PUT", path: `/api/note?id=${id}`, cookie, body: "Edited elsewhere\nnew words\n", headers: { "x-base-updated": listed.updatedAt } });
  assert.equal(edited.status, 200);
  assert.equal((await del(t, cookie, id)).status, 200);
  assert.deepEqual(await titles(t, cookie), []);
});

test("deleting needs the cookie, whatever the note", async () => {
  const t = build();
  const cookie = signedInCookie(t.password);
  const [id] = await make(t, cookie, 1);
  assert.equal((await del(t, undefined, id)).status, 401);
  assert.equal((await titles(t, cookie)).length, 1);
});
