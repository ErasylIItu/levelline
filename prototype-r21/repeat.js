'use strict';
/* =========================================================
   Word review like ILS-Prep (owner's decision 2026-12-20): a card, four grades, swipe with a finger or the mouse.
   The card shows the English word; a tap turns it (Kazakh, Russian, an example). Under every grade: when the word comes back.
   Swipe right = «Хорошо», left = «Не знаю»; keys 1-4, arrows, space or Enter turns the card.
   Also here: sorting the words of the base by swipe («Знаю» / «Учить»), importing a list of words,
   and the words of a student for the curator and the admin.
   The schedule itself (wordNext, gradeWord, dueWords) is in words.js.
   ========================================================= */
const WRV = { on: false, list: [], i: 0, flip: false, got: [0, 0, 0, 0], started: false };
const rvWord = () => myWords().find(w => w.id === WRV.list[WRV.i]);

function openReview() {
  vocabLoad();
  const list = dueWords().map(w => w.id);
  if (!list.length) { toast(nothingDue()); return; }
  Object.assign(WRV, { on: true, list, i: 0, flip: false, got: [0, 0, 0, 0], started: false });
  openModal('<div id="rv" aria-live="polite"></div>', 'lg', () => { WRV.on = false; SRT.on = false; render(); });
  drawReview();
}
function rvExample(term) {
  const b = baseOf(term); if (!b) return '';
  const d = vbDetails(b.id);
  if (d) return `<p class="fx-en" lang="en">${esc(d[0])}</p><p class="fx-kz" translate="no" lang="kk">${esc(d[1])}</p>`;
  vbLoadDetails(b.id).then(() => { if (WRV.on && WRV.flip && rvWord()?.term === term) drawReview(); }).catch(() => { });
  return '';
}
const cardTags = (yes, no) => `<span class="rv-tag yes">${yes}</span><span class="rv-tag no">${no}</span>`;
function drawReview() {
  const box = $('#rv'); if (!box) return;
  if (WRV.i >= WRV.list.length) { box.innerHTML = reviewEnd(); return; }
  const w = rvWord(); if (!w) { WRV.i++; drawReview(); return; }
  const b = baseOf(w.term), prev = wordPreview(w), tr = wTr(w);
  const back = WRV.flip
    ? `<div class="rv-tr" translate="no">${esc(tr || '—')}</div>${b?.ru && !shareVariant(b.ru, tr) ? `<div class="rv-ru" translate="no">${esc(b.ru)}</div>` : ''}${rvExample(w.term)}`
    : '<div class="small muted">Нажмите, чтобы увидеть перевод</div>';
  box.innerHTML = `<div class="play-top"><div class="grow"><div class="b">Повторение слов</div><div class="xs muted">Осталось: ${WRV.list.length - WRV.i}</div></div></div>
    <div class="bar mb" role="progressbar" aria-valuenow="${WRV.i}" aria-valuemax="${WRV.list.length}"><i style="width:${WRV.i / WRV.list.length * 100}%"></i></div>
    <div class="rv-stage"><div class="rv-card ${WRV.flip ? 'on' : ''}" id="rv-card" role="button" tabindex="0" aria-label="Перевернуть карточку">${cardTags('Хорошо', 'Не знаю')}
      ${w.pic ? wordTile(w.term, w.pic, 'lg') : ''}<div class="big-word" lang="en">${esc(w.term)}</div>
      <div class="row gap-s" style="justify-content:center">${b ? lvBadge(b.level) : ''}${isNew(w) ? `<span class="badge brand">Новое слово</span>` : ''}${w.hard ? '<span class="badge warn">Трудное</span>' : ''}<button type="button" class="btn icon sm soft" data-act="say" data-t="${esc(w.term)}" aria-label="Прослушать">${I('vol')}</button></div>
      ${back}</div></div>
    <div class="rv-grades">${WG.map((g, i) => `<button type="button" class="rv-g g${i}" data-act="rv-grade" data-g="${i}"><span class="k">${i + 1}</span><b>${g}</b><span class="xs">${prev[i]}</span></button>`).join('')}</div>
    <p class="xs muted center mt-s">Свайп вправо — «Хорошо», влево — «Не знаю». Клавиши 1–4, пробел переворачивает карточку.</p>`;
  swipeCard($('#rv-card'), dir => rvGrade(dir > 0 ? 2 : 0), () => { WRV.flip = !WRV.flip; drawReview(); });
}
function rvGrade(g) {
  const w = rvWord(); if (!w) return;
  const u = me();
  if (!WRV.started) { WRV.started = true; const a = (S.activity[u.id] ||= {}); a[today()] = (a[today()] || 0) + 1; }
  gradeWord(u.id, w.id, g); WRV.got[g]++;
  if (g === 0) WRV.list.push(w.id);   // «Не знаю»: once more at the end of this review
  save(); WRV.i++; WRV.flip = false; drawReview();
}
function reviewEnd() {
  const more = dueWords().length;
  return `<div class="result"><div class="medal">${I('trophy')}</div><h2 style="padding:0">Повторение закончено</h2><p class="muted">${more ? `Ещё к повторению: ${more}` : esc(nothingDue())}</p>
    <div class="grid g4 mt res-nums">${WG.map((g, i) => `<div class="stat" style="display:block"><div class="v">${WRV.got[i]}</div><div class="s">${g}</div></div>`).join('')}</div>
    <div class="row mt res-btns" style="justify-content:center">${more ? `<button class="btn" data-act="rv-more">${I('refresh', 's16')} Продолжить</button>` : ''}<button class="btn primary" data-act="modal-close">Готово</button></div></div>`;
}

/* A card that follows the finger or the mouse: far enough to a side = a choice, a short press = a tap. */
function swipeCard(card, onSwipe, onTap) {
  if (!card) return;
  let x0 = null, dx = 0;
  const reset = () => { card.style.transform = ''; card.style.setProperty('--yes', 0); card.style.setProperty('--no', 0); };
  card.onpointerdown = e => {
    if (e.button > 0 || e.target.closest('button')) return;
    x0 = e.clientX; dx = 0; card.setPointerCapture(e.pointerId); card.classList.add('drag');
  };
  card.onpointermove = e => {
    if (x0 == null) return;
    dx = e.clientX - x0;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    card.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 110)));
    card.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 110)));
  };
  const up = cancel => {
    if (x0 == null) return;
    x0 = null; card.classList.remove('drag');
    if (!cancel && Math.abs(dx) > 110) {
      card.style.transform = `translateX(${dx > 0 ? 700 : -700}px) rotate(${dx > 0 ? 30 : -30}deg)`; card.style.opacity = '0';
      setTimeout(() => onSwipe(dx), 160); return;
    }
    reset();
    if (!cancel && Math.abs(dx) < 6) onTap?.();
  };
  card.onpointerup = () => up(false);
  card.onpointercancel = () => up(true);
}
document.addEventListener('keydown', e => {
  if (e.target.closest?.('input,textarea,select')) return;
  const onBtn = e.target.closest?.('button');
  if (WRV.on && $('#rv-card')) {
    if (/^[1-4]$/.test(e.key)) { e.preventDefault(); rvGrade(+e.key - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); rvGrade(2); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); rvGrade(0); }
    else if ((e.key === ' ' || e.key === 'Enter') && !onBtn) { e.preventDefault(); WRV.flip = !WRV.flip; drawReview(); }
  } else if (SRT.on && $('#srt-card')) {
    if (e.key === 'ArrowRight') { e.preventDefault(); sortPick(true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); sortPick(false); }
    else if ((e.key === ' ' || e.key === 'Enter') && !onBtn) { e.preventDefault(); SRT.flip = !SRT.flip; drawSort(); }
  }
});

/* ---------- sorting the base by swipe: right «Знаю», left «Учить» ---------- */
const SRT = { on: false, list: [], i: 0, done: [], flip: false, level: 'A1' };
async function openSort() {
  if (!(await vocabLoad())) { toast('База слов не загрузилась'); return; }
  const owned = ownedSet(); SRT.level = catLevel();
  Object.assign(SRT, { on: true, list: VB.words.filter(b => b.level === SRT.level && !owned.has(norm(b.en))), i: 0, done: [], flip: false });
  if (!SRT.list.length) { SRT.on = false; toast('Все слова этого уровня уже в словаре'); return; }
  openModal('<div id="srt" aria-live="polite"></div>', 'lg', () => { SRT.on = false; WRV.on = false; render(); });
  drawSort();
}
function drawSort() {
  const box = $('#srt'); if (!box) return;
  const b = SRT.list[SRT.i], learn = SRT.done.filter(x => !x.known).length, known = SRT.done.length - learn;
  const head = `<div class="play-top"><div class="grow"><div class="b row gap-s">Разобрать слова ${lvBadge(SRT.level)}</div><div class="xs muted">Учить: ${learn} · Знаю: ${known}</div></div></div>`;
  if (!b) { box.innerHTML = `${head}${emptyBox('circleCheck', 'Слова этого уровня разобраны', 'Новые слова появятся в повторении.')}<div class="modal-actions"><button class="btn primary" data-act="modal-close">Готово</button></div>`; return; }
  box.innerHTML = `${head}<div class="rv-stage"><div class="rv-card ${SRT.flip ? 'on' : ''}" id="srt-card" role="button" tabindex="0" aria-label="Показать перевод">${cardTags('Знаю', 'Учить')}
      <div class="big-word" lang="en">${esc(b.en)}</div><div class="row gap-s" style="justify-content:center"><i class="small muted" translate="no">${esc(b.pos)}</i><button type="button" class="btn icon sm soft" data-act="say" data-t="${esc(b.en)}" aria-label="Прослушать">${I('vol')}</button></div>
      ${SRT.flip ? `<div class="rv-tr" translate="no" lang="kk">${esc(b.kz)}</div><div class="rv-ru" translate="no">${esc(b.ru)}</div>` : '<div class="small muted">Нажмите, чтобы увидеть перевод</div>'}</div></div>
    <div class="row mt wrap" style="justify-content:center;gap:10px"><button class="btn" data-act="srt-undo" ${SRT.done.length ? '' : 'disabled'}>${I('refresh', 's16')} Отменить</button><button class="btn" data-act="srt" data-v="0">${I('left', 's16')} Учить</button><button class="btn primary" data-act="srt" data-v="1">Знаю ${I('right', 's16')}</button></div>
    <p class="xs muted center mt-s">Свайп вправо — «Знаю», влево — «Учить». Стрелки ← и → тоже работают. «Знаю» проверим через 60 дней.</p>`;
  swipeCard($('#srt-card'), dir => sortPick(dir > 0), () => { SRT.flip = !SRT.flip; drawSort(); });
}
function sortPick(known) {
  const b = SRT.list[SRT.i]; if (!b) return;
  const w = addWord(me().id, b.en, b.kz, null, '', true);
  if (w) { if (known) wordKnown(w); save(); SRT.done.push({ id: w.id, known }); }
  SRT.i++; SRT.flip = false; drawSort();
}

/* ---------- import of a list: words found in the base, own translations after « - » ---------- */
const IMP = { rows: [] };
function openImport() {
  vocabLoad(); IMP.rows = [];
  openModal(`<h2>Импорт списка слов</h2><p class="small muted">Вставьте слова: каждое с новой строки или через запятую. Перевод можно написать сразу: <span translate="no">«book - кітап»</span>. Слова найдутся в базе на 9706 слов.</p>
    <textarea class="input mt" id="imp-t" rows="7" placeholder="apple&#10;book - кітап&#10;travel" aria-label="Список слов"></textarea><div id="imp-res"></div>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Отмена</button><button class="btn" data-act="imp-find">Найти слова</button><button class="btn primary" data-act="imp-add" id="imp-add" disabled>Добавить</button></div>`, 'lg');
  $('#imp-t').focus();
}
function importParse(text) {
  let lines = String(text || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  if (lines.length === 1 && !/\s[-–—]\s|\t|=/.test(lines[0])) lines = lines[0].split(/[,;]/).map(x => x.trim()).filter(Boolean);
  const seen = new Set(), out = [];
  for (const line of lines.slice(0, 300)) {
    const m = /^(.+?)(?:\s+[-–—]\s+|\t+|\s*=\s*)(.+)$/.exec(line);
    const term = (m ? m[1] : line).replace(/^\d+[.)]\s*/, '').trim(), tr = m ? m[2].trim() : '';
    if (!term || seen.has(norm(term))) continue;
    seen.add(norm(term)); out.push({ term, tr });
  }
  return out;
}
async function importFind() {
  await vocabLoad();
  const owned = ownedSet();
  IMP.rows = importParse($('#imp-t').value).map(r => { const b = baseOf(r.term); return { ...r, term: b ? b.en : r.term, b, owned: owned.has(norm(b ? b.en : r.term)) }; });
  const box = $('#imp-res'); if (!box) return;
  if (!IMP.rows.length) { box.innerHTML = '<p class="small muted mt">Слов не нашлось. Вставьте хотя бы одно слово.</p>'; $('#imp-add').disabled = true; return; }
  const row = (r, i) => `<div class="list-row"><div class="grow"><b lang="en">${esc(r.term)}</b>${r.b ? ' ' + lvBadge(r.b.level) : ''}<div class="small">${r.owned ? '<span class="muted">Уже в словаре</span>'
    : r.tr || r.b ? `<span translate="no">${esc(r.tr || r.b.kz)}</span>` : `<input class="input sm mt-s" data-imp="${i}" placeholder="Нет в базе — впишите перевод" aria-label="Перевод слова ${esc(r.term)}">`}</div></div></div>`;
  const add = IMP.rows.filter(r => !r.owned).length;
  box.innerHTML = `<p class="small b mt">Найдено в базе: ${IMP.rows.filter(r => r.b).length} из ${IMP.rows.length}</p><div class="imp-list">${IMP.rows.map(row).join('')}</div>`;
  $('#imp-add').disabled = !add; $('#imp-add').textContent = `Добавить: ${add}`;
}
function importAdd() {
  const u = me(); let n = 0;
  IMP.rows.forEach((r, i) => {
    if (r.owned) return;
    const tr = r.tr || r.b?.kz || $(`[data-imp="${i}"]`)?.value.trim();
    if (!tr) return;
    const w = addWord(u.id, r.term, tr, null, '', true);
    if (w) { if (!r.b || r.tr) w.own = 1; n++; }
  });
  save(); closeModal(); render();
  toast(n ? `Добавлено слов: ${n}` : 'Ничего не добавлено: впишите переводы', n ? 'ok' : '');
}

/* ---------- the words of a student, for the curator and the admin ---------- */
async function openStudentWords(id) {
  const st = userById(id);
  openModal(`<h2>Слова: ${esc(st?.name || 'студент')}</h2><div id="sw-box" class="mt"><div class="vb-note muted"><span class="spinner"></span><span>Загружаем…</span></div></div><div class="modal-actions"><button class="btn primary" data-act="modal-close">Закрыть</button></div>`, 'lg');
  let list;
  try { list = LL_CLOUD ? await Cloud.studentWords(id) : (S.words[id] || []); }
  catch (error) { const box = $('#sw-box'); if (box) box.innerHTML = `<p class="muted">${esc(cloudError(error))}</p>`; return; }
  const box = $('#sw-box'); if (!box) return;
  list = (list || []).map(w => wordFix({ ...w }));
  if (!list.length) { box.innerHTML = emptyBox('translate', 'Слов пока нет', 'Студент ещё не добавил слова в словарь.'); return; }
  const week = dayAfter(-7), rn = list.reduce((a, w) => a + (w.rn || 0), 0), rok = list.reduce((a, w) => a + (w.rok || 0), 0);
  const stat = (k, v) => `<div class="stat" style="display:block"><div class="v">${v}</div><div class="s">${k}</div></div>`;
  const hard = list.filter(w => (w.bad || 0) > 0).sort((a, b) => b.bad - a.bad || (b.lapses || 0) - (a.lapses || 0)).slice(0, 10);
  box.innerHTML = `<div class="grid g3 res-nums">${stat('слов в словаре', list.length)}${stat('выучено', list.filter(w => w.known).length)}${stat('ждут повторения', list.filter(w => w.due && w.due <= today()).length)}${stat('повторено за 7 дней', list.filter(w => w.last && w.last >= week).length)}${stat('верно на повторении', rn ? Math.round(rok / rn * 100) + '%' : '—')}${stat('трудных слов', list.filter(w => w.hard).length)}</div>
    <h3 class="mt-l mb-s">Чаще всего забывает</h3>${hard.length ? hard.map(w => `<div class="list-row"><div class="grow"><b lang="en">${esc(w.term)}</b><div class="small" translate="no">${esc(w.tr || '')}</div></div>${w.hard ? '<span class="badge warn">Трудное</span>' : ''}<span class="small b nowrap">«Не знаю»: ${w.bad}</span></div>`).join('') : '<p class="small muted">Забытых слов нет.</p>'}`;
}

const REPACT = {
  'review': () => openReview(),
  'rv-grade': el => rvGrade(+el.dataset.g),
  'rv-more': () => { closeModal(); openReview(); },
  'srt-open': () => openSort(),
  'srt': el => sortPick(el.dataset.v === '1'),
  'srt-undo': () => {
    const last = SRT.done.pop(); if (!last) return;
    S.words[me().id] = myWords().filter(w => w.id !== last.id); save(); SRT.i = Math.max(0, SRT.i - 1); SRT.flip = false; drawSort();
  },
  'imp-open': () => openImport(),
  'imp-find': () => importFind(),
  'imp-add': () => importAdd(),
  'st-words': el => openStudentWords(el.dataset.id),
};
