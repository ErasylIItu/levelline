// The test database: an empty PostgreSQL in memory with the structure of the live one. No connection to Supabase.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LAST_INSIDE = '20261218000100_save_part.sql';   // migrations up to this one are already in the schema file

// The parts that Supabase itself provides, only as much as the site needs.
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema extensions; create extension pgcrypto schema extensions;
  create schema auth; create schema storage;
  grant usage on schema auth, storage, public to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text, email_confirmed_at timestamptz, is_sso_user boolean not null default false,
    raw_user_meta_data jsonb not null default '{}', created_at timestamptz not null default now(), last_sign_in_at timestamptz);
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt()->>'role' $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, owner uuid default auth.uid(), owner_id text default auth.uid()::text,
    created_at timestamptz default now(), updated_at timestamptz default now(), metadata jsonb, unique (bucket_id, name));
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated; grant select on storage.buckets to authenticated;
  insert into storage.buckets values ('lesson-media', 'lesson-media', true, 52428800, array['audio/*','image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm','video/quicktime','application/pdf']),
    ('answers', 'answers', false, 15728640, array['audio/*','image/jpeg','image/png','image/webp']);`;

export async function openDb({ until = null } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE);
  await db.exec(fs.readFileSync(`${root}/supabase/schema/live-2026-12-19.sql`, 'utf8'));
  await db.exec('set check_function_bodies = on');
  const extra = fs.readdirSync(`${root}/supabase/migrations`).filter(f => f.endsWith('.sql') && f > LAST_INSIDE && (!until || f <= until)).sort();
  for (const f of extra) {
    try { await db.exec(fs.readFileSync(`${root}/supabase/migrations/${f}`, 'utf8')); } catch (e) { e.message = `${f}: ${e.message}`; throw e; }
  }
  const known = new Map();
  // Runs something as one signed-in person, with the same rights the live site would have.
  const as = (who, work) => db.transaction(async tx => {
    const claims = who === 'service' ? { role: 'service_role' } : who ? { sub: who.id, session_id: who.session || who.id, role: 'authenticated', aud: 'authenticated', email: who.email } : { role: 'anon' };
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.exec(`set local role ${claims.role}`);
    return work(tx);
  });
  async function call(who, name, args = {}) {
    if (!known.has(name)) {
      const { rows } = await db.query(`select p.proretset as many, coalesce((select jsonb_object_agg(a.n, format_type(a.t, null)) from unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) as a(n, t)), '{}') as args
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name]);
      if (rows.length) known.set(name, rows);
    }
    const keys = Object.keys(args || {}).filter(k => args[k] !== undefined), f = (known.get(name) || []).find(x => keys.every(k => k in x.args));
    if (!f) throw Object.assign(new Error(`Could not find the function public.${name}`), { code: 'PGRST202' });
    const list = keys.map((k, i) => `${k} => $${i + 1}::text::${f.args[k]}`).join(', ');
    const values = keys.map(k => args[k] == null ? null : f.args[k] === 'jsonb' ? JSON.stringify(args[k]) : Array.isArray(args[k]) ? `{${args[k].join(',')}}` : String(args[k]));
    const sql = f.many ? `select coalesce(jsonb_agg(to_jsonb(r)), '[]')::text as r from public.${name}(${list}) r` : `select to_jsonb(public.${name}(${list}))::text as r`;
    const { rows } = await as(who, tx => tx.query(sql, values));
    return rows[0].r == null ? null : JSON.parse(rows[0].r);
  }
  return { db, as, call, extra };
}
