// Word repetition like ILS-Prep (prototype-r21/words.js, 2026-12-20): node tools/words-test/test.mjs
// Runs the site's own gradeWord / dueWords / markWord with a made-up clock: one student, days go by.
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
vm.runInContext(fs.readFileSync(new URL('prototype-r21/words.js', root), 'utf8') + '\n;globalThis.W = { addWord, gradeWord, markWord, dueWords, myWords, hardWords, dayWords, nothingDue, wordFix, wordKnown, wordPreview, wordNext };', ctx);
const { W } = ctx, day = n => { now = new Date(now.getTime() + n * 86400000); }, ymd = () => vm.runInContext('today()', ctx);
const after = n => { const keep = now; day(n); const d = ymd(); now = keep; return d; };
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : more); };
const word = term => W.addWord('st', term, 'аударма', null, '', true), grade = (w, g) => W.gradeWord('st', w.id, g);
const dueIds = () => W.dueWords().map(x => x.id);

// 1. The intervals of ILS-Prep: first 1 day («Легко» 3), second 3 / 6 / 8, then × ef
const a = word('apple');
check('a new word is due today', dueIds().includes(a.id));
check('preview under the buttons: сейчас, 1 д., 1 д., 3 д.', W.wordPreview(a).join() === 'сейчас,1 д.,1 д.,3 д.', W.wordPreview(a).join());
grade(a, 2); check('«Хорошо» the first time: 1 day', a.iv === 1 && a.due === after(1) && !dueIds().includes(a.id));
day(1); check('second time preview: 3 д. / 6 д. / 8 д.', W.wordPreview(a).slice(1).join() === '3 д.,6 д.,8 д.', W.wordPreview(a).join());
grade(a, 2); check('«Хорошо» the second time: 6 days', a.iv === 6 && a.due === after(6));
day(6); grade(a, 2); check('third time: 6 × ef (2.5) = 15 days', a.iv === 15, a.iv + ' ef ' + a.ef);
day(15); grade(a, 2); check('fourth: 15 × 2.5 = 38 days, and the word is learned (21+ days, 3+ in a row)', a.iv === 38 && a.known === 1, JSON.stringify(a));

// 2. «Не знаю»: back to the start, due again today, learned taken away
day(38); grade(a, 0);
check('«Не знаю»: interval 0, due today, not learned, forgotten once', a.iv === 0 && a.due === ymd() && !a.known && a.bad === 1 && dueIds().includes(a.id));
check('ease falls but never under 1.3', a.ef < 2.5 && a.ef >= 1.3, a.ef);
grade(a, 2); check('then «Хорошо»: 1 day again', a.iv === 1 && a.r === 1);

// 3. «Трудно» and «Легко»
const b = word('bread'); grade(b, 1); day(1); grade(b, 1);
check('«Трудно», «Трудно»: 1 day, then 3 days', b.iv === 3);
day(3); grade(b, 1); check('then × 1.2 (at least one day more): 4 days', b.iv === 4, b.iv);
const c = word('cloud'); grade(c, 3); check('«Легко» the first time: 3 days', c.iv === 3);
day(3); grade(c, 3); check('«Легко» the second time: 8 days', c.iv === 8);

// 4. Four «Не знаю» -> hard; three right in a row take it out
const d = word('dream'); for (let i = 0; i < 4; i++) grade(d, 0);
check('four «Не знаю»: «Трудные слова»', d.hard === 1 && W.hardWords().some(x => x.id === d.id));
grade(d, 2); day(1); grade(d, 2); check('two right answers are not enough', d.hard === 1);
day(6); grade(d, 2); check('three right in a row: out of «Трудные слова»', !d.hard);

// 5. Games are training: they count answers and never move the day
const e = word('eagle'); const due0 = e.due; W.markWord('st', e.id, true); W.markWord('st', e.id, false);
check('games: answers counted, the day and the interval stay', e.n === 2 && e.ok === 1 && e.due === due0 && !e.iv && !e.last);

// 6. At most 10 new words a day; repeats whose day has come all come, the longest waiting first
day(1); ctx.S.words.st = []; ctx.S.prefs.st = {};
const fresh = Array.from({ length: 25 }, (_, i) => { const w = word('n' + i); w.added = 1000 + i; return w; });   // the made-up clock stands still
const old = Array.from({ length: 15 }, (_, i) => { const w = word('o' + i); W.wordKnown(w); w.due = ymd(); return w; });
old[3].due = '2026-12-01';
let list = W.dueWords();
check('15 repeats + 10 new = 25 cards', list.length === 25, list.length);
check('the repeat that waited longest comes first', list[0].id === old[3].id);
check('then new words, the oldest added first', list[15].term === 'n0');
for (const w of list.filter(x => !x.last).slice(0, 4)) grade(w, 2);
check('4 new started: 6 new left today', W.dueWords().filter(x => !x.last).length === 6);
ctx.S.prefs.st.newDay = 5;
check('the student may change the limit: 5 a day, 4 used, 1 left', W.dueWords().filter(x => !x.last).length === 1);
day(1); check('a new day: 5 new again', W.dueWords().filter(x => !x.last).length === 5);

// 7. Words of stage 4 (r75) move over with their day
const olds = [{ s: 0 }, { s: 2, due: '2027-03-01' }, { s: 4, due: '2027-04-01', run: 5 }, { s: 7, due: '' }, { s: 5, fix: 1, back: 7, due: '2027-02-01' }]
  .map((x, i) => W.wordFix({ id: 'old' + i, term: 'old' + i, tr: 'x', added: i, ...x }));
check('step 0 stays a new word', !olds[0].last && olds[0].iv === 0);
check('step 2: 1 day, its day kept', olds[1].iv === 1 && olds[1].due === '2027-03-01' && !!olds[1].last);
check('step 4: 14 days, three in a row at most', olds[2].iv === 14 && olds[2].run === 3 && olds[2].due === '2027-04-01');
check('step 7: learned, checked again in about a month', olds[3].known === 1 && olds[3].due === after(30));
check('a forgotten word waiting its fix keeps the short wait', olds[4].iv === 7 && olds[4].due === '2027-02-01');
check('old fields are gone', olds.every(w => w.s == null && w.fix == null && w.back == null && w.lvl == null));
W.wordFix(olds[2]); check('wordFix twice changes nothing', olds[2].iv === 14);

// 8. «Я знаю» from the base: learned, first check after 60 days
const k = word('kite'); W.wordKnown(k);
check('«Я знаю»: learned, due in 60 days, not new', k.known === 1 && k.due === after(60) && !!k.last && !dueIds().includes(k.id));

console.log(bad ? `\n${bad} FAILED` : '\nALL OK');
process.exit(bad ? 1 : 0);
