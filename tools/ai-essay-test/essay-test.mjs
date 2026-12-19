import assert from 'node:assert/strict'; import fs from 'node:fs';
import { payload, readReply, MODEL } from 'file:///C:/Users/erasy/Desktop/%D0%BF%D1%80%D0%BE%D1%82%D0%BE%D1%82%D0%B8%D0%BF%20cloud/supabase/functions/ai-essay/essay.mjs';
const text = 'We were at school together. She like to read a books.', t3 = (kk, ru = kk, en = kk) => ({ kk, ru, en }), c = { score: 12, comment: t3('x') };
const job = { lang: 'ru', level: 'A1', task: 't', text, advice: [{ wrong: 'We was', right: 'We were' }, { wrong: 'She have 19', right: 'She is 19' }] };
const m = (wrong, right, hint = 'подсказка') => ({ wrong, right, hint: t3(hint), why: t3('w') });
const reply = o => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] });
const r = readReply(reply({ heard: true, criteria: { task: c, grammar: c, vocabulary: c, coherence: c }, praise: t3(''), mistakes: [m('We were at school', 'We are at school'), m('She like', 'She likes', 'Напишите likes'), m('She like to read', 'She likes to read'), m('not here', 'x')], words: [], improved: '', next: t3('') }), job).result;
assert.deepEqual(r.mistakes.map(x => x.wrong), ['She like to read']); assert.equal(r.total, 100); assert.deepEqual(r.mistakes[0].why, t3('w')); assert.deepEqual(r.criteria.task.comment, t3('x')); assert.equal(r.criteria.task.score, 10);
assert.deepEqual(readReply(reply({ heard: false }), job), { error: 'language' }); assert.deepEqual(readReply({}, job), { error: 'reply' }); assert.deepEqual(readReply(reply({ heard: true }), job), { error: 'reply' });
assert.ok(payload(job).contents[0].parts[0].text.includes('We was -> We were')); console.log('ok essay.mjs');
const V = { ...job, kind: 'speaking', text: 'storage:answers/u/a.webm', mime: 'audio/webm', advice: [] };
const v = readReply({ ...reply({ heard: true, transcript: 'He go to school', criteria: { fluency: c, grammar: c, vocabulary: c, pronunciation: c }, praise: t3(''), mistakes: [m('He go', 'He goes'), m('We was', 'We were')], pronunciation: [{ word: 'think', sounded: 'sink', ipa: '/θɪŋk/', tip: t3('t') }, { word: 'go', sounded: 'go', ipa: '', tip: '' }], words: [], improved: '', next: t3('') }), usageMetadata: { promptTokensDetails: [{ modality: 'AUDIO', tokenCount: 250 }] } }, V).result;
assert.deepEqual([v.kind, v.said, v.seconds, v.pace, v.mistakes.length, v.pronunciation.length, v.pronunciation[0].ipa], ['speaking', 'He go to school', 10, 24, 1, 1, 'θɪŋk']);
const snd = (sounds, dictionary, transcript, pronunciation = []) => readReply(reply({ heard: true, sounds, dictionary, transcript, criteria: { fluency: c, grammar: c, vocabulary: c, pronunciation: c }, praise: t3(''), mistakes: [], pronunciation, words: [], improved: '', next: t3('') }), V).result.pronunciation.map(p => p.word);
assert.deepEqual(snd('aɪ sɪŋk ðə ˈvɛzər', 'aɪ θɪŋk ðə ˈwɛðər', 'I think the weather'), ['think']);   // two changed sounds in one word are left to the model
assert.deepEqual(snd('ɒn ˈwɛnzdeɪ', 'ɒn ˈwɛnz.deɪ', 'On Wednesday', [{ word: 'Wednesday', sounded: 'wenz-day', say: 'WENZ-day', ipa: '', tip: t3('x') }]), []);
assert.deepEqual(snd('ə ˈhɒtəl', 'ə həʊˈtɛl', 'a hotel', [{ word: 'hotel', sounded: 'HO-tel', say: 'ho-TEL', ipa: '', tip: t3('x') }]), ['hotel']);
assert.deepEqual(snd('aɪ ˈweɪkʌp ɪn ˈɡlɪʃ', 'aɪ weɪk ʌp ɪn ˈɪŋɡlɪʃ', 'I wake up in English', [{ word: 'wake', sounded: 'weik', say: 'WAKE', ipa: 'weɪk', tip: t3('x') }, { word: 'English', sounded: 'glish', say: 'ING-glish', ipa: 'ˈɪŋɡlɪʃ', tip: t3('x') }]), ['English']);
const pv = payload(V, 'QUJD'); assert.deepEqual(pv.contents[0].parts[1], { inlineData: { mimeType: 'audio/webm', data: 'QUJD' } }); assert.ok(!pv.contents[0].parts[0].text.includes('storage:')); assert.equal(payload(job).contents[0].parts.length, 1); console.log('ok voice');
if (process.env.REAL) {
  const key = fs.readFileSync('C:/Users/erasy/Desktop/прототип cloud/tools/ai-trial/key.txt', 'utf8').replace(/^\uFEFF/, '').trim();
  const texts = { followed: ['My best friend is Aliya. She is 19 years old and she lives in Almaty. We were at school together. She is very kind and she like to read a books. On weekends we go to the park and talk about everything.', [['We was', 'We were'], ['She have 19', 'She is 19'], ['she live', 'she lives']]],
    correct: ['My friend Dana is funny and kind. We met at school in 2020. Last summer we went to Astana and had a great time. Now she works in a cafe, and I often visit her.', []] };
  for (const [n, [t, a]] of Object.entries(texts)) {
    const j = { lang: 'kk', level: 'A1', task: 'Write about your best friend.', text: t, advice: a.map(([wrong, right]) => ({ wrong, right })) };
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload(j)) });
    const d = await res.json(); const raw = JSON.parse(d.candidates?.[0]?.content?.parts?.map(p => p.thought ? '' : p.text).join('') || '{}'), out = readReply(d, j);
    console.log(n, res.status, out.result?.total, 'raw:', raw.mistakes?.map(x => x.wrong + ' -> ' + x.right), 'kept:', out.result?.mistakes.length, JSON.stringify(d.usageMetadata)); console.log(JSON.stringify(out.result, null, 1));
  }
}
