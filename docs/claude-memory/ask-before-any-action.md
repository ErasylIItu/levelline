---
name: ask-before-any-action
description: "Before starting ANY action (even investigation: SQL queries, log reads, browser, code reads for a task), explain in Russian what I will do and ask «можно начать?»; wait for a yes"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 047a5a96-a4bb-4db1-adc6-23f093437a3e
  modified: 2026-12-05T17:13:43.618Z
---

Before starting any action, first explain in Russian what I plan to do and ask the user «можно начать?». Act only after an explicit yes. This applies to investigation steps too (SQL on Supabase, reading logs, opening the browser), not only to code changes and deploys.

**Why:** on 2026-12-05 the user interrupted me while I was already querying Supabase sessions to debug a logout complaint, and said: «запомни прежде чем начинать какое нибудь действие спроси у меня можно ли начать и обьесни что будешь делать». It strengthens the earlier rule «сперва объяснишь что понял и просишь начать ли».

**How to apply:** on a new request, reply first with: what I understood, the steps I'd take (what I'll read/run/change and where), then ask. Plain questions that need no tools can be answered directly. Direct one-off commands from the user ("удали X", "задеплой") count as the yes for that action only.
