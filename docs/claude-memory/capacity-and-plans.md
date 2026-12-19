---
name: capacity-and-plans
description: Supabase org is Pro; on real lessons after the SQL fix the site holds ~800 simultaneous students and fails at ~890 (2026-12-12 retest); was ~150
metadata:
  type: project
---

Supabase org Level-Line is on the Pro plan (checked 2026-12-12). Live project level-line-pilot runs on Micro-size compute in Seoul. A second project "levelline main" (Singapore) is also active and is not referenced by the site code.

Load tests are in the repo root (`loadtest-report-*.json`, script `tools/loadtest.mjs`): 500 students + 5 teachers for 60 min on 2026-12-06 had no errors in lesson loading or answers; sign-in was the weak point (429, per-IP limit, all test traffic came from one IP).

**The 500-student result is outdated.** On 2026-12-12 a copy of the real A2 class (19 lessons, 749 kB workspace) with gap-by-gap checks gave: fine to ~150 students at once, noticeable delay at 200 (answer 1.7 s, lessons 5.8 s), 6-11 s at 300, failures from ~390; the 1000-student run stopped itself after 13 min. Cause: `pilot_private.prototype_assignment` returns the whole workspace jsonb, so every prototype_*_try / submit call decompresses the full class (~40 ms CPU each). Fix is LIVE since 2026-12-13 migrations `workspace_pieces` + `fast_answers`: a trigger splits the workspace into `pilot_private.workspace_core` / `workspace_lessons`, students' requests read only those (state 241 -> ~18 ms, assignment 5 -> 0.4 ms in a warm session). Retest the same day (`loadtest-report-k2.json`, ramp towards 1000, 10 classes of 100): no errors and answers ~0.21 s, lessons ~0.8 s up to ~870 students; one slow spell at ~812 when all 10 teachers saved at once (lessons ~4-5.5 s, no errors); collapse at ~890 (statement timeouts, 60 s waits), auto-stopped at 40.9 min with 947 signed in. 1000 was never held, and no level was held for a long time (ramp only). Cause seen in the Supabase dashboard (Observability > Database, 2026-12-12): memory, not CPU. Micro has 929 MB; at ~350 students RAM was 90% used and commitment 1.53 of 1.91 GB, at the collapse commitment passed the limit (2.0-2.3 GB) and swap filled, CPU was only ~37-41%. Fix to buy: Small compute (2 GB, $15 instead of $10 a month, under ~2 min downtime). Safe figure to quote: 500 for about an hour; 3-4 hours never tested.

Hardening of 2026-12-12 (asked by the user: "сделай максимум"): DB migration `class_marks` is LIVE (a student's answer no longer locks the teacher's sync_marks row; prototype_version = own mark + sum over class_marks; old pilot_* functions closed to browsers). Site code is version r47, deployed 2026-12-12 (in git since 17b1761): `prototype-r21/recordings.js` (voice kept in IndexedDB until the server has it), retries + 25 s timeouts and unsaved teacher edits in cloud.js, calmer polling in main.js, 64 kbit/s voice. Gap/word checks are deliberately NOT auto-repeated after a lost answer (it would cost the student a try).

Still open: Small compute, Brevo free 300 emails/day (Supabase limits were raised 2026-12-12 to 500 emails/h and 300 code checks per 5 min per IP), own domain, storage files not in backups, long 3-4 h test. Egress is tiny, spend cap is on. Test accounts and helpers were removed.

Email goes through Brevo SMTP with a gmail.com sender (spam risk); no own domain yet.

**Why:** the user asks how many users fit and what to buy.
**How to apply:** start from these measurements, do not say load was never measured. Related: [[answer-storage]], [[deploy-target-levelline]].
