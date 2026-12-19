---
name: test-copy
description: Local test copy of the site with invented people (since 2026-12-19) - how to start it and what it does not cover; use it before any database or role change
metadata:
  type: project
---

`tools/test-db/`: preview config `test-copy`, or `node tools/test-db/server.mjs` -> http://127.0.0.1:8793; accounts, shared test password and mail codes on `/__test`. PGlite (Postgres 17) in memory, starts anew every time; migrations newer than 20261218000100 are applied by themselves.

**Why:** there is no test server, and roles/groups must not be tried on the live database.
**How to apply:** test every new migration here first and run `node tools/test-db/roles-test.mjs` (130 checks). Letters only appear on `/__test`. Not covered: real letters, AI, load. Uncommitted as of 2026-12-19. Plan: docs/ПЛАН-ИЗМЕНЕНИЙ.md, [[roles-and-final-test-plan]].
- A second copy can run on port 8794 (launch config `test-copy-2`, env PORT) so the owner's running copy on 8793 is not restarted; a copy started before a new migration does not have it.
- A restart loses the data: run `node tools/test-db/keep.mjs save <file>` before it and `load <file>` after it, so the owner keeps their courses (e.g. «Upper»). The state of 2026-12-19 evening is in `tools/test-db/saved-state.json`.
