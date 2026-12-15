// Runs inside an Edvibe lesson-editor tab: window.__run3(list, 3), list = data/marathon.json entries with key. Several hidden frames take lessons from one shared queue; a lesson already saved on the bridge is skipped.
window.__run3 = async (list, workers = 3) => {
  const W = ms => new Promise(r => setTimeout(r, ms));
  const code = await fetch('http://127.0.0.1:8765/?name=dump.js').then(r => r.text());
  const have = async k => (await fetch('http://127.0.0.1:8765/?name=' + k + '.json', { method: 'HEAD' })).ok;
  window.__log = window.__log || []; const queue = [...list];
  const one = async l => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:0;top:0;width:1400px;height:900px;opacity:0;pointer-events:none;z-index:-1';
    f.src = `/lesson-editor/marathon/63947/book/${l.book}/lesson/${l.lessonId}/section/-5`;
    document.body.appendChild(f);
    try {
      await new Promise((ok, no) => { f.onload = ok; setTimeout(() => no(new Error('load timeout')), 60000); });
      const w = f.contentWindow;
      for (let i = 0; i < 60 && !w.document.querySelector('.sections-list'); i++) await W(500);
      await W(1500); w.eval(code); await w.__dump(l.key, l.name); window.__log.push(w.__st);
    } catch (e) { window.__log.push('ERR ' + l.key + ' ' + e.message); }
    f.remove();
  };
  const worker = async () => { while (queue.length && !window.__stop) { const l = queue.shift(); if (await have(l.key)) continue; await one(l); await W(300); } };
  await Promise.all(Array.from({ length: workers }, worker));
  window.__log.push('ALLDONE3');
};
