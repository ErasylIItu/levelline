// Word repetition of stage 4 (prototype-r21/words.js): node tools/words-test/test.mjs
// Runs the site's own markWord / dueWords with a made-up clock: one student, days go by, answers «Знаю» / «Не знаю».
import fs from 'node:fs'; import vm from 'node:vm';
const root = new URL('../../', import.meta.url);
let now = new Date(2027, 0, 10, 12);
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now.getTime()])); } static now() { return now.getTime(); } }
const pad = n => String(n).padStart(2, '0');
const ctx = vm.createContext({
  Date: FakeDate, console, Math, JSON, Set, Map, String, Number, Object, Array, RegExp,
  pad, S: { words: {}, prefs: {}, activity: {}, gameStats: {} }, me: () => ({ id: 'st' }),
  window: { addEventListener() {} }, document: { addEventListener() {} }, history: {}, LANG: 'ru',
  norm: s => String(s).trim().toLowerCase(), uid: p => p + Math.random().toString(36).slice(2, 8), toast() {}, save() {},
  baseOf: () => null, autoTranslate: () => '', randShuffle: a => [...a],
});
vm.runInContext(`const ymd = d => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
  const today = () => ymd(new Date()); const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };`, ctx);
vm.runInContext(fs.readFileSync(new URL('prototype-r21/words.js', root), 'utf8') + '\n;globalThis.W = { addWord, markWord, dueWords, myWords, hardWords, dayWords, nothingDue };', ctx);
const { W } = ctx, day = n => { now = new Date(now.getTime() + n * 86400000); }, ymd = () => vm.runInContext('today()', ctx);
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : more); };
const word = term => W.addWord('st', term, 'аударма'), mark = (w, good) => W.markWord('st', w.id, good);
const dueIds = () => W.dueWords().map(x => x.id);

// 1. Three «Знаю» on three days, then 7, 14, 30, 60, then learned
const a = word('apple');
check('a new word is due today', dueIds().includes(a.id));
mark(a, true); check('one «Знаю» a day: step 1, back tomorrow', a.s === 1 && !dueIds().includes(a.id));
mark(a, true); check('a second «Знаю» the same day does not count', a.s === 1);
day(1); mark(a, true); check('second day: step 2', a.s === 2);
day(3); mark(a, true); check('a missed day resets nothing: step 3, next in 7 days', a.s === 3 && a.due === (day(7), ymd()));
for (const [gap, step] of [[14, 4], [30, 5], [60, 6]]) { mark(a, true); check(`then ${gap} days`, a.s === step && a.due === (day(gap), ymd())); }
mark(a, true); check('after 60 days the word is learned and never due again', a.s === 7 && !a.due && !dueIds().includes(a.id));

// 2. «Не знаю» in the first days starts again, the word comes tomorrow
const b = word('bread'); mark(b, true); day(1); mark(b, false);
check('«Не знаю» resets the count, the word comes tomorrow', b.s === 0 && !dueIds().includes(b.id) && (day(1), dueIds().includes(b.id)));

// 3. A forgotten word of the long repeats: two right answers, then half of the last gap
const c = word('cloud'); for (let i = 0; i < 4; i++) { mark(c, true); day(c.due ? Math.round((new FakeDate(c.due + 'T12:00') - now) / 86400000) : 1); }
check('the word waits its 14-day repeat', c.s === 4, c.s);
mark(c, false); check('forgotten: keeps its step, two right answers needed', c.s === 4 && c.fix === 2 && c.back === 7);
day(1); mark(c, true); check('first right answer: again tomorrow', c.fix === 1);
day(1); mark(c, true); const exp = (() => { const keep = now; day(7); const d = ymd(); now = keep; return d; })();
check('second right answer: waits half of 14 days = 7', !c.fix && c.due === exp && c.s === 4);
day(7); mark(c, true); check('then the ladder goes on: next in 30 days', c.s === 5);

// 4. Four «Не знаю» -> hard; three «Знаю» in a row -> not hard
const d = word('dream'); for (let i = 0; i < 4; i++) { day(1); mark(d, false); }
check('four «Не знаю»: «Трудные слова»', d.hard === 1 && W.hardWords().some(x => x.id === d.id));
for (let i = 0; i < 2; i++) { day(1); mark(d, true); } check('two «Знаю» are not enough', d.hard === 1);
day(1); mark(d, true); check('three «Знаю» in a row: out of «Трудные слова»', !d.hard);

// 5. Games count only on the word's day
const e = word('eagle'); mark(e, true); const s1 = e.s; mark(e, true); mark(e, false);
check('answers on a day the word is not due change nothing', e.s === s1 && !e.fix && e.n === 3);

// 6. At most 20 words a day; older repeats first, then new words
day(1); ctx.S.words.st = []; ctx.S.prefs.st = {};
const many = Array.from({ length: 30 }, (_, i) => word('w' + i));
many.slice(0, 5).forEach(w => { w.n = 1; w.due = '2026-12-01'; });
check('only 20 words today', W.dueWords().length === 20);
check('old repeats come first', W.dueWords().slice(0, 5).every(w => w.n === 1));
W.dueWords().forEach(w => mark(w, true));
check('after 20 answers nothing is due today', W.dueWords().length === 0 && W.nothingDue().includes('20'));
const extra = many.find(w => w.s === 0); mark(extra, true);
check('a 21st word does not count today', extra.s === 0);
day(1); check('the rest come tomorrow', W.dueWords().some(w => w.id === extra.id));

// 7. Old progress keeps its date and gets the nearest step
ctx.S.words.st = [{ id: 'o1', term: 'old', tr: 'x', lvl: 0, due: '2027-03-01' }, { id: 'o2', term: 'old2', tr: 'x', lvl: 4, due: '2027-03-05' }, { id: 'o3', term: 'old3', tr: 'x', lvl: 6, due: '2027-04-01' }];
const old = W.myWords();
check('old levels become the nearest new steps, dates stay', old.map(w => w.s).join() === '0,3,5' && old.map(w => w.due).join() === '2027-03-01,2027-03-05,2027-04-01');

console.log(bad ? `\n${bad} FAILED` : '\nALL OK'); process.exit(bad ? 1 : 0);
