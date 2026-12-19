---
name: lion-mascot-path
description: "Agreed redesign of the student path with a 3D lion mascot - decisions, Figma mockup page, what waits for approval (2026-12-15)"
metadata:
  node_type: memory
  type: project
  originSessionId: d5c55cf0-63ad-4ab8-b7ba-b1f6e49b8cd5
  modified: 2026-12-14T19:56:35.701Z
---

Mockup made 2026-12-15 in Figma file UAeC0bjtWYDS4OCn4vlPOu, page "Зимний путь и львёнок" (node 29:236): path, lesson, congratulation; desktop and phone. The path from that page was rejected as boring; the current path mockup is on page "Путь: кнопки и районы" (node 38:236). Not approved yet, nothing on the site changed.

**2026-12-15: the user decided NOT to make a 3D lion («не будем делать 3д») after hearing it weighs more on phones. The lion stays a picture; offered instead: a moving lion made of picture layers in the lesson (eyes follow the cursor, click reaction) - not confirmed yet. Lines below about real 3D are outdated.**

User's decisions:
- The lion must be real 3D and realistic; pictures in the mockup only hold its place. The 3D model itself is not made and who makes it (AI service or artist) is undecided.
- The path is a road of topics (To be, Past Simple...), each with its own number of sections; each level has its own city; snow stays because it is winter.
- No Level Dollars, no Green Card.
- Lesson: lion sits with a book, eyes follow the cursor, reacts to a click. After «Закончить урок» a congratulation.
- Everything in Kazakh, Russian and English.
- City background: the user chose AI generation in Figma over a free real photo.

- Path style (2026-12-15, after two rejected tries: a thin road on a real photo, and a photo of a park road): like Duolingo. Big round 3D buttons in a zigzag over evening winter New York, site violet palette, Statue of Liberty, US flag, snow, many details, made for teenagers and not for small children. Stages = districts (Manhattan, Central Park, Times Square).
- Pictures for it come from ChatGPT in the user's Chrome, at the user's request; the originals are in Downloads.
- Long classes (20-30 lessons), shown 2026-12-15 on Figma page "Путь: 30 уроков" (node 43:236), not approved yet: stages of 5-6 lessons, only the current stage open, the others are collapsed bars that open on click; districts Manhattan, Central Park, Brooklyn, Grand Central, Broadway, Times Square last. Grand Central and Broadway pictures are not made yet. Today the site ends a stage only at a final test (classPath), so a class without tests is one stage; an automatic split is needed.
- Path background: the user likes the city pictures (do not change them) but found the plain snow below empty and the edge between them too visible. Brooklyn on the same Figma page now is one continuous street: the original city on top, below it the same snowy ground with objects at the sides and a small square for the stage test. Made by asking ChatGPT to extend the picture downwards, then joining the original back; the middle can be lengthened for more lessons. The other districts still have the old split background.

- Built in the project code 2026-12-15 at the user's «го в том же стиле реализуй» (deployed with r53 on 2026-12-15): `prototype-r21/path.js` (student page `#/s/path`, menu item «Мой путь», bottom bar item instead of «Материалы» on phones), pictures in `media/ui/path`, styles at the end of `styles.css`. Street = pieces city / a (own first row) / x (first row as a guest) / b / end, d = computer, p = phone; heights in `STREET` must match the files. Districts Manhattan, Central Park, Brooklyn repeat, the last stage is always Times Square.
- Classes have 80-90 lessons with uneven sections (8, 7, 3...). The teacher marks a section start in the lesson menu («Начать новый раздел»); stored on the class as `class.stages = { lessonId: name }`, so no database change. Without marks: stage ends at a final test, runs over 8 lessons are split by about 6. Over 6 stages the path folds.
- Built 2026-12-15 (files r53, DEPLOYED to levelline.pages.dev 2026-12-15 at the user's «да»): `prototype-r21/lion.js` = lion with a book in the STUDENT lesson (layers `media/ui/lion/{tail,body,head,lids}.webp`, eyes drawn in SVG; look at cursor/touch, blink, click reaction, reaction to a done task) and `lionParty()` = congratulation window after «Закончить урок» (jump lion; cup lion when the stage or class is finished). Phone: only his head in the lesson top bar. Styles at the very end of `styles.css`. He must not say whether an answer is right (classes can hide answers).
- Still open: more cities, check on a real phone and as a real student (the class has 19 lessons).

**Why:** the user called their own first picture too cartoonish and "ИИ-шно"; wants calm and realistic.
**How to apply:** rich but not babyish; a plain, calm, empty page is "boring" to the user. The NY cap logo was replaced with the school's "L" (trademark). Deploy only after the user's «да». Related: [[phone-lesson-layout]], [[ask-before-any-action]].

- Achievements on «Мой путь» = postage stamps on an old envelope ("AMERICAN DREAM"), made 2026-12-15 one-to-one from the user's own picture (r54, deployed to levelline.pages.dev 2026-12-15 at the user's «да»): `stampCard()` in path.js, pictures `media/ui/stamps/<name>.webp` (colour = received) and `<name>-pale.webp` (lilac ink = not yet), `paper.webp`; the block adapts by its own width (container queries). Stamps and paper drawn by ChatGPT from the user's picture.
