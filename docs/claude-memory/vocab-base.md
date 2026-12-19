---
name: vocab-base
description: "Plan for the 9706-word EN/KZ/RU base in the student section «Сөздік» — order of languages, where data goes, what the current code does"
metadata:
  node_type: memory
  type: project
  originSessionId: bd6c99dd-0ea6-4dce-a4a0-f11088260baf
  modified: 2026-12-15T17:29:03.061Z
---

Built and tested locally 2026-12-15 (`prototype-r21/vocab.js`, `prototype-r21/vocab/`, `tools/vocab/`), after the user approved the mockup. Live since r57 (2026-12-15), not committed at that moment: check git log. Since r58 a press on a word opens its meaning right under it, on the same page (user's request, after the Onebilim example); do not send them to another page for a meaning. Not tried on a real phone; the server's size limit for personal data (`prototype_save_personal`) was not checked.

- **Sources:** `C:\Users\erasy\Downloads\vocab-kz.json` (9706 cards, for the site), made from `IELTS-final-EN-RU-KZ.xlsx` (source table). Brief: `ЗАДАНИЕ.md` in the same folder. Example of the word page: the user's own other site IELTS Prep (`в.pdf`).
- **Language order (user, overrides ЗАДАНИЕ.md):** English first, Kazakh second and more prominent than Russian (bigger/bolder), Russian third and visible. Take the layout from IELTS Prep but in Level Line style.
- **User asked for:** typo-tolerant suggestions (`afforf` → `afford`). Tested on the base: edit distance in the browser finds the right word first, no AI needed.
- **In the approved mockup:** base as static files on Cloudflare, not Supabase; a third tab with the whole base by level; trainer asks Kazakh → English by default.
- **Before the change:** `words.js` word = `{id, term, tr, pic, lvl, due, added, lesson, lang}`, one translation only; auto-translate is a 117-word EN→RU list `DICT` in `core.js`, also used for wrong answers in games; personal words are saved whole to Supabase on every change (`prototype_save_personal`), so keep only a link to the base card there.
- **Traps:** `i18n.js` translates any Cyrillic text on the page, so base text needs `translate="no"`; students have no CEFR level on the site; 197 groups of English words share the same Kazakh translation; examples are IELTS-style even for A1.

**Why:** the school's students are Kazakh speakers, so Kazakh must beat Russian.
**How to apply:** follow this order in cards, lists, search and games. See [[ask-before-any-action]], [[deploy-target-levelline]], [[capacity-and-plans]].
