// Karten mit Claude erstellen: Thema, Text, Fotos oder PDF rein, Claude schlägt Karten vor, du prüfst und speicherst.
// Zwei Wege:
//  1. Über die Claude-App (kostenlos mit deinem Abo): Auftrag teilen bzw. kopieren, Antwort hier einfügen.
//  2. Direkt mit einem API-Schlüssel (kostet pro Durchgang ein paar Cent, wird getrennt vom Abo abgerechnet).
// Der API-Schlüssel liegt nur im localStorage dieses Geräts. Er wird nicht synchronisiert und nicht ins Backup geschrieben.
import { state, fach, makeCard, saveCards, liveCards, chapters, compressImage } from './store.js';
import { rich, plain } from './render.js';
import { $, esc, toast, ask, ICON } from './ui.js';
import { fachChips, last, remember, segTabs } from './cards.js';
import { parseImport } from './more.js';

const CFG = 'a-kartei-claude';
export const MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', note: 'beste Qualität', price: [4, 20] },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', note: 'etwa halb so teuer', price: [2, 10] },
];
const ANZAHL = [5, 10, 15, 20];
const MAX_PDF = 20 * 1024 * 1024; // Anfrage darf höchstens 32 MB groß sein, Base64 macht Dateien ein Drittel größer

export function getCfg() {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(CFG) || '{}'); } catch { /* leer */ }
  return { key: c.key || '', model: MODELS.some(m => m.id === c.model) ? c.model : MODELS[0].id };
}
function setCfg(patch) { localStorage.setItem(CFG, JSON.stringify({ ...getCfg(), ...patch })); }
export function clearCfg() { localStorage.removeItem(CFG); }
const modelName = id => (MODELS.find(m => id && id.startsWith(m.id)) || { name: id || 'Claude' }).name;

// ---------- Auftrag an Claude ----------
const REGELN = `Du erstellst Karteikarten für einen Abiturienten, der sich auf den TMSnat vorbereitet (Test für Medizinische Studiengänge, naturwissenschaftlicher Teil, Mai 2027). Er lernt die Karten mit Wiederholungen nach dem Anki-Prinzip.

Niveau und Inhalt:
- Naturwissenschaftliches Grundwissen in Biologie, Chemie, Physik und Mathematik auf Abiturniveau, so wie es für den TMSnat und den Einstieg ins Medizinstudium gebraucht wird.
- Wichtig ist anwendbares Wissen: Zusammenhänge, Abläufe, Unterschiede, Formeln mit Einheiten, typische Größenordnungen. Keine Randdetails, Jahreszahlen oder Forschernamen.
- Keine Karten zu Teststrategien und keine für den Untertest „Fakten lernen“.

Regeln für jede Karte:
- Genau ein Fakt oder ein Zusammenhang pro Karte. Lieber zwei kurze Karten als eine lange.
- Die Frage ist konkret und eindeutig, sodass es genau eine richtige Antwort gibt. Keine Ja/Nein-Fragen. Die Antwort steht nicht schon in der Frage.
- Die Antwort ist kurz: ein Satz, eine Formel oder höchstens 4 Stichpunkte.
- Bei Formeln: Frage nach der Formel oder nach einer Größe darin; die Antwort nennt die Formel und die Einheiten. Formelzeichen erklärst du als Liste mit „- “.
- Nutze die Inhalte aus dem Material des Nutzers. Ist nur ein Thema genannt, nimm gesichertes Lehrbuchwissen zu genau diesem Thema. Erfinde nichts und lass weg, was du nicht sicher weißt.
- Keine doppelten Karten und keine, die der Nutzer schon hat.
- Schreib auf Deutsch, mit den Fachbegriffen deutscher Schulbücher.

Formatierung in Frage und Antwort:
- Formeln in $...$ (LaTeX), zum Beispiel $E = m \\cdot c^2$ oder $\\rho = \\frac{m}{V}$.
- Chemische Formeln und Reaktionen in $\\ce{...}$, zum Beispiel $\\ce{H2SO4}$ oder $\\ce{2H2 + O2 -> 2H2O}$.
- **fett** für den wichtigsten Begriff, Listen mit „- “ am Zeilenanfang.
- Keine Überschriften, keine Tabellen, kein HTML.

Ausgabe:
Gib nur die Karten aus, alle in einem einzigen Codeblock, in genau diesem Format:

F: Frage
A: Antwort (darf mehrere Zeilen haben)
---
F: nächste Frage
A: Antwort
---

Kein Text vor oder nach dem Codeblock.`;

function auftrag(st, viaApp) {
  const lines = [`Fach: ${fach(st.subject).name}`];
  if (st.chapter.trim()) lines.push(`Kapitel: ${st.chapter.trim()}`);
  lines.push(`Anzahl: ungefähr ${st.count} Karten (weniger, wenn das Material nicht mehr hergibt)`);
  const imgs = st.files.filter(f => f.kind === 'image').length, pdfs = st.files.filter(f => f.kind === 'pdf').length;
  if (imgs || pdfs) {
    const parts = [imgs && `${imgs} ${imgs === 1 ? 'Foto' : 'Fotos'}`, pdfs && `${pdfs} ${pdfs === 1 ? 'PDF' : 'PDFs'}`].filter(Boolean).join(' und ');
    lines.push(`Material: ${parts} im Anhang${viaApp ? ' (falls der Anhang fehlt, schick ich ihn gleich nach)' : ''}`);
  }
  if (st.topic.trim()) lines.push('', 'Thema, Hinweise oder Text:', st.topic.trim());
  for (const f of st.files.filter(f => f.kind === 'text')) lines.push('', `Text aus der Datei „${f.name}“:`, f.text);
  const have = liveCards().filter(c => c.subject === st.subject && (!st.chapter.trim() || c.chapter === st.chapter.trim())).slice(-60);
  if (have.length) lines.push('', 'Diese Karten habe ich schon (nicht wiederholen):', ...have.map(c => '- ' + plain(c.front, 120)));
  return lines.join('\n');
}
export const promptFuerApp = st => `${REGELN}\n\n=== Mein Auftrag ===\n${auftrag(st, true)}`;

// ---------- Antwort lesen ----------
// Format: "F: …" / "A: …" / "---". Als Ersatz gehen auch die Import-Formate (Frage | Antwort, JSON).
export function parseCards(text, subject, chapter) {
  const t = String(text || '').replace(/\r/g, '');
  // "F:", "**F:**" oder "**F**:" am Zeilenanfang; ein ** direkt nach "F: " gehört zum Kartentext
  const reF = /^\s*(?:\d+[.)]\s*)?(?:\*\*(?:F|Frage)\s*:\s*\*\*|\*\*(?:F|Frage)\*\*\s*:|(?:F|Frage)\s*:)\s?/i;
  const reA = /^\s*(?:\*\*(?:A|Antwort)\s*:\s*\*\*|\*\*(?:A|Antwort)\*\*\s*:|(?:A|Antwort)\s*:)\s?/i;
  const out = [];
  if (t.split('\n').some(l => reF.test(l))) {
    // Mit Trennlinien beginnt eine neue Karte nur nach "---", sonst bei jedem "F:"
    const strict = /^\s*-{3,}\s*$/m.test(t);
    let cur = null, field = null;
    const push = () => {
      if (cur) {
        const front = cur.front.trim(), back = cur.back.trim();
        if (front && back) out.push({ subject, chapter, front, back });
      }
      cur = null; field = null;
    };
    for (const line of t.split('\n')) {
      if (/^\s*-{3,}\s*$/.test(line) || /^\s*```/.test(line)) { push(); continue; }
      if (reF.test(line) && (!cur || !strict)) { push(); cur = { front: line.replace(reF, ''), back: '' }; field = 'front'; continue; }
      if (cur && field === 'front' && reA.test(line)) { cur.back = line.replace(reA, ''); field = 'back'; continue; }
      if (cur) cur[field] += '\n' + line;
    }
    push();
    return out;
  }
  try { return parseImport(t.replace(/^\s*```[\w-]*\s*$/gm, ''), subject, chapter); } catch { return []; }
}

// ---------- Zustand (bleibt erhalten, wenn du kurz woanders hingehst) ----------
let st = null;
let mounted = null; // { main, draw }
function fresh() {
  const l = last();
  const subject = l.subject || 'bio';
  return {
    subject, chapter: (l.ch || {})[subject] || '', topic: '', count: 10, files: [],
    route: null, paste: '', busy: null, items: null, info: '', error: '', raw: '',
  };
}
const redraw = () => { if (mounted) mounted.draw(); };

function b64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(new Error('Datei konnte nicht gelesen werden'));
    r.readAsDataURL(blob);
  });
}
const sizeLabel = n => n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

async function addFiles(list) {
  for (const file of list) {
    const name = file.name || 'Datei';
    const lower = name.toLowerCase();
    if (file.type.startsWith('image/')) st.files.push({ id: crypto.randomUUID(), kind: 'image', name, file, size: file.size, url: URL.createObjectURL(file) });
    else if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
      if (file.size > MAX_PDF) { toast(`„${name}“ ist zu groß (max. 20 MB). Teile das PDF auf oder nimm nur die nötigen Seiten.`, 4500); continue; }
      st.files.push({ id: crypto.randomUUID(), kind: 'pdf', name, file, size: file.size });
    } else if (file.type.startsWith('text/') || /\.(txt|md)$/.test(lower)) {
      st.files.push({ id: crypto.randomUUID(), kind: 'text', name, file, size: file.size, text: (await file.text()).slice(0, 60000) });
    } else if (/\.(docx?|pages|odt)$/.test(lower)) toast('Word-Dateien bitte vorher als PDF speichern (Teilen → Als PDF).', 4500);
    else toast(`„${name}“ kann ich nicht lesen. Geht: Fotos, PDF, Text.`, 4000);
  }
}

// ---------- Weg 2: direkt über die API ----------
async function buildContent() {
  const blocks = [];
  for (const f of st.files) {
    if (f.kind === 'image') {
      const { blob } = await compressImage(f.file, 1568, 0.85);
      blocks.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await b64(blob) } });
    } else if (f.kind === 'pdf') {
      blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: await b64(f.file) } });
    }
  }
  blocks.push({ type: 'text', text: auftrag(st, false) });
  const bytes = blocks.reduce((n, b) => n + (b.source ? b.source.data.length : b.text.length), 0);
  if (bytes > 30 * 1024 * 1024) throw new Error('Zusammen zu groß für einen Durchgang. Nimm weniger oder kleinere Dateien.');
  return blocks;
}

function fehlerText(e, A) {
  if (A && e instanceof A.APIUserAbortError) return '';
  if (A && e instanceof A.AuthenticationError) return 'Der API-Schlüssel stimmt nicht. Prüfe ihn unten unter „Direkt in der App erstellen“.';
  if (A && e instanceof A.PermissionDeniedError) return 'Dein API-Schlüssel darf dieses Modell nicht nutzen.';
  if (A && e instanceof A.NotFoundError) return 'Dieses Modell ist für deinen Schlüssel nicht verfügbar. Wähl unten das andere Modell.';
  if (A && e instanceof A.RateLimitError) return 'Zu viele Anfragen in kurzer Zeit. Warte eine Minute und versuch es nochmal.';
  if (A && e instanceof A.BadRequestError) {
    const m = String(e.message || '');
    if (/credit|balance|billing/i.test(m)) return 'Auf deinem API-Konto ist kein Guthaben. In der Claude Console unter „Billing“ aufladen.';
    return 'Claude konnte die Anfrage nicht annehmen. Oft ist das Material zu groß (z. B. ein sehr langes PDF). Details: ' + m.slice(0, 200);
  }
  if (A && e instanceof A.APIConnectionError) return 'Keine Verbindung zu Claude. Bist du online?';
  if (A && e instanceof A.APIError && (e.status === 529 || e.status >= 500)) return 'Claude ist gerade überlastet. Versuch es in ein paar Minuten nochmal.';
  return e?.message || 'Unbekannter Fehler';
}

async function generate() {
  const cfg = getCfg();
  st.error = ''; st.info = ''; st.raw = '';
  const job = st.busy = { phase: 'Bereite das Material vor …', n: 0, stream: null };
  redraw();
  let A = null;
  try {
    A = (await import('../vendor/anthropic-sdk.mjs')).default;
    const content = await buildContent();
    if (st.busy !== job) return; // abgebrochen
    const client = new A({ apiKey: cfg.key, dangerouslyAllowBrowser: true, maxRetries: 2 });
    const stream = client.beta.messages.stream({
      model: cfg.model,
      max_tokens: 32000,
      system: REGELN,
      messages: [{ role: 'user', content }],
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // lehnt das Modell ab, springt ein passendes anderes ein
    });
    job.stream = stream;
    job.phase = 'Claude liest dein Material …';
    redraw();
    let acc = '';
    stream.on('text', delta => {
      acc += delta;
      const n = (acc.match(/^\s*F\s*:/gm) || []).length;
      if (st.busy === job && n !== job.n) { job.n = n; const el = document.getElementById('cprog'); if (el) el.textContent = `${n} ${n === 1 ? 'Karte' : 'Karten'} geschrieben …`; }
    });
    const msg = await stream.finalMessage();
    if (st.busy !== job) return;
    st.busy = null;
    if (msg.stop_reason === 'refusal') {
      st.error = 'Claude hat diese Anfrage abgelehnt. Formulier das Thema etwas anders oder versuch es über die Claude-App.';
      redraw(); return;
    }
    const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
    let cards = parseCards(text, st.subject, st.chapter.trim());
    const notes = [];
    if (msg.stop_reason === 'max_tokens' && cards.length) { cards = cards.slice(0, -1); notes.push('Die Antwort wurde zu lang, die letzte Karte habe ich weggelassen.'); }
    if (!cards.length) { st.error = 'In der Antwort habe ich keine Karten gefunden.'; st.raw = text; redraw(); return; }
    const m = MODELS.find(x => msg.model?.startsWith(x.id)) || MODELS.find(x => x.id === cfg.model);
    const u = msg.usage || {};
    const cost = ((u.input_tokens || 0) * m.price[0] + (u.output_tokens || 0) * m.price[1]) / 1e6;
    notes.unshift(`Erstellt mit ${modelName(msg.model)} · Kosten ca. ${cost < 0.01 ? 'unter 1 Cent' : cost.toFixed(2).replace('.', ',') + ' $'}`);
    st.info = notes.join(' ');
    setItems(cards);
  } catch (e) {
    if (st.busy !== job) return;
    st.busy = null;
    st.error = fehlerText(e, A);
  }
  redraw();
}

// ---------- Vorschläge prüfen ----------
function markDups() {
  const have = new Set(liveCards().map(c => c.subject + '|' + c.front.trim()));
  for (const it of st.items) {
    const dup = have.has(st.subject + '|' + it.front.trim());
    if (dup !== it.dup) { it.dup = dup; it.on = !dup; }
  }
}
function setItems(cards) {
  const have = new Set(liveCards().map(c => c.subject + '|' + c.front.trim()));
  st.items = cards.map(c => {
    const dup = have.has(st.subject + '|' + c.front.trim());
    return { front: c.front, back: c.back, on: !dup, dup, edit: false };
  });
}

// ---------- Ansicht ----------
export function claudeView(main) {
  if (!st) st = fresh();

  const sync = () => {
    const s = $('input[name=subject]:checked', main); if (s) st.subject = s.value;
    const ch = $('#chapter', main); if (ch) st.chapter = ch.value;
    const tp = $('#ctopic', main); if (tp) st.topic = tp.value;
    const ps = $('#cpaste', main); if (ps) st.paste = ps.value;
    for (const ta of main.querySelectorAll('[data-edit]')) {
      const it = st.items?.[+ta.dataset.i]; if (it) it[ta.dataset.edit] = ta.value;
    }
  };

  const fileList = () => st.files.length ? `<ul class="att">${st.files.map(f => `
      <li>${f.kind === 'image' ? `<img src="${esc(f.url)}" alt="">` : `<span class="atticon">${f.kind === 'pdf' ? 'PDF' : 'TXT'}</span>`}
        <span class="attname">${esc(f.name)}<small>${sizeLabel(f.size)}</small></span>
        <button type="button" class="iconbtn" data-act="rmfile" data-id="${f.id}" aria-label="${esc(f.name)} entfernen">${ICON.close}</button></li>`).join('')}</ul>` : '';

  const keyPanel = () => {
    const c = getCfg();
    return `<details class="panel keypanel" ${st.openKey ? 'open' : ''}><summary>Direkt in der App erstellen (API-Schlüssel)</summary>
      <p class="muted">Mit einem eigenen API-Schlüssel schreibt Claude die Karten direkt hier, ohne Umweg über die Claude-App. Das kostet pro Durchgang meist ein paar Cent bis etwa 30 Cent (große PDFs mehr) und wird <b>getrennt von deinem Claude-Abo</b> über die Claude Console abgerechnet. Setz dir dort ein monatliches Limit.</p>
      <p class="muted">Der Schlüssel bleibt nur auf diesem Gerät. Er wird nicht synchronisiert und steht nicht im Backup.</p>
      <form id="ckey" class="form" autocomplete="off">
        <label>API-Schlüssel<input id="ckeyin" type="password" autocomplete="off" spellcheck="false" placeholder="${c.key ? 'gespeichert (zum Ändern neu eingeben)' : 'sk-ant-…'}"></label>
        <label>Modell<select id="cmodel">${MODELS.map(m => `<option value="${m.id}" ${m.id === c.model ? 'selected' : ''}>${esc(m.name)} (${esc(m.note)})</option>`).join('')}</select></label>
        <div class="row wrap"><button class="btn" type="submit">Speichern</button>${c.key ? '<button class="btn danger" type="button" data-act="rmkey">Schlüssel entfernen</button>' : ''}</div>
      </form></details>`;
  };

  const inputForm = () => {
    const cfg = getCfg();
    const route = cfg.key ? (st.route || 'api') : 'app';
    const anzahl = `<div class="field"><span class="flabel">Wie viele Karten?</span><div class="chips pick" role="radiogroup" aria-label="Anzahl">${ANZAHL.map(n => `
      <label class="chip"><input type="radio" name="count" value="${n}" ${n === st.count ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></div>`;
    const routeSwitch = cfg.key ? `<div class="seg seg2c" role="tablist"><a ${route === 'api' ? 'class="on" aria-selected="true"' : 'data-act="route" data-r="api"'} role="tab">Direkt hier</a><a ${route === 'app' ? 'class="on" aria-selected="true"' : 'data-act="route" data-r="app"'} role="tab">Über Claude-App</a></div>` : '';
    const action = route === 'api' ? `
        <button class="btn primary big" type="submit">${ICON.spark}<span>Karten erstellen</span></button>
        <p class="muted center small">${esc(modelName(cfg.model))} · kostet ein paar Cent über deinen API-Schlüssel</p>` : `
        <div class="step"><span class="stepn">1</span><div>
          <button class="btn primary big" type="button" data-act="share">${ICON.spark}<span>An Claude senden</span></button>
          <p class="muted small">Im Teilen-Menü <b>Claude</b> wählen. Der Auftrag liegt zusätzlich in der Zwischenablage: Kommt er nicht mit, in Claude einfach einfügen.</p>
        </div></div>
        <div class="step"><span class="stepn">2</span><div class="form">
          <label>Antwort von Claude hier einfügen<textarea id="cpaste" rows="5" placeholder="F: …&#10;A: …&#10;---">${esc(st.paste)}</textarea></label>
          <p class="muted small">In Claude beim Codeblock auf „Kopieren“ tippen, dann hier einfügen.</p>
          <div class="row wrap">${navigator.clipboard?.readText ? '<button class="btn ghost" type="button" data-act="clip">Aus Zwischenablage einfügen</button>' : ''}<button class="btn" type="button" data-act="paste">Karten übernehmen</button></div>
        </div></div>`;
    return `
      <form id="clf" class="form" autocomplete="off">
        ${fachChips(st.subject)}
        <label>Kapitel<input id="chapter" list="chlist" value="${esc(st.chapter)}" placeholder="z. B. 3.2 Zellatmung"></label>
        <datalist id="chlist">${chapters(st.subject).map(c => `<option value="${esc(c)}">`).join('')}</datalist>
        <label>Worum soll es gehen?<textarea id="ctopic" rows="4" placeholder="Thema oder Stichpunkte, z. B. „Glykolyse: Bilanz, Ort, wichtige Enzyme“. Du kannst auch Text aus dem Buch hier einfügen.">${esc(st.topic)}</textarea></label>
        <div class="field">
          <label class="btn ghost small attbtn">${ICON.camera}<span>Foto oder PDF hinzufügen</span><input type="file" id="cfile" multiple accept="image/*,application/pdf,.pdf,.txt,.md,text/plain" hidden></label>
          ${fileList()}
          <p class="muted small">Fotos von Buchseiten, Mitschriften oder Skripten als PDF. Word-Dateien vorher als PDF speichern.</p>
        </div>
        ${anzahl}
        ${st.error ? `<p class="hint err-hint" role="alert">${esc(st.error)}</p>${st.raw ? `<details><summary class="link">Antwort ansehen</summary><pre class="raw">${esc(st.raw)}</pre></details>` : ''}` : ''}
        ${routeSwitch}
        ${action}
      </form>
      ${keyPanel()}`;
  };

  const busyView = () => `
    <section class="panel busy center" aria-live="polite">
      <div class="spinner" aria-hidden="true"></div>
      <p><b>${esc(st.busy.phase)}</b></p>
      <p class="muted" id="cprog">${st.busy.n ? `${st.busy.n} Karten geschrieben …` : 'Das dauert meist 20 Sekunden bis 2 Minuten.'}</p>
      <button class="btn ghost" type="button" data-act="abort">Abbrechen</button>
    </section>`;

  const reviewView = () => {
    const sel = st.items.filter(i => i.on).length;
    return `
      <div class="form">
        ${fachChips(st.subject)}
        <label>Kapitel<input id="chapter" list="chlist" value="${esc(st.chapter)}" placeholder="z. B. 3.2 Zellatmung"></label>
        <datalist id="chlist">${chapters(st.subject).map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      </div>
      <div class="row between"><h2>${st.items.length} Vorschläge</h2><button class="link plain" type="button" data-act="all">${sel === st.items.length ? 'Keine' : 'Alle'} auswählen</button></div>
      <p class="hint">Kurz prüfen, Claude kann sich irren. Abhaken, was du behalten willst. Mit dem Stift änderst du eine Karte.</p>
      ${st.info ? `<p class="muted small">${esc(st.info)}</p>` : ''}
      <ol class="sugg">${st.items.map((it, i) => `
        <li class="${it.on ? 'on' : ''}">
          <label class="check"><input type="checkbox" data-pick="${i}" ${it.on ? 'checked' : ''} aria-label="Karte ${i + 1} übernehmen"></label>
          ${it.edit ? `<div class="form grow">
              <label>Frage<textarea rows="2" data-edit="front" data-i="${i}">${esc(it.front)}</textarea></label>
              <label>Antwort<textarea rows="3" data-edit="back" data-i="${i}">${esc(it.back)}</textarea></label>
              <div class="row"><button class="btn small" type="button" data-act="done" data-i="${i}">Fertig</button></div></div>`
          : `<div class="grow sface"><div class="face">${rich(it.front)}</div><div class="face back">${rich(it.back)}</div>${it.dup ? '<span class="tag">schon vorhanden</span>' : ''}</div>
            <button class="iconbtn" type="button" data-act="edit" data-i="${i}" aria-label="Karte ${i + 1} bearbeiten">${ICON.edit}</button>`}
        </li>`).join('')}</ol>
      <p class="muted center small">Neue Karten kommen nach deinem Tageslimit dran (${state.settings.newPerDay} pro Tag).</p>
      <div class="row stickybar">
        <button class="btn ghost" type="button" data-act="discard">Verwerfen</button>
        <button class="btn primary grow" type="button" data-act="save" ${sel ? '' : 'disabled'}>${sel} ${sel === 1 ? 'Karte' : 'Karten'} speichern</button>
      </div>`;
  };

  const draw = () => {
    main.innerHTML = `
      <div class="pagehead"><h1>Neue Karte</h1></div>
      ${segTabs('claude')}
      ${st.busy ? busyView() : st.items ? reviewView() : inputForm()}`;
    // KaTeX kann beim ersten Aufruf noch laden
    if (st.items && !window.katex) setTimeout(() => { if (mounted && st.items) draw(); }, 400);
  };

  // Weg 1: Auftrag kopieren und an die Claude-App teilen (alles direkt im Tipp, sonst blockt iOS)
  function share() {
    sync();
    if (!st.topic.trim() && !st.files.length) { toast('Schreib ein Thema oder häng ein Foto oder PDF an'); $('#ctopic', main)?.focus(); return; }
    const prompt = promptFuerApp(st);
    let copied = false;
    try { navigator.clipboard?.writeText(prompt).then(() => { copied = true; }, () => {}); } catch { /* egal */ }
    const files = st.files.filter(f => f.kind !== 'text').map(f => f.file);
    let data = files.length ? { text: prompt, files } : { text: prompt };
    if (files.length && navigator.canShare && !navigator.canShare(data)) data = navigator.canShare({ files }) ? { files } : { text: prompt };
    if (navigator.share) {
      navigator.share(data).then(() => toast('Jetzt in Claude abschicken und die Antwort hier einfügen', 3500), err => {
        if (err?.name === 'AbortError') return;
        window.open('https://claude.ai/new', '_blank');
        toast(copied ? 'Auftrag kopiert: in Claude einfügen und Dateien anhängen' : 'Teilen ging nicht', 4000);
      });
    } else {
      window.open('https://claude.ai/new', '_blank');
      setTimeout(() => toast(copied ? 'Auftrag kopiert: in Claude einfügen' + (files.length ? ' und die Dateien anhängen' : '') : 'Kopieren ging nicht', 4500), 300);
    }
  }

  function takePaste() {
    sync();
    const cards = parseCards(st.paste, st.subject, st.chapter.trim());
    if (!cards.length) { toast('Keine Karten erkannt. Hast du die ganze Antwort eingefügt?', 3500); return; }
    st.error = ''; st.info = ''; st.paste = '';
    setItems(cards);
    draw(); window.scrollTo(0, 0);
  }

  async function onClick(e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const a = t.dataset.act, i = +t.dataset.i;
    if (a === 'share') share();
    else if (a === 'paste') takePaste();
    else if (a === 'clip') {
      try { const txt = await navigator.clipboard.readText(); if (txt) { $('#cpaste', main).value = txt; takePaste(); } else toast('Die Zwischenablage ist leer'); }
      catch { toast('Bitte lange ins Feld tippen und „Einfügen“ wählen', 3500); }
    }
    else if (a === 'route') { sync(); st.route = t.dataset.r; draw(); }
    else if (a === 'rmfile') {
      sync();
      const f = st.files.find(x => x.id === t.dataset.id);
      if (f?.url) URL.revokeObjectURL(f.url);
      st.files = st.files.filter(x => x.id !== t.dataset.id); draw();
    }
    else if (a === 'rmkey') { if (await ask('Schlüssel entfernen?', 'Danach geht nur noch der Weg über die Claude-App.', 'Entfernen', true)) { setCfg({ key: '' }); st.route = null; toast('Entfernt'); draw(); } }
    else if (a === 'abort') { const s = st.busy?.stream; st.busy = null; s?.abort(); toast('Abgebrochen'); draw(); }
    else if (a === 'edit') { sync(); st.items[i].edit = true; draw(); main.querySelector(`[data-edit="front"][data-i="${i}"]`)?.focus(); }
    else if (a === 'done') {
      sync(); const it = st.items[i];
      if (!it.front.trim() || !it.back.trim()) { toast('Frage und Antwort dürfen nicht leer sein'); return; }
      it.edit = false; draw();
    }
    else if (a === 'all') { sync(); const allOn = st.items.every(x => x.on); st.items.forEach(x => { x.on = !allOn; }); draw(); }
    else if (a === 'discard') {
      if (await ask('Vorschläge verwerfen?', 'Die Karten werden nicht gespeichert.', 'Verwerfen', true)) { st.items = null; st.info = ''; draw(); }
    }
    else if (a === 'save') {
      sync();
      const pick = st.items.filter(x => x.on && x.front.trim() && x.back.trim());
      if (!pick.length) return;
      const chapter = st.chapter.trim();
      await saveCards(pick.map(x => makeCard({ subject: st.subject, chapter, front: x.front.trim(), back: x.back.trim() })));
      remember(st.subject, chapter);
      st.files.forEach(f => f.url && URL.revokeObjectURL(f.url));
      const keep = { subject: st.subject, chapter, count: st.count, route: st.route };
      st = { ...fresh(), ...keep };
      toast(`${pick.length} ${pick.length === 1 ? 'Karte' : 'Karten'} gespeichert`, 3000);
      draw(); window.scrollTo(0, 0);
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (e.target.id === 'ckey') {
      const key = $('#ckeyin', main).value.trim();
      const model = $('#cmodel', main).value;
      if (key && !/^sk-ant-/.test(key)) { toast('Ein API-Schlüssel beginnt mit „sk-ant-“', 3500); return; }
      sync(); setCfg(key ? { key, model } : { model });
      st.openKey = false; st.route = null;
      toast(key ? 'Schlüssel gespeichert' : 'Gespeichert');
      draw(); return;
    }
    if (e.target.id === 'clf') {
      sync();
      if (!st.topic.trim() && !st.files.length) { toast('Schreib ein Thema oder häng ein Foto oder PDF an'); $('#ctopic', main)?.focus(); return; }
      if (!getCfg().key) { share(); return; }
      generate();
    }
  }

  async function onChange(e) {
    const t = e.target;
    if (t.name === 'subject') {
      sync();
      $('#chlist', main).innerHTML = chapters(st.subject).map(c => `<option value="${esc(c)}">`).join('');
      if (!st.chapter) { st.chapter = (last().ch || {})[st.subject] || ''; $('#chapter', main).value = st.chapter; }
      if (st.items) { markDups(); draw(); }
    } else if (t.name === 'count') st.count = +t.value;
    else if (t.dataset.pick !== undefined) {
      st.items[+t.dataset.pick].on = t.checked;
      t.closest('li').classList.toggle('on', t.checked);
      const sel = st.items.filter(x => x.on).length;
      const b = main.querySelector('[data-act="save"]');
      if (b) { b.textContent = `${sel} ${sel === 1 ? 'Karte' : 'Karten'} speichern`; b.disabled = !sel; }
    } else if (t.id === 'cfile' && t.files.length) {
      sync(); await addFiles([...t.files]); draw();
    }
  }
  const onToggle = e => { if (e.target.classList?.contains('keypanel')) st.openKey = e.target.open; };

  draw();
  mounted = { main, draw };
  main.addEventListener('click', onClick);
  main.addEventListener('submit', onSubmit);
  main.addEventListener('change', onChange);
  main.addEventListener('toggle', onToggle, true);
  return {
    refresh: () => {},
    leave: () => {
      sync(); mounted = null;
      main.removeEventListener('click', onClick); main.removeEventListener('submit', onSubmit);
      main.removeEventListener('change', onChange); main.removeEventListener('toggle', onToggle, true);
    },
  };
}
