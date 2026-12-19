// Edge Function "ai-essay": AI feedback for essays and voice answers. See handler.mjs and supabase/migrations/202612170*_ai_*.sql.
// The Gemini key is a secret of the Supabase project (GEMINI_API_KEY). It is not in the code and never goes to the browser.
// Deployed without the gateway's own token check (verify_jwt = false in supabase/config.toml):
// the database checks the student's login itself in prototype_ai_begin.
import { makeHandler } from './handler.mjs';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

// Supabase gives the project's keys by itself: new projects as a JSON list, older ones one by one.
const key = (list: string, old: string) => {
  try { const all = JSON.parse(Deno.env.get(list) || '{}'); const one = all.default || Object.values(all)[0]; if (one) return String(one); } catch { /* the old way */ }
  return Deno.env.get(old) || '';
};

Deno.serve(makeHandler({
  url: Deno.env.get('SUPABASE_URL') || '',
  publicKey: key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
  secretKey: key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
  geminiKey: Deno.env.get('GEMINI_API_KEY') || '',
  background: (work: Promise<unknown>) => EdgeRuntime.waitUntil(work),
}));
