'use strict';
/* =========================================================
   More exercise types: timed test, interactive video, PDF,
   Wordwall / Genially embeds, labelled picture (diagram)
   ========================================================= */

const safeLink = u => /^(https:\/\/|data:application\/pdf;|data:video\/)/i.test(String(u || '').trim()) ? String(u).trim() : '';
const fmtClock = s => `${Math.floor(s / 60)}:${pad(Math.max(0, Math.floor(s % 60)))}`;
const parseClock = v => {
  const m = String(v || '').trim().match(/^(?:(\d+):)?(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return 0;
  return m[3] != null ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] : (+m[1] || 0) * 60 + +m[2];
};

/* ---------- Timed test ---------- */
const TIMER_KEY = k => 'levelline:timer:' + k;
const timerStart = k => { try { return +localStorage.getItem(TIMER_KEY(k)) || 0; } catch { return 0; } };
const timerSet = (k, at) => { try { at ? localStorage.setItem(TIMER_KEY(k), String(at)) : localStorage.removeItem(TIMER_KEY(k)); } catch {} };
const TIMER_FIRED = new Set();

T.test_timed = {
  label: 'Тест на время', icon: 'clock', auto: true,
  def: () => ({ time: 120, qs: [{ q: 'She ___ to school every day.', opts: [{ t: 'goes', c: true }, { t: 'go', c: false }, { t: 'going', c: false }] }] }),
  render: (ex, st) => {
    const total = +ex.data.time || 120, n = ex.data.qs.length;
    const head = `${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')} · ${fmtClock(total)}`;
    if (!st.inter || st.res) return `<div class="timed-info small muted">${I('clock', 's16')} ${head}</div>${T.test.render(ex, st)}`;
    const started = timerStart(st.k);
    if (!started) return `<div class="timed-start"><div class="ibox lg">${I('clock', 's24')}</div><div class="grow"><div class="b">${head}</div><div class="small muted">Таймер запустится после нажатия «Начать». Когда время выйдет, ответы отправятся сами.</div></div><button class="btn primary" data-act="tt-start">${I('play', 's16')} Начать</button></div>`;
    const end = started + total * 1000, left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    return `<div class="timed-bar ${left <= 10 ? 'low' : ''}" data-timer="${esc(st.k)}" data-end="${end}" data-total="${total}" role="timer" aria-live="off"><span class="timed-clock">${I('clock', 's16')} <b data-timer-left>${fmtClock(left)}</b></span><span class="timed-track"><i style="width:${Math.min(100, left / total * 100)}%"></i></span></div>${T.test.render(ex, st)}`;
  },
  eval: (ex, d) => T.test.eval(ex, d),
  editor: ex => `<div class="field"><label class="label" for="tt-time">Время на тест</label><select class="input" id="tt-time" name="time">${[[30, '30 секунд'], [60, '1 минута'], [90, '1,5 минуты'], [120, '2 минуты'], [180, '3 минуты'], [300, '5 минут'], [600, '10 минут'], [900, '15 минут'], [1200, '20 минут']].map(([v, l]) => `<option value="${v}" ${+ex.data.time === v ? 'selected' : ''}>${l}</option>`).join('')}</select><div class="hint">Студент нажимает «Начать», и идёт обратный отсчёт. Когда время выйдет, ответы отправятся автоматически.</div></div>${T.test.editor(ex)}`,
  read: f => ({ time: +f.time.value || 120, ...T.test.read(f) }),
};
setInterval(() => {
  for (const bar of document.querySelectorAll('[data-timer]')) {
    const k = bar.dataset.timer, total = +bar.dataset.total;
    const left = Math.max(0, Math.ceil((+bar.dataset.end - Date.now()) / 1000));
    const label = bar.querySelector('[data-timer-left]'); if (label) label.textContent = fmtClock(left);
    const fill = bar.querySelector('.timed-track i'); if (fill) fill.style.width = Math.min(100, left / total * 100) + '%';
    bar.classList.toggle('low', left <= 10);
    if (left === 0 && !TIMER_FIRED.has(k) && REG[k]) {
      TIMER_FIRED.add(k);
      toast('Время вышло — ответы отправлены', '');
      checkEx(k);
    }
  }
}, 500);

/* ---------- Interactive video ---------- */
let ytApi = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApi) return ytApi;
  ytApi = new Promise(resolve => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    document.head.appendChild(s);
  });
  return ytApi;
}
const VQ = new Map(); // exercise key -> { player, last, timer }
T.video_quiz = {
  label: 'Интерактивное видео', icon: 'video', auto: true,
  def: () => ({ url: '', qs: [{ at: 20, q: 'What is the main idea?', opts: [{ t: 'Вариант A', c: true }, { t: 'Вариант B', c: false }] }] }),
  render: (ex, st) => {
    const url = safeLink(ex.data.url), id = ytId(ex.data.url || '');
    const player = id ? `<div class="ratio"><iframe data-vq-yt="${esc(id)}" id="vq-${esc(ex.id)}-${hashStr(st.k)}" src="https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0&playsinline=1&origin=${encodeURIComponent(location.origin)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="${esc(richPlain(ex.title) || 'Видео')}"></iframe></div>`
      : url ? `<div class="ratio"><video data-vq-video src="${esc(url)}" controls playsinline preload="metadata"></video></div>`
      : emptyBox('video', 'Видео не добавлено', 'Вставьте ссылку на YouTube или загрузите видеофайл');
    const qs = ex.data.qs.map((q, qi) => {
      const multi = q.multi ?? q.opts.filter(o => o.c).length > 1, sel = st.d.s?.[qi] || [];
      const opts = q.opts.map((o, oi) => {
        let c = sel.includes(oi) ? 'sel' : '';
        if (st.res) { if (sel.includes(oi)) c = (q.multi != null ? st.res[qi] : o.c) ? 'ok' : 'bad'; else if (st.reveal && o.c) c = 'ok'; }
        else if (st.reveal && o.c) c += ' ok';
        return `<button class="opt ${multi ? 'multi' : ''} ${c}" data-act="vq-opt" data-q="${qi}" data-o="${oi}" ${st.inter ? '' : 'disabled'} role="${multi ? 'checkbox' : 'radio'}" aria-checked="${sel.includes(oi)}"><span class="mk"></span><span class="opt-text">${richText(o.t)}</span></button>`;
      }).join('');
      return `<div class="q vq-q" data-vq-at="${+q.at || 0}" data-vq-i="${qi}"><div class="q-t"><button type="button" class="vq-time" data-act="vq-seek" data-t="${+q.at || 0}" title="Перейти к этому месту видео">${I('play', 's16')} ${fmtClock(+q.at || 0)}</button><span class="question-text">${richText(q.q)}</span>${multi ? '<span class="badge">несколько ответов</span>' : ''}</div><div class="opts" role="${multi ? 'group' : 'radiogroup'}">${opts}</div></div>`;
    }).join('');
    return `<div class="vq" data-vq>${player}${st.inter ? '<p class="hint mt-s">Видео остановится в нужный момент — ответьте на вопрос и продолжайте смотреть.</p>' : ''}<div class="vq-list mt">${qs}</div></div>`;
  },
  eval: (ex, d) => T.test.eval(ex, d),
  editor: ex => {
    const base = T.test.editor(ex).replace(/<span class="ex-num">(\d+)<\/span>/g, (_, n) => `<span class="ex-num">${n}</span><input class="input q-at" value="${fmtClock(+ex.data.qs[n - 1]?.at || 0)}" aria-label="Время вопроса ${n}" title="Когда остановить видео (мин:сек)" style="width:76px;flex:none">`);
    return `<div class="field"><label class="label" for="vq-url">Ссылка на YouTube или видеофайл</label><input class="input" id="vq-url" name="url" value="${esc(ex.data.url)}" placeholder="https://www.youtube.com/watch?v=…">${LL_CLOUD ? `<div class="row mt-s"><label class="btn sm">${I('upload', 's16')} Загрузить видеофайл<input type="file" accept="video/mp4,video/webm,video/quicktime" data-upload-video hidden></label><span class="hint">mp4, webm или mov до 50 МБ</span></div>` : ''}</div>
      <div class="hint mb">У каждого вопроса укажите время <span class="syntax">мин:сек</span> — в этот момент видео остановится и студент ответит.</div>${base}`;
  },
  read: f => {
    const data = T.test.read(f);
    $$('.qb', f).forEach((b, i) => { if (data.qs[i]) data.qs[i].at = parseClock($('.q-at', b)?.value); });
    data.qs.sort((a, b) => a.at - b.at);
    return { url: f.url.value.trim(), qs: data.qs };
  },
};
function vqFocus(box, qi) {
  const q = box.querySelector(`.vq-q[data-vq-i="${qi}"]`); if (!q) return;
  box.querySelectorAll('.vq-q.now').forEach(x => x.classList.remove('now'));
  q.classList.add('now');
  q.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function vqTick(box, current, pause) {
  const state = VQ.get(box) || { last: 0 };
  const answered = box.closest('.ex')?.dataset.k;
  const draft = DR[answered] || {};
  for (const q of box.querySelectorAll('.vq-q')) {
    const at = +q.dataset.vqAt, qi = +q.dataset.vqI;
    if (state.last < at && current >= at && current - at < 2 && !(draft.s?.[qi]?.length) && !q.querySelector('.opt:disabled')) {
      pause(); vqFocus(box, qi); toast('Ответьте на вопрос, потом продолжайте видео'); break;
    }
  }
  state.last = current; VQ.set(box, state);
}
function wireVideoQuizzes(root = document) {
  root.querySelectorAll?.('[data-vq]:not([data-vq-ready])').forEach(box => {
    box.setAttribute('data-vq-ready', '1');
    const video = box.querySelector('[data-vq-video]');
    if (video) {
      video.addEventListener('timeupdate', () => vqTick(box, video.currentTime, () => video.pause()));
      VQ.set(box, { last: 0, seek: t => { video.currentTime = t; video.play().catch(() => {}); } });
      return;
    }
    const frame = box.querySelector('[data-vq-yt]'); if (!frame) return;
    loadYouTubeApi().then(YT => {
      if (!frame.isConnected) return;
      const player = new YT.Player(frame.id, { events: { onReady: () => {
        const state = { last: 0, seek: t => { player.seekTo(t, true); player.playVideo(); } };
        VQ.set(box, state);
        state.timer = setInterval(() => {
          if (!box.isConnected) { clearInterval(state.timer); return; }
          if (player.getPlayerState?.() === 1) vqTick(box, player.getCurrentTime(), () => player.pauseVideo());
        }, 300);
      } } });
    });
  });
}
new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) wireVideoQuizzes(n.parentNode || n); })
  .observe(document.documentElement, { childList: true, subtree: true });

/* ---------- Link button: text and a button that opens another site in a new tab ---------- */
const webLink = u => {
  let s = String(u || '').trim();
  if (s && !/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  try { const url = new URL(s); return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : ''; } catch { return ''; }
};
T.link = {
  label: 'Ссылка', icon: 'link', info: true,
  def: () => ({ text: '', url: '', button: '' }),
  render: (ex, st) => {
    const { text, button } = ex.data, url = webLink(ex.data.url);
    if (!url) return emptyBox('link', 'Ссылка ещё не добавлена', st.ctx.teacher ? (ex.data.url ? 'Адрес написан с ошибкой. Проверьте его в редакторе.' : 'Вставьте адрес сайта в редакторе.') : 'Учитель скоро добавит ссылку.');
    return `<div class="link-card">${String(text || '').trim() ? `<p class="txt">${richText(text, linkText)}</p>` : ''}<a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${button ? `<span translate="no">${esc(button)}</span>` : '<span>Перейти по ссылке</span>'}<span class="sr"> (откроется в новой вкладке)</span></a><span class="link-host" translate="no">${esc(new URL(url).hostname.replace(/^www\./, ''))}</span></div>`;
  },
  editor: ex => `<label class="label" for="ln-url">Адрес сайта</label><input class="input" id="ln-url" name="url" inputmode="url" autocomplete="off" value="${esc(ex.data.url)}" placeholder="https://quizlet.com/…">
    ${ex.data.url && !webLink(ex.data.url) ? '<p class="small" style="color:var(--bad)">Адрес написан с ошибкой. Проверьте его.</p>' : ''}
    <div class="field mt"><span class="label">Текст над кнопкой</span>${richField('text', ex.data.text, tr('Текст над кнопкой'), 3)}</div>
    <div class="field"><label class="label" for="ln-btn">Надпись на кнопке</label><input class="input" id="ln-btn" name="button" maxlength="60" value="${esc(ex.data.button || '')}" placeholder="Перейти по ссылке"></div>
    <div class="hint">Сайт откроется в новой вкладке, урок останется открытым.</div>`,
  read: f => ({ url: f.url.value.trim(), text: f.text.value, button: f.button.value.trim() }),
};

/* ---------- PDF document ---------- */
T.pdf = {
  label: 'PDF-документ', icon: 'fileText', info: true,
  def: () => ({ url: '', name: '' }),
  render: ex => {
    const url = safeLink(ex.data.url);
    if (!url) return emptyBox('fileText', 'PDF ещё не добавлен', ex.data.url ? 'Ссылка на документ должна начинаться с https://' : 'Учитель скоро прикрепит документ.');
    return `<div class="pdf-box"><iframe src="${esc(url)}#view=FitH" title="${esc(ex.data.name || richPlain(ex.title) || 'PDF-документ')}" loading="lazy"></iframe></div>
      <div class="row wrap gap-s mt-s"><a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">${I('right', 's16')} Открыть на весь экран</a>${ex.data.name ? `<span class="small muted">${esc(ex.data.name)}</span>` : ''}</div>`;
  },
  editor: ex => `<span class="label">PDF-файл</span><div class="rec">${ex.data.url ? `<span class="ibox">${I('fileText')}</span><span class="grow small b">${esc(ex.data.name || 'Документ прикреплён')}</span>` : `<span class="ibox">${I('fileText')}</span><span class="grow small muted">Файл не загружен</span>`}<label class="btn sm">${I('upload', 's16')} ${ex.data.url ? 'Заменить' : 'Загрузить PDF'}<input type="file" accept="application/pdf" data-upload-pdf hidden></label></div>
    <input type="hidden" name="file" value="${esc(isOwnFile(ex.data.url) ? ex.data.url : '')}"><input type="hidden" name="fname" value="${esc(ex.data.name || '')}">
    <div class="field mt"><label class="label" for="pdf-url">…или ссылка на PDF</label><input class="input" id="pdf-url" name="url" value="${esc(isOwnFile(ex.data.url) ? '' : ex.data.url)}" placeholder="https://example.com/file.pdf"></div>
    <div class="hint">До ${LL_CLOUD ? '50' : '3'} МБ. На телефоне студент сможет открыть документ на весь экран.</div>`,
  read: f => { const url = f.url.value.trim(); return { url: url || f.file.value, name: url ? '' : f.fname.value }; },
};

/* ---------- Wordwall / Genially ---------- */
function embedFrom(input, hosts) {
  const raw = String(input || '').trim();
  const src = (raw.match(/src\s*=\s*["']([^"']+)["']/i) || [])[1] || raw;
  try {
    const u = new URL(src.replace(/&amp;/g, '&'));
    if (u.protocol !== 'https:' || !hosts.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) return null;
    return u.href;
  } catch { return null; }
}
/* slides: the page is a 16:9 slide, so the window keeps that shape on every screen (a long page can ask for a tall window). */
const embedHeight = (ex, slides) => slides && (+ex.data.height || 0) < 800 ? '' : ` style="height:${Math.max(240, Math.min(900, +ex.data.height || 480))}px"`;
const embedFrame = (url, ex, label, slides) => {
  const height = embedHeight(ex, slides);
  return `<div class="embed-box${height ? '' : ' fit'}"${height}><div class="embed-in"><iframe src="${esc(url)}" loading="lazy" allowfullscreen allow="fullscreen; autoplay" referrerpolicy="strict-origin-when-cross-origin" title="${esc(richPlain(ex.title) || label)}"></iframe><button type="button" class="btn icon embed-close" data-act="embed-close" aria-label="Закрыть">${I('x')}</button></div></div>`;
};
function embedType(label, icon, hosts, help, toEmbed, slides = false) {
  return {
    label, icon, info: true, hosts,
    def: () => ({ code: '', height: 480 }),
    render: ex => {
      const url = embedFrom(ex.data.code, hosts);
      if (!url) return emptyBox(icon, `${label}: ещё не добавлено`, 'Учитель скоро добавит задание.');
      const frame = toEmbed(url);
      return frame
        ? `${embedFrame(frame, ex, label, slides)}<div class="row wrap gap-s mt-s"><button type="button" class="btn sm" data-act="embed-full">${I('maximize', 's16')} На весь экран</button><a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener">${I('right', 's16')} Открыть в новой вкладке</a></div>`
        : `<div class="panel soft row"><div class="ibox">${I(icon)}</div><div class="grow small">Это задание открывается на сайте ${esc(label)}.</div><a class="btn sm primary" href="${esc(url)}" target="_blank" rel="noopener">Открыть</a></div>`;
    },
    editor: ex => `<div class="field"><label class="label" for="em-code">Ссылка или код встраивания</label><textarea class="input" id="em-code" name="code" rows="3" placeholder="&lt;iframe src=&quot;https://…&quot;&gt;&lt;/iframe&gt; или https://…">${esc(ex.data.code)}</textarea><div class="hint">${help}</div></div>
      <div class="field"><label class="label" for="em-h">Высота окна</label><select class="input" id="em-h" name="height">${(slides ? [[480, 'По размеру слайда'], [800, 'Длинная страница']] : [[360, 'Низкое'], [480, 'Среднее'], [640, 'Высокое'], [800, 'Очень высокое']]).map(([v, l]) => `<option value="${v}" ${+ex.data.height === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${ex.data.code && !embedFrom(ex.data.code, hosts) ? `<p class="small" style="color:var(--bad)">Ссылка не похожа на ${esc(label)}. Проверьте адрес.</p>` : ''}`,
    read: f => ({ code: f.code.value.trim(), height: +f.height.value || 480 }),
  };
}
T.wordwall = embedType('Wordwall', 'grid', ['wordwall.net'],
  'В Wordwall нажмите «Поделиться» → «Встроить» и скопируйте код. Обычная ссылка на задание тоже подойдёт — студент откроет его в новой вкладке.',
  url => /\/embed\//.test(new URL(url).pathname) ? url : null);
T.genially = embedType('Genially', 'layers', ['genial.ly', 'genially.com'],
  'В Genially нажмите «Поделиться» и скопируйте ссылку или код встраивания.',
  url => { const u = new URL(url); return /^view\./.test(u.hostname) || /\/embed\//.test(u.pathname) ? url : null; }, true);
/* Quizlet: any link to a set opens as its own window (cards, or the game named in the link). */
T.quizlet = embedType('Quizlet', 'cards', ['quizlet.com'],
  'Скопируйте ссылку на набор Quizlet. Откроются карточки, а если в ссылке есть match, test или learn, то эта игра. Набор должен быть доступен всем.',
  url => {
    const u = new URL(url), id = (u.pathname.match(/\/(\d{6,})(?=\/|$)/) || [])[1]; if (!id) return null;
    const mode = (u.pathname.match(/\/(match|test|learn|spell)(?=\/|$)/) || [])[1] || 'flashcards', by = u.searchParams.get('i');
    return `https://quizlet.com/${id}/${mode}/embed?${by ? `i=${encodeURIComponent(by)}&` : ''}x=1jj1`;
  });
T.miro = embedType('Miro', 'board', ['miro.com'],
  'В Miro откройте доступ к доске по ссылке («Anyone with the link») и скопируйте ссылку.',
  url => {
    const u = new URL(url), id = (u.pathname.match(/^\/app\/(?:board|live-embed|embed)\/([\w=-]+)/) || [])[1]; if (!id) return null;
    // A link to one object of the board, or with a chosen part of it, opens there; otherwise Miro decides.
    const place = ['moveToViewport', 'moveToWidget'].filter(k => u.searchParams.get(k)).map(k => `&${k}=${encodeURIComponent(u.searchParams.get(k))}`).join('');
    return `https://miro.com/app/live-embed/${id}/?embedMode=view_only_without_ui${place}`;
  });
T.learningapps = embedType('LearningApps', 'puzzle', ['learningapps.org'],
  'Скопируйте ссылку на задание LearningApps.',
  url => {
    const u = new URL(url), v = u.searchParams.get('v'), app = u.searchParams.get('app') || (u.pathname.match(/^\/(?:view)?(\d+)$/) || [])[1];
    return v ? `https://learningapps.org/watch?v=${encodeURIComponent(v)}` : app ? `https://learningapps.org/watch?app=${encodeURIComponent(app)}` : null;
  });
/* iSLCollective: a video that stops and asks questions. Only its own window is allowed inside other sites, and it needs just the number of the lesson. */
T.islcollective = embedType('iSLCollective', 'video', ['islcollective.com'],
  'Скопируйте ссылку на видеоурок iSLCollective.',
  url => {
    const u = new URL(url), id = (u.pathname.match(/^\/english-esl-video-lessons\/(?:.*\/)?(\d{4,})\/?$/) || [])[1];
    return id ? `https://en.islcollective.com/english-esl-video-lessons/embed/${id}` : null;
  });
const EMBED_TYPES = ['wordwall', 'genially', 'quizlet', 'miro', 'learningapps', 'islcollective'];
/* Full screen. Android turns a slide to landscape by itself; iPhone has no full screen for a part of a page, so there the window goes over the page. */
function embedOpen(box) {
  const over = () => { if (box.showPopover) { box.popover = 'manual'; box.showPopover(); } };
  box.classList.add('full');
  if (!box.requestFullscreen) return over();
  box.requestFullscreen().then(() => { if (box.classList.contains('fit')) screen.orientation?.lock?.('landscape').catch(() => {}); }, over);
}
function embedClose(box) {
  if (document.fullscreenElement === box) document.exitFullscreen();
  if (box.popover) { box.hidePopover(); box.popover = null; }
  box.classList.remove('full');
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) $$('.embed-box.full').forEach(embedClose); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('.embed-box.full').forEach(embedClose); });

/* ---------- Labelled picture (diagram) ---------- */
T.diagram = {
  label: 'Подпиши картинку', icon: 'target', auto: true,
  def: () => ({ img: '', points: [] }),
  render: (ex, st) => {
    const d = ex.data, pts = d.points || [];
    if (!d.img) return emptyBox('target', 'Картинка не добавлена', st.ctx.teacher ? 'Загрузите картинку и отметьте точки в редакторе.' : 'Учитель скоро добавит задание.');
    const cls_ = i => st.res ? (st.res[i] ? 'ok' : 'bad') : '';
    return `<div class="diagram"><img src="${esc(d.img)}" alt="${esc(richPlain(ex.title) || 'Картинка')}">${pts.map((p, i) => `<span class="dg-pin ${cls_(i)}" style="left:${+p.x}%;top:${+p.y}%">${i + 1}</span>`).join('')}</div>
      <div class="dg-list">${pts.map((p, i) => `<label class="dg-row"><span class="dg-num ${cls_(i)}">${i + 1}</span><input class="gap ${cls(st.res, i)}" data-gi="${i}" value="${esc(st.d.g?.[i] || '')}" ${st.inter ? '' : 'disabled'} aria-label="Подпись к точке ${i + 1}" autocomplete="off" spellcheck="false">${st.reveal && (!st.res || !st.res[i]) && p.a ? `<span class="right-ans">${esc(String(p.a).split('/')[0])}</span>` : ''}</label>`).join('')}</div>`;
  },
  eval: (ex, d) => (ex.data.points || []).map((p, i) => String(p.a || '').split('/').map(norm).includes(norm(d.g?.[i]))),
  editor: ex => {
    const d = ex.data, pts = d.points || [];
    return `<label class="label">Картинка</label><input class="input" name="url" value="${esc(isOwnFile(d.img) ? '' : d.img)}" placeholder="https://… или загрузите файл"><input type="hidden" name="file" value="${esc(isOwnFile(d.img) ? d.img : '')}"><input type="hidden" name="points" value="${esc(JSON.stringify(pts))}">
      <div class="row mt-s"><label class="btn sm">${I('upload', 's16')} Загрузить картинку<input type="file" accept="image/*" data-upload="file" hidden></label></div>
      ${d.img ? `<p class="hint mt">Нажмите на картинку, чтобы поставить точку. Под картинкой напишите правильную подпись (варианты через «/»).</p><div class="diagram editing" data-dg-canvas><img src="${esc(d.img)}" alt="">${pts.map((p, i) => `<span class="dg-pin" style="left:${+p.x}%;top:${+p.y}%">${i + 1}</span>`).join('')}</div>
      <div class="dg-list">${pts.map((p, i) => `<div class="dg-row"><span class="dg-num">${i + 1}</span><input class="input dg-a" data-i="${i}" value="${esc(p.a || '')}" placeholder="Правильная подпись" aria-label="Подпись к точке ${i + 1}"><button type="button" class="btn icon sm ghost" data-act="dg-del" data-i="${i}" aria-label="Удалить точку ${i + 1}">${I('trash')}</button></div>`).join('') || '<p class="small muted">Точек пока нет.</p>'}</div>` : ''}`;
  },
  read: f => {
    let pts = []; try { pts = JSON.parse(f.points.value || '[]'); } catch {}
    $$('.dg-a', f).forEach(input => { if (pts[+input.dataset.i]) pts[+input.dataset.i].a = input.value; });
    return { img: f.url.value.trim() || f.file.value, points: pts };
  },
};
document.addEventListener('click', e => {
  const canvas = e.target.closest('[data-dg-canvas]'); if (!canvas || !ED || ED.ex.type !== 'diagram') return;
  if (e.target.closest('.dg-pin')) return;
  const r = canvas.getBoundingClientRect();
  edRead();
  ED.ex.data.points.push({ x: +((e.clientX - r.left) / r.width * 100).toFixed(1), y: +((e.clientY - r.top) / r.height * 100).toFixed(1), a: '' });
  render();
  setTimeout(() => $$('.dg-a').at(-1)?.focus(), 30);
});

/* ---------- actions ---------- */
const EXTRAACT = {
  'embed-full': el => embedOpen(el.closest('.row').previousElementSibling),
  'embed-close': el => embedClose(el.closest('.embed-box')),
  'tt-start': el => { const k = kOf(el); if (!k) return; timerSet(k, Date.now()); TIMER_FIRED.delete(k); refreshEx(k); },
  'vq-opt': el => {
    const k = kOf(el), entry = REG[k]; if (!entry) return;
    const d = DR[k] ||= {}, q = +el.dataset.q, o = +el.dataset.o, question = entry.ex.data.qs[q];
    const multi = question.multi ?? question.opts.filter(x => x.c).length > 1;
    d.s ||= {}; let s = d.s[q] || []; s = multi ? (s.includes(o) ? s.filter(x => x !== o) : [...s, o]) : [o]; d.s[q] = s;
    // Update in place so the video keeps playing.
    el.closest('.opts').querySelectorAll('[data-act="vq-opt"]').forEach(b => { const on = s.includes(+b.dataset.o); b.classList.toggle('sel', on); b.setAttribute('aria-checked', on); });
  },
  'vq-seek': el => { const box = el.closest('[data-vq]'); const state = box && VQ.get(box); const t = +el.dataset.t; if (state?.seek) { state.last = Math.max(0, t - 0.5); state.seek(Math.max(0, t - 0.5)); box.querySelector('.ratio')?.scrollIntoView({ block: 'nearest' }); } },
  'pic-del': el => { edRead(); ED.ex.data.items.splice(+el.dataset.i, 1); render(); },
  'dg-del': el => { edRead(); ED.ex.data.points.splice(+el.dataset.i, 1); render(); },
};

/* Clear a finished timer once the answer is saved. */
const _setA = setA;
setA = function (k, ctx, value) { timerSet(k, 0); return _setA(k, ctx, value); };

/* Template picker: real types instead of «скоро». */
TEMPLATE_GROUPS.splice(TEMPLATE_GROUPS.findIndex(([g]) => g === 'Скоро'), 1);
TEMPLATE_GROUPS.find(([g]) => g === 'Тесты')[1].push('test_timed');
TEMPLATE_GROUPS.find(([g]) => g === 'Медиа')[1].push('video_quiz', 'pdf', 'diagram');
TEMPLATE_GROUPS.push(['Встроить с других сайтов', EMBED_TYPES]);
