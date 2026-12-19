// Datenhaltung im Speicher + IndexedDB. Jede Änderung bekommt updatedAt und _dirty (für den Sync).
import * as db from './db.js';
import { newSrs, dayKey, dayStart, DEFAULTS } from './srs.js';

export const FAECHER = [
  { id: 'bio', name: 'Biologie', kurz: 'Bio' },
  { id: 'chem', name: 'Chemie', kurz: 'Chemie' },
  { id: 'phys', name: 'Physik', kurz: 'Physik' },
  { id: 'math', name: 'Mathe', kurz: 'Mathe' },
  { id: 'misc', name: 'Sonstiges', kurz: 'Sonst.' },
];
export const fach = id => FAECHER.find(f => f.id === id) || FAECHER[4];

export const BEREICHE = [
  'Quantitative Probleme', 'Diagramme und Tabellen', 'Med.-nat. Grundverständnis', 'Textverständnis',
  'Arithmetik', 'Fakten lernen', 'Biologie', 'Chemie', 'Physik', 'Mathe',
];
export const URSACHEN = [
  { id: 'wissen', name: 'Wissen fehlt' },
  { id: 'rechen', name: 'Rechenfehler' },
  { id: 'zeit', name: 'Zeitnot' },
  { id: 'falle', name: 'Denkfalle' },
];

export const DEFAULT_SETTINGS = {
  testDate: '2027-05-08',
  lectureStart: '2027-04-12',
  newPerDay: 15,
  maxIvl: DEFAULTS.maxIvl,
  capBeforeTest: true,
  chemieDurch: false, // ab dann donnerstags Physik statt Chemie (ca. Mitte Februar)
  learnSteps: DEFAULTS.learnSteps,
  relearnSteps: DEFAULTS.relearnSteps,
  theme: 'dark',
  sims: {},
};

export const state = {
  cards: new Map(),
  reviews: [],
  errors: new Map(),
  settings: { ...DEFAULT_SETTINGS },
};

const listeners = new Set();
export const onChange = fn => listeners.add(fn);
let changeTimer;
function changed() {
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => listeners.forEach(fn => fn()), 50);
}

function touch(o) { o.updatedAt = Date.now(); o._dirty = 1; return o; }

export async function load() {
  const [cards, reviews, errors, settings] = await Promise.all([
    db.all('cards'), db.all('reviews'), db.all('errors'), db.getMeta('settings', null),
  ]);
  state.cards = new Map(cards.filter(c => !c.deleted).map(c => [c.id, c]));
  state.reviews = reviews.filter(r => !r.deleted).sort((a, b) => a.at - b.at);
  state.errors = new Map(errors.filter(e => !e.deleted).map(e => [e.id, e]));
  state.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

// ---------- Karten ----------
export function makeCard(p) {
  const now = Date.now();
  return {
    id: db.uid(), subject: p.subject || 'bio', chapter: (p.chapter || '').trim(),
    type: p.type || 'basic', front: p.front || '', back: p.back || '',
    imgFront: p.imgFront || null, imgBack: p.imgBack || null,
    occ: p.occ || null, suspended: false, createdAt: now, srs: newSrs(),
  };
}
export async function saveCard(c) {
  touch(c);
  state.cards.set(c.id, c);
  await db.put('cards', c);
  changed();
  return c;
}
export async function saveCards(list) {
  for (const c of list) { touch(c); state.cards.set(c.id, c); }
  await db.putMany('cards', list);
  changed();
}
export async function deleteCard(c) {
  c.deleted = true; touch(c);
  state.cards.delete(c.id);
  await db.put('cards', c);
  changed();
}
export const liveCards = () => [...state.cards.values()];

// ---------- Wiederholungen ----------
export async function addReview(r) {
  r.id = r.id || db.uid();
  touch(r);
  state.reviews.push(r);
  await db.put('reviews', r);
  changed();
  return r;
}
export async function removeReview(id) {
  const i = state.reviews.findIndex(r => r.id === id);
  if (i < 0) return;
  const r = state.reviews[i];
  state.reviews.splice(i, 1);
  r.deleted = true; touch(r);
  await db.put('reviews', r);
  changed();
}

// ---------- Fehlerheft ----------
export async function saveError(e) {
  if (!e.id) { e.id = db.uid(); e.createdAt = Date.now(); e.reviews = e.reviews || []; e.status = e.status || 'open'; }
  touch(e);
  state.errors.set(e.id, e);
  await db.put('errors', e);
  changed();
  return e;
}
export async function deleteError(e) {
  e.deleted = true; touch(e);
  state.errors.delete(e.id);
  await db.put('errors', e);
  changed();
}

// ---------- Einstellungen ----------
export async function saveSettings(patch) {
  Object.assign(state.settings, patch);
  touch(state.settings);
  await db.setMeta('settings', state.settings);
  changed();
}

// ---------- Bilder ----------
const urlCache = new Map();
let remoteFetcher = null;
export const setRemoteFetcher = fn => { remoteFetcher = fn; };

export async function saveImage(blob, w, h) {
  const img = touch({ id: db.uid(), blob, type: blob.type || 'image/jpeg', w, h });
  await db.put('images', img);
  return img.id;
}
export async function imageUrl(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  let rec = await db.get('images', id);
  if ((!rec || !rec.blob) && remoteFetcher) {
    const blob = await remoteFetcher(id).catch(() => null);
    if (blob) {
      rec = { ...(rec || { id, type: blob.type }), blob };
      await db.put('images', rec);
    }
  }
  if (!rec || !rec.blob) return null;
  const url = URL.createObjectURL(rec.blob);
  urlCache.set(id, url);
  return url;
}

// Foto verkleinern (lange Seite max. 1600 px, JPEG), damit Speicher und Sync schlank bleiben
export async function compressImage(file, max = 1600, quality = 0.82) {
  const src = await new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => res({ im, url });
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Bild konnte nicht gelesen werden')); };
    im.src = url;
  });
  const { im, url } = src;
  const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
  const w = Math.round(im.naturalWidth * s), h = Math.round(im.naturalHeight * s);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(im, 0, 0, w, h);
  URL.revokeObjectURL(url);
  const blob = await new Promise(res => cv.toBlob(res, 'image/jpeg', quality));
  return { blob, w, h };
}

// ---------- Auswertungen ----------
export function reviewsOn(key) { return state.reviews.filter(r => r.day === key); }
export function newIntroducedToday() {
  const k = dayKey();
  return state.reviews.filter(r => r.day === k && r.wasNew).length;
}
export function createdToday() {
  const start = dayStart();
  return liveCards().filter(c => c.createdAt >= start).length;
}

export function chapters(subject) {
  const set = new Map();
  for (const c of state.cards.values()) if (!subject || c.subject === subject) if (c.chapter) set.set(c.chapter, (set.get(c.chapter) || 0) + 1);
  return [...set.keys()].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
}
