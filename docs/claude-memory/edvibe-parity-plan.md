---
name: edvibe-parity-plan
description: "The user's agreed list of exercise changes to match Edvibe, in 5 stages, all done 2026-12-12, with the exact behaviour wanted"
metadata:
  node_type: memory
  type: project
  originSessionId: 4418ea7e-e249-4a88-8b93-dc2e0398a70b
  modified: 2026-12-12T10:41:19.602Z
---

Agreed 2026-12-12: make exercises work and look like Edvibe, stage by stage.

Stages 1 and 2 are live since 2026-12-12 as r39 (migration item_attempts applied first).

1. DONE. Link button type, white compact gap fields, true/false as blocks with a counter.
2. DONE. "Match words" pair by pair, new type `pic_drag` (word under picture), true/false checked on click, 2 attempts for two-option gaps, softer check of typed answers. The two-option limit reaches the stored keys only after the next save in each teacher account. Not tried with a real student account on the live site.
3. DONE, live 2026-12-12 as r40 (r41 added Google Drive videos and the YouTube start second). Bold, italic, underline, 5 text colours, 5 backgrounds: file `prototype-r21/rich.js` (own tags like `<b>`, `<t-blue>`, `<m-lilac>` inside the plain string).
4. DONE 2026-12-12. To be (lkojmg6p) and Pronouns (lync1rtc) rebuilt from Edvibe data with link buttons, picture tasks, colours; same lesson ids, new exercise ids (no student answers existed). Both are open in class A2. A typed gap with an empty answer `[]` accepts any answer on our site (Grammar Hunt uses 5 of them).
5. DONE, live 2026-12-12 as r46 (migration not_stated applied first). Embeds quizlet / miro / learningapps, third answer "Not stated" in true/false (data.ns, on by default for new exercises as the user asked, old ones unchanged), copy an exercise to another lesson, `pic_input` and `pic_select`. Quizlet and Miro link buttons in the copied lessons are embeds now. Quizlet embeds show only on the real https address, not on localhost. Miro opens zoomed in: add `moveToViewport=x,y,w,h` to the link to choose the part. Not tried with a real student account.

iSLCollective video tasks: exercise type `islcollective` live 2026-12-13 as r48 (user agreed). The 12 link buttons in the copied lessons are switched to it (2026-12-13). Answers inside these videos stay with iSLCollective, our site does not see them.

Genially on phones: window keeps 16:9 and has a full-screen button (slide lies on its side on a phone).

**Why:** the user compared screenshots and prefers Edvibe's compact look and per-item attempts; disliked big purple fields.
**How to apply:** new answer fields stay white, close to text height, colour only for right/wrong. Related: [[edvibe-source-lessons]], [[deploy-target-levelline]].
