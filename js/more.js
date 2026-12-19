// Fehlerheft, Statistik, Einstellungen (inkl. Import/Export)
import { state, FAECHER, fach, BEREICHE, URSACHEN, saveError, deleteError, saveSettings, liveCards, makeCard, saveCards, saveImage, compressImage, load } from './store.js';
import { dayKey, dayStart, addDays, maturity, DAY } from './srs.js';
import { SIMULATIONEN } from './plan.js';
import { rich, plain } from './render.js';
import { $, $$, esc, toast, ask, ICON, fmtDate, fmtTime, plural } from './ui.js';
import { go, hydrateImages, streak, S, applyTheme, APP_VERSION } from './app.js';
import { setDraft } from './cards.js';
import * as sync from './sync.js';
import * as db from './db.js';

// ================= Fehlerheft =================
const lastRev = e => (e.reviews?.length ? e.reviews[e.reviews.length - 1].at : 0);
const ursache = id => URSACHEN.find(u => u.id === id)?.name || id;

export function errorsToday() {
  const k = dayKey();
  const open = [...state.errors.values()].filter(e => e.status === 'open');
  let rec = null;
  try { rec = JSON.parse(localStorage.getItem('a-kartei-errtoday') || 'null'); } catch { /* neu wählen */ }
  if (!rec || rec.day !== k || (!rec.ids.length && open.length)) {
    const start = dayStart();
    const cand = open.filter(e => e.createdAt < start).sort((a, b) => lastRev(a) - lastRev(b) || a.createdAt - b.createdAt);
    rec = { day: k, ids: cand.slice(0, 3).map(e => e.id) };
    localStorage.setItem('a-kartei-errtoday', JSON.stringify(rec));
  }
  const list = rec.ids.map(id => state.errors.get(id)).filter(Boolean);
  const done = list.filter(e => (e.reviews || []).some(r => r.day === k)).length;
  return { list, done, total: open.length };
}

function errItem(e, opts = {}) {
  const k = dayKey();
  const doneToday = (e.reviews || []).find(r => r.day === k);
  return `<article class="err" data-id="${esc(e.id)}">
    <div class="meta"><span class="tag">${esc(e.area)}</span><span class="tag u-${esc(e.cause)}">${esc(ursache(e.cause))}</span>
      ${e.source ? `<span class="muted">${esc(e.source)}</span>` : ''}<a class="iconbtn sm" href="#fehler/${esc(e.id)}" aria-label="Bearbeiten">${ICON.edit}</a></div>
    <div class="rich">${rich(e.mistake)}</div>
    ${e.img ? `<img class="cardimg" data-img="${esc(e.img)}" alt="Foto zum Fehler">` : ''}
    ${opts.today ? `
      <details><summary>Lösung zeigen</summary><div class="rich lesson">${rich(e.lesson || '–')}</div></details>
      ${doneToday ? `<p class="ok">${doneToday.ok ? 'Heute richtig gelöst' : 'Heute wieder falsch, kommt bald wieder'}</p>` : `
      <div class="row wrap"><button class="btn small ok" data-err="ok">Wieder richtig</button><button class="btn small ghost" data-err="bad">Wieder falsch</button>
      <button class="btn small ghost" data-err="archive">Sitzt, archivieren</button></div>`}`
      : `<div class="rich lesson">${rich(e.lesson || '')}</div>`}
  </article>`;
}

function weekly() {
  const from = addDays(dayStart(), -6);
  const week = [...state.errors.values()].filter(e => e.createdAt >= from);
  if (!week.length) return '<p class="muted">In den letzten 7 Tagen keine Fehler eingetragen.</p>';
  const by = (key, list) => { const m = new Map(); for (const e of week) m.set(e[key], (m.get(e[key]) || 0) + 1); return list.map(x => [x, m.get(x.id ?? x) || 0]).filter(x => x[1]); };
  const causes = by('cause', URSACHEN), areas = by('area', BEREICHE).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...causes.map(c => c[1]), ...areas.map(a => a[1]));
  const top = [...causes].sort((a, b) => b[1] - a[1])[0];
  const tip = { wissen: 'Mehr Karten zu den Lücken schreiben.', rechen: 'Kontrollschritt konsequent machen: Einheit und Größenordnung prüfen.', zeit: 'Auf die Uhr schauen nach jeder 5. Aufgabe, nach 3 min überspringen.', falle: 'Aufgabenstellung zweimal lesen, Antwortoptionen gegenprüfen.' }[top[0].id];
  const bars = list => list.map(([n, v]) => `<div class="hbar"><span>${esc(n.name || n)}</span><div><i style="width:${(v / max) * 100}%"></i></div><b>${v}</b></div>`).join('');
  return `<p>${plural(week.length, 'Fehler', 'Fehler')} in 7 Tagen. Häufigste Ursache: <b>${esc(top[0].name)}</b>. ${esc(tip)}</p>
    <h3>Nach Ursache</h3>${bars(causes)}<h3>Nach Bereich</h3>${bars(areas)}`;
}

function viewFehler(main, arg) {
  if (arg) return errorForm(main, arg === 'neu' ? null : state.errors.get(arg));
  let showArchive = false, area = '';
  const draw = () => {
    const t = errorsToday();
    const all = [...state.errors.values()].sort((a, b) => b.createdAt - a.createdAt);
    const open = all.filter(e => e.status === 'open' && (!area || e.area === area));
    const arch = all.filter(e => e.status !== 'open');
    main.innerHTML = `
      <div class="pagehead"><h1>Fehlerheft</h1><a class="btn primary small" href="#fehler/neu">${ICON.plus}<span>Fehler eintragen</span></a></div>
      <section class="panel"><h2>Heute: 3 alte Fehler neu lösen</h2>
        ${t.list.length ? `<p class="muted">${t.done} von ${t.list.length} erledigt. Erst selbst lösen, dann die Lösung aufklappen.</p>${t.list.map(e => errItem(e, { today: true })).join('')}`
          : '<p class="muted">Heute keine alten Fehler dran. Fehler von heute kommen ab morgen in die Auswahl.</p>'}
      </section>
      <section class="panel"><h2>Wochenauswertung</h2>${weekly()}</section>
      <section class="panel"><div class="row between"><h2>Offen (${open.length})</h2>
        <select id="area" aria-label="Nach Bereich filtern"><option value="">Alle Bereiche</option>${BEREICHE.map(b => `<option ${b === area ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>
        ${open.length ? open.map(e => errItem(e)).join('') : '<p class="muted">Keine offenen Fehler.</p>'}
        ${arch.length ? `<button class="btn ghost small" data-act="arch">${showArchive ? 'Archiv ausblenden' : `Archiv anzeigen (${arch.length})`}</button>${showArchive ? arch.map(e => errItem(e)).join('') : ''}` : ''}
      </section>`;
    hydrateImages(main);
  };
  async function onClick(e) {
    const b = e.target.closest('[data-err],[data-act]');
    if (!b) return;
    if (b.dataset.act === 'arch') { showArchive = !showArchive; draw(); return; }
    const err = state.errors.get(b.closest('[data-id]').dataset.id);
    const k = dayKey();
    err.reviews = (err.reviews || []).filter(r => r.day !== k);
    if (b.dataset.err === 'archive') { err.status = 'done'; err.reviews.push({ at: Date.now(), day: k, ok: true }); toast('Archiviert'); }
    else err.reviews.push({ at: Date.now(), day: k, ok: b.dataset.err === 'ok' });
    await saveError(err);
  }
  const onChange = e => { if (e.target.id === 'area') { area = e.target.value; draw(); } };
  main.addEventListener('click', onClick);
  main.addEventListener('change', onChange);
  draw();
  return { refresh: draw, leave: () => { main.removeEventListener('click', onClick); main.removeEventListener('change', onChange); } };
}

function errorForm(main, err) {
  const edit = !!err;
  const f = err ? { ...err } : { area: localStorage.getItem('a-kartei-lastarea') || BEREICHE[0], cause: 'wissen', source: '', mistake: '', lesson: '', img: null };
  const draw = () => {
    main.innerHTML = `
      <div class="pagehead"><a class="iconbtn" href="#fehler" aria-label="Zurück">${ICON.back}</a><h1>${edit ? 'Fehler bearbeiten' : 'Fehler eintragen'}</h1></div>
      <form id="ef" class="form" autocomplete="off">
        <fieldset><legend>Bereich</legend><div class="chips pick">${BEREICHE.map(b => `<label class="chip"><input type="radio" name="area" value="${esc(b)}" ${b === f.area ? 'checked' : ''}><span>${esc(b)}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend>Ursache</legend><div class="chips pick">${URSACHEN.map(u => `<label class="chip u-${u.id}"><input type="radio" name="cause" value="${u.id}" ${u.id === f.cause ? 'checked' : ''}><span>${esc(u.name)}</span></label>`).join('')}</div></fieldset>
        <label>Quelle<input id="source" value="${esc(f.source)}" placeholder="z. B. Quant-Buch S. 42, Aufgabe 7"></label>
        <label>Was lief falsch?<textarea id="mistake" rows="3" placeholder="Kurz die Aufgabe und deinen Fehler">${esc(f.mistake)}</textarea></label>
        <label>Richtige Lösung / Merksatz<textarea id="lesson" rows="3" placeholder="Was du beim nächsten Mal anders machst">${esc(f.lesson)}</textarea></label>
        <div class="imgslot">${f.img ? `<div class="thumb"><img data-img="${esc(f.img)}" alt="Foto"><button type="button" class="iconbtn" data-act="rmimg" aria-label="Foto entfernen">${ICON.trash}</button></div>`
          : `<label class="btn ghost small">${ICON.camera}<span>Foto der Aufgabe</span><input type="file" accept="image/*" id="efile" hidden></label>`}</div>
        <div class="row stickybar"><button class="btn primary big" type="submit">Speichern</button></div>
      </form>
      ${edit ? `<section class="panel"><div class="row wrap">
        <button class="btn ghost" data-act="card">Als Karteikarte anlegen</button>
        <button class="btn ghost" data-act="status">${err.status === 'open' ? 'Archivieren' : 'Wieder öffnen'}</button>
        <button class="btn danger" data-act="del">Löschen</button></div>
        <p class="muted">Eingetragen am ${fmtDate(err.createdAt)} · ${plural((err.reviews || []).length, 'Wiederholung', 'Wiederholungen')}</p></section>` : ''}`;
    hydrateImages(main);
  };
  const read = () => {
    f.area = $('input[name=area]:checked')?.value || f.area; f.cause = $('input[name=cause]:checked')?.value || f.cause;
    f.source = $('#source').value; f.mistake = $('#mistake').value; f.lesson = $('#lesson').value;
  };
  async function onSubmit(e) {
    e.preventDefault(); read();
    if (!f.mistake.trim()) { toast('Beschreib kurz den Fehler'); $('#mistake').focus(); return; }
    localStorage.setItem('a-kartei-lastarea', f.area);
    const target = err || {};
    Object.assign(target, { area: f.area, cause: f.cause, source: f.source.trim(), mistake: f.mistake, lesson: f.lesson, img: f.img });
    await saveError(target);
    toast('Gespeichert');
    go('fehler');
  }
  async function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    read();
    const a = b.dataset.act;
    if (a === 'rmimg') { f.img = null; draw(); }
    else if (a === 'card') {
      const map = { Biologie: 'bio', Chemie: 'chem', Physik: 'phys', Mathe: 'math' };
      setDraft({ subject: map[f.area] || 'misc', chapter: '', front: f.mistake, back: f.lesson });
      go('neu');
    } else if (a === 'status') { err.status = err.status === 'open' ? 'done' : 'open'; await saveError(err); toast('Geändert'); draw(); }
    else if (a === 'del') { if (await ask('Fehler löschen?', '', 'Löschen', true)) { await deleteError(err); go('fehler'); } }
  }
  async function onChange(e) {
    if (e.target.id === 'efile' && e.target.files[0]) {
      read();
      try { const { blob, w, h } = await compressImage(e.target.files[0]); f.img = await saveImage(blob, w, h); draw(); } catch (x) { toast(x.message); }
    }
  }
  draw();
  main.addEventListener('submit', onSubmit); main.addEventListener('click', onClick); main.addEventListener('change', onChange);
  return { refresh: () => {}, leave: () => { main.removeEventListener('submit', onSubmit); main.removeEventListener('click', onClick); main.removeEventListener('change', onChange); } };
}

// ================= Statistik =================
function viewStatistik(main) {
  const draw = () => {
    const k = dayKey();
    const today = state.reviews.filter(r => r.day === k);
    const min = Math.round(today.reduce((s, r) => s + (r.ms || 0), 0) / 60000);
    const pctToday = today.length ? Math.round(today.filter(r => r.rating > 1).length / today.length * 100) : 0;
    const from30 = addDays(dayStart(), -29);
    const rev30 = state.reviews.filter(r => r.at >= from30 && r.prevState === 'review');
    const ret = rev30.length ? Math.round(rev30.filter(r => r.rating > 1).length / rev30.length * 100) : null;

    const cards = liveCards();
    const rows = FAECHER.map(f => {
      const cs = cards.filter(c => c.subject === f.id);
      const m = { neu: 0, lernend: 0, jung: 0, sicher: 0 };
      for (const c of cs) m[maturity(c.srs)]++;
      const r = rev30.filter(x => x.subject === f.id);
      return { f, n: cs.length, m, ret: r.length ? Math.round(r.filter(x => x.rating > 1).length / r.length * 100) : null };
    }).filter(r => r.n);

    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = addDays(dayStart(), -i), key = dayKey(d);
      const rs = state.reviews.filter(r => r.day === key);
      days.push({ d, n: rs.length, min: Math.round(rs.reduce((s, r) => s + (r.ms || 0), 0) / 60000) });
    }
    const maxD = Math.max(1, ...days.map(d => d.n));

    const fc = [];
    for (let i = 0; i < 7; i++) {
      const s = addDays(dayStart(), i), e = addDays(s, 1);
      fc.push({ d: s, n: cards.filter(c => !c.suspended && c.srs.state === 'review' && (i === 0 ? c.srs.due < e : c.srs.due >= s && c.srs.due < e)).length });
    }
    const maxF = Math.max(1, ...fc.map(d => d.n));
    const sims = S().sims || {};
    const wd = d => new Date(d).toLocaleDateString('de-DE', { weekday: 'short' }).slice(0, 2);

    main.innerHTML = `
      <div class="pagehead"><h1>Statistik</h1></div>
      <section class="kpis">
        <div><b>${today.length}</b><span>Karten heute</span></div>
        <div><b>${min}</b><span>Minuten heute</span></div>
        <div><b>${today.length ? pctToday + ' %' : '–'}</b><span>heute gewusst</span></div>
        <div><b>${streak()}</b><span>Tage in Folge</span></div>
      </section>
      <section class="panel"><h2>Bestand nach Fach</h2>
        ${rows.length ? rows.map(r => `<div class="stack">
          <div class="row between"><span>${esc(r.f.name)} <small class="muted">${r.n} Karten${r.ret !== null ? ` · ${r.ret} % behalten` : ''}</small></span></div>
          <div class="sbar">${['neu', 'lernend', 'jung', 'sicher'].map(x => r.m[x] ? `<i class="m-${x}" style="flex:${r.m[x]}" title="${x}: ${r.m[x]}">${r.m[x]}</i>` : '').join('')}</div></div>`).join('')
          + '<p class="legend"><span class="m-neu">neu</span><span class="m-lernend">lernend</span><span class="m-jung">jung (unter 21 T)</span><span class="m-sicher">sicher (ab 21 T)</span></p>'
          : '<p class="muted">Noch keine Karten.</p>'}
        ${ret !== null ? `<p>In den letzten 30 Tagen hast du <b>${ret} %</b> der Wiederholungen gewusst. Gut sind 80 bis 90 %.</p>` : ''}
      </section>
      <section class="panel"><h2>Letzte 14 Tage</h2>
        <div class="cols">${days.map(d => `<div title="${fmtDate(d.d)}: ${d.n} Karten, ${d.min} min"><i style="height:${(d.n / maxD) * 100}%"></i><b>${d.n || ''}</b><span>${wd(d.d)}</span></div>`).join('')}</div>
      </section>
      <section class="panel"><h2>Prognose: fällige Wiederholungen</h2>
        <div class="cols alt">${fc.map((d, i) => `<div title="${fmtDate(d.d)}"><i style="height:${(d.n / maxF) * 100}%"></i><b>${d.n || ''}</b><span>${i === 0 ? 'heute' : wd(d.d)}</span></div>`).join('')}</div>
      </section>
      <section class="panel"><h2>Simulationen</h2>
        <div class="simtable">${Object.entries(SIMULATIONEN).map(([k2, name]) => {
          const v = sims[k2] || {};
          return `<div class="sim"><div><b>${fmtDate(new Date(k2 + 'T12:00'), { day: 'numeric', month: 'numeric' })}</b><small>${esc(name)}</small></div>
            <input inputmode="numeric" data-sim="${k2}" data-f="punkte" value="${esc(v.punkte || '')}" placeholder="Punkte" aria-label="Punkte ${esc(name)}">
            <select data-sim="${k2}" data-f="schwach" aria-label="Schwächster Untertest"><option value="">Schwächster Test</option>${BEREICHE.slice(0, 6).concat(['Naturwissenschaften']).map(b => `<option ${v.schwach === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>`;
        }).join('')}</div>
        <p class="muted">Der schwächste Untertest bekommt danach den Joker am Freitag.</p>
      </section>`;
  };
  const onChange = async e => {
    const el = e.target.closest('[data-sim]');
    if (!el) return;
    const sims = { ...(S().sims || {}) };
    sims[el.dataset.sim] = { ...(sims[el.dataset.sim] || {}), [el.dataset.f]: el.value.trim() };
    await saveSettings({ sims });
    toast('Gespeichert');
  };
  main.addEventListener('change', onChange);
  draw();
  return { refresh: () => { if (!main.contains(document.activeElement) || document.activeElement === document.body) draw(); }, leave: () => main.removeEventListener('change', onChange) };
}

// ================= Einstellungen =================
function mapSubject(s) {
  s = String(s || '').toLowerCase().trim();
  if (s.startsWith('bio')) return 'bio';
  if (s.startsWith('chem')) return 'chem';
  if (s.startsWith('phy')) return 'phys';
  if (s.startsWith('mat')) return 'math';
  if (s.startsWith('sons')) return 'misc';
  return null;
}
export function parseImport(text, defSubject, defChapter) {
  text = String(text || '').trim();
  if (!text) return [];
  const nl = s => String(s ?? '').replace(/\\n/g, '\n').trim();
  if (text.startsWith('[') || text.startsWith('{')) {
    let arr = JSON.parse(text);
    if (!Array.isArray(arr)) arr = arr.cards || arr.karten || [];
    return arr.map(o => ({
      subject: mapSubject(o.subject || o.fach) || defSubject, chapter: nl(o.chapter || o.kapitel || defChapter),
      front: nl(o.front || o.frage || o.vorderseite), back: nl(o.back || o.antwort || o.rueckseite || o.rückseite),
    })).filter(x => x.front && x.back);
  }
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const parts = (line.includes('\t') ? line.split('\t') : line.split('|')).map(p => p.trim());
    let c;
    if (parts.length >= 4) c = { subject: mapSubject(parts[0]) || defSubject, chapter: parts[1], front: parts[2], back: parts.slice(3).join(' | ') };
    else if (parts.length === 3) c = { subject: defSubject, chapter: parts[0], front: parts[1], back: parts[2] };
    else if (parts.length === 2) c = { subject: defSubject, chapter: defChapter, front: parts[0], back: parts[1] };
    else continue;
    c.front = nl(c.front); c.back = nl(c.back); c.chapter = nl(c.chapter);
    if (c.front && c.back) out.push(c);
  }
  return out;
}

async function exportBackup() {
  const toB64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  const images = [];
  for (const i of await db.all('images')) if (i.blob && !i.deleted) images.push({ id: i.id, type: i.type, w: i.w, h: i.h, updatedAt: i.updatedAt, data: await toB64(i.blob) });
  const data = {
    app: 'a-kartei', version: APP_VERSION, exportedAt: new Date().toISOString(),
    cards: await db.all('cards'), reviews: await db.all('reviews'), errors: await db.all('errors'),
    settings: await db.getMeta('settings', null), images,
  };
  const name = `a-kartei-backup-${dayKey()}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'a-kartei') throw new Error('Das ist kein A-Kartei-Backup.');
  let n = 0;
  for (const store of ['cards', 'reviews', 'errors']) {
    const put = [];
    for (const r of data[store] || []) {
      const local = await db.get(store, r.id);
      if (!local || (r.updatedAt || 0) > (local.updatedAt || 0)) { put.push({ ...r, _dirty: 1 }); n++; }
    }
    await db.putMany(store, put);
  }
  for (const i of data.images || []) {
    const local = await db.get('images', i.id);
    if (local?.blob) continue;
    const blob = await (await fetch(i.data)).blob().catch(() => null);
    const b = blob || (() => { const [h, d] = i.data.split(','); const bin = atob(d); const u = new Uint8Array(bin.length); for (let j = 0; j < bin.length; j++) u[j] = bin.charCodeAt(j); return new Blob([u], { type: h.slice(5).split(';')[0] }); })();
    await db.put('images', { id: i.id, type: i.type, w: i.w, h: i.h, updatedAt: i.updatedAt || Date.now(), blob: b, _dirty: 1 });
  }
  if (data.settings) {
    const local = await db.getMeta('settings', null);
    if (!local || (data.settings.updatedAt || 0) > (local.updatedAt || 0)) await db.setMeta('settings', { ...data.settings, _dirty: 1 });
  }
  await load();
  return n;
}

function viewEinstellungen(main) {
  const draw = async () => {
    const st = S();
    const s = sync.status;
    const cfg = sync.currentCfg();
    const pending = await sync.pendingCount();
    let syncHtml;
    if (!cfg.url || !cfg.key) {
      syncHtml = `<p>Sync ist noch nicht eingerichtet. Bis dahin liegen deine Karten nur auf diesem Gerät. Mach regelmäßig ein Backup.</p>`;
    } else if (s.state === 'login' || !s.email) {
      syncHtml = `<form id="login" class="form">
        <label>E-Mail<input type="email" id="email" autocomplete="username" required></label>
        <label>Passwort<input type="password" id="pw" autocomplete="current-password" required></label>
        <button class="btn primary" type="submit">Anmelden</button></form>`;
    } else {
      syncHtml = `<p>Angemeldet als <b>${esc(s.email)}</b></p>
        <p class="muted">${esc(s.msg)}${s.last ? ` · zuletzt ${fmtDate(s.last)} ${fmtTime(s.last)}` : ''}${pending ? ` · ${pending} Änderungen noch nicht gesendet` : ''}</p>
        <div class="row wrap"><button class="btn" data-act="sync">${ICON.sync}<span>Jetzt synchronisieren</span></button><button class="btn ghost" data-act="logout">Abmelden</button></div>`;
    }
    main.innerHTML = `
      <div class="pagehead"><a class="iconbtn" href="#heute" aria-label="Zurück">${ICON.back}</a><h1>Einstellungen</h1></div>
      <section class="panel"><h2>Lernplan</h2>
        <div class="grid2">
          <label>Testtag<input type="date" data-set="testDate" value="${esc(st.testDate)}"></label>
          <label>Vorlesungsbeginn<input type="date" data-set="lectureStart" value="${esc(st.lectureStart)}"></label>
        </div>
        <p class="muted">Ab Vorlesungsbeginn zeigt der Tagesplan die 1-Stunden-Variante. Trag das genaue Datum ein, sobald du es kennst.</p>
        <label class="check"><input type="checkbox" data-set="chemieDurch" ${st.chemieDurch ? 'checked' : ''}> Chemiebuch ist durch: donnerstags Physik, montags Chemie wiederholen (ca. Mitte Februar)</label>
      </section>
      <section class="panel"><h2>Karteikarten</h2>
        <div class="grid2">
          <label>Neue Karten pro Tag<input type="number" min="0" max="100" inputmode="numeric" data-set="newPerDay" value="${esc(st.newPerDay)}"></label>
          <label>Längster Abstand (Tage)<input type="number" min="7" max="365" inputmode="numeric" data-set="maxIvl" value="${esc(st.maxIvl)}"></label>
        </div>
        <label class="check"><input type="checkbox" data-set="capBeforeTest" ${st.capBeforeTest ? 'checked' : ''}> Jede Karte kommt vor dem Test noch einmal dran (spätestens 2 Tage vorher)</label>
      </section>
      <section class="panel"><h2>Darstellung</h2>
        <div class="chips pick">${[['dark', 'Dunkel'], ['light', 'Hell'], ['system', 'Wie das Gerät']].map(([v, l]) => `<label class="chip"><input type="radio" name="theme" value="${v}" ${st.theme === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      </section>
      <section class="panel"><h2><span id="syncdot2" class="dot" data-s="${esc(s.state)}"></span>Sync zwischen iPhone und Tablet</h2>
        ${syncHtml}
        <details><summary>Zugangsdaten (Supabase)</summary>
          <form id="cfg" class="form"><label>Projekt-URL<input id="surl" value="${esc(cfg.url)}" placeholder="https://xxxx.supabase.co"></label>
          <label>Publishable bzw. anon Key<input id="skey" value="${esc(cfg.key)}"></label>
          <button class="btn ghost" type="submit">Zugangsdaten speichern</button></form></details>
      </section>
      <section class="panel"><h2>Karten importieren</h2>
        <p class="muted">Eine Karte pro Zeile: <code>Frage | Antwort</code>, <code>Kapitel | Frage | Antwort</code> oder <code>Fach | Kapitel | Frage | Antwort</code>. Zeilenumbruch in einer Karte: <code>\\n</code>. JSON geht auch. Bequemer geht es unter <a class="link" href="#neu/claude">Neu → Mit Claude</a>.</p>
        <div class="grid2"><label>Fach (Standard)<select id="ifach">${FAECHER.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
          <label>Kapitel (Standard)<input id="ikap" placeholder="optional"></label></div>
        <textarea id="itext" rows="5" placeholder="Was ist ATP? | Energieträger der Zelle"></textarea>
        <p id="icount" class="muted"></p>
        <button class="btn" data-act="import">Importieren</button>
      </section>
      <section class="panel"><h2>Backup</h2>
        <p class="muted">Eine Datei mit allen Karten, Fehlern, Fotos und deinem Lernstand.</p>
        <div class="row wrap"><button class="btn" data-act="export">Backup speichern</button>
        <label class="btn ghost">Backup laden<input type="file" accept="application/json,.json" id="bfile" hidden></label></div>
      </section>
      <section class="panel"><h2>Erinnerungen</h2>
        <p>Push-Mitteilungen zu festen Uhrzeiten kann eine Web-App auf dem iPhone nicht zuverlässig senden. Stell dir stattdessen zwei Wecker: <b>13:05</b> (Karteikarten im Plan) und abends für die optionalen 10 Minuten.</p>
      </section>
      <section class="panel"><h2>Über</h2>
        <p class="muted">A-Kartei ${APP_VERSION} · ${liveCards().length} Karten · ${state.errors.size} Fehler</p>
        <div class="row wrap"><button class="btn ghost" data-act="update">Nach Update suchen</button>
        <button class="btn danger" data-act="wipe">Alle Daten auf diesem Gerät löschen</button></div>
      </section>`;
  };

  async function onChange(e) {
    const t = e.target;
    if (t.dataset.set) {
      let v = t.type === 'checkbox' ? t.checked : t.value;
      if (t.type === 'number') { v = Math.max(+t.min || 0, Math.min(+t.max || 999, parseInt(t.value, 10) || 0)); }
      await saveSettings({ [t.dataset.set]: v });
      toast('Gespeichert');
    } else if (t.name === 'theme') { await saveSettings({ theme: t.value }); applyTheme(); }
    else if (t.id === 'bfile' && t.files[0]) {
      try { const n = await importBackup(t.files[0]); toast(`Backup geladen (${n} Einträge)`); sync.syncNow(); } catch (x) { toast(x.message, 4000); }
    }
  }
  const onInput = e => {
    if (['itext', 'ifach', 'ikap'].includes(e.target.id)) {
      try { const n = parseImport($('#itext').value, $('#ifach').value, $('#ikap').value).length; $('#icount').textContent = n ? `${n} Karten erkannt` : ''; }
      catch { $('#icount').textContent = 'JSON ist fehlerhaft'; }
    }
  };
  async function onSubmit(e) {
    e.preventDefault();
    if (e.target.id === 'cfg') { sync.saveCfg($('#surl').value, $('#skey').value); await sync.init(); toast('Gespeichert'); draw(); }
    if (e.target.id === 'login') {
      try { await sync.signIn($('#email').value, $('#pw').value); toast('Angemeldet, synchronisiere …'); await sync.syncNow(); sync.prefetchImages(); draw(); }
      catch (x) { toast(x.message, 4000); }
    }
  }
  async function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'sync') { const r = await sync.syncNow(); toast(r.ok ? 'Synchron' : sync.status.msg, 3000); draw(); }
    else if (a === 'logout') { if (await ask('Abmelden?', 'Deine Daten bleiben auf diesem Gerät.', 'Abmelden')) { await sync.signOut(); draw(); } }
    else if (a === 'export') { await exportBackup(); }
    else if (a === 'import') {
      let items;
      try { items = parseImport($('#itext').value, $('#ifach').value, $('#ikap').value); } catch { toast('JSON ist fehlerhaft'); return; }
      if (!items.length) { toast('Keine Karten erkannt'); return; }
      const have = new Set(liveCards().map(c => c.subject + '|' + c.front.trim()));
      const fresh = items.filter(i => !have.has(i.subject + '|' + i.front.trim()));
      await saveCards(fresh.map(i => makeCard(i)));
      $('#itext').value = ''; $('#icount').textContent = '';
      toast(`${fresh.length} Karten importiert${items.length > fresh.length ? `, ${items.length - fresh.length} doppelte übersprungen` : ''}`, 3500);
    }
    else if (a === 'update') {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) { await reg.update(); toast(reg.installing || reg.waiting ? 'Update wird geladen …' : 'Du hast die neueste Version'); } else toast('Kein Update-Dienst aktiv');
    }
    else if (a === 'wipe') {
      if (await ask('Wirklich alles auf diesem Gerät löschen?', 'Karten, Fehler, Fotos, Lernstand und ein gespeicherter API-Schlüssel auf diesem Gerät. Was schon synchronisiert ist, bleibt online erhalten.', 'Alles löschen', true)) {
        for (const s2 of ['cards', 'reviews', 'errors', 'images', 'meta']) await db.clear(s2);
        localStorage.removeItem('a-kartei-errtoday');
        localStorage.removeItem('a-kartei-claude'); // API-Schlüssel für „Mit Claude“
        await load(); toast('Gelöscht'); go('heute');
      }
    }
  }
  main.addEventListener('change', onChange); main.addEventListener('input', onInput);
  main.addEventListener('submit', onSubmit); main.addEventListener('click', onClick);
  await_draw(draw);
  return {
    refresh: () => {},
    leave: () => { main.removeEventListener('change', onChange); main.removeEventListener('input', onInput); main.removeEventListener('submit', onSubmit); main.removeEventListener('click', onClick); },
  };
}
function await_draw(fn) { fn().then(() => hydrateImages()); }

export const views = { fehler: viewFehler, statistik: viewStatistik, einstellungen: viewEinstellungen };
