// Builds one self-contained HTML file with all test audio inside (for sending to the client).
// Opens offline by double click, no server needed.
// Output: tools/voice-test/out/Level Line - проба озвучки слов.html
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const words = JSON.parse(readFileSync(join(here, 'words.json'), 'utf8'));
const b64 = (model, id) => {
  const f = join(here, 'out', model, `${id}.mp3`);
  return existsSync(f) ? readFileSync(f).toString('base64') : null;
};
const data = words.map(w => ({
  en: w.en, level: w.level, group: w.group,
  a: b64('eleven_multilingual_v2', w.id),
  f: b64('eleven_flash_v2_5', w.id),
}));

const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Level Line — проба озвучки английских слов</title>
<style>
  body { font: 15px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; color: #1d2433; background: #f6f7f9; }
  main { max-width: 820px; margin: 0 auto; padding: 24px 16px 60px; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  .lead { color: #4b5466; margin: 0 0 14px; }
  .info { background: #fff; border: 1px solid #e3e6ec; border-radius: 12px; padding: 12px 16px; margin-bottom: 14px; color: #4b5466; font-size: 14px; }
  .info b { color: #1d2433; }
  .bar { position: sticky; top: 0; background: #f6f7f9; padding: 10px 0; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; z-index: 1; border-bottom: 1px solid #e3e6ec; }
  button { font: inherit; border: 1px solid #cfd5df; background: #fff; border-radius: 8px; padding: 5px 11px; cursor: pointer; color: inherit; }
  button.on { background: #1d2433; color: #fff; border-color: #1d2433; }
  .list { background: #fff; border: 1px solid #e3e6ec; border-radius: 12px; margin-top: 12px; overflow: hidden; }
  .row { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-top: 1px solid #eef0f4; }
  .row:first-child { border-top: 0; }
  .row.bad { background: #fff1f0; }
  .w { font-weight: 600; font-size: 17px; flex: 1; }
  .tag { font-size: 12px; color: #6b7385; white-space: nowrap; }
  .p { width: 40px; }
  .p.f { width: auto; font-size: 13px; }
  .count { margin-left: auto; font-size: 14px; color: #4b5466; }
  textarea { width: 100%; box-sizing: border-box; height: 90px; margin-top: 12px; font: 13px monospace; border-radius: 8px; border: 1px solid #cfd5df; padding: 8px; }
  @media (max-width: 560px) { .tag { display: none; } }
</style>
</head>
<body>
<main>
<h1>Проба озвучки английских слов</h1>
<p class="lead">200 слов из словаря Level Line, озвучены сервисом ElevenLabs (голос Sarah, американское произношение).</p>
<div class="info">
  Нажмите <b>▶</b>, чтобы послушать слово. Если слово звучит неправильно, нажмите <b>«плохо»</b>; потом кнопка <b>«Список плохих»</b> соберёт их, и этот список можно прислать нам.<br>
  В списке нарочно есть <b>трудные слова</b> (choir, Wednesday, yacht…) и <b>слова, которые читаются по-разному</b> (read, live, lead…): по одному слову без предложения их нельзя прочитать однозначно.<br>
  Во вкладке <b>«Сравнение моделей»</b> у 20 слов есть вторая кнопка <b>▶ дешевле</b>: та же озвучка более дешёвой моделью.
</div>
<div class="bar">
  <button data-f="all" class="on">Все</button>
  <button data-f="hard">Трудные</button>
  <button data-f="two-ways">Читаются по-разному</button>
  <button data-f="ordinary">Обычные</button>
  <button data-f="phrase">Фразы</button>
  <button data-f="flash">Сравнение моделей</button>
  <span class="count" id="count"></span>
  <button id="export">Список плохих</button>
</div>
<textarea id="out" hidden readonly></textarea>
<div class="list" id="t"></div>
</main>
<script>
const words = ${JSON.stringify(data)};
const KEY = 'levelline-voice-bad';
const bad = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
const names = { hard: 'трудное', 'two-ways': 'читается по-разному', ordinary: 'обычное', phrase: 'фраза', phrasal_verb: 'фразовый глагол' };
const audio = new Audio();
let filter = 'all';
const play = b => { audio.src = 'data:audio/mpeg;base64,' + b; audio.play(); };
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function show() {
  const t = document.getElementById('t');
  t.innerHTML = '';
  words.forEach((w, i) => {
    const ok = filter === 'all' || (filter === 'phrase' ? (w.group === 'phrase' || w.group === 'phrasal_verb') : filter === 'flash' ? !!w.f : w.group === filter);
    if (!ok) return;
    const r = document.createElement('div');
    r.className = 'row' + (bad.has(w.en) ? ' bad' : '');
    r.innerHTML = '<button class="p">▶</button>' + (filter === 'flash' ? '<button class="p f">▶ дешевле</button>' : '') +
      '<span class="w">' + esc(w.en) + '</span><span class="tag">' + w.level + ' · ' + (names[w.group] || w.group) + '</span>' +
      '<button class="m">' + (bad.has(w.en) ? 'плохо ✓' : 'плохо') + '</button>';
    const ps = r.querySelectorAll('.p');
    ps[0].onclick = () => play(w.a);
    if (ps[1]) ps[1].onclick = () => play(w.f);
    r.querySelector('.m').onclick = () => { bad.has(w.en) ? bad.delete(w.en) : bad.add(w.en); localStorage.setItem(KEY, JSON.stringify([...bad])); show(); };
    t.appendChild(r);
  });
  document.getElementById('count').textContent = 'плохих: ' + bad.size + ' из ' + words.length;
}
document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
  filter = b.dataset.f;
  document.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b));
  show();
});
document.getElementById('export').onclick = () => {
  const o = document.getElementById('out');
  o.hidden = false;
  o.value = words.filter(w => bad.has(w.en)).map(w => w.en).join(', ') || 'Пока ничего не отмечено';
  o.select();
};
show();
</script>
</body>
</html>
`;
const outFile = join(here, 'out', 'Level Line - проба озвучки слов.html');
writeFileSync(outFile, html);
console.log(outFile, (html.length / 1024 / 1024).toFixed(1) + ' MB', data.filter(d => !d.a).length + ' missing');
