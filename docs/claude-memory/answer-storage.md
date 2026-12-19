---
name: answer-storage
description: "Where student answers, audio, photos live in Supabase (level-line-pilot) and the size snapshot from 2026-12-10"
metadata:
  node_type: memory
  type: project
  originSessionId: 6c421c60-444b-424a-8fab-1c00252992b2
  modified: 2026-12-10T09:42:05.932Z
---

Student answers (essays, auto-checked results, comments) are rows in `pilot_private.prototype_responses` (jsonb `answer`) in Supabase level-line-pilot `izquloyftswhpxkkdvoa`. Voice recordings and photo answers go to Storage bucket `answers` (path `answers/<student uid>/...`, the row keeps a `storage:` link); teacher's lesson files go to bucket `lesson-media`.

Snapshot on 2026-12-10: database 18 MB, 79 answer rows (1.8 MB), `answers` bucket 12 files / 1.2 MB (~100 KB per voice answer), `lesson-media` 14 files / 9.4 MB. No base64 media inside rows.

**Why:** the user worries that accumulating answers could overload the server; growth is limited by plan quotas (storage, database, traffic), not by the server freezing.
**How to apply:** when asked about capacity, re-run the size query and compare with the plan's quotas; the first limit to watch is Storage (audio). Related: [[deploy-target-levelline]].

Rows are keyed by `exercise_id`, not by lesson: to check whether a lesson has answers, take its exercise ids from the workspace first (searching rows for the lesson id always gives 0).
