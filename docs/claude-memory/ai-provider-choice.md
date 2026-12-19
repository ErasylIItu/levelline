---
name: ai-provider-choice
description: AI provider comparison for Writing/Speaking checks (budget $50/month), checked 2026-12-12; Gemini API terms bar apps for under-18s
metadata:
  type: project
---

User's budget for AI checks is about $50/month. My recommendation on 2026-12-12 was OpenAI (text + transcription in one account); the user has not decided yet. The site has no AI code yet.

- Gemini API terms forbid apps directed at or likely used by people under 18 (https://aistudio.google.com/docs/terms). It hears audio directly and is cheap, so it fits only if all students are 18+.
- Claude API takes text and images, no audio; Speaking would need a separate transcription service.
- OpenAI and Anthropic allow products for minors with extra safeguards.

**Why:** students' age decides whether Gemini is possible; earlier estimates in old chats assumed Gemini.
**How to apply:** ask/confirm student age before building; re-check prices. Related: [[capacity-and-plans]].

Update 2026-12-16: the user confirmed all students are 18+ and chose to try Gemini 3.5 Flash-Lite, see [[ai-feedback-trial]].

Update 2026-12-16 (evening): the owner asked what "GPT 5.2 Sol" would cost; no such model, the current one is gpt-6.2-sol ($2 in / $10 out per 1M, text and images only, no audio; gpt-transcribe $0.0045/min). Estimate with our measured Gemini token counts: ~2.6 cents a check, ~$510 a month at the maximum of 19,200 checks (400 students x 8 lessons x 6 checks), against ~$120 Gemini 3.5 Flash-Lite and ~$67 gpt-6-luna + transcription. Not decided. Same day 7 of 18 live checks failed as "busy" (Google answered 5xx twice), 5 of the last 6.

Update 2026-12-18: the owner said «мы не будем использовать Gemini. Мы, наверное, будем использовать OpenAI»: Gemini is out, OpenAI is likely but not final. The live site still runs on Gemini; nothing changed in the code. With OpenAI the voice answers would go through transcription, so judging pronunciation by sound has to be solved again.

Update 2026-12-19: OpenAI prices re-checked. At 400 students x 8 lessons x 6 checks (19,200) a month: gpt-6-luna ~$100, gpt-6.1-terra ~$340, gpt-6.2-sol ~$600 with gpt-transcribe (older ~$67 and ~$510 were lower because of other assumptions); half of that for an average month. My suggestion: gpt-6.1-terra, $200 for the first month with a limit, or luna ($60) if it passes a test in Kazakh. Only gpt-6.3-astra hears audio. Not chosen by the owner; the contract document says the AI cost is set after month one.

2026-12-19, owner asked for fresh Gemini prices again (no decision changed; code still gemini-3.5-flash-lite). Per 1M in/out: 3.5 Flash-Lite $0.30/$2.50; 3.8 and 3.6 Flash $0.75/$3.75 until 2026-12-31, then $1.50/$7.50; Hydrogen and Helium (Gemini 4) $1.50/$7.50; Neon $3/$15; Carbon $4/$20. All checked text models up to Helium accept audio. Same assumptions as the OpenAI estimate, average/maximum a month from January: Flash-Lite ~$70/$140, 3.8 Flash ~$220/$440, Flash-Lite for essays + 3.8 Flash for voice ~$150/$305.
