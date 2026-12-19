// Edge Function "letters": sends the letters that wait in pilot_private.letters (a request of a new admin, an invitation of a curator).
// The texts and addresses come only from the database; the caller can only say "look now", so no login is needed.
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
const site = 'https://levelline.pages.dev/';

const TEXTS = {
  'admin-request': d => ['Новая заявка в админы Level Line', `Здравствуйте!\n\n${d.name || 'Без имени'} (${d.email}) просит доступ админа.\n\nЧтобы принять или отклонить заявку, войдите на сайт и откройте раздел «Команда»:\n${site}#/t/team\n\nЕсли вы не знаете этого человека, отклоните заявку.`],
  'admin-yes': () => ['Доступ админа открыт', `Здравствуйте!\n\nВашу заявку приняли. Войдите на сайт как «Админ»:\n${site}`],
  curator: d => ['Вас пригласили куратором в Level Line', `Здравствуйте!\n\n${d.group ? `Вас назначили куратором группы «${d.group}».` : 'Вас добавили в кураторы Level Line. Группу вам назначит админ.'}\n\nЕсли у вас ещё нет аккаунта, зарегистрируйтесь с этой почтой и выберите «Куратор»:\n${site}#/register\n\nЕсли аккаунт уже есть, просто войдите как «Куратор».`],
};

export function makeHandler({ url, secretKey, mailKey, mailFrom, mailUrl, fetch = globalThis.fetch }) {
  const headers = { apikey: secretKey, ...(secretKey.startsWith('sb_') ? {} : { authorization: `Bearer ${secretKey}` }), 'content-type': 'application/json' };
  const rpc = async (name, args) => {
    const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.json().catch(() => null);
  };
  return async req => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return reply(405, { code: 'failed' });
    if (!mailKey || !mailFrom) return reply(503, { code: 'not_ready' });   // the letters stay in the queue
    let sent = 0;
    try {
      for (const x of await rpc('prototype_letters_take', {}) || []) {
        const [subject, textContent] = TEXTS[x.kind](x.data || {});
        const r = await fetch(mailUrl, { method: 'POST', headers: { 'api-key': mailKey, 'content-type': 'application/json' },
          body: JSON.stringify({ sender: { name: 'Level Line', email: mailFrom }, to: [{ email: x.email }], subject, textContent }) });
        if (!r.ok) { console.error('letter', x.kind, r.status); continue; }
        await rpc('prototype_letter_sent', { p_id: x.id }); sent++;
      }
      return reply(200, { sent });
    } catch (error) { console.error('letters', error.message); return reply(500, { code: 'failed' }); }
  };
}
