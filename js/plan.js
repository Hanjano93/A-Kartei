// Tagesplan nach dem Doc "TMSnat Lernplan bis Mai 2027" (Masterplan G2).
// Wenn sich der Plan ändert, reicht es, diese Datei anzupassen.

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inRange = (k, a, b) => k >= a && k <= b;

const FERIEN = ['2026-12-21', '2027-01-02'];
const FEIERTAGE = {
  '2026-12-24': 'Heiligabend', '2026-12-25': '1. Weihnachtstag', '2026-12-26': '2. Weihnachtstag',
  '2026-12-31': 'Silvester', '2027-01-01': 'Neujahr', '2027-03-26': 'Karfreitag', '2027-03-29': 'Ostermontag',
};
export const SIMULATIONEN = {
  '2027-01-30': 'Kurze Simulation (E-Learning)',
  '2027-02-27': 'Mittlere Simulation (E-Learning)',
  '2027-03-20': 'Original-Simulation 1 (E-Learning)',
  '2027-04-03': 'Original-Simulation 2 (E-Learning, Ostersamstag)',
  '2027-04-17': 'Original-Simulation 3 (E-Learning)',
  '2027-04-24': 'Generalprobe mit dem Simulationsbuch (auf Papier)',
  '2027-05-01': 'Kurze Generalprobe aus Reserve-Sets (2,5 bis 3 h), danach runterfahren',
};
const MEILENSTEINE = [
  ['2027-01-11', '2027-01-17', 'Offizielle Anmeldefrist auf tms-info.org prüfen und eintragen; prüfen, bis wann der E-Learning-Zugang läuft'],
  ['2027-01-25', '2027-01-30', 'Bis 30.1.: Biologie bis etwa S. 160, Chemie, Physik und Mathe je bis etwa S. 40'],
  ['2027-02-01', '2027-02-28', 'Anmeldung zum TMSnat (100 €, harte Frist) nicht verpassen'],
  ['2027-03-08', '2027-03-13', 'Bis 13.3.: alle Lehrbücher durch, Abschlusstests gemacht'],
  ['2027-04-19', '2027-04-19', 'Ab heute: 23 Uhr schlafen, 7 Uhr aufstehen'],
  ['2027-05-01', '2027-05-07', 'Einladung, Ausweis, Testort und Anfahrt prüfen'],
];

const WECHSEL = ['Quantitative Probleme', 'Diagramme und Tabellen', 'Med.-nat. Grundverständnis'];

const WOCHE = {
  1: { typ: 'sandwich', nw: 'Chemie', ut: 'Textverständnis im Sandwich', b4: 'Arithmetik (16 in 25 min) + 15 min Kopfrechnen', training: 'Supersätze, Nacken' },
  2: { typ: 'drill', drill: 'Speed-Drill Diagramme', nw: 'Biologie', ut: 'Quantitative Probleme', b4: 'Chemie-Aufgaben', training: 'Skills, Zone 2' },
  3: { typ: 'mitte', nw: 'Physik', ut: 'Diagramme und Tabellen', b4: 'Mathematik', training: 'Pullups/Dips, HIIT' },
  4: { typ: 'sandwich', nw: 'Chemie', ut: 'Textverständnis im Sandwich', b4: 'Physik-Aufgaben', training: 'Arme, Beine' },
  5: { typ: 'drill', drill: 'Speed-Drill Quant', nw: 'Biologie', ut: 'Med.-nat. Grundverständnis', b4: 'Joker: schwächster Untertest', training: 'Nacken, Sauna' },
  6: { typ: 'drill', drill: 'Speed-Drill Med.-nat.', nw: 'Biologie', ut: 'wechsel', b4: 'Fehleranalyse der Woche', training: 'L-Sit, Sprints' },
};

const TAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

function utDetail(k) {
  return k < '2027-02-01'
    ? 'Halbset: 10 Aufgaben in 25 min, Rest der Zeit gründlich auswerten'
    : 'Volles Set: 20 Aufgaben in 50 min, dann 10 min auswerten';
}

export function planFor(date, settings = {}) {
  const k = ymd(date);
  const wd = date.getDay();
  const test = settings.testDate || '2027-05-08';
  const lecture = settings.lectureStart || '2027-04-12';
  const res = { key: k, tag: TAGE[wd], titel: '', blocks: [], hinweise: [], training: '' };

  for (const [a, b, t] of MEILENSTEINE) if (inRange(k, a, b)) res.hinweise.push(t);

  if (k === test) { res.titel = 'TMSnat – heute ist Testtag. Viel Erfolg!'; return res; }
  if (k > test) { res.titel = 'Test geschafft. Jetzt das Ergebnis abwarten.'; return res; }

  const tapering = k >= '2027-05-03';
  if (SIMULATIONEN[k]) {
    const kurz = k === '2027-05-01';
    res.titel = 'Simulationstag';
    res.blocks = kurz
      ? [{ von: '10:00', bis: '13:00', was: SIMULATIONEN[k], info: 'Danach bewusst runterfahren' }]
      : [{ von: '09:00', bis: '15:00', was: SIMULATIONEN[k], info: 'Wie der echte Test: 5 h Testzeit plus 1 h Mittagspause. Danach Ergebnis eintragen und den Joker auf den schwächsten Untertest legen' }];
    res.hinweise.push('Simulationen ersetzen alle Blöcke. Ergebnis unter Statistik notieren.');
    return res;
  }

  if (tapering) {
    res.titel = 'Letzte Tage vor dem Test';
    res.blocks = [{ von: '', bis: '', was: '20 bis 30 min locker', info: 'Ein paar Karten, kein neuer Stoff' }];
    res.hinweise.push('Viel Schlaf, kein schweres Training 2 Tage vor dem Test.');
    return res;
  }

  if (wd === 0) {
    res.titel = 'Sonntag ist frei';
    res.blocks = [{ von: '', bis: '', was: 'Frei', info: 'Optional 10 bis 30 min Karten und Wochenrückblick' }];
    res.training = 'Dehnen, Sauna';
    return res;
  }

  if (k >= lecture) {
    res.titel = 'Vorlesungszeit: 1 Stunde TMSnat';
    res.blocks = [
      { von: '', bis: '', was: 'Fakten einprägen', info: '6 min' },
      { von: '', bis: '', was: 'Untertest', info: '40 min, in einer Lücke im Stundenplan' },
      { von: '', bis: '', was: 'Fakten abfragen', info: '7 min' },
      { von: '', bis: '', was: 'Fehlerheft', info: '7 min' },
      { von: '', bis: '', was: 'Karteikarten', info: 'Fällige Karten, z. B. abends', karten: true },
    ];
    res.training = WOCHE[wd].training;
    return res;
  }

  const w = { ...WOCHE[wd] };
  const ferien = inRange(k, FERIEN[0], FERIEN[1]);
  const endphase = k >= '2027-03-15';
  if (ferien && wd !== 1) w.nw = 'Biologie';
  if (w.ut === 'wechsel') {
    const base = new Date(2027, 0, 2, 12).getTime();
    const weeks = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime() - base) / (7 * 864e5));
    w.ut = WECHSEL[((weeks % 3) + 3) % 3];
  }
  let nwInfo = '';
  if (endphase) {
    if (wd === 6) { w.nw = 'NW-Teilsimulation'; nwInfo = '40 Fragen in 60 min'; }
    else w.nw = 'Schwächstes NW-Fach';
    if (![1, 6].includes(wd)) w.b4 = 'Schwächste Untertests';
  }
  const kreuzen = k >= '2027-02-01' && [2, 3, 4].includes(wd) ? ' · letzte 15 min: NW-Kreuzen auf Zeit (10 in 15 min)' : '';

  res.titel = FEIERTAGE[k] ? `${FEIERTAGE[k]}: voller Plan zu Hause` : (ferien ? 'Ferien: voller Plan' : 'Lerntag');
  res.training = w.training;
  const B = (von, bis, was, info = '', extra = {}) => ({ von, bis, was, info, ...extra });
  const karten = B('13:05', '13:25', 'Karteikarten + 3 alte Fehler', 'Fällige Karten wiederholen', { karten: true });
  const ende = [
    karten,
    B('13:25', '13:35', 'Pause mit Snack'),
    B('13:35', '14:25', `Block 4: ${w.b4}`, (w.b4.startsWith('Arithmetik') ? 'Kontrollschritt: Einheit und Größenordnung prüfen' : '') + kreuzen),
    B('14:25', '14:35', 'Tageszettel'),
  ];

  if (w.typ === 'sandwich') {
    res.blocks = [
      B('10:20', '10:30', 'Start-Ritual'),
      B('10:30', '10:36', 'Fakten einprägen', '6 min'),
      B('10:36', '11:26', 'Textverständnis', '50 min'),
      B('11:26', '11:33', 'Fakten abfragen', '7 min'),
      B('11:33', '11:45', 'Auswerten'),
      B('11:45', '11:55', 'Pause'),
      B('11:55', '13:05', w.nw, nwInfo || 'Ab 12:55 Karten schreiben'),
      ...ende,
    ];
  } else if (w.typ === 'mitte') {
    res.blocks = [
      B('10:20', '10:30', 'Start-Ritual'),
      B('10:30', '10:36', 'Fakten einprägen', '6 min'),
      B('10:40', '11:45', w.nw, (nwInfo || 'Störphase, ab 11:35 Karten schreiben')),
      B('11:45', '11:55', 'Fakten abfragen und auswerten'),
      B('11:55', '12:05', 'Pause'),
      B('12:05', '13:05', w.ut, utDetail(k)),
      ...ende,
    ];
    if (ferien) res.hinweise.push('In den Ferien ist Biologie statt Physik die Störphase.');
  } else {
    res.blocks = [
      B('10:20', '10:30', 'Start-Ritual'),
      B('10:30', '10:40', w.drill, '4 Aufgaben in 10 min'),
      B('10:40', '10:45', 'Auswerten'),
      B('10:45', '11:55', w.nw, nwInfo || 'Ab 11:45 Karten schreiben'),
      B('11:55', '12:05', 'Pause'),
      B('12:05', '13:05', w.ut, utDetail(k)),
      ...ende,
    ];
  }
  if (FEIERTAGE[k]) res.hinweise.push('Feiertag: gleicher Plan mit denselben Uhrzeiten, nur zu Hause.');
  return res;
}

// Index des Blocks, der gerade läuft (oder -1)
export function currentBlock(blocks, now = new Date()) {
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return blocks.findIndex(b => b.von && b.bis && hm >= b.von && hm < b.bis);
}
