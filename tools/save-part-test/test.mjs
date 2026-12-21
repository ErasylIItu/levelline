// Checks "send only the changed lesson": the real site code and the real migration on a database in memory.
//   node test.mjs <folder with node_modules/@electric-sql/pglite> [old cloud.js to compare with]
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
const { PGlite } = await import(pathToFileURL(path.join(process.argv[2], 'node_modules/@electric-sql/pglite/dist/index.js')));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), mig = f => fs.readFileSync(`${root}/supabase/migrations/${f}.sql`, 'utf8');
const T = '7a33a8cd-f0c6-4639-9fb4-056f6dab5c46', S1 = '00000000-0000-4000-8000-000000000001';
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema pilot_private; create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function pilot_private.require_teacher() returns uuid language plpgsql as $$ begin
    if auth.uid() is distinct from '${T}'::uuid then raise exception 'no' using errcode = '42501'; end if; return auth.uid(); end $$;
  create table pilot_private.prototype_workspaces (teacher_id uuid primary key, revision integer not null default 0, content jsonb not null default '{}');
  create function pilot_private.noop() returns trigger language plpgsql as $$ begin return null; end $$;
  create trigger sync_touch after update on pilot_private.prototype_workspaces for each row execute function pilot_private.noop();
  create function public.prototype_save(p_revision integer, p_content jsonb) returns integer language plpgsql security definer as $$
    declare r integer; begin if octet_length(p_content::text) > 12500000 then raise exception 'Invalid workspace' using errcode = '22023'; end if;
    insert into pilot_private.prototype_workspaces (teacher_id) values (auth.uid()) on conflict do nothing;
    update pilot_private.prototype_workspaces set content = p_content, revision = revision + 1 where teacher_id = auth.uid() and revision = p_revision returning revision into r;
    if not found then raise exception 'Workspace changed in another session' using errcode = '40001'; end if; return r; end $$;`);
await db.exec(mig('20261213000100_workspace_pieces'));
const part = mig('20261218000100_save_part');
await db.exec(`select set_config('test.uid', '${T}', false)`);
const stored = async () => (await db.query('select revision, content from pilot_private.prototype_workspaces')).rows[0];
const canon = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);

// One browser tab: the real scripts with a page that does nothing.
const any = () => new Proxy(function () {}, { get: (o, p) => p === Symbol.toPrimitive ? () => '' : p === 'then' ? undefined : p === 'length' ? 0 : p === Symbol.iterator ? [][Symbol.iterator] : any(), apply: () => any(), construct: () => any(), set: () => true });
function tab(cloudFile = `${root}/prototype-r21/cloud.js`) {
  const net = { sent: [], mode: null, after: null };
  const client = { auth: { getSession: async () => ({ data: { session: { user: { user_metadata: {} } } } }), signOut: async () => ({}) }, storage: any(),
    async rpc(name, args) {
      net.sent.push({ name, size: JSON.stringify(args ?? {}).length, args });
      const write = name.startsWith('prototype_save') && name !== 'prototype_save_personal', mode = write ? net.mode : null;
      if (mode) net.mode = null;
      const lost = { error: new TypeError('Failed to fetch') };
      if (mode === 'never arrived') return lost;
      try {
        let data;
        if (name === 'prototype_version') data = 1;
        else if (name === 'prototype_save_personal') data = null;
        else if (name === 'prototype_state') {
          const w = await stored(), c = w?.content ?? {};
          data = { actor: T, teacher: true, revision: w?.revision ?? 0, materials: c.materials ?? [], events: c.events ?? [], lessons: c.lessons ?? {}, classes: (c.classes ?? []).map(x => ({ ...x, students: [S1] })),
            users: [{ id: T, name: 'T', role: 'teacher' }, { id: S1, name: 'S', role: 'student' }], answers: {}, comments: {}, lessonCompletions: {}, coldLessons: [], lessonSummary: {}, personal: {} };
        } else {
          const [a, b] = Object.values(args), key = Object.keys(args)[1];
          data = (await db.query(`select public.${name}(p_revision => $1, ${key} => $2) as r`, [a, b])).rows[0].r;
        }
        if (net.after && write) { const f = net.after; net.after = null; await f(); }
        return mode === 'answer lost' ? lost : { data: JSON.parse(JSON.stringify(data ?? null)) };
      } catch (e) { return { error: { code: /does not exist/.test(e.message) && /prototype_save_part|prototype_state_lean/.test(e.message) ? 'PGRST202' : e.code, message: e.message }, status: 400 }; }
    } };
  const g = { console, setTimeout: (f, ms) => { const t = setTimeout(f, Math.min(ms || 0, 3e8)); t.unref?.(); return t; }, clearTimeout, setInterval: () => 0, clearInterval() {}, structuredClone, URL, URLSearchParams, Blob, FormData, AbortController, DOMException, crypto, TextEncoder, fetch: async () => { throw new Error('no net'); },
    navigator: { onLine: true }, location: { pathname: '/', origin: 'http://x', hash: '', search: '', href: 'http://x/' }, document: any(), localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, LEVEL_LINE_USE_SUPABASE: true, IntersectionObserver: any(), ResizeObserver: any(), MutationObserver: any(), Image: any(), Audio: any(), indexedDB: { open() { const r = {}; queueMicrotask(() => r.onerror?.()); return r; } }, requestAnimationFrame: () => 0, __client: client };
  g.window = g.globalThis = g; vm.createContext(g);
  for (const f of ['i18n', 'i18n-kk', 'i18n-en', 'core', 'rich', 'recordings', 'exercises', 'extras', 'words', 'vocab', 'verbs', 'games2', 'teacher', 'reorder', 'student', 'roles']) vm.runInContext(fs.readFileSync(`${root}/prototype-r21/${f}.js`, 'utf8'), g, { filename: f });
  vm.runInContext(fs.readFileSync(cloudFile, 'utf8') + `
    loadSupabase = async () => ({ createClient: () => __client }); toast = () => {}; showConflict = () => {};
    globalThis.start = async () => { Cloud = await openCloud(); await Cloud.refresh(); };
    globalThis.run = code => eval(code);`, g, { filename: 'cloud' });
  return Object.assign(net, { run: c => g.run(c), start: () => g.start(), last: () => net.sent.filter(x => /^prototype_save(_part)?$/.test(x.name)) });
}
// The whole content as the code before this change would store it.
const oldCode = process.argv[3] && tab(process.argv[3]);
async function same(t, what) {
  const { content } = await stored(), { format, ...rest } = content;
  const mine = JSON.parse(t.run(`JSON.stringify(S, (k, v) => v)`));
  assert.equal(canon(rest.lessons), canon(mine.lessons), what + ': lessons');
  if (oldCode) { oldCode.run('S = ' + JSON.stringify(mine)); assert.equal(canon(rest), canon(JSON.parse(oldCode.run('JSON.stringify(cloudWorkspace(S))'))), what + ': same as the old saving'); }
  const pieces = (await db.query('select lesson_id, keys, public from pilot_private.workspace_lessons')).rows;
  assert.equal(pieces.length, Object.keys(mine.lessons).length, what + ': pieces for students');
  for (const p of pieces) assert.equal(canon([p.keys, p.public]), canon([content.keys[p.lesson_id], content.publicLessons[p.lesson_id]]), what);
  console.log('ok  ' + what);
}
const make = `(n, big) => { const types = Object.keys(T);
  for (let i = 0; i < n; i++) { const id = 'l' + i; S.lessons[id] = { id, title: 'Lesson ' + i, overview: '', sections: [{ id: 's' + i, title: 'A', skill: '', ex: types.map((t, k) => ({ id: 'e' + i + '_' + k, type: t, title: t, hidden: i % 40 === k, data: T[t].def() })) }] };
    if (big) S.lessons[id].sections[0].ex.push({ id: 'b' + i, type: 'note', title: '', data: { color: 'blue', text: ('word' + i + ' ').repeat(big) } });
    S.materials.push({ id: 'm' + i, type: 'lesson', lid: id, title: 'Lesson ' + i, parent: null }); }
  S.classes = [{ id: 'c1', teacherId: '${T}', title: 'A2', students: ['${S1}'], lessons: [{ id: 'l0', open: true }] }]; S.lessons.l2.sections[0].ex.filter(e => e.type === 'test').forEach(e => { e.data.final = true; e.final = true; }); return types.length; }`;
const edit = (t, id, text) => t.run(`S.lessons['${id}'].title = ${JSON.stringify(text)}; Cloud.persist()`);

let a = tab(); await a.start();
console.log('kinds of exercises in every lesson:', a.run(`(${make})(5, 0)`));
await a.run('Cloud.persist()'); assert.deepEqual(a.last().map(x => x.name), ['prototype_save_part', 'prototype_save'], 'no function yet: the old way');
await same(a, 'the database is not updated yet: saved the old way');
await db.exec(part); await db.exec(part);
a = tab(); await a.start(); a.sent.length = 0;
await a.run('Cloud.persist()'); assert.equal(a.last().length, 0, 'nothing changed, nothing sent');
await edit(a, 'l1', 'New name'); assert.equal((await stored()).content.format, 1); await same(a, 'first save after the update sends all lessons once');
{ const n = Object.keys((await stored()).content.keys.l4).length; console.log('kinds with answer keys:', n); assert.ok(n >= 19); }
a.sent.length = 0; await edit(a, 'l2', 'Second'); assert.deepEqual([a.last().length, Object.keys(a.last()[0].args.p_patch.lessons)], [1, ['l2']]); await same(a, 'then only the changed lesson goes');
a.sent.length = 0; a.run(`delete S.lessons.l3; S.materials = S.materials.filter(m => m.lid !== 'l3')`); await a.run('Cloud.persist()'); await same(a, 'lesson deleted');
a.run(`S.lessons.n1 = { id: 'n1', title: 'New', overview: '', sections: [] }; S.classes[0].lessons.push({ id: 'n1', open: true }); S.events = [{ id: 'ev', at: 1 }]`); await a.run('Cloud.persist()'); await same(a, 'new lesson, class and calendar');
a.run(`S.lessons.l1.title = 'p1'; globalThis.p1 = Cloud.persist(); S.lessons.l1.title = 'p2'; S.lessons.l2.title = 'p2'; globalThis.p2 = Cloud.persist();`); await a.run('Promise.all([p1, p2])'); await same(a, 'two quick saves one after another');

a.mode = 'never arrived'; await assert.rejects(edit(a, 'l1', 'offline')); assert.ok(a.run('Cloud.unsaved()')); await edit(a, 'l2', 'online'); await same(a, 'request did not arrive: both changes are saved next time');
a.mode = 'answer lost'; await assert.rejects(edit(a, 'l1', 'lost answer')); await edit(a, 'l2', 'after lost'); assert.ok(!a.run('Cloud.hasConflict()')); await same(a, 'saved, but the answer was lost: no false conflict');
a.mode = 'answer lost'; await assert.rejects(edit(a, 'l1', 'lost 1')); a.mode = 'never arrived'; await assert.rejects(edit(a, 'l1', 'lost 2')); await edit(a, 'l2', 'after two'); assert.ok(!a.run('Cloud.hasConflict()')); await same(a, 'connection lost twice in a row');

const b = tab(); await b.start(); await edit(b, 'l4', 'from tab B');
await assert.rejects(edit(a, 'l1', 'from tab A'), e => e.code === '40001'); assert.ok(a.run('Cloud.hasConflict()')); assert.equal((await stored()).content.lessons.l4.title, 'from tab B');
console.log('ok  another device changed a lesson: the teacher is asked, nothing is overwritten');
await a.run('Cloud.resolveConflict(true)'); assert.ok(!a.run('Cloud.hasConflict()')); assert.equal((await stored()).content.lessons.l1.title, 'from tab A'); await same(a, '"keep mine"');
await assert.rejects(edit(b, 'l1', 'B again')); await b.run('Cloud.resolveConflict(false)'); assert.equal(b.run('S.lessons.l1.title'), 'from tab A'); await edit(b, 'l1', 'B ok'); await same(b, '"take theirs", then saving works');

const oldTab = oldCode && tab(process.argv[3]);
if (oldTab) { await oldTab.start(); await edit(oldTab, 'l0', 'old page'); a = tab(); await a.start(); await edit(a, 'l0', 'new page'); await same(a, 'a page with the old code saved in between'); }
const call = async (patch, uid = T) => { await db.query(`select set_config('test.uid', $1, false)`, [uid]); try { return (await db.query('select public.prototype_save_part($1,$2)', [(await stored()).revision, patch])).rows; } catch (e) { return e.code; } finally { await db.query(`select set_config('test.uid', $1, false)`, [T]); } };
assert.equal(await call({ format: 1, lessons: {} }, S1), '42501'); assert.equal(await call({ format: 1, lessons: { z: {} } }), '22023'); assert.equal(await call({ format: 1, classes: [{ id: 'c', teacherId: S1, lessons: [] }] }), '22023'); assert.equal(await call({ format: 1, lessons: [] }), '22023'); assert.equal(await call([]), '22023'); assert.equal(await call({ format: 2 }), 'LL001');
console.log('ok  students and broken data are refused');

// 300 lessons
await db.exec('delete from pilot_private.prototype_workspaces'); a = tab(); await a.start(); a.run(`(${make})(300, 1000)`);
let t = Date.now(); await a.run('Cloud.persist()'); console.log(`300 lessons, first save: ${a.last().length} requests, ${(a.last().reduce((n, x) => n + x.size, 0) / 1e6).toFixed(1)} MB, biggest ${(Math.max(...a.last().map(x => x.size)) / 1e6).toFixed(1)} MB, ${Date.now() - t} ms`);
await same(a, '300 lessons'); a.sent.length = 0; t = Date.now(); await edit(a, 'l150', 'one of 300'); console.log(`300 lessons, one changed: ${a.last().length} request, ${(a.last()[0].size / 1e3).toFixed(0)} KB, ${Date.now() - t} ms`); await same(a, '300 lessons, one changed');
if (oldCode) { const o = tab(process.argv[3]); await o.start(); o.sent.length = 0; let r = 'saved'; t = Date.now(); await edit(o, 'l150', 'old way').catch(e => { r = 'REFUSED ' + e.code; }); console.log(`the old code with the same 300 lessons: ${(o.last()[0].size / 1e6).toFixed(1)} MB, ${r}, ${Date.now() - t} ms`); }
// The connection breaks in the middle of the big first save.
await db.exec('delete from pilot_private.prototype_workspaces'); a = tab(); await a.start(); a.run(`(${make})(120, 1000)`);
a.after = async () => { a.mode = 'answer lost'; }; await assert.rejects(a.run('Cloud.persist()')); await a.run('Cloud.persist()'); assert.ok(!a.run('Cloud.hasConflict()')); await same(a, 'connection lost in the middle of sending all lessons');
console.log('ALL OK'); process.exit(0);
