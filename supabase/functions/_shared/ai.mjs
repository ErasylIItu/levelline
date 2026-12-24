// One door to the AI: the rest of the code asks for JSON and does not know which company answers.
// Another service = one more entry in PROVIDERS and the secrets AI_PROVIDER, AI_MODEL and its key; nothing else changes.
// OpenAI: https://developers.openai.com/api/docs/guides/structured-outputs (Responses API, checked 2026-12-24).
const fail = code => Object.assign(new Error('ai ' + code), { ai: code });

// The same schema without "additionalProperties", which only OpenAI asks for.
const open = s => Array.isArray(s) ? s.map(open) : s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'additionalProperties').map(([k, v]) => [k, open(v)])) : s;

export const PROVIDERS = {
  openai: {
    model: 'gpt-6.1-terra', url: 'https://api.openai.com',
    request: ({ key, url, model, system, input, name, schema, max }) => [`${url}/v1/responses`, { authorization: `Bearer ${key}` },
      // store: false = OpenAI does not keep the answer for later reading.
      { model, instructions: system, input, reasoning: { effort: 'low' }, max_output_tokens: max, store: false, text: { format: { type: 'json_schema', name, strict: true, schema } } }],
    read: d => {
      if (d.status === 'incomplete') throw fail('reply');
      const parts = (d.output || []).flatMap(x => x.content || []);
      if (parts.some(p => p.type === 'refusal')) throw fail('refused');
      return [parts.filter(p => p.type === 'output_text').map(p => p.text).join(''), { in: d.usage?.input_tokens || 0, out: d.usage?.output_tokens || 0 }];
    },
  },
  // Only until the client's OpenAI key comes: the key of the essay check is already on the server.
  gemini: {
    model: 'gemini-3.5-flash-lite', url: 'https://generativelanguage.googleapis.com',
    request: ({ key, url, model, system, input, schema, max }) => [`${url}/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': key },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: open(schema) } }, thinkingConfig: { thinkingLevel: 'medium' }, maxOutputTokens: max } }],
    read: d => [(d.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''),
      { in: d.usageMetadata?.promptTokenCount || 0, out: (d.usageMetadata?.candidatesTokenCount || 0) + (d.usageMetadata?.thoughtsTokenCount || 0) }],
  },
};

// Gives { data, usage }. Throws an error with .ai = setup | busy | limit | connection | reply | refused.
export async function askJson({ provider = 'openai', key, model, url, fetch = globalThis.fetch, timeout = 60000 }, { system, input, name, schema, max = 4000 }) {
  const p = PROVIDERS[provider]; if (!p || !key) throw fail('setup');
  const used = model || p.model, [to, headers, body] = p.request({ key, url: url || p.url, model: used, system, input, name, schema, max });
  let res;
  try { res = await fetch(to, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) }); } catch { throw fail('connection'); }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(provider, res.status, String(d.error?.code || d.error?.type || '').slice(0, 80));
    throw fail(res.status === 429 ? 'limit' : res.status >= 500 ? 'busy' : 'setup');
  }
  const [text, usage] = p.read(d);
  try { return { data: JSON.parse(text), usage: { ...usage, model: used } }; } catch { throw fail('reply'); }
}
