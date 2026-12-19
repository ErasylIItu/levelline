// A throwaway database in memory with just enough around the new migration.
import { PGlite } from '@electric-sql/pglite'; import fs from 'node:fs';
export const T = '7a33a8cd-f0c6-4639-9fb4-056f6dab5c46', S1 = '00000000-0000-4000-8000-000000000001', S2 = '00000000-0000-4000-8000-000000000002', X = '00000000-0000-4000-8000-0000000000ff';
export async function open() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema pilot_private; grant usage on schema public, auth to authenticated, service_role, anon;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table pilot_private.prototype_roster (teacher_id uuid, class_id text, student_id uuid);
    create table pilot_private.workspace_core (teacher_id uuid primary key, content jsonb);
    create table pilot_private.workspace_lessons (teacher_id uuid, lesson_id text, keys jsonb, public jsonb);
    create table pilot_private.prototype_responses (teacher_id uuid, class_id text, exercise_id text, student_id uuid, answer jsonb);
    create table pilot_private.prototype_completions (teacher_id uuid, class_id text, lesson_id text, student_id uuid);
    create function pilot_private.prototype_assignment(p_class text, p_lesson text) returns table(teacher_id uuid, content jsonb) language sql stable security definer as $$
      select c.teacher_id, c.content from pilot_private.prototype_roster r join pilot_private.workspace_core c using (teacher_id) where r.class_id = p_class and r.student_id = auth.uid() $$;
    create schema storage; create table storage.objects (bucket_id text, name text, metadata jsonb);
    insert into auth.users values ('${T}'), ('${S1}'), ('${S2}'), ('${X}');`);
  const sql = ['20261217000100_ai_essay', '20261217000200_ai_speaking', '20261217000300_ai_corrected_text', '20261217000400_ai_lesson_level'].map(f => fs.readFileSync(`C:/Users/erasy/Desktop/прототип cloud/supabase/migrations/${f}.sql`, 'utf8')).join('\n');
  await db.exec(sql); await db.exec(sql);   // must be safe to run twice
  for (const [f, m, size] of [['a1.webm', 'audio/webm', 900], ['a2.webm', 'audio/webm', 900], ['a3.webm', 'audio/mp4', 900], ['quiet.webm', 'audio/webm', 900], ['pic.jpg', 'image/jpeg', 900], ['big.webm', 'audio/webm', 15000000]]) await db.query('insert into storage.objects values ($1,$2,$3)', ['answers', S1 + '/' + f, { mimetype: m, size }]);
  const content = { classes: [{ id: 'c1', settings: { ai: { on: true, voice: true, level: 'A1' } } }, { id: 'c2', settings: {} }] };
  const pub = { title: 'To be', sections: [{ ex: [{ id: 'e1', type: 'essay', title: 'My friend', data: { prompt: 'Write about <b>your best friend</b>.', minWords: 30, maxWords: 50 } }, { id: 'e2', type: 'essay', data: { prompt: 'Two', noAi: true } }, { id: 'e3', type: 'voice', data: {} }, { id: 'e4', type: 'essay', data: { prompt: 'Another' } }] }] };
  await db.query('insert into pilot_private.workspace_core values ($1,$2)', [T, content]);
  await db.query('insert into pilot_private.workspace_lessons values ($1,$2,$3,$4)', [T, 'l1', {}, pub]);
  for (const s of [S1, S2]) for (const c of ['c1', 'c2']) await db.query('insert into pilot_private.prototype_roster values ($1,$2,$3)', [T, c, s]);
  return db;
}
// Calls a function the way PostgREST does: with a role and the person's id. One at a time.
let line = Promise.resolve();
export const call = (db, role, uid, name, args) => (line = line.catch(() => {}).then(() => db.transaction(async tx => {
  await tx.query(`select set_config('test.uid', $1, true)`, [uid || '']); await tx.exec(`set local role ${role}`);
  const k = Object.keys(args), { rows } = await tx.query(`select public.${name}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, k.map(x => args[x]));
  return rows[0].r;
})));
