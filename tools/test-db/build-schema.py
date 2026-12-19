# structure.json (the result of export-schema.sql) -> supabase/schema/live-2026-12-19.sql
#   python -X utf8 tools/test-db/build-schema.py <structure.json> <out.sql>
import json, re, sys
s = json.load(open(sys.argv[1], encoding='utf8')); o = []
w = o.append
q = lambda *p: '.'.join(p)
w('''-- Structure of the live database level-line-pilot (tables, functions, rules; no data), read on 2026-12-19, site version r74.
-- For an EMPTY database only: the local test copy (tools/test-db) and a new server. Never run it on the live project.
-- Needs what Supabase itself provides: roles anon, authenticated, service_role, schemas auth and storage.
-- Later files of supabase/migrations/ go on top; everything up to 20261218000100_save_part.sql is already inside.
set check_function_bodies = off;
''')
for n in s['schemas']:
    if n['name'] != 'public': w(f"create schema if not exists {n['name']};")
for x in s['sequences'] or []: w(f'create sequence {x};')
for t in s['tables']:
    cols = []
    for c in t['columns']:
        x = f"  {c['name']} {c['type']}"
        if c['identity'].strip('\0 '): x += ' generated ' + ('always' if c['identity'] == 'a' else 'by default') + ' as identity'
        elif c['generated'].strip('\0 '): x += f" generated always as ({c['default']}) stored"
        elif c['default']: x += f" default {c['default']}"
        cols.append(x + (' not null' if c['notnull'] else ''))
    w(f"\ncreate table {q(t['schema'], t['name'])} (\n" + ',\n'.join(cols) + '\n)' + (f" with ({', '.join(t['options'])})" if t['options'] else '') + ';')
for f in s['functions']: w('\n' + f['sql'].rstrip() + ';')
w('')
for k in sorted(s['constraints'], key=lambda k: 'puxcf'.find(k['type'])):
    if k['type'] in 'puxcf': w(f"alter table {k['table']} add constraint {k['name']} {k['sql']};")
for i in s['indexes'] or []: w(i + ';')
w('')
for t in s['triggers'] or []: w(t['sql'] + ';')
for t in s['tables']:
    n = q(t['schema'], t['name'])
    if t['rls']: w(f'alter table {n} enable row level security;')
    if t['force']: w(f'alter table {n} force row level security;')
for p in s['policies'] or []:
    r = p['roles']; r = r if isinstance(r, list) else r.strip('{}').split(',')
    w(f"create policy \"{p['policyname']}\" on {p['schemaname']}.{p['tablename']} as {p['permissive'].lower()} for {p['cmd'].lower()} to {', '.join(r)}"
      + (f" using ({p['qual']})" if p['qual'] else '') + (f" with check ({p['with_check']})" if p['with_check'] else '') + ';')
w('')
P = {'r': 'select', 'a': 'insert', 'w': 'update', 'd': 'delete', 'D': 'truncate', 'x': 'references', 't': 'trigger', 'm': 'maintain', 'X': 'execute', 'U': 'usage', 'C': 'create'}
def grants(kind, name, acl, cols=''):
    if acl is None: return
    w(f'revoke all on {kind} {name} from public, anon, authenticated, service_role;' if not cols else f'-- columns of {name}')
    for e in acl.strip('{}').split(','):
        m = re.fullmatch(r'"?([^=]*)=([^/]*)/.*', e)
        who, what = m[1] or 'public', [P[c] for c in m[2] if c in P]
        if who in ('public', 'anon', 'authenticated', 'service_role') and what: w(f"grant {', '.join(x + cols for x in what)} on {kind} {name} to {who};")
for n in s['schemas']:
    if n['name'] != 'public': grants('schema', n['name'], n['acl'])
for t in s['tables']:
    grants('table', q(t['schema'], t['name']), t['acl'])
    for c in t['columns']: grants('table', q(t['schema'], t['name']), c['acl'], f" ({c['name']})")
for f in s['functions']: grants('function', f"{f['name']}({f['args']})", f['acl'])
open(sys.argv[2], 'w', encoding='utf8', newline='\n').write('\n'.join(o) + '\n')
print(len(o), 'statements')
