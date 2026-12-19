// Test stand: the real page + the real function + the migration in a memory database. Gemini is made up unless REAL=1.
// http://127.0.0.1:8793/?u=S1 (student), ?u=T (teacher)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { open, call, T, S1, S2 } from './db.mjs';
import { makeHandler } from 'file:///C:/Users/erasy/Desktop/%D0%BF%D1%80%D0%BE%D1%82%D0%BE%D1%82%D0%B8%D0%BF%20cloud/supabase/functions/ai-essay/handler.mjs';
const root = 'C:/Users/erasy/Desktop/прототип cloud', PORT = +process.env.PORT || 8793, db = await open(), SECRET = 'sb_secret_test';
let mode = 'ok', asked = 0, slow = 1500;
const lesson = { id: 'l1', title: 'To be', sections: [{ id: 's1', title: 'Writing', ex: [
  { id: 'e1', type: 'essay', title: 'My best friend', data: { prompt: 'Write about your best friend.', minWords: 30, maxWords: 50, focus: 'to be, Present Simple; kind, friendly' } },
  { id: 'e4', type: 'essay', title: 'My day', data: { prompt: 'Write 3 sentences about your day.' } },
  { id: 'e3', type: 'voice', title: 'My family', data: { prompt: 'Talk about your family.', limit: 30 } },
  { id: 'e2', type: 'essay', title: 'No AI here', data: { prompt: 'Write about summer.', noAi: true } }] }] };
await db.query('update pilot_private.workspace_lessons set public = $1', [lesson]);
const classes = [{ id: 'c1', teacherId: T, type: 'group', title: 'A1 evening', color: '#7028C8', created: 1, lessons: [{ id: 'l1', open: true, mode: 'open' }], settings: { hideAnswers: false, ai: { on: true, voice: true, level: 'A1' } } }];
const answers = {}, comments = {};
// The made-up reply has every explanation in three languages, like the real one.
const tri = (v, key) => ['comment', 'praise', 'hint', 'why', 'tip', 'meaning', 'next'].includes(key) && typeof v === 'string' ? { kk: v, ru: 'RU ' + v, en: 'EN ' + v }
  : Array.isArray(v) ? v.map(x => tri(x)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tri(x, k)])) : v;
const fake = job => tri(fake1(job));
const fake1 = job => { if (job.contents[0].parts[1]) { const s = job.contents[0].parts[1].inlineData, c = (score, comment) => ({ score, comment }); console.log('audio', s.mimeType, s.data.length); return { heard: true, transcript: 'My family is big. I has two brother and one sister. I think they is kind.', criteria: { fluency: c(7, 'Сөйлеу қарқыны жақсы.'), grammar: c(5, 'Етістікте қате бар.'), vocabulary: c(7, 'Сөздер орынды.'), pronunciation: c(6, '«th» дыбысы дәл емес.') }, praise: 'Отбасыңыз туралы анық айттыңыз.', mistakes: [['I has', 'I have', 'I-дан кейін have.', 'I-дан кейін қандай етістік?'], ['two brother', 'two brothers', 'Көпше түр -s.', 'Екеу болса, зат есім қалай өзгереді?'], ['they is', 'they are', 'They-ден кейін are.', 'They-ге сай to be?']].map(([wrong, right, why, hint]) => ({ wrong, right, why, hint })), pronunciation: [{ word: 'think', sounded: 'sink', say: 'THINK', ipa: 'θɪŋk', tip: 'Екпін «th» дыбысына.' }, { word: 'comfortable', sounded: 'com-for-TA-ble', say: 'COMF-ta-ble', ipa: 'ˈkʌmftəbl', tip: 'Екпін бірінші буынға.' }], words: [{ word: 'sibling', level: 'A2', meaning: 'бауыр' }, { word: 'get along with', level: 'B1', meaning: 'тіл табысу' }, { word: 'supportive', level: 'B1', meaning: 'қолдау көрсететін' }], improved: 'My family is big. I have two brothers and one sister. I think they are kind.', next: 'To be етістігін қайталаңыз.' }; } const t = JSON.parse(job.contents[0].parts[0].text.match(/JSON string: (.*)$/s)[1]);
  const all = [['She have', 'She has', '«Have» етістігінің «she» жекеше түрі керек.', 'Бұл жерде she-ге сай етістік қандай?'], ['We likes', 'We like', 'We-ден кейін -s қосылмайды.', 'We-ден кейін етістік қалай жазылады?'], ['a friendly', 'friendly', 'Сын есімнің алдында артикль қажет емес.', 'Артикль керек пе?'], ['not there', 'x', 'x', 'x']];
  const c = (s, comment) => ({ score: s, comment });
  return { heard: !/zzz/.test(t), praise: 'Досыңыз туралы түсінікті жаздыңыз <b>x</b>.', criteria: { task: c(6, 'Тақырыпқа сай, бірақ мәтін қысқа.'), grammar: c(4, 'Етістік формаларында қате бар.'), vocabulary: c(7, 'Қарапайым сөздер дұрыс.'), coherence: c(6, 'Ой тізбегі түсінікті.') }, mistakes: all.map(([wrong, right, why, hint]) => ({ wrong, right, why, hint })), words: [{ word: 'kind', meaning: 'мейірімді' }, { word: 'spend time', meaning: 'уақыт өткізу' }], improved: 'My best friend is Aliya. She has a cat. We like music.', next: 'Етістіктің he/she/it формасын қайталаңыз.' }; };
const env = { url: `http://127.0.0.1:${PORT}`, publicKey: 'pub', secretKey: SECRET, geminiKey: 'test', gemini: `http://127.0.0.1:${PORT}/gemini`, background: p => p };
if (process.env.REAL) { env.geminiKey = fs.readFileSync(root + '/tools/ai-trial/key.txt', 'utf8').replace(/^\uFEFF/, '').trim(); delete env.gemini; }
const handle = makeHandler(env);
const people = { T, S1, S2 }, types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ttf': 'font/ttf', '.png': 'image/png' };
const stub = `

openCloud = async () => {
  const uid = ${JSON.stringify(people)}[new URLSearchParams(location.search).get('u') || 'S1'];
  const post = async (u, b, h = {}) => { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + uid, apikey: 'pub', ...h }, body: JSON.stringify(b) }); const t = await r.text(), d = t ? JSON.parse(t) : null; if (!r.ok) throw Object.assign(new Error(d.message), { code: d.code, status: r.status }); return d; };
  const rpc = (n, a) => post('/rest/v1/rpc/prototype_ai_' + n, a);
  const C = { authChanged() {}, actor: () => uid, busy: () => false, changed: async () => false, unsaved: () => false, conflicted: () => false, takeSessionEnded: () => false, temporary: () => true, requestedRole: () => null,
    async refresh() { const s = await post('/state', {}); S = { ...cloudBlank(), ...s, actor: uid }; globalThis.LL_STATE = s; },
    async persist() { if (S.teacher) await post('/save', { classes: S.classes, lessons: S.lessons }); },
    async submit(cid, lid, ex, v) { return post('/submit', { k: uid + '|' + cid + '|' + ex, v }); },
    async mediaUrl(r) { return '/storage/v1/object/authenticated/' + r.replace('storage:', '') + '?t=1'; },
    aiSend: b => post('/functions/v1/ai-essay', b), aiLook: id => rpc('look', { p_id: id }), aiChecks: (c, l, s) => rpc('checks', { p_class: c, p_lesson: l, p_student: s }),
    aiMark: (i, n, o) => rpc('mark', { p_id: i, p_index: n, p_off: o }), aiAllowed: () => rpc('allowed', {}) };
  return new Proxy(C, { get: (o, p) => p in o ? o[p] : p === 'then' ? undefined : (...a) => { console.log('stub', String(p)); return undefined; } });
};`;
http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), json = (c, v) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(v ?? null)); };
  try {
    if (q.method === 'POST') {
      let body = ''; for await (const x of q) body += x;
      const b = body ? JSON.parse(body) : {}, uid = (q.headers.authorization || '').replace('Bearer ', '');
      if (u.pathname.startsWith('/rest/v1/rpc/')) {
        const server = q.headers.apikey === SECRET;
        try { for (const k of ['p_result', 'p_usage']) if (b[k]) b[k] = JSON.stringify(b[k]); return json(200, await call(db, server ? 'service_role' : 'authenticated', server ? null : uid, u.pathname.split('/').pop(), b)); }
        catch (e) { return json(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }); }
      }
      if (u.pathname === '/functions/v1/ai-essay') { const res = await handle(new Request('http://x/', { method: 'POST', headers: q.headers, body })); r.writeHead(res.status, Object.fromEntries(res.headers)); return r.end(await res.text()); }
      if (u.pathname.startsWith('/gemini')) { asked++; await new Promise(ok => setTimeout(ok, slow)); const m = mode; if (m === 'busy1') mode = 'ok'; if (m.startsWith('busy')) return json(503, { error: { message: 'high demand' } }); if (m === 'day') return json(429, { error: { message: 'q', details: [{ quotaId: 'PerDay' }] } }); if (m === 'bad') return json(200, { candidates: [{ content: { parts: [{ text: '{"a":' }] } }] }); return json(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(fake(b)) }] } }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 500, promptTokensDetails: [{ modality: 'AUDIO', tokenCount: 250 }] } }); }
      if (u.pathname === '/mode') { mode = b.mode ?? mode; slow = b.slow ?? slow; if (b.sql) return json(200, (await db.query(b.sql)).rows); return json(200, { asked }); }
      if (u.pathname === '/state') return json(200, { teacher: uid === T, revision: 1, materials: [{ id: 'm1', type: 'lesson', lid: 'l1', title: 'To be', parent: null }], classes: classes.map(c => ({ ...c, students: uid === T ? [S1, S2] : [uid] })), lessons: { l1: lesson }, answers, comments,
        users: [{ id: T, name: 'Teacher', role: 'teacher', email: '' }, { id: S1, name: 'Aruzhan', role: 'student', email: '' }, { id: S2, name: 'Dana', role: 'student', email: '' }].map(x => ({ ...x, color: '#7028C8' })), lessonCompletions: {} });
      if (u.pathname === '/save') { if (b.lessons.l1.level) lesson.level = b.lessons.l1.level; else delete lesson.level; await db.query('update pilot_private.workspace_lessons set public = $1', [lesson]); classes[0].settings = b.classes[0].settings; await db.query('update pilot_private.workspace_core set content = $1', [{ classes }]); return json(200, 1); }
      if (u.pathname === '/submit') { const [s, c, e] = b.k.split('|'); answers[b.k] = { v: b.v, review: true, at: Date.now() }; await db.query('insert into pilot_private.prototype_responses values ($1,$2,$3,$4,$5)', [T, c, e, s, answers[b.k]]); return json(200, answers[b.k]); }
      return json(404);
    }
    if (u.pathname.startsWith('/storage/')) { const n = u.pathname.split('/').pop(), who = u.pathname.split('/').at(-2); if (!u.searchParams.get('t') && q.headers.authorization !== 'Bearer ' + who) { r.writeHead(400); return r.end(); } r.writeHead(200, { 'content-type': 'audio/webm' }); return r.end(fs.readFileSync(new URL(n === 'quiet.webm' ? 'silence.webm' : 's.webm', import.meta.url))); }
    const f = path.join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    let out = fs.readFileSync(f);
    if (f.endsWith('cloud.js')) out = out.toString() + stub;
    if (f.endsWith('main.js')) out = out.toString().replace('SITE_LOCK = { on: true', 'SITE_LOCK = { on: false');
    r.end(out);
  } catch (e) { console.error(e); if (!r.headersSent) json(500, { message: e.message }); }
}).listen(PORT, '127.0.0.1', () => console.log('stand on ' + PORT));
