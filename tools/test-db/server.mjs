// Test copy of the site: node tools/test-db/server.mjs  ->  http://127.0.0.1:8793
// Invented people and lessons, a database in memory: every start begins anew. The live database is never touched.
// Letters are not sent: the codes are on http://127.0.0.1:8793/__test together with the list of accounts.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { openDb, root } from './db.mjs'; import { seed, PASSWORD } from './seed.mjs';
import { makeHandler as deleteAccount } from '../../supabase/functions/delete-account/handler.mjs'; import { makeHandler as aiEssay } from '../../supabase/functions/ai-essay/handler.mjs'; import { makeHandler as letters } from '../../supabase/functions/letters/handler.mjs'; import { makeHandler as wordCard } from '../../supabase/functions/word-card/handler.mjs'; import { makeHandler as voiceCleanup } from '../../supabase/functions/voice-cleanup/handler.mjs';
const PORT = Number(process.env.PORT || 8793), HERE = `http://127.0.0.1:${PORT}`, LIVE = 'https://izquloyftswhpxkkdvoa.supabase.co';
const base = await openDb(), { db, as, call } = base;
const people = await seed(base);
const files = new Map(), sessions = new Map(), refresh = new Map(), codes = new Map(), mail = [];
const hash = p => crypto.createHash('sha256').update('test|' + p).digest('hex');
const SERVER_KEY = process.env.TEST_SERVICE_KEY || crypto.randomUUID();   // the test copy's own "secret key", new at every start (fixed only for tools/loadtest)
// A made-up AI (2026-12-19): the real ai-essay function runs, but «Gemini» is /__gemini on this server and answers a fixed review.
// Group grpA has the AI checks on, for the first admin's workspace.
await db.query(`insert into pilot_private.ai_teachers (teacher_id) select teacher_id from pilot_private.workspace_core`);
await db.query(`insert into pilot_private.ai_settings (id) select true where not exists (select 1 from pilot_private.ai_settings)`);
await db.query(`update pilot_private.workspace_core set content = jsonb_set(content, '{classes}', (select jsonb_agg(case when x->>'id' = 'grpA' then jsonb_set(x, '{settings,ai}', '{"on":true,"voice":true,"level":"A2"}') else x end) from jsonb_array_elements(content->'classes') x))`);
// «OpenAI» of the test copy: a few words have a real card, «kittens» is a form, «blorpt…» does not exist, any other word gets a made-up card.
await db.query('update pilot_private.word_settings set enabled = true');
const FAKE_WORDS = {
  selfie: ['селфи', 'селфи', 'A2', 'noun', ['She took a selfie in front of the mountains.', 'Ол таудың алдында селфи түсірді.', 'Она сделала селфи на фоне гор.'], ['self-portrait'], ['take a selfie', 'post a selfie']],
  binge: ['шектен тыс әуестену', 'переедание, запой (сериалов)', 'C1', 'noun', ['We watched the whole season in one weekend binge.', 'Біз бүкіл маусымды бір демалыста үзбей көріп шықтық.', 'Мы посмотрели весь сезон залпом за одни выходные.'], ['spree'], ['binge watching', 'weekend binge']],
};
function fakeOpenai(body) {
  const w = body.input, f = FAKE_WORDS[w], none = { kind: 'none', better: '', en: '', kz: '', ru: '', level: 'A1', pos: 'noun', example: { en: '', kz: '', ru: '' }, synonyms: [], collocations: [] };
  const card = /^blorpt/.test(w) ? none : w === 'kittens' ? { ...none, kind: 'form', better: 'kitten' }
    : { kind: 'word', better: '', en: w, kz: f?.[0] || `«${w}» аудармасы (сынақ)`, ru: f?.[1] || `перевод «${w}» (тест)`, level: f?.[2] || 'B2', pos: f?.[3] || 'noun',
      example: f ? { en: f[4][0], kz: f[4][1], ru: f[4][2] } : { en: `This is a made-up sentence with ${w}.`, kz: 'Бұл — ойдан шығарылған сөйлем.', ru: 'Это придуманное предложение.' }, synonyms: f?.[5] || [], collocations: f?.[6] || [`${w} example`] };
  return { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(card) }] }], usage: { input_tokens: 500, output_tokens: 200 } };
}
function fakeGemini(body) {
  const said = JSON.stringify(body).match(/\b(goes|has went|is go)\b/)?.[0];
  const say = t => ({ kk: t, ru: t, en: t }), crit = k => [k, { score: said ? 6 : 9, comment: say(`Проверка «${k}» в тестовой копии.`) }];
  const reply = { heard: true, transcript: 'I like English very much.', praise: say('Хорошо! Это ответ выдуманного ИИ тестовой копии.'),
    criteria: Object.fromEntries(['task', 'grammar', 'vocabulary', 'coherence', 'fluency'].map(crit)),
    mistakes: said ? [{ wrong: said, right: 'go', why: say('После I глагол без -s.'), hint: say('Посмотрите на глагол после I.') }] : [],
    words: [{ word: 'usually', level: 'A2', meaning: say('обычно') }], improved: 'I get up at seven and I go to work.', next: say('Попробуйте добавить время к каждому действию.') };
  return { candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 100 } };
}
const FUNCTIONS = { 'word-card': wordCard({ url: HERE, publicKey: 'test-key', secretKey: SERVER_KEY, ai: { provider: 'openai', key: 'test', url: `${HERE}/__openai` } }), 'voice-cleanup': voiceCleanup({ url: HERE, secretKey: SERVER_KEY }), 'ai-essay': aiEssay({ url: HERE, publicKey: 'test-key', secretKey: SERVER_KEY, geminiKey: 'test', gemini: `${HERE}/__gemini`, background: w => w.catch(e => console.error('ai', e)) }), 'delete-account': deleteAccount({ url: HERE, publicKey: 'test-key', secretKey: SERVER_KEY }), letters: letters({ url: HERE, secretKey: SERVER_KEY, mailKey: 'test', mailFrom: 'test@test.local', mailUrl: `${HERE}/__mail` }) };
// Old voice answers for the deletion after 3 months: student 4's course is long over, student 5 still studies, student 3 has no start date.
{
  const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, admin = { id: id(1), email: 'admin@test.local' };
  const wav = Buffer.alloc(44 + 16000); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 16000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(16000, 40);
  for (let i = 0; i < 16000; i++) wav[44 + i] = 128 + 40 * Math.sin(i / 3);
  const put = async (n, name, type = 'audio/wav') => { await db.query('insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3::text::jsonb)', ['answers', `${id(n)}/${name}`, JSON.stringify({ size: wav.length, mimetype: type })]); files.set(`answers/${id(n)}/${name}`, { data: wav, type, key: crypto.randomUUID() }); };
  for (const [n, start] of [[24, '2026-01-10'], [25, '2026-11-01'], [23, null]]) {
    await put(n, 'voice-one.wav'); await put(n, 'draft-one.wav'); await put(n, 'photo-one.jpg', 'image/jpeg');
    await call({ id: id(n), email: `student${n - 20}@test.local` }, 'prototype_submit', { p_class: 'grpA', p_lesson: 'les1', p_exercise: 'ex1_9', p_value: { audio: `storage:answers/${id(n)}/voice-one.wav` } });
    await call(admin, 'prototype_comment', { p_class: 'grpA', p_exercise: 'ex1_9', p_student: id(n), p_text: 'Хорошее произношение.', p_mark: 5 });
    if (start) await call(admin, 'prototype_term_save', { p_student: id(n), p_term: { start } });
  }
}
const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
const fail = (status, code, message) => Object.assign(new Error(message), { http: status, code });
const userBy = async (col, v) => (await db.query(`select * from auth.users where ${col} = $1`, [v])).rows[0];
const shown = u => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at, user_metadata: u.raw_user_meta_data, app_metadata: {}, identities: [{ id: u.id, provider: 'email' }], created_at: u.created_at });
function session(u, old) {
  const s = old || crypto.randomUUID(), now = Math.floor(Date.now() / 1000), exp = now + 36000;
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', session_id: s, iat: now, exp, n: crypto.randomUUID() })}.test`, r = crypto.randomUUID();
  sessions.set(token, { id: u.id, email: u.email, session: s }); refresh.set(r, { id: u.id, session: s });
  return { access_token: token, token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: r, user: shown(u) };
}
function letter(email, kind) { const code = String(crypto.randomInt(100000, 1000000)); codes.set(email, { code, kind }); mail.unshift({ email, kind, code, at: new Date().toLocaleTimeString('ru') }); }

async function auth(p, url, body, who) {
  const email = String(body?.email || '').trim().toLowerCase();
  if (p === 'token' && url.searchParams.get('grant_type') === 'refresh_token') {
    const r = refresh.get(body.refresh_token), u = r && await userBy('id', r.id);
    if (!u) throw fail(400, 'refresh_token_not_found', 'Invalid Refresh Token'); return session(u, r.session);
  }
  if (p === 'token') {
    const u = await userBy('email', email);
    if (!u || u.encrypted_password !== hash(body.password)) throw fail(400, 'invalid_credentials', 'Invalid login credentials');
    if (!u.email_confirmed_at) throw fail(400, 'email_not_confirmed', 'Email not confirmed'); return session(u);
  }
  if (p === 'signup') {
    const u = await userBy('email', email);
    if (u?.email_confirmed_at) return { ...shown(u), id: crypto.randomUUID(), identities: [] };
    if (String(body.password).length < 6) throw fail(422, 'weak_password', 'Password should be at least 6 characters');
    await db.query(`insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3::text::jsonb) on conflict (email) do update set encrypted_password = excluded.encrypted_password`, [email, hash(body.password), JSON.stringify(body.data || {})]);
    letter(email, 'регистрация'); return shown(await userBy('email', email));
  }
  if (p === 'resend') { letter(email, 'регистрация'); return {}; }
  if (p === 'recover') { if (await userBy('email', email)) letter(email, 'новый пароль'); return {}; }
  if (p === 'verify') {
    if (codes.get(email)?.code !== String(body.token)) throw fail(403, 'otp_expired', 'Token has expired or is invalid');
    codes.delete(email); await db.query('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where email = $1', [email]); return session(await userBy('email', email));
  }
  if (p === 'logout') return null;
  if (!who) throw fail(403, 'session_not_found', 'Session not found');
  if (body?.password) await db.query('update auth.users set encrypted_password = $2 where id = $1', [who.id, hash(body.password)]);
  if (body?.data) await db.query('update auth.users set raw_user_meta_data = raw_user_meta_data || $2::text::jsonb where id = $1', [who.id, JSON.stringify(body.data)]);
  return shown(await userBy('id', who.id));
}

const object = (tx, bucket, name) => tx.query('select id from storage.objects where bucket_id = $1 and name = $2', [bucket, name]);
async function storage(q, r, p, raw, who) {
  let m;
  if (who === 'service' && p === 'object/list/answers') {
    const { prefix, limit } = JSON.parse(raw), { rows } = await db.query('select name from storage.objects where bucket_id = $1 and name like $2 order by name limit $3', ['answers', prefix + '/%', limit]);
    return json(r, 200, rows.map(x => ({ name: x.name.slice(prefix.length + 1) })));
  }
  if (who === 'service' && p === 'object/answers' && q.method === 'DELETE') {
    const { prefixes } = JSON.parse(raw);
    for (const name of prefixes) { files.delete(`answers/${name}`); await db.query('delete from storage.objects where bucket_id = $1 and name = $2', ['answers', name]); }
    return json(r, 200, prefixes.map(name => ({ name })));
  }
  if ((m = p.match(/^object\/(?:public|signed)\/([a-z-]+)\/(.+)$/))) {
    const f = files.get(`${m[1]}/${m[2]}`), open = m[1] === 'lesson-media' || new URL(q.url, HERE).searchParams.get('token') === f?.key;
    if (!f || !open) throw fail(404, '404', 'Object not found');
    const range = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), from = range ? +range[1] : 0, to = range && range[2] ? +range[2] : f.data.length - 1;
    r.writeHead(range ? 206 : 200, { 'content-type': f.type, 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(range ? { 'content-range': `bytes ${from}-${to}/${f.data.length}` } : {}) });
    return r.end(f.data.subarray(from, to + 1));
  }
  if ((m = p.match(/^object\/sign\/([a-z-]+)\/(.+)$/)) && q.method === 'POST') {
    const { rows } = await as(who, tx => object(tx, m[1], m[2])), f = files.get(`${m[1]}/${m[2]}`);   // the live access rules decide
    if (!rows.length || !f) throw fail(400, '404', 'Object not found');
    return json(r, 200, { signedURL: `/object/signed/${m[1]}/${m[2]}?token=${f.key}` });
  }
  if ((m = p.match(/^object\/([a-z-]+)\/(.+)$/)) && ['POST', 'PUT'].includes(q.method)) {
    let data = raw, type = q.headers['content-type'] || '';
    if (type.startsWith('multipart/')) { const form = await new Response(raw, { headers: { 'content-type': type } }).formData(), blob = [...form.values()].find(v => typeof v !== 'string'); data = Buffer.from(await blob.arrayBuffer()); type = blob.type; }
    const { rows: [b] } = await db.query('select * from storage.buckets where id = $1', [m[1]]);
    if (!b.allowed_mime_types.some(t => t === type || t.endsWith('/*') && type.startsWith(t.slice(0, -1)))) throw fail(415, '415', `mime type ${type} is not supported`);
    if (data.length > b.file_size_limit) throw fail(413, '413', 'The object exceeded the maximum allowed size');
    try { await as(who, tx => tx.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [m[1], m[2]])); }
    catch (e) { throw fail(e.code === '23505' ? 409 : 403, e.code, e.message); }
    await db.query('update storage.objects set metadata = $3::text::jsonb where bucket_id = $1 and name = $2', [m[1], m[2], JSON.stringify({ size: data.length, mimetype: type })]);
    files.set(`${m[1]}/${m[2]}`, { data, type, key: crypto.randomUUID() }); return json(r, 200, { Id: crypto.randomUUID(), Key: `${m[1]}/${m[2]}` });
  }
  throw fail(404, '404', 'not in the test copy: ' + p);
}

const json = (r, status, v) => { r.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); r.end(v === null && status === 204 ? '' : JSON.stringify(v)); };
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const page = () => `<!doctype html><meta charset="utf-8"><title>Тестовая копия</title><body style="font:16px/1.5 system-ui;max-width:760px;margin:32px auto;padding:0 16px"><h1>Тестовая копия Level Line</h1>
  <p>Все люди выдуманы. После перезапуска всё начинается заново. Пароль у всех один: <b>${PASSWORD}</b></p><table cellpadding="6">${people.map(x => `<tr><td>${esc(x.role)}<td>${esc(x.name)}<td>${esc(x.email)}`).join('')}</table>
  <h2>Письма (на самом деле не отправляются)</h2>${mail.map(x => `<p>${x.at} · ${esc(x.email)} · ${esc(x.kind)}${x.code ? `: <b>${x.code}</b>` : `<br><span style="white-space:pre-wrap;color:#555">${esc(x.text)}</span>`}`).join('') || '<p>Пока нет.'}<p><a href="/">Открыть сайт</a>`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };
http.createServer(async (q, r) => {
  const url = new URL(q.url, HERE), p = decodeURIComponent(url.pathname);
  try {
    const parts = []; for await (const c of q) parts.push(c);
    const raw = Buffer.concat(parts), isJson = /json/.test(q.headers['content-type'] || ''), body = isJson && raw.length ? JSON.parse(raw) : null;
    const token = (q.headers.authorization || '').replace(/^Bearer /, ''), who = token === SERVER_KEY ? 'service' : sessions.get(token) || null;
    if (p === '/__mail') { mail.unshift({ email: body.to[0].email, kind: body.subject, text: body.textContent, code: '', at: new Date().toLocaleTimeString('ru') }); return json(r, 201, {}); }
    // Accounts made with the secret key, confirmed at once (tools/loadtest/prep.mjs makes the load-test students this way).
    if (p === '/auth/v1/admin/users' && q.method === 'POST') {
      if (who !== 'service') throw fail(403, 'not_admin', 'not allowed');
      const { rows: [u] } = await db.query(`insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3::text::jsonb) returning *`,
        [String(body.email).toLowerCase(), hash(body.password), JSON.stringify(body.user_metadata || {})]);
      return json(r, 200, shown(u));
    }
    if (p === '/__sql' && who === 'service' && q.method === 'POST') { await db.exec(raw.toString('utf8')); return json(r, 200, {}); }
    if (p.startsWith('/auth/v1/admin/users/') && q.method === 'DELETE') {
      if (who !== 'service') throw fail(403, 'not_admin', 'not allowed');
      const id = p.slice(21); await db.query('delete from auth.users where id = $1', [id]);
      for (const [t, s] of sessions) if (s.id === id) sessions.delete(t); for (const [t, s] of refresh) if (s.id === id) refresh.delete(t);
      return json(r, 200, {});
    }
    if (p.startsWith('/__gemini')) { await new Promise(ok => setTimeout(ok, 1500)); return json(r, 200, fakeGemini(body)); }
    if (p === '/__openai/v1/responses') { await new Promise(ok => setTimeout(ok, 2500)); return json(r, 200, fakeOpenai(body)); }
    if (p === '/__test') { r.writeHead(200, { 'content-type': TYPES['.html'] }); return r.end(page()); }
    if (p.startsWith('/auth/v1/')) { const out = await auth(p.slice(9), url, body, who); return json(r, out === null ? 204 : 200, out); }
    if (p.startsWith('/rest/v1/rpc/')) return json(r, 200, await call(who, p.slice(13), body || {}));
    if (p.startsWith('/storage/v1/')) return await storage(q, r, p.slice(12), raw, who);
    const fn = p.startsWith('/functions/v1/') && FUNCTIONS[p.slice(14)];
    if (fn) { const a = await fn(new Request(HERE + p, { method: q.method, headers: { authorization: q.headers.authorization || '' }, ...(raw.length ? { body: raw } : {}) })); return json(r, a.status, await a.json()); }
    if (p.startsWith('/functions/v1/')) throw fail(503, 'unexpected', 'ИИ в тестовой копии пока не подключён');
    const f = path.join(root, p === '/' ? 'index.html' : p);
    if (!path.resolve(f).startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    if (!/\.(html|js)$/.test(f)) return fs.createReadStream(f).pipe(r);
    // The live address never reaches the browser.
    r.end(fs.readFileSync(f, 'utf8').replaceAll(LIVE, `http://${q.headers.host}`).replace(/sb_publishable_\w+/g, 'test-key'));
  } catch (e) {
    if (!e.http && !/^[0-9A-Z]{5}$/.test(e.code || '')) console.error(p, e.message);
    const status = e.http || (e.code === '42501' ? 403 : e.code === 'PGRST202' ? 404 : 400);
    json(r, status, { code: e.code, error_code: e.code, message: e.message, msg: e.message, statusCode: String(status) });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Test copy on ${HERE} (accounts: ${HERE}/__test)`));
