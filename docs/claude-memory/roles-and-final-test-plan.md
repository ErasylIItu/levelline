---
name: roles-and-final-test-plan
description: Plan agreed in talk on 2026-12-18 (nothing built yet) - admin / curator / student roles and a final test with a pass mark set by the admin
metadata:
  node_type: memory
  type: project
  originSessionId: bd6c99dd-0ea6-4dce-a4a0-f11088260baf
  modified: 2026-12-18T12:57:23.420Z
---

Discussed 2026-12-18, the owner said «ничего не начинай»; start only after a clear «начинай».

Owner's decisions:
- Roles: admin (classes, students, lessons, assigns a curator to every class), curator (sees own classes, students, materials, rating; changes nothing; gives feedback), student (as now).
- Admin sign-up needs approval: a letter goes to levelline26@gmail.com. Curators need no approval; the admin adds them to a class by email.
- Final test of a lesson: no 3 attempts; «закончить тест» shows the score and the student's right and wrong marks, never the right answers; below the pass mark a button «Сдать заново». The admin sets the pass mark for each test (e.g. 12 of 15).
- Lesson access stays open / closed / by progress; the final test decides only for «по прогрессу».

My proposals, not confirmed: no «Куратор» choice at sign-up (invited email becomes curator), all admins share the same classes and lessons, the main account becomes admin and other teachers curators, curator may also give marks, retake shuffles questions, best score in the rating, lessons already open stay open.

**Why:** the site changed from teacher/student to a school with several groups.
**How to apply:** restrictions must be in the database, not only hidden buttons; right answers of a final test must not reach the browser. Closes the hole in [[security-check]]. Related: [[ask-before-any-action]], [[edvibe-parity-plan]].

Added 2026-12-18:
- The owner confirmed: entonistiv@gmail.com (holds all 77 lessons) is HIS OWN TEST account, not the client's; HANDOVER.md still calls it the school owner's account, which is wrong. The client will register separately as an admin.
- The owner asked for a user agreement at sign-up. Proposed: agreement + privacy policy in Kazakh and Russian, required tick box, date and version saved; a lawyer in Kazakhstan must check it (also where the data may be stored); the client's company details are needed.
- Proposed, not confirmed: lessons, classes and students belong to a shared school space "Level Line", not to one account, so the client admin sees the 77 lessons at once; back up before the move.
- The owner's idea: one marathon holds all lessons; inside it groups = one curator + their students (no separate classes).
- The owner's idea: at the end of every lesson a student can leave a review of the lesson; only the curator and the admin see it, never other students.
- Only lessons go to the client's admin account, no student data from the test account.
- Client document: «Ближайшие изменения.docx» on the Desktop, moved there by the owner, who also edits it by hand: change the file in place, never rebuild it (Word, written in the owner's voice); keep it in step with the plan.
- The owner's idea: a questionnaire before the first lesson (about me, goal, finish date, own level) and again after the last one, shown side by side. The admin writes the questions and decides whether it also has a test / voice / text or is only a questionnaire.
- The owner's idea (2026-12-18): AI in «Сөздік»: when a student searches a word that is not in the base, AI makes its card by the same template (KZ/RU translation, examples, synonyms, collocations); saving it to the shared base for everyone. In «Ближайшие изменения».
- Word repetition, agreed 2026-12-18 (in «Ближайшие изменения»): 3 x «Знаю» on days in a row -> 7, 14, 30, 60 days -> learned; «Не знаю» resets the count, shows again at the end of the session and tomorrow; a forgotten known word returns after 2 right answers with half the old interval; 4 x «Не знаю» -> «Трудные слова»; max 20 a day. Writing the word before «learned» is postponed. Now: words.js SRS [0,1,2,4,7,14,30], a wrong answer resets to 0 (markWord).
