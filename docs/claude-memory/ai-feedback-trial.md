---
name: ai-feedback-trial
description: AI feedback for Speaking/Writing, trial started 2026-12-16 with the user's free Gemini 3.5 Flash-Lite key; separate local page tools/ai-trial, not on the site
metadata:
  type: project
---

The user wants instant AI feedback on Speaking (fluency, grammar, vocabulary, pronunciation) and Writing (task, grammar, vocabulary, coherence), 3 checks per lesson, judged by the student's level; the teacher stays. Source idea: https://chatgpt.com/share/6b224425-75cc-83eb-8072-99ffd606d1cb

On 2026-12-16 the user chose to try Gemini 3.5 Flash-Lite with their own free key. The trial is `tools/ai-trial/` (server on 127.0.0.1:8792, launch config `ai-trial`), no database, nothing on the live site. The key goes in `tools/ai-trial/key.txt` (git-ignored), added by the user, never in chat.

My proposals, not confirmed by the user: 3 + 3 checks (Speaking and Writing apart), corrected text opens only after the third check.

**Why:** Gemini terms (effective 2026-03-23, checked 2026-12-16) bar apps likely used by under-18s, and the free tier's content may be used by Google; so no student recordings in the trial. On 2026-12-16 the user confirmed all students are 18+, so Gemini is allowed for the site.
**How to apply:** Gemini may go on the site; before real students use it, switch to the paid tier (free-tier content may be used by Google) and keep the site 18+. Related: [[ai-provider-choice]], [[answer-storage]].

User's rule (2026-12-16): one feedback = exactly one Gemini request, no automatic repeats, because the free tier gives 15 requests a minute and 500 a day (250K tokens a minute, plenty).

Tested the same day with synthetic voices: Writing finds all mistakes; Speaking keeps grammar mistakes most of the time after the verbatim prompt, but Flash-Lite is weak at pronunciation ("sink" for "think" was missed; gemini-3.6-flash heard it). About 0.2 cents a check at the paid price. Real learner voices not tested yet.

Agreed and built on the trial page 2026-12-16: hints by steps (1st check: place + hint, 2nd: corrections, 3rd: whole corrected text), number of mistakes "was → now" as the main figure, an unchanged answer or silence is not sent, a queue of 14 a minute, and one repeat only when Google answers 503 (the exception to "one feedback = one request"). Voice wave while recording and in the player. Proposed next, not confirmed: Writing on the site with the teacher seeing the AI feedback, then Speaking («Я так не говорил» button, 3.6 Flash for pronunciation), then a mistakes diary.

Writing for the site was built on 2026-12-16 ("Да, начинай Writing") but NOT deployed and the live database NOT changed; that needs the owner's separate «да». Files: `prototype-r21/ai.js`, `supabase/functions/ai-essay/`, `supabase/config.toml`, `supabase/migrations/20261217000100_ai_essay.sql`; tests and a local stand in `tools/ai-essay-test/` (needs `npm i @electric-sql/pglite`; `REAL=1 node stand.mjs` -> http://127.0.0.1:8793/?u=S1 student, ?u=T teacher).
Order to switch on: migration, secret GEMINI_API_KEY (the owner types it in the Supabase dashboard), function with verify_jwt off, then the site; then turn it on in the class settings. Check then: prototype_save keeps `classes[].settings.ai` (its body is not in the repo), and the teacher id in `ai_teachers` is the owner's. Only teachers listed in `ai_teachers` can use it, because anyone can register as a teacher ([[security-check]]).
Found with the real Gemini: it called its own earlier correction a mistake ("We was" -> "We were" -> "We are"), so the previous advice is now sent along and such remarks are dropped.

**LIVE since r64 (2026-12-16, «просто выкладывай»):** migration applied to level-line-pilot, function `ai-essay` deployed, site r64. Off in every class until the owner turns it on; secret GEMINI_API_KEY still had to be added by the owner at that moment; no real student check done yet. Supabase CLI on this PC is now signed in (`npx supabase ... --remote=izquloyftswhpxkkdvoa`; always pass the ref, never touch levelline main). Live counts: 68 essays in 44 lessons, 186 voice tasks in 42 lessons; about 30 essays have very short prompts (Edvibe questions without gaps).
Measured tokens per check: Writing 2400-4050 (0.45-0.88 cents paid), Speaking 15-60 s 1600-3400 (0.19-0.39 cents). 400 students x 8 lessons x 6 checks is about $90 a month. The user declined testing a cheaper thinking level.

**Speaking LIVE since r65 (2026-12-16, «спикинг тож»):** voice answers use the same button, queue, table and function; own 3 checks per lesson; class setting `ai.voice`, deployed switched off. The function reads the recording from bucket `answers` with the student's login (WebM and MP4 both work with Gemini). The first 2 live essay checks by the owner succeeded the same day (1750-2070 tokens). No live voice check seen yet.

**r66 (2026-12-16), owner's request:** AI explanations must follow the site language, so one request now returns kk, ru and en together and the page picks one (checks made before r66 keep one language). The corrected text must not wait for the third check: at the 1st check it is behind a button, from the 2nd it is open. Measured: essay 547 in + 2677 out tokens (~0.7 cents), 10 s voice 909 + 1490 (~0.4 cents).

**r67 (2026-12-16), owner's request:** every lesson has its own level (`lesson.level`, chosen in the lesson editor; class level is the fallback); 49 lessons with essays or voice tasks were given levels the owner saw as a list (A1 12, A2 9, B1 14, B2 14). Useful words: 2 of the level and 2 one level higher. Pronunciation shows "you said / correct / accent", with no tongue or lip advice (owner's wish). Gemini hears better when it first writes only the sounds in IPA and the dictionary form separately; side by side it "repairs" them, and gemini-3.5-flash was worse and slower. It still misses part of the mistakes: synthetic voice tests only, no check with a real student accent.

**r72 (2026-12-16), owner's pictures and «Да, выкладывай»:** new look of the feedback: wrong in a pink box, right in a green one, explanations in italics, useful words with a bookmark that saves to «Сөздік», a purple tip block, corrected places purple. Only ai.js, styles.css and the two i18n files; server unchanged.
