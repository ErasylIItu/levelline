'use strict';
/* =========================================================
   Interface language. Kazakh by default; Russian and English on choice (Profile, sign-in page).
   The code keeps its Russian source text. After every render the page is translated in place
   with the dictionaries in i18n-kk.js and i18n-en.js: exact phrases first, then phrases with {} slots
   ({} takes the next captured part; {1}, {2} pick a part by number when the word order changes).
   Lesson content written by teachers stays as it is: it never matches a whole interface phrase,
   and blocks marked translate="no" or lang="en" are skipped.
   ========================================================= */
const LANGS = { kk: 'Қазақша', ru: 'Русский', en: 'English' };
const LANG_KEY = 'levelline:lang';
const LANG = (() => {
  let v = null;
  try { v = localStorage.getItem(LANG_KEY); } catch { /* storage blocked */ }
  return Object.hasOwn(LANGS, v) ? v : 'kk';
})();
const LOCALE = { kk: 'kk-KZ', ru: 'ru-RU', en: 'en-GB' }[LANG];
document.documentElement.lang = LANG;
const L10N = {};      // phrase dictionaries, filled by i18n-kk.js / i18n-en.js
const L10N_PL = {};   // words after a number: kk 'сабақ', en 'lesson|lessons'
const I18N = { exact: null, patterns: null, miss: new Set(), done: new Set() };
const CYR = /[А-Яа-яЁё]/;

function i18nPrepare() {
  const dict = L10N[LANG] || {};
  I18N.exact = new Map(); I18N.patterns = [];
  for (const [k, v] of Object.entries(dict)) {
    if (!k.includes('{}')) { I18N.exact.set(k, v); continue; }
    const parts = k.split('{}').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    I18N.patterns.push({ re: new RegExp('^' + parts.join('(.+?)') + '$'), v, weight: k.replace(/\{\}/g, '').length });
  }
  I18N.patterns.sort((a, b) => b.weight - a.weight);
}
// Translate one phrase; anything unknown comes back unchanged.
function tr(s) {
  if (LANG === 'ru' || s == null) return s;
  const str = String(s);
  if (!CYR.test(str)) return str;
  if (I18N.done.has(str.trim())) return str; // our own output
  if (!I18N.exact) i18nPrepare();
  const lead = str.match(/^\s*/)[0], trail = str.match(/\s*$/)[0], core = str.trim().replace(/\s+/g, ' ');
  let out = I18N.exact.get(core);
  // Phrases with {} slots are short one-liners; a long or multi-line text is a teacher's own text and stays as written.
  if (out == null && core.length <= 200 && !/\n/.test(str.trim())) {
    for (const p of I18N.patterns) {
      const m = core.match(p.re);
      if (!m) continue;
      let i = 0;
      out = p.v.replace(/\{(\d?)\}/g, (_, n) => { const g = n ? m[+n] : m[++i]; return g == null ? '' : tr(g); });
      break;
    }
  }
  if (out == null) { I18N.miss.add(core); return str; }
  I18N.done.add(out);
  return lead + out + trail;
}
// Russian plural forms after a number become the Kazakh word (no agreement) or English singular/plural.
function trPlural(n, one) {
  const w = (L10N_PL[LANG] || {})[one];
  if (w == null) return null;
  if (LANG === 'en') { const [a, b] = w.split('|'); return Math.abs(n) === 1 ? a : (b ?? a); }
  return w;
}

const I18N_ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const i18nSkip = el => !!el?.closest?.('[translate="no"],body [lang="en"],script,style,textarea,[contenteditable="true"]');
function i18nText(node) {
  const t = node.data;
  if (!CYR.test(t) || i18nSkip(node.parentElement)) return;
  const out = tr(t);
  if (out !== t) node.data = out;
}
function i18nAttrs(el) {
  if (i18nSkip(el.tagName === 'TEXTAREA' ? el.parentElement : el)) return;
  for (const a of I18N_ATTRS) {
    const v = el.getAttribute(a);
    if (v && CYR.test(v)) { const out = tr(v); if (out !== v) el.setAttribute(a, out); }
  }
}
function i18nNode(root) {
  if (LANG === 'ru' || !root) return;
  if (root.nodeType === 3) { i18nText(root); return; }
  if (root.nodeType !== 1) return;
  i18nAttrs(root);
  root.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach(i18nAttrs);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) i18nText(n);
}
function i18nTitle() {
  const t = document.title, out = t.split(' · ').map(tr).join(' · ');
  if (out !== t) document.title = out;
}
function i18nStart() {
  if (LANG === 'ru') return;
  i18nNode(document.body); i18nTitle();
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') i18nText(m.target);
      else if (m.type === 'attributes') i18nAttrs(m.target);
      else m.addedNodes.forEach(i18nNode);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS });
  const title = document.querySelector('title');
  if (title) new MutationObserver(i18nTitle).observe(title, { childList: true, characterData: true, subtree: true });
}
// Switch the language: remembered in this browser (and in the profile by the caller), then the page reloads.
function setLang(v) {
  if (!Object.hasOwn(LANGS, v)) return;
  try { localStorage.setItem(LANG_KEY, v); } catch { /* storage blocked */ }
  location.reload();
}
const langSwitch = (cls = '') => `<div class="lang-switch ${cls}" role="group" aria-label="Тіл / Язык / Language" translate="no">${Object.entries(LANGS).map(([k, name]) =>
  `<button type="button" data-act="lang" data-lang="${k}" class="${k === LANG ? 'on' : ''}" aria-pressed="${k === LANG}" lang="${k}">${k === 'kk' ? 'ҚАЗ' : k === 'ru' ? 'РУС' : 'ENG'}<span class="sr-only"> — ${name}</span></button>`).join('')}</div>`;
// Only the dictionary of the chosen language is loaded (the Russian text is in the code itself). Written into the page while it is
// still being read, so it runs before the next script; the version (?v=...) is the same as of this file. A language change reloads the page.
if (LANG !== 'ru') document.write(`<script src="prototype-r21/i18n-${LANG}.js?${document.currentScript.src.split('?')[1] || ''}"><\/script>`);
