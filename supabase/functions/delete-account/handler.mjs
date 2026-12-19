// Edge Function "delete-account": a person deletes their own account for good.
// Order: the login -> the password -> what stays goes to others (prototype_leave) -> the person's files -> the account itself.
// If something fails in the middle, the account is still there and the person can press the button again.
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
const stop = (status, code, message) => Object.assign(new Error(message), { status, code });

export function makeHandler({ url, publicKey, secretKey, fetch = globalThis.fetch }) {
  const asServer = { apikey: secretKey, ...(secretKey.startsWith('sb_') ? {} : { authorization: `Bearer ${secretKey}` }), 'content-type': 'application/json' };
  const send = (path, method, body, headers = asServer) => fetch(url + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const ok = async (r, what) => {
    if (r.ok) return r.status === 204 ? null : r.json().catch(() => null);
    const why = await r.json().catch(() => ({}));
    throw stop(why.code === 'LL004' ? 409 : 500, why.code === 'LL004' ? 'LL004' : 'failed', `${what}: ${r.status}`);
  };
  // Voice and photo answers lie in answers/<person>/. Lesson files of an admin stay: the lessons still use them.
  async function clearFiles(person) {
    for (let round = 0; round < 200; round++) {
      const list = await ok(await send('/storage/v1/object/list/answers', 'POST', { prefix: person, limit: 100, offset: 0 }), 'files');
      if (!list?.length) return;
      await ok(await send('/storage/v1/object/answers', 'DELETE', { prefixes: list.map(f => `${person}/${f.name}`) }), 'files');
    }
    throw stop(500, 'failed', 'too many files');
  }
  return async req => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try {
      if (req.method !== 'POST') throw stop(405, 'failed', 'POST only');
      const { password } = await req.json().catch(() => ({}));
      const login = { apikey: publicKey, authorization: req.headers.get('authorization') || '', 'content-type': 'application/json' };
      const who = await send('/auth/v1/user', 'GET', undefined, login);
      if (!who.ok) throw stop(401, 'session_not_found', 'No session');
      const user = await who.json();
      if (typeof password !== 'string' || !password) throw stop(400, 'wrong_password', 'Password needed');
      const check = await send('/auth/v1/token?grant_type=password', 'POST', { email: user.email, password }, { apikey: publicKey, 'content-type': 'application/json' });
      if (check.status === 429) throw stop(429, 'over_request_rate_limit', 'Too many tries');
      if (check.status >= 500) throw stop(500, 'failed', 'auth');
      if (!check.ok) throw stop(400, 'wrong_password', 'Wrong password');
      await ok(await send('/rest/v1/rpc/prototype_leave', 'POST', { p_user: user.id }), 'leave');
      await clearFiles(user.id);
      await ok(await send(`/auth/v1/admin/users/${user.id}`, 'DELETE'), 'account');
      return reply(200, { ok: true });
    } catch (error) {
      if (!error.status) console.error('delete-account', error.message);
      return reply(error.status || 500, { code: error.code || 'failed', message: error.status ? error.message : 'failed' });
    }
  };
}
