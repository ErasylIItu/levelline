'use strict';
/* =========================================================
   Voice answers that have not reached the server yet.
   A recording is written to this browser first (IndexedDB) and only then sent, so a lost connection,
   a busy server or a closed tab does not cost the student the recording. It is sent again by itself
   when the connection is back, and it is removed from the browser once the server has it.
   ========================================================= */
const RECS = new Map();   // exercise key -> { blob, url, saved, busy, spin, tries, timer }
const REC_KEEP_DAYS = 7;
let recsFor = null;       // whose recordings have been read from the browser

const recDb = (() => {
  let opened = null;
  const open = () => opened ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('levelline-recordings', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('recordings');
    req.onsuccess = () => resolve(req.result);
    req.onerror = req.onblocked = () => { opened = null; reject(req.error); };
  });
  return async (mode, run) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('recordings', mode), req = run(tx.objectStore('recordings'));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  };
})();

const recMine = k => { const id = me()?.id; return Boolean(id) && k.startsWith(id + '|'); };
const recWaiting = k => RECS.get(k);
/* True while a recording exists only in the memory of this page: closing it would lose the voice. */
const recUnsafe = () => [...RECS.values()].some(p => !p.saved);

function recDrop(k) {
  const p = RECS.get(k); if (!p) return;
  clearTimeout(p.timer); RECS.delete(k);
  setTimeout(() => URL.revokeObjectURL(p.url), 1000);
}
const recForget = k => recDb('readwrite', store => store.delete(k)).catch(() => {});

async function recKeep(k, blob) {
  recDrop(k);
  const p = { blob, url: URL.createObjectURL(blob), saved: false, busy: false, spin: true, tries: 0, timer: 0 };
  RECS.set(k, p);
  const stored = recDb('readwrite', store => store.put({ blob, at: Date.now() }, k)).then(() => { p.saved = true; }, () => {});
  const sent = recSend(k);
  await stored;
  if (RECS.get(k) !== p && !RECS.has(k)) recForget(k);   // it was sent before the browser finished writing
  return sent;
}

/* Sends one recording. Gives true when the server has it. */
async function recSend(k, quiet = false) {
  const p = RECS.get(k);
  if (!p || p.busy || !recMine(k)) return false;
  clearTimeout(p.timer);
  p.busy = true;
  // Quiet tries do not redraw the exercise: the student may be listening to the recording.
  if (!quiet) { p.spin = true; refreshEx(k); }
  try {
    const ref = await Cloud.upload('answers', p.blob, extOf(p.blob, 'webm'));
    if (RECS.get(k) !== p) return false;                 // recorded again meanwhile
    recDrop(k); recForget(k);
    if (!recMine(k)) return false;
    DR[k] = { ...(DR[k] || {}), audio: ref };
    draftsSave(true);
    refreshEx(k);
    if (p.tries) toast('Запись сохранена', 'ok');
    return true;
  } catch (error) {
    if (RECS.get(k) !== p) return false;
    p.busy = false;
    const first = !p.tries++;
    if (!quiet || p.spin) { p.spin = false; refreshEx(k); }
    if (first || !quiet) toast(Cloud.temporary(error) ? 'Запись пока не отправлена: нет связи с сервером' : 'Не удалось сохранить запись: ' + cloudError(error), 'err');
    if (Cloud.temporary(error)) p.timer = setTimeout(() => recSend(k, true), Math.min(120000, 10000 * 2 ** Math.min(p.tries - 1, 4)) * (.8 + Math.random() * .4));
    return false;
  }
}

/* Recordings left from the last visit: show them again and send them. */
async function recRestore() {
  const id = me()?.id;
  if (!id || recsFor === id) return;
  recsFor = id;
  let keys = [];
  try { keys = await recDb('readonly', store => store.getAllKeys()); } catch { return; }
  for (const k of keys) {
    let row = null;
    try { row = await recDb('readonly', store => store.get(k)); } catch { continue; }
    if (!row?.blob || Date.now() - row.at > REC_KEEP_DAYS * 864e5) { recForget(k); continue; }
    if (!String(k).startsWith(id + '|') || me()?.id !== id) continue;
    if (S.answers[k]) { recForget(k); continue; }        // the exercise has been answered already
    if (RECS.has(k)) continue;
    RECS.set(k, { blob: row.blob, url: URL.createObjectURL(row.blob), saved: true, busy: false, spin: true, tries: 0, timer: 0 });
    recSend(k);
  }
}
window.addEventListener('online', () => { for (const k of RECS.keys()) recSend(k, true); });
