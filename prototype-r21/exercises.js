'use strict';
/* =========================================================
   Exercise engine: types, player, checking, editors, comments
   ctx = { who, cid, mode: 'student'|'preview'|'view', showAns, teacher, canComment, noReveal, tools }
   ========================================================= */
const PV = {};       // preview answers (teacher editor), memory only
const DR = {};       // drafts in progress
const EDITING = {};  // edits for manually reviewed responses
const REG = {};      // key -> { ex, ctx, num }

const exKey = (ex, ctx) => `${ctx.who}|${ctx.cid || '-'}|${ex.id}`;
const getA = (k, ctx) => ctx.mode === 'preview' ? PV[k] : S.answers[k]?.again ? undefined : S.answers[k];   // again: the student is doing it once more
function setA(k, ctx, a) {
  if (ctx.mode === 'preview') { PV[k] = a; return; }
  S.answers[k] = a;
  const d = today(); (S.activity[ctx.who] ||= {})[d] = ((S.activity[ctx.who] || {})[d] || 0) + 1;
  save();
}
const txt = v => esc(v).replace(/\n/g, '<br>');
/* Text with web addresses turned into links that open in a new tab. */
const linkText = v => String(v ?? '').split(/(https?:\/\/[^\s<>"]+)/).map((part, i) => {
  if (i % 2 === 0) return esc(part);
  const url = part.replace(/[.,;:!?)\]»]+$/, '');
  return `<a class="txt-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>${esc(part.slice(url.length))}`;
}).join('');
function parseGaps(text) {
  const out = []; const re = /\[([^\]]*)\](?:\(([^)]*)\))?/g; let last = 0, m, i = 0;
  while ((m = re.exec(text || ''))) { if (m.index > last) out.push({ t: 'txt', v: text.slice(last, m.index) }); out.push({ t: 'gap', i: i++, raw: m[1], hint: m[2] || '' }); last = re.lastIndex; }
  if (last < (text || '').length) out.push({ t: 'txt', v: text.slice(last) });
  return out;
}
const gapsOf = text => parseGaps(text).filter(x => x.t === 'gap');
// The star marks the right option on either side of the word: [is/are*] and [is/*are] mean the same.
const selOpts = raw => raw.split('/').map(s => s.trim()).filter(Boolean).map(s => ({ t: s.replace(/^\*|\*$/g, '').trim(), c: /^\*|\*$/.test(s) }));
// Two options: a third try would only be the answer itself, so two tries.
const gapTries = raw => selOpts(raw).length === 2 ? 2 : 3;
const selCorrect = raw => { const o = selOpts(raw); return (o.find(x => x.c) || o[0] || { t: '' }).t; };
const splitPair = line => { const m = line.split(/\s+[—–-]\s+|\s*=\s*|\t/); return [m[0]?.trim() || '', m.slice(1).join(' ').trim()]; };
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const ok = items => items.length > 0 && items.every(Boolean);
const cls = (res, i) => res ? (res[i] ? 'ok' : res[i] === false ? 'bad' : '') : '';
const rcls = (st, i) => st.shown?.includes(i) ? 'shown' : cls(st.res, i);
const graded = ex => !!(T[ex.type] && (T[ex.type].auto || T[ex.type].review || T[ex.type].game));
const answered = (ex, k) => { const a = S.answers[k]; if (!a || a.partial) return false; const t = T[ex.type]; return t.auto ? true : t.review ? !!a.review : !!a.done; };

/* ---------- type registry ---------- */
const T = {};
const exName = ex => richPlain(ex.title) || T[ex.type].label;   // for lists and messages, without colours
const NOTE_ICON = { blue: 'info', green: 'circleCheck', yellow: 'zap', red: 'alert', grey: 'pin' };
const COLOR_NAMES = { blue: 'Синий', green: 'Зелёный', yellow: 'Жёлтый', red: 'Красный', grey: 'Серый' };

T.note = {
  label: 'Заметка', icon: 'note', info: true, noHead: true,
  def: () => ({ color: 'blue', text: 'Текст заметки' }),
  render: ex => `<div class="callout c-${ex.data.color || 'blue'}"><span class="ci">${I(NOTE_ICON[ex.data.color] || 'info')}</span><div class="grow">${ex.title ? `<h4>${richText(ex.title)}</h4>` : ''}<div class="txt">${richText(ex.data.text, linkText)}</div></div></div>`,
  editor: ex => `<label class="label">Цвет</label><div class="row wrap gap-s mb">${Object.keys(COLOR_NAMES).map(c => `<button type="button" class="chip ${ex.data.color === c ? 'on' : ''}" data-act="ed-color" data-c="${c}"><span class="callout c-${c}" style="padding:0;width:12px;height:12px;border-radius:50%;border-width:2px"></span>${COLOR_NAMES[c]}</button>`).join('')}</div><input type="hidden" name="color" value="${esc(ex.data.color)}"><span class="label">Текст</span>${richField('text', ex.data.text, tr('Текст'), 7)}`,
  read: f => ({ color: f.color.value, text: f.text.value }),
};

T.words = {
  label: 'Список слов', icon: 'translate', info: true,
  def: () => ({ items: [['hello', 'привет'], ['friend', 'друг']] }),
  render: (ex, st) => `<div class="words-list">${ex.data.items.map(([rt, rtr]) => { const t = richPlain(rt), tr = richPlain(rtr), have = st.ctx.mode === 'student' && myWords().some(w => norm(w.term) === norm(t)); return `<div class="w">${wordTile(t)}<div class="grow"><div class="b">${richText(rt)}</div><div class="small muted">${richText(rtr)}</div></div><button class="btn icon sm ghost" data-act="say" data-t="${esc(t)}" aria-label="Прослушать «${esc(t)}»" title="Прослушать">${I('vol')}</button>${st.ctx.mode === 'student' ? `<button class="btn sm ${have ? 'ghost' : ''}" data-act="w-add" data-t="${esc(t)}" data-tr="${esc(tr)}" ${have ? 'disabled' : ''}>${I(have ? 'check' : 'plus', 's16')} ${have ? 'В словаре' : 'В словарь'}</button>` : ''}</div>`; }).join('')}</div>`,
  editor: ex => `<span class="label">Слова — по одному в строке</span>${richField('lines', ex.data.items.map(p => p.join(' — ')).join('\n'), tr('Слова — по одному в строке'), 7)}<div class="hint">Формат <span class="syntax">слово — перевод</span>. Если перевод не указан, подставим его сами для частых слов.</div>`,
  read: f => ({ items: richLines(f.lines.value).map(richPair).map(([a, b]) => [a, b || autoTranslate(richPlain(a))]) }),
};

/* Gap exercises checked gap by gap (choose a word / type a word / drag a word): 3 attempts per gap.
   Old answers sent all at once keep the old look. */
const gapLive = st => st.A ? !!st.A.gaps : st.ctx.mode !== 'view';
const gapDots = (g, max = DG_MAX) => { const err = Math.min(g.err || 0, max); return `<span class="dg-dots" aria-hidden="true">${[...Array(max).keys()].map(n => `<i class="${n < err ? 'bad' : n === err && g.ok ? 'ok' : ''}"></i>`).join('')}</span>`; };
const gapHint = p => p.hint ? `<span class="gap-hint">(${esc(p.hint)})</span>` : '';
// The same start width for every gap, so the size does not give the answer away; it grows while typing.
const gapWidth = (p, value) => Math.max(6, String(value || '').length + 1);

T.gap_input = {
  label: 'Впиши слово в пропуск', icon: 'textCursor', auto: true, instant: true, typed: true,
  def: () => ({ text: 'I [am] Tom. You [are/\'re](be) my friend.' }),
  render: (ex, st) => {
    const live = gapLive(st), gaps = st.A?.gaps || [], vals = st.A?.v?.g || {}, flash = GTF[st.k];
    const fx = richReader(), body = parseGaps(ex.data.text).map(p => {
      if (p.t === 'txt') return fx.text(p.v);
      if (!live) {
        const value = st.d.g?.[p.i] || '';
        return fx.wrap(`<input class="gap ${cls(st.res, p.i)}" data-gi="${p.i}" value="${esc(value)}" ${st.inter ? '' : 'disabled'} aria-label="Пропуск ${p.i + 1}" size="${gapWidth(p, value)}" autocomplete="off" spellcheck="false">${gapHint(p)}${st.reveal && (!st.res || !st.res[p.i]) && p.raw.trim() ? `<span class="right-ans">${esc(p.raw.split('/')[0])}</span>` : ''}`);
      }
      const g = gaps[p.i] || {}, done = g.ok || g.shown;
      const value = done ? (vals[p.i] ?? '') : (st.d.g?.[p.i] || '');
      const state = g.shown ? 'shown' : g.ok ? 'ok' : flash?.g === p.i ? 'bad' : '';
      const label = `Пропуск ${p.i + 1}${g.shown ? `: показан ответ ${value}` : ''}${g.err ? `, ошибок ${g.err} из 3` : ''}`;
      return fx.wrap(`<span class="dg-slot"><input class="gap ${state}" data-gi="${p.i}" data-live="1" value="${esc(value)}" ${st.inter && !done ? '' : 'disabled'} aria-label="${esc(label)}" size="${gapWidth(p, value)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" ${g.shown ? 'title="Показан правильный ответ"' : ''}>${gapDots(g)}</span>${gapHint(p)}`);
    }).join('');
    return `${live && st.inter ? '<p class="hint drag-hint">Впишите слово и нажмите Enter. На каждый пропуск 3 попытки.</p>' : ''}<div class="gap-text ${live ? 'is-live' : ''}">${body}</div>`;
  },
  eval: (ex, d) => gapsOf(ex.data.text).map(g => { const v = loose(d.g?.[g.i]); if (!g.raw.trim()) return !!v; return g.raw.split('/').map(loose).includes(v); }),
  answers: (ex, i) => { const raw = gapsOf(ex.data.text)[i].raw; return { list: raw.split('/'), free: !raw.trim(), show: raw.split('/')[0].trim() }; },
  editor: ex => `<span class="label">Текст с пропусками</span>${richField('text', ex.data.text, tr('Текст с пропусками'), 6)}<div class="hint">Ответ в квадратных скобках: <span class="syntax">[ответ]</span> · варианты <span class="syntax">[ответ/ещё ответ]</span> · подсказка <span class="syntax">[ответ](подсказка)</span> · свободный ответ <span class="syntax">[]</span> <b id="gap-count"></b></div>`,
  read: f => ({ text: f.text.value }),
};

T.gap_select = {
  label: 'Выбери слово для пропуска', icon: 'chevSquare', auto: true, instant: true, picked: true,
  def: () => ({ text: 'You [is/are*/am] amazing.' }),
  render: (ex, st) => {
    const live = gapLive(st), gaps = st.A?.gaps || [], vals = st.A?.v?.g || {}, flash = GTF[st.k];
    const fx = richReader(), body = parseGaps(ex.data.text).map(p => {
      if (p.t === 'txt') return fx.text(p.v);
      const g = gaps[p.i] || {}, done = live && (g.ok || g.shown);
      const wait = live ? GTP[st.k]?.[p.i] : null, wrong = live && wait == null && flash?.g === p.i ? flash.v : null;
      const selected = wait ?? wrong ?? (live ? (done ? vals[p.i] ?? '' : '') : st.d.g?.[p.i] || '');
      const open = st.inter && !done && wait == null;
      const id = `gap-options-${st.k}-${p.i}`;
      const options = selOpts(p.raw), tries = gapTries(p.raw), longest = Math.min(24, Math.max(2, ...options.map(o => o.t.length)));
      const menuItems = shuffle(options, ex.id + p.i, false).map(index => {
        const word = options[index].t, chosen = !live && selected === word;
        return `<button type="button" class="gap-choice" data-act="gap-choice" data-gap="${p.i}" data-word="${esc(word)}" aria-pressed="${chosen}"><span>${esc(word)}</span>${chosen ? I('check', 's16') : ''}</button>`;
      }).join('');
      const menu = open ? `<span class="gap-menu" id="${esc(id)}" popover="auto" role="group" aria-label="Варианты для пропуска ${p.i + 1}">${menuItems}${!live && selected ? `<button type="button" class="gap-choice gap-clear" data-act="gap-choice" data-gap="${p.i}" data-word="">${I('x', 's16')} Сбросить выбор</button>` : ''}</span>` : '';
      const answer = !live && st.reveal && !st.res?.[p.i] ? `<span class="right-ans">${esc(selCorrect(p.raw))}</span>` : '';
      const state = live ? (wait != null ? 'is-wait' : wrong != null ? 'bad' : g.shown ? 'shown' : g.ok ? 'ok' : '') : cls(st.res, p.i);
      const icon = open ? I('down', 's16') : live ? (g.ok ? I('check', 's16') : '') : st.res ? I(st.res[p.i] ? 'check' : 'x', 's16') : '';
      const trigger = `<button type="button" class="gap-trigger ${state} ${selected ? 'is-filled' : 'is-empty'}" data-gap-trigger="${p.i}" ${open ? `popovertarget="${esc(id)}"` : 'disabled'} aria-label="Пропуск ${p.i + 1}${selected ? ': ' + esc(selected) : ''}${g.err ? `, ошибок ${g.err} из ${tries}` : ''}" ${g.shown ? 'title="Показан правильный ответ"' : ''}><span>${esc(selected)}</span>${icon}</button>`;
      return fx.wrap(live ? `<span class="dg-slot"><span class="gap-picker" style="--gap-ch:${longest}">${trigger}${menu}</span>${gapDots(g, tries)}</span>` : `<span class="gap-picker" style="--gap-ch:${longest}">${trigger}${menu}</span>${answer}`);
    }).join('');
    return `${live && st.inter ? `<p class="hint drag-hint">${gapsOf(ex.data.text).every(g => gapTries(g.raw) === 2) ? 'Выберите слово для каждого пропуска. На каждый пропуск 2 попытки.' : gapsOf(ex.data.text).some(g => gapTries(g.raw) === 2) ? 'Выберите слово для каждого пропуска. Точки рядом показывают, сколько попыток.' : 'Выберите слово для каждого пропуска. На каждый пропуск 3 попытки.'}</p>` : ''}<div class="gap-text ${live ? 'is-live' : ''}">${body}</div>`;
  },
  eval: (ex, d) => gapsOf(ex.data.text).map(g => !!d.g?.[g.i] && loose(d.g[g.i]) === loose(selCorrect(g.raw))),
  answers: (ex, i) => { const raw = gapsOf(ex.data.text)[i].raw; return { list: [selCorrect(raw)], free: false, show: selCorrect(raw), tries: gapTries(raw) }; },
  editor: ex => `<span class="label">Текст с вариантами</span>${richField('text', ex.data.text, tr('Текст с вариантами'), 6)}<div class="hint">Варианты через слэш, верный — со звёздочкой: <span class="syntax">[вариант/верный*/вариант]</span> <b id="gap-count"></b></div>`,
  read: f => ({ text: f.text.value }),
};

const wordBank = ex => { if (ex.data.bank) return ex.data.bank; const c = T[ex.type].words(ex); return shuffle(c, ex.id, false).map(i => c[i]); };
T.gap_drag = {
  label: 'Перетащи слово в пропуск', icon: 'move', auto: true, instant: true,
  def: () => ({ text: 'I [am] Anna. She [is] from Spain.' }),
  words: ex => gapsOf(ex.data.text).map(g => g.raw.split('/')[0].trim()),
  bank: ex => wordBank(ex),
  render: (ex, st) => {
    const bank = T.gap_drag.bank(ex), A = st.A;
    // Live: every word is checked at once, 3 attempts per gap. Old answers (sent all at once) keep the old look.
    const live = A ? !!A.gaps : st.ctx.mode !== 'view';
    const placed = live ? (A?.v?.p || {}) : (st.d.p || {}), gaps = A?.gaps || [], flash = DGF[st.k];
    const used = new Set(Object.values(placed).map(Number));
    const tiles = bank.map((word, index) => used.has(index)
      ? (live ? `<button type="button" class="chip-w used" disabled aria-label="${esc(word)} — уже на месте">${esc(word)}</button>` : '')
      : `<button type="button" class="chip-w ${st.d.sel === index ? 'sel' : ''}" data-act="dg-chip" data-b="${index}" aria-pressed="${st.d.sel === index}">${esc(word)}</button>`).join('');
    const left = bank.some((_, index) => !used.has(index));
    const words = left || live ? `<div class="bank drag-bank" role="group" aria-label="Слова">${tiles}</div><p class="hint drag-hint">${live ? 'Перетащите слово в пропуск или нажмите на слово, затем на пропуск. На каждый пропуск 3 попытки.' : 'Выберите слово, затем пропуск. Нажмите на вставленное слово, чтобы вернуть его.'}</p>` : '<p class="hint drag-hint">Все слова расставлены. Нажмите на слово, чтобы вернуть его.</p>';
    const fx = richReader(), text = parseGaps(ex.data.text).map(token => {
      if (token.t === 'txt') return fx.text(token.v);
      const g = gaps[token.i] || {}, wrong = flash?.g === token.i ? bank[flash.w] : null;
      const word = wrong ?? bank[placed[token.i]];
      const isFilled = word != null, done = live && (g.ok || g.shown);
      const state = wrong != null ? 'bad' : g.shown ? 'shown' : g.ok ? 'ok' : live ? '' : cls(st.res, token.i);
      const label = `Пропуск ${token.i + 1}${g.shown ? `: показан ответ ${word}` : isFilled ? `: ${word}` : ', пусто'}${live && g.err ? `, ошибок ${g.err} из 3` : ''}`;
      const answer = !live && st.reveal && !st.res?.[token.i] ? `<span class="right-ans">${esc(token.raw.split('/')[0])}</span>` : '';
      // Three attempt dots stacked next to the gap: red for a mistake, green for the attempt that was right.
      const err = Math.min(g.err || 0, DG_MAX);
      const mark = !live ? '' : `<span class="dg-dots" aria-hidden="true">${[0, 1, 2].map(n => `<i class="${n < err ? 'bad' : n === err && g.ok ? 'ok' : ''}"></i>`).join('')}</span>`;
      const btn = `<button type="button" class="gap drag-gap ${isFilled ? 'is-filled' : 'is-empty'} ${state}" data-act="dg-gap" data-g="${token.i}" ${st.inter && !done ? '' : 'disabled'} aria-label="${esc(label)}" ${g.shown ? 'title="Показан правильный ответ"' : ''}>${isFilled ? esc(word) : '<span aria-hidden="true">…</span>'}</button>`;
      return fx.wrap(live ? `<span class="dg-slot">${btn}${mark}</span>` : btn + answer);
    }).join('');
    return `${st.inter ? words : ''}<div class="gap-text drag-text ${live ? 'is-live' : ''}">${text.split('<br>').map(line => `<div class="drag-line">${line || '&nbsp;'}</div>`).join('')}</div>`;
  },
  eval: (ex, d) => { const bank = T.gap_drag.bank(ex); return gapsOf(ex.data.text).map(g => d.p?.[g.i] != null && norm(bank[d.p[g.i]]) === norm(g.raw.split('/')[0])); },
  editor: ex => `<span class="label">Текст с пропусками</span>${richField('text', ex.data.text, tr('Текст с пропусками'), 6)}<div class="hint">Слово для пропуска в скобках: <span class="syntax">[ответ]</span>. Студент соберёт ответы из перемешанного банка слов. <b id="gap-count"></b></div>`,
  read: f => ({ text: f.text.value }),
};

/* Words under pictures: the same rules as drag words, 3 tries per picture. */
const PIC_MAX = 24;
T.pic_drag = {
  label: 'Слова с картинками', icon: 'image', auto: true, instant: true,
  def: () => ({ items: [] }),
  parts: ex => ex.data.items.length,
  words: ex => ex.data.items.map(x => String(x.w || '').trim()),
  render: (ex, st) => {
    const items = ex.data.items;
    if (!items.length) return emptyBox('image', 'Картинки ещё не добавлены', 'Здесь появятся картинки со словами.');
    const bank = wordBank(ex), placed = st.A?.v?.p || {}, gaps = st.A?.gaps || [], flash = DGF[st.k], used = new Set(Object.values(placed).map(Number));
    const tiles = bank.map((word, i) => used.has(i) ? `<button type="button" class="chip-w used" disabled>${esc(word)}</button>`
      : `<button type="button" class="chip-w ${st.d.sel === i ? 'sel' : ''}" data-act="dg-chip" data-b="${i}" aria-pressed="${st.d.sel === i}">${esc(word)}</button>`).join('');
    const cards = items.map((x, i) => {
      const g = gaps[i] || {}, done = g.ok || g.shown, wrong = flash?.g === i ? bank[flash.w] : null, word = wrong ?? bank[placed[i]];
      const state = wrong != null ? 'bad' : g.shown ? 'shown' : g.ok ? 'ok' : '';
      const hint = word == null && st.reveal && x.w ? `<span class="right-ans">${esc(x.w)}</span>` : '';
      return `<div class="pic-card"><img src="${esc(x.img)}" alt="Картинка ${i + 1}" loading="lazy" draggable="false"><div class="pic-slot"><button type="button" class="gap drag-gap ${word != null ? 'is-filled' : 'is-empty'} ${state}" data-act="dg-gap" data-g="${i}" ${st.inter && !done ? '' : 'disabled'} aria-label="Картинка ${i + 1}: ${word != null ? esc(word) : '…'}">${word != null ? esc(word) : '<span aria-hidden="true">…</span>'}</button>${gapDots(g)}</div>${hint}</div>`;
    }).join('');
    return `${st.inter ? `<p class="hint drag-hint">Перетащите слово под картинку или нажмите на слово, затем на поле. На каждую картинку 3 попытки.</p><div class="bank drag-bank pic-bank" role="group" aria-label="Слова">${tiles}</div>` : ''}<div class="gap-text pic-grid">${cards}</div>`;
  },
  eval: (ex, d) => { const bank = wordBank(ex); return ex.data.items.map((x, i) => d.p?.[i] != null && norm(bank[d.p[i]]) === norm(x.w)); },
  editor: (ex, own) => {
    const items = ex.data.items || [];
    return `<span class="label">Картинки и слова</span><input type="hidden" name="items" value="${esc(JSON.stringify(items))}">
      <div class="pic-edit">${own && items.length ? '<div class="pic-edit-row pic-edit-head" aria-hidden="true"><span>Правильный ответ</span><span>Другие варианты</span></div>' : ''}${items.map((x, i) => `<div class="pic-edit-row"><img src="${esc(x.img)}" alt="Картинка ${i + 1}"><input class="input pic-w" data-i="${i}" value="${esc(x.w || '')}" placeholder="${own ? 'Правильный ответ' : 'Слово к картинке'}" aria-label="Слово к картинке ${i + 1}" autocomplete="off">${own ? `<input class="input pic-o" data-i="${i}" value="${esc((x.o || []).join(' / '))}" placeholder="Другие варианты: a / an" aria-label="Другие варианты к картинке ${i + 1}" autocomplete="off">` : ''}<button type="button" class="btn icon sm ghost" data-act="pic-del" data-i="${i}" aria-label="Удалить картинку ${i + 1}">${I('trash', 's16')}</button></div>`).join('')}</div>
      <div class="row mt-s"><label class="btn sm">${I('upload', 's16')} Загрузить картинки<input type="file" accept="image/*" multiple data-upload-pics hidden></label></div>
      <div class="hint">Можно выбрать сразу несколько картинок, до ${PIC_MAX}. Рядом с каждой напишите слово или короткую фразу: студент увидит слова вперемешку.</div>`;
  },
  read: f => {
    let items = []; try { items = JSON.parse(f.items.value || '[]'); } catch {}
    $$('.pic-w', f).forEach(el => { if (items[+el.dataset.i]) items[+el.dataset.i].w = el.value; });
    $$('.pic-o', f).forEach(el => { const x = items[+el.dataset.i], o = uniqWords(el.value.split('/')); if (x) { if (o.length) x.o = o; else delete x.o; } });
    return { items };
  },
};

T.test = {
  label: 'Тест', icon: 'listChecks', auto: true,
  def: () => ({ qs: [{ q: 'Вопрос', opts: [{ t: 'Верный ответ', c: true }, { t: 'Неверный', c: false }] }] }),
  render: (ex, st) => ex.data.qs.map((q, qi) => {
    const multi = q.multi ?? q.opts.filter(o => o.c).length > 1, sel = st.d.s?.[qi] || [];
    return `<div class="q"><div class="q-t">${ex.data.qs.length > 1 ? `<span class="faint question-number">${qi + 1}.</span>` : ''}<span class="question-text">${richText(q.q)}</span>${multi ? '<span class="badge">несколько ответов</span>' : ''}${st.final && st.res ? `<span class="badge ${st.res[qi] ? 'ok' : 'bad'}">${I(st.res[qi] ? 'check' : 'x')} ${st.res[qi] ? 'Верно' : 'Неверно'}</span>` : ''}</div><div class="opts" role="${multi ? 'group' : 'radiogroup'}">${q.opts.map((o, oi) => {
      let c = sel.includes(oi) ? 'sel' : '';
      if (st.res) { if (sel.includes(oi)) c = (q.multi != null || st.final && st.ctx.mode === 'student' ? st.res[qi] : o.c) ? 'ok' : 'bad'; else if (st.reveal && o.c) c = 'ok'; }
      else if (st.reveal && o.c) c += ' ok';
      return `<button class="opt ${multi ? 'multi' : ''} ${c}" data-act="t-opt" data-q="${qi}" data-o="${oi}" ${st.inter ? '' : 'disabled'} role="${multi ? 'checkbox' : 'radio'}" aria-checked="${sel.includes(oi)}"><span class="mk"></span><span class="opt-text">${richText(o.t)}</span></button>`;
    }).join('')}</div></div>`;
  }).join(''),
  eval: (ex, d) => ex.data.qs.map((q, qi) => { const sel = (d.s?.[qi] || []).slice().sort().join(','); const right = q.opts.map((o, i) => o.c ? i : -1).filter(i => i >= 0).join(','); return sel === right; }),
  editor: ex => `<div id="qed">${ex.data.qs.map((q, qi) => `<div class="qb" data-qi="${qi}"><div class="row"><span class="ex-num">${qi + 1}</span>${richLine('class="q-text"', q.q, `Вопрос ${qi + 1}`, 'Вопрос')}<button type="button" class="btn icon sm ghost" data-act="q-del" data-qi="${qi}" aria-label="Удалить вопрос" title="Удалить вопрос">${I('trash')}</button></div>${q.opts.map((o, oi) => `<div class="opt-row"><input type="checkbox" class="check o-c" ${o.c ? 'checked' : ''} aria-label="Правильный ответ" title="Отметить правильным">${richLine('class="o-text"', o.t, `Вариант ${oi + 1}`, 'Вариант ответа')}<button type="button" class="btn icon sm ghost" data-act="o-del" data-qi="${qi}" data-oi="${oi}" aria-label="Удалить вариант">${I('x')}</button></div>`).join('')}<button type="button" class="btn xs ghost mt-s" data-act="o-add" data-qi="${qi}">${I('plus', 's16')} Добавить ответ</button></div>`).join('')}</div><button type="button" class="add-ex mt" data-act="q-add">${I('plus')} Добавить вопрос</button><div class="hint">Отметьте галочкой правильные ответы. Если правильных несколько, студент увидит подсказку «несколько ответов».</div>`,
  read: f => ({ qs: $$('.qb', f).map(b => ({ q: $('.q-text', b).value, opts: $$('.opt-row', b).map(r => ({ t: $('.o-text', r).value, c: $('.o-c', r).checked })) })) }),
};

const TF_LABELS = { kk: ['Дұрыс', 'Қате', 'Айтылмаған'], ru: ['Верно', 'Неверно', 'Не указано'], en: ['True', 'False', 'Not stated'] }[LANG];
// The third answer, "not stated", is stored as 'ns'; it is shown only when the exercise has it on (data.ns).
const tfValue = v => v === '2' ? 'ns' : v === '1';
/* Pictures where the word is typed or chosen from a list. Checked picture by picture, like the gaps; the editor is the one of T.pic_drag. */
const PIC_TYPES = ['pic_drag', 'pic_input', 'pic_select'];
const picWords = ex => ex.data.opts || [...new Map(ex.data.items.map(x => String(x.w || '').trim()).filter(Boolean).map(w => [norm(w), w])).values()];
// The list of one picture: its own answers (data.items[i].o, written by the teacher; opts is the public copy without a mark), else the words of all pictures.
const uniqWords = list => [...new Map(list.map(w => String(w || '').trim()).filter(Boolean).map(w => [norm(w), w])).values()];
const picOpts = (ex, i) => { const x = ex.data.items[i]; return x.opts || (x.o?.length ? uniqWords([x.w, ...x.o]) : picWords(ex)); };
const picTries = (ex, i) => ex.type === 'pic_select' && picOpts(ex, i).length === 2 ? 2 : DG_MAX;
const picGrid = (ex, st, field) => {
  const gaps = st.A?.gaps || [], vals = st.A?.v?.g || {}, flash = GTF[st.k];
  return `<div class="gap-text is-live pic-grid">${ex.data.items.map((x, i) => {
    const g = gaps[i] || {}, tries = picTries(ex, i), done = g.ok || g.shown, wait = GTP[st.k]?.[i];
    // The wrong word chosen from a list stays red until another one is chosen; it shakes only at first (flash).
    const flashed = flash?.g === i && (!done || flash.v != null), stays = ex.type === 'pic_select' && !done && !!g.err && !!st.d.g?.[i], wrong = wait == null && (flashed || stays);
    const label = `Картинка ${i + 1}${g.shown ? `: показан ответ ${vals[i] ?? ''}` : ''}${g.err ? `, ошибок ${g.err} из ${tries}` : ''}`;
    const slot = field({ i, done, open: st.inter && !done && wait == null, value: done ? vals[i] ?? '' : '', wrong, wait, word: flashed ? flash.v : st.d.g?.[i], label, state: wait != null ? 'is-wait' : wrong ? flashed ? 'bad' : 'bad is-still' : g.shown ? 'shown' : g.ok ? 'ok' : '', title: g.shown ? 'title="Показан правильный ответ"' : '' });
    const hint = !done && st.reveal && x.w ? `<span class="right-ans">${esc(ex.type === 'pic_input' ? x.w.split('/')[0].trim() : x.w)}</span>` : '';
    return `<div class="pic-card"><img src="${esc(x.img)}" alt="Картинка ${i + 1}" loading="lazy" draggable="false"><div class="pic-slot">${slot}${gapDots(g, tries)}</div>${hint}</div>`;
  }).join('')}</div>`;
};
T.pic_input = {
  label: 'Картинка: напиши слово', icon: 'image', auto: true, instant: true, typed: true,
  def: T.pic_drag.def, parts: T.pic_drag.parts, read: T.pic_drag.read,
  render: (ex, st) => !ex.data.items.length ? T.pic_drag.render(ex, st)
    : (st.inter ? '<p class="hint drag-hint">Напишите слово под картинкой и нажмите Enter. На каждую картинку 3 попытки.</p>' : '')
    + picGrid(ex, st, c => `<input class="gap ${c.state}" data-gi="${c.i}" data-live="1" value="${esc(c.done ? c.value : st.d.g?.[c.i] || '')}" ${c.open ? '' : 'disabled'} aria-label="${esc(c.label)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" ${c.title}>`),
  eval: (ex, d) => ex.data.items.map((x, i) => String(x.w || '').split('/').map(loose).includes(loose(d.g?.[i]))),
  answers: (ex, i) => { const raw = String(ex.data.items[i].w || ''); return { list: raw.split('/'), free: !raw.trim(), show: raw.split('/')[0].trim() }; },
  editor: ex => T.pic_drag.editor(ex).replace('Рядом с каждой напишите слово или короткую фразу: студент увидит слова вперемешку.', 'Рядом с каждой напишите правильное слово. Если подходят несколько, поставьте между ними «/».'),
};
T.pic_select = {
  label: 'Картинка: выбери слово', icon: 'image', auto: true, instant: true, picked: true,
  def: T.pic_drag.def, parts: T.pic_drag.parts, read: T.pic_drag.read,
  render: (ex, st) => {
    if (!ex.data.items.length) return T.pic_drag.render(ex, st);
    // The dots next to the fields show the tries, so the sentence is only for screen readers.
    const twos = ex.data.items.filter((_, i) => picTries(ex, i) === 2).length;
    return (st.inter ? `<p class="sr">${!twos ? 'Выберите слово для каждой картинки. На каждую картинку 3 попытки.' : twos === ex.data.items.length ? 'Выберите слово для каждой картинки. На каждую картинку 2 попытки.' : 'Выберите слово для каждой картинки.'}</p>` : '')
      + picGrid(ex, st, c => {
        // Between the tries the wrong word stays in its field in a red frame, as in Edvibe.
        const shown = c.wait ?? (c.wrong || c.open ? c.word ?? '' : c.value), id = `pic-options-${st.k}-${c.i}`, words = picOpts(ex, c.i);
        const menu = c.open ? `<span class="gap-menu" id="${esc(id)}" popover="auto" role="group" aria-label="Варианты для картинки ${c.i + 1}">${shuffle(words, ex.id + c.i, false).map(n => `<button type="button" class="gap-choice" data-act="gap-choice" data-gap="${c.i}" data-word="${esc(words[n])}"><span>${esc(words[n])}</span></button>`).join('')}</span>` : '';
        return `<span class="gap-picker"><button type="button" class="gap-trigger ${c.state} ${shown ? 'is-filled' : 'is-empty'}" data-gap-trigger="${c.i}" ${c.open ? `popovertarget="${esc(id)}"` : 'disabled'} aria-label="${esc(c.label)}" ${c.title}><span>${esc(shown)}</span>${c.open ? I('down', 's16') : c.state === 'ok' ? I('check', 's16') : ''}</button>${menu}</span>`;
      });
  },
  eval: (ex, d) => ex.data.items.map((x, i) => !!d.g?.[i] && loose(d.g[i]) === loose(x.w)),
  answers: (ex, i) => { const w = String(ex.data.items[i].w || '').trim(); return { list: [w], free: false, show: w, tries: picTries(ex, i) }; },
  editor: ex => T.pic_drag.editor(ex, true).replace('Рядом с каждой напишите слово или короткую фразу: студент увидит слова вперемешку.', 'Рядом с каждой напишите правильный ответ. Второе поле можно оставить пустым: тогда студент выбирает из ответов всех картинок. Свои варианты пишите через «/».'),
};
T.truefalse = {
  label: 'Верно / неверно', icon: 'toggle', auto: true, instant: true,
  parts: ex => ex.data.items.length,
  def: () => ({ ns: true, items: [{ s: 'London is in England.', v: true }, { s: 'Cats can fly.', v: false }, { s: 'Tom has a brother.', v: 'ns' }] }),
  render: (ex, st) => `<div class="tf-list">${ex.data.items.map((it, i, all) => {
    // Checked at once, one try per statement. Old answers (sent all together) keep the old marks.
    const live = !st.A || !!st.A.gaps, g = st.A?.gaps?.[i] || {}, done = live && (g.ok || g.shown);
    const v = live ? (done ? st.A.v?.s?.[i] : undefined) : st.d.s?.[i];
    const option = (val, label) => {
      const selected = v === val;
      const result = !selected ? '' : live ? (g.ok ? 'ok' : 'bad') : st.res ? cls(st.res, i) : '';
      // The right answer comes with the mistake; older answers had only two options, so it was the other one.
      const solution = live && done ? !g.ok && ('right' in g ? g.right === val : !selected && val !== 'ns') : st.reveal && it.v === val && !st.res?.[i];
      const icon = result === 'bad' ? 'x' : result === 'ok' || solution ? 'check' : '';
      return `<button class="tf ${selected ? 'sel' : ''} ${solution ? 'ok' : result}" data-act="tf" data-i="${i}" data-v="${val === 'ns' ? 2 : val ? 1 : 0}" aria-pressed="${selected}" ${st.inter && !done ? '' : 'disabled'}>${icon ? `<span class="tf-mark" aria-hidden="true">${I(icon, 's16')}</span>` : ''}<span translate="no">${label}</span>${icon ? `<span class="sr"> — ${solution ? 'правильный ответ' : result === 'ok' ? 'верно' : 'неверно'}</span>` : ''}</button>`;
    };
    return `<div class="tf-row"><span class="tf-count" aria-hidden="true">${i + 1} / ${all.length}</span><p class="tf-statement" lang="en">${richText(it.s)}</p><div class="tf-options ${ex.data.ns ? 'three' : ''}" role="group" aria-label="${esc(richPlain(it.s))}">${option(true, TF_LABELS[0])}${option(false, TF_LABELS[1])}${ex.data.ns ? option('ns', TF_LABELS[2]) : ''}</div></div>`;
  }).join('')}</div>`,
  eval: (ex, d) => ex.data.items.map((it, i) => d.s?.[i] === it.v),
  editor: ex => `<span class="label">Утверждения — по одному в строке</span>${richField('lines', ex.data.items.map(it => (it.v === 'ns' ? '? ' : it.v ? '+ ' : '- ') + it.s).join('\n'), tr('Утверждения — по одному в строке'), 6)}<div class="hint">Начните строку с <span class="syntax">+</span>, если утверждение верное, и с <span class="syntax">-</span>, если неверное. <span>Если в тексте об этом не сказано, начните с</span> <span class="syntax">?</span></div>
    <label class="check-row mt"><input type="checkbox" name="ns" ${ex.data.ns ? 'checked' : ''}><span>Третий ответ «Не указано»</span></label>`,
  read: f => {
    const items = richLines(f.lines.value).map(r => { const l = richPlain(r); return { v: l.startsWith('?') ? 'ns' : !l.startsWith('-'), s: richPieces(r, [l.replace(/^[+\-?]\s*/, '')])[0] }; });
    return { ...(f.ns.checked || items.some(it => it.v === 'ns') ? { ns: true } : {}), items };
  },
};

/* Matching answered before December 2026 (all pairs sent together): kept to show those answers. */
function matchOld(ex, st) {
    const pairs = ex.data.pairs;
    if (!pairs.length) return '';
    const indices = pairs.map((_, i) => i);
    const right = shuffle(indices, ex.id);
    const matches = st.d.m || {};
    const links = indices.filter(i => matches[i] != null && right.includes(Number(matches[i])));
    const leftByRight = new Map(links.map(i => [Number(matches[i]), i]));
    const button = (side, i, row) => {
      const left = side === 'l';
      const partner = left ? matches[i] : leftByRight.get(i);
      const linked = partner != null;
      const active = left && st.d.l === i;
      const result = linked ? rcls(st, left ? i : partner) : '';
      const fixed = linked && st.lock?.[left ? i : partner];
      const pair = pairs[i];
      const secondary = linked ? pairs[partner]?.[left ? 1 : 0] : '';
      const answer = left && st.reveal && !st.res?.[i] ? pair[1] : null;
      const status = result === 'ok' ? 'Верно' : result === 'bad' ? 'Неверно' : 'Пара';
      return `<button class="m-item m-${side} ${active ? 'sel' : ''} ${linked ? 'linked' : ''} ${result}" style="--match-row:${row + 1}" data-act="m-${side}" data-i="${i}" aria-pressed="${active || linked}" ${st.inter && !fixed ? '' : 'disabled'}><span class="m-copy"><span>${richText(pair[left ? 0 : 1])}</span>${answer != null ? `<span class="m-solution">Ответ: ${esc(richPlain(answer))}</span>` : ''}${linked ? `<span class="sr">${status}: ${esc(richPlain(secondary))}</span>` : ''}</span><span class="m-port" aria-hidden="true">${result ? I(result === 'bad' ? 'x' : 'check', 's16') : ''}</span></button>`;
    };
    const paths = links.map(i => {
      const start = i * 100 + 50;
      const end = right.indexOf(Number(matches[i])) * 100 + 50;
      return `<path class="${rcls(st, i)}" vector-effect="non-scaling-stroke" d="M0 ${start} C49 ${start} 51 ${end} 100 ${end}"/>`;
    }).join('');
    return `<div class="match-meta" aria-live="polite"><span>${st.inter ? (st.d.l != null ? 'Выберите пару справа.' : 'Выберите элемент слева, затем пару справа.') : 'Сопоставление'}</span><span>${links.length} / ${pairs.length} пар</span></div><div class="match"><svg class="match-links" viewBox="0 0 100 ${pairs.length * 100}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${paths}</svg>${indices.map((i, row) => button('l', i, row)).join('')}${right.map((i, row) => button('r', i, row)).join('')}</div>`;
}
/* Matching, pair by pair: a right pair turns green and moves down, a wrong one costs a try;
   after 3 mistakes the right pair is put together for the student. */
const MTF = {};          // key -> { l, r }: the wrong pair, red for a moment
const MTJ = {};          // key -> the pair that has just been joined
const matchFits = (pairs, li) => pairs.map((p, r) => r === li || norm(richPlain(p[1])) === norm(richPlain(pairs[li][1])) ? r : -1).filter(r => r >= 0);
function matchLive(ex, st) {
  const pairs = ex.data.pairs; if (!pairs.length) return '';
  const all = pairs.map((_, i) => i), gaps = st.A?.gaps || [], m = st.A?.v?.m || {}, flash = MTF[st.k];
  const done = all.filter(i => gaps[i]?.ok || gaps[i]?.shown), used = new Set(done.map(i => Number(m[i])));
  const left = all.filter(i => !done.includes(i)), right = shuffle(all, ex.id).filter(i => !used.has(i));
  const card = (side, i) => {
    const l = side === 'l', on = (l ? st.d.l : st.d.r) === i, bad = flash?.[side] === i;
    const answer = l && st.reveal ? `<span class="m-solution">Ответ: ${esc(richPlain(pairs[i][1]))}</span>` : '';
    return `<button type="button" class="pair-card ${on ? 'sel' : ''} ${bad ? 'bad' : ''}" data-act="m-${side}" data-i="${i}" aria-pressed="${on}" ${st.inter ? '' : 'disabled'}><span>${richText(pairs[i][l ? 0 : 1])}</span>${answer}</button>`;
  };
  const open = left.map((li, n) => `<div class="pair-row">${card('l', li)}${gapDots(gaps[li] || {})}${right[n] != null ? card('r', right[n]) : '<span></span>'}</div>`).join('');
  const joined = done.map(i => {
    const g = gaps[i], note = g.shown ? 'показан правильный ответ' : 'верно';
    return `<div class="pair-row is-done ${g.shown ? 'shown' : ''} ${MTJ[st.k] === i ? 'just' : ''}"><span class="pair-card"><span>${richText(pairs[i][0])}</span></span>${gapDots(g)}<span class="pair-card"><span>${richText(pairs[m[i]]?.[1])}</span><span class="sr"> — ${note}</span></span></div>`;
  }).join('');
  return `${st.inter ? '<p class="hint drag-hint">Нажмите карточку слева, затем её пару справа. На каждую пару 3 попытки.</p>' : ''}<div class="pairs">${open}${joined}</div>`;
}
T.match = {
  label: 'Сопоставь слова', icon: 'link', auto: true, instant: true,
  def: () => ({ pairs: [['cat', 'кот'], ['dog', 'собака'], ['house', 'дом']] }),
  parts: ex => ex.data.pairs.length,
  render: (ex, st) => st.A && !st.A.gaps ? matchOld(ex, st) : matchLive(ex, st),
  eval: (ex, d) => ex.data.pairs.map((_, li) => d.m?.[li] != null && matchFits(ex.data.pairs, li).includes(+d.m[li])),
  editor: ex => `<span class="label">Пары — по одной в строке</span>${richField('lines', ex.data.pairs.map(p => p.join(' — ')).join('\n'), tr('Пары — по одной в строке'), 6)}<div class="hint">Формат <span class="syntax">cat — кот</span>. Правая колонка перемешается.</div>`,
  read: f => ({ pairs: richLines(f.lines.value).map(richPair) }),
};

T.order_sentence = {
  label: 'Составь предложение', icon: 'blocks', auto: true,
  def: () => ({ items: ['I am from Kazakhstan', 'Nice to meet you'] }),
  render: (ex, st) => ex.data.items.map((s, si) => {
    const w = richWords(s), pool = shuffle(w, ex.id + si), b = st.d.b?.[si] || [];
    const fixed = st.lock?.[si], can = st.inter && !fixed;
    return `<div class="q"><div class="build ${rcls(st, si)}">${b.map((wi, pos) => `<button class="chip-w" data-act="os-rm" data-s="${si}" data-p="${pos}" ${can ? '' : 'disabled'}><span>${richText(w[wi])}</span></button>`).join('') || '<span class="faint small">Нажимайте слова по порядку</span>'}</div>
    ${can ? `<div class="row wrap gap-s">${pool.map(wi => `<button class="chip-w ${b.includes(wi) ? 'used' : ''}" data-act="os-add" data-s="${si}" data-w="${wi}" ${b.includes(wi) ? 'disabled' : ''}><span>${richText(w[wi])}</span></button>`).join('')}</div>` : ''}
    ${st.reveal && (!st.res || !st.res[si]) ? `<div class="right-ans mt-s" style="margin-left:0">${richText(s)}</div>` : ''}</div>`;
  }).join(''),
  eval: (ex, d) => ex.data.items.map((s, si) => { const plain = richPlain(s), w = plain.split(/\s+/); return norm((d.b?.[si] || []).map(i => w[i]).join(' ')) === norm(plain); }),
  editor: ex => `<span class="label">Предложения — по одному в строке</span>${richField('lines', ex.data.items.join('\n'), tr('Предложения — по одному в строке'), 5)}<div class="hint">Пробел разделяет плитки. Студент соберёт предложение из перемешанных слов.</div>`,
  read: f => ({ items: richLines(f.lines.value) }),
};

T.order_text = {
  label: 'Расставь текст по порядку', icon: 'sortList', auto: true,
  def: () => ({ lines: ['First line', 'Second line', 'Third line'] }),
  init: ex => ({ o: shuffle(ex.data.lines.map((_, i) => i), ex.id) }),
  render: (ex, st) => {
    const order = st.d.o || [];
    const free = order.map((_, k) => k).filter(k => !st.lock?.[k]);
    const rows = order.map((li, k) => {
      const result = rcls(st, k), fixed = st.lock?.[k], at = free.indexOf(k);
      const up = free[at - 1], down = free[at + 1];
      const tools = st.inter && !fixed ? `<div class="order-tools"><button data-act="ot-up" data-k="${k}" data-to="${up ?? ''}" ${up == null ? 'disabled' : ''} aria-label="Поднять строку ${k + 1}">${I('up', 's16')}</button><button data-act="ot-down" data-k="${k}" data-to="${down ?? ''}" ${down == null ? 'disabled' : ''} aria-label="Опустить строку ${k + 1}">${I('down', 's16')}</button></div>` : '';
      return `<li class="otl ${result} ${fixed ? 'is-locked' : ''}" data-order-row="${k}"><span class="order-position" aria-hidden="true">${result ? I(result === 'bad' ? 'x' : 'check', 's16') : String(k + 1).padStart(2, '0')}</span><span class="order-text">${richText(ex.data.lines[li])}${result ? `<span class="sr"> — ${result === 'ok' ? 'верная позиция' : 'неверная позиция'}</span>` : ''}</span>${st.inter && !fixed ? '<span class="order-grip" aria-hidden="true"></span>' : ''}${tools}</li>`;
    }).join('');
    const solution = st.reveal && (!st.res || !ok(st.res)) ? `<div class="order-solution"><span>Правильный порядок</span><ol>${ex.data.lines.map(line => `<li>${richText(line)}</li>`).join('')}</ol></div>` : '';
    return `${st.inter ? '<p class="exercise-guide"><span class="order-drag-guide">Перетащите строку на нужное место или используйте стрелки.</span><span class="order-touch-guide">Удерживайте строку и перетащите её или используйте стрелки.</span></p>' : ''}<ol class="order-list ${st.inter ? 'is-sortable' : ''}" aria-label="Строки упражнения">${rows}</ol>${solution}`;
  },
  eval: (ex, d) => (d.o || []).map((li, k) => li === k),
  editor: ex => `<span class="label">Строки в правильном порядке</span>${richField('lines', ex.data.lines.join('\n'), tr('Строки в правильном порядке'), 6)}<div class="hint">Каждая строка — отдельный кусок. Студент получит их перемешанными.</div>`,
  read: f => ({ lines: richLines(f.lines.value) }),
};

T.unscramble = {
  label: 'Собери слово из букв', icon: 'shuffle', auto: true,
  def: () => ({ items: [{ w: 'summer', hint: 'тёплый сезон' }] }),
  render: (ex, st) => ex.data.items.map((it, i) => {
    const L = richLetters(it.w), pool = shuffle(L, ex.id + i), b = st.d.b?.[i] || [];
    const can = st.inter && !st.lock?.[i];
    return `<div class="q center"><div class="small muted mb-s">${richText(it.hint)}</div><div class="slot-line ${rcls(st, i)}">${L.map((_, k) => `<button class="slot" data-act="us-rm" data-i="${i}" data-p="${k}" ${can && b[k] != null ? '' : 'disabled'}>${b[k] != null ? richText(L[b[k]]) : ''}</button>`).join('')}</div>
    ${can ? `<div class="letters">${pool.map(li => `<button class="letter ${b.includes(li) ? 'used' : ''}" data-act="us-add" data-i="${i}" data-l="${li}" ${b.includes(li) ? 'disabled' : ''}>${richText(L[li])}</button>`).join('')}</div>` : ''}
    ${st.reveal && (!st.res || !st.res[i]) ? `<div class="right-ans">${richText(it.w)}</div>` : ''}</div>`;
  }).join(''),
  eval: (ex, d) => ex.data.items.map((it, i) => { const plain = richPlain(it.w), L = plain.split(''); return norm((d.b?.[i] || []).map(k => L[k]).join('')) === norm(plain); }),
  editor: ex => `<span class="label">Слова — по одному в строке</span>${richField('lines', ex.data.items.map(it => it.hint ? `${it.w} — ${it.hint}` : it.w).join('\n'), tr('Слова — по одному в строке'), 5)}<div class="hint">Формат <span class="syntax">слово — подсказка</span>, подсказка необязательна.</div>`,
  read: f => ({ items: richLines(f.lines.value).map(richPair).map(([w, hint]) => ({ w, hint })) }),
};

T.columns = {
  label: 'Распредели по колонкам', icon: 'columns', auto: true,
  def: () => ({ cols: [{ name: 'Fruit', words: ['apple', 'banana'] }, { name: 'Animals', words: ['cat', 'dog'] }] }),
  all: ex => { if (ex.data.bank) return ex.data.bank; const W = []; ex.data.cols.forEach((c, ci) => c.words.forEach(w => W.push({ w, ci }))); return W; },
  render: (ex, st) => {
    const W = T.columns.all(ex), order = shuffle(W, ex.id), a = st.d.a || {};
    const chip = wi => `<button class="chip-w ${st.d.sel === wi ? 'sel' : ''} ${st.res ? (st.res[wi] ? 'ok' : 'bad') : ''}" data-act="col-w" data-w="${wi}" ${st.inter ? '' : 'disabled'}><span>${richText(W[wi].w)}</span></button>`;
    return `${st.inter ? `<div class="bank col-bank">${order.filter(wi => a[wi] == null).map(chip).join('') || '<span class="faint small">Все слова разложены</span>'}</div><p class="hint mb">Перетащите слово в колонку или нажмите слово, затем колонку.</p>` : ''}
    <div class="cols ${st.inter ? 'is-sortable' : ''}">${ex.data.cols.map((c, ci) => `<div class="colbox" data-act="col-c" data-c="${ci}" role="button" tabindex="0" aria-label="Колонка ${esc(richPlain(c.name))}"><h5>${richText(c.name)}</h5>${order.filter(wi => a[wi] == ci).map(chip).join('')}${st.reveal ? `<div class="right-ans" style="margin:0">${c.words.map(w => richText(w)).join(', ')}</div>` : ''}</div>`).join('')}</div>`;
  },
  eval: (ex, d) => T.columns.all(ex).map((x, wi) => d.a?.[wi] != null && +d.a[wi] === x.ci),
  editor: ex => `<span class="label">Колонки — по одной в строке</span>${richField('lines', ex.data.cols.map(c => `${c.name}: ${c.words.join(', ')}`).join('\n'), tr('Колонки — по одной в строке'), 5)}<div class="hint">Формат <span class="syntax">Колонка: слово, слово, слово</span>.</div>`,
  read: f => ({ cols: richLines(f.lines.value).map(l => { const [n, ...r] = richPlain(l).split(':'), [name, ...words] = richPieces(l, [n.trim(), ...r.join(':').split(',').map(x => x.trim()).filter(Boolean)]); return { name, words }; }) }),
};

const waveBars = n => `<div class="wave" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i style="height:${6 + (hashStr('w' + i) % 16)}px"></i>`).join('')}</div>`;
const AUDIO_MAX = 3 * 1024 * 1024;
const fmtSec = s => !isFinite(s) ? '0:00' : `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
const playsOf = k => (S.plays || {})[k] || 0;
const audioPlayState = new WeakMap();
const mediaCredit = source => /^https:\/\/learningenglish\.voanews\.com\//.test(source || '') ? `<a class="media-credit" href="${esc(source)}" target="_blank" rel="noopener noreferrer">Источник: VOA Learning English ${I('right', 's16')}</a>` : '';
T.audio = {
  label: 'Аудио', icon: 'headphones', info: true,
  def: () => ({ src: '', name: '', transcript: '', showTr: true, maxPlays: 0 }),
  render: (ex, st) => {
    const d = ex.data, tr = d.transcript ?? d.text ?? '';
    if (!d.src) return emptyBox('headphones', 'Аудио ещё не добавлено', st.ctx.teacher ? 'Загрузите аудиофайл в редакторе упражнения.' : 'Учитель скоро добавит запись.');
    const plays = playsOf(st.k), limited = d.maxPlays > 0 && st.ctx.mode === 'student', out = limited && plays >= d.maxPlays;
    return `<div class="player" data-player data-max="${limited ? d.maxPlays : 0}"><audio preload="metadata" src="${esc(d.src)}" data-au></audio>
      <button class="btn icon primary" data-act="au-play" aria-label="Воспроизвести" title="Воспроизвести" ${out ? 'disabled' : ''}>${I('play')}</button>
      <button class="btn sm ghost" data-act="au-back" aria-label="Назад на 3 секунды" title="Назад на 3 секунды" ${out ? 'disabled' : ''}>${I('undo', 's16')} 3 с</button>
      <input type="range" class="au-seek" data-au-seek min="0" max="1000" step="1" value="0" aria-label="Перемотка" ${out ? 'disabled' : ''}>
      <span class="au-time xs b nowrap">0:00 / 0:00</span>
      <button class="btn sm ghost au-speed" data-act="au-speed" aria-label="Скорость воспроизведения" title="Скорость">1×</button></div>
      ${limited ? `<p class="hint au-left">${out ? 'Прослушивания закончились' : `Можно прослушать ещё ${d.maxPlays - plays} из ${d.maxPlays}`}</p>` : (st.ctx.teacher && d.maxPlays ? `<p class="hint">Студент сможет прослушать ${d.maxPlays} ${plural(d.maxPlays, 'раз', 'раза', 'раз')}</p>` : '')}
      ${tr && (d.showTr || st.ctx.teacher) ? `<details class="audio-notes"><summary>${esc(d.transcriptLabel || 'Показать транскрипцию')}${!d.showTr ? ' · скрыта от студентов' : ''}</summary><p class="mt-s muted">${richText(tr)}</p></details>` : ''}${mediaCredit(d.source)}`;
  },
  editor: ex => { const d = ex.data, isFile = isOwnFile(d.src); return `<span class="label">Аудиофайл</span>
    <div class="rec">${d.src ? `<audio controls src="${esc(d.src)}" style="flex:1;min-width:0"></audio>` : `<span class="ibox">${I('headphones')}</span><span class="grow small muted">Файл не загружен</span>`}<label class="btn sm">${I('upload', 's16')} ${isFile ? 'Заменить файл' : 'Загрузить файл'}<input type="file" accept="audio/*" data-upload-audio hidden></label></div>
    ${isFile && d.name ? `<div class="hint">${I('check', 's16')} ${esc(d.name)}</div>` : ''}
    <input type="hidden" name="src" value="${esc(isFile ? d.src : '')}"><input type="hidden" name="fname" value="${esc(d.name || '')}"><input type="hidden" name="originalSrc" value="${esc(d.src || '')}"><input type="hidden" name="mediaSource" value="${esc(d.source || '')}"><input type="hidden" name="transcriptLabel" value="${esc(d.transcriptLabel || '')}">
    <div class="field mt"><label class="label" for="au-url">…или ссылка на аудио</label><input class="input" id="au-url" name="url" value="${esc(isFile ? '' : d.src || '')}" placeholder="https://example.com/audio.mp3"></div>
    <div class="hint">mp3, m4a, wav или ogg, до ${LL_CLOUD ? '50' : '3'} МБ.</div>
    <div class="field mt"><span class="label">Транскрипция</span>${richField('transcript', d.transcript ?? d.text ?? '', tr('Транскрипция'), 4)}</div>
    <label class="row mb" style="cursor:pointer"><input type="checkbox" class="check" name="showTr" ${d.showTr !== false ? 'checked' : ''}> <span class="small">Показывать студенту кнопку «Показать транскрипцию»</span></label>
    <div class="field"><label class="label" for="au-max">Сколько раз студент может прослушать</label><select class="input" id="au-max" name="maxPlays">${[[0, 'Без ограничений'], [1, '1 раз'], [2, '2 раза'], [3, '3 раза']].map(([v, l]) => `<option value="${v}" ${+d.maxPlays === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`; },
  read: f => { const url = f.url.value.trim(), src = url || f.src.value; return { src, name: url ? '' : f.fname.value, transcript: f.transcript.value, showTr: f.showTr.checked, maxPlays: +f.maxPlays.value, source: src === f.originalSrc.value ? f.mediaSource.value : '', transcriptLabel: f.transcriptLabel.value }; },
};
/* audio player wiring (events from <audio> do not bubble — listen in capture phase) */
function auUI(a) {
  const p = a.closest('[data-player]'); if (!p) return;
  const b = p.querySelector('[data-act=au-play]'); if (b) { b.innerHTML = I(a.paused ? 'play' : 'pause'); b.setAttribute('aria-label', a.paused ? 'Воспроизвести' : 'Пауза'); }
  const s = p.querySelector('[data-au-seek]'); if (s && !s.matches(':active')) s.value = a.duration ? Math.round(a.currentTime / a.duration * 1000) : 0;
  const t = p.querySelector('.au-time'); if (t) t.textContent = `${fmtSec(a.currentTime)} / ${fmtSec(a.duration)}`;
}
['timeupdate', 'loadedmetadata', 'play', 'pause', 'ended'].forEach(ev => document.addEventListener(ev, e => { if (e.target.matches?.('[data-au]')) auUI(e.target); }, true));
document.addEventListener('ended', e => {
  const a = e.target; if (!a.matches?.('[data-au]')) return; a.currentTime = 0; auUI(a);
  audioPlayState.delete(a);
  const p = a.closest('[data-player]'), max = +p.dataset.max; if (!max) return;
  const k = kOf(p); if (playsOf(k) >= max) { p.querySelectorAll('button,input').forEach(x => { if (!x.classList.contains('au-speed')) x.disabled = true; }); const l = p.parentElement.querySelector('.au-left'); if (l) l.textContent = 'Прослушивания закончились'; }
}, true);
document.addEventListener('error', e => { if (e.target.matches?.('[data-au]')) { const p = e.target.closest('[data-player]'); const t = p?.querySelector('.au-time'); if (t) t.textContent = 'Файл не открывается'; } }, true);

T.image = {
  label: 'Картинка', icon: 'image', info: true,
  def: () => ({ url: '', caption: '' }),
  render: ex => `<div class="media">${ex.data.url ? `<img src="${esc(ex.data.url)}" alt="${esc(richPlain(ex.data.caption) || 'Картинка к уроку')}">` : emptyBox('image', 'Картинка не добавлена', 'Учитель ещё не загрузил изображение')}${ex.data.caption ? `<p class="media-cap">${richText(ex.data.caption)}</p>` : ''}</div>`,
  editor: ex => `<label class="label">Ссылка на картинку</label><input class="input" name="url" value="${esc(isOwnFile(ex.data.url) ? '' : ex.data.url)}" placeholder="https://…" data-keep="${isOwnFile(ex.data.url) ? '1' : ''}"><input type="hidden" name="file" value="${esc(isOwnFile(ex.data.url) ? ex.data.url : '')}"><div class="row mt-s"><label class="btn sm">${I('upload', 's16')} Загрузить файл<input type="file" accept="image/*" data-upload="file" hidden></label>${ex.data.url.startsWith('data:') ? '<span class="badge ok">Файл загружен</span>' : ''}</div><div class="field mt"><span class="label">Подпись</span>${richLine('name="caption"', ex.data.caption, 'Подпись')}</div>`,
  read: f => ({ url: f.url.value.trim() || f.file.value, caption: f.caption.value }),
};

// The player address of a YouTube video (with its start second) or of a Google Drive video.
const videoFrame = u => {
  const id = ytId(u), drive = (String(u).match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/) || [])[1], start = (String(u).match(/[?&](?:t|start)=(\d+)/) || [])[1];
  return id ? `https://www.youtube-nocookie.com/embed/${id}${start ? '?start=' + start : ''}` : drive ? `https://drive.google.com/file/d/${drive}/preview` : '';
};
const ytId = u => (String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || [])[1];
T.video = {
  label: 'Видео', icon: 'video', info: true,
  def: () => ({ url: '' }),
  render: ex => { const frame = videoFrame(ex.data.url); return `<div class="media">${frame ? `<div class="ratio"><iframe src="${esc(frame)}" allowfullscreen loading="lazy" title="${esc(richPlain(ex.title) || 'Видео')}"></iframe></div>` : ex.data.url ? `<div class="ratio"><video src="${esc(ex.data.url)}" controls playsinline preload="metadata" aria-label="${esc(richPlain(ex.title) || 'Видео')}"></video></div>` : emptyBox('video', 'Видео не добавлено', 'Вставьте ссылку на YouTube или видеофайл')}${mediaCredit(ex.data.source)}</div>`; },
  editor: ex => `<label class="label">Ссылка на YouTube или видеофайл</label><input class="input" name="url" value="${esc(ex.data.url)}" placeholder="https://www.youtube.com/watch?v=…">${LL_CLOUD ? `<div class="row mt-s"><label class="btn sm">${I('upload', 's16')} Загрузить видеофайл<input type="file" accept="video/mp4,video/webm,video/quicktime" data-upload-video hidden></label><span class="hint">mp4, webm или mov до 50 МБ</span></div>` : ''}<input type="hidden" name="originalUrl" value="${esc(ex.data.url)}"><input type="hidden" name="mediaSource" value="${esc(ex.data.source || '')}">`,
  read: f => ({ url: f.url.value.trim(), source: f.url.value.trim() === f.originalUrl.value ? f.mediaSource.value : '' }),
};

/* A recording the server does not have yet: it can be played and sent again. */
function recWaitHtml(k) {
  const p = recWaiting(k);
  if (p.spin) return '<span class="spinner" aria-hidden="true"></span><span class="grow small muted">Сохраняем запись…</span>';
  return `<audio controls src="${esc(p.url)}"></audio><span class="rec-wait-note small muted">${p.saved ? 'Запись хранится на этом устройстве. Отправим её, когда появится связь.' : 'Запись ещё не отправлена. Не закрывайте страницу.'}</span><button class="btn sm" data-act="rec-send">${I('refresh', 's16')} Отправить сейчас</button>`;
}
T.voice = {
  label: 'Запись голоса', icon: 'mic', review: true,
  def: () => ({ prompt: 'Расскажите о себе за 30 секунд.', limit: 30 }),
  render: (ex, st) => `<p class="mb">${richText(ex.data.prompt, linkText)}</p>${LL_CLOUD && st.ctx.mode === 'student' ? (recRestore(), '') : ''}<div class="rec${st.inter && recWaiting(st.k) && REC.k !== st.k ? ' rec-wait' : ''}">${st.inter && recWaiting(st.k) && REC.k !== st.k ? recWaitHtml(st.k) : st.d.audio === REC_GONE && REC.k !== st.k ? `<span class="ibox" style="width:36px;height:36px">${I('mic')}</span>${recGoneHtml}` : st.d.audio && REC.k !== st.k ? `<audio controls ${mediaSrc(st.d.audio)} style="flex:1;min-width:0"></audio>` : REC.k === st.k ? `<span class="rec-dot"></span><span class="rec-live grow"><span class="rec-wave" id="rec-wave" aria-hidden="true">${'<i></i>'.repeat(REC_BARS)}</span><span class="small b rec-time"><span id="rec-t">${REC.t}</span> / ${ex.data.limit} с</span></span>` : `<span class="ibox" style="width:36px;height:36px">${I('mic')}</span><span class="grow small muted">${st.inter ? `Нажмите «Записать» и ответьте вслух. Лимит — ${ex.data.limit} с.` : 'Запись ещё не сделана'}</span>`}
    ${st.inter ? (REC.k === st.k ? `<button class="btn danger sm" data-act="rec-stop">Остановить</button>` : `<button class="btn primary sm" data-act="rec-start">${I('mic', 's16')} ${st.d.audio || recWaiting(st.k) ? 'Перезаписать' : 'Записать'}</button>`) : ''}</div>`,
  editor: ex => `<span class="label">Что студент должен сказать</span>${richField('prompt', ex.data.prompt, tr('Что студент должен сказать'), 4)}<div class="field mt"><label class="label">Лимит времени</label><select class="input" name="limit">${[15, 30, 60, 120, 300].map(s => `<option value="${s}" ${+ex.data.limit === s ? 'selected' : ''}>${s < 60 ? s + ' секунд' : s / 60 + ' мин'}</option>`).join('')}</select></div><div class="hint">Запись остановится сама, когда закончится время. Ответ вы прослушаете в уроке и оставите комментарий.</div>${aiFields(ex, 'Студент может проверить этот ответ с ИИ, если проверка включена в настройках группы')}`,
  read: f => ({ prompt: f.prompt.value, limit: +f.limit.value, ...aiRead(f) }),
  filled: d => !!d.audio && d.audio !== REC_GONE,
};

// The fields of the AI check in the editors of essays and voice answers (ai.js).
const aiFields = (ex, label) => `<div class="field mt"><label class="label" for="ai-focus">На что смотреть ИИ</label><input class="input" id="ai-focus" name="focus" maxlength="300" value="${esc(ex.data.focus || '')}" placeholder="Например, Present Simple и слова kind, friendly, helpful"><div class="hint">Грамматика и слова урока. Можно не заполнять.</div></div>
    <label class="row gap-s mt" style="cursor:pointer"><input type="checkbox" class="check" name="ai" ${ex.data.noAi ? '' : 'checked'}><span>${label}</span></label>`;
const aiRead = f => { const focus = f.focus.value.trim(); return { ...(focus ? { focus } : {}), ...(f.ai.checked ? {} : { noAi: true }) }; };
// "32 слов, нужно 30–50": the length is only a target, nothing is blocked.
function essayCount(limits, n) {
  const min = +limits.minWords || 0, max = +limits.maxWords || 0;
  return `${n} слов` + (min && max ? `, нужно ${min}–${max}` : min ? `, нужно не меньше ${min}` : max ? `, нужно не больше ${max}` : '');
}
const essayWords = s => (s || '').trim().split(/\s+/).filter(Boolean).length;
T.essay = {
  label: 'Эссе', icon: 'fileText', review: true,
  def: () => ({ prompt: 'Напишите 5 предложений о своём дне.' }),
  render: (ex, st) => `<p class="mb">${richText(ex.data.prompt, linkText)}</p><textarea class="input" data-essay rows="6" ${st.inter ? '' : 'disabled'} placeholder="${esc(tr('Ваш ответ…'))}" aria-label="Ответ">${esc(st.d.text || '')}</textarea><div class="hint" data-wc>${essayCount(ex.data, essayWords(st.d.text))}</div>`,
  editor: ex => `<span class="label">Задание</span>${richField('prompt', ex.data.prompt, tr('Задание'), 4)}<div class="hint">Оценку за эссе ставите вы: прочитаете ответ в уроке и оставите комментарий.</div>
    <div class="row wrap gap-l mt" style="align-items:flex-end"><div class="field" style="margin:0"><label class="label" for="es-min">Слов от</label><input class="input" id="es-min" name="minWords" type="number" min="0" max="2000" value="${+ex.data.minWords || ''}" style="width:110px"></div><div class="field" style="margin:0"><label class="label" for="es-max">Слов до</label><input class="input" id="es-max" name="maxWords" type="number" min="0" max="2000" value="${+ex.data.maxWords || ''}" style="width:110px"></div></div>
    ${aiFields(ex, 'Студент может проверить это эссе с ИИ, если проверка включена в настройках группы')}`,
  read: f => {
    const n = el => Math.min(2000, Math.max(0, Math.round(+el.value) || 0)), min = n(f.minWords), max = n(f.maxWords);
    return { prompt: f.prompt.value, ...(min ? { minWords: min } : {}), ...(max ? { maxWords: Math.max(min, max) } : {}), ...aiRead(f) };
  },
  filled: d => !!(d.text || '').trim(),
};

/* No copy-paste in an essay (client's wish 2026-12-21): a student writes the text by hand.
   Paste, drag-and-drop and the phone keyboard's paste are stopped. Browser-side only: it stops an ordinary student,
   not someone who changes the page. Curators and admins may paste (they never write essays here anyway). */
function essayNoPaste(e) {
  const box = e.target?.closest?.('textarea[data-essay]');
  if (!box || me()?.role !== 'student') return;
  if (e.type === 'beforeinput' && !/^insertFrom(Paste|Drop|PasteAsQuotation)$/.test(e.inputType || '')) return;
  e.preventDefault();
  toast('В эссе нельзя вставлять текст: напишите ответ сами');
}
for (const type of ['paste', 'drop', 'beforeinput']) document.addEventListener(type, essayNoPaste, true);
T.photo = {
  label: 'Фотоответ', icon: 'camera', review: true,
  def: () => ({ prompt: 'Выполните задание в тетради и прикрепите фото.' }),
  render: (ex, st) => `<p class="mb">${richText(ex.data.prompt, linkText)}</p>${st.d.img ? `<div class="media mb"><img ${mediaSrc(st.d.img)} alt="Фото ответа" style="max-height:340px"></div>` : (!st.inter ? '<p class="small muted">Фото ещё не прикреплено</p>' : '')}${st.inter ? `<label class="btn sm">${I('camera', 's16')} ${st.d.img ? 'Заменить фото' : 'Прикрепить фото'}<input type="file" accept="image/*" data-photo hidden></label>` : ''}`,
  editor: ex => `<span class="label">Задание для письменной работы</span>${richField('prompt', ex.data.prompt, tr('Задание для письменной работы'), 4)}<div class="hint">Студент выполнит задание на бумаге и прикрепит фото. Вы посмотрите его в уроке и оставите комментарий.</div>`,
  read: f => ({ prompt: f.prompt.value }),
  filled: d => !!d.img,
};

T.game = {
  label: 'Игра', icon: 'game', game: true,
  def: () => ({ game: 'quiz', words: [['cat', 'кот'], ['dog', 'собака'], ['house', 'дом'], ['apple', 'яблоко']] }),
  render: (ex, st) => { const g = GAMES.find(x => x.id === ex.data.game) || GAMES[0]; return `<div class="game-ex"><div class="gart">${gameArt(g.id)}</div><div class="grow"><div class="b">${esc(g.title)}</div><div class="small muted">${ex.data.words.length} ${plural(ex.data.words.length, 'слово', 'слова', 'слов')} · ${esc(g.desc)}</div>${st.A?.done ? `<span class="badge ok mt-s">${I('check')} Сыграно: ${st.A.score} из ${st.A.total}</span>` : ''}</div>${st.ctx.mode !== 'view' ? `<button class="btn primary" data-act="ex-game">${I('play', 's16')} Играть</button>` : ''}</div>`; },
  editor: ex => `<label class="label">Игра</label><select class="input" name="game">${GAMES.filter(g => g.play).map(g => `<option value="${g.id}" ${ex.data.game === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select><div class="field mt"><label class="label">Слова для игры</label><textarea class="input" name="lines" rows="6">${esc(ex.data.words.map(p => p.join(' — ')).join('\n'))}</textarea><div class="hint">Формат <span class="syntax">слово — перевод</span>, минимум 4 слова. Перевод подставится сам для частых слов.</div></div>`,
  read: f => ({ game: f.game.value, words: lines(f.lines.value).map(splitPair).map(([a, b]) => [a, b || autoTranslate(a)]) }),
};

T.divider = {
  label: 'Разделяющая линия', icon: 'minus', info: true, noHead: true,
  def: () => ({}), render: () => '<div class="wavy" role="separator"></div>', editor: () => '<p class="muted">У линии нет настроек.</p>', read: () => ({}),
};

const TEMPLATE_GROUPS = [
  ['Слова и пропуски', ['gap_drag', 'gap_input', 'gap_select', 'pic_drag', 'pic_input', 'pic_select']],
  ['Тесты', ['final', 'test', 'truefalse']],
  ['Расставь по порядку', ['order_sentence', 'columns', 'order_text', 'unscramble', 'match']],
  ['Медиа', ['image', 'video', 'audio']],
  ['Голос и письмо', ['voice', 'essay', 'photo']],
  ['Другое', ['link', 'game', 'words', 'note', 'divider']],
  ['Скоро', ['@Тест на время|clock', '@Интерактивное видео|video', '@Диаграмма|target', '@PDF-документ|fileText', '@Wordwall|grid', '@Genially|layers']],
];

/* ---------- player ---------- */
function draftFor(ex, k, A) {
  if (!DR[k]) DR[k] = A?.v ? JSON.parse(JSON.stringify(A.v)) : (!A && storedDrafts()[k]) || (T[ex.type].init ? T[ex.type].init(ex) : {});
  return DR[k];
}
/* Unsent answers survive a reload: the phone may unload a hidden tab, a student may close it by mistake.
   Kept only in this browser (never sent to the server), per student, until the answer is sent. */
const DRAFTS_KEY = id => 'levelline:drafts:' + id;
let draftsCache = { id: null, map: {} }, draftsTimer = 0;
function storedDrafts() {
  const id = me()?.id;
  if (!id) return {};
  if (draftsCache.id !== id) {
    let map = {};
    try { map = JSON.parse(localStorage.getItem(DRAFTS_KEY(id)) || '{}') || {}; } catch {}
    draftsCache = { id, map };
  }
  return draftsCache.map;
}
const draftHasContent = v => v == null ? false : typeof v === 'string' ? v.trim() !== '' : typeof v === 'number' || typeof v === 'boolean' ? true
  : Array.isArray(v) ? v.some(draftHasContent) : typeof v === 'object' ? Object.values(v).some(draftHasContent) : false;
function draftsSave(now) {
  clearTimeout(draftsTimer);
  const run = () => {
    const id = me()?.id;
    if (!id) return;
    const map = storedDrafts();
    for (const [k, v] of Object.entries(DR)) if (k.startsWith(id + '|')) map[k] = v;
    for (const k of Object.keys(map)) if (S?.answers?.[k] || !draftHasContent(map[k])) delete map[k];
    try { Object.keys(map).length ? localStorage.setItem(DRAFTS_KEY(id), JSON.stringify(map)) : localStorage.removeItem(DRAFTS_KEY(id)); } catch {}
  };
  if (now) run(); else draftsTimer = setTimeout(run, 400);
}
function draftsForget(id) {
  if (!id) return;
  clearTimeout(draftsTimer);
  Object.keys(DR).forEach(k => k.startsWith(id + '|') && delete DR[k]);
  try { localStorage.removeItem(DRAFTS_KEY(id)); } catch {}
  if (draftsCache.id === id) draftsCache = { id: null, map: {} };
}
function exState(ex, ctx) {
  const t = T[ex.type], k = exKey(ex, ctx), A = getA(k, ctx);
  const d = draftFor(ex, k, A);
  const redo = !!A?.redo && ctx.mode === 'student';   // returned for rework: open again, even in a finished lesson
  const locked = ctx.mode === 'view' || ctx.finished && !redo;
  let res = null, inter = !locked, reveal = !!ctx.showAns;
  if (t.auto && A) { res = A.items; inter = false; if (ctx.mode !== 'view' && !A.ok && !ctx.noReveal) reveal = true; }
  if (A?.partial) { res = null; reveal = false; inter = true; }  // drag words: still being placed
  let shown = null, lock = null;
  if (A?.retry && A.partial) {
    // Three tries: right parts stay locked, wrong ones stay red until the student changes them.
    lock = A.items; res = A.items.map((x, i) => x ? true : retryPart(ex, d, i) === retryPart(ex, A.v, i) ? false : null);
  } else if (Array.isArray(A?.shown) && !A.partial) { shown = A.shown; reveal = false; }
  // An answer the AI check sent stays open: the student may fix it and check again (ai.js).
  if (t.review && A?.review && !EDITING[k] && !(A.ai && ctx.mode === 'student') && !redo) inter = false;
  if (locked) inter = false;
  const f = finalOf(ex, ctx);
  if (f && ctx.mode === 'student') {
    // The final test can be taken again even after the lesson was finished. Right and wrong marks, never the right answers.
    const again = !A?.final || f.retake && !!RETAKE[k];
    res = again ? null : A.items || null; inter = again; reveal = false;
  }
  return { k, A, d, res, inter, reveal, locked, ctx, final: f, shown, lock };
}
function commentBlock(ex, st) {
  const t = T[ex.type]; if (!graded(ex)) return '';
  const c = S.comments?.[st.k];
  if (st.ctx.canComment) {
    if (!st.A) return '';
    if (t.review) {
      const redo = st.A.redo, mine = c && c.at >= st.A.at;
      return `<div class="cm-box"><div class="row wrap gap-s mb-s"><label class="label row gap-s grow" style="margin:0">${I('msg', 's16')} Проверка задания</label>${st.A.n > 1 ? `<span class="badge">Попытка ${st.A.n}</span><button class="btn xs ghost" data-act="cm-hist">История</button>` : ''}${redo ? '<span class="badge bad">На доработке</span>' : mine && c.verdict === 'ok' ? '<span class="badge ok">Принято</span>' : !mine ? dueBadge(workHours(st.A.at)) : ''}</div><textarea class="input" rows="2" data-cm-input placeholder="Что получилось, что исправить">${esc(mine ? c.text || '' : '')}</textarea>${markPicker(mine ? c : null)}<div class="row wrap mt-s gap-s"><button class="btn sm primary" data-act="cm-ok">${I('check', 's16')} Принять</button><button class="btn sm" data-act="cm-redo">${I('refresh', 's16')} На доработку</button><button class="btn sm ghost" data-act="cm-next">Принять и следующее ${I('right', 's16')}</button>${mine ? `<span class="xs muted">${I('check', 's16')} ${ago(c.at)}</span>` : ''}</div></div>`;
    }
    return `<div class="cm-box"><label class="label row gap-s">${I('msg', 's16')} Отзыв студенту</label><textarea class="input" rows="2" data-cm-input placeholder="Что получилось, что исправить">${esc(c?.text || '')}</textarea>${markPicker(c)}<div class="row wrap mt-s"><button class="btn sm primary" data-act="cm-save">${c ? 'Обновить' : 'Отправить'}</button>${c ? `<span class="xs muted">${I('check', 's16')} отправлен ${ago(c.at)}</span><button class="btn xs ghost" data-act="cm-del">Удалить</button>` : t.review ? '<span class="xs muted">Студент увидит комментарий под своим ответом</span>' : ''}</div></div>`;
  }
  if (c && st.ctx.mode !== 'preview' && st.A?.redo && c.verdict === 'redo') { const by = userById(c.by); return `<div class="t-comment redo">${avatar(by, 'sm')}<div class="grow"><div class="who">${esc(by?.name || 'Куратор')} <span class="badge bad">Вернул на доработку</span> <span class="xs muted" style="font-weight:500">· ${ago(c.at)}</span></div>${markBadge(c)}${c.text ? txt(c.text) : ''}<div class="xs muted mt-s">Исправьте ответ и отправьте его снова.</div></div></div>`; }
  if (c && st.ctx.mode !== 'preview') { const by = userById(c.by); return `<div class="t-comment">${avatar(by, 'sm')}<div class="grow"><div class="who">${esc(by?.name || 'Учитель')} <span class="xs muted" style="font-weight:500">· ${ago(c.at)}</span></div>${markBadge(c)}${c.text ? txt(c.text) : ''}</div></div>`; }
  return '';
}
function renderEx(ex, ctx, num) {
  const t = T[ex.type]; if (!t) return '';
  if (ex.hidden && !ctx.teacher) return '';
  const original = ex;
  if (LL_CLOUD && ctx.mode === 'view' && S.answers[exKey(ex, ctx)] && !ex.hidden) ex = cloudExercise(ex).ex;
  const st = exState(ex, ctx); REG[st.k] = { ex: original, ctx, num };
  // An ordinary test, once sent: the right options light up. The cloud gives them only after the answer is sent;
  // the final test keeps its own rules, and a teacher can hide answers for the class.
  if (LL_CLOUD && ctx.mode === 'student' && t.auto && Array.isArray(ex.data?.qs) && st.A && !st.A.partial && !st.final
    && !S.classes.find(c => c.id === ctx.cid)?.settings?.hideAnswers) {
    const sol = TEST_SOL[st.k];
    if (sol) { ex = structuredClone(ex); ex.data.qs.forEach((q, qi) => q.opts.forEach((o, oi) => { o.c = (sol[qi] || []).includes(oi); })); st.reveal = true; }
    else testSolLoad(st.k, original, ctx);
  }
  const tools = ctx.tools ? `<div class="ex-tools">${ctx.tools(ex)}</div>` : '';
  const top = t.noHead ? (tools || ex.hidden ? `<div class="ex-top">${ex.hidden ? `<span class="badge">${I('eyeoff')} Скрыто от студентов</span>` : ''}${tools}</div>` : '')
    : PIC_TYPES.includes(ex.type) && ex.title ? `<div class="ex-top pic-top"><span class="ex-num">${num}</span><h3>${richText(ex.title)}</h3>${ex.hidden ? `<span class="badge">${I('eyeoff')} Скрыто</span>` : ''}${tools}</div>`
    : `<div class="ex-top"><span class="ex-num">${num}</span><span class="ex-type">${I(t.icon)}${esc(t.label)}</span>${isFinalTest(ex) ? `<span class="badge brand">${I('award')} Итоговый тест</span>` : ''}${ex.hidden ? `<span class="badge">${I('eyeoff')} Скрыто</span>` : ''}${tools}</div>${ex.title ? `<h3>${richText(ex.title)}</h3>` : ''}`;
  let foot = '';
  const A = st.A;
  if (st.final && ctx.mode !== 'preview') foot = finalFoot(st);
  else if (t.instant && ctx.mode === 'view' && A?.partial && A.gaps) {
    const n = A.gaps.length, done = A.gaps.filter(g => g.ok || g.shown).length;
    foot = `<span class="badge">В процессе · расставлено ${done} из ${n}</span><span class="xs muted">${ago(A.at)}</span>`;
  }
  else if (t.instant && ctx.mode !== 'view' && (!A || A.partial && A.gaps)) {
    const n = t.parts ? t.parts(ex) : gapsOf(ex.data.text).length, done = (A?.gaps || []).filter(g => g.ok || g.shown).length;
    foot = t.parts ? `<span class="xs muted">Готово ${done} из ${n}</span>${ctx.mode === 'student' ? '<span class="xs muted">Ответ отправится сам, когда всё будет готово</span>' : ''}` : `<span class="xs muted">${done ? `Расставлено ${done} из ${n}` : `Пропусков: ${n}`}${ctx.mode === 'student' ? ' · ответ отправится сам, когда все слова будут на местах' : ''}</span>`;
  } else if (t.auto && A?.retry && A.partial) {
    const right = A.items.filter(Boolean).length;
    foot = ctx.mode === 'view' ? `<span class="badge">В процессе · попытка ${A.tries} из ${RETRY_MAX}</span><span class="xs muted">${ago(A.at)}</span>`
      : `<button class="btn primary sm" data-act="ex-check">${I('check', 's16')} Проверить</button><span class="xs muted">Попытка ${A.tries + 1} из ${RETRY_MAX} · верно ${right} из ${A.items.length}</span>`;
  } else if (t.auto && !A && retryOf(ex, ctx)) {
    foot = `<button class="btn primary sm" data-act="ex-check">${I('check', 's16')} Проверить</button><span class="xs muted">${RETRY_MAX} попытки</span>`;
  } else if (t.auto) {
    if (ctx.mode === 'view') foot = A ? `<span class="badge ${A.ok ? 'ok' : 'bad'}">${A.ok ? I('check') + ' Верно' : I('x') + ` ${A.items.filter(Boolean).length} из ${A.items.length}`}</span><span class="xs muted">${ago(A.at)}</span>` : '<span class="badge">Ещё не выполнено</span>';
    else if (!A) foot = `<button class="btn primary sm" data-act="ex-check">${ctx.mode === 'student' ? I('send', 's16') + ' Отправить ответ' : I('check', 's16') + ' Проверить'}</button>`;
    else foot = `<span class="badge ${A.ok ? 'ok' : 'bad'}">${A.ok ? I('check') + ' Всё верно' : `${A.items.filter(Boolean).length} из ${A.items.length} верно`}</span>${ctx.mode === 'student' ? '<span class="xs muted">Отправлено куратору</span>' : ''}`;
  } else if (t.review) {
    if (ctx.mode === 'view') foot = A?.review ? `<span class="badge indigo">${I('send')} Ответ получен · ${ago(A.at)}</span>` : '<span class="badge">Ещё не выполнено</span>';
    else if (A?.review && !EDITING[st.k]) foot = `<span class="badge indigo">${I('check')} Отправлено куратору</span><button class="btn sm ghost" data-act="ex-retry">${I('edit', 's16')} Изменить ответ</button>`;
    else foot = `<button class="btn primary sm" data-act="ex-send">${I('send', 's16')} Отправить куратору</button><span class="xs muted">Проверяет куратор</span>`;
  } else if (t.game && ctx.mode === 'view') foot = A?.done ? `<span class="badge ok">${I('check')} Сыграно ${A.score} из ${A.total}</span>` : '<span class="badge">Ещё не играл</span>';
  const shownCount = ex.type === 'truefalse' ? 0 : (A?.gaps || []).filter(g => g.shown).length || (Array.isArray(A?.shown) ? A.shown.length : 0);
  // Word-drag result in plain words: how many are right and how many answers were shown after 3 mistakes.
  if ((t.instant && A?.gaps || Array.isArray(A?.shown)) && A && !A.partial && !A.ok && Array.isArray(A.items)) foot = `<span class="small muted">Верно ${A.items.filter(Boolean).length} из ${A.items.length}${shownCount ? ` · ${plural(shownCount, 'показан', 'показано', 'показано')} ${shownCount} ${plural(shownCount, 'ответ', 'ответа', 'ответов')}` : ''}${ctx.mode === 'student' ? ' · отправлено куратору' : ''}</span>`;
  const note = ctx.teacher && ex.note ? `<div class="ex-note">${I('pin', 's16')}<div><b>Заметка для учителя.</b> ${txt(ex.note)}</div></div>` : '';
  if (ctx.finished && !A && graded(ex) && !st.final?.retake) foot = '<span class="badge">Пропущено</span>';
  if (t.review && A?.redo && ctx.mode === 'student') foot = `<button class="btn primary sm" data-act="ex-send">${I('send', 's16')} Отправить исправленный ответ</button><span class="xs muted">Попытка ${(A.n || 1) + 1}. Куратор проверит заново за 48 часов.</span>`;
  else if (LL_CLOUD && t.review && A?.review && ctx.mode === 'student') foot = A.ai && !ctx.finished
    ? `<span class="badge indigo">${I('check')} Отправлено куратору</span><span class="xs muted">Ответ ушёл вместе с проверкой ИИ. Исправленный ответ можно проверить ещё раз или отправить кнопкой.</span><button class="btn sm" data-act="ex-send">${I('send', 's16')} Отправить куратору</button>`
    : `<span class="badge indigo">${I('check')} Отправлено куратору</span>`;
  if (canRedo(ex, st)) foot += `<button class="btn sm" data-act="ex-again">${I('refresh', 's16')} Выполнить заново</button>`;
  return `<div class="ex ${ex.hidden ? 'hidden-ex' : ''} ${t.noHead ? 'ex-content' : ''}" data-type="${esc(ex.type)}" data-k="${esc(st.k)}" data-ex="${ex.id}" id="ex-${ex.id}">${top}${t.render(ex, st)}${ex.type === 'essay' || ex.type === 'voice' ? aiBlock(ex, st) : ''}${foot ? `<div class="ex-foot">${foot}</div>` : ''}${note}${commentBlock(ex, st)}</div>`;
}
/* Without a limit of attempts: an exercise with mistakes can be done once more, the best result counts (prototype_redo). */
const canRedo = (ex, st) => LL_CLOUD && st.ctx.mode === 'student' && !st.ctx.finished && !st.final && !!T[ex.type]?.auto && !!st.A && !st.A.partial && !st.A.ok && classNeed(cls_(st.ctx.cid)) > 0;
async function redoEx(k) {
  const { ex, ctx } = REG[k], lid = lessonLoc(ex.id)?.lid;
  if (!lid || cloudSubmitting.has(k)) return;
  cloudSubmitting.add(k);
  try {
    await Cloud.redo(ctx.cid, lid, ex.id);
    if (me()?.id !== ctx.who) return;
    delete S.answers[k]; delete TEST_SOL[k]; TEST_SOL_ASKED.delete(k);
    DR[k] = T[ex.type].init ? T[ex.type].init(ex) : {};
    refreshEx(k); afterAnswer(ctx);
  } catch (error) { toast(cloudError(error), 'err'); }
  finally { cloudSubmitting.delete(k); }
}
const TEST_SOL = {}, TEST_SOL_ASKED = new Set();
function testSolLoad(k, ex, ctx) {
  if (TEST_SOL_ASKED.has(k)) return;
  const lid = lessonLoc(ex.id)?.lid; if (!lid) return;
  TEST_SOL_ASKED.add(k);
  Cloud.testSolution(ctx.cid, lid, ex.id).then(sol => { if (Array.isArray(sol)) { TEST_SOL[k] = sol; refreshEx(k); } }).catch(() => {});
}
function refreshEx(k) {
  const r = REG[k]; const el = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`);
  if (!r || !el) return;
  const html = renderEx(r.ex, r.ctx, r.num), grid = el.querySelector('.pic-grid');
  if (grid) {
    const box = document.createElement('template'); box.innerHTML = html;
    const fresh = box.content.firstElementChild, next = fresh?.querySelector('.pic-grid'), src = g => [...g.children].map(c => c.querySelector('img')?.getAttribute('src')).join('\n');
    if (next && src(grid) === src(next)) { redrawAround(el, fresh, grid, next); return; }
  }
  // A menu the student has just opened stays open when the answer to the word before it arrives.
  const menu = 'popover' in HTMLElement.prototype ? el.querySelector('.gap-menu:popover-open')?.id : '';
  el.outerHTML = html;
  if (menu) document.getElementById(menu)?.showPopover();
}
/* Draws an exercise anew but never takes its pictures out of the page: a picture that is made again blinks (Safari). */
function redrawAround(old, fresh, grid, next) {
  for (const a of [...old.attributes]) if (!fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of fresh.attributes) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
  if (old !== grid) {
    const inOld = [...old.childNodes].find(x => x.contains(grid)), nodes = [...fresh.childNodes], at = nodes.findIndex(x => x.contains(next));
    for (const x of [...old.childNodes]) if (x !== inOld) x.remove();
    inOld.before(...nodes.slice(0, at)); inOld.after(...nodes.slice(at + 1));
    redrawAround(inOld, nodes[at], grid, next);
    return;
  }
  [...grid.children].forEach((card, i) => {
    const now = next.children[i], menu = card.querySelector('.gap-menu');
    if (menu?.matches(':popover-open') && now.querySelector('.gap-menu') || !card.querySelector('input') && card.isEqualNode(now)) return;
    card.className = now.className;
    for (const x of [...card.children]) if (x.tagName !== 'IMG') x.remove();
    card.append(...[...now.children].filter(x => x.tagName !== 'IMG'));
  });
}
function renderExList(list, ctx, prefix = '') {
  let n = 0;
  return list.map(ex => { const t = T[ex.type]; const num = t?.noHead ? '' : (prefix ? prefix + '.' : '') + (++n); return renderEx(ex, ctx, num); }).join('');
}
const cloudSubmitting = new Set();
async function sendCloudExercise(k, payload) {
  const { ex, ctx } = REG[k];
  const lid = lessonLoc(ex.id)?.lid;
  const first = !S.answers[k];
  const redo = !!S.answers[k]?.redo;
  if (!lid || cloudSubmitting.has(k) || ctx.finished && !redo || (S.answers[k] && !S.answers[k].ai && !redo)) return;
  cloudSubmitting.add(k);
  const button = document.querySelector(`.ex[data-k="${CSS.escape(k)}"] .ex-foot button`);
  if (button) button.disabled = true;
  try {
    const response = await Cloud.submit(ctx.cid, lid, ex.id, payload);
    if (me()?.id !== ctx.who) return;
    setA(k, ctx, response);
    delete DR[k];
    delete EDITING[k];
    refreshEx(k); afterAnswer(ctx);
    if ((first || redo) && T[ex.type]?.review) aiTold(ctx, ex, lid);
    if (redo) delete S.comments[k];
    toast('Ответ отправлен куратору', 'ok');
  } catch (error) { toast(cloudError(error), 'err'); }
  finally { if (button) button.disabled = false; cloudSubmitting.delete(k); }
}
/* Did the student touch the exercise at all? (Reordering always counts as an answer.) */
function hasAnswer(ex, d) {
  if (ex.type === 'order_text') return true;
  const any = v => v == null ? false : typeof v === 'string' ? v.trim() !== '' : typeof v === 'number' || typeof v === 'boolean' ? true
    : Array.isArray(v) ? v.some(any) : typeof v === 'object' ? Object.values(v).some(any) : false;
  return any(d || {});
}
function checkEx(k) {
  const entry = REG[k];
  if (!entry || !T[entry.ex.type]?.auto || entry.ctx.mode === 'view') return;
  const { ex, ctx } = entry;
  if (ctx.mode === 'student' && finalOf(ex, ctx)) return sendFinalTest(k);
  const began = getA(k, ctx);
  if (began?.partial && began.retry || retryOf(ex, ctx) && !began) return retryCheck(k);
  if (LL_CLOUD && ctx.mode === 'student') return sendCloudExercise(k, DR[k] || {});
  if (ctx.mode === 'student') S = loadStore() || S;
  const previous = getA(k, ctx);
  if (previous) { delete DR[k]; refreshEx(k); afterAnswer(ctx); return; }
  const d = DR[k] || {};
  const items = T[ex.type].eval(ex, d);
  setA(k, ctx, { v: JSON.parse(JSON.stringify(d)), ok: ok(items), items, tries: 1, at: Date.now() });
  delete EDITING[k];
  refreshEx(k);
  const el = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`); if (el) { el.classList.add(ok(items) ? 'flash-ok' : 'flash-bad'); setTimeout(() => el.classList.remove('flash-ok', 'flash-bad'), 900); }
  toast(ok(items) ? 'Отлично, всё верно' : `Верно ${items.filter(Boolean).length} из ${items.length}`, ok(items) ? 'ok' : '');
  afterAnswer(ctx);
}
/* ---------- Three tries: building sentences, matching, words from letters, putting text in order ----------
   After a check the right parts lock (green) and the wrong ones turn red until changed. After the third check
   (or when all is right) the answer is final: what is still wrong is filled in with the right answer, marked "shown". */
const RETRY_TYPES = new Set(['order_sentence', 'unscramble', 'order_text']), RETRY_MAX = 3;
const retryOf = (ex, ctx) => RETRY_TYPES.has(ex.type) && ctx.mode !== 'view' && !finalOf(ex, ctx);
const retryPart = (ex, d, i) => JSON.stringify(ex.type === 'match' ? d?.m?.[i] ?? null : ex.type === 'order_text' ? d?.o?.[i] ?? null : d?.b?.[i] || []);
function retryLocks(k) { const r = REG[k]; const A = r && getA(k, r.ctx); return A?.retry && A.partial ? A.items : null; }
function retryFill(ex, v, shown) {
  for (const i of shown) {
    if (ex.type === 'match') (v.m ||= {})[i] = i;
    else if (ex.type === 'order_text') v.o[i] = i;
    else { const n = ex.type === 'unscramble' ? ex.data.items[i].w.split('').length : ex.data.items[i].split(/\s+/).length; (v.b ||= {})[i] = [...Array(n).keys()]; }
  }
}
function retryLocal(ex, prev, d) {
  const before = prev?.retry && prev.partial ? prev.items : [];
  const items = T[ex.type].eval(ex, d).map((x, i) => x || !!before[i]);
  const tries = (prev?.retry && prev.partial ? prev.tries : 0) + 1, v = JSON.parse(JSON.stringify(d)), at = Date.now();
  if (ok(items) || tries >= RETRY_MAX) { const shown = items.flatMap((x, i) => x ? [] : [i]); retryFill(ex, v, shown); return { v, items, tries, ok: ok(items), shown, at }; }
  return { v, items, tries, partial: true, retry: true, at };
}
async function retryCheck(k) {
  const { ex, ctx } = REG[k];
  const d = DR[k] || {};
  let A;
  if (LL_CLOUD && ctx.mode === 'student') {
    const lid = lessonLoc(ex.id)?.lid;
    if (!lid || cloudSubmitting.has(k) || ctx.finished) return;
    cloudSubmitting.add(k);
    try { A = await Cloud.retryTry(ctx.cid, lid, ex.id, d); if (me()?.id !== ctx.who) return; }
    catch (error) { toast(cloudError(error), 'err'); return; }
    finally { cloudSubmitting.delete(k); }
  } else {
    if (ctx.mode === 'student') S = loadStore() || S;
    A = retryLocal(ex, getA(k, ctx), d);
  }
  setA(k, ctx, A);
  if (A.partial) DR[k] = JSON.parse(JSON.stringify(A.v)); else { delete DR[k]; delete EDITING[k]; }
  if (ctx.mode === 'student') draftsSave?.();
  refreshEx(k);
  const right = A.items.filter(Boolean).length, all = A.items.length;
  const el = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`); if (el) { el.classList.add(A.ok ? 'flash-ok' : 'flash-bad'); setTimeout(() => el.classList.remove('flash-ok', 'flash-bad'), 900); }
  if (A.ok) toast('Отлично, всё верно', 'ok');
  else if (A.partial) toast(`Верно ${right} из ${all}. Исправьте красные · осталось попыток: ${RETRY_MAX - A.tries}`);
  else toast(`Верно ${right} из ${all}. Правильные ответы показаны`);
  if (!A.partial) afterAnswer(ctx);
}

/* ---------- Final test: any number of attempts, the best one counts ----------
   The pass mark lives on the exercise. After an attempt the student sees the score and which questions are right or
   wrong, never the right answers: the server does not send them. Locally the same rules run here. */
const RETAKE = {};  // key -> the student started another attempt
function finalOf(ex, ctx) {
  if (!isFinalTest(ex) || !ctx?.cid || (ctx.mode !== 'student' && ctx.mode !== 'view')) return null;
  const lid = lessonLoc(ex.id)?.lid, f = lid && finalStatus(ctx.cid, lid, ctx.who);
  if (!f || f.ex.id !== ex.id) return null;
  return { ...f, lid, retake: !f.passed };
}
function finalFoot(st) {
  const f = st.final, A = st.A?.final ? st.A : null;
  const history = A?.attempts?.length > 1 ? `<span class="xs muted">Попытки: <span translate="no">${A.attempts.slice(-10).map(x => `${x.score}/${x.total}`).join(', ')}</span></span>` : '';
  if (st.ctx.mode === 'view') {
    if (!A) return `<span class="badge">Ещё не выполнено</span><span class="xs muted">Нужно ${f.pass} из ${f.total}</span>`;
    return `<span class="badge ${f.passed ? 'ok' : 'bad'}">${I(f.passed ? 'check' : 'alert')} ${f.passed ? 'Сдан' : 'Не сдан'}: ${f.best} из ${f.total}</span><span class="xs muted">Попыток: ${f.used}</span>${history}<span class="xs muted">${ago(A.at)}</span>`;
  }
  if (!A || RETAKE[st.k]) return `<button class="btn primary sm" data-act="ex-check">${I('check', 's16')} Закончить тест</button><span class="xs muted">Чтобы сдать, нужно ${f.pass} из ${f.total}</span>`;
  const last = A.score ?? f.best;
  if (f.passed) return `<div class="final-res ok">${I('award', 's24')}<div class="grow"><b>Тест сдан: ${f.best} из ${f.total}</b><span class="small muted">Проходной балл: ${f.pass}</span></div></div>`;
  return `<div class="final-res bad">${I('alert', 's24')}<div class="grow"><b>Тест не сдан: ${last} из ${f.total}</b><span class="small muted">Чтобы сдать, нужно ${f.pass} из ${f.total}</span>${f.best > last ? `<span class="small muted">Лучший результат: ${f.best}</span>` : ''}${history}</div><button class="btn primary" data-act="ex-retake">${I('refresh', 's16')} Сдать заново</button></div>`;
}
// The same attempt the server would record (local mode only).
function localFinalSubmit(ex, ctx, f, d) {
  const prev = S.answers[exKey(ex, ctx)], items = T[ex.type].eval(ex, d), at = Date.now();
  const score = items.filter(Boolean).length, best = Math.max(f.best, score), passed = best >= f.pass;
  return { final: true, v: JSON.parse(JSON.stringify(d)), at, attempts: [...(prev?.attempts || []), { score, total: items.length, at }].slice(-50),
    best, total: items.length, score, tries: f.used + 1, passed, ok: passed, items };
}
// Questions with no answer yet: the student is asked once more before the test is finished.
const finalEmpty = k => { const d = DR[k] || {}; return REG[k].ex.data.qs.filter((q, i) => !d.s?.[i]?.length).length; };
async function sendFinalTest(k) {
  const { ex, ctx } = REG[k];
  if (!LL_CLOUD) S = loadStore() || S;
  const f = finalOf(ex, ctx);
  if (!f || cloudSubmitting.has(k)) return;
  // Already sent (the time ran out while the question was on the screen, or a second tab sent it).
  if (!f.retake || f.used && !RETAKE[k]) { refreshEx(k); return; }
  cloudSubmitting.add(k);
  const button = document.querySelector(`.ex[data-k="${CSS.escape(k)}"] .ex-foot button`);
  if (button) button.disabled = true;
  try {
    const payload = DR[k] || {};
    const result = LL_CLOUD ? await Cloud.finalSubmit(ctx.cid, f.lid, ex.id, payload) : localFinalSubmit(ex, ctx, f, payload);
    if (me()?.id !== ctx.who) return;
    const { pass, ...stored } = result;
    setA(k, ctx, stored);
    delete DR[k]; delete RETAKE[k];
    if (stored.passed) {
      const c = cls_(ctx.cid), title = lessonOf(f.lid)?.title || '';
      notify(LL_CLOUD ? 'staff' : c?.teacherId, `${me().name} сдал(а) итоговый тест «${title}»: ${stored.best} из ${stored.total}`, `#/t/view/${ctx.cid}/${f.lid}`);
      if (!LL_CLOUD) save();
    }
    refreshEx(k); afterAnswer(ctx);
    const el = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`);
    if (el) { el.classList.add(stored.passed ? 'flash-ok' : 'flash-bad'); setTimeout(() => el.classList.remove('flash-ok', 'flash-bad'), 900); el.querySelector('.final-res')?.scrollIntoView({ block: 'center' }); }
    toast(stored.passed ? `Тест сдан: ${stored.best} из ${stored.total}` : `Тест не сдан: ${stored.score} из ${stored.total}`, stored.passed ? 'ok' : '');
    if (!LL_CLOUD && stored.passed) render();
  } catch (error) { toast(LL_CLOUD ? cloudError(error) : error.message, 'err'); }
  finally { if (button) button.disabled = false; cloudSubmitting.delete(k); }
}
/* ---------- Drag words into gaps: checked word by word ----------
   A right word stays and locks; a wrong one goes back to the bank and lights a red dot.
   After 3 wrong words the right one is put in ("показан ответ") and does not count.
   In the cloud the server checks (the student never gets the answers); elsewhere the same rules run here. */
const DGF = {};          // key -> { g, w }: the wrong word shown in its gap for a moment
const dgBusy = new Set();
const DG_MAX = 3;
const dragLiveFor = r => !!r && r.ctx.mode !== 'view' && T[r.ex.type]?.instant;
function dragTryLocal(ex, A, g, b) {
  if (A && !A.partial) return A;
  const bank = wordBank(ex), list = T[ex.type].words(ex);
  const placed = { ...(A?.v?.p || {}) };
  const gaps = A?.gaps?.length === list.length ? A.gaps.map(x => ({ ...x })) : list.map(() => ({ err: 0, ok: false, shown: false }));
  const gap = gaps[g]; if (!gap || gap.ok || gap.shown) return A;
  if (Object.values(placed).map(Number).includes(b)) throw new Error('Это слово уже стоит в другом пропуске');
  const expected = norm(list[g]);
  const fits = bank.map((w, i) => norm(w) === expected ? i : -1).filter(i => i >= 0);
  const right = fits.includes(b);
  if (right) { placed[g] = b; gap.ok = true; }
  else if (++gap.err >= DG_MAX) {
    gap.shown = true;
    const free = fits.find(i => !Object.values(placed).map(Number).includes(i));
    if (free != null) placed[g] = free;
  }
  const out = { v: { p: placed }, gaps, at: Date.now() };
  if (gaps.every(x => x.ok || x.shown)) { const items = gaps.map(x => !!x.ok); Object.assign(out, { items, tries: 1, ok: ok(items) }); }
  else out.partial = true;
  return { ...out, right, gap: g };
}
async function dragTry(k, g, b) {
  const r = REG[k]; if (!r || dgBusy.has(k)) return;
  const { ex, ctx } = r, d = DR[k] || {};
  d.sel = null;
  const A = getA(k, ctx);
  if ((A && !A.partial) || A?.gaps?.[g]?.ok || A?.gaps?.[g]?.shown) { refreshEx(k); return; }
  dgBusy.add(k);
  try {
    let res;
    if (LL_CLOUD && ctx.mode === 'student') {
      const lid = lessonLoc(ex.id)?.lid; if (!lid) return;
      res = await Cloud.gapTry(ctx.cid, lid, ex.id, g, b);
      if (me()?.id !== ctx.who) return;
    } else {
      if (ctx.mode === 'student') S = loadStore() || S;
      res = dragTryLocal(ex, getA(k, ctx), g, b);
    }
    const { right, gap, ...stored } = res;
    setA(k, ctx, stored);
    if (right === false) {
      DGF[k] = { g, w: b };
      setTimeout(() => { if (DGF[k]?.g === g && DGF[k]?.w === b) { delete DGF[k]; refreshEx(k); } }, 750);
    }
    refreshEx(k);
    if (!stored.partial) {
      delete DR[k];
      afterAnswer(ctx);
      const n = stored.items?.filter(Boolean).length ?? 0, all = stored.items?.length ?? 0;
      toast(stored.ok ? 'Отлично, всё верно' : `Верно ${n} из ${all}`, stored.ok ? 'ok' : '');
    } else if (stored.gaps?.[g]?.shown) toast('Показан правильный ответ');
  } catch (error) { toast(LL_CLOUD ? cloudError(error) : error.message, 'err'); }
  finally { dgBusy.delete(k); }
}
/* Choose-a-word and type-a-word gaps: the same rules as drag words, but the answer is text. */
const GTF = {};          // key -> { g, v }: the wrong value shown in its gap for a moment
function textTryLocal(ex, A, g, value) {
  if (A && !A.partial) return A;
  const list = [...Array(T[ex.type].parts ? T[ex.type].parts(ex) : gapsOf(ex.data.text).length)];
  const vals = { ...(A?.v?.g || {}) };
  const gaps = A?.gaps?.length === list.length ? A.gaps.map(x => ({ ...x })) : list.map(() => ({ err: 0, ok: false, shown: false }));
  const gap = gaps[g]; if (!gap || gap.ok || gap.shown) return A;
  const key = T[ex.type].answers(ex, g);
  const right = key.free ? !!norm(value) : key.list.some(e => loose(e) === loose(value));
  // A right answer is shown as the teacher wrote it ("doesnt like" becomes "doesn't like").
  if (right) { vals[g] = !key.free && loose(key.show) === loose(value) ? key.show : String(value).trim(); gap.ok = true; }
  else if (++gap.err >= (key.tries || DG_MAX)) { gap.shown = true; vals[g] = key.show; }
  const out = { v: { g: vals }, gaps, at: Date.now() };
  if (gaps.every(x => x.ok || x.shown)) { const items = gaps.map(x => !!x.ok); Object.assign(out, { items, tries: 1, ok: ok(items) }); }
  else out.partial = true;
  return { ...out, right, gap: g };
}
/* A word chosen from a list stands in its field at once, without a colour, while it is being checked.
   The student may already choose the next one: the words of one exercise are sent one after another. */
const GTP = {}, GTQ = {};   // key -> { gap: word } on the way; key -> the last of them
function pickTry(k, g, word) {
  if (GTP[k]?.[g] != null) return;
  (GTP[k] ||= {})[g] = word;
  refreshEx(k);
  GTQ[k] = (GTQ[k] || Promise.resolve()).then(() => textTry(k, g, word)).finally(() => { if (GTP[k]?.[g] != null) { delete GTP[k][g]; refreshEx(k); } });
}
async function textTry(k, g, value) {
  const r = REG[k]; if (!r || dgBusy.has(k) || !norm(value)) return;
  const { ex, ctx } = r;
  const A = getA(k, ctx);
  if ((A && !A.partial) || A?.gaps?.[g]?.ok || A?.gaps?.[g]?.shown) { refreshEx(k); return; }
  dgBusy.add(k);
  try {
    let res;
    if (LL_CLOUD && ctx.mode === 'student') {
      const lid = lessonLoc(ex.id)?.lid; if (!lid) return;
      res = await Cloud.gapTextTry(ctx.cid, lid, ex.id, g, String(value).trim());
      if (me()?.id !== ctx.who) return;
    } else {
      if (ctx.mode === 'student') S = loadStore() || S;
      res = textTryLocal(ex, getA(k, ctx), g, value);
    }
    const { right, gap, ...stored } = res;
    delete GTP[k]?.[g];
    setA(k, ctx, stored);
    const d = DR[k] ||= {};
    if (right === false && T[ex.type].picked) {
      if (ex.type === 'pic_select') (d.g ||= {})[g] = value;
      GTF[k] = { g, v: value };
      setTimeout(() => { if (GTF[k]?.g === g && GTF[k]?.v === value) { delete GTF[k]; if (ex.type !== 'pic_select' || stored.gaps?.[g]?.shown) refreshEx(k); } }, 750);
    } else if (right === false) {
      // A typed word stays in the field, red, so the student can fix it.
      GTF[k] = { g };
    } else if (GTF[k]?.g === g) delete GTF[k];
    if (stored.gaps?.[g]?.ok || stored.gaps?.[g]?.shown) { if (d.g) delete d.g[g]; }
    const focusNext = T[ex.type].typed && stored.partial && (stored.gaps?.[g]?.ok || stored.gaps?.[g]?.shown);
    refreshEx(k);
    const box = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`);
    if (T[ex.type].typed && box) {
      const next = focusNext ? box.querySelector('input.gap:enabled') : box.querySelector(`input.gap[data-gi="${g}"]:enabled`);
      next?.focus({ preventScroll: true });
      if (!focusNext && next) next.select();
    }
    if (!stored.partial) {
      delete DR[k]; delete GTF[k];
      afterAnswer(ctx);
      const n = stored.items?.filter(Boolean).length ?? 0, all = stored.items?.length ?? 0;
      toast(stored.ok ? 'Отлично, всё верно' : `Верно ${n} из ${all}`, stored.ok ? 'ok' : '');
    } else if (stored.gaps?.[g]?.shown) toast('Показан правильный ответ');
    draftsSave();
  } catch (error) { toast(LL_CLOUD ? cloudError(error) : error.message, 'err'); }
  finally { dgBusy.delete(k); }
}
/* Matching pairs and true / false: one item is checked at a time. */
const ITEM_FIELD = { match: 'm', truefalse: 's' };
function itemTryLocal(ex, A, i, value) {
  if (A && !A.partial) return A;
  const field = ITEM_FIELD[ex.type], n = T[ex.type].parts(ex), v = { ...(A?.v?.[field] || {}) };
  const gaps = A?.gaps?.length === n ? A.gaps.map(x => ({ ...x })) : Array.from({ length: n }, () => ({ err: 0, ok: false, shown: false }));
  const gap = gaps[i]; if (!gap || gap.ok || gap.shown) return A;
  let right;
  if (ex.type === 'truefalse') {
    right = ex.data.items[i].v === value; v[i] = value;
    if (right) gap.ok = true; else { gap.err = 1; gap.shown = true; gap.right = ex.data.items[i].v; }
  } else {
    const taken = Object.values(v).map(Number), fits = matchFits(ex.data.pairs, i);
    if (taken.includes(value)) return A;
    right = fits.includes(value);
    if (right) { v[i] = value; gap.ok = true; }
    else if (++gap.err >= DG_MAX) { gap.shown = true; const free = fits.find(r => !taken.includes(r)); if (free != null) v[i] = free; }
  }
  const res = { v: { [field]: v }, gaps, at: Date.now() };
  if (gaps.every(x => x.ok || x.shown)) { const items = gaps.map(x => !!x.ok); Object.assign(res, { items, tries: 1, ok: ok(items) }); }
  else res.partial = true;
  return { ...res, right, gap: i };
}
async function itemTry(k, i, value) {
  const r = REG[k]; if (!r || dgBusy.has(k)) return;
  const { ex, ctx } = r, A = getA(k, ctx), d = DR[k] || {};
  if ((A && !A.partial) || A?.gaps?.[i]?.ok || A?.gaps?.[i]?.shown) { refreshEx(k); return; }
  dgBusy.add(k);
  try {
    let res;
    if (LL_CLOUD && ctx.mode === 'student') {
      const lid = lessonLoc(ex.id)?.lid; if (!lid) return;
      res = await Cloud.itemTry(ctx.cid, lid, ex.id, i, value === 'ns' ? 2 : Number(value));
      if (me()?.id !== ctx.who) return;
    } else {
      if (ctx.mode === 'student') S = loadStore() || S;
      res = itemTryLocal(ex, getA(k, ctx), i, value);
    }
    const { right, gap, ...stored } = res || {};
    if (!stored.v) return;
    setA(k, ctx, stored);
    const now = stored.gaps?.[i] || {}, match = ex.type === 'match';
    if (match && right === false && !now.shown) {
      const mark = MTF[k] = { l: i, r: value };
      setTimeout(() => { if (MTF[k] === mark) { delete MTF[k]; refreshEx(k); } }, 750);
    }
    if (match && (now.ok || now.shown)) MTJ[k] = i;
    d.l = d.r = null;
    if (!stored.partial) delete DR[k];
    refreshExerciseControl(k, match ? `.pair-card[data-act="m-l"][data-i="${i}"]` : `.tf[data-i="${i + 1}"]:enabled`, match ? '.pair-card[data-act="m-l"]' : '.tf:enabled');
    delete MTJ[k];
    if (!stored.partial) {
      afterAnswer(ctx);
      const n = stored.items?.filter(Boolean).length ?? 0, all = stored.items?.length ?? 0;
      toast(stored.ok ? 'Отлично, всё верно' : `Верно ${n} из ${all}`, stored.ok ? 'ok' : '');
    } else if (match && now.shown) toast('Показан правильный ответ');
  } catch (error) {
    d.l = d.r = null; refreshEx(k);
    toast(LL_CLOUD ? cloudError(error) : error.message, 'err');
  }
  finally { dgBusy.delete(k); }
}
const itemLive = k => { const r = REG[k], A = r && getA(k, r.ctx); return !!r && r.ctx.mode !== 'view' && (!A || !!A.gaps); };
function pairPick(k, side, i) {
  if (dgBusy.has(k)) return;
  const d = DR[k] ||= {};
  delete MTF[k];
  d[side] = d[side] === i ? null : i;
  refreshExerciseControl(k, `.pair-card[data-act="m-${side}"][data-i="${i}"]`);
  if (d.l != null && d.r != null) itemTry(k, d.l, d.r);
}
const gapInputLive = el => el?.matches?.('input.gap[data-live]') && !el.disabled;
// Enter sends the typed word; leaving the field with a new word sends it too.
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !gapInputLive(event.target)) return;
  event.preventDefault();
  const el = event.target; el.dataset.sent = el.value.trim();
  textTry(kOf(el), Number(el.dataset.gi), el.value);
});
document.addEventListener('change', event => {
  const el = event.target;
  if (!gapInputLive(el) || !el.value.trim() || el.dataset.sent === el.value.trim()) return;
  el.dataset.sent = el.value.trim();
  textTry(kOf(el), Number(el.dataset.gi), el.value);
});

/* Real dragging with a finger or a mouse (pointer events work on phones too).
   A short press without moving stays a click: select the word, then tap a gap. */
let dgDrag = null, dgClickBlockUntil = 0;
/* In a lesson on a phone the words stay on the screen (styles.css). When they take more than three lines they become a strip that is swiped sideways. */
const phoneLesson = matchMedia('(max-width:960px)'), bankScroll = {}, bankTop = {};
function fitBanks() {
  // On a computer a long list keeps its place when the task is drawn again after an answer.
  if (!phoneLesson.matches) for (const bank of $$('.lesson-wrap .ex .bank:not([data-fit])')) { bank.dataset.fit = ''; bank.scrollTop = bankTop[kOf(bank)] || 0; }
  if (!phoneLesson.matches || !document.body.classList.contains('in-lesson')) return;
  for (const bank of $$('.in-lesson .ex .bank:is(.drag-bank,.col-bank):not(.strip)')) {
    if (bank.scrollHeight <= 170) continue;
    bank.classList.add('strip'); bank.scrollLeft = bankScroll[kOf(bank)] || 0;
  }
}
new MutationObserver(fitBanks).observe(document.documentElement, { childList: true, subtree: true });
window.addEventListener('resize', () => { $$('.bank.strip').forEach(bank => bank.classList.remove('strip')); fitBanks(); });
document.addEventListener('scroll', event => {
  const list = event.target.classList;
  if (list?.contains('strip')) bankScroll[kOf(event.target)] = event.target.scrollLeft;
  else if (list?.contains('bank')) bankTop[kOf(event.target)] = event.target.scrollTop;
}, true);
// A finger that moves sideways over the strip looks for a word; one that moves down takes it.
const stripSwipe = (el, event, from) => event.pointerType !== 'mouse' && !!el.closest('.bank.strip') && Math.abs(event.clientX - from.x) > Math.abs(event.clientY - from.y);
document.addEventListener('click', event => {
  if (Date.now() < dgClickBlockUntil && event.target.closest?.('.drag-bank, .drag-text, .pic-grid')) { event.stopPropagation(); event.preventDefault(); }
}, true);
document.addEventListener('pointerdown', event => {
  const chip = event.target.closest?.('.drag-bank [data-act="dg-chip"]');
  if (!chip || event.button > 0 || !dragLiveFor(REG[kOf(chip)])) return;
  dgDrag = { chip, k: kOf(chip), b: Number(chip.dataset.b), x: event.clientX, y: event.clientY, ghost: null, over: null, id: event.pointerId };
});
document.addEventListener('pointermove', event => {
  if (!dgDrag || event.pointerId !== dgDrag.id) return;
  if (!dgDrag.ghost) {
    if (Math.hypot(event.clientX - dgDrag.x, event.clientY - dgDrag.y) < 6) return;
    if (stripSwipe(dgDrag.chip, event, dgDrag)) { dgDrag = null; return; }
    const r = dgDrag.chip.getBoundingClientRect();
    dgDrag.ghost = dgDrag.chip.cloneNode(true);
    dgDrag.ghost.classList.add('dg-ghost'); dgDrag.ghost.removeAttribute('data-act');
    // A word of two parts ("is turning") stays on one line; the card grows with it instead of spilling over.
    dgDrag.ghost.style.minWidth = r.width + 'px'; dgDrag.ghost.style.minHeight = r.height + 'px'; dgDrag.ghost.style.whiteSpace = 'nowrap';
    const cs = getComputedStyle(dgDrag.chip);
    Object.assign(dgDrag.ghost.style, { fontSize: cs.fontSize, padding: cs.padding, fontWeight: cs.fontWeight, fontFamily: cs.fontFamily, lineHeight: cs.lineHeight, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 'auto', height: 'auto' });
    // Hold the card by the point where it was grabbed, not where the pointer is after the first move.
    dgDrag.dx = dgDrag.x - r.left; dgDrag.dy = dgDrag.y - r.top;
    document.body.appendChild(dgDrag.ghost);
    dgDrag.chip.classList.add('dg-source');
  }
  event.preventDefault();
  dgDrag.ghost.style.transform = `translate(${event.clientX - dgDrag.dx}px, ${event.clientY - dgDrag.dy}px)`;
  const under = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-act="dg-gap"]:enabled');
  const target = under && kOf(under) === dgDrag.k ? under : null;
  if (target !== dgDrag.over) { dgDrag.over?.classList.remove('dg-over'); target?.classList.add('dg-over'); dgDrag.over = target; }
}, { passive: false });
function dgEnd(event, cancel) {
  if (!dgDrag || event.pointerId !== dgDrag.id) return;
  const { ghost, over, k, b, chip } = dgDrag; dgDrag = null;
  if (!ghost) return;  // it was a click
  ghost.remove(); chip.classList.remove('dg-source'); over?.classList.remove('dg-over');
  // The click the browser may send right after a drag must not select a word.
  dgClickBlockUntil = Date.now() + 250;
  if (!cancel && over) dragTry(k, Number(over.dataset.g), b);
}
document.addEventListener('pointerup', event => dgEnd(event, false));
document.addEventListener('pointercancel', event => dgEnd(event, true));
function afterAnswer(ctx) {
  if (ctx.mode !== 'student') return;
  if (typeof lessonProgressPaint === 'function') lessonProgressPaint();
  if (typeof scoreLoad === 'function') scoreLoad();
}

/* ---------- voice recording ---------- */
const REC = { k: null, mr: null, timer: null, t: 0, audio: null, raf: 0, levels: [] };
const REC_BARS = 32;
/* While recording, the bars follow the voice: loud sound makes tall bars, silence leaves them low. */
function recWaveStart(stream) {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    const ac = new AC(), an = ac.createAnalyser(); an.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(an); ac.resume?.();
    const buf = new Uint8Array(an.fftSize); let last = 0;
    REC.audio = ac; REC.levels = Array(REC_BARS).fill(0);
    const step = now => {
      REC.raf = requestAnimationFrame(step);
      if (now - last < 70) return; last = now;
      an.getByteTimeDomainData(buf);
      let peak = 0; for (const x of buf) peak = Math.max(peak, Math.abs(x - 128));
      REC.levels.push(Math.min(1, Math.pow(peak / 100, .7))); REC.levels.shift();
      const bars = document.querySelectorAll('#rec-wave i');
      bars.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(.12, REC.levels[i] || 0)})`; });
    };
    REC.raf = requestAnimationFrame(step);
  } catch (e) { }
}
function recWaveStop() { cancelAnimationFrame(REC.raf); REC.raf = 0; try { REC.audio?.close(); } catch (e) { } REC.audio = null; }
/* Speech does not need music quality: smaller files are sent faster on a weak connection. */
function recRecorder(stream) {
  try { return new MediaRecorder(stream, { audioBitsPerSecond: 64000 }); } catch { return new MediaRecorder(stream); }
}
async function recStart(k) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast('Запись недоступна в этом браузере', 'err'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = []; const mr = recRecorder(stream);
    REC.k = k; REC.mr = mr; REC.t = 0; refreshEx(k); recWaveStart(stream);
    const limit = REG[k].ex.data.limit || 30;
    mr.ondataavailable = e => chunks.push(e.data);
    mr.onstop = () => {
      recWaveStop(); stream.getTracks().forEach(t => t.stop()); clearInterval(REC.timer);
      const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
      if (!blob.size) { REC.k = null; refreshEx(k); toast('Запись пустая — попробуйте ещё раз', 'err'); return; }
      if (LL_CLOUD) {
        REC.k = null;
        if (REG[k]?.ctx.mode === 'student' && recMine(k)) recKeep(k, blob);
        else { DR[k] = { ...(DR[k] || {}), audio: URL.createObjectURL(blob) }; refreshEx(k); }  // the teacher's preview stays in this page
        return;
      }
      const fr = new FileReader(); fr.onload = () => { DR[k] = { ...(DR[k] || {}), audio: fr.result }; REC.k = null; refreshEx(k); }; fr.readAsDataURL(blob);
    };
    mr.start();
    REC.timer = setInterval(() => { REC.t++; const el = $('#rec-t'); if (el) el.textContent = REC.t; if (REC.t >= limit) recStop(); }, 1000);
  } catch (e) { toast('Нет доступа к микрофону — разрешите его в браузере', 'err'); }
}
function recStop() { try { REC.mr?.state === 'recording' && REC.mr.stop(); } catch (e) { } }
/* A phone cuts the microphone off when the site goes to the background: stop and keep what was recorded. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  if (REC.mr?.state === 'recording') { recStop(); toast('Запись остановлена и сохранена'); }
  draftsSave(true);
});
window.addEventListener('pagehide', () => draftsSave(true));
function readImage(file, maxSide = 1100) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => { const img = new Image(); img.onload = () => { const s = Math.min(1, maxSide / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); resolve(c.toDataURL('image/jpeg', .74)); }; img.onerror = reject; img.src = fr.result; };
    fr.onerror = reject; fr.readAsDataURL(file);
  });
}

/* ---------- exercise actions ---------- */
const kOf = el => el.closest('.ex')?.dataset.k;
function refreshExerciseControl(k, selector, fallback = selector) {
  refreshEx(k);
  const exercise = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`);
  (exercise?.querySelector(selector) || exercise?.querySelector(fallback))?.focus({ preventScroll: true });
}
function moveOrder(k, from, to, action) {
  const order = DR[k]?.o;
  if (!order || from === to || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= order.length || to >= order.length) return;
  // After a check the right lines are locked: the others move around them.
  const fixed = retryLocks(k);
  if (fixed?.[from] || fixed?.[to]) return;
  const free = order.map((_, i) => i).filter(i => !fixed?.[i]), vals = free.map(i => order[i]);
  const [line] = vals.splice(free.indexOf(from), 1);
  vals.splice(free.indexOf(to), 0, line);
  free.forEach((p, j) => { order[p] = vals[j]; });
  if (!action) { refreshEx(k); return; }
  const row = `[data-order-row="${to}"]`;
  refreshExerciseControl(k, `${row} [data-act="${action}"]:enabled`, `${row} .order-tools button:enabled`);
}
/* Dragging lines (order_text) and words between columns with a mouse or a finger.
   Mouse: press and move. Finger: hold the line a moment (or grab the handle at once), then move;
   a quick swipe still scrolls the page. A press without moving stays a click. */
let sortDrag = null, sortClickBlockUntil = 0;
const SORT_KINDS = [
  { item: '.order-list.is-sortable .otl:not(.is-locked)', handle: '.order-grip', target: el => el.closest('.order-list.is-sortable .otl:not(.is-locked)'),
    drop: (from, to) => { const k = kOf(from); moveOrder(k, Number(from.dataset.orderRow), Number(to.dataset.orderRow)); } },
  { item: '.ex .col-bank .chip-w[data-act="col-w"]:enabled, .cols.is-sortable .chip-w[data-act="col-w"]:enabled', handle: '.chip-w', instant: true,
    target: el => el.closest('.cols.is-sortable .colbox, .col-bank'),
    drop: (from, to) => {
      const k = kOf(from), d = DR[k] ||= {}, w = Number(from.dataset.w); d.a ||= {}; d.sel = null;
      if (to.classList.contains('col-bank')) delete d.a[w]; else d.a[w] = Number(to.dataset.c);
      refreshEx(k); draftsSave();
    } },
];
document.addEventListener('click', event => {
  if (Date.now() < sortClickBlockUntil && event.target.closest?.('.order-list, .cols, .col-bank')) { event.stopPropagation(); event.preventDefault(); }
}, true);
function sortBegin(s) {
  const r = s.el.getBoundingClientRect();
  s.ghost = s.el.cloneNode(true);
  s.ghost.classList.add('dg-ghost', 'sort-ghost'); s.ghost.removeAttribute('data-act');
  s.ghost.style.width = r.width + 'px'; s.ghost.style.height = r.height + 'px';
  if (!s.ghost.classList.contains('otl')) Object.assign(s.ghost.style, { width: 'auto', height: 'auto', minWidth: r.width + 'px', minHeight: r.height + 'px', whiteSpace: 'nowrap' });
  s.dx = s.x - r.left; s.dy = s.y - r.top;
  s.ghost.style.transform = `translate(${s.x - s.dx}px, ${s.y - s.dy}px)`;
  document.body.appendChild(s.ghost);
  s.el.classList.add('dg-source');
  navigator.vibrate?.(8);
}
function sortMoveTo(s, x, y) {
  s.ghost.style.transform = `translate(${x - s.dx}px, ${y - s.dy}px)`;
  const under = document.elementFromPoint(x, y);
  let target = under && s.kind.target(under);
  if (target && kOf(target) !== s.k) target = null;
  if (target === s.el) target = null;
  if (target !== s.over) { s.over?.classList.remove('sort-over'); target?.classList.add('sort-over'); s.over = target; }
}
document.addEventListener('pointerdown', event => {
  if (event.button > 0 || sortDrag) return;
  const kind = SORT_KINDS.find(x => event.target.closest?.(x.item));
  const el = kind && event.target.closest(kind.item);
  if (!el || event.target.closest('.order-tools button')) return;
  const touch = event.pointerType !== 'mouse';
  const quick = !touch || kind.instant || !!event.target.closest(kind.handle);
  sortDrag = { kind, el, k: kOf(el), x: event.clientX, y: event.clientY, id: event.pointerId, ghost: null, over: null, armed: quick, timer: null };
  if (!quick) sortDrag.timer = setTimeout(() => { if (sortDrag && !sortDrag.ghost) { sortDrag.armed = true; sortBegin(sortDrag); } }, 260);
});
document.addEventListener('pointermove', event => {
  const s = sortDrag; if (!s || event.pointerId !== s.id) return;
  if (!s.ghost) {
    const moved = Math.hypot(event.clientX - s.x, event.clientY - s.y);
    if (!s.armed) { if (moved > 8) { clearTimeout(s.timer); sortDrag = null; } return; }
    if (moved < 6) return;
    if (stripSwipe(s.el, event, s)) { sortDrag = null; return; }
    sortBegin(s);
  }
  event.preventDefault();
  sortMoveTo(s, event.clientX, event.clientY);
}, { passive: false });
// While a line is held on a phone the page must not scroll under the finger.
document.addEventListener('touchmove', event => { if (sortDrag?.ghost) event.preventDefault(); }, { passive: false });
function sortEnd(event, cancel) {
  const s = sortDrag; if (!s || event.pointerId !== s.id) return;
  sortDrag = null; clearTimeout(s.timer);
  if (!s.ghost) return;  // it was a click
  s.ghost.remove(); s.el.classList.remove('dg-source'); s.over?.classList.remove('sort-over');
  sortClickBlockUntil = Date.now() + 250;
  if (!cancel && s.over) s.kind.drop(s.el, s.over);
}
document.addEventListener('pointerup', event => sortEnd(event, false));
document.addEventListener('pointercancel', event => sortEnd(event, true));
document.addEventListener('contextmenu', event => { if (sortDrag?.ghost || (sortDrag && event.target.closest?.('.order-list'))) event.preventDefault(); });
const EXACT = {
  'gap-choice': el => {
    const k = kOf(el), i = Number(el.dataset.gap);
    if (el.closest('.ex')?.querySelector('.gap-text.is-live')) {
      el.closest('.gap-menu').hidePopover();
      if (!el.dataset.word) return;
      // The wrong word that is still in the field, chosen again by mistake, does not cost a try.
      if (REG[k]?.ex.type !== 'pic_select' || DR[k]?.g?.[i] !== el.dataset.word) pickTry(k, i, el.dataset.word);
      return;
    }
    (DR[k].g ||= {})[i] = el.dataset.word;
    el.closest('.gap-menu').hidePopover();
    refreshExerciseControl(k, `[data-gap-trigger="${i}"]`);
  },
  'ex-check': el => {
    const k = kOf(el);
    const entry = REG[k];
    if (entry && (!getA(k, entry.ctx) || RETAKE[k]) && !hasAnswer(entry.ex, DR[k])) { toast('Сначала ответьте хотя бы на один вопрос'); return; }
    if (entry?.ctx.mode === 'student' && finalOf(entry.ex, entry.ctx)) {
      const n = finalEmpty(k);
      if (n) { confirmBox('Закончить тест?', `Без ответа: ${n}. Эти вопросы засчитаются как неверные.`, 'Закончить тест', () => checkEx(k), false); return; }
    }
    if (REG[k]?.ctx.mode === 'student' && navigator.locks) {
      navigator.locks.request('levelline:auto-submission', () => checkEx(k));
    } else checkEx(k);
  },
  'ex-again': el => redoEx(kOf(el)),
  'ex-retake': el => {
    const k = kOf(el), entry = REG[k]; if (!entry || !entry.ctx || !finalOf(entry.ex, entry.ctx)?.retake) return;
    RETAKE[k] = true;
    DR[k] = T[entry.ex.type].init ? T[entry.ex.type].init(entry.ex) : {};
    refreshEx(k);
    document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  'ex-retry': el => { const k = kOf(el); if (T[REG[k]?.ex.type]?.review) { EDITING[k] = true; refreshEx(k); } },
  'ex-send': el => {
    const k = kOf(el); const { ex, ctx } = REG[k]; const d = DR[k] || {};
    if (REC.k === k) { toast('Сначала остановите запись'); return; }
    // The voice is still on its way: send it first, then the answer.
    if (LL_CLOUD && recWaiting(k)) { recSend(k).then(sent => { if (sent && REG[k]?.ctx.mode === 'student' && (!S.answers[k] || S.answers[k].ai)) sendCloudExercise(k, DR[k]); }); return; }
    if (!T[ex.type].filled(d)) { toast('Сначала выполните задание'); return; }
    if (LL_CLOUD && ctx.mode === 'student') return sendCloudExercise(k, d);
    const was = S.answers[k]; setA(k, ctx, { v: JSON.parse(JSON.stringify(d)), review: true, at: Date.now(), ...(was?.redo ? { n: (was.n || 1) + 1 } : {}) }); if (was?.redo) delete S.comments[k]; delete EDITING[k];
    if (ctx.mode === 'student') { const c = cls_(ctx.cid); notify(c?.teacherId, `${me().name} ответил(а) на «${exName(ex)}»`, '#/t/home?tab=answers'); save(); }
    refreshEx(k); afterAnswer(ctx); toast('Ответ отправлен куратору', 'ok');
  },
  'cm-save': async el => {
    const k = kOf(el); const box = el.closest('.ex'); const text = box.querySelector('[data-cm-input]').value.trim();
    const mark = Number(box.querySelector('[data-act="cm-mark"].on')?.dataset.n) || null;
    if (!text && !mark) { toast('Поставьте оценку или напишите отзыв'); return; }
    const told = () => { const { ex } = REG[k], loc = lessonLoc(ex.id), [sid, cid] = k.split('|'); notify(sid, `${mark ? `Оценка ${mark} из 5` : 'Новый отзыв'}: «${exName(ex)}»`, loc ? `#/s/lesson/${cid}/${loc.lid}?s=${loc.si}` : '#/s/home'); };
    if (LL_CLOUD) {
      const [sid, cid, eid] = k.split('|');
      el.disabled = true;
      try { S.comments[k] = await Cloud.comment(cid, eid, sid, text, mark); told(); render(); toast('Отзыв отправлен студенту', 'ok'); }
      catch (error) { toast(cloudError(error), 'err'); }
      finally { el.disabled = false; }
      return;
    }
    S.comments[k] = { text, at: Date.now(), by: me().id, ...(mark ? { mark } : {}) }; told();
    save(); render(); toast('Отзыв отправлен студенту', 'ok');
  },
  'cm-del': async el => {
    const k = kOf(el);
    if (LL_CLOUD) {
      const [sid, cid, eid] = k.split('|');
      try { await Cloud.comment(cid, eid, sid, null); }
      catch (error) { toast(cloudError(error), 'err'); return; }
    }
    delete S.comments[k]; if (!LL_CLOUD) save(); render();
  },
  't-opt': el => { const k = kOf(el), { ex } = REG[k], d = DR[k]; const q = +el.dataset.q, o = +el.dataset.o; const multi = ex.data.qs[q].multi ?? ex.data.qs[q].opts.filter(x => x.c).length > 1; d.s ||= {}; let s = d.s[q] || []; s = multi ? (s.includes(o) ? s.filter(x => x !== o) : [...s, o]) : [o]; d.s[q] = s; refreshExerciseControl(k, `[data-act="t-opt"][data-q="${q}"][data-o="${o}"]`); },
  'tf': el => { const k = kOf(el), d = DR[k]; if (itemLive(k)) { itemTry(k, +el.dataset.i, tfValue(el.dataset.v)); return; } (d.s ||= {})[el.dataset.i] = tfValue(el.dataset.v); refreshExerciseControl(k, `.tf[data-i="${el.dataset.i}"][data-v="${el.dataset.v}"]`); },
  'm-l': (el, event) => { const k = kOf(el), d = DR[k], i = +el.dataset.i; if (itemLive(k)) { pairPick(k, 'l', i); return; } d.m ||= {}; if (d.m[i] != null) { delete d.m[i]; d.l = null; } else d.l = d.l === i ? null : i; refreshExerciseControl(k, event.detail === 0 && d.l != null ? '.m-r' : `.m-l[data-i="${i}"]`); },
  'm-r': el => { const k = kOf(el), d = DR[k], i = +el.dataset.i; if (itemLive(k)) { pairPick(k, 'r', i); return; } d.m ||= {}; const li = Object.keys(d.m).find(x => Number(d.m[x]) === i); if (li != null) delete d.m[li]; if (d.l != null) { d.m[d.l] = i; d.l = null; } refreshExerciseControl(k, `.m-r[data-i="${i}"]`); },
  'dg-chip': el => { const k = kOf(el), d = DR[k], b = +el.dataset.b; d.sel = d.sel === b ? null : b; refreshExerciseControl(k, `[data-act="dg-chip"][data-b="${b}"]`); },
  'dg-gap': el => {
    const k = kOf(el), d = DR[k], g = +el.dataset.g, r = REG[k];
    if (dragLiveFor(r)) { if (d.sel != null) dragTry(k, g, d.sel); else toast('Сначала выберите слово'); return; }
    d.p ||= {}; if (d.sel != null) { for (const x in d.p) if (d.p[x] === d.sel) delete d.p[x]; d.p[g] = d.sel; d.sel = null; } else delete d.p[g];
    refreshExerciseControl(k, `[data-act="dg-gap"][data-g="${g}"]`);
  },
  'os-add': el => { const k = kOf(el), d = DR[k], s = el.dataset.s; d.b ||= {}; (d.b[s] ||= []).push(+el.dataset.w); refreshEx(k); },
  'os-rm': el => { const k = kOf(el), d = DR[k], s = el.dataset.s; d.b[s].splice(+el.dataset.p, 1); refreshEx(k); },
  'us-add': el => { const k = kOf(el), d = DR[k], i = el.dataset.i; d.b ||= {}; const arr = d.b[i] ||= []; const free = arr.findIndex(x => x == null); if (free >= 0) arr[free] = +el.dataset.l; else arr.push(+el.dataset.l); refreshEx(k); },
  'us-rm': el => { const k = kOf(el), d = DR[k], i = el.dataset.i; const arr = d.b[i]; arr[+el.dataset.p] = null; while (arr.length && arr[arr.length - 1] == null) arr.pop(); refreshEx(k); },
  'ot-up': el => el.dataset.to !== '' && moveOrder(kOf(el), +el.dataset.k, +el.dataset.to, 'ot-up'),
  'ot-down': el => el.dataset.to !== '' && moveOrder(kOf(el), +el.dataset.k, +el.dataset.to, 'ot-down'),
  'col-w': el => { const k = kOf(el), d = DR[k], w = +el.dataset.w; d.a ||= {}; if (d.a[w] != null) { delete d.a[w]; d.sel = null; } else d.sel = d.sel === w ? null : w; refreshEx(k); },
  'col-c': el => { const k = kOf(el), d = DR[k]; if (d.sel == null) return; (d.a ||= {})[d.sel] = +el.dataset.c; d.sel = null; refreshEx(k); },
  'rec-start': el => recStart(kOf(el)),
  'rec-stop': () => recStop(),
  'rec-send': el => recSend(kOf(el)),
  'say': el => speak(el.dataset.t),
  'au-play': el => {
    const p = el.closest('[data-player]'), a = p.querySelector('[data-au]');
    if (!a.paused) { a.pause(); return; }
    $$('audio').forEach(x => x !== a && x.pause());
    const k = kOf(p), max = +p.dataset.max;
    const state = audioPlayState.get(a);
    if (state === 'pending') return;
    if (!max || state === 'started') { a.play().catch(() => toast('Не удалось воспроизвести файл', 'err')); return; }
    if (playsOf(k) >= max) { toast('Прослушивания закончились'); return; }
    audioPlayState.set(a, 'pending');
    a.play().then(() => {
      audioPlayState.set(a, 'started');
      (S.plays ||= {})[k] = playsOf(k) + 1; save();
      const left = p.parentElement.querySelector('.au-left'); if (left) { const rem = max - playsOf(k); left.textContent = rem > 0 ? `Можно прослушать ещё ${rem} из ${max}` : 'Это последнее прослушивание'; }
    }).catch(() => { audioPlayState.delete(a); toast('Не удалось воспроизвести файл', 'err'); });
  },
  'au-back': el => { const a = el.closest('[data-player]').querySelector('[data-au]'); a.currentTime = Math.max(0, a.currentTime - 3); },
  'au-speed': el => { const a = el.closest('[data-player]').querySelector('[data-au]'); const sp = [1, 1.25, 0.75]; const n = sp[(sp.indexOf(a.playbackRate) + 1) % sp.length]; a.playbackRate = n; el.textContent = String(n).replace('.', ',') + '×'; },
  'w-add': el => { addWord(me().id, el.dataset.t, el.dataset.tr, currentLessonId()); const k = kOf(el); if (k) refreshEx(k); },
  'ex-game': el => { const k = kOf(el); const { ex, ctx } = REG[k]; startGame(ex.data.game, ex.data.words.map(([t, tr]) => ({ term: t, tr })), { title: richPlain(ex.title), onDone: (score, total) => { if (LL_CLOUD && ctx.mode === 'student') return sendCloudExercise(k, { score, total }); if (ctx.mode !== 'view') { setA(k, ctx, { done: true, score, total, at: Date.now() }); refreshEx(k); afterAnswer(ctx); } } }); },
};
function positionGapMenu(menu) {
  const trigger = menu.parentElement?.querySelector('.gap-trigger');
  if (!trigger) return;
  const anchor = trigger.getBoundingClientRect();
  const view = window.visualViewport;
  const left = (view?.offsetLeft ?? 0) + 8;
  const right = (view?.offsetLeft ?? 0) + (view?.width ?? innerWidth) - 8;
  const top = Math.max(view?.offsetTop ?? 0, $('.top')?.getBoundingClientRect().bottom ?? 0, $('.lesson-bar')?.getBoundingClientRect().bottom ?? 0) + 8;
  const nav = $('.bottom-nav');
  const navTop = nav?.getBoundingClientRect().height ? nav.getBoundingClientRect().top : Infinity;
  const bottom = Math.min((view?.offsetTop ?? 0) + (view?.height ?? innerHeight), navTop) - 8;
  menu.style.maxWidth = `${Math.max(0, right - left)}px`;
  const width = menu.getBoundingClientRect().width;
  const inPics = !!menu.closest('.pic-slot'), gap = inPics ? 13 : 6, naturalHeight = menu.scrollHeight + 2;
  const below = bottom - Math.max(top, anchor.bottom + gap);
  const above = Math.min(bottom, anchor.top - gap) - top;
  const placeAbove = below < naturalHeight && above > below;
  const height = Math.min(naturalHeight, Math.max(0, placeAbove ? above : below), 312);
  const y = placeAbove ? Math.max(top, Math.min(bottom, anchor.top - gap) - height) : Math.max(top, anchor.bottom + gap);
  menu.style.maxHeight = `${height}px`;
  // Under a picture the list stands in the middle of the field, in a text it starts where the gap starts.
  menu.parentElement.classList.toggle('menu-above', placeAbove);
  const from = inPics ? anchor.left + (anchor.width - width) / 2 : anchor.left;
  menu.style.left = `${Math.max(left, Math.min(from, right - width))}px`;
  menu.style.top = `${y}px`;
  menu.dataset.positioned = '';
}
document.addEventListener('toggle', event => {
  const menu = event.target;
  if (!menu.matches?.('.gap-menu')) return;
  if (menu.matches(':popover-open')) positionGapMenu(menu);
  else delete menu.dataset.positioned;
}, true);
let gapMenuFrame = 0;
function scheduleGapMenuPosition(event) {
  if (event.target.closest?.('.gap-menu') || gapMenuFrame) return;
  gapMenuFrame = requestAnimationFrame(() => {
    gapMenuFrame = 0;
    const menu = $('.gap-menu:popover-open');
    if (menu) positionGapMenu(menu);
  });
}
window.addEventListener('scroll', scheduleGapMenuPosition, { capture: true, passive: true });
window.addEventListener('resize', scheduleGapMenuPosition, { passive: true });
window.visualViewport?.addEventListener('resize', scheduleGapMenuPosition, { passive: true });
document.addEventListener('keydown', event => {
  const trigger = event.target.closest?.('.gap-trigger[popovertarget]');
  const menu = trigger ? document.getElementById(trigger.getAttribute('popovertarget')) : event.target.closest('.gap-menu');
  if (menu && event.key === 'Enter' && event.target.matches('.gap-choice')) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (!menu || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = [...menu.querySelectorAll('button')];
  if (!items.length) return;
  event.preventDefault();
  if (!menu.matches(':popover-open')) { menu.showPopover({ source: trigger }); positionGapMenu(menu); }
  const current = items.indexOf(event.target);
  let index = 0;
  if (event.key === 'End' || (event.key === 'ArrowUp' && current < 0)) index = items.length - 1;
  else if (event.key === 'ArrowUp') index = (current - 1 + items.length) % items.length;
  else if (event.key === 'ArrowDown') index = (current + 1) % items.length;
  items[index].focus();
});
function exInput(e) {
  const el = e.target;
  if (el.dataset.auSeek != null) { const a = el.closest('[data-player]').querySelector('[data-au]'); if (a.duration) a.currentTime = el.value / 1000 * a.duration; return; }
  const k = el.closest('.ex')?.dataset.k; if (!k || !DR[k]) return;
  if (el.dataset.gi != null) {
    (DR[k].g ||= {})[el.dataset.gi] = el.value;
    el.size = gapWidth(null, el.value);
    if (el.classList.contains('bad')) { el.classList.remove('bad'); if (GTF[k]?.g === Number(el.dataset.gi)) delete GTF[k]; }
  }
  else if (el.dataset.essay != null) { DR[k].text = el.value; const wc = el.parentElement.querySelector('[data-wc]'); if (wc) wc.textContent = essayCount(REG[k]?.ex.data || {}, essayWords(el.value)); aiTyped(k); }
  else return;
  draftsSave();
}
async function exFile(e) {
  const el = e.target; if (el.dataset.photo == null) return false;
  const k = el.closest('.ex')?.dataset.k; const f = el.files[0]; if (!f || !k) return true;
  if (!f.type.startsWith('image/')) { toast('Это не картинка. Выберите фото.', 'err'); el.value = ''; return true; }
  try {
    const data = await readImage(f, 1600);
    if (LL_CLOUD) { toast('Загружаем фото…'); DR[k].img = await Cloud.upload('answers', await dataUrlBlob(data), 'jpg'); }
    else DR[k].img = data;
    refreshEx(k); draftsSave();
  } catch (err) { toast(err?.code || err?.message ? 'Не удалось загрузить фото: ' + cloudError(err) : 'Не удалось прочитать картинку', 'err'); }
  el.value = '';
  return true;
}
