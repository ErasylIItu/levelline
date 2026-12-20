// ElevenLabs voice test for English words.
//   node tools/voice-test/generate.mjs check            -> key works? how many characters are left
//   node tools/voice-test/generate.mjs voices           -> list voices on the account
//   node tools/voice-test/generate.mjs run <voiceId> [model] [limit]
//       model: eleven_multilingual_v2 (default) or eleven_flash_v2_5
//       limit: only the first N words (for a quick try)
// The key is read from tools/voice-test/.env (ELEVENLABS_API_KEY=...) and never printed.
// Audio goes to tools/voice-test/out/<model>/<id>.mp3; words already done are skipped.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const env = readFileSync(join(here, '.env'), 'utf8');
const KEY = (env.match(/^\s*ELEVENLABS_API_KEY\s*=\s*"?([^"\r\n]+)"?/m) || [])[1]?.trim();
if (!KEY) { console.error('No key in tools/voice-test/.env'); process.exit(1); }

const API = 'https://api.elevenlabs.io/v1';
const headers = { 'xi-api-key': KEY };
const [cmd, voiceId, model = 'eleven_multilingual_v2', limitArg] = process.argv.slice(2);

async function getJson(path) {
  const r = await fetch(API + path, { headers });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

if (cmd === 'check') {
  try {
    const s = await getJson('/user/subscription');
    console.log(`plan: ${s.tier}, used ${s.character_count} of ${s.character_limit}, left ${s.character_limit - s.character_count}`);
  } catch (e) { console.log('subscription not readable with this key:', e.message); }
} else if (cmd === 'voices') {
  const v = await getJson('/voices');
  for (const x of v.voices) {
    const l = x.labels || {};
    console.log([x.voice_id, x.name, x.category, l.accent, l.gender, l.age, l.description || l.descriptive].filter(Boolean).join(' | '));
  }
} else if (cmd === 'run') {
  if (!voiceId) { console.error('Give a voice id'); process.exit(1); }
  const words = JSON.parse(readFileSync(join(here, 'words.json'), 'utf8'));
  const list = limitArg ? words.slice(0, Number(limitArg)) : words;
  const outDir = join(here, 'out', model);
  mkdirSync(outDir, { recursive: true });
  let chars = 0, made = 0, failed = 0;
  for (const w of list) {
    const file = join(outDir, `${w.id}.mp3`);
    if (existsSync(file)) continue;
    const r = await fetch(`${API}/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ text: w.en, model_id: model, language_code: model.includes('flash') ? 'en' : undefined }),
    });
    if (!r.ok) {
      failed++;
      console.log(`FAIL ${w.en}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      if (r.status === 401 || r.status === 402 || r.status === 429) break;
      continue;
    }
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    chars += w.en.length; made++;
    process.stdout.write(`\r${made} done`);
  }
  console.log(`\nmodel ${model}: ${made} new files, ${failed} failed, about ${chars} characters`);
  // List for the listening page (a .js file so it opens without a server).
  writeFileSync(join(here, 'out', 'list.js'), 'window.VOICE_WORDS = ' + JSON.stringify(words) + ';\n');
} else {
  console.log('Commands: check | voices | run <voiceId> [model] [limit]');
}
