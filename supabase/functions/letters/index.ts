// Edge Function "letters". See handler.mjs.
// Secrets of the Supabase project: BREVO_API_KEY (Brevo -> SMTP & API -> API keys) and MAIL_FROM (a sender confirmed in Brevo).
import { makeHandler } from './handler.mjs';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };

// Supabase gives the project's keys by itself: new projects as a JSON list, older ones one by one.
const key = (list: string, old: string) => {
  try { const all = JSON.parse(Deno.env.get(list) || '{}'); const one = all.default || Object.values(all)[0]; if (one) return String(one); } catch { /* the old way */ }
  return Deno.env.get(old) || '';
};

Deno.serve(makeHandler({
  url: Deno.env.get('SUPABASE_URL') || '',
  secretKey: key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
  mailKey: Deno.env.get('BREVO_API_KEY') || '',
  mailFrom: Deno.env.get('MAIL_FROM') || '',
  mailUrl: 'https://api.brevo.com/v3/smtp/email',
}));
