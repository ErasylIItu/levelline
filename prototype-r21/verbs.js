'use strict';
/* =========================================================
   Irregular verbs for «Словарь»: the tab «Бұрыс етістіктер», the three forms in a word card,
   search by a form (went -> go) and the trainer of forms.
   One line = V1|V2|V3|Kazakh|Russian. «a/b» = both variants are right, the usual one first.
   No translation = it comes from the word base; it is written here when the base has only the noun
   (dream), another meaning (lie) or no such word at all (freeze).
   ========================================================= */
const IV_DATA = `
arise|arose|arisen
awake|awoke|awoken|ояну, ояту|просыпаться, будить
be|was/were|been
bear|bore|borne
beat|beat|beaten
become|became|become
begin|began|begun
bend|bent|bent
bet|bet|bet|бәс тігу, бәстесу|держать пари, ставить
bid|bid|bid|баға ұсыну|предлагать цену
bind|bound|bound|байлау, байланыстыру|связывать, обязывать
bite|bit|bitten
bleed|bled|bled
blow|blew|blown
break|broke|broken|бұзу, сындыру|ломать, разбивать, нарушать
breed|bred|bred
bring|brought|brought
broadcast|broadcast|broadcast
build|built|built
burn|burned/burnt|burned/burnt
burst|burst|burst
buy|bought|bought
catch|caught|caught
choose|chose|chosen
cling|clung|clung
come|came|come
cost|cost|cost|тұру (бағасы)|стоить
creep|crept|crept
cut|cut|cut
deal|dealt|dealt
dig|dug|dug
do|did|done
draw|drew|drawn
dream|dreamed/dreamt|dreamed/dreamt|армандау, түс көру|мечтать, видеть сон
drink|drank|drunk
drive|drove|driven
eat|ate|eaten
fall|fell|fallen
feed|fed|fed
feel|felt|felt
fight|fought|fought
find|found|found
flee|fled|fled
fly|flew|flown
forbid|forbade|forbidden
forecast|forecast/forecasted|forecast/forecasted|болжау|прогнозировать
foresee|foresaw|foreseen|алдын ала көру, болжау|предвидеть
forget|forgot|forgotten
forgive|forgave|forgiven
freeze|froze|frozen|қату, мұздату|замерзать, замораживать
get|got|got/gotten
give|gave|given
go|went|gone
grind|ground|ground|ұнтақтау, тарту|молоть, измельчать
grow|grew|grown
hang|hung|hung
have|had|had
hear|heard|heard
hide|hid|hidden
hit|hit|hit
hold|held|held
hurt|hurt|hurt
keep|kept|kept
kneel|knelt/kneeled|knelt/kneeled
know|knew|known
lay|laid|laid
lead|led|led
lean|leaned/leant|leaned/leant
leap|leaped/leapt|leaped/leapt|секіру|прыгать
learn|learned/learnt|learned/learnt
leave|left|left
lend|lent|lent
let|let|let
lie|lay|lain|жату|лежать
lie|lied|lied|өтірік айту|лгать
light|lit/lighted|lit/lighted|жағу, жарықтандыру|зажигать, освещать
lose|lost|lost
make|made|made
mean|meant|meant
meet|met|met
mistake|mistook|mistaken|шатастыру, қате түсіну|принимать за другое, неправильно понимать
overcome|overcame|overcome
overtake|overtook|overtaken
pay|paid|paid
prove|proved|proved/proven
put|put|put
quit|quit|quit|тастау, жұмыстан шығу|бросать, увольняться
read|read|read
rebuild|rebuilt|rebuilt
ride|rode|ridden
ring|rang|rung|қоңырау шалу, шылдырлау|звонить, звенеть
rise|rose|risen
run|ran|run
say|said|said
see|saw|seen
seek|sought|sought
sell|sold|sold
send|sent|sent
set|set|set|қою, орнату, белгілеу|ставить, устанавливать
sew|sewed|sewn/sewed|тігу|шить
shake|shook|shaken
shed|shed|shed|төгу, түсіру|сбрасывать, проливать
shine|shone/shined|shone/shined|жарқырау, сәуле шашу|сиять, светить
shoot|shot|shot|ату, түсіру (фильм)|стрелять, снимать (фильм)
show|showed|shown/showed
shrink|shrank|shrunk
shut|shut|shut
sing|sang|sung
sink|sank|sunk
sit|sat|sat
sleep|slept|slept|ұйықтау|спать
slide|slid|slid
smell|smelled/smelt|smelled/smelt
speak|spoke|spoken
speed|sped/speeded|sped/speeded|жылдам жүру|мчаться, превышать скорость
spell|spelled/spelt|spelled/spelt
spend|spent|spent
spill|spilled/spilt|spilled/spilt|төгу|проливать
spin|spun|spun
split|split|split
spoil|spoiled/spoilt|spoiled/spoilt
spread|spread|spread
spring|sprang|sprung|секіру, кенет пайда болу|прыгать, внезапно появляться
stand|stood|stood
steal|stole|stolen
stick|stuck|stuck
sting|stung|stung|шағу|жалить
stink|stank/stunk|stunk|сасу, жаман иіс шығу|вонять, плохо пахнуть
strike|struck|struck
strive|strove/strived|striven/strived
swear|swore|sworn
sweep|swept|swept|сыпыру|подметать
swell|swelled|swollen/swelled
swim|swam|swum
swing|swung|swung
take|took|taken
teach|taught|taught
tear|tore|torn|жырту|рвать
tell|told|told
think|thought|thought
throw|threw|thrown
tread|trod|trodden/trod
undergo|underwent|undergone
understand|understood|understood
undertake|undertook|undertaken
undo|undid|undone|шешу, болдырмау|развязывать, отменять
upset|upset|upset|ренжіту|расстраивать, огорчать
wake|woke|woken
wear|wore|worn
weave|wove|woven
weep|wept|wept
win|won|won
wind|wound|wound|орау, бұрау|наматывать, заводить
withdraw|withdrew|withdrawn
withstand|withstood|withstood
write|wrote|written`;
/* f: [V1, V2, V3], each a list of right variants. g: which forms are the same. */
const IV = IV_DATA.trim().split('\n').map((line, i) => {
  const [a, b, c, kz = '', ru = ''] = line.split('|'), f = [a, b, c].map(x => x.split('/'));
  const g = a === f[1][0] && a === f[2][0] ? 'same' : f[1][0] === f[2][0] ? 'v23' : a === f[2][0] ? 'v13' : 'diff';
  return { i, v1: a, f, g, kz, ru };
});
const IVT = {
  kk: { tab: 'Бұрыс етістіктер', train: 'Үш форманы жаттау', trainHint: 'Етістікті көріп, екінші және үшінші формасын жазыңыз', ph: 'Мысалы: go, went немесе бару', find: 'Бұрыс етістіктерден іздеу', tr: 'Аудармасы', all: 'Барлығы', same: 'Үшеуі бірдей', diff: 'Әртүрлі', none: 'Ештеңе табылмады', noneHint: 'Басқа сөз немесе форма жазып көріңіз.',
    form: (q, v, n) => `${q} – ${v} етістігінің ${n === '23' ? 'екінші және үшінші формасы (V2, V3)' : n === '2' ? 'екінші формасы (V2)' : 'үшінші формасы (V3)'}`, list: 'Бұрыс етістіктер тізімінен', verb: 'Етістік мағынасы', check: 'Тексеру', show: 'Жауабын көрсету', next: 'Келесі', done: 'Дайын', again: 'Тағы бір рет', right: 'Дұрыс:', both: 'Екі нұсқасы болса, кез келгенін жазуға болады.', fill: 'Кемінде бір форманы жазыңыз', res: 'дұрыс жауап', learn: 'Осыларды қайталаңыз', great: 'Керемет!', good: 'Жақсы! Жалғастырыңыз', retry: 'Қайталау', known: 'үйренілді' },
  ru: { tab: 'Неправильные глаголы', train: 'Учить три формы', trainHint: 'Смотрите на глагол и пишите вторую и третью форму', ph: 'Например: go, went или бару', find: 'Поиск по неправильным глаголам', tr: 'Перевод', all: 'Все', same: 'Все одинаковые', diff: 'Разные', none: 'Ничего не нашлось', noneHint: 'Попробуйте другое слово или форму.',
    form: (q, v, n) => `${q} — ${n === '23' ? 'вторая и третья форма (V2, V3)' : n === '2' ? 'вторая форма (V2)' : 'третья форма (V3)'} глагола ${v}`, list: 'Из списка неправильных глаголов', verb: 'Значение глагола', check: 'Проверить', show: 'Показать ответ', next: 'Дальше', done: 'Готово', again: 'Ещё раз', right: 'Правильно:', both: 'Если есть два варианта, можно написать любой.', fill: 'Напишите хотя бы одну форму', res: 'верных ответов', learn: 'Повторите эти глаголы', great: 'Отлично!', good: 'Хорошо! Продолжайте', retry: 'Повтор', known: 'выучено' },
  en: { tab: 'Irregular verbs', train: 'Learn the three forms', trainHint: 'Look at the verb and write its second and third form', ph: 'For example: go, went or бару', find: 'Search irregular verbs', tr: 'Translation', all: 'All', same: 'All the same', diff: 'Different', none: 'Nothing found', noneHint: 'Try another word or form.',
    form: (q, v, n) => `${q} is the ${n === '23' ? 'second and third form (V2, V3)' : n === '2' ? 'second form (V2)' : 'third form (V3)'} of ${v}`, list: 'From the irregular verbs', verb: 'Meaning of the verb', check: 'Check', show: 'Show the answer', next: 'Next', done: 'Done', again: 'Once more', right: 'Right:', both: 'If there are two variants, either one is right.', fill: 'Write at least one form', res: 'right answers', learn: 'Repeat these verbs', great: 'Excellent!', good: 'Good! Keep going', retry: 'Repeat', known: 'learned' },
}[LANG];
const IV_NAMES = ['Infinitive', 'Past Simple', 'Past Participle'];
/* Spelled the same but read in another way: what the voice is asked to say. */
const ivSay = (v, n) => v.v1 === 'read' && n ? 'red' : v.v1 === 'tear' && !n ? 'to tear' : v.v1 === 'wind' ? (n ? 'wound up' : 'to wind') : v.v1 === 'lead' && !n ? 'to lead' : v.f[n].join(', ');
const ivNote = (v, n) => v.v1 === 'read' && n ? ' <small>[red]</small>' : v.v1 === 'wind' ? ` <small>${n ? '[waʊnd]' : '[waɪnd]'}</small>` : '';
const ivText = (v, n) => v.f[n].join(' / ');
const ivKz = v => v.kz || baseOf(v.v1)?.kz || '';
const ivRu = v => v.ru || baseOf(v.v1)?.ru || '';
const ivOf = term => IV.filter(v => v.v1 === norm(term));
/* A word of one of the lists by its key: «v:» this tab, «w:» a verb among the suggestions, the rest are in vocab.js. */
const entryOf = key => /^[vw]:/.test(key) ? { v: IV[+key.slice(2)], b: baseOf(IV[+key.slice(2)].v1), mine: null } : findWord(key.slice(2));

/* ---------- three forms in a word card ---------- */
function formsHtml(list, meaning = true) {
  return list.map(v => `<div class="v3" translate="no">${v.f.map((_, n) => `<div><span>V${n + 1}<i> · ${IV_NAMES[n]}</i></span><b lang="en">${esc(ivText(v, n))}${ivNote(v, n)}</b>${sayBtn(ivSay(v, n))}</div>`).join('')}</div>${meaning && v.kz ? `<p class="v3-kz" translate="no"><span>${IVT.verb}:</span> ${esc(v.kz)}</p>` : ''}`).join('');
}

/* ---------- suggestions: a form, or a verb the word base does not have ---------- */
function verbHits(text) {
  const q = norm(text), out = [];
  if (q.length < 2) return out;
  for (const v of IV) {
    const n = [1, 2].filter(k => v.f[k].includes(q)).map(k => k + 1).join('');
    if (q !== v.v1 && n) out.push({ v, head: IVT.form(q, v.v1, n) });
    else if (!baseOf(v.v1) && (q === v.v1 || (q.length > 2 && (v.v1.startsWith(q) || variants(v.kz).some(x => vfold(x).startsWith(vfold(q))))))) out.push({ v, head: IVT.list });
  }
  return out;
}
const ivAdd = (v, owned) => owned.has(v.v1) ? `<span class="owned" title="В словаре">${I('check', 's16')}<span>В словаре</span></span>`
  : `<button type="button" class="btn soft sm addb" data-act="iv-add" data-i="${v.i}" aria-label="Добавить ${esc(v.v1)}">${I('plus', 's16')}<span>Добавить</span></button>`;
const verbSuggest = ({ v, head }, owned) => { const b = baseOf(v.v1); return `<div class="sg-h" translate="no">${esc(head)}</div>${wordItem('w:' + v.i, 'sg', '', `<span class="wr-en"><b lang="en">${esc(v.v1)}</b>${b ? lvBadge(b.level) : ''}<i translate="no">verb</i></span><span class="kz" translate="no" lang="kk">${esc(ivKz(v))}</span>`, ivAdd(v, owned))}`; };

/* ---------- the tab ---------- */
const IVUI = { q: '', g: 'all' };
const IV_GROUPS = [['all', () => IVT.all, ''], ['same', () => IVT.same, 'cut – cut – cut'], ['v23', () => 'V2 = V3', 'buy – bought – bought'], ['v13', () => 'V1 = V3', 'come – came – come'], ['diff', () => IVT.diff, 'go – went – gone']];
const ivDone = () => S.prefs[me().id]?.iv || {};
function ivList() {
  const q = norm(IVUI.q), k = vfold(q);
  return IV.filter(v => (IVUI.g === 'all' || v.g === IVUI.g) && (!q || v.f.flat().some(x => x.startsWith(q)) || [...variants(ivKz(v)), ...variants(ivRu(v))].some(x => vfold(x).includes(k))));
}
function ivRow(v, owned) {
  const b = baseOf(v.v1), form = n => `<span class="f" lang="en">${esc(ivText(v, n))}${ivNote(v, n)}</span>`;
  return wordItem('v:' + v.i, 'iv', '', `<span class="iv-g" translate="no"><span class="fs"><span class="f f1"><span lang="en">${esc(v.v1)}${ivNote(v, 0)}</span>${b ? lvBadge(b.level) : ''}</span><i>–</i>${form(1)}<i>–</i>${form(2)}</span><span class="kz" lang="kk">${esc(ivKz(v))}</span></span>`, sayBtn(v.f.map((_, n) => ivSay(v, n)).join('. ')) + ivAdd(v, owned));
}
function ivHtml() {
  const owned = ownedSet(), list = ivList();
  return list.map(v => ivRow(v, owned)).join('') || `<div translate="no">${emptyBox('search', IVT.none, IVT.noneHint)}</div>`;
}
function viewVerbs() {
  if (!VB.words && !VB.failed) return vbWait();
  const known = IV.filter(v => ivDone()[ivKey(v)]).length;
  return `${VB.failed ? vbWait() : ''}<button type="button" class="learn-banner mb" data-act="iv-train" translate="no"><div class="ibox lg" style="background:var(--surface)">${I('bookOpen', 's24')}</div><div class="grow"><div class="b">${IVT.train}</div><div class="small muted">${IVT.trainHint}</div></div><span class="badge brand">${known} / ${IV.length} ${IVT.known}</span>${I('right')}</button>
    <div class="search mb" translate="no">${I('search')}<input class="input" id="iv-q" type="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${IVT.ph}" value="${esc(IVUI.q)}" aria-label="${IVT.find}"></div>
    <div class="iv-chips" role="group" translate="no">${IV_GROUPS.map(([k, t, ex]) => `<button type="button" class="iv-chip ${IVUI.g === k ? 'on' : ''}" data-act="iv-group" data-g="${k}" aria-pressed="${IVUI.g === k}">${t()}${ex ? ` <span lang="en">${ex}</span>` : ''}</button>`).join('')}</div>
    <div class="iv-head" translate="no" aria-hidden="true"><div class="iv-g"><span class="fs">${IV_NAMES.map((t, n) => `<span><b>V${n + 1}</b>${t}</span>`).join('')}</span><span><b>${IVT.tr}</b></span></div></div>
    <div id="iv-list">${ivHtml()}</div>`;
}
function verbsAfter() {
  const f = $('#iv-q'); let wait = 0;
  if (f) f.oninput = () => { IVUI.q = f.value; clearTimeout(wait); wait = setTimeout(() => { const box = $('#iv-list'); if (box) box.innerHTML = ivHtml(); }, 120); };
  const on = $('.iv-chip.on'); if (on) on.parentElement.scrollLeft = on.offsetLeft - on.parentElement.offsetLeft - 40;
}

/* ---------- trainer: V1 and the translation are shown, the student writes V2 and V3 ---------- */
let VTR = null;
const ivKey = v => v.f.map(x => x[0]).join('-');   // lie-lay-lain and lie-lied-lied are two verbs
const ivClean = s => norm(s).replace(/\s*[\/,]\s*|\s+/g, ' ').trim();
const ivFits = (v, n, text) => { const t = ivClean(text); return !!t && t.split(' ').every(x => v.f[n].includes(x)); };
function ivStart(list) {
  if (!list.length) { toast(IVT.none); return; }
  const done = ivDone(), weight = v => (done[ivKey(v)] ? 10 : 0) + (baseOf(v.v1)?.l ?? 2) + Math.random() * 1.2;
  const pick = randShuffle(list.map(v => [weight(v), v]).sort((a, b) => a[0] - b[0]).slice(0, 10).map(x => x[1]));
  VTR = { rounds: pick.map(v => ({ v })), total: pick.length, list: pick, i: 0, shown: false, good: 0, miss: [] };
  openModal('<div id="ivt" translate="no"></div>', '', () => { VTR = null; try { speechSynthesis.cancel(); } catch { /* no voice */ } if (route().parts[1] === 'words') render(); });
  ivDraw();
}
function ivDraw() {
  const box = $('#ivt'); if (!box || !VTR) return;
  if (VTR.i >= VTR.rounds.length) return ivEnd(box);
  const r = VTR.rounds[VTR.i], v = r.v, field = n => {
    const state = !VTR.shown ? '' : r.ok[n] ? 'ok' : 'no';
    return `<div><label class="label" for="ivt-${n}">V${n + 1} · ${IV_NAMES[n]}</label><input class="input ${state}" id="ivt-${n}" lang="en" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="${n === 1 ? 'next' : 'done'}" value="${esc(r.text?.[n] || '')}" ${VTR.shown ? 'readonly' : ''}>${state === 'no' ? `<p class="ivt-right">${IVT.right} <b lang="en">${esc(ivText(v, n))}</b></p>` : ''}</div>`;
  };
  box.innerHTML = `<h2>${IVT.train}</h2><p class="small muted mb-s">${r.again ? IVT.retry : `${VTR.i + 1} / ${VTR.total}`}</p><div class="bar mb" role="progressbar" aria-valuenow="${VTR.i}" aria-valuemax="${VTR.rounds.length}"><i style="width:${VTR.i / VTR.rounds.length * 100}%"></i></div>
    <div class="ivt-q"><b lang="en">${esc(v.v1)}</b><span class="kz" lang="kk">${esc(ivKz(v))}</span></div>
    <form id="ivt-f" autocomplete="off"><div class="ivt-in">${field(1)}${field(2)}</div><p class="small muted mt-s">${IVT.both}</p>
    <div class="ivt-act mt">${VTR.shown ? '' : `<button type="button" class="btn" data-act="iv-show">${IVT.show}</button>`}<button type="submit" class="btn primary grow">${VTR.shown ? IVT.next : IVT.check}</button></div></form>`;
  $('#ivt-f').onsubmit = e => {
    e.preventDefault();
    if (VTR.shown) { VTR.i++; VTR.shown = false; ivDraw(); return; }
    const text = [null, $('#ivt-1').value, $('#ivt-2').value];
    if (!text[1].trim() && !text[2].trim()) { toast(IVT.fill); $('#ivt-1').focus(); return; }
    // Enter in the first field goes to the second one while it is empty.
    if (document.activeElement?.id === 'ivt-1' && !text[2].trim()) { $('#ivt-2').focus(); return; }
    ivCheck(text);
  };
  (VTR.shown ? $('#ivt-f [type=submit]') : $('#ivt-1')).focus();
}
function ivCheck(text) {
  const r = VTR.rounds[VTR.i];
  r.text = text; r.ok = [true, ivFits(r.v, 1, text[1]), ivFits(r.v, 2, text[2])];
  const right = r.ok[1] && r.ok[2];
  if (!r.again) { if (right) VTR.good++; else { VTR.miss.push(r.v); VTR.rounds.push({ v: r.v, again: true }); } }
  if (right && !r.again) ((S.prefs[me().id] ||= { modes: ['quiz'], per: 10, tv: 1 }).iv ||= {})[ivKey(r.v)] = 1;
  else if (!right && S.prefs[me().id]?.iv) delete S.prefs[me().id].iv[ivKey(r.v)];
  VTR.shown = true; ivDraw();
  speak(r.v.f.map((_, n) => ivSay(r.v, n)).join('. '));
}
function ivEnd(box) {
  const u = me(), st = (S.gameStats[u.id] ||= { points: 0, games: 0, correct: 0, answers: 0, history: [] });
  st.points += VTR.good * 10; st.games++; st.correct += VTR.good; st.answers += VTR.total;
  (S.activity[u.id] ||= {})[today()] = ((S.activity[u.id] || {})[today()] || 0) + 1;
  save();
  const all = VTR.good === VTR.total;
  box.innerHTML = `<div class="result"><div class="medal">${I(all ? 'trophy' : 'award')}</div><h2 style="padding:0">${all ? IVT.great : IVT.good}</h2><p class="muted">${VTR.good} / ${VTR.total} ${IVT.res}</p>
    ${VTR.miss.length ? `<div class="ivt-miss"><div class="ct">${IVT.learn}</div>${VTR.miss.map(v => `<p lang="en"><b>${esc(v.v1)}</b> – ${esc(ivText(v, 1))} – ${esc(ivText(v, 2))}</p>`).join('')}</div>` : ''}
    <div class="row mt-l" style="justify-content:center"><button type="button" class="btn" data-act="iv-again">${I('refresh', 's16')} ${IVT.again}</button><button type="button" class="btn primary" data-act="modal-close">${IVT.done}</button></div></div>`;
}

const VERBACT = {
  'iv-group': el => { IVUI.g = el.dataset.g; WUI.open = ''; render(); },
  'iv-add': el => { const v = IV[+el.dataset.i], b = baseOf(v.v1); addWord(me().id, b ? b.en : v.v1, b ? b.kz : v.kz); render(); },
  'iv-train': () => ivStart(ivList()),
  'iv-show': () => ivCheck([null, $('#ivt-1').value, $('#ivt-2').value]),
  'iv-again': () => { closeModal(); ivStart(ivList()); },
};
