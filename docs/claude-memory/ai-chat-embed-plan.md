---
name: ai-chat-embed-plan
description: Plan (2026-12-18, nothing built) - the client's own AI speaking service goes into Level Line as a section through iframe + SSO + postMessage; the admin gives access
metadata:
  type: project
---

The client already has a working AI conversation service for English (own development: Vue 3, NestJS, PostgreSQL, Redis, MinIO, Docker Compose, Caddy; has speech in and out). It stays on their server; we embed it.

Agreed direction: a menu section «Чат с ИИ», iframe + one sign-in: our Supabase Edge Function signs a short JWT, passed by postMessage with exact origins; their backend checks it and creates the student. The owner decided: the ADMIN gives access to this chat.
Waiting for: link to their service, developer contact, permission in frame-ancestors, no dependence on third-party cookies (iPhone).
Not in «Ближайшие изменения», so by the document it is paid separately.

**How to apply:** access must be checked on the server when the token is issued, not only by hiding the menu. Related: [[roles-and-final-test-plan]], [[client-contract-doc]], [[ask-before-any-action]].

Saved 2026-12-18, the owner: «мы это будем делать, потом будем обсуждать» - decided to do, but wait for a new go-ahead; nothing is built.

Details proposed by me:
- Token: JWT ES256, 5 minutes, fields iss, aud, sub (student id), name, exp, jti; renewed by itself; they get only the public key. One NestJS endpoint on their side checks it and signs the student in, session and one-time jti in their Redis, no cookies.
- Access: closed for everybody by default; the admin opens it for a group or for one student (the student's setting wins), with an optional end date; the curator only sees who has it. Until roles exist the buttons sit with the teacher.
- Fallback: a message and a button «Открыть в новой вкладке» if their service does not answer. Later: send level and lesson topic, get minutes and mistakes back.
- First step without waiting for them: our part on the computer with a stub page instead of their AI.
- Their developer writes Kazakh and is experienced; the owner is a beginner and wants ready messages in Kazakh with a Russian translation. Whether the developer agreed to do the endpoint is not known yet.
- Who pays for their server and AI, and how many students can talk at once, is still to be asked.

2026-12-19: the owner named the section «Чат с ИИ» (not «Говорить с ИИ»).
