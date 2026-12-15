// Puts converted lessons (data/<key>-v2.json) into the teacher's material on levelline.pages.dev.
// Paste this whole file into the DevTools console of the teacher's page (signed in as the teacher who owns
// material mk65uktz), with `node bridge.mjs data` running. The site's CSP forbids eval, so it cannot be fetched
// and evaluated: paste it.
//
//   await __load('e20')            add one lesson (skipped if a lesson with the same title is already there)
//   await __loadAll(['e20','e21']) several, one after another; log in window.__llog
//   await __redo('e44')            replace the sections of a lesson loaded before (same title), e.g. after a converter fix
//   await __order()                put the material's lessons in the Edvibe order of data/marathon.json
//
// Uploaded files: window.__up (file -> public URL) is kept in localStorage `ev-up` and on the bridge as uploaded.json,
// so a file is never uploaded twice. Loaded lessons: localStorage `ev-keys` (key -> lesson id).
// Chrome may reload or put the tab to sleep during long runs: keep each console call under ~40 s
// (several short calls), and check S.materials after a reload.
(() => {
  const B = 'http://127.0.0.1:8765/?name=', MAT = 'mk65uktz';
  const TY = { jpg: 'image/jpeg', gif: 'image/gif', mp3: 'audio/mpeg', png: 'image/png', pdf: 'application/pdf', mp4: 'video/mp4' };
  const mat = () => { const m = S.materials.find(x => x.id === MAT); if (me()?.role !== 'teacher' || !m) throw new Error('not the right account'); return m; };
  const keys = () => JSON.parse(localStorage.getItem('ev-keys') || '{}');
  async function upMap() {
    if (!window.__up) {
      let fromBridge = {}; try { fromBridge = await fetch(B + 'uploaded.json').then(r => r.ok ? r.json() : {}); } catch (e) { }
      window.__up = Object.assign(fromBridge, JSON.parse(localStorage.getItem('ev-up') || '{}'));
    }
    return window.__up;
  }
  async function files(list) {
    const up = await upMap(), need = list.filter(f => !up[f]);
    const work = async () => {
      while (need.length) {
        const f = need.shift(), r = await fetch(B + f); if (!r.ok) throw new Error('bridge has no ' + f);
        const ext = f.split('.').pop();
        up[f] = await Cloud.upload('lesson-media', new Blob([await r.arrayBuffer()], { type: TY[ext] }), ext);
        localStorage.setItem('ev-up', JSON.stringify(up));
      }
    };
    await Promise.all(Array.from({ length: 6 }, work));
    await fetch(B + 'uploaded.json', { method: 'POST', body: JSON.stringify(up) });
    return up;
  }
  const fill = (lesson, up) => JSON.parse(JSON.stringify(lesson).replace(/M:([0-9a-f]{12}\.\w+)/g, (_, f) => { if (!up[f]) throw new Error('no file ' + f); return up[f]; }));
  const count = l => l.sections.reduce((a, s) => a + s.ex.length, 0);

  window.__load = async key => {
    const m = mat(), pack = await (await fetch(B + key + '-v2.json')).json();
    if (m.lessons.some(id => S.lessons[id]?.title === pack.lesson.title)) return 'already ' + key;
    const up = await files(pack.files);
    const lesson = { id: uid('l'), materialId: m.id, overview: '', ...fill(pack.lesson, up) };
    S.lessons[lesson.id] = lesson; m.lessons.push(lesson.id);
    const k = keys(); k[key] = lesson.id; localStorage.setItem('ev-keys', JSON.stringify(k));
    save(); await Cloud.persist();
    return `DONE ${key} ${lesson.id} ex ${count(lesson)} unsaved ${Cloud.unsaved()}`;
  };
  window.__loadAll = async list => {
    window.__llog = [];
    for (const k of list) { try { window.__llog.push(await window.__load(k)); } catch (e) { window.__llog.push('ERR ' + k + ' ' + e.message); } }
    window.__llog.push('LOADDONE'); return window.__llog;
  };
  window.__redo = async key => {
    const id = keys()[key], l = S.lessons[id]; if (!l) throw new Error('no lesson for ' + key);
    const pack = await (await fetch(B + key + '-v2.json')).json();
    if (pack.lesson.title !== l.title) throw new Error('title differs ' + key);
    l.sections = fill(pack.lesson, await files(pack.files)).sections;
    save(); await Cloud.persist();
    return `REDONE ${key} ${id} ex ${count(l)} unsaved ${Cloud.unsaved()}`;
  };
  // Lessons copied before ev-keys existed are found by title.
  window.__order = async () => {
    const m = mat(), list = await fetch(B + 'marathon.json').then(r => r.json()), k = keys(), known = new Set(Object.values(k));
    const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(), used = new Set(), order = [], miss = [];
    for (const l of list) {
      let id = k['e' + String(l.n).padStart(2, '0')];
      if (!id) id = m.lessons.find(x => !used.has(x) && !known.has(x) && norm(S.lessons[x]?.title) === norm(l.name))
        || m.lessons.find(x => !used.has(x) && !known.has(x) && norm(l.name).startsWith(norm(S.lessons[x]?.title).slice(0, 25)));
      if (!id || used.has(id)) miss.push(l.n + ' ' + l.name); else { used.add(id); order.push(id); }
    }
    const extra = m.lessons.filter(x => !used.has(x));
    if (!miss.length && !extra.length) { m.lessons = order; save(); await Cloud.persist(); }
    return { placed: order.length, miss, extra: extra.map(x => S.lessons[x]?.title) };
  };
})();
