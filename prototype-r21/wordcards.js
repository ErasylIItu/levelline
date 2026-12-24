'use strict';
/* =========================================================
   Word cards made by the AI for words missing in the base (server part: 20261224000200_word_cards.sql, functions/word-card).
   A card is made once and shown to all students. Here the shared cards are joined to the base of vocab.js, so search, the word
   page, the catalogue and the repetition work with them as with any other word. The admin's page is #/t/words.
   ========================================================= */
const WC = { on: false, left: 0, at: '', cards: new Map(), busy: '', said: null, last: 0, going: null, admin: null, q: '' };
const WC_KEY = 'levelline:wordcards';
const WC_POS = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'determiner', 'exclamation', 'number', 'phrasal verb', 'phrase'];
try { const kept = JSON.parse(localStorage.getItem(WC_KEY) || 'null'); if (kept?.at) { WC.at = kept.at; for (const c of kept.cards) WC.cards.set(c.id, c); } } catch { /* storage blocked: asked from the server */ }

// The word as the server keeps it, or '' when it does not look like English (the same rule as pilot_private.word_fits).
function wcWord(text) {
  const k = String(text || '').replace(/’/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
  return /^[a-z][a-z' -]{0,38}[a-z]$/.test(k) && !/[ '-]{2}/.test(k) && k.split(' ').length <= 4 && /[aeiouy]/.test(k) && !/([a-z])\1\1/.test(k) && !/[bcdfghjklmnpqrstvwxz]{6}/.test(k) ? k : '';
}
function wcOut(id) {
  const w = VB.byId.get(id); if (!w) return;
  VB.byId.delete(id); if (VB.byEn.get(norm(w.en)) === w) VB.byEn.delete(norm(w.en));
  VB.words = VB.words.filter(x => x !== w); delete VB.parts[vbPart(id)]?.[id];
}
function wcPut(c) {
  wcOut(c.id);
  if (VB.byEn.has(norm(c.en))) return;   // the base has got this word itself
  const w = { id: c.id, en: c.en, kz: c.kz, ru: c.ru, l: VLEVELS.indexOf(c.level), level: c.level, pos: c.pos, f: vfold(c.en), k: c.kz.split(',').map(vfold), ai: c.ai };
  VB.words.push(w); VB.byEn.set(norm(c.en), w); VB.byId.set(c.id, w);
  (VB.parts[vbPart(c.id)] ||= {})[c.id] = [...c.ex, c.syn, c.col];
}
function wcKeep() { try { localStorage.setItem(WC_KEY, JSON.stringify({ at: WC.at, cards: [...WC.cards.values()] })); } catch { /* no room: asked again next time */ } }
const wcMerge = () => { if (VB.words) for (const c of WC.cards.values()) if (!VB.byId.has(c.id)) wcPut(c); };
// New, changed and deleted cards since the last look, at most once a minute.
function wcSync() {
  if (!LL_CLOUD || !VB.words || !Cloud?.wordCards || !me() || Date.now() - WC.last < 60000) return Promise.resolve();
  return WC.going ||= Cloud.wordCards(WC.at || null).then(d => {
    WC.last = Date.now(); WC.on = d.on; WC.left = d.left; if (d.at) WC.at = d.at;
    for (const c of d.cards) { WC.cards.set(c.id, c); wcPut(c); }
    for (const id of d.off) { WC.cards.delete(id); wcOut(id); }
    if (d.at) wcKeep();
    if ($('#vb-sg')) drawSuggest();
  }).catch(() => { WC.last = Date.now(); /* older database or no connection: the base alone works */ }).finally(() => { WC.going = null; });
}

/* ---------- the student: under the suggestions ---------- */
function wcOffer(q) {
  const k = wcWord(q);
  if (!LL_CLOUD || !WC.on || !VB.words || baseOf(q)) return '';   // the word is there already
  if (!k) return /[а-яёәғқңөұүһі]/i.test(q) && !vocabSearch(q, 1).list.length ? '<p class="small muted wc-note">Чтобы создать карточку с ИИ, напишите слово по-английски.</p>' : '';
  if (WC.busy === k) return '<div class="vb-note muted" role="status"><span class="spinner"></span><span>ИИ готовит карточку. Это займёт несколько секунд…</span></div>';
  const said = WC.said?.k === k ? WC.said : null;
  if (said) return `<div class="vb-note" role="status"><span>${said.text}</span>${said.maybe ? `<button type="button" class="btn sm" data-act="wc-maybe" data-w="${esc(said.maybe)}" translate="no">${esc(said.maybe)}</button>` : ''}</div>`;
  if (WC.left <= 0) return '<p class="small muted wc-note">На сегодня новые карточки закончились. Возвращайтесь завтра.</p>';
  return `<div class="wc-new"><div class="wc-new-h"><b lang="en" translate="no">${esc(k)}</b><span class="small muted">Такого слова в базе нет</span></div>
    <div class="wc-btns"><button type="button" class="btn primary" data-act="wc-make">${I('sparkle', 's16')}<span>Создать с ИИ</span></button><button type="button" class="btn" data-act="v-own">${I('plus', 's16')}<span>Добавить самому</span></button></div>
    <p class="xs muted">ИИ за несколько секунд сделает перевод, пример и синонимы.</p></div>`;
}
const WC_WHY = [[/limit/i, 'На сегодня новые карточки закончились. Возвращайтесь завтра.'], [/not a word/i, 'Это не похоже на английское слово. Проверьте написание.'], [/off|not allowed/i, 'Создание карточек сейчас выключено.']];
// Nothing in the base begins like this and nothing is one letter away: the word is new, so the buttons stand first and Enter makes the card.
const wcFirst = (q, res) => !res.exact && !!wcWord(q) && !res.list.some(b => typoDist(vfold(q), b.f, 1) < 9);
async function wcMake(k) {
  if (WC.busy || !k) return;
  WC.busy = k; WC.said = null; drawSuggest();
  // A broken connection is not the end: the server finishes the card, so the page asks again.
  const ask = () => Cloud.wordMake(k).catch(error => { if (error.code && error.code !== 'unexpected') throw error; return { state: 'wait' }; });
  let say = null;
  try {
    let r = await ask();
    for (let i = 0; r.state === 'wait' && i < 12; i++) { await new Promise(ok => setTimeout(ok, 3000)); r = await ask(); }   // somebody else asked for the same word a moment ago
    if (r.state === 'ready') { WC.cards.set(r.card.id, r.card); wcKeep(); if (VB.words) wcPut(r.card); WUI.open = 's:' + r.card.id; }
    else if (r.state === 'no') say = { text: r.maybe ? 'Такого слова в словаре нет. Возможно, вы имели в виду:' : 'ИИ не нашёл такого английского слова. Проверьте написание.', maybe: r.maybe };
    else if (r.state === 'off') say = { text: 'Админ убрал эту карточку. Слово можно добавить самому.' };
    else say = { text: 'Не получилось создать карточку. Попытка не потрачена, попробуйте позже.' };
  } catch (error) { say = { text: WC_WHY.find(([re]) => re.test(error.message))?.[1] || 'Не получилось создать карточку. Попытка не потрачена, попробуйте позже.' }; }
  WC.busy = ''; if (say) WC.said = { k, ...say };
  WC.last = 0; await wcSync();
  if ($('#vb-sg')) drawSuggest();
}
const wcMark = b => b.ai ? '<span class="badge indigo wc-ai" title="Карточку создал ИИ">ИИ</span>' : '';
const wcNote = b => b?.ai ? '<p class="xs muted mt-s">Карточку создал ИИ, в ней могут быть ошибки.</p>' : '';

/* ---------- the admin: page «Слова от ИИ» ---------- */
async function wcAdminLoad() {
  try { WC.admin = await Cloud.wordAdmin(); WC.err = ''; } catch (error) { WC.err = cloudError(error); }
  const b = $('#wc-box'); if (b) b.innerHTML = wcAdminHtml();
}
function wcListHtml() {
  const q = vfold(WC.q), all = WC.admin.cards.filter(c => !q || vfold(`${c.en} ${c.kz} ${c.ru}`).includes(q)), list = all.slice(0, 100);
  return list.map(c => `<div class="list-row"><div class="grow"><div class="row wrap gap-s"><b lang="en" translate="no">${esc(c.en)}</b>${lvBadge(c.level)}${c.off ? '<span class="badge bad">Удалена</span>' : c.ai ? wcMark(c) : '<span class="badge ok">Проверена</span>'}</div>
      <div class="meta" translate="no">${esc(c.kz)} · ${esc(c.ru)}</div></div>
      ${c.off ? `<button class="btn sm" data-act="wc-back" data-id="${c.id}">Вернуть</button>` : `<button class="btn sm" data-act="wc-edit" data-id="${c.id}">${I('edit', 's16')} Исправить</button><button class="btn sm ghost" data-act="wc-del" data-id="${c.id}">Удалить</button>`}</div>`).join('')
    || emptyBox('search', q ? 'Ничего не нашлось' : 'Карточек пока нет', q ? 'Попробуйте другое слово.' : 'Они появятся, когда студенты попросят слова, которых нет в базе.');
}
function wcAdminHtml() {
  const d = WC.admin; if (!d) return `<div class="card">${WC.err ? `<p class="muted">${esc(WC.err)}</p>` : '<span class="spinner"></span>'}</div>`;
  const opts = [...new Set([5, 10, 15, 20, 30, d.perStudent])].sort((a, b) => a - b);
  return `<div class="card mb"><div class="row gap-s"><h2 class="grow">Создавать карточки с ИИ</h2><span class="small muted">${d.on ? 'Включено' : 'Выключено'}</span>${sw(d.on, 'wc-switch', '', tr('Создавать карточки с ИИ'))}</div>
      <p class="mt-s">${d.on ? 'Если слова нет в базе, студент может создать карточку. Её увидят все студенты.' : 'Студенты ищут только в готовой базе. Созданные раньше карточки остаются.'}</p>
      <div class="row wrap gap-s mt-s small"><label class="row gap-s muted" for="wc-per">Новых карточек в день на студента <select class="input sm" id="wc-per" style="width:auto">${opts.map(n => `<option ${n === d.perStudent ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <span class="muted"><span>Создано сегодня:</span> <b translate="no">${d.today} / ${d.perDay}</b></span></div></div>
    <div class="card"><div class="card-head"><h2>Карточки</h2><span class="badge">${d.cards.length}</span></div>
      ${d.cards.length > 5 ? `<div class="search mb">${I('search')}<input class="input" id="wc-q" type="search" autocomplete="off" placeholder="Найти слово" value="${esc(WC.q)}" aria-label="Найти слово"></div>` : ''}<div id="wc-list">${wcListHtml()}</div></div>`;
}
function viewWordCards() { return `${crumbs([['Материалы', '#/t/materials'], ['Слова от ИИ']])}${pageHead('Слова от ИИ', 'Карточки слов, которых не было в базе. Исправляйте ошибки: изменения увидят все студенты.')}<div id="wc-box">${wcAdminHtml()}</div>`; }
function wcAdminAfter() {
  wcAdminLoad();
  const box = $('#wc-box');
  box.oninput = e => { if (e.target.id === 'wc-q') { WC.q = e.target.value; $('#wc-list').innerHTML = wcListHtml(); } };
  box.onchange = e => { if (e.target.id === 'wc-per') wcDo(() => Cloud.wordSettings({ p_per_student: +e.target.value }), 'Лимит сохранён'); };
}
async function wcDo(work, ok) { try { await work(); toast(ok, 'ok'); } catch (error) { toast(cloudError(error), 'err'); } WC.last = 0; await wcAdminLoad(); }
function wcEdit(c) {
  const field = (name, label, value, lang) => `<div class="field mt-s"><label class="label" for="wce-${name}">${label}</label><input class="input" id="wce-${name}" name="${name}" value="${esc(value)}" ${lang ? `lang="${lang}"` : ''} autocomplete="off"></div>`;
  const pick = (name, label, list, value) => `<label class="field grow"><span class="label">${label}</span><select class="input" name="${name}" translate="no">${list.map(x => `<option ${x === value ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`;
  openModal(`<h2 lang="en" translate="no">${esc(c.en)}</h2><form id="wce">${field('kz', 'Перевод на казахский', c.kz, 'kk')}${field('ru', 'Перевод на русский', c.ru, 'ru')}
    <div class="row gap-s mt-s">${pick('level', 'Уровень', VLEVELS, c.level)}${pick('pos', 'Часть речи', WC_POS, c.pos)}</div>
    ${field('x0', 'Пример на английском', c.ex[0], 'en')}${field('x1', 'Пример на казахском', c.ex[1], 'kk')}${field('x2', 'Пример на русском', c.ex[2], 'ru')}
    ${field('syn', 'Синонимы через запятую', c.syn.join(', '), 'en')}${field('col', 'Сочетания через запятую', c.col.join(', '), 'en')}
    <p class="small" style="color:var(--bad)" id="wce-err" role="alert"></p><div class="modal-actions"><button type="button" class="btn" data-act="modal-close">Отмена</button><button class="btn primary" type="submit">Сохранить</button></div></form>`, 'lg');
  $('#wce').onsubmit = async e => {
    e.preventDefault(); const f = e.target.elements, v = n => f[n].value.trim(), many = n => v(n).split(',').map(x => x.trim()).filter(Boolean);
    if (['kz', 'ru', 'x0', 'x1', 'x2'].some(n => !v(n))) { $('#wce-err').textContent = tr('Заполните переводы и примеры.'); return; }
    try { await Cloud.wordEdit(c.id, { kz: v('kz'), ru: v('ru'), level: v('level'), pos: v('pos'), ex: [v('x0'), v('x1'), v('x2')], syn: many('syn'), col: many('col') }); } catch (error) { $('#wce-err').textContent = tr(/Invalid card/.test(error.message) ? 'Слишком длинный текст. Сократите его.' : cloudError(error)); return; }
    closeModal(); toast('Карточка исправлена', 'ok'); WC.last = 0; wcAdminLoad();
  };
}
const wcCard = el => WC.admin?.cards.find(c => c.id === +el.dataset.id);
const WCACT = {
  'wc-make': () => wcMake(wcWord(WUI.add)),
  'wc-maybe': el => { WUI.add = el.dataset.w; const f = $('#aw-term'); if (f) { f.value = WUI.add; f.focus(); } WC.said = null; drawSuggest(); },
  'wc-switch': () => wcDo(() => Cloud.wordSettings({ p_on: !WC.admin.on }), WC.admin.on ? 'Создание карточек выключено' : 'Создание карточек включено'),
  'wc-edit': el => { const c = wcCard(el); if (c) wcEdit(c); },
  'wc-del': el => { const c = wcCard(el); if (c) confirmBox('Удалить карточку?', 'Её перестанут видеть все студенты. Заново она не создастся, но её можно вернуть.', 'Удалить', () => wcDo(() => Cloud.wordDrop(c.id, true), 'Карточка удалена')); },
  'wc-back': el => wcDo(() => Cloud.wordDrop(+el.dataset.id, false), 'Карточка возвращена'),
};
