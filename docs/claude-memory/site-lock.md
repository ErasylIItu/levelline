---
name: site-lock
description: levelline.pages.dev is OPEN to everyone since r73 (2026-12-16, SITE_LOCK.on = false in main.js); how the old lock worked and how to close it again
metadata:
  node_type: memory
  type: project
  originSessionId: 6c421c60-444b-424a-8fab-1c00252992b2
  modified: 2026-12-11T19:47:53.899Z
---

**OPEN since r73 (2026-12-16), at the owner's request. To close again: `on: true` and redeploy.**

Before that, from 2026-12-10 (deploy r35), the live site showed "Сайт уақытша жабық" to everyone. `SITE_LOCK` at the top of `render()` in prototype-r21/main.js:
- `allow`: SHA-256 hashes of emails allowed in: the user's personal email, plus entonistiv@gmail.com (the owner's teacher account, added 2026-12-12, deploy r38); others who sign in see the closed page with "Шығу".
- `key`: SHA-256 of the secret door key. The sign-in page shows only after the owner opens `https://levelline.pages.dev/#/open/0P4YUgRQ1-uR` once per browser (sets localStorage `levelline:owner-door`). Registration is closed.
- Reopen the site: `on: false` and redeploy.

Cloudflare Access was tried first but Zero Trust Free asks for a card; the user chose "without a card".

**Why:** the user wants only themselves to have access while the site is being reworked.
**How to apply:** when the user asks to open the site or add someone, edit SITE_LOCK (add a hash, or turn it off) and redeploy. Related: [[deploy-target-levelline]].
