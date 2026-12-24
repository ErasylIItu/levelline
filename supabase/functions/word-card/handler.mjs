// Edge Function "word-card": makes a dictionary card for a word missing in the base (20261224000200_word_cards.sql).
// The database decides who may ask, how often, and whether the card is there already. The AI gets only the word.
import { askJson } from '../_shared/ai.mjs';
import { SCHEMA, SYSTEM, readCard } from './word.mjs';
const ORIGINS = ['https://levelline.pages.dev', 'http://127.0.0.1:8791', 'http://localhost:8791'];

export function makeHandler({ url, publicKey, secretKey, ai, background = () => {} }) {
  async function rpc(name, args, auth) {
    const headers = { 'content-type': 'application/json', apikey: auth ? publicKey : secretKey };
    if (auth) headers.authorization = auth; else if (!secretKey.startsWith('sb_secret_')) headers.authorization = `Bearer ${secretKey}`;
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
    const text = await res.text(), data = text ? JSON.parse(text) : null;
    if (!res.ok) throw Object.assign(new Error(data?.message || name), { status: res.status, code: data?.code });
    return data;
  }
  async function work({ id, word }) {
    const finish = (card, maybe, error, usage = null) => rpc('prototype_word_finish', { p_id: id, p_card: card, p_maybe: maybe, p_error: error, p_usage: usage });
    try {
      const { data, usage } = await askJson(ai, { system: SYSTEM, input: word, name: 'word_card', schema: SCHEMA });
      const { card, maybe } = readCard(data, word);
      return await finish(card, maybe, null, usage);
    } catch (e) { console.error('word-card', e.ai || e.message); return await finish(null, null, e.ai || 'error').catch(() => ({ state: 'failed' })); }
  }
  return async req => {
    const origin = req.headers.get('origin') || '';
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin',
      ...(ORIGINS.includes(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST' } : {}) };
    const json = (status, value) => new Response(JSON.stringify(value), { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return json(405, { message: 'method' });
    const auth = req.headers.get('authorization') || '';
    if (!auth) return json(401, { code: '42501', message: 'Words: not allowed' });
    if (!ai?.key) return json(503, { code: 'not_ready', message: 'Words: off' });   // no key yet: nobody loses a try
    try {
      const raw = await req.text(); if (raw.length > 1000) return json(413, { code: '22023', message: 'Words: not a word' });
      let b; try { b = JSON.parse(raw); } catch { return json(400, { code: '22023', message: 'Words: not a word' }); }
      const state = await rpc('prototype_word_begin', { p_word: String(b?.word ?? '') }, auth);
      if (state.state !== 'go') return json(200, state);
      const going = work(state); background(going);   // finished and saved even if the student closes the page
      return json(200, await going);
    } catch (e) {
      if (!e.code) console.error('word-card', e.message);
      return json(e.status >= 400 && e.status < 500 ? e.status : 500, { code: e.code || 'unexpected', message: e.code ? e.message : 'error' });
    }
  };
}
