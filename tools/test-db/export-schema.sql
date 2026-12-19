-- Reads ONLY the structure of the database (tables, functions, rules). No rows of any table, changes nothing.
-- Run in the Supabase SQL editor of level-line-pilot; the one cell of the result is the structure as JSON.
with ns as (select oid, nspname from pg_namespace where nspname in ('public', 'pilot_private', 'pilot_policy')),
rel as (select c.*, n.nspname from pg_class c join ns n on n.oid = c.relnamespace
  where not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e'))
select jsonb_build_object(
  'version', current_setting('server_version'),
  'extensions', (select jsonb_agg(jsonb_build_object('name', e.extname, 'schema', n.nspname) order by e.extname) from pg_extension e join pg_namespace n on n.oid = e.extnamespace),
  'schemas', (select jsonb_agg(jsonb_build_object('name', n.nspname, 'acl', n.nspacl::text) order by n.nspname) from pg_namespace n join ns using (oid)),
  'types', (select jsonb_agg(jsonb_build_object('name', n.nspname || '.' || t.typname, 'labels', (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid))) from pg_type t join ns n on n.oid = t.typnamespace where t.typtype = 'e'),
  'sequences', (select jsonb_agg(nspname || '.' || relname) from rel where relkind = 'S'),
  'tables', (select jsonb_agg(jsonb_build_object('schema', nspname, 'name', relname, 'kind', relkind, 'rls', relrowsecurity, 'force', relforcerowsecurity, 'acl', relacl::text, 'options', reloptions,
      'columns', (select jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'notnull', a.attnotnull, 'identity', a.attidentity, 'generated', a.attgenerated, 'acl', a.attacl::text,
        'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where a.attrelid = rel.oid and a.attnum > 0 and not a.attisdropped)) order by nspname, relname)
    from rel where relkind in ('r', 'p')),
  'views', (select jsonb_agg(jsonb_build_object('name', nspname || '.' || relname, 'sql', pg_get_viewdef(oid), 'acl', relacl::text)) from rel where relkind in ('v', 'm')),
  'constraints', (select jsonb_agg(jsonb_build_object('table', r.nspname || '.' || r.relname, 'name', k.conname, 'type', k.contype, 'sql', pg_get_constraintdef(k.oid)) order by r.nspname, r.relname, k.conname) from pg_constraint k join rel r on r.oid = k.conrelid),
  'indexes', (select jsonb_agg(pg_get_indexdef(i.indexrelid)) from pg_index i join rel r on r.oid = i.indrelid where not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid)),
  'functions', (select jsonb_agg(jsonb_build_object('name', n.nspname || '.' || p.proname, 'args', pg_get_function_identity_arguments(p.oid), 'acl', p.proacl::text, 'sql', pg_get_functiondef(p.oid)) order by n.nspname, p.proname)
    from pg_proc p join ns n on n.oid = p.pronamespace where p.prokind in ('f', 'p') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  'triggers', (select jsonb_agg(jsonb_build_object('table', c.oid::regclass::text, 'enabled', t.tgenabled, 'sql', pg_get_triggerdef(t.oid))) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid join ns n on n.oid = p.pronamespace where not t.tgisinternal),
  'policies', (select jsonb_agg(to_jsonb(p)) from pg_policies p where p.schemaname in ('public', 'pilot_private', 'storage')),
  'buckets_columns', (select jsonb_agg(column_name || ' ' || data_type) from information_schema.columns where table_schema = 'storage' and table_name = 'buckets')
) as structure;
