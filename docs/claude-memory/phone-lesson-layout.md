---
name: phone-lesson-layout
description: "How a student's lesson looks on a phone (live r49) - no side margins, no menus, word bank follows the screen; Figma mockups the user approved"
metadata:
  node_type: memory
  type: project
  originSessionId: 4418ea7e-e249-4a88-8b93-dc2e0398a70b
  modified: 2026-12-12T21:42:22.872Z
---

Agreed and live 2026-12-13 as r49. Only the student's lesson, only small screens; teacher pages and desktop are unchanged.
- Up to 600px: no section and exercise frames, 16px sides, light strips between exercises.
- Up to 960px: `body.in-lesson` hides the top bar, side and bottom menus; `.lesson-bar` has only "back" (to the page the student came from) and the lesson name.
- Up to 960px: the word bank of `gap_drag`, `pic_drag`, `columns` sticks under the bar while words are left; more than three lines becomes a strip swiped sideways (`fitBanks` in exercises.js).

Mockups: https://www.figma.com/design/UAeC0bjtWYDS4OCn4vlPOu (pages "Телефон", "Урок без меню", "Слова едут за экраном"). Not checked on a real phone by me.

**Why:** the user found pictures small, menus in the way, and had to scroll back up for the words.
**How to apply:** for visible layout changes the user wants to see Figma first, then says yes. Sticky scroll in Figma can only be switched on in the Prototype panel, not through the plugin API. Related: [[edvibe-parity-plan]], [[ask-before-any-action]].

Since r70 (2026-12-16) the word bank follows the screen on computers too (min-width 961px, capped at 34vh, scrolls inside), for students and teachers; placed words stay crossed out there. The owner approved this from a text plan, without Figma.
