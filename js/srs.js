// Wiederholungs-Algorithmus nach dem Anki-Prinzip (SM-2 mit Lernschritten).
// Bewertung: 1 = Nochmal, 2 = Schwer, 3 = Gut, 4 = Leicht.

export const MIN = 60e3;
export const HOUR = 36e5;
export const DAY = 864e5;
const ROLL = 4; // Ein Lerntag geht von 4 Uhr bis 4 Uhr, damit Karten um 23:30 noch zum selben Tag zählen.

export function dayStart(ts = Date.now()) {
  const d = new Date(ts - ROLL * HOUR);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), ROLL).getTime();
}
export function addDays(ts, n) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, ROLL).getTime();
}
export function dayKey(ts = Date.now()) {
  const d = new Date(ts - ROLL * HOUR);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function daysBetween(a, b) { return Math.round((dayStart(b) - dayStart(a)) / DAY); }

// "2027-05-08" -> Zeitstempel 12 Uhr lokal (date-only Strings würden sonst als UTC gelesen)
export function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

export const DEFAULTS = {
  learnSteps: [1, 10],     // Minuten
  relearnSteps: [10],      // Minuten
  gradIvl: 1,              // Tage nach "Gut" im letzten Lernschritt
  easyIvl: 4,              // Tage nach "Leicht" bei neuer Karte
  startEase: 2.5,
  easyBonus: 1.3,
  hardFactor: 1.2,
  lapseFactor: 0,          // neues Intervall nach "Nochmal" = 0 % (mind. 1 Tag)
  maxIvl: 60,
  capBeforeTest: true,     // jede Karte kommt vor dem Test noch einmal dran
};

export function newSrs() {
  return { state: 'new', due: 0, ivl: 0, ease: DEFAULTS.startEase, reps: 0, lapses: 0, step: 0, last: 0 };
}

function clampIvl(ivl, now, S) {
  ivl = Math.min(Math.max(1, Math.round(ivl)), S.maxIvl);
  const test = parseDate(S.testDate);
  if (S.capBeforeTest && test) {
    const today = dayStart(now);
    const lastDay = addDays(dayStart(test), -2);
    if (today < lastDay && addDays(today, ivl) > lastDay) ivl = Math.max(1, daysBetween(today, lastDay));
  }
  return ivl;
}

function fuzz(ivl, rand) {
  if (ivl < 2.5) return Math.round(ivl);
  const r = Math.max(1, Math.round(ivl * 0.05));
  return Math.round(ivl) + Math.floor(rand() * (2 * r + 1)) - r;
}

export function schedule(prev, rating, now, S, rand = Math.random) {
  S = { ...DEFAULTS, ...S };
  const c = { ...prev, reps: prev.reps + 1, last: now };
  const steps = S.learnSteps.length ? S.learnSteps : [1];
  const rsteps = S.relearnSteps.length ? S.relearnSteps : [10];
  const inMin = m => now + m * MIN;
  const today = dayStart(now);
  const toReview = ivl => {
    c.state = 'review'; c.step = 0;
    c.ivl = clampIvl(ivl, now, S);
    c.due = addDays(today, c.ivl);
  };

  if (prev.state === 'new' || prev.state === 'learning') {
    if (prev.state === 'new') c.ease = S.startEase;
    const step = prev.state === 'new' ? 0 : Math.min(prev.step, steps.length - 1);
    if (rating === 1) { c.state = 'learning'; c.step = 0; c.due = inMin(steps[0]); }
    else if (rating === 2) {
      c.state = 'learning'; c.step = step;
      const m = step === 0 ? (steps.length > 1 ? (steps[0] + steps[1]) / 2 : steps[0] * 1.5) : steps[step];
      c.due = inMin(m);
    }
    else if (rating === 3) {
      if (step + 1 >= steps.length) toReview(S.gradIvl);
      else { c.state = 'learning'; c.step = step + 1; c.due = inMin(steps[step + 1]); }
    }
    else toReview(S.easyIvl);
  } else if (prev.state === 'review') {
    const ivl = Math.max(1, prev.ivl);
    const delay = Math.max(0, Math.round((today - dayStart(prev.due)) / DAY));
    if (rating === 1) {
      c.lapses = prev.lapses + 1;
      c.ease = Math.max(1.3, prev.ease - 0.2);
      c.state = 'relearning'; c.step = 0;
      c.ivl = Math.max(1, Math.round(ivl * S.lapseFactor));
      c.due = inMin(rsteps[0]);
    } else {
      const hard = Math.max(ivl + 1, ivl * S.hardFactor);
      const good = Math.max(hard + 1, (ivl + delay / 2) * prev.ease);
      const easy = Math.max(good + 1, (ivl + delay) * prev.ease * S.easyBonus);
      if (rating === 2) { c.ease = Math.max(1.3, prev.ease - 0.15); toReview(fuzz(hard, rand)); }
      else if (rating === 3) toReview(fuzz(good, rand));
      else { c.ease = prev.ease + 0.15; toReview(fuzz(easy, rand)); }
    }
  } else { // relearning
    const step = Math.min(prev.step, rsteps.length - 1);
    if (rating === 1) { c.step = 0; c.due = inMin(rsteps[0]); }
    else if (rating === 2) { c.step = step; c.due = inMin(rsteps[step] * 1.5); }
    else if (rating === 3) {
      if (step + 1 >= rsteps.length) toReview(prev.ivl || 1);
      else { c.step = step + 1; c.due = inMin(rsteps[step + 1]); }
    }
    else toReview((prev.ivl || 1) + 1);
  }
  return c;
}

export function fmtIvl(srs, now) {
  if (srs.state === 'review') return fmtDays(srs.ivl);
  const m = Math.max(0, Math.round((srs.due - now) / MIN));
  if (m < 1) return '<1 Min';
  if (m < 60) return `${m} Min`;
  return `${Math.round(m / 60)} Std`;
}
export function fmtDays(d) {
  if (d < 30) return `${d} T`;
  return `${(d / 30).toFixed(1).replace('.', ',')} Mon`;
}

export function previews(srs, now, S) {
  return [1, 2, 3, 4].map(r => fmtIvl(schedule(srs, r, now, S, () => 0.5), now));
}

// Reifegrad für die Statistik
export function maturity(srs) {
  if (srs.state === 'new') return 'neu';
  if (srs.state !== 'review') return 'lernend';
  return srs.ivl >= 21 ? 'sicher' : 'jung';
}
