---
name: roles-and-final-test-plan
description: admin / curator / student roles (stage 1), final test (stage 2) and lesson reviews (stage 3, questionnaire postponed) - all built on the local test copy 2026-12-19, NOT live
metadata:
  node_type: memory
  type: project
  originSessionId: bd6c99dd-0ea6-4dce-a4a0-f11088260baf
  modified: 2026-12-19T17:00:02.448Z
---

**State 2026-12-19:** the owner said to build all planned functions now in the present design and change the design later. Stage 1 is coded and tested on the test copy, uncommitted and not live; release order is in HANDOVER.md part 11, the guard file docs/НЕ-ВЫКЛАДЫВАТЬ.md blocks deploy.sh. Stage 2 (final test: unlimited attempts, right/wrong marks, no right answers, «Сдать заново», results per group) is built there too, migration 20261219000200. Next is stage 3 (questionnaire and lesson reviews). The word is «студент», not «ученик», and «группа», not «класс».

**Owner, 2026-12-19, replaces «one marathon»:** never say «марафон» on the site; the section is «Курсы» and the admin can add several courses, each with its own lessons and groups (built on the test copy the same day). The role buttons on the sign-in page have no description texts.

Owner's decisions:
- Roles: admin (classes, students, lessons, assigns a curator to every class), curator (sees own classes, students, materials, rating; changes nothing; gives feedback), student (as now).
- Admin sign-up needs approval: a letter goes to levelline26@gmail.com. Curators need no approval; the admin adds them to a class by email.
- Final test of a lesson: no 3 attempts; «закончить тест» shows the score and the student's right and wrong marks, never the right answers; below the pass mark a button «Сдать заново». The admin sets the pass mark for each test (e.g. 12 of 15).
- Lesson access stays open / closed / by progress; the final test decides only for «по прогрессу».

My proposals, not confirmed: no «Куратор» choice at sign-up (invited email becomes curator), all admins share the same classes and lessons, the main account becomes admin and other teachers curators, curator may also give marks, retake shuffles questions, best score in the rating, lessons already open stay open.

**Why:** the site changed from teacher/student to a school with several groups.
**How to apply:** restrictions must be in the database, not only hidden buttons; right answers of a final test must not reach the browser. Closes the hole in [[security-check]]. Related: [[ask-before-any-action]], [[edvibe-parity-plan]].

Added 2026-12-18:
- The owner confirmed: entonistiv@gmail.com (holds all 77 lessons) is HIS OWN TEST account, not the client's; HANDOVER.md says so too. The client will register separately as an admin.
- The owner asked for a user agreement at sign-up. Proposed: agreement + privacy policy in Kazakh and Russian, required tick box, date and version saved; a lawyer in Kazakhstan must check it (also where the data may be stored); the client's company details are needed.
- Proposed, not confirmed: lessons, classes and students belong to a shared school space "Level Line", not to one account, so the client admin sees the 77 lessons at once; back up before the move.
- The owner's idea: one marathon holds all lessons; inside it groups = one curator + their students (no separate classes).
- The owner's idea: at the end of every lesson a student can leave a review of the lesson; only the curator and the admin see it, never other students.
- Only lessons go to the client's admin account, no student data from the test account.
- Client document: «Ближайшие изменения.docx» on the Desktop, moved there by the owner, who also edits it by hand: change the file in place, never rebuild it (Word, written in the owner's voice); keep it in step with the plan.
- The owner's idea: a questionnaire before the first lesson (about me, goal, finish date, own level) and again after the last one, shown side by side. The admin writes the questions and decides whether it also has a test / voice / text or is only a questionnaire.
- The owner's idea (2026-12-18): AI in «Сөздік»: when a student searches a word that is not in the base, AI makes its card by the same template (KZ/RU translation, examples, synonyms, collocations); saving it to the shared base for everyone. In «Ближайшие изменения».
- Word repetition, agreed 2026-12-18 (in «Ближайшие изменения»): 3 x «Знаю» on days in a row -> 7, 14, 30, 60 days -> learned; «Не знаю» resets the count, shows again at the end of the session and tomorrow; a forgotten known word returns after 2 right answers with half the old interval; 4 x «Не знаю» -> «Трудные слова»; max 20 a day. Writing the word before «learned» is postponed. Now: words.js SRS [0,1,2,4,7,14,30], a wrong answer resets to 0 (markWord).
- 2026-12-19: deletion of voice recordings 3 months after a student finishes the course was added to «Ближайшие изменения», section 12 (marks, reviews and written answers stay); the client decides whether to delete. Nothing built.
- 2026-12-19: the owner said «сделаем все, начинай с планом». The staged plan (0 test copy, 1 roles/groups, 2 final test, 3 questionnaire/reviews, 4 words, 5 AI/agreement/voice deletion, 6 handover) is in the repo: docs/ПЛАН-ИЗМЕНЕНИЙ.md. Code starts only after the plan is approved.
- 2026-12-19, owner's decision: the sign-in page MUST have a «Куратор» button (three: Админ, Куратор, Студент); my earlier proposal to leave it out is rejected. The button gives no rights by itself: a curator sees nobody until the admin adds their email to a group.
- 2026-12-19, owner's decision: EVERY user (student, curator, admin) has a «Удалить аккаунт» button for their own account, because the law requires it. My proposals: in the profile, confirmed by password, files deleted too, the last admin must first name another; the admin's own action on others is only «Убрать из группы».
- 2026-12-19, built on the test copy: «Команда» holds the general list of curators (add by email before any group, remove, choose a group); the group window offers curators from it, free ones first; one curator may lead several groups (owner left the choice to me). The first admin can hand over with «Сделать главным» (used when the site goes to the client).
- 2026-12-19 evening: the owner stopped before stage 3 and is moving to another Claude account; the full state is in HANDOVER.md part 11. Stages 0-2 are uncommitted.
- 2026-12-19, new account: the owner said «анкету пока не трогай»: the questionnaire is POSTPONED, stage 3 is now only the lesson review. Agreed («го») with all my proposals: after «Закончить урок», in the lion window, 1-5 stars + optional comment; not required; one review per lesson, can be edited; signed with the student's name; seen only by the admin and the curator of that group; in the group a button per lesson «Отзывы: N, средняя X» with the list, plus a summary of all lessons for the admin. Test copy only.
- 2026-12-19, BUILT on the test copy (not live, uncommitted): `prototype-r21/reviews.js`, migration `20261219000300_lesson_reviews.sql` (table `lesson_reviews`; it re-creates `desk_move` and `prototype_move_student` so reviews move with the student and with the first admin), course tab «Отзывы». roles-test 150 checks ALL OK, checked in the browser as student, curator and admin. Next: stage 4 (words), unless the owner says otherwise.
- 2026-12-19, stage 4 decided: ONLY the new word repetition; the AI word card is NOT needed («у меня уже в базе 9000 слов»). The owner said ok to: 20 a day = all words together, overdue repeats first, then new ones, the rest wait; a missed day does not reset the three «Знаю»; «Трудные слова» is its own tab in «Мои слова», a word leaves it after three «Знаю» in a row; games count only when the word is due; old progress moves to the nearest new step with the same next date, nothing reset.
- 2026-12-19, extra fix asked by the owner (after stage 4): «Проверить с ИИ» on speaking/writing must also send the answer to the curator (now it reaches nobody unless the student presses «Отправить учителю»). Agreed: the AI check sends and counts the answer; a later check updates the same answer; the curator's bell only on the first send; the plain send button stays; rename «Отправить учителю» -> «Отправить куратору».
- 2026-12-19 BUILT on the test copy (not live, not committed): stage 4 in words.js (steps w.s 0-7, hard words tab, 20 a day, old lvl mapped) with tools/words-test/test.mjs; the AI-send fix via migration 20261219000400_ai_sends.sql (prototype_ai_finish saves the answer marked "ai"; prototype_ai_begin and prototype_submit accept replacing an "ai" answer) plus ai.js/exercises.js. The test copy now has a made-up AI (/__gemini in tools/test-db/server.mjs) and grpA with AI checks on. Next: stage 5.
- 2026-12-19 evening: LIVE as r75 at the owner's command («выкладывай»). Migrations 000100-000400 applied in one transaction each and recorded in the Supabase journal; functions delete-account and letters deployed (BREVO_API_KEY / MAIL_FROM not set yet, owner sets them); backup of every table before it in backups/live-2026-12-19-before-r75/ (gitignored). Main admin = entonistiv@gmail.com; arumaru954@gmail.com made second admin in the same workspace (owner's choice), its old 2 groups / 7 lessons stay hidden in its old workspace. Live check with the owner still to do. Next: stage 5.
