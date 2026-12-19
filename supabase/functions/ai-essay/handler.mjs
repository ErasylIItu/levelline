// One check of an essay or a voice answer. Answers the page at once ("wait" or "working"); Gemini is asked after that, in the background,
// so a weak phone connection cannot lose the feedback. One check is one request to Gemini; only after
// "overloaded" (503) it goes back to the queue and is sent once more.
// Plain JavaScript: index.ts gives it the real environment, the tests give it a made-up one.
import { MODEL, payload, readReply } from './essay.mjs';

function base64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 24576) out += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));   // 24576 is a multiple of 3
  return out;
}
const ORIGINS = ['https://levelline.pages.dev', 'http://127.0.0.1:8791', 'http://localhost:8791'];

export function makeHandler({ url, publicKey, secretKey, geminiKey, gemini = 'https://generativelanguage.googleapis.com', background }) {
  // Calls a database function: with the student's login, or with the server's key.
  async function rpc(name, args, auth) {
    const headers = { 'content-type': 'application/json', apikey: auth ? publicKey : secretKey };
    if (auth) headers.authorization = auth;
    else if (!secretKey.startsWith('sb_secret_')) headers.authorization = `Bearer ${secretKey}`;   // the old kind of key is a token itself
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
    const text = await res.text(), data = text ? JSON.parse(text) : null;
    if (!res.ok) throw Object.assign(new Error(data?.message || name), { status: res.status, code: data?.code });
    return data;
  }

  // The recording is read with the student's own login, so it can only be a file that this student may open.
  async function recording(job, auth) {
    const res = await fetch(`${url}/storage/v1/object/authenticated/${job.text.replace(/^storage:/, '')}`, { headers: { apikey: publicKey, authorization: auth }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) { await res.body?.cancel(); throw new Error('recording ' + res.status); }
    return base64(new Uint8Array(await res.arrayBuffer()));
  }

  async function work(job, auth) {
    const finish = (result, error, usage = null) => rpc('prototype_ai_finish', { p_id: job.id, p_result: result, p_error: error, p_usage: usage });
    const began = Date.now();
    try {
      let res, sound = '';
      if (job.kind === 'speaking') {
        try { sound = await recording(job, auth); } catch (e) { console.error('ai-essay', e.message); return await finish(null, 'recording'); }
      }
      try {
        res = await fetch(`${gemini}/v1beta/models/${MODEL}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey }, body: JSON.stringify(payload(job, sound)), signal: AbortSignal.timeout(70000) });
      } catch (e) { console.error('gemini', e.name); return await finish(null, 'connection'); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Only the reason goes to the log, never the essay.
        console.error('gemini', res.status, String(data.error?.message || '').slice(0, 200));
        if (res.status === 503 && await rpc('prototype_ai_again', { p_id: job.id })) return;
        const day = /PerDay/i.test(JSON.stringify(data.error?.details || ''));
        return await finish(null, res.status === 429 ? (day ? 'day' : 'minute') : res.status >= 500 ? 'busy' : 'setup');
      }
      const { result, error } = readReply(data, job), u = data.usageMetadata || {};
      await finish(result ?? null, error ?? null, { in: u.promptTokenCount || 0, out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), ms: Date.now() - began });
    } catch (e) { console.error('ai-essay', e.message); await finish(null, 'error').catch(() => {}); }
  }

  return async function handle(req) {
    const origin = req.headers.get('origin') || '';
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin',
      ...(ORIGINS.includes(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST' } : {}) };
    const json = (status, value) => new Response(JSON.stringify(value), { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return json(405, { message: 'method' });
    const auth = req.headers.get('authorization') || '';
    if (!auth) return json(401, { code: '42501', message: 'Assignment access denied' });
    try {
      const raw = await req.text(); if (raw.length > 60000) return json(413, { code: '23514', message: 'AI: text too long' });
      let b; try { b = JSON.parse(raw); } catch { return json(400, { code: '22023', message: 'Invalid response' }); }
      // The database checks who is asking and whether they may: everything below runs only after that.
      const state = await rpc('prototype_ai_begin', { p_id: b?.id ?? null, p_class: b?.class ?? null, p_lesson: b?.lesson ?? null, p_exercise: b?.exercise ?? null, p_text: String(b?.text ?? ''), p_lang: b?.lang ?? null }, auth);
      if (!state.queued) return json(200, state);
      const job = await rpc('prototype_ai_take', { p_id: state.id });
      if (!job.go) return json(200, job);
      background(work(job, auth));
      return json(200, { id: state.id, state: job.sent > 1 ? 'again' : 'work' });
    } catch (e) {
      if (!e.code) console.error('ai-essay', e.message);
      return json(e.status >= 400 && e.status < 500 ? e.status : 500, { code: e.code || 'unexpected', message: e.code ? e.message : 'error' });
    }
  };
}
