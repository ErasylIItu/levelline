// Edvibe's "choose the word under the picture" was copied in December 2026 as single pictures with the captions 1, 2, 3… and a word list below.
// joinPics puts such a run back into one task (pic_select). The id of the word list stays, and its answers fit: both types keep the chosen word by number.
const one = s => String(s ?? '').replace(/\s+/g, ' ').trim();
/* 'a/some*' + '/an' -> { w: 'some', o: ['a', 'an'] } */
export function picAnswer(raw) {
  const all = String(raw).split('/').map(one).filter(Boolean), right = all.filter(x => x.endsWith('*')), clean = x => one(x.replace(/\*$/, ''));
  if (right.length !== 1 || all.length < 2) throw new Error('not one right answer: ' + raw);
  return { w: clean(right[0]), o: all.filter(x => x !== right[0]).map(clean) };
}
export function joinPics(list) {
  const out = []; let joined = 0;
  for (let i = 0; i < list.length; i++) {
    let n = 0;
    while (list[i + n]?.type === 'image' && list[i + n].data.caption === String(n + 1) && (n === 0 || !list[i + n].title)) n++;
    const words = list[i + n], parts = n > 1 && words?.type === 'gap_select' ? [...words.data.text.matchAll(/(\d+)\.\s*\[([^\]]*)\]/g)] : [];
    const left = parts.length ? words.data.text.replace(/(\d+)\.\s*\[([^\]]*)\]/g, '').trim() : '';
    if (!parts.length || parts.length !== n || left || parts.some((p, k) => +p[1] !== k + 1) || list.slice(i, i + n).some(x => !!x.hidden !== !!words.hidden)) { out.push(list[i]); continue; }
    out.push({ ...words, type: 'pic_select', title: list[i].title || words.title, data: { items: parts.map((p, k) => ({ img: list[i + k].data.url, ...picAnswer(p[2]) })) } });
    joined++; i += n;
  }
  return { list: out, joined };
}
