'use strict';
/* =========================================================
   Word base (9706 words: English, Kazakh, Russian) for «Словарь»:
   loading, search that forgives typos, the word page, the catalogue by level.
   Files are made by tools/vocab/build.mjs. Order on the page: English, Kazakh (prominent), Russian (small).
   Base text is marked translate="no": otherwise i18n.js could replace a translation by an interface phrase.
   ========================================================= */
const VLEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const VB = { words: null, byEn: new Map(), byId: new Map(), per: 500, parts: {}, failed: false, loading: null, tag: document.currentScript?.src.split('?')[1] || '' };
const vbFile = async name => {
  const r = await fetch(`prototype-r21/vocab/${name}.json${VB.tag ? '?' + VB.tag : ''}`);
  if (!r.ok) throw new Error('vocab ' + r.status);
  return r.json();
};
/* Kazakh letters typed on a Russian keyboard still match: қ = к, ә = а … */
const VFOLD = { ә: 'а', ғ: 'г', қ: 'к', ң: 'н', ө: 'о', ұ: 'у', ү: 'у', һ: 'х', і: 'и', ё: 'е' };
const vfold = s => norm(s).replace(/[әғқңөұүһіё]/g, c => VFOLD[c]);
const variants = s => String(s || '').split(/[,;]/).map(norm).filter(Boolean);
const shareVariant = (a, b) => { const set = new Set(variants(a)); return variants(b).some(v => set.has(v)); };

function vocabLoad() {
  if (VB.words) return Promise.resolve(true);
  VB.failed = false;
  return VB.loading ||= vbFile('index').then(d => {
    VB.per = d.per;
    VB.words = d.words.map(([id, en, kz, ru, l, p]) => ({ id, en, kz, ru, l, level: VLEVELS[l], pos: d.pos[p], f: vfold(en), k: kz.split(',').map(vfold) }));
    for (const w of VB.words) { VB.byEn.set(norm(w.en), w); VB.byId.set(w.id, w); }
    wcMerge(); wcSync();
    return true;
  }).catch(() => { VB.failed = true; return false; }).finally(() => { VB.loading = null; });
}
const baseOf = term => VB.byEn.get(norm(term)) || null;
const vbPart = id => Math.floor((id - 1) / VB.per);
/* Example, synonyms and collocations of a word, or null while its file is on the way. */
const vbDetails = id => VB.parts[vbPart(id)]?.[id] || null;
async function vbLoadDetails(id) {
  const n = vbPart(id);
  if (!VB.parts[n]) VB.parts[n] = await vbFile('d' + n);
  return vbDetails(id);
}

/* The translation shown for a student's word. The base's Kazakh one, unless the student changed it
   or the word has another meaning in the lesson (no translation in common with the base). */
function wTr(w) {
  const b = !w.own && baseOf(w.term);
  return b && (!w.tr || shareVariant(w.tr, b.kz) || shareVariant(w.tr, b.ru)) ? b.kz : w.tr;
}
const isKk = s => /[әғқңөұүһі]/i.test(s);
const trLang = w => { const b = baseOf(w.term); return (b && shareVariant(w.tr, b.kz)) || isKk(w.tr) || ivOf(w.term).some(v => shareVariant(w.tr, v.kz)) ? 'kz' : 'ru'; };

/* ---------- search ---------- */
/* How many letters to fix (a swapped pair counts as one); 9 when it is more than max. */
function typoDist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return 9;
  let before = null, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row[j] = v; if (v < low) low = v;
    }
    if (low > max) return 9;
    before = prev; prev = row;
  }
  return prev[b.length] > max ? 9 : prev[b.length];
}
/* Letters of a word as bits. Every letter of one word missing in the other needs a fix, so most words are skipped at once. */
const letterBits = s => { let m = 0; for (let i = 0; i < s.length; i++) m |= 1 << (s.charCodeAt(i) % 32); return m; };
const bitCount = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };
/* { list, exact }: exact = the text was found as written; otherwise the list holds the closest words. */
function vocabSearch(text, limit = 5) {
  const q = vfold(text), kk = norm(text);
  if (!VB.words || q.length < 2) return { list: [], exact: true };
  const found = [], rank = (a, b) => a[0] - b[0] || a[1].l - b[1].l || a[1].f.length - b[1].f.length;
  for (const w of VB.words) {
    let s = 9;
    for (const t of [w.f, ...w.k]) {
      const v = t === q ? 0 : t.startsWith(q) ? .3 : t.includes(' ' + q) ? .5 : q.length > 3 && t.includes(q) ? .7 : 9;
      if (v < s) s = v;
    }
    if (s < 9) found.push([s + (isKk(kk) && !norm(w.kz).includes(kk) ? .05 : 0), w]);
  }
  if (found.length) return { list: found.sort(rank).slice(0, limit).map(x => x[1]), exact: true };
  const max = q.length < 4 ? 1 : q.length < 8 ? 2 : 3;
  const bits = letterBits(q);
  for (const w of VB.words) {
    let s = 9;
    w.bits ||= [w.f, ...w.k].map(letterBits);
    for (const [i, t] of [w.f, ...w.k].entries()) { if (bitCount(bits & ~w.bits[i]) > max) continue; const d = typoDist(q, t, max); if (d < 9) s = Math.min(s, d + (t[0] === q[0] ? 0 : .5)); }
    if (s < 9) found.push([s, w]);
  }
  return { list: found.sort(rank).slice(0, Math.min(limit, 5)).map(x => x[1]), exact: false };
}

/* ---------- pieces ---------- */
/* Short everyday words are translated here, not in the phrase dictionaries: there they would also change
   the same words inside lessons (a word list with «today — сегодня»). */
const VT = { kk: { fresh: 'жаңа', n: 'қайталау', ok: 'дұрыс', today: 'бүгін', done: 'жатталды' }, ru: { fresh: 'новое', n: 'повторений', ok: 'верно', today: 'сегодня', done: 'выучено' }, en: { fresh: 'new', n: 'reviews', ok: 'correct', today: 'today', done: 'learned' } }[LANG];
const lvBadge = l => `<span class="lv lv-${l}" translate="no">${l}</span>`;
const ownedSet = () => new Set(myWords().map(w => norm(w.term)));
const addBtn = (b, owned) => owned.has(norm(b.en)) ? `<span class="owned" title="В словаре">${I('check', 's16')}<span>В словаре</span></span>`
  : `<span class="row addbs"><button type="button" class="btn soft sm addb" data-act="v-add" data-id="${b.id}" aria-label="Учить ${esc(b.en)}">${I('plus', 's16')}<span>Учить</span></button><button type="button" class="btn ghost sm knowb" data-act="v-known" data-id="${b.id}" aria-label="Я знаю ${esc(b.en)}" title="Слово попадёт в словарь как выученное, проверим через 60 дней">${I('check', 's16')}<span>Знаю</span></button></span>`;
const baseHead = b => `<span class="wr-en"><b lang="en">${esc(b.en)}</b>${lvBadge(b.level)}<i translate="no">${esc(b.pos)}</i>${wcMark(b)}</span><span class="kz" translate="no" lang="kk">${esc(b.kz)}</span>`;
/* A word in a list: a press opens its meaning right under it (one word at a time), no other page needed.
   key says which list it is: «s:» suggestions, «c:» catalogue, «m:» the student's own words. */
const wordItem = (key, cls, before, head, after) => {
  const on = WUI.open === key;
  return `<div class="wi ${on ? 'on' : ''}" data-k="${key}"><div class="${cls}">${before}<button type="button" class="grow wr" data-act="v-open" aria-expanded="${on}">${head}</button>${after}<button type="button" class="btn icon sm ghost chev" data-act="v-open" tabindex="-1" aria-hidden="true">${I('down')}</button></div>${on ? meaningHtml(key) : ''}</div>`;
};
const sayBtn = t => `<button type="button" class="btn icon sm ghost say" data-act="say" data-t="${esc(t)}" aria-label="Прослушать" title="Прослушать">${I('vol')}</button>`;
const catRow = (b, owned) => wordItem('c:' + b.id, 'list-row', wordTile(b.en), baseHead(b), sayBtn(b.en) + addBtn(b, owned));
const vbWait = () => VB.failed
  ? `<div class="vb-note"><span>База слов не загрузилась.</span><button type="button" class="btn sm" data-act="v-retry">Попробовать снова</button></div>`
  : `<div class="vb-note muted"><span class="spinner"></span><span>Загружаем базу слов…</span></div>`;

/* ---------- «Добавить новое слово»: suggestions under the field ---------- */
function drawSuggest() {
  const box = $('#vb-sg'); if (!box) return;
  const q = WUI.add.trim();
  if (!q) { box.innerHTML = ''; return; }
  if (WUI.ownForm) {
    box.innerHTML = `<form class="own-form" id="own-form"><label class="label" for="own-tr">Перевод слова «<span translate="no">${esc(q)}</span>»</label><div class="row"><input class="input grow" id="own-tr" autocomplete="off" value="${esc(autoTranslate(q))}"><button class="btn primary" type="submit">${I('plus', 's16')} Добавить</button></div></form>`;
    $('#own-form').onsubmit = e => {
      e.preventDefault();
      const had = myWords().length, w = addWord(me().id, q, $('#own-tr').value, null);
      if (w && myWords().length > had && w.tr) { w.own = 1; save(); }
      WUI.add = ''; WUI.ownForm = false; render();
    };
    return;
  }
  if (q.length < 2) { box.innerHTML = ''; return; }
  const own = baseOf(q) ? '' : `<button type="button" class="sg-own" data-act="v-own">${I('plus', 's16')}<span>Добавить своё слово: <b translate="no">${esc(q)}</b></span></button>`;
  if (!VB.words) { box.innerHTML = `<div class="sgs">${vbWait()}${VB.failed ? own : ''}</div>`; return; }
  // «went» is not in the base, but it is a form of «go»: such verbs go first.
  const hits = verbHits(q), taken = new Set(hits.map(x => x.v.v1)), res = vocabSearch(q, 8), owned = ownedSet(), exact = res.exact;
  const list = hits.length && !exact ? [] : res.list.filter(b => !taken.has(norm(b.en)) && (!hits.length || isKk(q) || /[а-я]/i.test(q) || b.f.startsWith(vfold(q)) || b.f.includes(' ' + vfold(q))));
  const offer = hits.length ? '' : wcOffer(q), first = offer && wcFirst(q, res), both = offer.includes('data-act="wc-make"');
  box.innerHTML = `<div class="sgs">${first ? offer : ''}${hits.map(x => verbSuggest(x, owned)).join('')}${hits.length && !list.length ? '' : list.length ? `<div class="sg-h">${exact ? 'Найдено в базе слов' : 'Возможно, вы искали:'}</div>` : both ? '' : '<div class="sg-h">Такого слова в базе нет</div>'}${list.map(b => wordItem('s:' + b.id, 'sg', '', baseHead(b), addBtn(b, owned))).join('')}${first ? '' : offer}${both ? '' : own}</div>`;
}

/* ---------- catalogue: the whole base by level ---------- */
const catLevel = () => { const l = S.prefs[me().id]?.vlvl; return VLEVELS.includes(l) ? l : 'A1'; };
function catHtml() {
  if (!VB.words) return vbWait();
  const owned = ownedSet(), q = WUI.cq.trim(), l = catLevel();
  const res = q.length > 1 ? vocabSearch(q, 1e5) : null;
  const all = res ? res.list : VB.words.filter(w => w.level === l);
  return `${res && !res.exact && all.length ? '<p class="small muted mb-s">Точного совпадения нет. Похожие слова:</p>' : ''}${all.slice(0, WUI.show).map(b => catRow(b, owned)).join('') || emptyBox('search', 'Ничего не нашлось', 'Попробуйте другое слово.')}
    ${all.length > WUI.show ? `<button type="button" class="btn block mt" data-act="v-more">Показать ещё</button>` : ''}`;
}
function viewCatalogue() {
  const l = catLevel(), n = {};
  for (const w of VB.words || []) n[w.level] = (n[w.level] || 0) + 1;
  return `<div class="lvls" role="group" aria-label="Уровень">${VLEVELS.map(x => `<button type="button" class="lvb ${x === l && WUI.cq.trim().length < 2 ? 'on' : ''}" data-act="v-lvl" data-l="${x}" aria-pressed="${x === l}"><b translate="no">${x}</b><span>${n[x] ? `${n[x]} ${plural(n[x], 'слово', 'слова', 'слов')}` : '…'}</span></button>`).join('')}</div>
    <button class="learn-banner mb" data-act="srt-open"><div class="ibox lg" style="background:var(--surface)">${I('cards', 's24')}</div><div class="grow"><div class="b">Разобрать слова уровня ${l}</div><div class="small muted">Свайп вправо — «Знаю», влево — «Учить»</div></div>${I('right')}</button>
    <div class="search mb">${I('search')}<input class="input" id="vb-q" type="search" autocomplete="off" placeholder="Искать на английском или казахском" value="${esc(WUI.cq)}" aria-label="Поиск по базе слов"></div><div id="vb-cat">${catHtml()}</div>`;
}

/* ---------- page of one word ---------- */
const wordHref = w => `#/s/words/${baseOf(w.term)?.id || w.id}`;
const findWord = key => {
  const b = /^\d+$/.test(key) ? VB.byId.get(+key) : null, mine = b ? myWords().find(w => norm(w.term) === norm(b.en)) : myWords().find(w => w.id === key);
  return { b: b || (mine && baseOf(mine.term)) || null, mine };
};
const pillList = (title, list, self) => list.length ? `<div class="ct">${title}</div><div class="pls" lang="en">${list.map(t => { const x = baseOf(t); return x && x.id !== self ? `<a class="pl" href="#/s/words/${x.id}">${esc(t)}</a>` : `<span class="pl">${esc(t)}</span>`; }).join('')}</div>` : '';
const exampleHtml = ([en, kz, ru]) => `<div class="ct">Пример</div><div class="ex-en"><p lang="en">${esc(en)}</p><button type="button" class="btn icon sm ghost" data-act="say" data-t="${esc(en)}" aria-label="Прослушать пример" title="Прослушать">${I('vol')}</button></div><p class="ex-kz" translate="no" lang="kk">${esc(kz)}</p>${ru ? `<p class="ex-ru" translate="no" lang="ru">${esc(ru)}</p>` : ''}`;
const exampleLost = '<div class="vb-note"><span>Пример не загрузился.</span><button type="button" class="btn sm" data-act="v-retry">Попробовать снова</button></div>';
const trLine = (code, text, cls) => text ? `<div class="tl ${cls}"><span translate="no">${code}</span><div translate="no">${esc(text)}</div></div>` : '';
const progressHtml = w => `<div class="pr"><div><b>${w.n || 0}</b><span translate="no">${VT.n}</span></div><div><b>${w.n ? Math.round((w.ok || 0) / w.n * 100) : 0}%</b><span translate="no">${VT.ok}</span></div><div><b translate="no">${wordFix(w).known ? VT.done : w.due <= today() ? VT.today : w.due.split('-').slice(1).reverse().join('.')}</b><span>следующее повторение</span></div></div>`;
function detailsHtml(b) {
  const d = vbDetails(b.id);
  if (!d) return { ex: `<div class="card"><div class="ct">Пример</div><div id="vb-wait">${vbWait()}</div></div>`, more: '' };
  return { ex: `<div class="card">${exampleHtml(d)}</div>`, more: d[3].length || d[4].length ? `<div class="card">${pillList('Синонимы', d[3], b.id)}${pillList('Сочетания', d[4], b.id)}</div>` : '' };
}

/* The meaning under a word of a list. */
function meaningHtml(key, lost = false) {
  const own = key.startsWith('m:'), { b, mine, v } = entryOf(key);
  if (!b && !mine && !v) return '';
  const term = b ? b.en : v ? v.v1 : mine.term, d = b && vbDetails(b.id);
  const lines = b ? (own && wTr(mine) !== b.kz ? trLine('KZ', b.kz, 'kz2') : '') + trLine('RU', v ? ivRu(v) : b.ru, 'ru1') : v ? trLine('RU', v.ru, 'ru1') : ivOf(term).map(x => trLine('RU', x.ru, 'ru1')).join('');
  const body = !b ? '' : d ? `<div class="wx-ex">${exampleHtml(d)}</div>${pillList('Синонимы', d[3], b.id)}${pillList('Сочетания', d[4], b.id)}` : lost ? exampleLost : vbWait();
  return `<div class="wx">${formsHtml(v ? [v] : ivOf(term), !v && !!b)}${lines}${body}${wcNote(b)}${own ? `<div class="wx-pr">${progressHtml(mine)}</div>` : ''}
    <div class="wx-act"><button type="button" class="btn sm" data-act="say" data-t="${esc(term)}">${I('vol', 's16')} Прослушать</button>${own ? `<button type="button" class="btn sm" data-act="w-edit" data-id="${mine.id}">${I('edit', 's16')} Изменить</button><button type="button" class="btn sm wx-del" data-act="w-del" data-id="${mine.id}">${I('trash', 's16')} Удалить</button>` : ''}${b ? `<a class="btn sm ghost wx-more" href="#/s/words/${b.id}">Подробнее ${I('right', 's16')}</a>` : ''}</div></div>`;
}
/* Puts the meaning on the page without redrawing the lists, so the text field and the scroll stay as they are. */
function showMeaning(item, key, lost) {
  item.querySelector('.wx')?.remove();
  item.insertAdjacentHTML('beforeend', meaningHtml(key, lost));
}
function loadMeaning(key) {
  const { b } = entryOf(key);
  if (!b || vbDetails(b.id)) return;
  const put = lost => { const item = WUI.open === key && $(`.wi[data-k="${key}"]`); if (item) showMeaning(item, key, lost); };
  vbLoadDetails(b.id).then(() => put(false), () => put(true));
}
function viewWord(key) {
  if ($('#vb-page')) WUI.y = scrollY;
  if (!VB.words && !VB.failed) return `<div class="wh"><a class="btn icon ghost" href="#/s/words" aria-label="Назад">${I('left', 's24')}</a></div><div class="card">${vbWait()}</div>`;
  const { b, mine } = findWord(key);
  if (!b && !mine) return VB.failed ? `<div class="card">${vbWait()}</div>` : emptyBox('search', 'Слово не найдено', 'Возможно, его удалили из словаря.', `<a class="btn primary mt" href="#/s/words">К словарю</a>`);
  const term = b ? b.en : mine.term, d = b ? detailsHtml(b) : { ex: '', more: '' };
  const main = mine ? wTr(mine) : b.kz;
  // The student's or the lesson's own translation stands first when it differs from the base.
  const own = b && mine && main !== b.kz ? `<div class="tl own"><div translate="no">${esc(main)}</div></div><div class="small muted mb-s">${mine.lesson ? 'Перевод из урока' : 'Ваш перевод'}</div>` : '';
  const lines = b ? own + trLine('KZ', b.kz, 'kz1') + trLine('RU', b.ru, 'ru1') : trLine(isKk(main) ? 'KZ' : 'RU', main || '—', 'kz1');
  return `<div class="wh"><a class="btn icon ghost" href="#/s/words" aria-label="Назад" title="Назад">${I('left', 's24')}</a><h1 lang="en">${esc(term)}</h1><button type="button" class="btn icon soft" data-act="say" data-t="${esc(term)}" aria-label="Прослушать" title="Прослушать">${I('vol', 's20')}</button><span class="grow"></span>
    ${mine ? `<button type="button" class="btn icon ghost" data-act="w-edit" data-id="${mine.id}" aria-label="Изменить" title="Изменить">${I('edit')}</button><span class="owned big" title="В словаре">${I('check', 's16')}<span>В словаре</span></span>` : `<button type="button" class="btn primary" data-act="v-add" data-id="${b.id}">${I('plus', 's16')} Добавить</button>`}</div>
  <div class="wg"><div><div class="card"><div class="row wrap gap-s tags">${b ? `${lvBadge(b.level)}<span class="badge" translate="no">${esc(b.pos)}</span>` : ''}${mine && isNew(mine) && !mine.n ? `<span class="badge brand" translate="no">${VT.fresh}</span>` : ''}</div>${mine?.pic ? `<div class="mb">${wordTile(term, mine.pic, 'lg')}</div>` : ''}${lines}${formsHtml(ivOf(term))}${wcNote(b)}</div>${d.ex}</div>
  <div>${d.more}${mine ? `<div class="card"><div class="ct">Прогресс</div>${progressHtml(mine)}</div>` : ''}</div></div>`;
}
function wordAfter(key) {
  const again = () => { const r = route(); if (r.parts[1] === 'words' && r.parts[2] === key && !$('#modal-root .overlay')) render(); };
  if (!VB.words) { if (!VB.failed) vocabLoad().then(again); return; }
  const { b } = findWord(key);
  if (b && !vbDetails(b.id)) vbLoadDetails(b.id).then(again).catch(() => { const box = $('#vb-wait'); if (box) box.innerHTML = exampleLost; });
}

/* Any page with the student's words: get the base in the background, then show the Kazakh translations. */
function vocabOnPage() {
  if (VB.words) wcSync();
  if (VB.words || VB.failed) return;
  const path = route().path;
  vocabLoad().then(() => {
    if (route().path !== path || $('#modal-root .overlay')) return;
    const el = document.activeElement, id = el?.matches?.('input') ? el.id : '', pos = id ? el.selectionStart : 0;
    render();
    if (id && document.getElementById(id)) { const n = document.getElementById(id); n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* not a text field */ } }
  });
}

/* ---------- card example for the flip game ---------- */
function flipExample(term) {
  const b = baseOf(term); if (!b) return '';
  const d = vbDetails(b.id);
  if (d) return `<p class="fx-en" lang="en">${esc(d[0])}</p><p class="fx-kz" translate="no" lang="kk">${esc(d[1])}</p>`;
  vbLoadDetails(b.id).then(() => { if (G?.mode === 'flip' && G.rounds[G.i]?.w.term === term) drawGame(); }).catch(() => { });
  return '';
}

const VOCACT = {
  'v-add': el => { const b = VB.byId.get(+el.dataset.id); if (!b) return; addWord(me().id, b.en, b.kz); render(); },
  // «Я знаю»: the word goes to the dictionary as learned and is checked once after 60 days.
  'v-known': el => { const b = VB.byId.get(+el.dataset.id); if (!b) return; const w = addWord(me().id, b.en, b.kz, null, '', true); if (w) { wordKnown(w); save(); toast('Отмечено «Знаю». Проверим через 60 дней', 'ok'); } render(); },
  'v-own': () => { WUI.ownForm = true; drawSuggest(); $('#own-tr')?.focus(); },
  'v-lvl': el => { (S.prefs[me().id] ||= { modes: ['quiz'], per: 10, tv: 1 }).vlvl = el.dataset.l; WUI.cq = ''; WUI.show = 30; save(); render(); },
  'v-more': () => { WUI.show += 30; $('#vb-cat').innerHTML = catHtml(); },
  'v-retry': () => { VB.failed = false; render(); if (WUI.open) loadMeaning(WUI.open); },
  'v-open': el => {
    const item = el.closest('.wi'), key = item.dataset.k, on = WUI.open !== key, top = item.getBoundingClientRect().top;
    for (const x of $$('.wi.on')) { x.classList.remove('on'); x.querySelector('.wx')?.remove(); x.querySelector('.wr').setAttribute('aria-expanded', 'false'); }
    WUI.open = on ? key : '';
    if (on) { item.classList.add('on'); item.querySelector('.wr').setAttribute('aria-expanded', 'true'); showMeaning(item, key); item.querySelector('.wx')?.classList.add('in'); loadMeaning(key); }
    // Closing a word above must not move the pressed one from under the finger.
    window.scrollBy(0, item.getBoundingClientRect().top - top);
  },
};
