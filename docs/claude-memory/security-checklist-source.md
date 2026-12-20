---
name: security-checklist-source
description: Owner pointed to learn.musaevd.ru/baza (guides «Продакшен без дыр», «Частые ошибки») as the security checklist to follow; read 2026-12-20, gaps of Level Line listed
metadata:
  type: reference
---

2026-12-20 the owner asked to learn the security lessons of https://learn.musaevd.ru/baza/ (author musaev.dev, the same as the Instagram reels about backups). Useful pages: #guide-build («Продакшен без дыр», 16 topics, 77 checks), #guide-errors (38 common mistakes), #guide-scale (backups 3-2-1). Written for Russia (152-ФЗ, РКН); for us the Kazakhstan law applies instead ([[kz-hosting-research]]).

Gaps of Level Line found against it the same day (nothing fixed yet): storage files have no backup and there is no copy outside Supabase; no outage/error alerts; upload type/size checked only in the browser (bucket limits not confirmed); the site lock is browser-side and anyone can register as admin ([[security-check]]); the Supabase MCP connected to the agent can write to the live DB (keep it read-only, writes only with the owner's yes); consent and personal-data policy not done (stage 5).
