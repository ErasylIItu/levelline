/* Formatted text in exercises: bold, italic, underline, strikethrough, letter colour, background colour or a frame.
   The text stays a plain string with a few own tags, so gaps in [brackets] and the server keys work as before:
     <b> <i> <u> <s>   <t-blue> letter colour   <m-lilac> background colour   <m-frame> a frame
   Answers are always compared without the tags (richPlain).
   Only these tags are understood; everything else is shown as typed (escaped). */
const FX_TEXT = { blue: ['#334080', 'Синий'], purple: ['#7028c8', 'Фиолетовый'], green: ['#1b7a45', 'Зелёный'], red: ['#c0392b', 'Красный'], orange: ['#b45309', 'Оранжевый'], pink: ['#c2187a', 'Розовый'], teal: ['#0f766e', 'Бирюзовый'], sky: ['#0369a1', 'Голубой'], grey: ['#5f6675', 'Серый'] };
const FX_MARK = { lilac: ['#eadfff', 'Сиреневый'], pink: ['#ffe0f3', 'Розовый'], blue: ['#dcf0ff', 'Голубой'], yellow: ['#fff1bf', 'Жёлтый'], green: ['#dff5d8', 'Зелёный'], peach: ['#ffe3cf', 'Персиковый'], red: ['#ffd9d9', 'Красный'], mint: ['#cbf3ec', 'Мятный'], grey: ['#e6e8ee', 'Серый'],
  // In the editor a frame is a background of a colour nobody else uses (styles.css draws the line).
  frame: ['#fffffe', 'Рамка'] };
const FX_TAG = new RegExp(`<(/?)(b|i|u|s|t-(?:${Object.keys(FX_TEXT).join('|')})|m-(?:${Object.keys(FX_MARK).join('|')}))>`, 'g');

/* A reader remembers the open tags, so formatting goes on through gaps: one reader per text. */
function richReader(leaf = esc) {
  const on = {};
  const classes = () => [on.b && 'fx-b', on.i && 'fx-i', on.u && 'fx-u', on.s && 'fx-s', on.t && 'fx-t-' + on.t, on.m && 'fx-m-' + on.m].filter(Boolean).join(' ');
  const wrap = html => { const c = classes(); return c && html ? `<span class="${c}">${html}</span>` : html; };
  const runs = v => {
    const out = [], parts = String(v ?? '').split(FX_TAG);
    for (let i = 0; i < parts.length; i += 3) {
      if (parts[i]) out.push({ ...on, text: parts[i] });
      const name = parts[i + 2]; if (!name) continue;
      const open = !parts[i + 1];
      if (name.length === 1) on[name] = open; else on[name[0]] = open ? name.slice(2) : '';
    }
    return out;
  };
  // Every line gets its own spans: a line can then be moved into a block of its own.
  const text = v => {
    const parts = String(v ?? '').split(FX_TAG); let html = '';
    for (let i = 0; i < parts.length; i += 3) {
      html += parts[i].split('\n').map(line => wrap(leaf(line))).join('<br>');
      const name = parts[i + 2]; if (!name) continue;
      const open = !parts[i + 1];
      if (name.length === 1) on[name] = open; else on[name[0]] = open ? name.slice(2) : '';
    }
    return html;
  };
  return { runs, text, wrap };
}
const richText = (v, leaf) => richReader(leaf).text(v);
const richPlain = v => String(v ?? '').replace(FX_TAG, '');

/* Cutting formatted text: every piece gets its own closed tags. */
function richParse(v) {
  let text = ''; const marks = [];
  for (const r of richReader().runs(v)) {
    const mark = [r.b && 'b', r.i && 'i', r.u && 'u', r.s && 's', r.t && 't-' + r.t, r.m && 'm-' + r.m].filter(Boolean).join(' ');
    text += r.text; for (let i = 0; i < r.text.length; i++) marks.push(mark);
  }
  return { text, marks };
}
function richCut({ text, marks }, from = 0, to = text.length) {
  let out = '';
  for (let i = from; i < to;) {
    let j = i; while (j < to && marks[j] === marks[i]) j++;
    const tags = marks[i] ? marks[i].split(' ') : [];
    out += tags.map(t => `<${t}>`).join('') + text.slice(i, j) + tags.reverse().map(t => `</${t}>`).join('');
    i = j;
  }
  return out;
}
// The same pieces, found one after another in the formatted text. A piece that is not there stays plain.
function richPieces(v, pieces) {
  if (!String(v ?? '').includes('<')) return pieces;
  const all = richParse(v); let at = 0;
  return pieces.map(s => { const i = s ? all.text.indexOf(s, at) : -1; if (i < 0) return s; at = i + s.length; return richCut(all, i, at); });
}
const richLines = v => richPieces(v, lines(richPlain(v)));
const richWords = v => richPieces(v, richPlain(v).split(/\s+/));
const richLetters = v => richPieces(v, richPlain(v).split(''));
const richPair = v => richPieces(v, splitPair(richPlain(v)));

/* ---------- teacher: the text field with buttons ----------
   The visible field is editable HTML; a hidden textarea with the usual name keeps the string with tags. */
const richHtml = v => richReader().runs(v).map(r => {
  const style = [r.b && 'font-weight:700', r.i && 'font-style:italic', (r.u || r.s) && 'text-decoration:' + [r.u && 'underline', r.s && 'line-through'].filter(Boolean).join(' '), r.t && 'color:' + FX_TEXT[r.t][0], r.m && 'background-color:' + FX_MARK[r.m][0]].filter(Boolean).join(';');
  const html = esc(r.text).replace(/\n/g, '<br>');
  return style ? `<span style="${style}">${html}</span>` : html;
}).join('');
const richBar = () => {
  const dot = (kind, key, [hex, title]) => `<button type="button" class="rich-dot" data-fx="${kind}" data-v="${key}" style="--dot:${hex}" aria-label="${title}" title="${title}">${kind === 't' ? '<span aria-hidden="true">A</span>' : ''}</button>`;
  const group = (kind, title, list, none) => `<div class="rich-group" role="group" aria-label="${title}"><span class="rich-cap">${title}</span><button type="button" class="rich-dot none" data-fx="${kind}" data-v="" aria-label="${none}" title="${none}">${kind === 't' ? '<span aria-hidden="true">A</span>' : ''}</button>${Object.entries(list).map(([k, v]) => dot(kind, k, v)).join('')}</div>`;
  return `<div class="rich-bar" role="toolbar" aria-label="Оформление текста">
      <div class="rich-group"><button type="button" class="rich-btn" data-fx="bold" aria-pressed="false" aria-label="Жирный" title="Жирный"><b aria-hidden="true" translate="no">B</b></button><button type="button" class="rich-btn" data-fx="italic" aria-pressed="false" aria-label="Курсив" title="Курсив"><i aria-hidden="true" translate="no">I</i></button><button type="button" class="rich-btn" data-fx="underline" aria-pressed="false" aria-label="Подчёркнутый" title="Подчёркнутый"><u aria-hidden="true" translate="no">U</u></button><button type="button" class="rich-btn" data-fx="strikeThrough" aria-pressed="false" aria-label="Зачёркнутый" title="Зачёркнутый"><s aria-hidden="true" translate="no">S</s></button></div>
      ${group('t', 'Цвет букв', FX_TEXT, 'Обычный цвет букв')}${group('m', 'Фон', FX_MARK, 'Без фона')}
      <button type="button" class="rich-btn wide" data-fx="clear">Убрать оформление</button></div>`;
};
function richField(name, value, label, rows = 5) {
  return `<div class="rich">${richBar()}
    <div class="input rich-area" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(label)}" translate="no" spellcheck="false" style="min-height:${rows * 26 + 20}px">${richHtml(value)}</div>
    <textarea name="${name}" hidden>${esc(value)}</textarea></div>`;
}
/* One line (a title, a question, an option): the buttons appear above it while it is being edited. attrs go to the hidden input. */
const richLine = (attrs, value, label, hint = '') => `<div class="rich mini"><div class="input rich-area" data-one contenteditable="true" role="textbox" aria-label="${esc(tr(label))}" data-ph="${esc(tr(hint))}" translate="no" spellcheck="false">${richHtml(value)}</div><input type="hidden" ${attrs} value="${esc(value)}"></div>`;

const FX_RGB = {};       // "rgb(51, 64, 128)" -> blue, separately for letters and background
for (const [kind, list] of [['t', FX_TEXT], ['m', FX_MARK]]) for (const [key, [hex]] of Object.entries(list)) {
  const n = parseInt(hex.slice(1), 16); FX_RGB[`${kind}rgb(${n >> 16}, ${n >> 8 & 255}, ${n & 255})`] = key;
}
/* Editable HTML -> string with tags. */
function richRead(area) {
  let text = '', brk = false; const marks = [];
  const put = (s, mark) => { if (brk && text && !text.endsWith('\n')) { text += '\n'; marks.push(''); } brk = false; text += s; for (let i = 0; i < s.length; i++) marks.push(mark); };
  const styleOf = node => {
    const at = {};
    for (let el = node.parentElement; el && el !== area; el = el.parentElement) {
      const s = el.style, tag = el.tagName;
      if (at.b == null && (s.fontWeight || tag === 'B' || tag === 'STRONG')) at.b = s.fontWeight ? s.fontWeight === 'bold' || +s.fontWeight >= 600 : true;
      if (at.i == null && (s.fontStyle || tag === 'I' || tag === 'EM')) at.i = s.fontStyle ? s.fontStyle === 'italic' : true;
      if (tag === 'U' || /underline/.test(s.textDecoration + s.textDecorationLine)) at.u = true;
      if (/^(S|STRIKE|DEL)$/.test(tag) || /line-through/.test(s.textDecoration + s.textDecorationLine)) at.s = true;
      if (at.t == null && s.color) at.t = FX_RGB['t' + s.color] || '';
      if (at.m == null && s.backgroundColor) at.m = FX_RGB['m' + s.backgroundColor] || '';
    }
    return [at.b && 'b', at.i && 'i', at.u && 'u', at.s && 's', at.t && 't-' + at.t, at.m && 'm-' + at.m].filter(Boolean).join(' ');
  };
  const walk = node => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const s = n.data.replace(/ /g, ' ').replace(/[​\r]/g, '').replace(FX_TAG, ''); if (s) put(s, styleOf(n)); }
      else if (n.nodeName === 'BR') put('\n', '');
      else if (n.nodeType === 1) {
        const block = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE)$/.test(n.nodeName);
        if (block) brk = true;
        walk(n);
        if (block) brk = true;
      }
    }
  };
  walk(area);
  // A gap is formatted as a whole: tags inside the brackets would become part of the answer.
  for (const m of text.matchAll(/\[([^\]]*)\](?:\([^)]*\))?/g)) marks.fill(marks[m.index + (m[1] ? 1 : 0)], m.index, m.index + m[0].length);
  text = text.replace(/\n+$/, '');
  return richCut({ text: area.dataset.one == null ? text : text.replace(/\n/g, ' '), marks });
}

let richRange = null;    // the last selection inside a text field, kept for the buttons
const richAreaOf = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.rich-area');
// Runs before the form reads its fields.
document.addEventListener('input', e => {
  const area = richAreaOf(e.target); if (!area) return;
  const field = area.parentElement.querySelector('textarea,input'); field.value = richRead(area);
  if (area.dataset.one != null && !field.value) area.replaceChildren();   // an empty line shows its hint again
}, true);

/* The buttons of one-line fields: one bar for the whole page, above the field that is being edited. */
let richFloat = null, richFloatFor = null;
const barOf = area => area === richFloatFor ? richFloat : area.parentElement;
function richPlace() {
  if (!richFloatFor) return;
  if (!richFloatFor.isConnected) { richFloatFor = null; richFloat.hidden = true; return; }
  const r = richFloatFor.getBoundingClientRect(), top = r.top - richFloat.offsetHeight - 6, head = $('.ed-top')?.getBoundingClientRect().bottom || 0;
  richFloat.style.left = Math.max(8, Math.min(r.left, innerWidth - richFloat.offsetWidth - 8)) + 'px';
  richFloat.style.top = (top > head ? top : r.bottom + 6) + 'px';
}
function richShow(area) {
  if (!area || area.dataset.one == null) { if (richFloatFor) { richFloatFor = null; richFloat.hidden = true; } return; }
  if (!richFloat) { richFloat = document.createElement('div'); richFloat.className = 'rich-float'; richFloat.innerHTML = richBar(); document.body.append(richFloat); }
  if (richFloatFor === area) return;
  richFloatFor = area; richFloat.hidden = false; richPlace();
}
document.addEventListener('focusin', e => richShow(richAreaOf(e.target)));
document.addEventListener('focusout', e => { if (richFloatFor && !e.relatedTarget && document.hasFocus()) { richFloatFor = null; richFloat.hidden = true; } });
for (const type of ['scroll', 'resize']) addEventListener(type, richPlace, true);
new MutationObserver(richPlace).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('selectionchange', () => {
  const sel = getSelection(), area = sel.rangeCount && richAreaOf(sel.anchorNode);
  if (!area) return;
  richRange = sel.getRangeAt(0).cloneRange();
  richShow(area);
  for (const name of ['bold', 'italic', 'underline', 'strikeThrough']) barOf(area)?.querySelector(`[data-fx="${name}"]`)?.setAttribute('aria-pressed', document.queryCommandState(name));
});
document.addEventListener('mousedown', e => { if (e.target.closest?.('.rich-bar')) e.preventDefault(); });  // keep the selection
document.addEventListener('click', e => {
  const btn = e.target.closest?.('[data-fx]'); if (!btn) return;
  const area = btn.closest('.rich')?.querySelector('.rich-area') || richFloatFor, sel = getSelection();
  if (!area) return;
  if (richAreaOf(sel.anchorNode) !== area) {
    area.focus();
    if (richRange && area.contains(richRange.commonAncestorContainer)) { sel.removeAllRanges(); sel.addRange(richRange); }
  }
  const { fx, v } = btn.dataset, run = (cmd, value) => document.execCommand(cmd, false, value);
  run('styleWithCSS', true);
  if (fx === 't') run('foreColor', v ? FX_TEXT[v][0] : getComputedStyle(area).color);
  else if (fx === 'm') run('hiliteColor', v ? FX_MARK[v][0] : 'transparent');
  else if (fx === 'clear') { if (sel.isCollapsed) sel.selectAllChildren(area); run('removeFormat'); }
  else run(fx);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || !richAreaOf(e.target)) return;
  e.preventDefault(); if (richAreaOf(e.target).dataset.one == null) document.execCommand('insertLineBreak');
});
document.addEventListener('paste', e => {
  if (!richAreaOf(e.target)) return;
  e.preventDefault();
  const line = richAreaOf(e.target).dataset.one != null;
  document.execCommand('insertHTML', false, esc(e.clipboardData.getData('text/plain').replace(/\r/g, '')).replace(/\n/g, line ? ' ' : '<br>'));
});
document.addEventListener('drop', e => { if (richAreaOf(e.target)) e.preventDefault(); });
