// Karten: anlegen, bearbeiten, Liste, Bilder abdecken
import { state, FAECHER, fach, makeCard, saveCard, saveCards, deleteCard, liveCards, chapters, createdToday, saveImage, compressImage, imageUrl } from './store.js';
import { newSrs, dayStart, daysBetween, fmtDays } from './srs.js';
import { rich, plain } from './render.js';
import { $, $$, esc, toast, ask, ICON, fmtDate } from './ui.js';
import { go, cardFace, subjectTag, hydrateImages, dueCounts, S } from './app.js';
import { uid } from './db.js';

let draft = null; // Vorlage, z. B. aus dem Fehlerheft
export function setDraft(d) { draft = d; }

const LAST = 'a-kartei-last';
const last = () => { try { return JSON.parse(localStorage.getItem(LAST) || '{}'); } catch { return {}; } };
const remember = (subject, chapter) => {
  const l = last(); l.subject = subject; l.ch = l.ch || {}; l.ch[subject] = chapter;
  localStorage.setItem(LAST, JSON.stringify(l));
};

const TOOLS = [
  ['Formel', '$', '$', 'Formel, z. B. $E = mc^2$'],
  ['Chemie', '$\\ce{', '}$', 'Chemische Formel, z. B. $\\ce{H2SO4}$'],
  ['x²', '^{', '}', 'Hochgestellt (in einer Formel)'],
  ['x₂', '_{', '}', 'Tiefgestellt (in einer Formel)'],
  ['Bruch', '$\\frac{', '}{}$', 'Bruch'],
  ['→', '→', '', 'Pfeil'],
  ['⇌', '⇌', '', 'Gleichgewichtspfeil'],
  ['Fett', '**', '**', 'Fett'],
  ['Liste', '\n- ', '', 'Aufzählung'],
];

function fachChips(sel, name = 'subject') {
  return `<div class="chips pick" role="radiogroup" aria-label="Fach">${FAECHER.map(f => `
    <label class="chip s-${f.id}"><input type="radio" name="${name}" value="${f.id}" ${f.id === sel ? 'checked' : ''}><span>${esc(f.name)}</span></label>`).join('')}</div>`;
}

function toolbar() {
  return `<div class="toolbar" role="toolbar" aria-label="Formatierung">${TOOLS.map((t, i) => `<button type="button" data-tool="${i}" title="${esc(t[3])}">${esc(t[0])}</button>`).join('')}
    <button type="button" data-act="help" title="Hilfe zu Formeln">?</button></div>
    <div class="helpbox" hidden>
      <p><code>$\\ce{H2SO4}$</code> → ${rich('$\\ce{H2SO4}$')} &nbsp; <code>$\\ce{2H2 + O2 -> 2H2O}$</code> → ${rich('$\\ce{2H2 + O2 -> 2H2O}$')}</p>
      <p><code>$E = mc^2$</code> → ${rich('$E = mc^2$')} &nbsp; <code>$\\frac{m}{V}$</code> → ${rich('$\\frac{m}{V}$')} &nbsp; <code>$\\sqrt{x}$</code> → ${rich('$\\sqrt{x}$')}</p>
      <p><code>$\\Delta G$</code> → ${rich('$\\Delta G$')} &nbsp; <code>$\\alpha, \\beta, \\lambda$</code> → ${rich('$\\alpha, \\beta, \\lambda$')} &nbsp; <code>$10^{-3}$</code> → ${rich('$10^{-3}$')}</p>
      <p><code>**fett**</code> → <b>fett</b>, Zeilen mit <code>- </code> werden zur Liste.</p>
    </div>`;
}

function insertTool(ta, i) {
  const [, a, b] = TOOLS[i];
  const s = ta.selectionStart ?? ta.value.length, e = ta.selectionEnd ?? s;
  const sel = ta.value.slice(s, e);
  ta.value = ta.value.slice(0, s) + a + sel + b + ta.value.slice(e);
  const pos = s + a.length + sel.length;
  ta.focus();
  ta.setSelectionRange(pos, pos);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

function imgSlot(side, id) {
  return `<div class="imgslot" data-side="${side}">
    ${id ? `<div class="thumb"><img data-img="${esc(id)}" alt="Foto"><button type="button" class="iconbtn" data-act="rmimg" data-side="${side}" aria-label="Foto entfernen">${ICON.trash}</button></div>`
    : `<label class="btn ghost small">${ICON.camera}<span>Foto ${side === 'front' ? 'zur Frage' : 'zur Antwort'}</span><input type="file" accept="image/*" data-side="${side}" hidden></label>`}
  </div>`;
}

function srsInfo(c) {
  const s = c.srs;
  const st = { new: 'Neu', learning: 'Lernphase', relearning: 'Neu lernen', review: 'Wiederholung' }[s.state];
  let next = '–';
  if (s.state === 'review') { const d = daysBetween(Date.now(), s.due); next = d <= 0 ? 'heute' : `in ${fmtDays(d)} (${fmtDate(s.due)})`; }
  else if (s.state !== 'new') next = 'heute';
  return `<dl class="srsinfo"><div><dt>Status</dt><dd>${st}${c.suspended ? ' (pausiert)' : ''}</dd></div><div><dt>Nächste</dt><dd>${next}</dd></div>
    <div><dt>Intervall</dt><dd>${s.ivl ? fmtDays(s.ivl) : '–'}</dd></div><div><dt>Wiederholt</dt><dd>${s.reps}×</dd></div>
    <div><dt>Vergessen</dt><dd>${s.lapses}×</dd></div><div><dt>Leichtigkeit</dt><dd>${Math.round(s.ease * 100)} %</dd></div></dl>`;
}

// ---------- Neu / Bearbeiten (Text) ----------
function viewNeu(main, mode) {
  if (mode === 'bild') return occEditor(main, null);
  return cardForm(main, null);
}

function cardForm(main, card, from) {
  const l = last();
  const d = draft; draft = null;
  const f = {
    subject: card?.subject || d?.subject || l.subject || 'bio',
    chapter: card?.chapter ?? d?.chapter ?? '',
    front: card?.front ?? d?.front ?? '', back: card?.back ?? d?.back ?? '',
    imgFront: card?.imgFront || null, imgBack: card?.imgBack || null,
  };
  if (!card && !d) f.chapter = (l.ch || {})[f.subject] || '';
  const edit = !!card;

  const draw = () => {
    const today = createdToday();
    main.innerHTML = `
      <div class="pagehead">${edit ? `<a class="iconbtn" href="${from === 'lernen' ? '#lernen' : '#karten'}" aria-label="Zurück">${ICON.back}</a>` : ''}<h1>${edit ? 'Karte bearbeiten' : 'Neue Karte'}</h1></div>
      ${edit ? '' : `<div class="seg" role="tablist"><a class="on" role="tab" aria-selected="true">Text</a><a href="#neu/bild" role="tab">Bild abdecken</a></div>`}
      <form id="cf" class="form" autocomplete="off">
        ${fachChips(f.subject)}
        <label>Kapitel<input id="chapter" list="chlist" value="${esc(f.chapter)}" placeholder="z. B. 3.2 Zellatmung"></label>
        <datalist id="chlist">${chapters(f.subject).map(c => `<option value="${esc(c)}">`).join('')}</datalist>
        ${toolbar()}
        <label>Vorderseite (Frage)<textarea id="front" rows="3" placeholder="Was ist …?">${esc(f.front)}</textarea></label>
        ${imgSlot('front', f.imgFront)}
        <label>Rückseite (Antwort)<textarea id="back" rows="4" placeholder="Antwort, gern mit Formeln">${esc(f.back)}</textarea></label>
        ${imgSlot('back', f.imgBack)}
        ${edit ? '' : '<label class="check"><input type="checkbox" id="reverse"> Auch umgekehrt abfragen (Antwort → Frage)</label>'}
        <div class="preview"><h3>Vorschau</h3><div class="pcard"><div class="face" id="pvf"></div><hr><div class="face" id="pvb"></div></div></div>
        <div class="row stickybar">
          <button class="btn primary big" type="submit">${edit ? 'Speichern' : 'Speichern und nächste'}</button>
        </div>
        ${edit ? '' : `<p class="muted center">Heute angelegt: <b>${today}</b>${today >= 15 ? ' · Mehr als 15 neue pro Tag lohnt sich laut deinem Plan nicht.' : ' · Plan: max. 15 pro Tag, 3 bis 5 pro Unterkapitel'}</p>`}
      </form>
      ${edit ? `<section class="panel">${srsInfo(card)}
        <div class="row wrap">
          <button class="btn ghost" data-act="suspend">${card.suspended ? 'Fortsetzen' : 'Pausieren'}</button>
          <button class="btn ghost" data-act="reset">Fortschritt zurücksetzen</button>
          <button class="btn danger" data-act="delete">Löschen</button>
        </div></section>` : ''}`;
    preview();
    hydrateImages(main);
  };

  let lastTa = null;
  const preview = () => {
    const front = $('#front')?.value ?? '', back = $('#back')?.value ?? '';
    const fake = { type: 'basic', front, back, imgFront: f.imgFront, imgBack: f.imgBack };
    $('#pvf').innerHTML = front || f.imgFront ? cardFace(fake, 'front') : '<span class="muted">Vorderseite</span>';
    $('#pvb').innerHTML = back || f.imgBack ? cardFace(fake, 'back') : '<span class="muted">Rückseite</span>';
    hydrateImages($('.preview'));
  };

  const sync = () => {
    f.subject = $('input[name=subject]:checked')?.value || f.subject;
    f.chapter = $('#chapter').value; f.front = $('#front').value; f.back = $('#back').value;
  };

  async function onSubmit(e) {
    e.preventDefault();
    sync();
    if (!f.front.trim() && !f.imgFront) { toast('Die Vorderseite ist leer'); $('#front').focus(); return; }
    if (!f.back.trim() && !f.imgBack) { toast('Die Rückseite ist leer'); $('#back').focus(); return; }
    remember(f.subject, f.chapter.trim());
    if (edit) {
      Object.assign(card, { subject: f.subject, chapter: f.chapter.trim(), front: f.front, back: f.back, imgFront: f.imgFront, imgBack: f.imgBack });
      await saveCard(card);
      toast('Gespeichert');
      go(from === 'lernen' ? 'lernen' : 'karten');
      return;
    }
    const c = makeCard(f);
    const list = [c];
    if ($('#reverse')?.checked) list.push(makeCard({ ...f, front: f.back, back: f.front, imgFront: f.imgBack, imgBack: f.imgFront }));
    await saveCards(list);
    toast(list.length > 1 ? '2 Karten gespeichert' : 'Gespeichert');
    f.front = ''; f.back = ''; f.imgFront = null; f.imgBack = null;
    draw();
    $('#front').focus();
  }

  async function onClick(e) {
    const t = e.target.closest('[data-tool],[data-act]');
    if (!t) return;
    if (t.dataset.tool) { insertTool(lastTa || $('#front'), +t.dataset.tool); return; }
    const a = t.dataset.act;
    if (a === 'help') { const h = $('.helpbox'); h.hidden = !h.hidden; }
    else if (a === 'rmimg') { sync(); f[t.dataset.side === 'front' ? 'imgFront' : 'imgBack'] = null; draw(); }
    else if (a === 'suspend') { card.suspended = !card.suspended; await saveCard(card); toast(card.suspended ? 'Pausiert' : 'Fortgesetzt'); draw(); }
    else if (a === 'reset') {
      if (await ask('Fortschritt zurücksetzen?', 'Die Karte gilt danach wieder als neu.', 'Zurücksetzen', true)) { card.srs = newSrs(); await saveCard(card); toast('Zurückgesetzt'); draw(); }
    } else if (a === 'delete') {
      if (await ask('Karte löschen?', 'Das lässt sich nicht rückgängig machen.', 'Löschen', true)) { await deleteCard(card); toast('Gelöscht'); go(from === 'lernen' ? 'lernen' : 'karten'); }
    }
  }

  async function onChangeEv(e) {
    if (e.target.name === 'subject') {
      sync();
      $('#chlist').innerHTML = chapters(f.subject).map(c => `<option value="${esc(c)}">`).join('');
      if (!edit && !f.chapter) { f.chapter = (last().ch || {})[f.subject] || ''; $('#chapter').value = f.chapter; }
    }
    if (e.target.type === 'file' && e.target.files[0]) {
      sync();
      try {
        toast('Foto wird verkleinert …');
        const { blob, w, h } = await compressImage(e.target.files[0]);
        const id = await saveImage(blob, w, h);
        f[e.target.dataset.side === 'front' ? 'imgFront' : 'imgBack'] = id;
        draw();
      } catch (err) { toast(err.message); }
    }
  }

  draw();
  main.addEventListener('submit', onSubmit);
  main.addEventListener('click', onClick);
  main.addEventListener('change', onChangeEv);
  const onInput = e => { if (e.target.matches('#front,#back')) preview(); };
  const onFocus = e => { if (e.target.matches('textarea')) lastTa = e.target; };
  main.addEventListener('input', onInput);
  main.addEventListener('focusin', onFocus);
  return {
    refresh: () => {},
    leave: () => {
      main.removeEventListener('submit', onSubmit); main.removeEventListener('click', onClick);
      main.removeEventListener('change', onChangeEv); main.removeEventListener('input', onInput); main.removeEventListener('focusin', onFocus);
    },
  };
}

function viewKarte(main, id, from) {
  const c = state.cards.get(id);
  if (!c) { main.innerHTML = '<section class="panel"><p>Karte nicht gefunden.</p><a class="btn" href="#karten">Zur Liste</a></section>'; return; }
  if (c.type === 'occlusion') return occEditor(main, c.occ.groupId, from);
  return cardForm(main, c, from);
}

// ---------- Bild abdecken ----------
function occEditor(main, groupId, from) {
  const group = groupId ? liveCards().filter(c => c.occ?.groupId === groupId) : [];
  const l = last();
  const g0 = group[0];
  const o = {
    imageId: g0?.occ.imageId || null,
    masks: g0 ? structuredClone(g0.occ.masks) : [],
    mode: g0?.occ.mode || 'one',
    subject: g0?.subject || l.subject || 'bio',
    chapter: g0?.chapter ?? ((l.ch || {})[g0?.subject || l.subject || 'bio'] || ''),
    front: g0?.front ?? 'Was ist markiert?',
    back: g0?.back ?? '',
    sel: null,
  };

  const draw = () => {
    main.innerHTML = `
      <div class="pagehead">${groupId ? `<a class="iconbtn" href="${from === 'lernen' ? '#lernen' : '#karten'}" aria-label="Zurück">${ICON.back}</a>` : ''}<h1>${groupId ? 'Bild-Karten bearbeiten' : 'Neue Karte'}</h1></div>
      ${groupId ? '' : `<div class="seg" role="tablist"><a href="#neu" role="tab">Text</a><a class="on" role="tab" aria-selected="true">Bild abdecken</a></div>`}
      <form id="of" class="form" autocomplete="off">
        ${fachChips(o.subject)}
        <label>Kapitel<input id="chapter" list="chlist" value="${esc(o.chapter)}" placeholder="z. B. 2.1 Zellaufbau"></label>
        <datalist id="chlist">${chapters(o.subject).map(c => `<option value="${esc(c)}">`).join('')}</datalist>
        ${o.imageId ? `
          <p class="muted">Zieh mit dem Finger Rechtecke über die Beschriftungen. Jede Markierung wird eine eigene Karte. Tippe eine Markierung an, um sie zu löschen.</p>
          <div class="stage" id="stage"><img data-img="${esc(o.imageId)}" alt="Abbildung" draggable="false">
            ${o.masks.map((m, i) => `<div class="mask edit ${o.sel === m.id ? 'sel' : ''}" data-mask="${esc(m.id)}" style="left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%"><span>${i + 1}</span></div>`).join('')}
          </div>
          <div class="row wrap">
            <button type="button" class="btn ghost small" data-act="delmask" ${o.sel ? '' : 'disabled'}>Markierung löschen</button>
            ${groupId ? '' : '<button type="button" class="btn ghost small" data-act="newimg">Anderes Foto</button>'}
          </div>
          <fieldset class="seg2"><legend>Beim Abfragen</legend>
            <label><input type="radio" name="mode" value="one" ${o.mode === 'one' ? 'checked' : ''}> Nur die gefragte Stelle verdecken</label>
            <label><input type="radio" name="mode" value="all" ${o.mode === 'all' ? 'checked' : ''}> Alle verdecken, eine abfragen</label>
          </fieldset>
          <label>Frage (optional)<input id="ofront" value="${esc(o.front)}"></label>
          <label>Notiz zur Antwort (optional)<textarea id="oback" rows="2" placeholder="z. B. Merkhilfe">${esc(o.back)}</textarea></label>
          <div class="row stickybar"><button class="btn primary big" type="submit" ${o.masks.length ? '' : 'disabled'}>${groupId ? 'Speichern' : `${o.masks.length || 'Keine'} ${o.masks.length === 1 ? 'Karte' : 'Karten'} speichern`}</button></div>
        ` : `
          <label class="dropzone">${ICON.camera}<b>Foto aufnehmen oder auswählen</b><span class="muted">z. B. eine Abbildung aus dem Buch</span><input type="file" accept="image/*" id="ofile" hidden></label>`}
      </form>
      ${groupId ? `<section class="panel"><p class="muted">${group.length} Karten aus diesem Bild. Lernstand bleibt beim Bearbeiten erhalten.</p>
        <button class="btn danger" data-act="delgroup">Alle Karten dieses Bilds löschen</button></section>` : ''}`;
    hydrateImages(main);
  };

  const sync = () => {
    o.subject = $('input[name=subject]:checked')?.value || o.subject;
    o.chapter = $('#chapter')?.value ?? o.chapter;
    if ($('#ofront')) o.front = $('#ofront').value;
    if ($('#oback')) o.back = $('#oback').value;
    o.mode = $('input[name=mode]:checked')?.value || o.mode;
  };

  // Rechtecke zeichnen
  let drag = null;
  function frac(e) {
    const r = $('#stage img').getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  }
  function onDown(e) {
    const stage = e.target.closest('#stage');
    if (!stage) return;
    const mk = e.target.closest('[data-mask]');
    if (mk) { sync(); o.sel = o.sel === mk.dataset.mask ? null : mk.dataset.mask; draw(); return; }
    e.preventDefault();
    const p = frac(e);
    const el = document.createElement('div');
    el.className = 'mask edit drawing';
    stage.append(el);
    drag = { p, el, stage };
    stage.setPointerCapture?.(e.pointerId);
  }
  function onMove(e) {
    if (!drag) return;
    const q = frac(e);
    const x = Math.min(drag.p.x, q.x), y = Math.min(drag.p.y, q.y), w = Math.abs(q.x - drag.p.x), h = Math.abs(q.y - drag.p.y);
    Object.assign(drag.el.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' });
    drag.r = { x, y, w, h };
  }
  function onUp() {
    if (!drag) return;
    const r = drag.r;
    drag = null;
    sync();
    if (r && r.w > 0.015 && r.h > 0.01) { o.masks.push({ id: uid(), ...r }); o.sel = null; }
    draw();
  }

  async function onSubmit(e) {
    e.preventDefault();
    sync();
    if (!o.masks.length) return;
    remember(o.subject, o.chapter.trim());
    const gid = groupId || uid();
    const masks = o.masks.map(({ id, x, y, w, h }) => ({ id, x: +x.toFixed(4), y: +y.toFixed(4), w: +w.toFixed(4), h: +h.toFixed(4) }));
    const byMask = new Map(group.map(c => [c.occ.maskId, c]));
    const save = [];
    for (const m of masks) {
      const c = byMask.get(m.id) || makeCard({ type: 'occlusion' });
      Object.assign(c, { type: 'occlusion', subject: o.subject, chapter: o.chapter.trim(), front: o.front, back: o.back, occ: { groupId: gid, imageId: o.imageId, masks, maskId: m.id, mode: o.mode } });
      save.push(c);
      byMask.delete(m.id);
    }
    await saveCards(save);
    for (const c of byMask.values()) await deleteCard(c);
    toast(groupId ? 'Gespeichert' : `${save.length} ${save.length === 1 ? 'Karte' : 'Karten'} gespeichert`);
    if (groupId) go(from === 'lernen' ? 'lernen' : 'karten');
    else { o.imageId = null; o.masks = []; o.sel = null; draw(); }
  }

  async function onClick(e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    sync();
    const a = t.dataset.act;
    if (a === 'delmask') { o.masks = o.masks.filter(m => m.id !== o.sel); o.sel = null; draw(); }
    else if (a === 'newimg') { o.imageId = null; o.masks = []; draw(); }
    else if (a === 'delgroup') {
      if (await ask('Alle Karten dieses Bilds löschen?', `${group.length} Karten werden gelöscht.`, 'Löschen', true)) {
        for (const c of group) await deleteCard(c);
        toast('Gelöscht'); go('karten');
      }
    }
  }
  async function onChangeEv(e) {
    if (e.target.name === 'subject') { sync(); $('#chlist').innerHTML = chapters(o.subject).map(c => `<option value="${esc(c)}">`).join(''); }
    if (e.target.id === 'ofile' && e.target.files[0]) {
      sync();
      try {
        toast('Foto wird verkleinert …');
        const { blob, w, h } = await compressImage(e.target.files[0], 2000, 0.85);
        o.imageId = await saveImage(blob, w, h);
        draw();
      } catch (err) { toast(err.message); }
    }
  }

  draw();
  main.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  main.addEventListener('submit', onSubmit);
  main.addEventListener('click', onClick);
  main.addEventListener('change', onChangeEv);
  return {
    refresh: () => {},
    leave: () => {
      main.removeEventListener('pointerdown', onDown); window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
      main.removeEventListener('submit', onSubmit); main.removeEventListener('click', onClick); main.removeEventListener('change', onChangeEv);
    },
  };
}

// ---------- Liste ----------
function dueLabel(c) {
  if (c.suspended) return '<span class="due">pausiert</span>';
  const s = c.srs;
  if (s.state === 'new') return '<span class="due c-new">neu</span>';
  if (s.state !== 'review') return '<span class="due c-learn">lernen</span>';
  const d = daysBetween(Date.now(), s.due);
  return `<span class="due ${d <= 0 ? 'c-rev' : ''}">${d <= 0 ? 'heute' : 'in ' + fmtDays(d)}</span>`;
}

function viewKarten(main, subject) {
  let q = '';
  let limit = 200;
  const list = () => {
    const ql = q.toLowerCase();
    const cards = liveCards().filter(c => (!subject || c.subject === subject) && (!ql || `${c.front} ${c.back} ${c.chapter}`.toLowerCase().includes(ql)))
      .sort((a, b) => (a.chapter || '').localeCompare(b.chapter || '', 'de', { numeric: true }) || a.createdAt - b.createdAt);
    if (!cards.length) return `<p class="muted center">${state.cards.size ? 'Keine Treffer.' : 'Noch keine Karten.'}</p>`;
    const groups = new Map();
    for (const c of cards.slice(0, limit)) {
      const k = (subject ? '' : fach(c.subject).name + ' · ') + (c.chapter || 'Ohne Kapitel');
      if (!groups.has(k)) groups.set(k, { subject: c.subject, chapter: c.chapter, items: [] });
      groups.get(k).items.push(c);
    }
    let html = '';
    for (const [k, g] of groups) {
      const due = dueCounts({ subject: g.subject, chapter: g.chapter || null }).total;
      html += `<details class="group" open><summary><span>${esc(k)}</span><small>${g.items.length}</small>
        ${due && g.chapter ? `<a class="link" href="#lernen/${g.subject}/${encodeURIComponent(g.chapter)}">${due} lernen</a>` : ''}</summary>
        <ul class="cardlist">${g.items.map(c => `<li><a href="#karte/${c.id}">
          ${subject ? '' : subjectTag(c.subject)}
          <span class="t">${c.type === 'occlusion' ? `<span class="tag">Bild</span> ${esc(plain(c.front) || 'Bild-Karte')} (${c.occ.masks.findIndex(m => m.id === c.occ.maskId) + 1}/${c.occ.masks.length})` : esc(plain(c.front) || 'Foto-Karte')}</span>
          ${dueLabel(c)}</a></li>`).join('')}</ul></details>`;
    }
    if (cards.length > limit) html += `<button class="btn ghost" data-act="more">Weitere ${cards.length - limit} anzeigen</button>`;
    return html;
  };
  const counts = dueCounts({ subject: subject || null });
  main.innerHTML = `
    <div class="pagehead"><h1>Karten</h1><span class="muted">${liveCards().length} insgesamt</span></div>
    <div class="chips filter">
      <a href="#karten" class="chip ${!subject ? 'on' : ''}">Alle</a>
      ${FAECHER.map(f => `<a href="#karten/${f.id}" class="chip s-${f.id} ${subject === f.id ? 'on' : ''}">${esc(f.kurz)}</a>`).join('')}
    </div>
    <input type="search" id="q" placeholder="Suchen …" aria-label="Karten durchsuchen">
    ${counts.total ? `<a class="btn primary" href="#lernen${subject ? '/' + subject : ''}">${counts.total} fällige ${subject ? fach(subject).name + '-' : ''}Karten lernen</a>` : ''}
    <div id="list">${list()}</div>`;
  const onInput = e => { if (e.target.id === 'q') { q = e.target.value; $('#list').innerHTML = list(); } };
  const onClick = e => { if (e.target.closest('[data-act=more]')) { limit += 500; $('#list').innerHTML = list(); } };
  main.addEventListener('input', onInput);
  main.addEventListener('click', onClick);
  return {
    refresh: () => { $('#list').innerHTML = list(); },
    keepScroll: false,
    leave: () => { main.removeEventListener('input', onInput); main.removeEventListener('click', onClick); },
  };
}

export const views = { neu: viewNeu, karte: viewKarte, bild: (m, gid) => occEditor(m, gid), karten: viewKarten };
