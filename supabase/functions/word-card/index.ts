// Edge Function "word-card". See handler.mjs.
// Secrets of the project: OPENAI_API_KEY; if another service is chosen, AI_PROVIDER, AI_MODEL and AI_API_KEY (see ../_shared/ai.mjs).
import { makeHandler } from './handler.mjs';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

// Supabase gives the project's keys by itself: new projects as a JSON list, older ones one by one.
const key = (list: string, old: string) => {
  try { const all = JSON.parse(Deno.env.get(list) || '{}'); const one = all.default || Object.values(all)[0]; if (one) return String(one); } catch { /* the old way */ }
  return Deno.env.get(old) || '';
};

const env = (name: string) => Deno.env.get(name) || '';
const mine = env('AI_API_KEY') || env('OPENAI_API_KEY');
// Until the OpenAI key is there the cards are made with the Gemini key of the essay check.
const ai = mine ? { provider: env('AI_PROVIDER') || 'openai', model: env('AI_MODEL'), key: mine } : { provider: 'gemini', model: '', key: env('GEMINI_API_KEY') };

Deno.serve(makeHandler({
  url: Deno.env.get('SUPABASE_URL') || '',
  publicKey: key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
  secretKey: key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
  ai,
  background: (work: Promise<unknown>) => EdgeRuntime.waitUntil(work),
}));
