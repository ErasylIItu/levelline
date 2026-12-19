/* Easy sentences for the game «Собери предложение»: examples of the word base that have 4–8 words,
   one plain sentence, and only A1–A2 words in any common form besides the word itself.
   The game shows such a row only to a student who has this word; the everyday sentences for everybody are in games2.js.
   Run after build.mjs: node tools/vocab/sentences.mjs  →  prototype-r21/vocab/sentences.json
   A row is [English, Kazakh, Russian, the base word it shows]. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = path.join(root, 'prototype-r21/vocab');
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const index = read('index.json');
const byId = new Map(index.words.map(w => [String(w[0]), w]));
const easy = new Set(index.words.filter(w => w[4] < 2 && !/\s/.test(w[1])).map(w => w[1].toLowerCase()));
for (const w of `a an the i me my mine you your yours he him his she her hers it its we us our ours they them their theirs this that these those
  am is are was were be been being do does did done have has had having can could will would shall should must may might not no yes
  don't doesn't didn't isn't aren't wasn't weren't can't couldn't won't wouldn't haven't hasn't shouldn't mustn't
  i'm you're he's she's it's we're they're i've you've we've they've i'll you'll he'll she'll it'll we'll they'll i'd let's that's there's what's where's who's
  to of in on at by for from with and or but so if as than then too very some any one two three four five six seven eight nine ten
  went gone came got took taken made said saw seen knew known thought told gave given found left felt kept brought bought read wrote written ate eaten drank
  ran swam slept spoke spoken met paid sold sent spent stood understood wore won lost broke broken drove driven fell flew forgot forgotten grew grown heard held hid
  hurt let lent put sat sang shut taught threw woke built caught chose chosen cost cut drew began begun became children men women people feet teeth better best worse worst more most less least`.split(/\s+/)) easy.add(w);

function known(t) {
  if (easy.has(t)) return true;
  const tries = [];
  if (t.endsWith("'s")) tries.push(t.slice(0, -2));
  if (t.endsWith('ies')) tries.push(t.slice(0, -3) + 'y');
  if (t.endsWith('es')) tries.push(t.slice(0, -2));
  if (t.endsWith('s')) tries.push(t.slice(0, -1));
  if (t.endsWith('ied')) tries.push(t.slice(0, -3) + 'y');
  if (t.endsWith('ed')) tries.push(t.slice(0, -2), t.slice(0, -1), t.slice(0, -3));
  if (t.endsWith('ing')) tries.push(t.slice(0, -3), t.slice(0, -3) + 'e', t.slice(0, -4));
  if (t.endsWith('er')) tries.push(t.slice(0, -2), t.slice(0, -1), t.slice(0, -3));
  if (t.endsWith('est')) tries.push(t.slice(0, -3), t.slice(0, -2), t.slice(0, -4));
  if (t.endsWith('ly')) tries.push(t.slice(0, -2));
  return tries.some(x => x.length > 1 && easy.has(x));
}

const out = new Map();
for (const f of fs.readdirSync(dir).filter(f => /^d\d+\.json$/.test(f))) {
  for (const [id, [en, kz, ru]] of Object.entries(read(f))) {
    const s = String(en || '').trim().replace(/’/g, "'");
    if (!kz || !ru || /[\/()]/.test(kz + ru) || !/^[A-Z][A-Za-z' ]+[.?!]$/.test(s)) continue;
    const words = s.slice(0, -1).split(/\s+/);
    if (words.length < 4 || words.length > 8) continue;
    // A repeated word or an adverb that can stand in two places would make a second right order.
    const low = words.map(w => w.toLowerCase());
    const own = String(byId.get(id)?.[1] || '').toLowerCase(), has = low.some(w => w === own || (own.length > 3 && w.startsWith(own.replace(/(e|y)$/, ''))));
    if (!own || (!/\s/.test(own) && !has) || (/\s/.test(own) && !s.toLowerCase().includes(own))) continue;
    if (new Set(low).size !== low.length || !low.every(w => known(w) || w === own || own.split(/\s+/).includes(w))) continue;
    if (!out.has(s.toLowerCase())) out.set(s.toLowerCase(), [s, kz.trim(), ru.trim(), byId.get(id)?.[1] || '']);
  }
}
const rows = [...out.values()];
fs.writeFileSync(path.join(dir, 'sentences.json'), JSON.stringify(rows));
console.log(rows.length, 'sentences,', fs.statSync(path.join(dir, 'sentences.json')).size, 'bytes');
for (let i = 0; i < 40; i++) console.log(rows[Math.floor(rows.length * i / 40)].join(' | '));
