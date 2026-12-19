// Text auf Karten: **fett**, Listen mit "- ", Formeln in $...$ oder $$...$$, Chemie mit $\ce{H2SO4}$.

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function textPart(t) {
  let h = esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>');
  const lines = h.split('\n');
  let out = '', inList = false;
  for (const line of lines) {
    const m = line.match(/^\s*[-•]\s+(.*)$/);
    if (m) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${m[1]}</li>`; continue; }
    if (inList) { out += '</ul>'; inList = false; }
    out += line + '\n';
  }
  if (inList) out += '</ul>';
  return out.replace(/\n+$/, '').replace(/\n/g, '<br>').replace(/<br><ul>/g, '<ul>').replace(/<\/ul><br>/g, '</ul>');
}

function mathPart(tex, display) {
  if (window.katex) {
    try { return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'html' }); }
    catch { /* fällt auf Text zurück */ }
  }
  return `<code>${esc(tex)}</code>`;
}

// Formeln erst durch Platzhalter ersetzen, damit Listen und **fett** auch um Formeln herum funktionieren
export function rich(src) {
  src = String(src ?? '');
  const math = [];
  const text = src.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (m, block, inline) => {
    math.push(block !== undefined ? mathPart(block, true) : mathPart(inline, false));
    return `\u0001${math.length - 1}\u0002`;
  });
  return textPart(text).replace(/\u0001(\d+)\u0002/g, (m, n) => math[+n]);
}

// Reiner Text ohne Formatierung, z. B. für Listen
export function plain(src, n = 90) {
  const s = String(src ?? '').replace(/\$\\ce\{([^}]*)\}\$/g, '$1').replace(/\$+/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
