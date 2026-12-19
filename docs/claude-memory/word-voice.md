---
name: word-voice
description: "Owner wants recorded human voices (not AI/synthetic) for English words; options compared 2026-12-16, choice not made yet"
metadata:
  node_type: memory
  type: project
  originSessionId: e1c39cd7-d79b-441f-9de4-01a2988ebc19
  modified: 2026-12-15T22:02:05.486Z
---

The owner says the current word audio does not fit: it is the browser's built-in synthetic voice (`speak()` in core.js, differs per device). Wants a non-AI voice.

Checked 2026-12-16 against the 9706-word base ([[vocab-base]]):
- Wikimedia Commons `En-us-*.ogg` (about 24,900 files), `En-uk-*`: cover 95% of the first 1000 words, 85% of the first 3000, 51% of all, only 2% of phrases. Free, licence differs per file (public domain / CC BY-SA, so credit the authors). Commons rate-limits hard (HTTP 429).
- Forvo API: Small Business $28.95/month, 10,000 requests/day, commercial allowed, must credit Forvo; third-party sites say storing audio is forbidden (not confirmed on Forvo's own pages).
- Merriam-Webster API: free only for non-commercial use, 1000/day; commercial needs a fee by agreement.
- Oxford / Cambridge: price by request only.

Recommended: Wikimedia files stored on our site + Forvo for the missing ones. **Why:** real people, within the $50 budget. **How to apply:** wait for the owner's choice before building.
