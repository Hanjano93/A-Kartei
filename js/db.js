// Lokale Datenbank (IndexedDB). Alles liegt zuerst auf dem Gerät, der Sync gleicht später ab.
const DB_NAME = 'a-kartei';
const VERSION = 1;
export const SYNC_STORES = ['cards', 'reviews', 'errors', 'images'];

let dbp;
// Falls der Browser keinen Speicher erlaubt (z. B. Vorschau in einem gesperrten Rahmen), läuft die App nur im Arbeitsspeicher.
export let volatile = false;
const mem = {};
const memStore = name => (mem[name] ??= new Map());

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    let r;
    try { r = indexedDB.open(DB_NAME, VERSION); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of SYNC_STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function ready() {
  if (volatile) return null;
  try { return await open(); } catch { volatile = true; return null; }
}

function memRun(store, fn) {
  const m = memStore(store);
  const key = store === 'meta' ? 'key' : 'id';
  const clone = v => (v === undefined ? v : structuredClone(v));
  const fake = {
    get: id => ({ result: clone(m.get(id)) }),
    getAll: () => ({ result: [...m.values()].map(clone) }),
    put: o => { m.set(o[key], clone(o)); return { result: o[key] }; },
    delete: id => { m.delete(id); return {}; },
    clear: () => { m.clear(); return {}; },
  };
  const r = fn(fake);
  return Promise.resolve(r ? r.result : undefined);
}

async function run(store, mode, fn) {
  const db0 = await ready();
  if (!db0) return memRun(store, fn);
  return new Promise((res, rej) => {
    const db = db0;
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    const r = fn(s);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export const get = (store, id) => run(store, 'readonly', s => s.get(id));
export const all = store => run(store, 'readonly', s => s.getAll());
export const put = (store, obj) => run(store, 'readwrite', s => s.put(obj));
export const del = (store, id) => run(store, 'readwrite', s => s.delete(id));
export const clear = store => run(store, 'readwrite', s => s.clear());

export async function putMany(store, objs) {
  if (!objs.length) return;
  const db = await ready();
  if (!db) { for (const o of objs) await memRun(store, s => s.put(o)); return; }
  return new Promise((res, rej) => {
    const t = db.transaction(store, 'readwrite');
    const s = t.objectStore(store);
    for (const o of objs) s.put(o);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export async function getMeta(key, def) {
  const r = await get('meta', key);
  return r === undefined ? def : r.value;
}
export const setMeta = (key, value) => put('meta', { key, value });

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
