// Sync mit Supabase: offline zuerst, beim Sync gewinnt die jeweils neuere Änderung.
import * as db from './db.js';
import { SYNC_STORES } from './db.js';
import { state, load, setRemoteFetcher } from './store.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

let client = null;
let running = null;
const listeners = new Set();
export const status = { state: 'aus', msg: 'Sync nicht eingerichtet', last: null, email: null };
export const onStatus = fn => listeners.add(fn);
function set(st, msg) { status.state = st; status.msg = msg; listeners.forEach(f => f(status)); }

function cfg() {
  let local = {};
  try { local = JSON.parse(localStorage.getItem('a-kartei-sync-cfg') || '{}'); } catch { /* leer */ }
  return { url: local.url || SUPABASE_URL, key: local.key || SUPABASE_KEY };
}
export function saveCfg(url, key) {
  localStorage.setItem('a-kartei-sync-cfg', JSON.stringify({ url: url.trim(), key: key.trim() }));
  client = null;
}
export const currentCfg = cfg;

export async function init() {
  status.last = await db.getMeta('lastSyncAt', null);
  const { url, key } = cfg();
  if (!url || !key || !window.supabase) { set('aus', 'Sync nicht eingerichtet'); return false; }
  if (!client) {
    client = window.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'a-kartei-auth', detectSessionInUrl: false },
    });
    setRemoteFetcher(downloadImage);
  }
  const s = await session();
  status.email = s?.user?.email || null;
  set(s ? 'bereit' : 'login', s ? 'Angemeldet' : 'Bitte anmelden');
  return !!s;
}

async function session() {
  if (!client) return null;
  try { const { data } = await client.auth.getSession(); return data.session; } catch { return null; }
}

export async function signIn(email, password) {
  if (!client) await init();
  if (!client) throw new Error('Supabase-Zugang fehlt (URL und Key).');
  const { error, data } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-Mail oder Passwort falsch.' : error.message);
  status.email = data.user?.email;
  set('bereit', 'Angemeldet');
}
export async function signOut() {
  if (client) await client.auth.signOut();
  status.email = null;
  set('login', 'Abgemeldet');
}

function strip(rec) {
  const { _dirty, blob, ...rest } = rec;
  return rest;
}

async function downloadImage(id) {
  const s = await session();
  if (!s || !navigator.onLine) return null;
  const { data, error } = await client.storage.from('images').download(`${s.user.id}/${id}`);
  if (error) return null;
  return data;
}

export function syncNow() {
  if (!running) running = doSync().finally(() => { running = null; });
  return running;
}

async function doSync() {
  if (!client) await init();
  if (!client) return { ok: false, why: 'aus' };
  if (!navigator.onLine) { set('offline', 'Offline, Sync folgt später'); return { ok: false, why: 'offline' }; }
  const s = await session();
  if (!s) { set('login', 'Bitte anmelden'); return { ok: false, why: 'login' }; }
  const uidUser = s.user.id;
  set('laeuft', 'Synchronisiere …');
  try {
    // 1) Holen, was andere Geräte geändert haben
    let since = await db.getMeta('lastPull', '1970-01-01T00:00:00.000Z');
    let pulled = 0, maxTs = since;
    for (;;) {
      const { data, error } = await client.from('items')
        .select('id,kind,data,updated_at,deleted,server_ts')
        .gt('server_ts', since).order('server_ts', { ascending: true }).limit(1000);
      if (error) throw error;
      for (const row of data) {
        maxTs = row.server_ts;
        const store = row.kind === 'settings' ? 'meta' : row.kind;
        if (store === 'meta') {
          const local = await db.getMeta('settings', null);
          if (!local || row.updated_at > (local.updatedAt || 0)) {
            await db.setMeta('settings', { ...row.data, updatedAt: row.updated_at });
            pulled++;
          }
          continue;
        }
        if (!SYNC_STORES.includes(store)) continue;
        const local = await db.get(store, row.id);
        if (!local || row.updated_at > (local.updatedAt || 0)) {
          const rec = { ...row.data, id: row.id, updatedAt: row.updated_at, deleted: row.deleted };
          if (store === 'images') rec.blob = local?.blob || null;
          await db.put(store, rec);
          pulled++;
        }
      }
      if (data.length < 1000) break;
      since = maxTs;
    }

    // 2) Bilder hochladen
    const imgs = (await db.all('images')).filter(i => i._dirty && i.blob);
    for (const img of imgs) {
      const { error } = await client.storage.from('images').upload(`${uidUser}/${img.id}`, img.blob, { upsert: true, contentType: img.type || 'image/jpeg' });
      if (error) throw error;
    }

    // 3) Eigene Änderungen hochladen
    let pushed = 0;
    const done = [];
    const rows = [];
    for (const store of SYNC_STORES) {
      for (const rec of await db.all(store)) {
        if (!rec._dirty) continue;
        rows.push({ user_id: uidUser, id: rec.id, kind: store, data: strip(rec), updated_at: rec.updatedAt || Date.now(), deleted: !!rec.deleted });
        done.push([store, rec.id, rec.updatedAt]);
      }
    }
    const st = await db.getMeta('settings', null);
    if (st && st._dirty) {
      rows.push({ user_id: uidUser, id: 'settings', kind: 'settings', data: strip(st), updated_at: st.updatedAt || Date.now(), deleted: false });
      done.push(['meta', 'settings', st.updatedAt]);
    }
    for (let i = 0; i < rows.length; i += 400) {
      const { error } = await client.from('items').upsert(rows.slice(i, i + 400), { onConflict: 'user_id,id' });
      if (error) throw error;
      pushed += Math.min(400, rows.length - i);
    }
    // _dirty nur entfernen, wenn sich der Datensatz seitdem nicht wieder geändert hat
    for (const [store, id, at] of done) {
      if (store === 'meta') {
        const cur = await db.getMeta('settings', null);
        if (cur && cur.updatedAt === at) { delete cur._dirty; await db.setMeta('settings', cur); }
        continue;
      }
      const cur = await db.get(store, id);
      if (cur && cur.updatedAt === at) { delete cur._dirty; await db.put(store, cur); }
    }

    // Ein kleines Überlappungsfenster schadet nicht: doppelt geholte Zeilen werden übersprungen.
    const overlap = new Date(new Date(maxTs).getTime() - 2000).toISOString();
    if (maxTs !== '1970-01-01T00:00:00.000Z') await db.setMeta('lastPull', overlap);
    status.last = Date.now();
    await db.setMeta('lastSyncAt', status.last);
    if (pulled) await load();
    set('bereit', pulled || pushed ? `Synchron (${pulled} geholt, ${pushed} gesendet)` : 'Alles synchron');
    return { ok: true, pulled, pushed };
  } catch (e) {
    console.error(e);
    set('fehler', 'Sync-Fehler: ' + (e.message || e));
    return { ok: false, why: 'fehler', error: e };
  }
}

export async function pendingCount() {
  let n = 0;
  for (const store of SYNC_STORES) for (const r of await db.all(store)) if (r._dirty) n++;
  return n;
}

// Bilder, die von einem anderen Gerät kommen, im Hintergrund herunterladen (für offline)
export async function prefetchImages() {
  if (!client || !navigator.onLine) return;
  const missing = (await db.all('images')).filter(i => !i.blob && !i.deleted);
  for (const m of missing) {
    const blob = await downloadImage(m.id).catch(() => null);
    if (blob) await db.put('images', { ...m, blob });
  }
}

export { state };
