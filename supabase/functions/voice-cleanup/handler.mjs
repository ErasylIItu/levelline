// Edge Function "voice-cleanup": deletes voice recordings whose time has come (20261224000100_voice_cleanup.sql).
// Whose recordings and which files is decided only by the database, and only where an admin turned it on. The caller can only say
// "look now", so no login is needed: the server's cron calls it once a day, the site calls it when an admin comes.
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

export function makeHandler({ url, secretKey, fetch = globalThis.fetch, budget = 40000 }) {
  const headers = { apikey: secretKey, ...(secretKey.startsWith('sb_') ? {} : { authorization: `Bearer ${secretKey}` }), 'content-type': 'application/json' };
  const ask = async (path, method, body) => {
    const r = await fetch(url + path, { method, headers, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json().catch(() => null);
  };
  return async req => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return reply(405, { code: 'failed' });
    const until = Date.now() + budget, failed = new Set();
    let files = 0, students = 0, more = false;
    try {
      for (;;) {
        const list = (await ask('/rest/v1/rpc/prototype_voice_take', 'POST', {}) || []).filter(x => !failed.has(x.student));
        if (!list.length) break;
        if (Date.now() > until) { more = true; break; }
        for (const x of list) {
          try {
            let gone = 0;
            for (let i = 0; i < x.files.length; i += 500) gone += (await ask('/storage/v1/object/answers', 'DELETE', { prefixes: x.files.slice(i, i + 500) }) || []).length;
            await ask('/rest/v1/rpc/prototype_voice_done', 'POST', { p_desk: x.desk, p_student: x.student, p_removed: gone });
            files += gone; students++;
          } catch (error) { console.error('voice-cleanup', error.message); }
          failed.add(x.student);   // once per call: a student that did not work out waits for the next one
        }
      }
      return reply(200, { students, files, more });
    } catch (error) { console.error('voice-cleanup', error.message); return reply(500, { code: 'failed' }); }
  };
}
