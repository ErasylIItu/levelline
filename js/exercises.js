'use strict';
/* =========================================================
   Exercise engine: types, player, checking, editors, comments
   ctx = { who, cid, mode: 'student'|'preview'|'view', showAns, teacher, canComment, noReveal, tools }
   ========================================================= */
const PV = {};       // preview answers (teacher editor), memory only
const DR = {};       // drafts in progress
const EDITING = {};  // keys where the student pressed "Исправить"
const REG = {};      // key -> { ex, ctx, num }

const exKey = (ex, ctx) => `${ctx.who}|${ctx.cid || '-'}|${ex.id}`;
const getA = (k, ctx) => ctx.mode === 'preview' ? PV[k] : S.answers[k];
function setA(k, ctx, a) {
  if (ctx.mode === 'preview') { PV[k] = a; return; }
  S.answers[k] = a;
  const d = today(); (S.activity[ctx.who] ||= {})[d] = ((S.activity[ctx.who] || {})[d] || 0) + 1;
  save();
}
const txt = v => esc(v).replace(/\n/g, '<br>');
function parseGaps(text) {
  const out = []; const re = /\[([^\]]*)\](?:\(([^)]*)\))?/g; let last = 0, m, i = 0;
  while ((m = re.exec(text || ''))) { if (m.index > last) out.push({ t: 'txt', v: text.slice(last, m.index) }); out.push({ t: 'gap', i: i++, raw: m[1], hint: m[2] || '' }); last = re.lastIndex; }
  if (last < (text || '').length) out.push({ t: 'txt', v: text.slice(last) });
  return out;
}
const gapsOf = text => parseGaps(text).filter(x => x.t === 'gap');
const selOpts = raw => raw.split('/').map(s => s.trim()).filter(Boolean).map(s => ({ t: s.replace(/\*$/, '').trim(), c: /\*$/.test(s) }));
const selCorrect = raw => { const o = selOpts(raw); return (o.find(x => x.c) || o[0] || { t: '' }).t; };
const splitPair = line => { const m = line.split(/\s+[—–-]\s+|\s*=\s*|\t/); return [m[0]?.trim() || '', m.slice(1).join(' ').trim()]; };
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const ok = items => items.length > 0 && items.every(Boolean);
const cls = (res, i) => res ? (res[i] ? 'ok' : 'bad') : '';
const graded = ex => !!(T[ex.type] && (T[ex.type].auto || T[ex.type].review || T[ex.type].game));
const answered = (ex, k) => { const a = S.answers[k]; if (!a) return false; const t = T[ex.type]; return t.auto ? true : t.review ? !!a.review : !!a.done; };

/* ---------- type registry ---------- */
const T = {};
const NOTE_ICON = { blue: 'info', green: 'circleCheck', yellow: 'zap', red: 'alert', grey: 'pin' };
const COLOR_NAMES = { blue: 'Синий', green: 'Зелёный', yellow: 'Жёлтый', red: 'Красный', grey: 'Серый' };

T.note = {
  label: 'Заметка', icon: 'note', info: true, noHead: true,
  def: () => ({ color: 'blue', text: 'Текст заметки' }),
  render: ex => `<div class="callout c-${ex.data.color || 'blue'}"><span class="ci">${I(NOTE_ICON[ex.data.color] || 'info')}</span><div class="grow">${ex.title ? `<h4>${esc(ex.title)}</h4>` : ''}<div class="txt">${esc(ex.data.text)}</div></div></div>`,
  editor: ex => `<label class="label">Цвет</label><div class="row gap-s mb">${Object.keys(COLOR_NAMES).map(c => `<button type="button" class="chip ${ex.data.color === c ? 'on' : ''}" data-act="ed-color" data-c="${c}"><span class="callout c-${c}" style="padding:0;width:12px;height:12px;border-radius:50%;border-width:2px"></span>${COLOR_NAMES[c]}</button>`).join('')}</div><input type="hidden" name="color" value="${esc(ex.data.color)}"><label class="label">Текст</label><textarea class="input" name="text" rows="5">${esc(ex.data.text)}</textarea>`,
  read: f => ({ color: f.color.value, text: f.text.value }),
};

T.words = {
  label: 'Список слов', icon: 'translate', info: true,
  def: () => ({ items: [['hello', 'привет'], ['friend', 'друг']] }),
  render: (ex, st) => `<div class="words-list">${ex.data.items.map(([t, tr]) => { const have = st.ctx.mode === 'student' && myWords().some(w => norm(w.term) === norm(t)); return `<div class="w">${wordTile(t)}<div class="grow"><div class="b">${esc(t)}</div><div class="small muted">${esc(tr)}</div></div><button class="btn icon sm ghost" data-act="say" data-t="${esc(t)}" aria-label="Прослушать «${esc(t)}»" title="Прослушать">${I('vol')}</button>${st.ctx.mode === 'student' ? `<button class="btn sm ${have ? 'ghost' : ''}" data-act="w-add" data-t="${esc(t)}" data-tr="${esc(tr)}" ${have ? 'disabled' : ''}>${I(have ? 'check' : 'plus', 's16')} ${have ? 'В словаре' : 'В словарь'}</button>` : ''}</div>`; }).join('')}</div>`,
  editor: ex => `<label class="label">Слова — по одному в строке</label><textarea class="input" name="lines" rows="7" placeholder="cat — кот">${esc(ex.data.items.map(p => p.join(' — ')).join('\n'))}</textarea><div class="hint">Формат <span class="syntax">слово — перевод</span>. Если перевод не указан, подставим его сами для частых слов.</div>`,
  read: f => ({ items: lines(f.lines.value).map(splitPair).map(([a, b]) => [a, b || autoTranslate(a)]) }),
};

T.gap_input = {
  label: 'Впиши слово в пропуск', icon: 'textCursor', auto: true,
  def: () => ({ text: 'I [am] Tom. You [are/\'re](be) my friend.' }),
  render: (ex, st) => `<div class="gap-text">${parseGaps(ex.data.text).map(p => p.t === 'txt' ? txt(p.v) :
    `<input class="gap ${cls(st.res, p.i)}" data-gi="${p.i}" value="${esc(st.d.g?.[p.i] || '')}" ${st.inter ? '' : 'disabled'} placeholder="${esc(p.hint)}" aria-label="Пропуск ${p.i + 1}" size="${Math.max(5, (p.raw.split('/')[0] || '').length + 2)}" autocomplete="off" spellcheck="false">${st.reveal && (!st.res || !st.res[p.i]) && p.raw.trim() ? `<span class="right-ans">${esc(p.raw.split('/')[0])}</span>` : ''}`).join('')}</div>`,
  eval: (ex, d) => gapsOf(ex.data.text).map(g => { const v = norm(d.g?.[g.i]); if (!g.raw.trim()) return !!v; return g.raw.split('/').map(norm).includes(v); }),
  editor: ex => `<label class="label">Текст с пропусками</label><textarea class="input" name="text" rows="5">${esc(ex.data.text)}</textarea><div class="hint">Ответ в квадратных скобках: <span class="syntax">[ответ]</span> · варианты <span class="syntax">[ответ/ещё ответ]</span> · подсказка <span class="syntax">[ответ](подсказка)</span> · свободный ответ <span class="syntax">[]</span> <b id="gap-count"></b></div>`,
  read: f => ({ text: f.text.value }),
};

T.gap_select = {
  label: 'Выбери слово для пропуска', icon: 'chevSquare', auto: true,
  def: () => ({ text: 'You [is/are*/am] amazing.' }),
  render: (ex, st) => `<div class="gap-text">${parseGaps(ex.data.text).map(p => p.t === 'txt' ? txt(p.v) :
    `<select class="gap ${cls(st.res, p.i)}" data-gs="${p.i}" ${st.inter ? '' : 'disabled'} aria-label="Пропуск ${p.i + 1}"><option value="">—</option>${shuffle(selOpts(p.raw), ex.id + p.i, false).map(oi => selOpts(p.raw)[oi]).map(o => `<option ${st.d.g?.[p.i] === o.t ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>${st.reveal && (!st.res || !st.res[p.i]) ? `<span class="right-ans">${esc(selCorrect(p.raw))}</span>` : ''}`).join('')}</div>`,
  eval: (ex, d) => gapsOf(ex.data.text).map(g => !!d.g?.[g.i] && norm(d.g[g.i]) === norm(selCorrect(g.raw))),
  editor: ex => `<label class="label">Текст с вариантами</label><textarea class="input" name="text" rows="5">${esc(ex.data.text)}</textarea><div class="hint">Варианты через слэш, верный — со звёздочкой: <span class="syntax">[вариант/верный*/вариант]</span> <b id="gap-count"></b></div>`,
  read: f => ({ text: f.text.value }),
};

T.gap_drag = {
  label: 'Перетащи слово в пропуск', icon: 'move', auto: true,
  def: () => ({ text: 'I [am] Anna. She [is] from Spain.' }),
  bank: ex => { const c = gapsOf(ex.data.text).map(g => g.raw.split('/')[0].trim()); return shuffle(c, ex.id, false).map(i => c[i]); },
  render: (ex, st) => {
    const bank = T.gap_drag.bank(ex), p = st.d.p || {}, used = Object.values(p).map(Number);
    return `${st.inter ? `<div class="bank">${bank.map((w, bi) => `<button class="chip-w ${used.includes(bi) ? 'used' : ''} ${st.d.sel === bi ? 'sel' : ''}" data-act="dg-chip" data-b="${bi}" ${used.includes(bi) ? 'disabled' : ''}>${esc(w)}</button>`).join('')}</div><p class="hint mb">Нажмите слово, затем пропуск. Нажмите заполненный пропуск, чтобы вернуть слово.</p>` : ''}
    <div class="gap-text">${parseGaps(ex.data.text).map(t => t.t === 'txt' ? txt(t.v) : `<button class="gap ${cls(st.res, t.i)}" data-act="dg-gap" data-g="${t.i}" ${st.inter ? '' : 'disabled'} aria-label="Пропуск ${t.i + 1}">${p[t.i] != null ? esc(bank[p[t.i]]) : '&nbsp;'}</button>${st.reveal && (!st.res || !st.res[t.i]) ? `<span class="right-ans">${esc(t.raw.split('/')[0])}</span>` : ''}`).join('')}</div>`;
  },
  eval: (ex, d) => { const bank = T.gap_drag.bank(ex); return gapsOf(ex.data.text).map(g => d.p?.[g.i] != null && norm(bank[d.p[g.i]]) === norm(g.raw.split('/')[0])); },
  editor: ex => `<label class="label">Текст с пропусками</label><textarea class="input" name="text" rows="5">${esc(ex.data.text)}</textarea><div class="hint">Слово для пропуска в скобках: <span class="syntax">[ответ]</span>. Ученик соберёт ответы из перемешанного банка слов. <b id="gap-count"></b></div>`,
  read: f => ({ text: f.text.value }),
};

T.test = {
  label: 'Тест', icon: 'listChecks', auto: true,
  def: () => ({ qs: [{ q: 'Вопрос', opts: [{ t: 'Верный ответ', c: true }, { t: 'Неверный', c: false }] }] }),
  render: (ex, st) => ex.data.qs.map((q, qi) => {
    const multi = q.opts.filter(o => o.c).length > 1, sel = st.d.s?.[qi] || [];
    return `<div class="q"><div class="q-t">${ex.data.qs.length > 1 ? `<span class="faint">${qi + 1}.</span>` : ''} ${esc(q.q)} ${multi ? '<span class="badge">несколько ответов</span>' : ''}</div><div class="opts" role="${multi ? 'group' : 'radiogroup'}">${q.opts.map((o, oi) => {
      let c = sel.includes(oi) ? 'sel' : '';
      if (st.res) { if (sel.includes(oi)) c = o.c ? 'ok' : 'bad'; else if (st.reveal && o.c) c = 'ok'; }
      else if (st.reveal && o.c) c += ' ok';
      return `<button class="opt ${multi ? 'multi' : ''} ${c}" data-act="t-opt" data-q="${qi}" data-o="${oi}" ${st.inter ? '' : 'disabled'} role="${multi ? 'checkbox' : 'radio'}" aria-checked="${sel.includes(oi)}"><span class="mk"></span>${esc(o.t)}</button>`;
    }).join('')}</div></div>`;
  }).join(''),
  eval: (ex, d) => ex.data.qs.map((q, qi) => { const sel = (d.s?.[qi] || []).slice().sort().join(','); const right = q.opts.map((o, i) => o.c ? i : -1).filter(i => i >= 0).join(','); return sel === right; }),
  editor: ex => `<div id="qed">${ex.data.qs.map((q, qi) => `<div class="qb" data-qi="${qi}"><div class="row"><span class="ex-num">${qi + 1}</span><input class="input q-text" value="${esc(q.q)}" placeholder="Вопрос" aria-label="Вопрос ${qi + 1}"><button type="button" class="btn icon sm ghost" data-act="q-del" data-qi="${qi}" aria-label="Удалить вопрос" title="Удалить вопрос">${I('trash')}</button></div>${q.opts.map((o, oi) => `<div class="opt-row"><input type="checkbox" class="check o-c" ${o.c ? 'checked' : ''} aria-label="Правильный ответ" title="Отметить правильным"><input class="input o-text" value="${esc(o.t)}" placeholder="Вариант ответа" aria-label="Вариант ${oi + 1}"><button type="button" class="btn icon sm ghost" data-act="o-del" data-qi="${qi}" data-oi="${oi}" aria-label="Удалить вариант">${I('x')}</button></div>`).join('')}<button type="button" class="btn xs ghost mt-s" data-act="o-add" data-qi="${qi}">${I('plus', 's16')} Добавить ответ</button></div>`).join('')}</div><button type="button" class="add-ex mt" data-act="q-add">${I('plus')} Добавить вопрос</button><div class="hint">Отметьте галочкой правильные ответы. Если правильных несколько, ученик увидит подсказку «несколько ответов».</div>`,
  read: f => ({ qs: $$('.qb', f).map(b => ({ q: $('.q-text', b).value, opts: $$('.opt-row', b).map(r => ({ t: $('.o-text', r).value, c: $('.o-c', r).checked })) })) }),
};

T.truefalse = {
  label: 'Верно / неверно', icon: 'toggle', auto: true,
  def: () => ({ items: [{ s: 'London is in England.', v: true }, { s: 'Cats can fly.', v: false }] }),
  render: (ex, st) => ex.data.items.map((it, i) => {
    const v = st.d.s?.[i];
    const c = val => { let k = v === val ? 'sel' : ''; if (st.res && v === val) k = st.res[i] ? 'ok' : 'bad'; if (st.reveal && it.v === val && (!st.res || !st.res[i])) k += ' ok'; return k; };
    return `<div class="tf-row"><div class="grow b">${esc(it.s)}</div><button class="tf ${c(true)}" data-act="tf" data-i="${i}" data-v="1" ${st.inter ? '' : 'disabled'}>${I('check', 's16')} True</button><button class="tf ${c(false)}" data-act="tf" data-i="${i}" data-v="0" ${st.inter ? '' : 'disabled'}>${I('x', 's16')} False</button></div>`;
  }).join(''),
  eval: (ex, d) => ex.data.items.map((it, i) => d.s?.[i] === it.v),
  editor: ex => `<label class="label">Утверждения — по одному в строке</label><textarea class="input" name="lines" rows="6">${esc(ex.data.items.map(it => (it.v ? '+ ' : '- ') + it.s).join('\n'))}</textarea><div class="hint">Начните строку с <span class="syntax">+</span>, если утверждение верное, и с <span class="syntax">-</span>, если неверное.</div>`,
  read: f => ({ items: lines(f.lines.value).map(l => ({ v: !l.startsWith('-'), s: l.replace(/^[+\-]\s*/, '') })) }),
};

const TAGC = ['#0f766e', '#4f46e5', '#c2410c', '#15803d', '#be123c', '#1d4ed8', '#a16207', '#0e7490'];
T.match = {
  label: 'Сопоставь слова', icon: 'link', auto: true,
  def: () => ({ pairs: [['cat', 'кот'], ['dog', 'собака'], ['house', 'дом']] }),
  render: (ex, st) => {
    const P = ex.data.pairs, R = shuffle(P.map((_, i) => i), ex.id), m = st.d.m || {}, keys = Object.keys(m);
    const tag = li => { const n = keys.indexOf(String(li)); return n < 0 ? '' : `<span class="tag" style="background:${TAGC[n % TAGC.length]}">${n + 1}</span>`; };
    const tagR = ri => { const li = keys.find(k => m[k] == ri); return li == null ? '' : tag(li); };
    return `${st.inter ? '<p class="hint mb">Нажмите слово слева, затем его пару справа.</p>' : ''}<div class="match"><div class="col gap-s">${P.map((p, li) => `<button class="m-item ${st.d.l === li ? 'sel' : ''} ${cls(st.res, li)}" data-act="m-l" data-i="${li}" ${st.inter ? '' : 'disabled'}>${tag(li)}<span class="grow">${esc(p[0])}</span>${st.reveal && (!st.res || !st.res[li]) ? `<span class="right-ans">${esc(p[1])}</span>` : ''}</button>`).join('')}</div><div class="col gap-s">${R.map(ri => `<button class="m-item" data-act="m-r" data-i="${ri}" ${st.inter ? '' : 'disabled'}>${tagR(ri)}<span class="grow">${esc(P[ri][1])}</span></button>`).join('')}</div></div>`;
  },
  eval: (ex, d) => ex.data.pairs.map((_, li) => d.m?.[li] != null && +d.m[li] === li),
  editor: ex => `<label class="label">Пары — по одной в строке</label><textarea class="input" name="lines" rows="6">${esc(ex.data.pairs.map(p => p.join(' — ')).join('\n'))}</textarea><div class="hint">Формат <span class="syntax">cat — кот</span>. Правая колонка перемешается.</div>`,
  read: f => ({ pairs: lines(f.lines.value).map(splitPair) }),
};

T.order_sentence = {
  label: 'Составь предложение', icon: 'blocks', auto: true,
  def: () => ({ items: ['I am from Kazakhstan', 'Nice to meet you'] }),
  render: (ex, st) => ex.data.items.map((s, si) => {
    const w = s.split(/\s+/), pool = shuffle(w, ex.id + si), b = st.d.b?.[si] || [];
    return `<div class="q"><div class="build ${st.res ? (st.res[si] ? 'ok' : 'bad') : ''}">${b.map((wi, pos) => `<button class="chip-w" data-act="os-rm" data-s="${si}" data-p="${pos}" ${st.inter ? '' : 'disabled'}>${esc(w[wi])}</button>`).join('') || '<span class="faint small">Нажимайте слова по порядку</span>'}</div>
    ${st.inter ? `<div class="row wrap gap-s">${pool.map(wi => `<button class="chip-w ${b.includes(wi) ? 'used' : ''}" data-act="os-add" data-s="${si}" data-w="${wi}" ${b.includes(wi) ? 'disabled' : ''}>${esc(w[wi])}</button>`).join('')}</div>` : ''}
    ${st.reveal && (!st.res || !st.res[si]) ? `<div class="right-ans mt-s" style="margin-left:0">${esc(s)}</div>` : ''}</div>`;
  }).join(''),
  eval: (ex, d) => ex.data.items.map((s, si) => { const w = s.split(/\s+/); return norm((d.b?.[si] || []).map(i => w[i]).join(' ')) === norm(s); }),
  editor: ex => `<label class="label">Предложения — по одному в строке</label><textarea class="input" name="lines" rows="5">${esc(ex.data.items.join('\n'))}</textarea><div class="hint">Пробел разделяет плитки. Ученик соберёт предложение из перемешанных слов.</div>`,
  read: f => ({ items: lines(f.lines.value) }),
};

T.order_text = {
  label: 'Расставь текст по порядку', icon: 'sortList', auto: true,
  def: () => ({ lines: ['First line', 'Second line', 'Third line'] }),
  init: ex => ({ o: shuffle(ex.data.lines.map((_, i) => i), ex.id) }),
  render: (ex, st) => (st.d.o || []).map((li, k) => `<div class="otl ${cls(st.res, k)}"><span class="num">${k + 1}</span><div class="grow">${esc(ex.data.lines[li])}</div>${st.inter ? `<button class="btn icon sm ghost" data-act="ot-up" data-k="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Выше">${I('up')}</button><button class="btn icon sm ghost" data-act="ot-down" data-k="${k}" ${k === st.d.o.length - 1 ? 'disabled' : ''} aria-label="Ниже">${I('down')}</button>` : ''}</div>`).join('') + (st.reveal && st.res && !ok(st.res) ? `<p class="hint">Правильный порядок: ${ex.data.lines.map(esc).join(' → ')}</p>` : ''),
  eval: (ex, d) => (d.o || []).map((li, k) => li === k),
  editor: ex => `<label class="label">Строки в правильном порядке</label><textarea class="input" name="lines" rows="6">${esc(ex.data.lines.join('\n'))}</textarea><div class="hint">Каждая строка — отдельный кусок. Ученик получит их перемешанными.</div>`,
  read: f => ({ lines: lines(f.lines.value) }),
};

T.unscramble = {
  label: 'Собери слово из букв', icon: 'shuffle', auto: true,
  def: () => ({ items: [{ w: 'summer', hint: 'тёплый сезон' }] }),
  render: (ex, st) => ex.data.items.map((it, i) => {
    const L = it.w.split(''), pool = shuffle(L, ex.id + i), b = st.d.b?.[i] || [];
    return `<div class="q center"><div class="small muted mb-s">${esc(it.hint || '')}</div><div class="slot-line">${L.map((_, k) => `<button class="slot" style="${st.res ? `color:${st.res[i] ? 'var(--ok)' : 'var(--bad)'};border-color:currentColor` : ''}" data-act="us-rm" data-i="${i}" data-p="${k}" ${st.inter && b[k] != null ? '' : 'disabled'}>${b[k] != null ? esc(L[b[k]]) : ''}</button>`).join('')}</div>
    ${st.inter ? `<div class="letters">${pool.map(li => `<button class="letter ${b.includes(li) ? 'used' : ''}" data-act="us-add" data-i="${i}" data-l="${li}" ${b.includes(li) ? 'disabled' : ''}>${esc(L[li])}</button>`).join('')}</div>` : ''}
    ${st.reveal && (!st.res || !st.res[i]) ? `<div class="right-ans">${esc(it.w)}</div>` : ''}</div>`;
  }).join(''),
  eval: (ex, d) => ex.data.items.map((it, i) => { const L = it.w.split(''); return norm((d.b?.[i] || []).map(k => L[k]).join('')) === norm(it.w); }),
  editor: ex => `<label class="label">Слова — по одному в строке</label><textarea class="input" name="lines" rows="5">${esc(ex.data.items.map(it => it.hint ? `${it.w} — ${it.hint}` : it.w).join('\n'))}</textarea><div class="hint">Формат <span class="syntax">слово — подсказка</span>, подсказка необязательна.</div>`,
  read: f => ({ items: lines(f.lines.value).map(splitPair).map(([w, hint]) => ({ w, hint })) }),
};

T.columns = {
  label: 'Распредели по колонкам', icon: 'columns', auto: true,
  def: () => ({ cols: [{ name: 'Fruit', words: ['apple', 'banana'] }, { name: 'Animals', words: ['cat', 'dog'] }] }),
  all: ex => { const W = []; ex.data.cols.forEach((c, ci) => c.words.forEach(w => W.push({ w, ci }))); return W; },
  render: (ex, st) => {
    const W = T.columns.all(ex), order = shuffle(W, ex.id), a = st.d.a || {};
    const chip = wi => `<button class="chip-w ${st.d.sel === wi ? 'sel' : ''} ${st.res ? (st.res[wi] ? 'ok' : 'bad') : ''}" data-act="col-w" data-w="${wi}" ${st.inter ? '' : 'disabled'}>${esc(W[wi].w)}</button>`;
    return `${st.inter ? `<div class="bank">${order.filter(wi => a[wi] == null).map(chip).join('') || '<span class="faint small">Все слова разложены</span>'}</div><p class="hint mb">Нажмите слово, затем колонку.</p>` : ''}
    <div class="cols">${ex.data.cols.map((c, ci) => `<div class="colbox" data-act="col-c" data-c="${ci}" role="button" tabindex="0" aria-label="Колонка ${esc(c.name)}"><h5>${esc(c.name)}</h5>${order.filter(wi => a[wi] == ci).map(chip).join('')}${st.reveal ? `<div class="right-ans" style="margin:0">${c.words.map(esc).join(', ')}</div>` : ''}</div>`).join('')}</div>`;
  },
  eval: (ex, d) => T.columns.all(ex).map((x, wi) => d.a?.[wi] != null && +d.a[wi] === x.ci),
  editor: ex => `<label class="label">Колонки — по одной в строке</label><textarea class="input" name="lines" rows="5">${esc(ex.data.cols.map(c => `${c.name}: ${c.words.join(', ')}`).join('\n'))}</textarea><div class="hint">Формат <span class="syntax">Колонка: слово, слово, слово</span>.</div>`,
  read: f => ({ cols: lines(f.lines.value).map(l => { const [n, ...r] = l.split(':'); return { name: n.trim(), words: r.join(':').split(',').map(x => x.trim()).filter(Boolean) }; }) }),
};

const waveBars = n => `<div class="wave" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i style="height:${6 + (hashStr('w' + i) % 16)}px"></i>`).join('')}</div>`;
const AUDIO_MAX = 3 * 1024 * 1024;
const fmtSec = s => !isFinite(s) ? '0:00' : `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
const playsOf = k => (S.plays || {})[k] || 0;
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
      ${limited ? `<p class="hint au-left">${out ? 'Прослушивания закончились' : `Можно прослушать ещё ${d.maxPlays - plays} из ${d.maxPlays}`}</p>` : (st.ctx.teacher && d.maxPlays ? `<p class="hint">Ученик сможет прослушать ${d.maxPlays} ${plural(d.maxPlays, 'раз', 'раза', 'раз')}</p>` : '')}
      ${tr && (d.showTr || st.ctx.teacher) ? `<details class="mt-s"><summary class="small b muted" style="cursor:pointer">Показать транскрипцию${!d.showTr ? ' · скрыта от учеников' : ''}</summary><p class="mt-s muted">${txt(tr)}</p></details>` : ''}`;
  },
  editor: ex => { const d = ex.data, isFile = (d.src || '').startsWith('data:'); return `<span class="label">Аудиофайл</span>
    <div class="rec">${d.src ? `<audio controls src="${esc(d.src)}" style="flex:1;min-width:0"></audio>` : `<span class="ibox">${I('headphones')}</span><span class="grow small muted">Файл не загружен</span>`}<label class="btn sm">${I('upload', 's16')} ${isFile ? 'Заменить файл' : 'Загрузить файл'}<input type="file" accept="audio/*" data-upload-audio hidden></label></div>
    ${isFile && d.name ? `<div class="hint">${I('check', 's16')} ${esc(d.name)}</div>` : ''}
    <input type="hidden" name="src" value="${esc(isFile ? d.src : '')}"><input type="hidden" name="fname" value="${esc(d.name || '')}">
    <div class="field mt"><label class="label" for="au-url">…или ссылка на аудио</label><input class="input" id="au-url" name="url" value="${esc(isFile ? '' : d.src || '')}" placeholder="https://example.com/audio.mp3"></div>
    <div class="hint">mp3, m4a, wav или ogg, до 3 МБ — это ограничение прототипа, файлы хранятся в браузере.</div>
    <div class="field mt"><label class="label" for="au-tr">Транскрипция</label><textarea class="input" id="au-tr" name="transcript" rows="4" placeholder="Текст записи">${esc(d.transcript ?? d.text ?? '')}</textarea></div>
    <label class="row mb" style="cursor:pointer"><input type="checkbox" class="check" name="showTr" ${d.showTr !== false ? 'checked' : ''}> <span class="small">Показывать ученику кнопку «Показать транскрипцию»</span></label>
    <div class="field"><label class="label" for="au-max">Сколько раз ученик может прослушать</label><select class="input" id="au-max" name="maxPlays">${[[0, 'Без ограничений'], [1, '1 раз'], [2, '2 раза'], [3, '3 раза']].map(([v, l]) => `<option value="${v}" ${+d.maxPlays === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`; },
  read: f => { const url = f.url.value.trim(); return { src: url || f.src.value, name: url ? '' : f.fname.value, transcript: f.transcript.value, showTr: f.showTr.checked, maxPlays: +f.maxPlays.value }; },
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
  const p = a.closest('[data-player]'), max = +p.dataset.max; if (!max) return;
  const k = kOf(p); if (playsOf(k) >= max) { p.querySelectorAll('button,input').forEach(x => { if (!x.classList.contains('au-speed')) x.disabled = true; }); const l = p.parentElement.querySelector('.au-left'); if (l) l.textContent = 'Прослушивания закончились'; }
}, true);
document.addEventListener('error', e => { if (e.target.matches?.('[data-au]')) { const p = e.target.closest('[data-player]'); const t = p?.querySelector('.au-time'); if (t) t.textContent = 'Файл не открывается'; } }, true);

T.image = {
  label: 'Картинка', icon: 'image', info: true,
  def: () => ({ url: '', caption: '' }),
  render: ex => `<div class="media">${ex.data.url ? `<img src="${esc(ex.data.url)}" alt="${esc(ex.data.caption || 'Картинка к уроку')}">` : emptyBox('image', 'Картинка не добавлена', 'Учитель ещё не загрузил изображение')}${ex.data.caption ? `<p class="small muted mt-s">${esc(ex.data.caption)}</p>` : ''}</div>`,
  editor: ex => `<label class="label">Ссылка на картинку</label><input class="input" name="url" value="${esc(ex.data.url.startsWith('data:') ? '' : ex.data.url)}" placeholder="https://…" data-keep="${ex.data.url.startsWith('data:') ? '1' : ''}"><input type="hidden" name="file" value="${esc(ex.data.url.startsWith('data:') ? ex.data.url : '')}"><div class="row mt-s"><label class="btn sm">${I('upload', 's16')} Загрузить файл<input type="file" accept="image/*" data-upload="file" hidden></label>${ex.data.url.startsWith('data:') ? '<span class="badge ok">Файл загружен</span>' : ''}</div><div class="field mt"><label class="label">Подпись</label><input class="input" name="caption" value="${esc(ex.data.caption)}"></div>`,
  read: f => ({ url: f.url.value.trim() || f.file.value, caption: f.caption.value }),
};

const ytId = u => (String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || [])[1];
T.video = {
  label: 'Видео', icon: 'video', info: true,
  def: () => ({ url: '' }),
  render: ex => { const id = ytId(ex.data.url); return `<div class="media">${id ? `<div class="ratio"><iframe src="https://www.youtube-nocookie.com/embed/${id}" allowfullscreen loading="lazy" title="Видео"></iframe></div>` : ex.data.url ? `<div class="ratio"><video src="${esc(ex.data.url)}" controls></video></div>` : emptyBox('video', 'Видео не добавлено', 'Вставьте ссылку на YouTube или видеофайл')}</div>`; },
  editor: ex => `<label class="label">Ссылка на YouTube или видеофайл</label><input class="input" name="url" value="${esc(ex.data.url)}" placeholder="https://www.youtube.com/watch?v=…">`,
  read: f => ({ url: f.url.value }),
};

T.voice = {
  label: 'Запись голоса', icon: 'mic', review: true,
  def: () => ({ prompt: 'Расскажите о себе за 30 секунд.', limit: 30 }),
  render: (ex, st) => `<p class="mb">${txt(ex.data.prompt)}</p><div class="rec">${st.d.audio ? `<audio controls src="${st.d.audio}" style="flex:1;min-width:0"></audio>` : REC.k === st.k ? `<span class="rec-dot"></span><span class="grow b">Идёт запись · <span id="rec-t">0</span> / ${ex.data.limit} с</span>` : `<span class="ibox" style="width:36px;height:36px">${I('mic')}</span><span class="grow small muted">${st.inter ? `Нажмите «Записать» и ответьте вслух. Лимит — ${ex.data.limit} с.` : 'Запись ещё не сделана'}</span>`}
    ${st.inter ? (REC.k === st.k ? `<button class="btn danger sm" data-act="rec-stop">Остановить</button>` : `<button class="btn primary sm" data-act="rec-start">${I('mic', 's16')} ${st.d.audio ? 'Перезаписать' : 'Записать'}</button>`) : ''}</div>`,
  editor: ex => `<label class="label">Что ученик должен сказать</label><textarea class="input" name="prompt" rows="4">${esc(ex.data.prompt)}</textarea><div class="field mt"><label class="label">Лимит времени</label><select class="input" name="limit">${[15, 30, 60, 120, 300].map(s => `<option value="${s}" ${+ex.data.limit === s ? 'selected' : ''}>${s < 60 ? s + ' секунд' : s / 60 + ' мин'}</option>`).join('')}</select></div><div class="hint">Запись остановится сама, когда закончится время. Ответ вы прослушаете в уроке и оставите комментарий.</div>`,
  read: f => ({ prompt: f.prompt.value, limit: +f.limit.value }),
  filled: d => !!d.audio,
};

T.essay = {
  label: 'Эссе', icon: 'fileText', review: true,
  def: () => ({ prompt: 'Напишите 5 предложений о своём дне.' }),
  render: (ex, st) => `<p class="mb">${txt(ex.data.prompt)}</p><textarea class="input" data-essay rows="6" ${st.inter ? '' : 'disabled'} placeholder="Ваш ответ…" aria-label="Ответ">${esc(st.d.text || '')}</textarea><div class="hint" data-wc>${(st.d.text || '').trim().split(/\s+/).filter(Boolean).length} слов</div>`,
  editor: ex => `<label class="label">Задание</label><textarea class="input" name="prompt" rows="4">${esc(ex.data.prompt)}</textarea><div class="hint">Эссе не проверяется автоматически: вы прочитаете ответ в уроке и оставите комментарий.</div>`,
  read: f => ({ prompt: f.prompt.value }),
  filled: d => !!(d.text || '').trim(),
};

T.photo = {
  label: 'Фотоответ', icon: 'camera', review: true,
  def: () => ({ prompt: 'Выполните задание в тетради и прикрепите фото.' }),
  render: (ex, st) => `<p class="mb">${txt(ex.data.prompt)}</p>${st.d.img ? `<div class="media mb"><img src="${st.d.img}" alt="Фото ответа" style="max-height:340px"></div>` : (!st.inter ? '<p class="small muted">Фото ещё не прикреплено</p>' : '')}${st.inter ? `<label class="btn sm">${I('camera', 's16')} ${st.d.img ? 'Заменить фото' : 'Прикрепить фото'}<input type="file" accept="image/*" data-photo hidden></label>` : ''}`,
  editor: ex => `<label class="label">Задание для письменной работы</label><textarea class="input" name="prompt" rows="4">${esc(ex.data.prompt)}</textarea><div class="hint">Ученик выполнит задание на бумаге и прикрепит фото. Вы посмотрите его в уроке и оставите комментарий.</div>`,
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
  ['Слова и пропуски', ['gap_drag', 'gap_input', 'gap_select']],
  ['Тесты', ['test', 'truefalse']],
  ['Расставь по порядку', ['order_sentence', 'columns', 'order_text', 'unscramble', 'match']],
  ['Медиа', ['image', 'video', 'audio']],
  ['Голос и письмо', ['voice', 'essay', 'photo']],
  ['Другое', ['game', 'words', 'note', 'divider']],
  ['Скоро', ['@Тест на время|clock', '@Интерактивное видео|video', '@Диаграмма|target', '@PDF-документ|fileText', '@Wordwall|grid', '@Genially|layers']],
];

/* ---------- player ---------- */
function draftFor(ex, k, A) {
  if (!DR[k]) DR[k] = A?.v ? JSON.parse(JSON.stringify(A.v)) : (T[ex.type].init ? T[ex.type].init(ex) : {});
  return DR[k];
}
function exState(ex, ctx) {
  const t = T[ex.type], k = exKey(ex, ctx), A = getA(k, ctx), att = ex.attempts || 3;
  const d = draftFor(ex, k, A);
  const locked = ctx.mode === 'view';
  let res = null, inter = !locked, reveal = !!ctx.showAns, out = false;
  if (t.auto && A && !EDITING[k]) { res = A.items; inter = false; out = !A.ok && A.tries >= att; if (out && !ctx.noReveal) reveal = true; }
  if (t.review && A?.review && !EDITING[k]) inter = false;
  if (locked) inter = false;
  return { k, A, d, res, inter, reveal, locked, att, out, ctx };
}
function commentBlock(ex, st) {
  const t = T[ex.type]; if (!graded(ex)) return '';
  const c = S.comments?.[st.k];
  if (st.ctx.canComment) {
    if (!st.A) return '';
    return `<div class="cm-box"><label class="label row gap-s">${I('msg', 's16')} Комментарий ученику</label><textarea class="input" rows="2" data-cm-input placeholder="Что получилось, что исправить">${esc(c?.text || '')}</textarea><div class="row mt-s"><button class="btn sm primary" data-act="cm-save">${c ? 'Обновить комментарий' : 'Отправить комментарий'}</button>${c ? `<span class="xs muted">${I('check', 's16')} отправлен ${ago(c.at)}</span><button class="btn xs ghost" data-act="cm-del">Удалить</button>` : t.review ? '<span class="xs muted">Ученик увидит комментарий под своим ответом</span>' : ''}</div></div>`;
  }
  if (c && st.ctx.mode !== 'preview') { const by = userById(c.by); return `<div class="t-comment">${avatar(by, 'sm')}<div class="grow"><div class="who">${esc(by?.name || 'Учитель')} <span class="xs muted" style="font-weight:500">· ${ago(c.at)}</span></div>${txt(c.text)}</div></div>`; }
  return '';
}
function renderEx(ex, ctx, num) {
  const t = T[ex.type]; if (!t) return '';
  if (ex.hidden && !ctx.teacher) return '';
  const st = exState(ex, ctx); REG[st.k] = { ex, ctx, num };
  const tools = ctx.tools ? `<div class="ex-tools">${ctx.tools(ex)}</div>` : '';
  const top = t.noHead ? (tools || ex.hidden ? `<div class="ex-top">${ex.hidden ? `<span class="badge">${I('eyeoff')} Скрыто от учеников</span>` : ''}${tools}</div>` : '')
    : `<div class="ex-top"><span class="ex-num">${num}</span><span class="ex-type">${I(t.icon)}${esc(t.label)}</span>${ex.hidden ? `<span class="badge">${I('eyeoff')} Скрыто</span>` : ''}${tools}</div>${ex.title ? `<h3>${esc(ex.title)}</h3>` : ''}`;
  let foot = '';
  const A = st.A;
  if (t.auto) {
    if (ctx.mode === 'view') foot = A ? `<span class="badge ${A.ok ? 'ok' : 'bad'}">${A.ok ? I('check') + ' Верно' : I('x') + ` ${A.items.filter(Boolean).length} из ${A.items.length}`}</span><span class="xs muted">попыток: ${A.tries} · ${ago(A.at)}</span>` : '<span class="badge">Ещё не выполнено</span>';
    else if (!A || EDITING[st.k]) foot = `<button class="btn primary sm" data-act="ex-check">${I('check', 's16')} Проверить</button>${A ? `<span class="xs muted">Попытка ${A.tries + 1} из ${st.att}</span>` : ''}`;
    else foot = `<span class="badge ${A.ok ? 'ok' : 'bad'}">${A.ok ? I('check') + ' Всё верно' : `${A.items.filter(Boolean).length} из ${A.items.length} верно`}</span>${!A.ok && !st.out ? `<button class="btn sm" data-act="ex-retry">${I('refresh', 's16')} Исправить · осталось ${st.att - A.tries}</button>` : ''}${st.out ? `<span class="xs muted">Попытки закончились${st.reveal ? ' — правильные ответы подсвечены' : ''}</span>` : ''}`;
  } else if (t.review) {
    if (ctx.mode === 'view') foot = A?.review ? `<span class="badge indigo">${I('send')} Ответ получен · ${ago(A.at)}</span>` : '<span class="badge">Ещё не выполнено</span>';
    else if (A?.review && !EDITING[st.k]) foot = `<span class="badge indigo">${I('check')} Отправлено учителю</span><button class="btn sm ghost" data-act="ex-retry">${I('edit', 's16')} Изменить ответ</button>`;
    else foot = `<button class="btn primary sm" data-act="ex-send">${I('send', 's16')} Отправить учителю</button><span class="xs muted">Проверяет учитель</span>`;
  } else if (t.game && ctx.mode === 'view') foot = A?.done ? `<span class="badge ok">${I('check')} Сыграно ${A.score} из ${A.total}</span>` : '<span class="badge">Ещё не играл</span>';
  const note = ctx.teacher && ex.note ? `<div class="ex-note">${I('pin', 's16')}<div><b>Заметка для учителя.</b> ${txt(ex.note)}</div></div>` : '';
  return `<div class="ex ${ex.hidden ? 'hidden-ex' : ''}" data-k="${esc(st.k)}" data-ex="${ex.id}" id="ex-${ex.id}">${top}${t.render(ex, st)}${foot ? `<div class="ex-foot">${foot}</div>` : ''}${note}${commentBlock(ex, st)}</div>`;
}
function refreshEx(k) {
  const r = REG[k]; const el = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`);
  if (!r || !el) return; el.outerHTML = renderEx(r.ex, r.ctx, r.num);
}
function renderExList(list, ctx, prefix = '') {
  let n = 0;
  return list.map(ex => { const t = T[ex.type]; const num = t?.noHead ? '' : (prefix ? prefix + '.' : '') + (++n); return renderEx(ex, ctx, num); }).join('');
}
function checkEx(k) {
  const { ex, ctx } = REG[k]; const d = DR[k] || {}; const items = T[ex.type].eval(ex, d);
  const prev = getA(k, ctx);
  setA(k, ctx, { v: JSON.parse(JSON.stringify(d)), ok: ok(items), items, tries: (prev?.tries || 0) + 1, at: Date.now() });
  delete EDITING[k];
  refreshEx(k); afterAnswer(ctx);
  toast(ok(items) ? 'Отлично, всё верно' : `Верно ${items.filter(Boolean).length} из ${items.length}`, ok(items) ? 'ok' : '');
}
function afterAnswer(ctx) { if (ctx.mode === 'student') { const p = $('#lesson-progress'); if (p && typeof lessonProgressHtml === 'function') p.outerHTML = lessonProgressHtml(); } }

/* ---------- voice recording ---------- */
const REC = { k: null, mr: null, timer: null, t: 0 };
async function recStart(k) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast('Запись недоступна в этом браузере', 'err'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = []; const mr = new MediaRecorder(stream);
    REC.k = k; REC.mr = mr; REC.t = 0; refreshEx(k);
    const limit = REG[k].ex.data.limit || 30;
    mr.ondataavailable = e => chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop()); clearInterval(REC.timer);
      const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
      const fr = new FileReader(); fr.onload = () => { DR[k] = { ...(DR[k] || {}), audio: fr.result }; REC.k = null; refreshEx(k); }; fr.readAsDataURL(blob);
    };
    mr.start();
    REC.timer = setInterval(() => { REC.t++; const el = $('#rec-t'); if (el) el.textContent = REC.t; if (REC.t >= limit) recStop(); }, 1000);
  } catch (e) { toast('Нет доступа к микрофону — разрешите его в браузере', 'err'); }
}
function recStop() { try { REC.mr?.state === 'recording' && REC.mr.stop(); } catch (e) { } }
function readImage(file, maxSide = 1100) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => { const img = new Image(); img.onload = () => { const s = Math.min(1, maxSide / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); resolve(c.toDataURL('image/jpeg', .74)); }; img.onerror = reject; img.src = fr.result; };
    fr.onerror = reject; fr.readAsDataURL(file);
  });
}

/* ---------- exercise actions ---------- */
const kOf = el => el.closest('.ex')?.dataset.k;
const EXACT = {
  'ex-check': el => checkEx(kOf(el)),
  'ex-retry': el => { const k = kOf(el); EDITING[k] = true; refreshEx(k); },
  'ex-send': el => {
    const k = kOf(el); const { ex, ctx } = REG[k]; const d = DR[k] || {};
    if (!T[ex.type].filled(d)) { toast('Сначала выполните задание'); return; }
    setA(k, ctx, { v: JSON.parse(JSON.stringify(d)), review: true, at: Date.now() }); delete EDITING[k];
    if (ctx.mode === 'student') { const c = cls_(ctx.cid); notify(c?.teacherId, `${me().name} ответил(а) на «${ex.title || T[ex.type].label}»`, '#/t/home?tab=answers'); save(); }
    refreshEx(k); afterAnswer(ctx); toast('Ответ отправлен учителю', 'ok');
  },
  'cm-save': el => {
    const k = kOf(el); const box = el.closest('.ex'); const text = box.querySelector('[data-cm-input]').value.trim();
    if (!text) { toast('Напишите комментарий'); return; }
    const { ex, ctx } = REG[k]; S.comments[k] = { text, at: Date.now(), by: me().id };
    const [sid, cid] = k.split('|'); const c = cls_(cid); const loc = c ? lessonLoc(ex.id) : null;
    notify(sid, `Учитель прокомментировал «${ex.title || T[ex.type].label}»`, loc ? `#/s/lesson/${cid}/${loc.lid}?s=${loc.si}` : '#/s/home');
    save(); render(); toast('Комментарий отправлен ученику', 'ok');
  },
  'cm-del': el => { const k = kOf(el); delete S.comments[k]; save(); render(); },
  't-opt': el => { const k = kOf(el), { ex } = REG[k], d = DR[k]; const q = +el.dataset.q, o = +el.dataset.o; const multi = ex.data.qs[q].opts.filter(x => x.c).length > 1; d.s ||= {}; let s = d.s[q] || []; s = multi ? (s.includes(o) ? s.filter(x => x !== o) : [...s, o]) : [o]; d.s[q] = s; refreshEx(k); },
  'tf': el => { const k = kOf(el), d = DR[k]; (d.s ||= {})[el.dataset.i] = el.dataset.v === '1'; refreshEx(k); },
  'm-l': el => { const k = kOf(el), d = DR[k], i = +el.dataset.i; d.m ||= {}; if (d.m[i] != null) { delete d.m[i]; d.l = null; } else d.l = d.l === i ? null : i; refreshEx(k); },
  'm-r': el => { const k = kOf(el), d = DR[k], i = +el.dataset.i; d.m ||= {}; if (d.l == null) { const li = Object.keys(d.m).find(x => d.m[x] == i); if (li != null) delete d.m[li]; refreshEx(k); return; } for (const x in d.m) if (d.m[x] == i) delete d.m[x]; d.m[d.l] = i; d.l = null; refreshEx(k); },
  'dg-chip': el => { const k = kOf(el), d = DR[k], b = +el.dataset.b; d.sel = d.sel === b ? null : b; refreshEx(k); },
  'dg-gap': el => { const k = kOf(el), d = DR[k], g = el.dataset.g; d.p ||= {}; if (d.sel != null) { for (const x in d.p) if (d.p[x] === d.sel) delete d.p[x]; d.p[g] = d.sel; d.sel = null; } else delete d.p[g]; refreshEx(k); },
  'os-add': el => { const k = kOf(el), d = DR[k], s = el.dataset.s; d.b ||= {}; (d.b[s] ||= []).push(+el.dataset.w); refreshEx(k); },
  'os-rm': el => { const k = kOf(el), d = DR[k], s = el.dataset.s; d.b[s].splice(+el.dataset.p, 1); refreshEx(k); },
  'us-add': el => { const k = kOf(el), d = DR[k], i = el.dataset.i; d.b ||= {}; const arr = d.b[i] ||= []; const free = arr.findIndex(x => x == null); if (free >= 0) arr[free] = +el.dataset.l; else arr.push(+el.dataset.l); refreshEx(k); },
  'us-rm': el => { const k = kOf(el), d = DR[k], i = el.dataset.i; const arr = d.b[i]; arr[+el.dataset.p] = null; while (arr.length && arr[arr.length - 1] == null) arr.pop(); refreshEx(k); },
  'ot-up': el => { const k = kOf(el), d = DR[k], i = +el.dataset.k; [d.o[i - 1], d.o[i]] = [d.o[i], d.o[i - 1]]; refreshEx(k); },
  'ot-down': el => { const k = kOf(el), d = DR[k], i = +el.dataset.k; [d.o[i + 1], d.o[i]] = [d.o[i], d.o[i + 1]]; refreshEx(k); },
  'col-w': el => { const k = kOf(el), d = DR[k], w = +el.dataset.w; d.a ||= {}; if (d.a[w] != null) { delete d.a[w]; d.sel = null; } else d.sel = d.sel === w ? null : w; refreshEx(k); },
  'col-c': el => { const k = kOf(el), d = DR[k]; if (d.sel == null) return; (d.a ||= {})[d.sel] = +el.dataset.c; d.sel = null; refreshEx(k); },
  'rec-start': el => recStart(kOf(el)),
  'rec-stop': () => recStop(),
  'say': el => speak(el.dataset.t),
  'au-play': el => {
    const p = el.closest('[data-player]'), a = p.querySelector('[data-au]');
    if (!a.paused) { a.pause(); return; }
    $$('audio').forEach(x => x !== a && x.pause());
    const k = kOf(p), max = +p.dataset.max;
    if (max && a.currentTime < 0.5) {
      if (playsOf(k) >= max) { toast('Прослушивания закончились'); return; }
      (S.plays ||= {})[k] = playsOf(k) + 1; save();
      const left = p.parentElement.querySelector('.au-left'); if (left) { const rem = max - playsOf(k); left.textContent = rem > 0 ? `Можно прослушать ещё ${rem} из ${max}` : 'Это последнее прослушивание'; }
    }
    a.play().catch(() => toast('Не удалось воспроизвести файл', 'err'));
  },
  'au-back': el => { const a = el.closest('[data-player]').querySelector('[data-au]'); a.currentTime = Math.max(0, a.currentTime - 3); },
  'au-speed': el => { const a = el.closest('[data-player]').querySelector('[data-au]'); const sp = [1, 1.25, 0.75]; const n = sp[(sp.indexOf(a.playbackRate) + 1) % sp.length]; a.playbackRate = n; el.textContent = String(n).replace('.', ',') + '×'; },
  'w-add': el => { addWord(me().id, el.dataset.t, el.dataset.tr, currentLessonId()); const k = kOf(el); if (k) refreshEx(k); },
  'ex-game': el => { const k = kOf(el); const { ex, ctx } = REG[k]; startGame(ex.data.game, ex.data.words.map(([t, tr]) => ({ term: t, tr })), { title: ex.title, onDone: (score, total) => { if (ctx.mode !== 'view') { setA(k, ctx, { done: true, score, total, at: Date.now() }); refreshEx(k); afterAnswer(ctx); } } }); },
};
function exInput(e) {
  const el = e.target;
  if (el.dataset.auSeek != null) { const a = el.closest('[data-player]').querySelector('[data-au]'); if (a.duration) a.currentTime = el.value / 1000 * a.duration; return; }
  const k = el.closest('.ex')?.dataset.k; if (!k || !DR[k]) return;
  if (el.dataset.gi != null) (DR[k].g ||= {})[el.dataset.gi] = el.value;
  else if (el.dataset.gs != null) (DR[k].g ||= {})[el.dataset.gs] = el.value;
  else if (el.dataset.essay != null) { DR[k].text = el.value; const wc = el.parentElement.querySelector('[data-wc]'); if (wc) wc.textContent = el.value.trim().split(/\s+/).filter(Boolean).length + ' слов'; }
}
async function exFile(e) {
  const el = e.target; if (el.dataset.photo == null) return false;
  const k = el.closest('.ex')?.dataset.k; const f = el.files[0]; if (!f || !k) return true;
  try { DR[k].img = await readImage(f); refreshEx(k); } catch (err) { toast('Не удалось прочитать картинку', 'err'); }
  return true;
}
