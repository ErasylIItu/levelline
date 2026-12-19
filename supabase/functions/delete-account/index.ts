// Edge Function "delete-account". See handler.mjs. The function checks the login and the password itself (verify_jwt = false in supabase/config.toml).
import { makeHandler } from './handler.mjs';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };

// Supabase gives the project's keys by itself: new projects as a JSON list, older ones one by one.
const key = (list: string, old: string) => {
  try { const all = JSON.parse(Deno.env.get(list) || '{}'); const one = all.default || Object.values(all)[0]; if (one) return String(one); } catch { /* the old way */ }
  return Deno.env.get(old) || '';
};

Deno.serve(makeHandler({
  url: Deno.env.get('SUPABASE_URL') || '',
  publicKey: key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
  secretKey: key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
}));
