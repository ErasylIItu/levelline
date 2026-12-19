'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TRIES = 3;

const FB = {
  kk: { fluency: 'Еркін сөйлеу', pronunciation: 'Айтылым', grammar: 'Грамматика', vocabulary: 'Сөздік қор', task: 'Тапсырманың орындалуы', coherence: 'Ойдың байланысы', total: 'Жалпы балл', scores: 'Бағалау', said: 'Сіз айтқан мәтін', wrote: 'Сіздің мәтініңіз', fix: 'Қателер мен түзетулер', none: 'Қате табылмады.', sound: 'Айтылымға назар аударыңыз', words: 'Пайдалы сөздер', next: 'Келесі қадам', better: 'Түзетілген нұсқа', locked: 'Алдымен қателерді өзіңіз түзетіп көріңіз. Түзетілген нұсқа үшінші тексеруден кейін ашылады.', count: (n, r) => `${n} сөз${r.maxWords ? `, керегі ${r.minWords}–${r.maxWords}` : ''}`, pace: (r) => `${r.words} сөз, ${Math.round(r.seconds)} с, минутына ${r.pace} сөз` },
  ru: { fluency: 'Беглость', pronunciation: 'Произношение', grammar: 'Грамматика', vocabulary: 'Словарный запас', task: 'Выполнение задания', coherence: 'Связность', total: 'Общий балл', scores: 'Оценка', said: 'Что вы сказали', wrote: 'Ваш текст', fix: 'Ошибки и исправления', none: 'Ошибок не найдено.', sound: 'Обратите внимание на произношение', words: 'Полезные слова', next: 'Следующий шаг', better: 'Исправленный вариант', locked: 'Сначала попробуйте исправить ошибки сами. Исправленный вариант откроется после третьей проверки.', count: (n, r) => `Слов: ${n}${r.maxWords ? `, нужно ${r.minWords}–${r.maxWords}` : ''}`, pace: (r) => `Слов: ${r.words}, ${Math.round(r.seconds)} с, ${r.pace} слов в минуту` },
  en: { fluency: 'Fluency', pronunciation: 'Pronunciation', grammar: 'Grammar', vocabulary: 'Vocabulary', task: 'Task achievement', coherence: 'Coherence', total: 'Overall', scores: 'Scores', said: 'What you said', wrote: 'Your text', fix: 'Mistakes and corrections', none: 'No mistakes found.', sound: 'Work on pronunciation', words: 'Useful words', next: 'Next step', better: 'Corrected version', locked: 'Try to correct the mistakes yourself first. The corrected version opens after the third check.', count: (n, r) => `${n} words${r.maxWords ? `, target ${r.minWords}–${r.maxWords}` : ''}`, pace: (r) => `${r.words} words, ${Math.round(r.seconds)} s, ${r.pace} words per minute` },
};

Object.assign(FB.kk, { amount: 'Қате саны', first: 'Алдымен өзіңіз түзетіп көріңіз. Дұрыс нұсқалар екінші тексеруде ашылады.', locked: 'Түзетілген толық мәтін үшінші тексеруден кейін ашылады.' });
Object.assign(FB.ru, { amount: 'Ошибок', first: 'Сначала попробуйте исправить сами. Правильные варианты откроются при второй проверке.', locked: 'Весь исправленный текст откроется после третьей проверки.' });
Object.assign(FB.en, { amount: 'Mistakes', first: 'Try to correct them yourself first. The right versions open at the second check.', locked: 'The whole corrected text opens after the third check.' });

const A = {
  kind: 'speaking', lang: 'kk', busy: false, key: true,
  speaking: { level: 'A1', task: 'Describe your daily routine.', grammar: 'Present Simple', words: 'wake up, usually, after school, then', limit: 60, done: [], error: '', url: '', blob: null },
  writing: { level: 'A1', task: 'Write about your best friend.', grammar: 'to be, Present Simple', words: 'kind, funny, friendly, helpful', minWords: 30, maxWords: 50, done: [], error: '', text: '' },
};
const REC = { mr: null, t: 0, timer: 0, ac: null, raf: 0, levels: [] };
const BARS = 48, SOUND = new Audio(), PLAY = { peaks: null, length: 0, raf: 0 };
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const bars = levels => `<span class="wave-bars" aria-hidden="true">${Array.from({ length: BARS }, (_, i) => `<i style="transform:scaleY(${Math.max(.08, levels?.[i] || 0).toFixed(3)})"></i>`).join('')}</span>`;
const ICON = {
  play: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
};
const now = () => A[A.kind];
const wordsIn = s => (s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;

function settings() {
  const s = now(), input = (name, label, cls = '') => `<label class="${cls}"><span class="label">${label}</span><input class="input" name="${name}" value="${esc(s[name])}"></label>`;
  const number = (name, label, max) => `<label><span class="label">${label}</span><input class="input" type="number" min="0" max="${max}" name="${name}" value="${s[name]}"></label>`;
  const pick = (name, label, options, value) => `<label><span class="label">${label}</span><select class="input" name="${name}">${options.map(([v, l]) => `<option value="${v}" ${String(value) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  $('#set').innerHTML = `<label class="wide"><span class="label">Задание</span><textarea class="input" name="task" rows="2">${esc(s.task)}</textarea></label>
    ${pick('level', 'Уровень', ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(x => [x, x]), s.level)}${pick('lang', 'Язык фидбека', [['kk', 'Казахский'], ['ru', 'Русский'], ['en', 'Английский']], A.lang)}
    ${input('grammar', 'Грамматика урока')}${input('words', 'Слова урока')}
    ${A.kind === 'speaking' ? pick('limit', 'Лимит записи', [[30, '30 секунд'], [60, '1 минута'], [120, '2 минуты']], s.limit) : number('minWords', 'Слов от', 1000) + number('maxWords', 'Слов до', 2000)}`;
}

function task() {
  const s = now(), left = TRIES - s.done.length, speaking = A.kind === 'speaking', rec = REC.mr;
  const answer = !speaking ? `<textarea class="input answer" data-answer rows="7" aria-label="Ваш ответ" placeholder="Ваш ответ…" ${A.busy ? 'disabled' : ''}>${esc(s.text)}</textarea><div class="hint" data-count>${wordsIn(s.text)} слов, нужно ${s.minWords}–${s.maxWords}</div>`
    : `<div class="rec">${rec ? `<span class="rec-dot"></span><span class="wave is-live" id="live">${bars(REC.levels)}</span><span class="wave-time"><span id="rec-t">${clock(REC.t)}</span> / ${clock(s.limit)}</span><button class="btn danger" type="button" data-do="stop">Остановить</button>`
      : `${s.url ? `<button class="wave-play" type="button" data-do="play" aria-label="${SOUND.paused ? 'Слушать' : 'Пауза'}">${SOUND.paused ? ICON.play : ICON.pause}</button><span class="wave" id="wave">${bars(PLAY.peaks)}<input type="range" min="0" max="${PLAY.length || 1}" step="0.1" value="0" data-seek aria-label="Перемотать запись"></span><span class="wave-time" id="wave-t"></span>` : '<span class="grow muted">Нажмите «Записать» и ответьте вслух.</span>'}<button class="btn" type="button" data-do="record" ${A.busy ? 'disabled' : ''}>${s.url ? 'Перезаписать' : 'Записать'}</button>`}</div>
      <label class="hint" style="cursor:pointer;display:inline-block;text-decoration:underline">или выберите готовый аудиофайл<input class="sr" type="file" accept="audio/*" data-file ${A.busy || rec ? 'disabled' : ''}></label>`;
  $('#task').innerHTML = `<div class="task-head"><h1>${speaking ? 'Speaking' : 'Writing'}</h1><span class="badge brand">${esc(s.level)}</span></div><p class="task-text">${esc(s.task)}</p>${answer}
    <div class="actions"><button class="btn primary" type="button" data-do="check" ${A.busy || rec || !left || (speaking && !s.blob) ? 'disabled' : ''}>Проверить с ИИ</button><span class="left">${left ? `Осталось проверок: ${left} из ${TRIES}` : 'Проверки закончились.'}</span>${s.done.length && !A.busy ? '<button class="btn ghost" type="button" data-do="reset">Начать заново</button>' : ''}</div>
    ${s.error ? `<div class="err" role="alert">${esc(s.error)}</div>` : ''}`;
  playShow();
}

// The student's own words with the mistakes marked; every fragment is escaped, marks are added only by this code.
function marked(text, mistakes) {
  const spots = [], low = text.toLowerCase();
  for (const m of mistakes) {
    const w = m.wrong.toLowerCase(); let i = low.indexOf(w);
    while (i >= 0 && spots.some(([a, b]) => i < b && i + w.length > a)) i = low.indexOf(w, i + 1);
    if (i >= 0) spots.push([i, i + w.length]);
  }
  spots.sort((a, b) => a[0] - b[0]);
  let out = '', at = 0;
  for (const [a, b] of spots) { out += esc(text.slice(at, a)) + `<mark>${esc(text.slice(a, b))}</mark>`; at = b; }
  return out + esc(text.slice(at));
}

const lionFace = () => `<span class="lion-mini ai-lion" aria-hidden="true">${lionHead('ai')}</span>`;
function result(focus) {
  const s = now(), box = $('#result');
  if (A.busy) { box.innerHTML = `<div class="card wait">${lionFace()}<div><div class="b" id="wait-a">Проверяю ответ…</div><div class="muted" id="wait-b">Обычно это занимает несколько секунд.</div></div></div>`; return; }
  const r = s.done.at(-1); if (!r) { box.innerHTML = ''; return; }
  const L = FB[r.lang], before = s.done.at(-2), speaking = r.kind === 'speaking';
  box.innerHTML = `<article class="card fb" lang="${r.lang}"><div class="fb-top">${lionFace()}<p>${esc(r.praise)}</p><div class="fb-total"><small>${L.amount}</small>${before ? `<s>${before.mistakes.length} → </s>` : ''}${r.mistakes.length}<small class="fb-sum">${L.total}: ${r.total}%</small></div></div>
    <section><h2>${L.scores}</h2>${Object.entries(r.criteria).map(([k, c]) => `<div class="crit"><b>${L[k]}</b><span class="bar"><i style="width:${c.score * 10}%"></i></span><span class="pts">${before ? `<s>${before.criteria[k].score} → </s>` : ''}${c.score}/10</span><p>${esc(c.comment)}</p></div>`).join('')}</section>
    <section><h2>${speaking ? L.said : L.wrote}</h2><div class="said" lang="en">${marked(r.answer, r.mistakes)}</div><p class="meta">${speaking ? L.pace(r) : L.count(r.words, r)}</p></section>
    <section><h2>${L.fix}</h2>${r.mistakes.length ? `${r.step === 1 ? `<p class="locked mb">${L.first}</p>` : ''}<ul class="fix">${r.mistakes.map(m => m.right ? `<li><div class="pair"><span class="no" lang="en">${esc(m.wrong)}</span> → <span class="yes" lang="en">${esc(m.right)}</span></div><p>${esc(m.why)}</p></li>` : `<li><div class="pair"><span class="spot" lang="en">${esc(m.wrong)}</span></div><p>${esc(m.hint)}</p></li>`).join('')}</ul>` : `<p>${L.none}</p>`}</section>
    ${r.pronunciation.length ? `<section><h2>${L.sound}</h2><ul class="fix">${r.pronunciation.map(p => `<li><div class="pair"><b lang="en">${esc(p.word)}</b><span class="ipa">/${esc(p.ipa)}/</span></div><p>${esc(p.tip)}</p></li>`).join('')}</ul></section>` : ''}
    ${r.useful.length ? `<section><h2>${L.words}</h2><dl class="words">${r.useful.map(w => `<div><dt lang="en">${esc(w.word)}</dt><dd>${esc(w.meaning)}</dd></div>`).join('')}</dl></section>` : ''}
    <section><h2>${L.next}</h2><p>${esc(r.next)}</p></section>
    ${r.mistakes.length ? `<section><h2>${L.better}</h2>${r.improved ? `<div class="better" lang="en">${esc(r.improved)}</div>` : `<p class="locked">${L.locked}</p>`}</section>` : ''}</article>
    <p class="info mt-s">Для вас, ученик этого не увидит: проверка заняла ${r.info.took} с, на платном тарифе стоила бы ${(r.info.usd * 100).toFixed(2)} цента.${r.info.dropped ? ` Отброшено выдуманных ошибок: ${r.info.dropped}.` : ''}</p>`;
  if (focus) { box.focus({ preventScroll: true }); box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }
}
function draw(focus) { $$('[data-kind]').forEach(b => { const on = b.dataset.kind === A.kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.disabled = A.busy || !!REC.mr; }); task(); result(focus); }

/* ---------- voice ---------- */
async function record() {
  const s = now(); s.error = ''; SOUND.pause();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { s.error = 'Нет доступа к микрофону. Разрешите его в браузере.'; return draw(); }
  const parts = [], mr = new MediaRecorder(stream);
  mr.ondataavailable = e => parts.push(e.data);
  mr.onstop = () => { clearInterval(REC.timer); waveStop(); stream.getTracks().forEach(t => t.stop()); REC.mr = null; keep(new Blob(parts, { type: mr.mimeType })); };
  REC.mr = mr; REC.t = 0; REC.levels = Array(BARS).fill(0); mr.start(); draw(); waveLive(stream);
  REC.timer = setInterval(() => { REC.t++; const el = $('#rec-t'); if (el) el.textContent = clock(REC.t); if (REC.t >= s.limit) stop(); }, 1000);
}
const stop = () => { if (REC.mr?.state === 'recording') REC.mr.stop(); };
// While recording, the wave follows the voice: new sound comes in on the right, silence stays a thin line.
function waveLive(stream) {
  const ac = REC.ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 2048;
  ac.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize); let last = 0;
  const step = t => {
    REC.raf = requestAnimationFrame(step);
    if (t - last < 70) return; last = t;
    an.getFloatTimeDomainData(buf);
    let sum = 0; for (const x of buf) sum += x * x;
    REC.levels.push(Math.min(1, Math.pow(Math.sqrt(sum / buf.length) * 5, .7))); REC.levels.shift();
    $$('#live i').forEach((b, i) => { b.style.transform = `scaleY(${Math.max(.08, REC.levels[i])})`; });
  };
  REC.raf = requestAnimationFrame(step);
}
function waveStop() { cancelAnimationFrame(REC.raf); REC.ac?.close(); REC.ac = null; }
async function keep(blob) {
  const s = A.speaking; if (s.url) URL.revokeObjectURL(s.url);
  s.blob = blob; s.url = URL.createObjectURL(blob); s.error = '';
  SOUND.src = s.url; Object.assign(PLAY, { peaks: null, length: 0 }); draw();
  const ac = new AudioContext();
  try {
    const sound = await ac.decodeAudioData(await blob.arrayBuffer()); if (s.blob !== blob) return;
    const data = sound.getChannelData(0), size = Math.max(1, Math.floor(data.length / BARS));
    const loud = Array.from({ length: BARS }, (_, i) => { let sum = 0; for (let j = i * size; j < (i + 1) * size; j++) sum += (data[j] || 0) ** 2; return Math.sqrt(sum / size); });
    const top = Math.max(...loud, .01);   // a quiet recording still shows a clear wave
    Object.assign(PLAY, { peaks: loud.map(x => Math.pow(x / top, .7)), length: sound.duration });
  } catch { if (s.blob === blob) { s.error = 'Этот аудиофайл не открывается.'; s.blob = null; } } finally { ac.close(); }
  draw();
}
// The played part of the wave is bright, the rest is pale.
function playShow() {
  const w = $('#wave'); if (!w) return;
  const at = Math.min(SOUND.currentTime, PLAY.length), part = PLAY.length ? at / PLAY.length : 0;
  $$('i', w).forEach((b, i) => b.classList.toggle('on', (i + .5) / BARS <= part));
  const seek = $('input', w); seek.value = at; seek.setAttribute('aria-valuetext', clock(at));
  $('#wave-t').textContent = `${clock(at)} / ${clock(PLAY.length)}`;
}
function playTick() { playShow(); cancelAnimationFrame(PLAY.raf); if (!SOUND.paused) PLAY.raf = requestAnimationFrame(playTick); }
for (const ev of ['play', 'pause', 'ended', 'seeked']) SOUND.addEventListener(ev, () => {
  if (ev === 'ended') SOUND.currentTime = 0;
  const b = $('.wave-play'); if (b) { b.innerHTML = SOUND.paused ? ICON.play : ICON.pause; b.setAttribute('aria-label', SOUND.paused ? 'Слушать' : 'Пауза'); }
  playTick();
});
const play = () => { if (SOUND.paused) SOUND.play().catch(() => {}); else SOUND.pause(); };
// Every phone records its own format, so the page always sends the same one: WAV, 16 kHz, one channel.
async function toWav(blob, limit) {
  const ac = new AudioContext(); let sound;
  try { sound = await ac.decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error('Этот аудиофайл не открывается.'); } finally { ac.close(); }
  if (sound.duration > limit + 3) throw new Error(`Запись длиннее лимита: ${Math.round(sound.duration)} с вместо ${limit} с.`);
  const off = new OfflineAudioContext(1, Math.ceil(sound.duration * 16000), 16000), src = off.createBufferSource();
  src.buffer = sound; src.connect(off.destination); src.start();
  const data = (await off.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(44 + data.length * 2));
  // Silence is found here, so it never costs a request: at least 0.7 s of the recording must have some sound.
  let loud = 0;
  for (let i = 0; i + 800 <= data.length; i += 800) { let sum = 0; for (let j = i; j < i + 800; j++) sum += data[j] ** 2; if (Math.sqrt(sum / 800) > .005) loud++; }
  if (loud < 14) throw new Error('В записи почти не слышно голоса. Проверьте микрофон и запишите ещё раз, попытка не потрачена.');
  const put = (at, t) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, data.length * 2, true);
  data.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.readAsDataURL(new Blob([v])); });
}

/* ---------- the check ---------- */
// What was checked last time: the same answer is not sent again.
const answerKey = s => JSON.stringify([A.lang, s.level, s.task, s.grammar, s.words, s.minWords, s.maxWords, s.text?.trim().replace(/\s+/g, ' ')]);
const pause = ms => new Promise(ok => setTimeout(ok, ms));
async function ask(url, options) {
  const res = await fetch(url, options), r = await res.json();
  if (!res.ok) throw new Error(r.error);
  return r;
}
// The server keeps a queue: the page asks once a second how it goes. Asking does not cost a Gemini request.
async function follow(id) {
  for (let lost = 0; ;) {
    let j; try { j = await ask('/api/job?id=' + id); lost = 0; } catch (e) { if (!(e instanceof TypeError) || ++lost > 4) throw e; }
    if (j?.state === 'done') return j.result;
    if (j?.state === 'failed') throw new Error(j.error);
    if (j) waitText(...(j.state === 'queue' ? [`Вы в очереди: ${j.place}`, `Подождите примерно ${j.wait} с. Страницу не закрывайте.`]
      : j.state === 'again' ? ['Gemini перегружен, пробую ещё раз…', 'Ничего нажимать не нужно.'] : ['Проверяю ответ…', 'Обычно это занимает несколько секунд.']));
    await pause(1000);
  }
}
function waitText(a, b) { for (const [id, t] of [['#wait-a', a], ['#wait-b', b]]) { const el = $(id); if (el && el.textContent !== t) el.textContent = t; } }
async function check() {
  if (A.busy) return;
  const s = now(), key = answerKey(s), same = s.sent && s.sent.key === key && s.sent.blob === s.blob;
  if (same) { s.error = A.kind === 'speaking' ? 'Эту запись ИИ уже проверил. Запишите ответ заново, попытка не потрачена.' : 'Этот текст ИИ уже проверил. Сначала исправьте его, попытка не потрачена.'; return task(); }
  s.error = ''; A.busy = true; draw();
  let good = false;
  try {
    const { level, task, grammar, words, minWords, maxWords, text } = s;
    const body = { kind: A.kind, lang: A.lang, level, task, grammar, words, minWords, maxWords, text, step: s.done.length + 1 };
    if (A.kind === 'speaking') body.audio = await toWav(s.blob, +s.limit);
    const { id } = await ask('/api/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const r = await follow(id);
    s.sent = { key, blob: s.blob };
    if (!r.heard) throw new Error(A.kind === 'speaking' ? 'На записи не слышно английской речи. Запишите ещё раз, попытка не потрачена.' : 'Здесь нет английского текста. Попытка не потрачена.');
    s.done.push(r); good = true;   // only a finished check costs an attempt
  } catch (e) { s.error = e instanceof TypeError ? 'Нет связи с сервером пробы. Ответ не потерян, попробуйте ещё раз.' : e.message; }
  A.busy = false; draw(good); status();
}
async function status() {
  try { A.key = (await (await fetch('/api/status')).json()).key; } catch { return; }
  $('#key-note').innerHTML = A.key ? '' : '<div class="key-note"><b>Ключ Gemini ещё не добавлен.</b> Вставьте его в файл <b>tools/ai-trial/key.txt</b> и сохраните. Перезапускать ничего не нужно.</div>';
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-kind],[data-do]'); if (!b || b.disabled) return;
  if (b.dataset.kind) { SOUND.pause(); A.kind = b.dataset.kind; settings(); return draw(); }
  ({ record, stop, play, check, reset: () => { Object.assign(now(), { done: [], error: '', sent: null }); draw(); } })[b.dataset.do]();
});
document.addEventListener('input', e => {
  const t = e.target, s = now();
  if (t.dataset.seek != null) { SOUND.currentTime = +t.value; playShow(); }
  else if (t.dataset.answer != null) { s.text = t.value; s.error = ''; $('#task .err')?.remove(); $('[data-count]').textContent = `${wordsIn(s.text)} слов, нужно ${s.minWords}–${s.maxWords}`; }
  else if (t.name === 'lang') A.lang = t.value;
  else if (t.form?.id === 'set') { s[t.name] = t.value; if (!REC.mr && !A.busy) task(); }
});
document.addEventListener('change', e => { if (e.target.dataset.file != null && e.target.files[0]) keep(e.target.files[0]); });
document.addEventListener('submit', e => e.preventDefault());
window.addEventListener('focus', status);
function start() { settings(); draw(); status(); }
