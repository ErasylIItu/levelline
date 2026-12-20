// Second try on the words marked bad in the first test: several ways of voicing each one.
//   node tools/voice-test/fix.mjs        -> makes audio (skips files already made) and the HTML "было / стало"
// Ways tried for every word:
//   take1..take3  same text, model eleven_multilingual_v2, three different seeds
//   dot           "Word." (capital letter and a full stop) — helps very short words
//   spell         the word re-spelled as it sounds (aisle -> "isle"), multilingual_v2
//   ipa           exact phonetic transcription in a <phoneme> tag, model eleven_flash_v2 (English-only model)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const env = readFileSync(join(here, '.env'), 'utf8');
const KEY = (env.match(/^\s*ELEVENLABS_API_KEY\s*=\s*"?([^"\r\n]+)"?/m) || [])[1]?.trim();
if (!KEY) { console.error('No key in tools/voice-test/.env'); process.exit(1); }
const VOICE = 'EXAVITQu4vr4xnSDxMaL'; // Sarah

// word, re-spelling, IPA (American), note
const FIX = [
  ['genre', 'zhahn-ruh', 'ˈʒɑːnrə'],
  ['epitome', 'ih-pit-uh-mee', 'ɪˈpɪtəmi'],
  ['hyperbole', 'hy-per-buh-lee', 'haɪˈpɝːbəli'],
  ['aisle', 'isle', 'aɪl'],
  ['produce', 'proh-doos', 'ˈproʊduːs', 'сущ. — продукты'],
  ['produce', 'pruh-doos', 'prəˈduːs', 'глагол — производить'],
  ['by', 'bye', 'baɪ'],
  ['die', 'dye', 'daɪ'],
  ['redundant', 'rih-dun-dunt', 'rɪˈdʌndənt'],
  ['integral', 'in-tuh-grul', 'ˈɪntəɡrəl'],
  ['burrow', 'bur-oh', 'ˈbɝːoʊ'],
  ['abide', 'uh-bide', 'əˈbaɪd'],
  ['berate', 'bih-rate', 'bɪˈreɪt'],
];

const words = JSON.parse(readFileSync(join(here, 'words.json'), 'utf8'));
const idOf = w => words.find(x => x.en.toLowerCase() === w)?.id;
const outDir = join(here, 'out', 'fix');
mkdirSync(outDir, { recursive: true });

let chars = 0, made = 0, failed = 0;
async function tts(file, text, model, seed) {
  if (existsSync(file)) return true;
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: model, ...(seed ? { seed } : {}) }),
  });
  if (!r.ok) { failed++; console.log(`FAIL ${text} (${model}): ${r.status} ${(await r.text()).slice(0, 200)}`); return false; }
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  chars += text.length; made++;
  return true;
}

const rows = [];
for (const [i, [w, spell, ipa, note]] of FIX.entries()) {
  const slug = `${w}-${i}`;
  const cap = w[0].toUpperCase() + w.slice(1);
  const ways = [
    ['take1', 'Ещё раз 1', w, 'eleven_multilingual_v2', 1],
    ['take2', 'Ещё раз 2', w, 'eleven_multilingual_v2', 2],
    ['take3', 'Ещё раз 3', w, 'eleven_multilingual_v2', 3],
    ['dot', 'С точкой', cap + '.', 'eleven_multilingual_v2'],
    ['spell', 'По звучанию', spell, 'eleven_multilingual_v2'],
    ['ipa', 'Транскрипция', `<phoneme alphabet="ipa" ph="${ipa}">${w}</phoneme>`, 'eleven_flash_v2'],
  ];
  const row = { en: w, note: note || '', ipa, spell, was: null, ways: [] };
  const id = idOf(w);
  const wasFile = id && join(here, 'out', 'eleven_multilingual_v2', `${id}.mp3`);
  if (wasFile && existsSync(wasFile)) row.was = readFileSync(wasFile).toString('base64');
  for (const [key, label, text, model, seed] of ways) {
    const file = join(outDir, `${slug}-${key}.mp3`);
    if (await tts(file, text, model, seed)) row.ways.push({ key, label, b: readFileSync(file).toString('base64') });
  }
  rows.push(row);
  process.stdout.write(`\r${i + 1}/${FIX.length} words`);
}
console.log(`\n${made} new files, ${failed} failed, about ${chars} characters`);

const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Level Line — исправление плохих слов</title>
<style>
  body { font: 15px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; color: #1d2433; background: #f6f7f9; }
  main { max-width: 900px; margin: 0 auto; padding: 24px 16px 60px; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  .info { background: #fff; border: 1px solid #e3e6ec; border-radius: 12px; padding: 12px 16px; margin: 12px 0; color: #4b5466; font-size: 14px; }
  .info b { color: #1d2433; }
  .card { background: #fff; border: 1px solid #e3e6ec; border-radius: 12px; padding: 12px 14px; margin-top: 10px; }
  .top { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .w { font-weight: 700; font-size: 19px; }
  .ipa { color: #6b7385; font-size: 14px; }
  .note { color: #8a5a00; font-size: 13px; }
  .ways { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .way { display: inline-flex; border: 1px solid #cfd5df; border-radius: 8px; overflow: hidden; }
  .way button { font: inherit; font-size: 14px; border: 0; background: #fff; padding: 5px 9px; cursor: pointer; color: inherit; }
  .way button.ok { border-left: 1px solid #cfd5df; color: #6b7385; }
  .way.good { border-color: #1f8a4c; }
  .way.good button.ok { background: #1f8a4c; color: #fff; }
  .way.was button { background: #fff1f0; }
  .bar { display: flex; gap: 8px; align-items: center; margin-top: 14px; }
  button.main { font: inherit; border: 1px solid #1d2433; background: #1d2433; color: #fff; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
  textarea { width: 100%; box-sizing: border-box; height: 120px; margin-top: 10px; font: 13px monospace; border-radius: 8px; border: 1px solid #cfd5df; padding: 8px; }
</style>
</head>
<body>
<main>
<h1>Исправление плохих слов</h1>
<div class="info">
  Слова, отмеченные в первой пробе как плохие. <b>Было</b> — первая запись (красная кнопка). Рядом — новые способы:<br>
  <b>Ещё раз 1–3</b> — то же слово, просто озвучено заново; <b>С точкой</b> — «Word.»; <b>По звучанию</b> — слово написано так, как читается (aisle → «isle»);
  <b>Транскрипция</b> — точная фонетическая запись, другая модель.<br>
  Нажмите <b>✓</b> у каждого варианта, который звучит <b>правильно</b>, потом «Итог».
</div>
<div id="list"></div>
<div class="bar"><button class="main" id="sum">Итог</button><span id="cnt"></span></div>
<textarea id="out" hidden readonly></textarea>
</main>
<script>
const rows = ${JSON.stringify(rows)};
const KEY = 'levelline-voice-fix';
const good = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
const audio = new Audio();
const play = b => { audio.src = 'data:audio/mpeg;base64,' + b; audio.play(); };
function show() {
  const list = document.getElementById('list');
  list.innerHTML = '';
  rows.forEach((r, i) => {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = '<div class="top"><span class="w">' + r.en + '</span><span class="ipa">/' + r.ipa + '/</span>' + (r.note ? '<span class="note">' + r.note + '</span>' : '') + '</div><div class="ways"></div>';
    const ways = c.querySelector('.ways');
    if (r.was) {
      const s = document.createElement('span'); s.className = 'way was';
      s.innerHTML = '<button>▶ Было</button>'; s.querySelector('button').onclick = () => play(r.was); ways.appendChild(s);
    }
    r.ways.forEach(w => {
      const id = i + ':' + w.key;
      const s = document.createElement('span'); s.className = 'way' + (good.has(id) ? ' good' : '');
      s.innerHTML = '<button>▶ ' + w.label + '</button><button class="ok" title="звучит правильно">✓</button>';
      const [p, ok] = s.querySelectorAll('button');
      p.onclick = () => play(w.b);
      ok.onclick = () => { good.has(id) ? good.delete(id) : good.add(id); localStorage.setItem(KEY, JSON.stringify([...good])); show(); };
      ways.appendChild(s);
    });
    list.appendChild(c);
  });
  const fixed = rows.filter((r, i) => r.ways.some(w => good.has(i + ':' + w.key))).length;
  document.getElementById('cnt').textContent = 'исправлено: ' + fixed + ' из ' + rows.length;
}
document.getElementById('sum').onclick = () => {
  const o = document.getElementById('out'); o.hidden = false;
  o.value = rows.map((r, i) => {
    const ok = r.ways.filter(w => good.has(i + ':' + w.key)).map(w => w.label);
    return r.en + (r.note ? ' (' + r.note + ')' : '') + ': ' + (ok.length ? ok.join(', ') : 'ничего не помогло');
  }).join('\\n');
  o.select();
};
show();
</script>
</body>
</html>
`;
const outFile = join(here, 'out', 'Level Line - исправление плохих слов.html');
writeFileSync(outFile, html);
console.log(outFile);
