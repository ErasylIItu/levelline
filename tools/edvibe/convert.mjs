// Edvibe lesson dump -> Level Line lesson, with formatting (tags of rich.js), link buttons and picture words.
// Usage (from tools/edvibe): node convert.mjs key [key...]  (reads data/<key>.json + data/media-map.json, writes data/<key>-v2.json)
import fs from 'node:fs';
const media = JSON.parse(fs.readFileSync('data/media-map.json', 'utf8'));
const ENT = JSON.parse(fs.readFileSync('data/ents.json', 'utf8'));
const ents = s => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, n) => d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[n] ?? m);

/* ---------- colours: the nearest of ours by hue ---------- */
function rgbOf(v) {
  v = String(v || '').trim().toLowerCase(); let m;
  if ((m = v.match(/^#([0-9a-f]{6})$/))) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  if ((m = v.match(/^#([0-9a-f]{3})$/))) return [...m[1]].map(c => parseInt(c + c, 16));
  if ((m = v.match(/^rgba?\(([^)]+)\)/))) { const p = m[1].split(/[ ,/]+/).map(Number); return p[3] === 0 ? null : p.slice(0, 3); }
  return null;
}
function hue([r, g, b]) {
  const a = Math.max(r, g, b), i = Math.min(r, g, b), d = a - i; if (!d) return 0;
  const h = a === r ? (g - b) / d : a === g ? 2 + (b - r) / d : 4 + (r - g) / d; return (h * 60 + 360) % 360;
}
const unknown = new Map();
function letter(v) {
  const c = rgbOf(v); if (!c) return '';
  const a = Math.max(...c), i = Math.min(...c); if (a - i < 45 || i > 215) return '';
  const h = hue(c); return h < 18 || h >= 335 ? 'red' : h < 65 ? 'orange' : h < 172 ? 'green' : h < 252 ? 'blue' : 'purple';
}
function mark(v) {
  const c = rgbOf(v); if (!c) return '';
  if (Math.max(...c) - Math.min(...c) < 9) return '';
  const h = hue(c); return h < 28 || h >= 292 ? 'pink' : h < 72 ? 'yellow' : h < 172 ? 'green' : h < 236 ? 'blue' : 'lilac';
}
/* ---------- HTML -> text with a style for every character ---------- */
function parse(html) {
  html = String(html || '').replace(/<em class="hide-id-exercise-item">.*?<\/em>/g, '').replace(/<(style|script)[^>]*>.*?<\/\1>/gs, '');
  const stack = [{ tag: '', b: false, i: false, u: false, t: '', m: '' }]; let text = ''; const marks = [];
  const put = (s, st) => { const k = st ? [st.b && 'b', st.i && 'i', st.u && 'u', st.t && 't-' + st.t, st.m && 'm-' + st.m].filter(Boolean).join(' ') : ''; text += s; for (let n = 0; n < s.length; n++) marks.push(k); };
  const line = () => { if (text && !text.endsWith('\n')) put('\n'); };
  let inTable = 0;
  for (const tok of html.match(/<[^>]*>|[^<]+/g) || []) {
    if (tok[0] !== '<') { let s = ents(tok).replace(/[​﻿]/g, '').replace(/[\s ]+/g, ' '); if (inTable && !s.trim()) continue; if (s) put(s, stack.at(-1)); continue; }
    const m = tok.match(/^<(\/?)\s*([a-z0-9]+)/i); if (!m) continue;
    const tag = m[2].toLowerCase(), close = !!m[1];
    if (tag === 'br') { put('\n'); continue; }
    if (tag === 'table') inTable += close ? -1 : 1;
    if (/^(p|div|li|ul|ol|h\d|container|tr|table)$/.test(tag)) line();
    if (tag === 'td' && close) { put(' — '); }
    if (/^(img|col|hr|input)$/.test(tag)) continue;
    if (close) { for (let n = stack.length - 1; n > 0; n--) if (stack[n].tag === tag) { stack.length = n; break; } continue; }
    const st = { ...stack.at(-1), tag }, css = (tok.match(/style\s*=\s*"([^"]*)"/i) || [])[1] || '';
    if (tag === 'b' || tag === 'strong') st.b = true;
    if (tag === 'i' || tag === 'em') st.i = true;
    if (tag === 'u') st.u = true;
    const font = (tok.match(/\scolor\s*=\s*"([^"]*)"/i) || [])[1]; if (tag === 'font' && font) st.t = letter(font);
    for (const part of css.split(';')) {
      const [p, ...r] = part.split(':'), name = p.trim().toLowerCase(), v = r.join(':').trim(); if (!v) continue;
      if (name === 'color') st.t = letter(v);
      else if (name === 'background-color' || name === 'background') { if (rgbOf(v) || v === 'transparent') st.m = mark(v); }
      else if (name === 'font-weight') st.b = v === 'bold' || +v >= 600;
      else if (name === 'font-style') st.i = v === 'italic';
      else if (name.startsWith('text-decoration')) st.u ||= /underline/.test(v);
    }
    stack.push(st);
  }
  // Tidy: spaces around line ends, double spaces, more than one empty line, " — " before a line end.
  const keep = []; const ch = [...Array(text.length).keys()];
  for (const n of ch) {
    const c = text[n], prev = keep.length ? text[keep.at(-1)] : '\n';
    if (c === ' ' && (prev === ' ' || prev === '\n')) continue;
    if (c === '\n') { while (keep.length && (text[keep.at(-1)] === ' ' || inCell(text, keep))) keep.pop(); if (keep.length > 1 && text[keep.at(-1)] === '\n' && text[keep.at(-2)] === '\n') continue; if (!keep.length) continue; }
    keep.push(n);
  }
  while (keep.length && /[\s]/.test(text[keep.at(-1)])) keep.pop();
  const t = keep.map(n => text[n]).join(''), k = keep.map(n => marks[n]);
  return { t, k };
}
const inCell = (text, keep) => text[keep.at(-1)] === '—' && text[keep.at(-2)] === ' ' && /<table/.test(parse.src || '');
function rich(html) {
  parse.src = html; let { t, k } = parse(html);
  // Formatting of a lone space or of invisible parts is noise.
  for (const m of t.matchAll(/\[([^\]]*)\](?:\([^)]*\))?/g)) k.fill(k[m.index + (m[1] ? 1 : 0)], m.index, m.index + m[0].length);
  for (let n = 1; n < t.length; n++) if (t[n] === ' ' && k[n] !== k[n - 1] && k[n] !== k[n + 1]) k[n] = k[n - 1];
  let out = '';
  for (let a = 0; a < t.length;) {
    let b = a; while (b < t.length && k[b] === k[a]) b++;
    const tags = k[a] ? k[a].split(' ') : [];
    out += tags.map(x => `<${x}>`).join('') + t.slice(a, b) + tags.reverse().map(x => `</${x}>`).join(''); a = b;
  }
  return out;
}
const plain = html => { parse.src = html; return parse(html).t; };
// Several lines in one: "Study the rules / Мына ережені біліп ал".
const one = html => plain(html).split('\n').map(s => s.trim()).filter(Boolean).reduce((a, s) => !a ? s : a + (/[\p{L}\p{N})"»]$/u.test(a) ? ' / ' : ' ') + s, '');
// First line apart, the rest with formatting (for exercises that have a text of their own).
function split(html) {
  const r = rich(html), n = r.replace(/<\/?[biu]>|<\/?[tm]-\w+>/g, '').indexOf('\n');
  if (n < 0) return [one(html), ''];
  let seen = 0, i = 0; const open = [];
  while (i < r.length) { const m = r.slice(i).match(/^<(\/?)([biu]|[tm]-\w+)>/); if (m) { m[1] ? open.pop() : open.push(m[2]); i += m[0].length; continue; } if (seen++ === n) break; i++; }
  const rest = (open.map(x => `<${x}>`).join('') + r.slice(i + 1)).replace(/^((?:<[^>]+>)*)\n+/, '$1');
  return [r.slice(0, i).replace(/<\/?[biu]>|<\/?[tm]-\w+>/g, '').trim(), rest];
}

let n = 0;
const uid = p => p + 'ev' + (++n).toString(36) + Math.random().toString(36).slice(2, 7);
const E = (type, title, data, hidden = false) => ({ id: uid('e'), type, title, data, note: '', hidden, attempts: 3 });
const M = url => { const f = media[url]; if (!f || f.startsWith('ERR')) throw new Error('no media ' + url); return 'M:' + f; };
const clip = s => String(s || '').match(/https?:\/\/[^"\s<>]+/)?.[0].replace(/&amp;/g, '&') || '';
const gaps = s => s.replace(/\[\/+(?=[^\]])/g, '[').replace(/\[\s*(\.\.\.|…|_+)?\s*\]/g, '[]');
const NOTE = ['blue', 'yellow', 'green', 'red'];

function convert(x, where, skipped) {
  const e = x.ex, jd = JSON.parse(e.JsonData || '{}'), out = []; let title = one(e.Name), long = '';
  // A whole paragraph in place of a title: its first line stays the title, the rest goes to a note.
  if ([2, 3, 4, 5, 6, 10, 13, 14, 15, 17, 18, 27, 29, 32, 34].includes(e.Type) && title.length > 180) { const [t, more] = split(e.Name); if (more) { title = t; long = more; } }
  const hidden = !!(e.IsHidePupil || e.IsHideExercise || e.Note && e.Note.VisibilityType === 1);
  const add = (type, ttl, data) => out.push(E(type, ttl, data, hidden));
  const pics = () => e.Images || [];
  if (long && e.Type !== 29) { add('note', title, { color: 'blue', text: long }); title = ''; }
  const link = (url, text) => {
    const host = new URL(url).hostname;
    if (host.endsWith('drive.google.com')) return add('pdf', title, { url: url.replace(/\/view.*$/, '/preview'), name: '' });
    if (host.endsWith('wordwall.net')) { add('wordwall', title, { code: url, height: 480 }); if (text) add('note', '', { color: 'blue', text }); return; }
    const emb = [['quizlet.com', 'quizlet', 640], ['miro.com', 'miro', 640], ['islcollective.com', 'islcollective', 640], ['learningapps.org', 'learningapps', 480], ['genial.ly', 'genially', 640], ['genially.com', 'genially', 640]].find(([h]) => host === h || host.endsWith('.' + h));
    if (emb) { add(emb[1], title, { code: url.replace(/(quizlet\.com\/\d+\/\w+)\/embed.*$/, '$1'), height: emb[2] }); if (text) add('note', '', { color: 'blue', text }); return; }
    add('link', title, { text, url: url.replace(/(quizlet\.com\/\d+\/\w+)\/embed.*$/, '$1'), button: '' });
  };
  switch (e.Type) {
    case 3: for (const v of e.Videos || jd.Videos || []) { add('video', title, { url: v.Link }); if (plain(v.Text)) add('note', '', { color: 'blue', text: rich(v.Text) }); } break;
    case 2: case 27: case 32: { const d = jd.Descriptions || e.Descriptions || []; pics().forEach((p, i) => add('image', i ? '' : title, { url: M(p.Url), caption: one(d[i]) })); break; }
    case 22: { const [t, more] = split(e.Name || e.Note?.Name || ''), text = [more, rich(e.Note?.Text)].filter(Boolean).join('\n'); if (!t && !text) break; add('note', text ? t : '', { color: NOTE[e.Note?.Color] || 'blue', text: text || rich(e.Name || e.Note?.Name) }); break; }
    case 28: { const [t, more] = split(e.Name), text = [more, rich(jd.Text?.Text || e.Text?.Text)].filter(Boolean).join('\n\n'); add('note', text ? t : '', { color: 'blue', text: text || rich(e.Name) }); break; }
    case 29: link(clip(jd.Button.Link), [long, rich(jd.Button.Text)].filter(Boolean).join('\n\n')); break;
    case 43: case 33: { const q = jd.Quizlet || jd.MiroBoard; link(clip(q.Link), rich(q.Text)); break; }
    case 34: add('pdf', title, { url: clip(jd.GooglePDF.Link).replace(/\/view.*$/, '/preview'), name: '' }); { const t = rich(jd.GooglePDF.Text); if (t) add('note', '', { color: 'blue', text: t }); } break;
    case 41: add('genially', title, { code: clip(jd.Genially.Link), height: 640 }); if (plain(jd.Genially.Text)) add('note', '', { color: 'blue', text: rich(jd.Genially.Text) }); break;
    case 6: for (const m of jd.MappingWords || []) add('match', title, { pairs: m.LeftWords.map((l, i) => [one(l), one(m.RightWords[i]).replace(/^[—–-]\s+/, '')]) }); break;
    case 5: {
      const t = jd.Test, qs = t.Questions.map(q => {
        const qa = q.QuestionAnswers || [], byIndex = qa.length && qa.every(a => /^\d+$/.test(a));
        return { q: one(String(q.Question).replace(/\n/g, '<br>')), opts: q.Answers.map((a, i) => ({ t: one(a), c: byIndex ? qa.includes(String(i)) : qa[i] === 'true' })) };
      });
      if (t.IsEnabledTimer) add('test_timed', title, { time: t.TimerDuration * 60, qs }); else add('test', title, { qs });
      break;
    }
    case 10: for (const q of jd.QuestionWithCodingTexts || []) { const text = gaps(rich(q.Text)); /\[[^\]]*\]/.test(text) ? add('gap_input', title, { text }) : add('essay', title, { prompt: text }); } break;
    case 13: for (const q of jd.QuestionWithCodingTexts || []) add('gap_select', title, { text: rich(q.Text) }); break;
    case 18: add('gap_drag', title, { text: rich(jd.PasteWordByDrag.Text) }); break;
    case 14: { const qa = jd.QuestionAnswers || []; add('truefalse', title, { items: (jd.Questions || []).map((q, i) => ({ s: one(q.Question), v: qa[i] === 'NotStated' ? 'ns' : qa[i] === 'true' })), ...(qa.includes('NotStated') ? { ns: true } : {}) }); break; }
    case 15: add('order_sentence', title, { items: (jd.QuestionWithCodingTexts || []).map(q => plain(q.Text.split('/').join(' '))) }); break;
    case 17: { const w = jd.MappingImageByDrag.Text.split('/').map(one); add('pic_drag', title, { items: pics().map((p, i) => ({ img: M(p.Url), w: w[i] })) }); break; }
    case 38: add('pic_drag', title, { items: pics().map((p, i) => ({ img: M(p.Url), w: one(jd.ImageInputCorrectWord.Items[i].Text) })) }); break;
    case 39: pics().forEach((p, i) => add('image', i ? '' : title, { url: M(p.Url), caption: String(i + 1) })); add('gap_select', '', { text: jd.ImageSelectCorrectWord.Items.map((q, i) => `${i + 1}. [${q.Text}]`).join('\n') }); break;
    case 19: add('columns', title, { cols: jd.GroupWordsByColumns.Items.map(c => ({ name: one(c.Group), words: c.Words.split('/').map(one).filter(Boolean) })) }); break;
    case 23: add('unscramble', title, { items: jd.BuildWordFromLetters.map(w => ({ w: one(w.Word), hint: one(w.Tip) })) }); break;
    case 37: add('order_text', title, { lines: jd.SentencesInCorrectOrder.Items.map(s => one(s.Text)) }); break;
    case 21: add('words', title, { items: (jd.AddWordsToVocabulary?.Words || []).map(w => [one(w.Word), (w.Translations || []).map(t => one(t.Text)).filter(Boolean).join(', ')]) }); break;
    case 26: {
      // The task's own text and picture live in e.Essay (Name = text, ImageUrl = picture).
      const es = e.Essay || {}, extra = rich(es.Name || ''), [t, more] = split(e.Name);
      if (es.ImageUrl) add('image', '', { url: M(es.ImageUrl), caption: '' });
      const prompt = more ? [more, extra].filter(Boolean).join('\n\n') : [rich(e.Name), extra].filter(Boolean).join('\n\n');
      add('essay', more ? t : '', { prompt }); break;
    }
    case 30: {
      const sec = jd.AudioRecording?.RecordingDuration || 60, limit = [15, 30, 60, 120, 300].find(s => s >= sec) || 300, text = rich(jd.AudioRecording?.Text), [t, more] = split(e.Name);
      const prompt = [more, text].filter(Boolean).join('\n\n'); prompt ? add('voice', t, { prompt, limit }) : add('voice', '', { prompt: rich(e.Name), limit }); break;
    }
    case 4: (e.Audios || []).forEach((a, i) => add('audio', i ? '' : title, { src: M(a.Url), name: one(a.Title), transcript: plain(a.Script), showTr: !!a.IsShowScript, maxPlays: 0 })); break;
    case 31: add('divider', '', {}); break;
    case 36: link(clip(jd.Learningapps.Link), rich(jd.Learningapps.Text)); break;
    case 25: { const tp = e.Topic || {}, text = [tp.Name && '<b>' + one(tp.Name) + '</b>', rich(tp.Text)].filter(Boolean).join('\n\n'); text ? add('note', title, { color: 'blue', text }) : add('note', '', { color: 'blue', text: rich(e.Name) }); break; }
    default: skipped.push({ where, type: e.Type, title });
  }
  if (!out.length) skipped.push({ where, type: e.Type, title, empty: true });
  return out;
}

for (const key of process.argv.slice(2)) {
  const dump = JSON.parse(fs.readFileSync(`data/${key}.json`, 'utf8')), skipped = [];
  const lesson = { title: dump.title.trim(), sections: dump.sections.filter(s => s.id > 0).map(s => ({ id: uid('s'), title: one(s.name), ex: s.exs.flatMap((x, i) => convert(x, s.name + ' ' + (i + 1), skipped)) })) };
  const files = [...new Set(JSON.stringify(lesson).match(/M:[0-9a-f]{12}\.\w+/g) || [])].map(f => f.slice(2));
  fs.writeFileSync(`data/${key}-v2.json`, JSON.stringify({ lesson, files, skipped }, null, 1));
  console.log(`# ${key}: ${lesson.sections.length} sections, ${lesson.sections.reduce((a, s) => a + s.ex.length, 0)} ex, ${files.length} files`, skipped.length ? JSON.stringify(skipped) : '');
}
