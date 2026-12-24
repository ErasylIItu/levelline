-- Word cards made by the AI for words missing in the base of 9706 (contract, annex 1, item 7; decided 2026-12-24).
-- One card for everybody: made once, seen by all students. The AI gets only the word, nothing about the student.
-- Off until an admin turns it on. The Edge Function "word-card" asks the AI; the limits and rights are decided here.

create table if not exists pilot_private.word_cards (
  id bigint generated always as identity (start with 100001) primary key,     -- the base's own words have ids up to 9706
  key text not null unique,                                                    -- the word in small letters
  state text not null default 'work' check (state in ('work', 'ready', 'no', 'off')),   -- 'no' = the AI knows no such word, 'off' = deleted by an admin
  card jsonb,
  maybe text,                                                                  -- for 'no': what the student probably meant
  edited_by uuid,                                                              -- an admin has checked it
  created_by uuid references auth.users(id) on delete set null,
  usage jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create index if not exists word_cards_updated_idx on pilot_private.word_cards (updated_at);
create table if not exists pilot_private.word_asks (
  card_id bigint not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default clock_timestamp()
);
create index if not exists word_asks_at_idx on pilot_private.word_asks (at);
create table if not exists pilot_private.word_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  per_student integer not null default 10 check (per_student between 1 and 100),
  per_day integer not null default 300 check (per_day between 1 and 5000)
);
insert into pilot_private.word_settings (id) values (true) on conflict do nothing;
alter table pilot_private.word_cards enable row level security;
alter table pilot_private.word_asks enable row level security;
alter table pilot_private.word_settings enable row level security;
revoke all on pilot_private.word_cards, pilot_private.word_asks, pilot_private.word_settings from public, anon, authenticated;

create or replace function pilot_private.word_key(p text) returns text language sql immutable set search_path to '' as $$
  select lower(btrim(regexp_replace(replace(coalesce(p, ''), '’', ''''), '\s+', ' ', 'g')));
$$;
-- Looks like an English word or a short phrase: keyboard noise is refused before the AI is asked. The same rule is in wordcards.js.
create or replace function pilot_private.word_fits(k text) returns boolean language sql immutable set search_path to '' as $$
  select k ~ '^[a-z][a-z'' -]{0,38}[a-z]$' and k !~ '[ ''-]{2}' and array_length(string_to_array(k, ' '), 1) <= 4
    and k ~ '[aeiouy]' and k !~ '([a-z])\1\1' and k !~ '[bcdfghjklmnpqrstvwxz]{6}';
$$;
-- The start of today in Kazakhstan.
create or replace function pilot_private.kz_day_start() returns timestamptz language sql stable set search_path to '' as $$
  select pilot_private.kz_today()::timestamp at time zone 'Asia/Almaty';
$$;
-- 'admin', 'staff', 'student', or null for a person without a group (or with a closed course).
create or replace function pilot_private.word_role(p uuid) returns text language sql stable security definer set search_path to '' as $$
  select case when pilot_private.desk_of(p) is not null then 'admin'
    when exists (select 1 from pilot_private.group_curators g where g.user_id = p) then 'staff'
    when exists (select 1 from pilot_private.prototype_roster r where r.student_id = p and pilot_private.term_open(r.teacher_id, p)) then 'student' end;
$$;

-- A card in one shape, whoever wrote it (the AI or an admin). Anything else is refused.
create or replace function pilot_private.word_card_clean(p jsonb) returns jsonb language plpgsql immutable set search_path to '' as $$
declare
  part text;
  one text;
  out jsonb := '{}'::jsonb;
  list jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Invalid card' using errcode = '22023'; end if;
  foreach part in array array['en', 'kz', 'ru'] loop
    one := btrim(coalesce(p->>part, ''));
    if one = '' or length(one) > 120 then raise exception 'Invalid card: %', part using errcode = '22023'; end if;
    out := out || jsonb_build_object(part, one);
  end loop;
  if coalesce(p->>'level', '') not in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2') then raise exception 'Invalid card: level' using errcode = '22023'; end if;
  if coalesce(p->>'pos', '') not in ('noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'determiner', 'exclamation', 'number', 'phrasal verb', 'phrase') then
    raise exception 'Invalid card: pos' using errcode = '22023';
  end if;
  out := out || jsonb_build_object('level', p->>'level', 'pos', p->>'pos');
  if jsonb_typeof(p->'ex') is distinct from 'array' or jsonb_array_length(p->'ex') <> 3 then raise exception 'Invalid card: ex' using errcode = '22023'; end if;
  select jsonb_agg(btrim(x)) into list from jsonb_array_elements_text(p->'ex') x;
  if exists (select 1 from jsonb_array_elements_text(list) x where x is null or x = '' or length(x) > 300) then raise exception 'Invalid card: ex' using errcode = '22023'; end if;
  out := out || jsonb_build_object('ex', list);
  foreach part in array array['syn', 'col'] loop
    if jsonb_typeof(coalesce(p->part, '[]'::jsonb)) <> 'array' then raise exception 'Invalid card: %', part using errcode = '22023'; end if;
    select coalesce(jsonb_agg(v order by n), '[]'::jsonb) into list from (
      select btrim(x) as v, n from jsonb_array_elements_text(coalesce(p->part, '[]'::jsonb)) with ordinality y(x, n)
      where btrim(coalesce(x, '')) <> '' and length(btrim(x)) <= 60 order by n limit 6) z;
    out := out || jsonb_build_object(part, list);
  end loop;
  return out;
end;
$$;
create or replace function pilot_private.word_out(c pilot_private.word_cards) returns jsonb language sql stable set search_path to '' as $$
  select c.card || jsonb_build_object('id', c.id, 'ai', c.edited_by is null);
$$;
revoke all on function pilot_private.word_key(text), pilot_private.word_fits(text), pilot_private.kz_day_start(), pilot_private.word_role(uuid),
  pilot_private.word_card_clean(jsonb), pilot_private.word_out(pilot_private.word_cards) from public, anon, authenticated;

create or replace function pilot_private.words_left(p uuid) returns integer language sql stable security definer set search_path to '' as $$
  select case when pilot_private.word_role(p) = 'admin' then s.per_student
    else greatest(0, s.per_student - (select count(*)::integer from pilot_private.word_asks a where a.user_id = p and a.at >= pilot_private.kz_day_start())) end
  from pilot_private.word_settings s;
$$;
revoke all on function pilot_private.words_left(uuid) from public, anon, authenticated;

-- The shared cards: all of them, or only what changed since the last look.
create or replace function public.prototype_word_cards(p_since timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare actor uuid := auth.uid();
begin
  if pilot_private.word_role(actor) is null then return jsonb_build_object('on', false, 'left', 0, 'cards', '[]'::jsonb, 'off', '[]'::jsonb); end if;
  return jsonb_build_object('on', (select enabled from pilot_private.word_settings), 'left', pilot_private.words_left(actor), 'at', now() - interval '10 seconds',
    'cards', coalesce((select jsonb_agg(pilot_private.word_out(c) order by c.id) from pilot_private.word_cards c where c.state = 'ready' and (p_since is null or c.updated_at >= p_since)), '[]'::jsonb),
    'off', case when p_since is null then '[]'::jsonb else coalesce((select jsonb_agg(c.id) from pilot_private.word_cards c where c.state <> 'ready' and c.updated_at >= p_since), '[]'::jsonb) end);
end;
$$;

-- A student asks for a card. 'go' = the function may ask the AI now; everything else is an answer without the AI.
create or replace function public.prototype_word_begin(p_word text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  actor uuid := auth.uid();
  who text := pilot_private.word_role(actor);
  k text := pilot_private.word_key(p_word);
  s pilot_private.word_settings;
  c pilot_private.word_cards;
begin
  if who is null then raise exception 'Words: not allowed' using errcode = '42501'; end if;
  if not pilot_private.word_fits(k) then raise exception 'Words: not a word' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('word|' || k, 0));
  select * into c from pilot_private.word_cards where key = k;
  if c.state = 'ready' then return jsonb_build_object('state', 'ready', 'card', pilot_private.word_out(c)); end if;
  if c.state = 'off' then return jsonb_build_object('state', 'off'); end if;
  if c.state = 'no' and c.updated_at > now() - interval '30 days' then return jsonb_build_object('state', 'no', 'maybe', c.maybe); end if;
  if c.state = 'work' and c.updated_at > now() - interval '90 seconds' then return jsonb_build_object('state', 'wait'); end if;
  select * into s from pilot_private.word_settings;
  if not s.enabled then raise exception 'Words: off' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('word-asks', 0));
  if who <> 'admin' and pilot_private.words_left(actor) <= 0 then raise exception 'Words: limit' using errcode = '23514'; end if;
  if (select count(*) from pilot_private.word_asks a where a.at >= pilot_private.kz_day_start()) >= s.per_day then raise exception 'Words: day limit' using errcode = '23514'; end if;
  insert into pilot_private.word_cards as w (key, created_by) values (k, actor)
    on conflict (key) do update set state = 'work', maybe = null, created_by = actor, updated_at = clock_timestamp()
    returning * into c;
  insert into pilot_private.word_asks (card_id, user_id) values (c.id, actor);
  return jsonb_build_object('state', 'go', 'id', c.id, 'word', k);
end;
$$;

-- For the Edge Function only. An error gives the try back.
create or replace function public.prototype_word_finish(p_id bigint, p_card jsonb, p_maybe text, p_error text, p_usage jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c pilot_private.word_cards;
begin
  select * into c from pilot_private.word_cards where id = p_id and state = 'work' for update;
  if not found then return jsonb_build_object('state', 'failed'); end if;
  if p_error is not null then
    delete from pilot_private.word_asks a where a.card_id = p_id and a.user_id = c.created_by and a.at >= c.updated_at - interval '1 minute';
    delete from pilot_private.word_cards where id = p_id;
    return jsonb_build_object('state', 'failed');
  end if;
  update pilot_private.word_cards set state = case when p_card is null then 'no' else 'ready' end,
    card = case when p_card is null then null else pilot_private.word_card_clean(p_card) end,
    maybe = case when p_card is null and pilot_private.word_fits(pilot_private.word_key(p_maybe)) and pilot_private.word_key(p_maybe) <> key then pilot_private.word_key(p_maybe) end,
    usage = p_usage, updated_at = clock_timestamp()
    where id = p_id returning * into c;
  return case when c.state = 'ready' then jsonb_build_object('state', 'ready', 'card', pilot_private.word_out(c)) else jsonb_build_object('state', 'no', 'maybe', c.maybe) end;
end;
$$;

-- For the admin: all cards, the switch and the limits.
create or replace function public.prototype_word_admin() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if pilot_private.desk_of(auth.uid()) is null then raise exception 'Admin access required' using errcode = '42501'; end if;
  return (select jsonb_build_object('on', s.enabled, 'perStudent', s.per_student, 'perDay', s.per_day,
    'today', (select count(*) from pilot_private.word_asks a where a.at >= pilot_private.kz_day_start()),
    'cards', coalesce((select jsonb_agg(pilot_private.word_out(c) || jsonb_build_object('off', c.state = 'off') order by c.created_at desc)
      from (select * from pilot_private.word_cards w where w.state in ('ready', 'off') order by w.created_at desc limit 3000) c), '[]'::jsonb))
    from pilot_private.word_settings s);
end;
$$;
create or replace function public.prototype_word_settings(p_on boolean, p_per_student integer, p_per_day integer) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if pilot_private.desk_of(auth.uid()) is null then raise exception 'Admin access required' using errcode = '42501'; end if;
  update pilot_private.word_settings set enabled = coalesce(p_on, enabled), per_student = coalesce(p_per_student, per_student), per_day = coalesce(p_per_day, per_day);
end;
$$;
-- The word itself stays; an edited card is no longer marked as "made by the AI".
create or replace function public.prototype_word_edit(p_id bigint, p_card jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c pilot_private.word_cards;
begin
  if pilot_private.desk_of(auth.uid()) is null then raise exception 'Admin access required' using errcode = '42501'; end if;
  update pilot_private.word_cards w set card = pilot_private.word_card_clean(p_card || jsonb_build_object('en', w.card->>'en')), edited_by = auth.uid(), updated_at = clock_timestamp()
    where w.id = p_id and w.state in ('ready', 'off') returning * into c;
  if not found then raise exception 'Card not found' using errcode = '42501'; end if;
  return pilot_private.word_out(c);
end;
$$;
-- A deleted card is hidden from everybody and is not made again; it can be brought back.
create or replace function public.prototype_word_drop(p_id bigint, p_off boolean) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if pilot_private.desk_of(auth.uid()) is null then raise exception 'Admin access required' using errcode = '42501'; end if;
  update pilot_private.word_cards set state = case when p_off then 'off' else 'ready' end, updated_at = clock_timestamp() where id = p_id and state in ('ready', 'off');
  if not found then raise exception 'Card not found' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.prototype_word_cards(timestamptz), public.prototype_word_begin(text), public.prototype_word_finish(bigint, jsonb, text, text, jsonb), public.prototype_word_admin(),
  public.prototype_word_settings(boolean, integer, integer), public.prototype_word_edit(bigint, jsonb), public.prototype_word_drop(bigint, boolean) from public, anon, authenticated, service_role;
grant execute on function public.prototype_word_cards(timestamptz), public.prototype_word_begin(text), public.prototype_word_admin(),
  public.prototype_word_settings(boolean, integer, integer), public.prototype_word_edit(bigint, jsonb), public.prototype_word_drop(bigint, boolean) to authenticated;
grant execute on function public.prototype_word_finish(bigint, jsonb, text, text, jsonb) to service_role;
