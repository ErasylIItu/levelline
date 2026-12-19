---
name: deploy-target-levelline
description: "Level Line site now deploys to Cloudflare Pages project \"levelline\" in the client's account (levelline26), not \"prototip\""
metadata:
  node_type: memory
  type: project
  originSessionId: 047a5a96-a4bb-4db1-adc6-23f093437a3e
  modified: 2026-12-04T13:44:49.450Z
---

Since 2026-12-04 the live Level Line site is https://levelline.pages.dev — Cloudflare Pages project `levelline` in the client's Cloudflare account (levelline26@gmail.com, account 231f76ba0c490c4a44dc7b1d9da9cad0). Wrangler on this PC is logged into that account.

Deploy: `bash tools/deploy/deploy.sh r55 r56` (checks syntax, changes the ?v= tags, copies only site files, runs wrangler for project `levelline`, compares live files). Only after the user's «да».

The old project `prototip` (prototip-eoi.pages.dev) stays in the user's personal Cloudflare account; wrangler no longer has access to it. Supabase Auth Site URL = https://levelline.pages.dev/, redirect URLs list both addresses.

**Why:** the user moved hosting to the client's work account.
**How to apply:** every deploy goes to `levelline`; don't deploy to `prototip` or re-login to the old account unless the user asks.

Never deploy the project folder itself (the script makes a clean copy). Right after a deploy single files can answer 500 for a short time; recheck before worrying.
