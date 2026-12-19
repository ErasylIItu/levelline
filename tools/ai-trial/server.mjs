// A trial of AI feedback for Speaking and Writing. Works only on this computer, apart from the site:
//   node tools/ai-trial/server.mjs  ->  http://127.0.0.1:8792
// The Gemini key is read from tools/ai-trial/key.txt (not in git, never sent to the browser).
// No database and no student data: use it only with your own recordings and texts.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { schema, instructions, request, CRITERIA } from './prompt.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const PORT = +process.env.AI_TRIAL_PORT || 8792, MODEL = 'gemini-3.5-flash-lite', MAX_BODY = 12e6;
const API = process.env.AI_TRIAL_API || 'https://generativelanguage.googleapis.com';   // another address only for tests
const PRICE = { in: 0.30 / 1e6, out: 2.50 / 1e6 };   // paid tier, USD per token, December 2026
const FILES = { '/': [here, 'index.html'], '/app.js': [here, 'app.js'], '/trial.css': [here, 'trial.css'], '/styles.css': [root, 'styles.css'], '/level-line.svg': [root, 'level-line.svg'], '/lion.js': [root, 'prototype-r21/lion.js'] };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webp': 'image/webp' };

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const readKey = () => { if (process.env.AI_TRIAL_API) return 'test'; try { return fs.readFileSync(path.join(here, 'key.txt'), 'utf8').replace(/^﻿/, '').trim(); } catch { return ''; } };
const countWords = s => (s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);

async function body(q) {
  const parts = []; let size = 0;
  for await (const part of q) { size += part.length; if (size > MAX_BODY) throw new Fail(413, 'Запись слишком большая. Запишите ответ короче.'); parts.push(part); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new Fail(400, 'Запрос не читается.'); }
}

/* ---------- the queue ----------
   The free tier takes 15 requests a minute and 500 a day. One feedback is one request; when many press at once,
   the others wait their turn instead of getting an error. One place of 15 is kept free to be safe.
   Only when Google answers "overloaded" (503) the same request is sent once more. */
const PER_MINUTE = 14, WINDOW = +process.env.AI_TRIAL_WINDOW || 60000, PAUSE = 4000;
const JOBS = new Map(), LINE = [], SENT = [];
let wake = 0;
const slot = times => Math.max(Date.now(), times.length >= PER_MINUTE ? times[times.length - PER_MINUTE] + WINDOW : 0);
function enqueue(work) {
  if (LINE.length >= 100) throw new Fail(503, 'Сейчас слишком много проверок. Попробуйте через несколько минут.');
  const id = crypto.randomUUID();
  JOBS.set(id, { state: 'queue', work, sent: 0 }); LINE.push(id); pump();
  return { id };
}
function pump() {
  clearTimeout(wake);
  while (LINE.length) {
    const wait = slot(SENT) - Date.now();
    if (wait > 0) { wake = setTimeout(pump, wait + 20); return; }
    SENT.push(Date.now()); if (SENT.length > PER_MINUTE) SENT.shift();
    start(LINE.shift());
  }
}
async function start(id) {
  const j = JOBS.get(id); j.sent++; j.state = j.sent > 1 ? 'again' : 'work';
  try { j.result = await j.work(); j.state = 'done'; } catch (e) {
    if (e.busy && j.sent < 2) { j.state = 'again'; setTimeout(() => { LINE.unshift(id); pump(); }, PAUSE); return; }
    if (!(e instanceof Fail)) console.error(e);
    j.state = 'failed'; j.error = e instanceof Fail ? e.message : 'Ошибка на этом компьютере. Попробуйте ещё раз.';
  }
  j.work = null; setTimeout(() => JOBS.delete(id), 600000).unref();
}
function look(id) {
  const j = JOBS.get(id); if (!j) throw new Fail(404, 'Проверка не найдена. Нажмите «Проверить с ИИ» ещё раз, попытка не потрачена.');
  const { state, result, error } = j;
  if (state !== 'queue') return { state, result, error };
  const place = LINE.indexOf(id) + 1, times = [...SENT];
  let at = 0; for (let i = 0; i < place; i++) { at = slot(times); times.push(at); }
  return { state, place, wait: Math.max(1, Math.ceil((at - Date.now()) / 1000)) };
}

async function askGemini(key, payload) {
  let res;
  try {
    res = await fetch(`${API}/v1beta/models/${MODEL}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload), signal: AbortSignal.timeout(60000) });
  } catch (e) { throw new Fail(502, e.name === 'TimeoutError' ? 'Gemini не ответил за минуту. Попробуйте ещё раз.' : 'Нет связи с Gemini. Проверьте интернет.'); }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const detail = String(data.error?.message || '').slice(0, 300);
  console.error(`Gemini ${res.status}: ${detail}`);
  if (/api key|API_KEY/i.test(detail) || res.status === 401 || res.status === 403) throw new Fail(502, 'Gemini не принял ключ. Проверьте ключ в файле key.txt.');
  if (res.status === 429) throw new Fail(429, /PerDay/i.test(JSON.stringify(data.error?.details || '')) ? 'Дневной лимит Gemini закончился. Попытка не потрачена, попробуйте завтра.' : 'Минутный лимит Gemini исчерпан. Попытка не потрачена, попробуйте через минуту.');
  if (res.status === 404) throw new Fail(502, `Модель ${MODEL} недоступна для этого ключа.`);
  if (res.status >= 500) throw Object.assign(new Fail(502, 'Gemini сейчас перегружен. Ваш ответ остался на странице, попытка не потрачена. Попробуйте через пару минут.'), { busy: res.status === 503 });
  throw new Fail(502, `Gemini не принял запрос (${res.status}): ${detail}`);
}

// Checks the answer at once (a mistake in the form must not wait in the queue) and returns the work for the queue.
function prepare(input) {
  const kind = input.kind === 'speaking' ? 'speaking' : 'writing';
  const lang = ['kk', 'ru', 'en'].includes(input.lang) ? input.lang : 'kk';
  const level = /^(A1|A2|B1|B2|C1|C2)$/.test(input.level) ? input.level : 'A1';
  const step = Math.max(1, Math.min(3, parseInt(input.step) || 1));   // which check it is; on the site the database will count it
  const job = { kind, lang, level, step, task: clip(input.task, 1500), grammar: clip(input.grammar, 300), words: clip(input.words, 500),
    minWords: Math.max(0, parseInt(input.minWords) || 0), maxWords: Math.max(0, parseInt(input.maxWords) || 0) };
  if (!job.task) throw new Fail(400, 'Напишите задание.');
  const parts = [];
  if (kind === 'speaking') {
    const wav = Buffer.from(String(input.audio || ''), 'base64');
    if (wav.length < 45 || wav.toString('latin1', 0, 4) !== 'RIFF') throw new Fail(400, 'Сначала запишите ответ.');
    job.seconds = (wav.length - 44) / 32000;   // 16 kHz, mono, 16 bit: the page always sends this format
    if (job.seconds < 1.5) throw new Fail(400, 'Запись слишком короткая.');
    parts.push({ inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } });
  } else {
    job.text = clip(input.text, 8000); job.wordCount = countWords(job.text);
    if (job.wordCount < 3) throw new Fail(400, 'Напишите хотя бы одно предложение.');
  }
  parts.push({ text: request(job) });
  const key = readKey();
  if (!key) throw new Fail(409, 'Ключ Gemini ещё не добавлен в файл key.txt.');

  return () => run(job, key, parts);
}
async function run(job, key, parts) {
  const { kind, lang } = job, started = Date.now();
  const data = await askGemini(key, {
    systemInstruction: { parts: [{ text: instructions(job) }] },
    contents: [{ role: 'user', parts }],
    generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: schema(kind, lang) } }, thinkingConfig: { thinkingLevel: 'medium' }, maxOutputTokens: 8192 },
  });
  const raw = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  let r; try { r = JSON.parse(raw); } catch { throw new Fail(502, 'Gemini прислал неполный ответ. Попробуйте ещё раз, попытка не потрачена.'); }
  return tidy(r, job, data.usageMetadata || {}, (Date.now() - started) / 1000);
}

// A hint must not give the answer away: if it has an English word that only the corrected version has, a neutral hint is shown.
const NEUTRAL = { kk: 'Осы жерді тағы бір рет тексеріп, ережесін еске түсіріңіз.', ru: 'Проверьте это место ещё раз и вспомните правило.', en: 'Look at this place again and remember the rule.' };
function safeHint(m, lang) {
  const latin = s => s.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z]+(?:'[a-z]+)*/g) || [];
  const had = new Set(latin(m.wrong)), added = latin(m.right).filter(w => !had.has(w));
  // In an English hint "is" or "a" can be an ordinary word, so only words in quotes are compared.
  const said = new Set(latin(lang === 'en' ? (m.hint.match(/["“«][^"”»]+["”»]|(?<![a-z])['‘][^'’]+['’](?![a-z])/gi) || []).join(' ') : m.hint));
  return !m.hint || added.some(w => said.has(w)) ? NEUTRAL[lang] : m.hint;
}

// Nothing goes to the page unchecked: scores are kept within 0-10, the total is counted here,
// a "mistake" that is not in the student's answer is dropped, and so is a word that sounded right.
function tidy(r, job, usage, took) {
  if (r.heard === false) return { heard: false };
  const keys = CRITERIA[job.kind], criteria = {};
  for (const k of keys) {
    const score = Number(r.criteria?.[k]?.score);
    if (!Number.isFinite(score)) throw new Fail(502, 'Gemini прислал неполные баллы. Попробуйте ещё раз, попытка не потрачена.');
    criteria[k] = { score: Math.max(0, Math.min(10, Math.round(score))), comment: clip(r.criteria[k].comment, 400) };
  }
  const answer = job.kind === 'speaking' ? clip(r.transcript, 8000) : job.text;
  const plain = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
  const all = (Array.isArray(r.mistakes) ? r.mistakes : []).map(m => ({ wrong: clip(m.wrong, 300), right: clip(m.right, 300), why: clip(m.why, 400), hint: clip(m.hint, 400) })).filter(m => m.wrong && m.right && m.wrong !== m.right);
  const real = all.filter(m => plain(m.wrong) ? ` ${plain(answer)} `.includes(` ${plain(m.wrong)} `) : answer.includes(m.wrong));
  // "She have -> She has" next to "She have 18 years old -> She is 18 years old" is one mistake: the longer entry stays.
  const once = w => ` ${plain(answer)} `.split(` ${w} `).length === 2;
  const found = real.filter((m, i) => { const w = plain(m.wrong); return !w || !real.some((x, j) => { const y = plain(x.wrong); return j !== i && (y === w ? j < i : ` ${y} `.includes(` ${w} `)) && once(w); }); });
  // 1st check: where and a hint. 2nd: the corrections. 3rd: the whole corrected text too. What is hidden is not sent at all.
  const mistakes = found.map(m => job.step === 1 ? { wrong: m.wrong, hint: safeHint(m, job.lang) } : { wrong: m.wrong, right: m.right, why: m.why });
  const words = countWords(answer), out = (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0);
  return { heard: true, step: job.step, kind: job.kind, level: job.level, lang: job.lang, answer, words, minWords: job.minWords, maxWords: job.maxWords,
    seconds: job.seconds, pace: job.seconds ? Math.round(words / job.seconds * 60) : 0,
    criteria, total: Math.round(keys.reduce((s, k) => s + criteria[k].score, 0) / keys.length * 10),
    praise: clip(r.praise, 600), mistakes,
    pronunciation: (Array.isArray(r.pronunciation) ? r.pronunciation : []).filter(p => plain(clip(p.word, 60)) !== plain(clip(p.sounded, 60))).slice(0, 4).map(p => ({ word: clip(p.word, 60), sounded: clip(p.sounded, 60), ipa: clip(p.ipa, 80).replace(/^[/[]|[/\]]$/g, ''), tip: clip(p.tip, 400) })),
    useful: (Array.isArray(r.words) ? r.words : []).slice(0, 4).map(w => ({ word: clip(w.word, 80), meaning: clip(w.meaning, 160) })),
    improved: job.step === 3 ? clip(r.improved, 8000) : '', next: clip(r.next, 600),
    info: { took: Math.round(took * 10) / 10, dropped: all.length - real.length, usd: (usage.promptTokenCount || 0) * PRICE.in + out * PRICE.out } };
}

http.createServer(async (q, r) => {
  const json = (status, value) => { r.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); r.end(JSON.stringify(value)); };
  const own = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
  // Other sites open in the same browser must not be able to spend the key.
  if (!own.includes(q.headers.host) || (q.headers.origin && !own.some(h => q.headers.origin === `http://${h}`))) return json(403, { error: 'Нет доступа.' });
  const p = new URL(q.url, 'http://x').pathname;
  try {
    if (p === '/api/status') return json(200, { key: !!readKey(), model: MODEL });
    if (p === '/api/check') {
      if (q.method !== 'POST' || !String(q.headers['content-type']).startsWith('application/json')) throw new Fail(405, 'Неверный запрос.');
      return json(200, enqueue(prepare(await body(q))));
    }
    if (p === '/api/job') return json(200, look(new URL(q.url, 'http://x').searchParams.get('id')));
    const file = FILES[p] ? path.join(...FILES[p]) : /^\/(fonts\/[\w-]+\.ttf|media\/ui\/lion\/[\w-]+\.webp)$/.test(p) ? path.join(root, p) : '';
    if (!file || !fs.existsSync(file)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(r);
  } catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    json(e.status || 500, { error: e instanceof Fail ? e.message : 'Ошибка на этом компьютере. Попробуйте ещё раз.' });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`AI trial on http://127.0.0.1:${PORT} (key: ${readKey() ? 'found' : 'not added yet'})`));
