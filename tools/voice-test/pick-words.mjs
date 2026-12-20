// Picks 200 words from the vocabulary base for the ElevenLabs voice test.
// 45 hard-to-pronounce words, 30 words that are read two ways (read, live...),
// the rest spread over levels and types (word / phrase / phrasal verb).
// Output: tools/voice-test/words.json
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const base = JSON.parse(readFileSync(join(here, '../vocab/vocab-kz.json'), 'utf8'));
const byEn = new Map(base.map(c => [c.en.toLowerCase(), c]));

const HARD = 'through thorough wednesday choir island debt doubt receipt yacht subtle psychology rhythm genre entrepreneur hierarchy february library comfortable vegetable temperature determine archive chaos chemistry mortgage sword answer honest hour often clothes rural phenomenon anonymous specific thesaurus epitome hyperbole recipe facade cupboard muscle aisle bury business'.split(' ');
const TWO_WAYS = 'read live lead wind close row minute object present record project produce content desert refuse permit contract increase decrease conduct conflict subject estimate separate moderate graduate use excuse house wound'.split(' ');

// Fixed seed, so the same 200 words come out every time.
let seed = 20261220;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const picked = [];
const used = new Set();
const add = (card, group) => {
  if (!card || used.has(card.id)) return;
  used.add(card.id);
  picked.push({ id: card.id, en: card.en, level: card.level, type: card.type, group });
};

HARD.forEach(w => add(byEn.get(w), 'hard'));
TWO_WAYS.forEach(w => add(byEn.get(w), 'two-ways'));

// 125 ordinary items: 100 single words spread over levels, 25 phrases / phrasal verbs.
const levels = { A1: 15, A2: 15, B1: 20, B2: 20, C1: 20, C2: 10 };
for (const [lvl, n] of Object.entries(levels)) {
  const pool = base.filter(c => c.level === lvl && c.type === 'word' && !used.has(c.id));
  for (let i = 0; i < n; i++) add(pool.splice(Math.floor(rnd() * pool.length), 1)[0], 'ordinary');
}
for (const [type, n] of [['phrase', 13], ['phrasal_verb', 12]]) {
  const pool = base.filter(c => c.type === type && !used.has(c.id));
  for (let i = 0; i < n; i++) add(pool.splice(Math.floor(rnd() * pool.length), 1)[0], type);
}

writeFileSync(join(here, 'words.json'), JSON.stringify(picked, null, 1));
const chars = picked.reduce((s, w) => s + w.en.length, 0);
console.log(`${picked.length} words, ${chars} characters`);
