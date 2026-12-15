// Runs inside an Edvibe lesson editor page (loaded by run.js): window.__dump(key, title) posts <key>.json to the bridge.
window.__dump = async (key, title) => {
  const W = ms => new Promise(r => setTimeout(r, ms));
  const P = e => { const c = e.__vueComponent; return c?._?.props || c?.props || null; };
  const exo = s => { let el = s; for (let i = 0; i < 8 && el; i++) { const p = P(el); if (p?.exercise) return JSON.parse(JSON.stringify(p.exercise)); el = el.parentElement; } return null; };
  for (let i = 0; i < 40 && !document.querySelector('.sections-list'); i++) await W(500);
  const router = [...document.querySelectorAll('*')].find(e => e.__vue_app__).__vue_app__.config.globalProperties.$router;
  let secs = [...document.querySelectorAll('.sections-list')].map(e => P(e)?.sections || []).sort((a, b) => b.length - a.length)[0];
  secs = JSON.parse(JSON.stringify(secs));
  const base = location.pathname.replace(/\/section\/-?\d+$/, ''), out = { title, sections: [] };
  let prev = '';
  for (const s of secs) {
    await router.push(base + '/section/' + s.Id);
    let same = 0, last = '', slots = [];
    for (let t = 0; t < 60; t++) {
      await W(400);
      slots = [...document.querySelectorAll('.exercise-wrapper-slot')];
      const sig = slots.map(x => exo(x)?.Id ?? 'x').join();
      same = sig === last && !sig.includes('x') ? same + 1 : 0; last = sig;
      if (same >= (sig && sig !== prev ? 5 : 14)) break;
    }
    prev = last;
    const exs = slots.map(sl => ({ ex: exo(sl), imgs: [...sl.querySelectorAll('img')].map(i => i.currentSrc || i.src), ifr: [...sl.querySelectorAll('iframe')].map(f => f.src), links: [...sl.querySelectorAll('a[href]')].map(a => a.href), au: [...sl.querySelectorAll('audio,source')].map(a => a.src).filter(Boolean), text: sl.innerText, html: sl.innerHTML.length < 60000 ? sl.innerHTML : '' }));
    out.sections.push({ name: s.Name, id: s.Id, homework: s.IsHomework, hidden: s.IsHidden ?? null, exs });
    window.__st = key + ' ' + out.sections.length + '/' + secs.length;
  }
  await fetch('http://127.0.0.1:8765/?name=' + key + '.json', { method: 'POST', body: JSON.stringify(out) });
  window.__st = 'DONE ' + key + ' ' + out.sections.map(s => s.name + ':' + s.exs.length + (s.exs.some(x => !x.ex) ? '!' : '')).join(' | ');
};
