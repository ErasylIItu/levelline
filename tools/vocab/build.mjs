// Turns the word base (tools/vocab/vocab-kz.json) into the files the site loads: node tools/vocab/build.mjs
//   prototype-r21/vocab/index.json      every word: [id, en, kz, ru, level number, part of speech number]; loaded with the «Словарь» page
//   prototype-r21/vocab/d0.json … d19   example, synonyms and collocations, 500 words a file; loaded when a word is opened
// To fix a translation: change vocab-kz.json, run this, then deploy.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.resolve(here, '../../prototype-r21/vocab');
const PER = 500, LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const base = JSON.parse(fs.readFileSync(path.join(here, 'vocab-kz.json'), 'utf8')).sort((a, b) => a.id - b.id);
const bad = [], seen = new Set(), ids = new Set();
for (const w of base) {
  const key = w.en?.toLowerCase();
  if (!w.en?.trim() || !LEVELS.includes(w.level) || !Number.isInteger(w.id) || w.id < 1) bad.push([w.id, w.en, 'no word, level or number']);
  if (seen.has(key) || ids.has(w.id)) bad.push([w.id, w.en, 'repeated']);
  if (!w.kz?.trim() || !w.ru?.trim() || !w.example?.en || !w.example?.kz) bad.push([w.id, w.en, 'no translation or example']);
  seen.add(key); ids.add(w.id);
}
if (bad.length) { console.error('Not built, fix these cards first:', bad.slice(0, 20)); process.exit(1); }
const pos = [...new Set(base.map(w => w.pos))], parts = {};
for (const w of base) (parts[Math.floor((w.id - 1) / PER)] ||= {})[w.id] = [w.example.en, w.example.kz, w.example.ru || '', w.synonyms, w.collocations];
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ per: PER, pos, words: base.map(w => [w.id, w.en, w.kz, w.ru, LEVELS.indexOf(w.level), pos.indexOf(w.pos)]) }));
for (const [n, part] of Object.entries(parts)) fs.writeFileSync(path.join(out, `d${n}.json`), JSON.stringify(part));
console.log(`${base.length} words, ${Object.keys(parts).length} example files, errors: 0`);
