'use strict';
/* Stage 3: a student's review of a lesson — 1 to 5 stars and an optional comment, given in the window after «Закончить урок».
   Not required, one per lesson, can be changed. Seen only by the admins and by the curator of that group, never by other students.
   Database: supabase/migrations/20261219000300_lesson_reviews.sql (the server checks every right). Works only with the cloud. */
const RV = { mine: {}, group: {}, at: {}, loading: {}, summary: null, sumAt: 0, pick: 0, edit: false };
const RV_FRESH = 60000;   // the lists for the admin and the curator are asked again after a minute
// Another person signed in on the same page: forget what the previous one saw.
function rvWho() { const id = me()?.id || ''; if (RV.who !== id) Object.assign(RV, { who: id, mine: {}, group: {}, at: {}, loading: {}, summary: null, sumAt: 0 }); }

const rvAvg = (sum, n) => (sum / n).toFixed(1).replace('.', LANG === 'en' ? '.' : ',');
const rvStars = n => `<span class="rv-show" role="img" aria-label="Оценка: ${n} из 5">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= n ? 'on' : ''}" aria-hidden="true">★</span>`).join('')}</span>`;

/* ---------- the student: the block in the window after «Закончить урок» ---------- */
function reviewBox(cid, lid) { return LL_CLOUD ? `<div class="rv-box" id="rv-box" data-c="${esc(cid)}" data-l="${esc(lid)}" aria-live="polite"></div>` : ''; }
async function reviewFill() {
  const box = $('#rv-box'); if (!box) return;
  rvWho(); RV.edit = false; RV.pick = 0;
  const cid = box.dataset.c;
  if (!RV.mine[cid]) { try { RV.mine[cid] = await Cloud.reviewMine(cid); } catch { RV.mine[cid] = {}; } }
  reviewDraw();
}
function reviewDraw() {
  const box = $('#rv-box'); if (!box) return;
  const { c: cid, l: lid } = box.dataset, had = RV.mine[cid]?.[lid];
  if (had && !RV.edit) {
    box.innerHTML = `<div class="row wrap gap-s"><span class="b">Ваш отзыв</span>${rvStars(had.stars)}<button class="btn xs ghost" data-act="rv-edit">${I('edit', 's16')} Изменить</button></div>${had.text ? `<p class="small muted mt-s rv-text" translate="no">${esc(had.text)}</p>` : ''}`;
    return;
  }
  const pick = RV.pick || had?.stars || 0;
  box.innerHTML = `<div class="b" id="rv-q">Как вам урок?</div>
    <div class="rv-pick" role="radiogroup" aria-labelledby="rv-q">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="${i <= pick ? 'on' : ''}" role="radio" aria-checked="${i === pick}" aria-label="${i} из 5" data-act="rv-star" data-v="${i}">★</button>`).join('')}</div>
    <textarea class="input" id="rv-text" rows="2" maxlength="1000" placeholder="Комментарий (по желанию)" aria-label="Комментарий (по желанию)">${esc(had?.text || '')}</textarea>
    <div class="row wrap gap-s mt-s"><span class="xs muted grow">Отзыв видят только админ и куратор вашей группы.</span>${had ? '<button class="btn sm ghost" data-act="rv-cancel">Отмена</button>' : ''}<button class="btn sm primary" data-act="rv-send" ${pick ? '' : 'disabled'}>Отправить</button></div>`;
}

/* ---------- the admin and the curator ---------- */
// The reviews of a group, asked from the server at most once a minute; render() runs again when they come.
function groupReviews(cid) {
  if (!LL_CLOUD) return [];
  rvWho();
  if (!RV.loading[cid] && Date.now() - (RV.at[cid] || 0) > RV_FRESH) {
    RV.loading[cid] = true;
    Cloud.reviews(cid).then(list => { RV.group[cid] = list || []; RV.at[cid] = Date.now(); render(); })
      .catch(() => { RV.at[cid] = Date.now(); })
      .finally(() => { RV.loading[cid] = false; });
  }
  return RV.group[cid] || [];
}
// The button at a lesson of a group: «Отзывы: 12 · ★ 4,3». Nothing while there are no reviews.
function reviewBadge(cid, lid) {
  const list = groupReviews(cid).filter(x => x.lesson === lid); if (!list.length) return '';
  const avg = rvAvg(list.reduce((a, x) => a + x.stars, 0), list.length);
  return `<button class="badge badge-btn rv-badge" data-act="rv-list" data-c="${esc(cid)}" data-l="${esc(lid)}">${I('msg')} Отзывы: ${list.length} · ★ ${avg}</button>`;
}
async function reviewsModal(cid, lid) {
  rvWho();
  const c = cls_(cid), l = lessonOf(lid); if (!c || !l) return;
  if (!RV.group[cid]) { try { RV.group[cid] = await Cloud.reviews(cid); RV.at[cid] = Date.now(); } catch (e) { toast(cloudError(e), 'err'); return; } }
  // The lowest marks first: they need attention; among equal ones the newest first.
  const list = RV.group[cid].filter(x => x.lesson === lid).sort((a, b) => a.stars - b.stars || b.at - a.at);
  const avg = list.length ? rvAvg(list.reduce((a, x) => a + x.stars, 0), list.length) : '';
  const rows = list.map(x => { const st = userById(x.student);
    return `<div class="list-row rv-row">${avatar(st, 'sm')}<div class="grow"><div class="row wrap gap-s"><span class="b" translate="no">${esc(st?.name || 'Студент')}</span>${rvStars(x.stars)}<span class="xs muted">${ago(x.at)}</span></div>${x.text ? `<p class="small mt-s rv-text" translate="no">${esc(x.text)}</p>` : '<p class="xs muted mt-s">Без комментария</p>'}</div></div>`; }).join('');
  openModal(`<h2 translate="no">${esc(l.title)}</h2><p class="small muted"><span translate="no">${esc(c.title)}</span> · <span>${list.length ? `Отзывов: ${list.length}, средняя оценка ${avg} из 5` : 'Отзывов пока нет'}</span></p>
    <div class="mt" style="max-height:56vh;overflow:auto">${rows || emptyBox('msg', 'Отзывов пока нет', 'Студент может оставить отзыв, когда закончит урок.')}</div>
    <p class="hint mt">Отзывы видят только админы и куратор этой группы.</p>
    <div class="modal-actions"><button class="btn" data-act="modal-close">Готово</button></div>`, 'lg');
}
// The course tab «Отзывы» for admins: every lesson of the course with its reviews from all groups, the lowest marks on top.
function courseReviews(id) {
  rvWho();
  const m = course(id), groups = courseGroups(id), mine = new Set(groups.map(c => c.id));
  if (LL_CLOUD && !RV.loading.sum && Date.now() - RV.sumAt > RV_FRESH) {
    RV.loading.sum = true;
    Cloud.reviewSummary().then(x => { RV.summary = x || []; RV.sumAt = Date.now(); render(); })
      .catch(e => { RV.sumAt = Date.now(); toast(cloudError(e), 'err'); })
      .finally(() => { RV.loading.sum = false; });
  }
  if (!RV.summary) return `<div class="card"><p class="muted">Загружаем отзывы…</p></div>`;
  const rows = m.lessons.map(x => {
    const l = lessonOf(x.id), parts = RV.summary.filter(r => r.lesson === x.id && mine.has(r.class));
    const n = parts.reduce((a, r) => a + r.n, 0), sum = parts.reduce((a, r) => a + r.sum, 0);
    return l && n ? { l, n, sum, parts } : null;
  }).filter(Boolean).sort((a, b) => a.sum / a.n - b.sum / b.n || b.n - a.n);
  const none = m.lessons.filter(x => lessonOf(x.id)).length - rows.length;
  const body = rows.map(({ l, n, sum, parts }) => `<div class="lesson-row rv-course"><span class="rv-avg"><b>★ ${rvAvg(sum, n)}</b><span class="xs muted">${n} ${plural(n, 'отзыв', 'отзыва', 'отзывов')}</span></span><div class="grow"><div class="b" translate="no">${esc(l.title)}</div>
      <div class="row wrap gap-s mt-s">${parts.map(r => `<button class="badge badge-btn" data-act="rv-list" data-c="${esc(r.class)}" data-l="${esc(l.id)}"><span translate="no">${esc(cls_(r.class)?.title || '')}</span> · ★ ${rvAvg(r.sum, r.n)} (${r.n})</button>`).join('')}</div></div></div>`).join('');
  return `<div class="card"><div class="card-head"><h2>Отзывы об уроках</h2></div>
    ${body || emptyBox('msg', 'Отзывов пока нет', 'Студенты оставляют отзыв в конце урока. Он появится здесь.')}
    ${rows.length && none ? `<p class="hint mt">Без отзывов: ${none} ${plural(none, 'урок', 'урока', 'уроков')}.</p>` : ''}
    <p class="hint mt">Сверху уроки с самой низкой средней оценкой. Нажмите на группу, чтобы прочитать отзывы. Отзывы видят только админы и куратор группы.</p></div>`;
}

const REVACT = {
  'rv-star': el => {
    RV.pick = Number(el.dataset.v);
    $$('.rv-pick button').forEach(b => { const v = Number(b.dataset.v); b.classList.toggle('on', v <= RV.pick); b.setAttribute('aria-checked', v === RV.pick); });
    const send = $('[data-act="rv-send"]'); if (send) send.disabled = false;
  },
  'rv-edit': () => { RV.edit = true; RV.pick = 0; reviewDraw(); $('#rv-text')?.focus(); },
  'rv-cancel': () => { RV.edit = false; RV.pick = 0; reviewDraw(); },
  'rv-send': async el => {
    const box = $('#rv-box'); if (!box) return;
    const { c: cid, l: lid } = box.dataset, stars = RV.pick || RV.mine[cid]?.[lid]?.stars, text = $('#rv-text')?.value.trim() || '';
    if (!stars) return;
    el.disabled = true;
    try {
      (RV.mine[cid] ||= {})[lid] = await Cloud.reviewSave(cid, lid, stars, text);
      RV.edit = false; RV.pick = 0; reviewDraw(); toast('Спасибо за отзыв!', 'ok');
    } catch (e) { el.disabled = false; toast(cloudError(e), 'err'); }
  },
  'rv-list': el => reviewsModal(el.dataset.c, el.dataset.l),
};
