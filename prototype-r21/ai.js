'use strict';
/* =========================================================
   AI feedback for essays and voice answers. «Проверить с ИИ» also sends the answer to the curator (since 2026-12-19):
   the server saves a finished check as the answer (marked "ai"), a later check replaces it, the curator's bell rings once.
   3 checks of essays and 3 checks of voice answers in a lesson.
   1st check: the places with mistakes and hints, the corrected text behind a button; from the 2nd: the right versions and the corrected text.
   The server decides all of that (supabase/functions/ai-essay, supabase/migrations/202612170*_ai_*.sql),
   the page only shows it. The teacher sees every check with nothing hidden and can take back a wrong remark.
   While the database has no such functions, nothing of this appears.
   ========================================================= */
const AI_TRIES = 3, AI_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const AI_NAMES = { writing: { task: 'Выполнение задания', grammar: 'Грамматика', vocabulary: 'Словарный запас', coherence: 'Связность' },
  speaking: { fluency: 'Беглость', grammar: 'Грамматика', vocabulary: 'Словарный запас', pronunciation: 'Произношение' } };
const aiVoice = ex => ex.type === 'voice', aiTypes = ['essay', 'voice'];
Object.assign(ICONS, { aiSave: 'M6 3h12a1 1 0 011 1v17l-7-5-7 5V4a1 1 0 011-1z', aiTip: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0012 3z', aiWave: 'M3 10v4M7.5 7v10M12 4v16M16.5 8v8M21 10.5v3' });
const AI = { box: {}, run: {}, error: {}, allowed: null, asked: false, lions: 0 };

/* ---------- the saved checks of one student in one lesson ---------- */
const aiKey = ctx => `${ctx.who}|${ctx.cid}|`;
function aiLoad(ctx, lid) {
  const key = aiKey(ctx) + lid, box = AI.box[key] ||= { at: 0, loading: false, checks: null, allowed: false };
  if (!box.loading && Date.now() - box.at > 60000) {
    box.loading = true;
    Cloud.aiChecks(ctx.cid, lid, ctx.mode === 'view' ? ctx.who : null).then(r => {
      const news = JSON.stringify(r) !== box.raw;
      Object.assign(box, { raw: JSON.stringify(r), checks: r.checks, allowed: r.allowed, going: r.going });
      if (news) aiRedraw(ctx, lid);
    }).catch(() => { box.checks ||= []; }).finally(() => { box.loading = false; box.at = Date.now(); });
  }
  return box;
}
function aiRedraw(ctx, lid) {
  for (const ex of lessonOf(lid)?.sections.flatMap(s => s.ex) || []) if (aiTypes.includes(ex.type)) aiDraw(aiKey(ctx) + ex.id);
}
// Only this block is drawn again, so the text field keeps the cursor.
function aiDraw(k, focus) {
  const r = REG[k], el = document.querySelector(`.ex[data-k="${CSS.escape(k)}"]`), box = el?.querySelector('[data-ai]'); if (!r || !box) return;
  const open = [...box.querySelectorAll('details[open]')].map(d => d.dataset.id);
  const first = !box.querySelector('details');
  box.innerHTML = aiHtml(r.ex, exState(r.ex, r.ctx));
  if (!first) box.querySelectorAll('details').forEach(d => { d.open = open.includes(d.dataset.id); });
  const text = el.querySelector('[data-essay]'); if (text && r.ctx.mode === 'student' && !S.answers[k]) text.disabled = !!AI.run[k];
  const rec = el.querySelector('[data-act="rec-start"]'); if (rec) rec.disabled = !!AI.run[k];
  if (focus) { const card = box.querySelector('.ai-card'); if (card) { card.focus({ preventScroll: true }); card.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } }
}
const aiBlock = (ex, st) => !LL_CLOUD || st.ctx.mode === 'preview' ? '' : `<div class="ai" data-ai>${aiHtml(ex, st)}</div>`;

function aiHtml(ex, st) {
  const { ctx, k } = st, set = cls_(ctx.cid)?.settings?.ai, lid = lessonLoc(ex.id)?.lid;
  if (!lid || !set || ctx.mode === 'student' && !(aiVoice(ex) ? set.voice : set.on)) return '';
  const box = aiLoad(ctx, lid), list = (box.checks || []).filter(c => c.ex === ex.id);
  if (ctx.mode === 'view') {
    if (!list.length) return '';
    return `<div class="ai-head">${I('sparkle', 's16')} Проверки ИИ <span class="badge">${list.length}</span></div><p class="xs muted">При первой проверке студент видит подсказки, со второй — правильные варианты. Исправленный текст он может открыть сразу.</p>${list.map((c, i) => `<details class="ai-try" data-id="${esc(c.id)}" ${i === list.length - 1 ? 'open' : ''}><summary><b>Проверка ${i + 1}</b><span class="muted">Ошибок: ${aiCount(c)}</span><span class="muted">${c.result.total}%</span><span class="xs muted">${ago(c.at)}</span></summary>${aiCard(c, list[i - 1], true)}</details>`).join('')}`;
  }
  const run = AI.run[k], last = list.at(-1), voice = aiVoice(ex);
  const left = Math.max(0, AI_TRIES - (box.checks || []).filter(c => (c.result.kind === 'speaking') === voice).length);
  const can = box.allowed && !ex.data.noAi && (!st.A || st.A.ai) && !ctx.finished;
  // The page was reloaded while a check was going: pick it up again.
  if (box.going?.ex === ex.id && !run) { const { id } = box.going; box.going = null; if (!list.some(c => c.id === id)) setTimeout(() => AI.run[k] || aiFollow(k, id, lid)); }
  let out = '';
  if (can && box.checks) out = `<div class="ai-bar"><button class="btn sm" type="button" data-act="ai-check" ${run || !left ? 'disabled' : ''}>${I('sparkle', 's16')} Проверить с ИИ</button><span class="small muted">${left ? `Осталось проверок в уроке: ${left} из ${AI_TRIES}` : voice ? 'Проверки в этом уроке закончились. Отправьте ответ куратору.' : 'Проверки в этом уроке закончились. Отправьте эссе куратору.'}</span></div>
    ${last || run ? '' : `<p class="xs muted">${voice ? 'Запись проверит ИИ Google. Он может ошибаться. Ответ сразу уйдёт куратору вместе с проверкой.' : 'Текст проверит ИИ Google. Он может ошибаться. Ответ сразу уйдёт куратору вместе с проверкой.'}</p>`}
    ${AI.error[k] ? `<div class="ai-err" role="alert">${esc(AI.error[k])}</div>` : ''}`;
  if (run) out += `<div class="ai-wait" role="status">${aiLion()}<div><div class="b">${aiWaitTitle(run, voice)}</div><div class="small muted">${run.state === 'queue' && run.wait > 2 ? `Подождите примерно ${run.wait} с` : voice ? 'Обычно это занимает до 20 секунд' : 'Обычно это занимает несколько секунд'}</div></div></div>`;
  else if (last) out += aiCard(last, list.at(-2), false);
  return out;
}
const aiWaitTitle = (run, voice) => run.state === 'queue' && run.place ? `Вы в очереди: ${run.place}` : run.state === 'again' ? 'ИИ перегружен, пробуем ещё раз' : voice ? 'Слушаем запись…' : 'Проверяем эссе…';
const aiCount = c => c.result.mistakes.filter(m => !m.off).length;
const aiLion = () => `<span class="ai-lion" aria-hidden="true">${lionHead('ai' + ++AI.lions)}</span>`;

// The text with some of its fragments marked (mistakes, or the corrected places): every piece is escaped, only this code adds the marks.
function aiMarked(text, parts) {
  const spots = [], low = text.toLowerCase(), letter = /[\p{L}\p{N}]/u;
  const whole = (i, n) => !(letter.test(text[i - 1] || '') && letter.test(text[i])) && !(letter.test(text[i + n] || '') && letter.test(text[i + n - 1]));
  for (const part of parts) {
    const w = part.toLowerCase(); if (!w) continue;
    let i = low.indexOf(w);
    while (i >= 0 && (!whole(i, w.length) || spots.some(([a, b]) => i < b && i + w.length > a))) i = low.indexOf(w, i + 1);
    if (i >= 0) spots.push([i, i + w.length]);
  }
  let out = '', at = 0;
  for (const [a, b] of spots.sort((x, y) => x[0] - y[0])) { out += esc(text.slice(at, a)) + `<mark>${esc(text.slice(a, b))}</mark>`; at = b; }
  return out + esc(text.slice(at));
}
// What the AI wrote comes in the three languages, and the language of the site is shown. Checks made before r66 have one language only.
const aiSay = (v, r) => v && typeof v === 'object' ? { text: v[LANG] || v.kk || '', lang: LANG } : { text: v || '', lang: r.lang || 'kk' };
const aiP = (v, r) => { const x = aiSay(v, r); return `<p translate="no" lang="${esc(x.lang)}">${esc(x.text)}</p>`; };
// "wrong → right" in two coloured boxes.
const aiPair = (no, yes) => `<div class="ai-pair" translate="no" lang="en">${no ? `<span class="ai-no">${esc(no)}</span><span class="ai-to" aria-hidden="true">→</span>` : ''}<span class="ai-yes">${esc(yes)}</span></div>`;
const aiSaved = word => myWords().some(w => norm(w.term) === norm(word));
const aiSaveBtn = (word, tr) => { const on = aiSaved(word), label = on ? 'В словаре' : 'Добавить в словарь'; return `<button type="button" class="btn icon sm ghost ai-save ${on ? 'on' : ''}" data-act="ai-save" data-t="${esc(word)}" data-tr="${esc(tr)}" aria-pressed="${on}" aria-label="${label}" title="${label}">${I('aiSave')}</button>`; };
function aiCard(c, before, teacher) {
  const r = c.result, shown = r.mistakes.filter(m => !m.off), all = teacher ? r.mistakes : shown;
  const voice = r.kind === 'speaking', sound = r.pronunciation || [], tip = aiSay(r.next, r);
  const old = before?.result, n = shown.length, full = `<div class="ai-said ai-better" translate="no" lang="en">${aiMarked(r.improved || '', shown.map(m => m.right || ''))}</div>`;
  const head = (text, icon = '', more = '') => `<div class="ai-h">${icon ? I(icon) : ''}<span>${text}</span>${more}</div>`;
  const crit = ([key, name]) => { const x = r.criteria[key]; return `<div class="ai-crit"><b>${name}</b><span class="ai-pts">${old && old.criteria[key].score !== x.score ? `<s>${old.criteria[key].score} → </s>` : ''}${x.score}/10</span><span class="ai-line"><i style="width:${x.score * 10}%"></i></span>${aiP(x.comment, r)}</div>`; };
  const mistake = (m, i) => `<li class="${m.off ? 'is-off' : ''}">${m.right ? aiPair(m.wrong, m.right) : `<div class="ai-pair" translate="no" lang="en"><span class="ai-spot">${esc(m.wrong)}</span></div>`}${aiP(m.why || m.hint, r)}${teacher ? `<button class="btn xs ghost" type="button" data-act="ai-mark" data-id="${esc(c.id)}" data-i="${i}">${m.off ? 'Вернуть замечание' : 'ИИ ошибся, убрать у студента'}</button>` : ''}</li>`;
  // "sink → THINK". The button reads the word aloud with the voice of the device.
  const aiSound = p => `<li><div class="ai-word"><b translate="no" lang="en">${esc(p.word)}</b>${p.ipa ? `<span class="ai-ipa" translate="no">/${esc(p.ipa)}/</span>` : ''}${sayBtn(p.word)}</div>${aiPair(p.sounded, p.say || p.word)}${aiP(p.tip, r)}</li>`;
  const word = w => { const tr = aiSay(w.meaning, r); return `<li><div class="grow"><div class="ai-term"><b translate="no" lang="en">${esc(w.word)}</b>${w.level ? `<span class="badge" translate="no">${esc(w.level)}</span>` : ''}</div>${aiP(w.meaning, r)}</div>${sayBtn(w.word)}${teacher ? '' : aiSaveBtn(w.word, tr.text)}</li>`; };
  return `<article class="ai-card" ${teacher ? '' : 'tabindex="-1"'}><div class="ai-top">${teacher ? '' : aiLion()}${aiP(r.praise, r)}<div class="ai-total"><small>Ошибок</small><span>${before ? `<s>${aiCount(before)} → </s>` : ''}${n}</span><small>Общий балл: ${r.total}%</small></div></div>
    <section>${head('Оценка', '', r.level ? `<span class="badge" translate="no">${esc(r.level)}</span>` : '')}<div class="ai-crits">${Object.entries(AI_NAMES[voice ? 'speaking' : 'writing']).map(crit).join('')}</div>${voice ? '<p class="small muted mt">Произношение ИИ слышит неточно: эта оценка примерная.</p>' : ''}</section>
    <section>${head(voice ? (teacher ? 'Что сказал студент' : 'Что вы сказали') : teacher ? 'Текст студента' : 'Ваш текст')}${voice && teacher ? `<audio class="ai-sound" controls preload="none" ${mediaSrc(c.answer)}></audio>` : ''}<div class="ai-said" translate="no" lang="en">${aiMarked(voice ? r.said : c.answer, shown.map(m => m.wrong))}</div><p class="small muted mt-s">${voice ? (r.pace ? `${r.words} слов за ${r.seconds} с, ${r.pace} слов в минуту` : `${r.words} слов`) : essayCount(r, r.words)}</p></section>
    <section>${head('Ошибки и исправления')}${all.length ? `${!teacher && r.step === 1 ? '<p class="small muted mb">Сначала попробуйте исправить сами. Правильные варианты откроются при второй проверке.</p>' : ''}<ul class="ai-fix">${all.map(mistake).join('')}</ul>` : '<p class="ai-good">Ошибок не найдено.</p>'}</section>
    ${voice ? `<section>${head('Произношение', 'aiWave')}${sound.length ? `<ul class="ai-fix">${sound.map(aiSound).join('')}</ul>` : '<p class="ai-good">Явных ошибок в произношении не слышно.</p>'}</section>` : ''}
    ${r.useful.length ? `<section>${head('Полезные слова')}<ul class="ai-words">${r.useful.map(word).join('')}</ul></section>` : ''}
    ${tip.text ? `<section><div class="ai-advice">${head('Совет ИИ', 'aiTip')}${aiP(r.next, r)}</div></section>` : ''}
    ${(n || teacher) && r.improved ? `<section>${!teacher && r.step === 1 ? `<details class="ai-full" data-id="full-${esc(c.id)}"><summary>${voice ? 'Показать исправленный ответ' : 'Показать исправленный текст'}</summary>${full}</details>` : `${head(voice ? 'Исправленный ответ' : 'Исправленный текст')}${full}`}</section>` : ''}</article>`;
}

/* ---------- one check ---------- */
function aiWhy(error, voice) {
  const text = String(error?.message || error || '');
  const found = [[/nothing changed/i, 'Этот текст ИИ уже проверил. Сначала исправьте его, попытка не потрачена.'], [/too short/i, 'Напишите хотя бы одно предложение.'],
    [/no recording/i, 'Запись не найдена. Запишите ответ ещё раз.'],
    [/too long/i, 'Слишком длинный текст. Сократите его.'], [/no checks left/i, 'Проверки в этом уроке закончились. Отправьте эссе куратору.'],
    [/one check at a time/i, 'Предыдущая проверка ещё идёт. Подождите немного.'], [/already sent/i, 'Эссе уже отправлено куратору.'],
    [/check is off/i, 'Проверка с ИИ сейчас выключена.'], [/too many today/i, 'На сегодня проверки ИИ закончились. Отправьте эссе куратору или вернитесь завтра.'],
  ].find(([re]) => re.test(text));
  const said = voice && found && AI_VOICE[found[1]]; if (said) return said;
  return found ? found[1] : 'Не получилось проверить. Попытка не потрачена, попробуйте ещё раз.';
}
// The same messages when the answer is a recording.
const AI_VOICE = {
  'Этот текст ИИ уже проверил. Сначала исправьте его, попытка не потрачена.': 'Эту запись ИИ уже проверил. Запишите ответ заново, попытка не потрачена.',
  'Слишком длинный текст. Сократите его.': 'Слишком длинная запись. Запишите короче.',
  'Проверки в этом уроке закончились. Отправьте эссе куратору.': 'Проверки в этом уроке закончились. Отправьте ответ куратору.',
  'Эссе уже отправлено куратору.': 'Ответ уже отправлен куратору.',
  'На сегодня проверки ИИ закончились. Отправьте эссе куратору или вернитесь завтра.': 'На сегодня проверки ИИ закончились. Отправьте ответ куратору или вернитесь завтра.',
  'Здесь нет английского текста. Попытка не потрачена.': 'На записи не слышно английской речи. Попытка не потрачена.',
};
const AI_FAILED = { day: 'На сегодня проверки ИИ закончились. Отправьте эссе куратору или вернитесь завтра.', language: 'Здесь нет английского текста. Попытка не потрачена.',
  busy: 'ИИ сейчас перегружен. Попробуйте через минуту, попытка не потрачена.', minute: 'ИИ сейчас перегружен. Попробуйте через минуту, попытка не потрачена.' };
// Sends the text (once: the same id again only continues) and asks how it goes until the feedback is ready.
async function aiFollow(k, id, lid) {
  const { ctx, ex } = REG[k] || {}; if (!ctx) return;
  const run = AI.run[k] = { state: 'work' }, voice = aiVoice(ex), text = (voice ? DR[k]?.audio : DR[k]?.text) || ''; delete AI.error[k]; aiDraw(k);
  let s = null, done = false;
  for (let lost = 0; ;) {
    if (me()?.id !== ctx.who) break;
    try {
      s = !s || s.queued ? await Cloud.aiSend({ id, class: ctx.cid, lesson: lid, exercise: ex.id, text, lang: LANG }) : await Cloud.aiLook(id);
      lost = 0;
    } catch (error) {
      if (error.status >= 400 && error.status < 500 || ++lost > 5) { AI.error[k] = aiWhy(error, voice); break; }
      await new Promise(ok => setTimeout(ok, 1500 * lost)); continue;
    }
    if (s.state === 'done') { const box = AI.box[aiKey(ctx) + lid]; if (box?.checks && !box.checks.some(c => c.id === s.id)) box.checks.push(s); done = true; aiSent(k, text); break; }
    if (s.state === 'failed') { const why = AI_FAILED[s.error] || aiWhy(''); AI.error[k] = voice && AI_VOICE[why] || why; break; }
    if (run.state !== s.state || run.place !== s.place || run.wait !== s.wait) { Object.assign(run, { state: s.state, place: s.place, wait: s.wait }); aiDraw(k); }
    // In the queue: again when the place should be free, but at least every 8 s, so that the place is kept.
    await new Promise(ok => setTimeout(ok, s.queued ? Math.min(8, Math.max(1, s.wait)) * 1000 : 1500));
  }
  delete AI.run[k];
  if (done) aiRedraw(ctx, lid);   // the other essays of the lesson have one check less too
  aiDraw(k, done);
}
// The server has saved the checked answer as sent to the curator: the page shows it at once, the next sync brings the same.
function aiSent(k, text) {
  const { ctx, ex } = REG[k] || {}, A = S.answers[k]; if (!ctx || (A && !A.ai)) return;
  setA(k, ctx, { v: { [aiVoice(ex) ? 'audio' : 'text']: text }, review: true, ai: true, at: Date.now() });
  refreshEx(k); afterAnswer(ctx);
  if (!A) { aiTold(ctx, ex, lessonLoc(ex.id)?.lid); toast('Ответ отправлен куратору', 'ok'); }
}
// The bell of the curator and the admins rings only for the first answer of a task.
function aiTold(ctx, ex, lid) { if (lid) notify('staff', `${me().name} ответил(а) на «${ex.title || T[ex.type].label}»`, `#/t/view/${ctx.cid}/${lid}`); }
// The text has changed: the old message about it is out of date.
function aiTyped(k) { if (AI.error[k] && !AI.run[k]) { delete AI.error[k]; document.querySelector(`.ex[data-k="${CSS.escape(k)}"] .ai-err`)?.remove(); } }
/* Silence costs a request and an attempt of patience, so it is found here: at least 0.7 s of the recording must have sound.
   When the browser cannot read the recording, it is sent as it is. */
async function aiSilent(ref) {
  let ac;
  try {
    const bytes = await (await fetch(await Cloud.mediaUrl(ref))).arrayBuffer();
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const sound = await ac.decodeAudioData(bytes), data = sound.getChannelData(0), size = Math.round(sound.sampleRate / 20);
    let loud = 0;
    for (let i = 0; i + size <= data.length && loud < 14; i += size) { let sum = 0; for (let j = i; j < i + size; j++) sum += data[j] ** 2; if (Math.sqrt(sum / size) > .005) loud++; }
    return loud < 14;
  } catch { return false; } finally { ac?.close().catch(() => {}); }
}
const AIACT = {
  'ai-check': async el => {
    const k = kOf(el), lid = lessonLoc(REG[k]?.ex.id)?.lid; if (!lid || AI.run[k]) return;
    if (aiVoice(REG[k].ex)) {
      if (REC.k === k) { toast('Сначала остановите запись'); return; }
      if (recWaiting(k)) { toast('Запись ещё отправляется. Подождите немного.'); return; }
      const ref = DR[k]?.audio; if (!ref) { toast('Сначала запишите ответ'); return; }
      AI.run[k] = { state: 'work' }; delete AI.error[k]; aiDraw(k);
      const silent = await aiSilent(ref);
      delete AI.run[k];
      if (silent) { AI.error[k] = 'В записи почти не слышно голоса. Проверьте микрофон и запишите ещё раз, попытка не потрачена.'; aiDraw(k); return; }
      aiFollow(k, crypto.randomUUID(), lid); return;
    }
    if (!(DR[k]?.text || '').trim()) { toast('Сначала напишите эссе'); return; }
    draftsSave(true); aiFollow(k, crypto.randomUUID(), lid);
  },
  // Only this button is drawn again: the lesson around it stays as it is.
  'ai-save': el => { if (isStaff()) return; const { t, tr } = el.dataset; addWord(me().id, t, tr, currentLessonId()); el.outerHTML = aiSaveBtn(t, tr); },
  'ai-mark': async el => {
    const k = kOf(el), { ctx, ex } = REG[k], lid = lessonLoc(ex.id)?.lid, c = AI.box[aiKey(ctx) + lid]?.checks?.find(x => x.id === el.dataset.id), m = c?.result.mistakes[el.dataset.i];
    if (!m) return;
    el.disabled = true;
    try { await Cloud.aiMark(c.id, +el.dataset.i, !m.off); m.off = !m.off; aiDraw(k); } catch (error) { el.disabled = false; toast(cloudError(error), 'err'); }
  },
  'ai-class': el => { const c = cls_(el.dataset.c), ai = c.settings.ai || {}; const f = el.dataset.f; c.settings.ai = { level: 'A1', ...ai, [f]: !ai[f] }; save(); render(); },
  'ai-level': el => { const c = cls_(el.dataset.c); c.settings.ai = { ...c.settings.ai, level: el.dataset.v }; save(); render(); },
  'les-level': el => { const l = lessonOf(el.dataset.l), v = el.dataset.v; if (!l) return; if (v) l.level = v; else delete l.level; save(); render(); },
};

/* ---------- class settings: essays and voice answers apart, and the level they are compared with ---------- */
// Only the teachers on the server's list see the settings of the AI.
function aiMay() {
  if (!LL_CLOUD) return false;
  if (!AI.asked) { AI.asked = true; Cloud.aiAllowed().then(ok => { AI.allowed = ok === true; if (ok) render(); }).catch(() => {}); }
  return !!AI.allowed;
}
// The lesson editor: the level of this lesson. Without it the level of the class is used.
const aiLevels = (act, data, now, label) => `<div class="seg ai-levels" role="group" aria-label="${label}">${AI_LEVELS.map(l => `<button type="button" data-act="${act}" ${data} data-v="${l}" class="${now === l ? 'on' : ''}" aria-pressed="${now === l}">${l}</button>`).join('')}</div>`;
function aiLessonLevel(l) {
  if (!aiMay()) return '';
  return `<div class="card mb"><div class="b mb">Уровень урока</div><div class="row wrap gap-s">${aiLevels('les-level', `data-l="${esc(l.id)}"`, l.level, 'Уровень урока')}${l.level ? `<button class="btn sm ghost" type="button" data-act="les-level" data-l="${esc(l.id)}" data-v="">Как в группе</button>` : ''}</div><p class="hint mt-s">${l.level ? 'ИИ оценивает ответы по этому уровню и предлагает слова этого уровня и чуть выше.' : 'Уровень не выбран: ИИ берёт уровень группы.'}</p></div>`;
}
function aiClassCard(c) {
  if (!aiMay()) return '';
  const ai = c.settings.ai || {};
  const line = (f, title, text, cls = '') => `<div class="list-row ${cls}"><div class="grow"><div class="b">${title}</div><div class="meta">${text}</div></div>${sw(!!ai[f], 'ai-class', `data-c="${esc(c.id)}" data-f="${f}"`, title)}</div>`;
  return `<div class="card">${line('on', 'Проверка эссе с ИИ', 'Студент может сам проверить эссе: 3 проверки в уроке. Проверка сразу отправляет ответ куратору, каждая проверка видна под ответом.', 'mb')}
    ${line('voice', 'Проверка голосовых ответов с ИИ', 'Студент записывает ответ и сразу видит, что сказал и где ошибся: ещё 3 проверки в уроке. Запись слушает ИИ Google.')}
    ${ai.on || ai.voice ? `<div class="mt"><span class="label">Уровень группы</span>${aiLevels('ai-level', `data-c="${esc(c.id)}"`, ai.level, 'Уровень группы')}<p class="hint mt-s">Этот уровень ИИ берёт для уроков, у которых нет своего уровня. Уровень урока выбирается в редакторе урока.</p></div>` : ''}</div>`;
}
