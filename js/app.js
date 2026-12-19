// A-Kartei: Router, Heute-Seite und Lernmodus
import { state, load, onChange, liveCards, saveCard, addReview, removeReview, newIntroducedToday, reviewsOn, fach, FAECHER, imageUrl } from './store.js';
import { schedule, previews, dayStart, addDays, dayKey, parseDate, daysBetween, MIN } from './srs.js';
import { planFor, currentBlock } from './plan.js';
import { rich } from './render.js';
import { $, $$, esc, toast, ICON, BRAIN, plural, fmtTime } from './ui.js';
import * as sync from './sync.js';
import * as db from './db.js';
import { views as cardViews } from './cards.js';
import { views as moreViews, errorsToday } from './more.js';

export const APP_VERSION = '1.1.2';

const views = { heute: viewHeute, lernen: viewLernen, ...cardViews, ...moreViews };
const NAV = [
  ['heute', 'Heute', ICON.home],
  ['karten', 'Karten', ICON.cards],
  ['neu', 'Neu', ICON.plus],
  ['fehler', 'Fehler', ICON.error],
  ['statistik', 'Statistik', ICON.chart],
];

// ---------- Router ----------
export function go(hash) { if (location.hash === '#' + hash) route(); else location.hash = hash; }
let current = null;
async function route() {
  const [name, ...args] = (location.hash.slice(1) || 'heute').split('/').map(decodeURIComponent);
  const view = views[name] || viewHeute;
  if (current?.leave) current.leave();
  current = null;
  const main = $('#view');
  document.body.dataset.view = name;
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === name || (name === 'karte' && a.dataset.v === 'karten') || (name === 'bild' && a.dataset.v === 'neu')));
  const res = await view(main, ...args);
  current = res || null;
  if (!current?.keepScroll) window.scrollTo(0, 0);
  hydrateImages(main);
}

export async function hydrateImages(root = document) {
  for (const el of $$('[data-img]', root)) {
    if (el.dataset.loaded) continue;
    el.dataset.loaded = '1';
    const url = await imageUrl(el.dataset.img);
    if (url) el.src = url;
    else el.replaceWith(Object.assign(document.createElement('div'), { className: 'imgmissing', textContent: 'Bild noch nicht geladen (erst nach Sync verfügbar)' }));
  }
}

export function rerender() { if (current?.refresh) current.refresh(); else route(); }

// ---------- Hilfen ----------
export const S = () => state.settings;

export function dueCounts(filter = {}) {
  const now = Date.now(), eod = addDays(dayStart(now), 1);
  let neu = 0, lern = 0, wdh = 0;
  const newLeft = Math.max(0, (S().newPerDay ?? 15) - newIntroducedToday());
  for (const c of liveCards()) {
    if (c.suspended || !matches(c, filter)) continue;
    const s = c.srs;
    if (s.state === 'new') neu++;
    else if (s.state === 'review') { if (s.due < eod) wdh++; }
    else if (s.due < eod) lern++;
  }
  return { neu: Math.min(neu, newLeft), lern, wdh, neuGesamt: neu, total: Math.min(neu, newLeft) + lern + wdh };
}
const matches = (c, f) => (!f.subject || c.subject === f.subject) && (!f.chapter || c.chapter === f.chapter);

export function streak() {
  const days = new Set(state.reviews.map(r => r.day));
  let n = 0, t = dayStart();
  if (!days.has(dayKey(t))) t = addDays(t, -1);
  while (days.has(dayKey(t))) { n++; t = addDays(t, -1); }
  return n;
}

export function subjectTag(id) {
  const f = fach(id);
  return `<span class="tag s-${f.id}">${esc(f.kurz)}</span>`;
}

export function cardFace(c, side, revealed = false) {
  if (c.type === 'occlusion' && c.occ) {
    const o = c.occ;
    const masks = o.masks.map(m => {
      const isT = m.id === o.maskId;
      if (!isT && o.mode !== 'all') return '';
      const cls = isT ? (revealed ? 'mask open' : 'mask target') : 'mask';
      return `<div class="${cls}" style="left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%"></div>`;
    }).join('');
    const q = side === 'front' && c.front ? `<div class="rich">${rich(c.front)}</div>` : '';
    const a = side === 'back' && c.back ? `<div class="rich">${rich(c.back)}</div>` : '';
    const img = side === 'front' ? `<div class="occ"><img data-img="${esc(o.imageId)}" alt="Abbildung"> ${masks}</div>` : '';
    return q + img + a;
  }
  const txt = side === 'front' ? c.front : c.back;
  const img = side === 'front' ? c.imgFront : c.imgBack;
  return `<div class="rich">${rich(txt)}</div>${img ? `<img class="cardimg" data-img="${esc(img)}" alt="Bild zur Karte">` : ''}`;
}

// ---------- Heute ----------
function countdown() {
  const test = parseDate(S().testDate);
  if (!test) return '';
  const left = daysBetween(Date.now(), test);
  const start = parseDate('2026-12-08');
  const pct = Math.min(100, Math.max(0, ((Date.now() - start) / (test - start)) * 100));
  const d = new Date(test).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const label = left > 1 ? 'Tage bis zum TMSnat' : left === 1 ? 'Tag bis zum TMSnat' : left === 0 ? 'Heute ist Testtag' : 'Test vorbei';
  return `<section class="hero">
    <div class="count"><b>${Math.max(0, left)}</b><span>${label}<small>${esc(d)}</small></span></div>
    <div class="bar" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
  </section>`;
}

function viewHeute(main) {
  const draw = () => {
    const c = dueCounts();
    const doneToday = reviewsOn(dayKey()).length;
    const goal = doneToday + c.total;
    const pct = goal ? Math.round((doneToday / goal) * 100) : 100;
    const plan = planFor(new Date(), S());
    const cur = currentBlock(plan.blocks);
    const er = errorsToday();
    const st = streak();
    const perFach = FAECHER.map(f => ({ f, n: dueCounts({ subject: f.id }).total })).filter(x => x.n);
    const noCards = state.cards.size === 0;

    main.innerHTML = `
      ${countdown()}
      <section class="panel today">
        <div class="row between"><h2>Karteikarten heute</h2>${st ? `<span class="streak" title="Tage in Folge gelernt">${st} ${st === 1 ? 'Tag' : 'Tage'} in Folge</span>` : ''}</div>
        ${noCards ? `<p class="muted">Noch keine Karten. Leg deine ersten an, maximal 15 neue pro Tag, 3 bis 5 pro Unterkapitel.</p>
          <a class="btn primary big" href="#neu">Erste Karte anlegen</a>` : `
        <div class="duebig"><b>${c.total}</b><span>${c.total === 1 ? 'Karte fällig' : 'Karten fällig'}</span></div>
        <div class="chips">
          <span class="chip c-new">${c.neu} neu</span><span class="chip c-learn">${c.lern} lernen</span><span class="chip c-rev">${c.wdh} wiederholen</span>
        </div>
        <div class="goal"><div class="bar small"><i style="width:${pct}%"></i></div><span>${doneToday} von ${goal} erledigt</span></div>
        ${perFach.length > 1 ? `<div class="perfach">${perFach.map(x => `<a href="#lernen/${x.f.id}" class="pf s-${x.f.id}"><span>${esc(x.f.kurz)}</span><b>${x.n}</b></a>`).join('')}</div>` : ''}
        <a class="btn primary big" href="#lernen" ${c.total ? '' : 'aria-disabled="true"'}>${c.total ? 'Lernen starten' : 'Für heute alles erledigt'}</a>`}
      </section>

      <section class="panel">
        <div class="row between"><h2>3 alte Fehler</h2><a href="#fehler" class="link">Fehlerheft</a></div>
        ${er.total === 0 ? '<p class="muted">Noch keine offenen Fehler im Fehlerheft. Trag Fehler direkt nach dem Auswerten ein.</p>'
          : `<p>${er.done} von ${er.list.length} heute wiederholt</p>
             ${er.done < er.list.length ? '<a class="btn" href="#fehler">Jetzt wiederholen</a>' : '<p class="ok">Erledigt</p>'}`}
      </section>

      <section class="panel plan">
        <div class="row between"><h2>${esc(plan.tag)}</h2><span class="muted">${esc(plan.titel)}</span></div>
        ${plan.hinweise.map(h => `<p class="hint">${esc(h)}</p>`).join('')}
        <ol class="blocks">${plan.blocks.map((b, i) => `<li class="${i === cur ? 'now' : ''} ${b.karten ? 'karten' : ''}">
          <time>${esc(b.von)}${b.bis ? '–' + esc(b.bis) : ''}</time><div><b>${esc(b.was)}</b>${b.info ? `<small>${esc(b.info)}</small>` : ''}</div></li>`).join('')}</ol>
        ${plan.training ? `<p class="muted train">Training: ${esc(plan.training)}</p>` : ''}
      </section>
      ${db.volatile ? '<p class="hint">Vorschau-Modus: Dieser Browser erlaubt hier keinen Speicher. Alles, was du anlegst, ist nach dem Neuladen weg.</p>' : ''}
      ${syncHint()}`;
  };
  draw();
  const t = setInterval(draw, 60e3);
  return { refresh: draw, leave: () => clearInterval(t) };
}

function syncHint() {
  if (sync.status.state === 'bereit' || sync.status.state === 'laeuft') return '';
  if (sync.status.state === 'aus') return `<p class="foot muted">Sync ist noch nicht eingerichtet. Deine Daten liegen nur auf diesem Gerät. <a href="#einstellungen">Einstellungen</a></p>`;
  return `<p class="foot muted">${esc(sync.status.msg)} · <a href="#einstellungen">Einstellungen</a></p>`;
}

// ---------- Lernen ----------
function viewLernen(main, subject, chapter) {
  const filter = { subject: subject || null, chapter: chapter || null };
  const sess = { count: 0, correct: 0, ms: 0, undo: null, card: null, revealed: false, shownAt: 0, waitTimer: null };

  function pick() {
    const now = Date.now(), eod = addDays(dayStart(now), 1);
    const cards = liveCards().filter(c => !c.suspended && matches(c, filter));
    const learning = cards.filter(c => (c.srs.state === 'learning' || c.srs.state === 'relearning')).sort((a, b) => a.srs.due - b.srs.due);
    const dueLearn = learning.filter(c => c.srs.due <= now);
    if (dueLearn.length) return { card: dueLearn[0] };
    const reviews = cards.filter(c => c.srs.state === 'review' && c.srs.due < eod).sort((a, b) => a.srs.due - b.srs.due);
    const newLeft = Math.max(0, (S().newPerDay ?? 15) - newIntroducedToday());
    const fresh = newLeft ? cards.filter(c => c.srs.state === 'new').sort((a, b) => a.createdAt - b.createdAt) : [];
    // Neue Karten zwischen die Wiederholungen mischen (jede 4. Karte), damit nicht alle Neuen am Ende kommen
    if (fresh.length && (!reviews.length || sess.count % 4 === 3)) return { card: fresh[0] };
    if (reviews.length) return { card: reviews[0] };
    const soon = learning.filter(c => c.srs.due < eod);
    if (soon.length) {
      if (soon[0].srs.due - now <= 20 * MIN) return { card: soon[0] };
      return { wait: soon[0] };
    }
    return { done: true };
  }

  function header() {
    const c = dueCounts(filter);
    const f = filter.subject ? fach(filter.subject).name + (filter.chapter ? ' · ' + filter.chapter : '') : 'Alle Fächer';
    return `<div class="studybar">
      <a href="#heute" class="iconbtn" aria-label="Lernen beenden">${ICON.close}</a>
      <div class="counts"><span class="c-new">${c.neu}</span><span class="c-learn">${c.lern}</span><span class="c-rev">${c.wdh}</span><small>${esc(f)}</small></div>
      <button class="iconbtn" data-act="undo" aria-label="Letzte Bewertung rückgängig" ${sess.undo ? '' : 'disabled'}>${ICON.undo}</button>
      <button class="iconbtn" data-act="edit" aria-label="Karte bearbeiten" ${sess.card ? '' : 'disabled'}>${ICON.edit}</button>
    </div>`;
  }

  function show() {
    clearTimeout(sess.waitTimer);
    const p = pick();
    if (p.done || p.wait) { sess.card = null; return finish(p.wait); }
    sess.card = p.card; sess.revealed = false; sess.shownAt = Date.now();
    draw();
  }

  function draw() {
    const c = sess.card;
    const pv = previews(c.srs, Date.now(), S());
    main.innerHTML = `${header()}
      <article class="study ${sess.revealed ? 'revealed' : ''}">
        <div class="meta">${subjectTag(c.subject)}${c.chapter ? `<span class="muted">${esc(c.chapter)}</span>` : ''}${c.srs.state === 'new' ? '<span class="tag c-new">neu</span>' : ''}</div>
        <div class="face front">${cardFace(c, 'front', sess.revealed)}</div>
        ${sess.revealed && (c.type !== 'occlusion' || c.back) ? `<hr><div class="face back">${cardFace(c, 'back', true)}</div>` : ''}
      </article>
      <div class="answer">
        ${sess.revealed ? `<div class="rate">
          <button data-rate="1" class="r1"><b>Nochmal</b><small>${pv[0]}</small></button>
          <button data-rate="2" class="r2"><b>Schwer</b><small>${pv[1]}</small></button>
          <button data-rate="3" class="r3"><b>Gut</b><small>${pv[2]}</small></button>
          <button data-rate="4" class="r4"><b>Leicht</b><small>${pv[3]}</small></button></div>`
        : `<button class="btn primary big" data-act="reveal">Antwort zeigen</button>`}
      </div>`;
    hydrateImages(main);
  }

  function finish(wait) {
    const min = Math.round(sess.ms / 60000);
    const pct = sess.count ? Math.round((sess.correct / sess.count) * 100) : 0;
    main.innerHTML = `${header()}
      <section class="panel done">
        ${BRAIN}
        <h2>${wait ? 'Kurze Pause' : sess.count ? 'Geschafft' : 'Nichts fällig'}</h2>
        ${sess.count ? `<p>${plural(sess.count, 'Karte', 'Karten')} in ${min < 1 ? 'unter 1' : min} Min, ${pct} % gewusst.</p>` : ''}
        ${wait ? `<p>Die nächste Lernkarte ist um ${fmtTime(wait.srs.due)} wieder dran.</p><button class="btn" data-act="force">Jetzt trotzdem weiter</button>` : ''}
        <a class="btn primary" href="#heute">Zurück zu Heute</a>
      </section>`;
    if (wait) sess.waitTimer = setTimeout(show, Math.max(1000, wait.srs.due - Date.now() + 500));
    sync.syncNow();
  }

  async function rate(r) {
    const c = sess.card;
    if (!c || !sess.revealed) return;
    const now = Date.now();
    const prev = structuredClone(c.srs);
    const ms = Math.min(60000, now - sess.shownAt);
    c.srs = schedule(prev, r, now, S());
    const rev = await addReview({ cardId: c.id, at: now, day: dayKey(now), rating: r, prevState: prev.state, ivl: c.srs.ivl, ms, wasNew: prev.state === 'new', subject: c.subject });
    await saveCard(c);
    sess.undo = { id: c.id, prev, revId: rev.id, ms, r };
    sess.count++; sess.ms += ms; if (r > 1) sess.correct++;
    show();
  }

  async function undo() {
    const u = sess.undo;
    if (!u) return;
    const c = state.cards.get(u.id);
    if (!c) return;
    c.srs = u.prev;
    await saveCard(c);
    await removeReview(u.revId);
    sess.count--; sess.ms -= u.ms; if (u.r > 1) sess.correct--;
    sess.undo = null;
    sess.card = c; sess.revealed = true; sess.shownAt = Date.now();
    draw();
    toast('Rückgängig gemacht');
  }

  function onClick(e) {
    const b = e.target.closest('[data-act],[data-rate]');
    if (!b) { if (!sess.revealed && sess.card && e.target.closest('.study')) reveal(); return; }
    if (b.dataset.rate) return rate(+b.dataset.rate);
    const a = b.dataset.act;
    if (a === 'reveal') reveal();
    else if (a === 'undo') undo();
    else if (a === 'edit' && sess.card) go(`karte/${sess.card.id}/lernen`);
    else if (a === 'force') {
      const p = liveCards().filter(c => !c.suspended && matches(c, filter) && c.srs.state !== 'new' && c.srs.state !== 'review').sort((x, y) => x.srs.due - y.srs.due)[0];
      if (p) { sess.card = p; sess.revealed = false; sess.shownAt = Date.now(); draw(); }
    }
  }
  function reveal() { sess.revealed = true; draw(); }
  function onKey(e) {
    if (e.target.matches('input,textarea')) return;
    if (!sess.revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (sess.card) reveal(); }
    else if (sess.revealed && ['1', '2', '3', '4'].includes(e.key)) rate(+e.key);
    else if (sess.revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); rate(3); }
    else if (e.key === 'z' && (e.metaKey || e.ctrlKey)) undo();
  }
  main.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  show();
  return {
    refresh: () => {},
    leave: () => { main.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); clearTimeout(sess.waitTimer); },
  };
}

// ---------- Start ----------
function applyTheme() {
  const t = S().theme || 'dark';
  document.documentElement.dataset.theme = t === 'system' ? '' : t;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name=theme-color]')?.setAttribute('content', dark ? '#0d0d12' : '#f6f6f8');
}
export { applyTheme };

async function start() {
  $('#nav').innerHTML = NAV.map(([v, l, i]) => `<a href="#${v}" data-v="${v}" class="${v === 'neu' ? 'plus' : ''}">${i}<span>${l}</span></a>`).join('');
  $('#gear').innerHTML = ICON.gear;
  await load();
  applyTheme();
  onChange(() => { applyTheme(); if (document.body.dataset.view !== 'lernen') rerender(); });
  window.addEventListener('hashchange', route);
  await route();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

  // Sync: beim Start, wenn wieder online, wenn die App in den Hintergrund geht und alle 3 Minuten
  const auto = () => sync.syncNow().then(r => { if (r?.ok && r.pulled) rerender(); });
  sync.onStatus(s => { const el = $('#syncdot'); if (el) { el.dataset.s = s.state; el.title = s.msg; } });
  if (await sync.init().catch(() => false)) { auto(); sync.prefetchImages(); }
  window.addEventListener('online', auto);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sync.syncNow(); else auto(); });
  setInterval(() => { if (document.visibilityState === 'visible') sync.syncNow(); }, 180e3);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w);
        });
      });
    }).catch(() => {});
  }
}

function showUpdate(worker) {
  const b = document.createElement('button');
  b.className = 'updatebar';
  b.textContent = 'Neue Version verfügbar: tippen zum Aktualisieren';
  b.onclick = () => { worker.postMessage('skipWaiting'); };
  document.body.append(b);
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
}

start().catch(e => {
  console.error(e);
  $('#view').innerHTML = `<section class="panel"><h2>Fehler beim Start</h2><p>${esc(e.message || e)}</p></section>`;
});
