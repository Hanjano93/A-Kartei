// Tagesplan nach dem PDF "Endplan-TMSnat" (Masterplan G2 optimiert, Stand 19.12.2026, gültig ab 21.12.2026),
// abgeglichen mit dem Doc "TMSnat Lernplan bis Mai 2027", dem Widget "Mein Lerntag"
// und den Seiten "Mein Lerntag in der Bib" und "Meine Tagesübersicht" (alle Stand 19.12.2026).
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
  '2027-05-01': 'Kurze Generalprobe aus den Reserve-Sets',
};
const MEILENSTEINE = [
  ['2027-01-11', '2027-01-17', 'Offizielle Anmeldefrist auf tms-info.org prüfen und eintragen; prüfen, bis wann der E-Learning-Zugang läuft'],
  ['2027-01-25', '2027-01-30', 'Bis 30.1.: Biologie bis etwa S. 160, Chemie bis etwa S. 60, Physik bis etwa S. 30, Mathe bis etwa S. 40'],
  ['2027-02-01', '2027-02-28', 'Anmeldung zum TMSnat (100 €, harte Frist) nicht verpassen'],
  ['2027-03-08', '2027-03-13', 'Bis 13.3.: Chemie, Physik und Mathe durch, Biologie bis etwa S. 300 (fertig bis ca. 20.3., dann Abschlusstests)'],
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
  6: { typ: 'drill', drill: 'Speed-Drill Diagramme', nw: 'Biologie', ut: 'wechsel', b4: 'Fehleranalyse der Woche', training: 'L-Sit, Sprints' },
};

const SCHLAF_AB = '2027-04-19';
const dm = k => `${+k.slice(8, 10)}.${+k.slice(5, 7)}.`;

const TAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

function utDetail(k) {
  const klein = 'Kleineres Set: 2,5 min pro Aufgabe rechnen und mit dem nächsten Set auffüllen';
  return k < '2027-02-01'
    ? `Halbset: 10 Aufgaben in 25 min, Rest der Zeit gründlich auswerten. Quelle: kurze und mittlere E-Learning-Übungen, dann Übungsbuch. ${klein}`
    : `Volles Set: 20 Aufgaben in 50 min, dann 10 min auswerten. Quelle: originale E-Learning-Übungen, die letzten 2 Sets bleiben Reserve. ${klein}`;
}

export function planFor(date, settings = {}) {
  const k = ymd(date);
  const wd = date.getDay();
  const test = settings.testDate || '2027-05-08';
  const lecture = settings.lectureStart || '2027-04-12';
  const res = { key: k, tag: TAGE[wd], titel: '', blocks: [], hinweise: [], training: '' };

  for (const [a, b, t] of MEILENSTEINE) if (inRange(k, a, b)) res.hinweise.push(t);
  // Simulationstag wie Testtag: am Abend davor früh ins Bett, morgens 7:30 aufstehen
  const morgen = ymd(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12));
  if (SIMULATIONEN[morgen] && morgen !== '2027-05-01' && morgen < SCHLAF_AB) res.hinweise.push('Morgen ist Simulation: heute spätestens 23 Uhr ins Bett, morgen 7:30 aufstehen.');
  if (k < FERIEN[0]) res.hinweise.push('Der Masterplan G2 überarbeitet 2.0 gilt ab Montag, 21.12.');
  if (k > SCHLAF_AB && k < '2027-05-03') res.hinweise.push('Schlaf: 23 Uhr ins Bett, 7 Uhr aufstehen.');

  if (k === test) { res.titel = 'TMSnat – heute ist Testtag. Viel Erfolg!'; return res; }
  if (k > test) { res.titel = 'Test geschafft. Jetzt das Ergebnis abwarten.'; return res; }

  const tapering = k >= '2027-05-03';
  if (SIMULATIONEN[k]) {
    const kurz = k === '2027-05-01';
    res.titel = 'Simulationstag';
    res.blocks = kurz
      ? [{ von: '', bis: '', was: SIMULATIONEN[k], info: 'Ca. 2,5 bis 3 h aus den Reserve-Sets, zu Hause. Danach Tapering' }]
      : [{ von: k > SCHLAF_AB ? '07:00' : '07:30', bis: '', was: 'Aufstehen, frühstücken wie am Testtag', info: 'Am Abend davor spätestens 23 Uhr ins Bett' },
        { von: '09:00', bis: '15:00', was: SIMULATIONEN[k], info: 'Zu Hause wie am Testtag. Die Auswertung kommt in den Joker-Block der Folgewoche' }];
    res.hinweise.push('Simulationen ersetzen alle Blöcke. Ergebnis unter Statistik notieren.');
    return res;
  }

  if (tapering) {
    res.titel = 'Letzte Tage vor dem Test';
    res.blocks = [
      { von: '', bis: '', was: 'Locker üben, 20 bis 30 min', info: 'Fakten, Reserve-Aufgaben, fällige Karten' },
      { von: '', bis: '', was: 'Viel Schlaf', info: '23 Uhr bis 7 Uhr' },
    ];
    res.hinweise.push('Kein schweres Training 2 Tage vor dem Test.');
    return res;
  }

  if (wd === 0) {
    res.titel = 'Sonntag ist frei';
    res.blocks = [
      { von: '', bis: '', was: 'Karteikarten, ca. 10 min', info: 'Kurz zu Hause, damit sich Montag nichts stapelt', karten: true },
      { von: '', bis: '', was: 'Wochenrückblick', info: 'Optional, 30 min: Tageszettel der Woche überfliegen' },
    ];
    res.training = 'Dehnen, Sauna';
    return res;
  }

  if (k >= lecture) {
    res.titel = 'Vorlesungszeit: 1 Stunde TMSnat';
    res.blocks = [
      { von: '', bis: '', was: 'Fakten einprägen', info: '6 min' },
      { von: '', bis: '', was: 'Untertest', info: '16 Aufgaben in 40 min, in einer Lücke im Stundenplan' },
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
  // Sobald das Chemiebuch durch ist (ca. Mitte Februar): Donnerstag Physik, Montag Chemie wiederholen
  const chemieDurch = !!settings.chemieDurch && !ferien;
  if (chemieDurch && wd === 4) w.nw = 'Physik';
  if (!chemieDurch && !endphase && k >= '2027-02-08' && (wd === 1 || wd === 4)) {
    res.hinweise.push('Chemiebuch durch? Dann ist donnerstags ab jetzt Physik. Unter Einstellungen → Lernplan umstellen.');
  }
  if (w.ut === 'wechsel') {
    const base = new Date(2027, 0, 2, 12).getTime();
    const weeks = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime() - base) / (7 * 864e5));
    w.ut = WECHSEL[((weeks % 3) + 3) % 3];
  }
  let nwInfo = '';
  if (wd === 4 && chemieDurch && !endphase) nwInfo = 'Weiter, wo Mittwoch aufgehört hat. Ab 12:55 Karten schreiben';
  if (wd === 1 && chemieDurch && !endphase) { w.nw = 'Chemie wiederholen'; nwInfo = 'Schwache Kapitel wiederholen, E-Learning-Fragen kreuzen. Ab 12:55 Karten schreiben'; }
  if (endphase) {
    if (wd === 6) { w.nw = 'NW-Teilsimulation'; nwInfo = '40 Fragen in 60 min, dann 10 min auswerten'; }
    // Bis ca. 20.3. Di und Fr noch Biologie bis zum Buchende, dann Abschlusstests
    else if ((wd === 2 || wd === 5) && k <= '2027-03-20') { w.nw = 'Biologie'; nwInfo = 'Buch zu Ende lesen (bis ca. 20.3.), dann Abschlusstests. Ab 11:45 Karten schreiben'; }
    else w.nw = 'Schwächstes NW-Fach';
    if ([2, 3, 4].includes(wd)) w.b4 = 'Schwächste Untertests';
  }
  // Freitag nach einem Simulations-Samstag: Joker = Simulation auswerten
  const simVorher = ymd(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 6, 12));
  if (wd === 5 && SIMULATIONEN[simVorher]) w.b4 = `Joker: Simulation vom ${dm(simVorher)} auswerten`;
  const kreuzen = k >= '2027-02-01' && [2, 3, 4].includes(wd) && !endphase ? 'Letzte 15 min: NW-Kreuzen auf Zeit (10 in 15 min)' : '';
  const b4Info = w.b4.startsWith('Arithmetik') ? '13:35 Set, 14:00 auswerten, 14:10 Kopfrechnen. Vor jedem Kreuz Einheit und Größenordnung prüfen'
    : w.b4.startsWith('Joker: schwächster') ? 'Quant, Diagramme oder Med.-nat. im Wechsel, nach jeder Simulation neu festlegen. ' + (k < '2027-02-01' ? 'Halbset: 10 in 25 min, dann 25 min auswerten' : 'Volles Set: 20 in 50 min, Auswertung morgen')
    : w.b4.startsWith('Fehleranalyse') ? (k >= '2027-02-01' ? 'Zuerst den Joker von gestern auswerten. ' : '') + 'Fehler nach Ursache zählen, Fokus und Joker für nächste Woche festlegen'
    : kreuzen;

  res.titel = FEIERTAGE[k] ? `${FEIERTAGE[k]}: voller Plan zu Hause` : (ferien ? 'Ferien: voller Plan' : 'Lerntag');
  res.training = w.training;
  const B = (von, bis, was, info = '', extra = {}) => ({ von, bis, was, info, ...extra });
  const karten = B('13:05', '13:25', 'Karteikarten + 3 alte Fehler', 'Fällige Karten, ab 13:20 drei alte Fehler neu lösen', { karten: true });
  const ende = [
    karten,
    B('13:25', '13:35', 'Pause mit Snack'),
    B('13:35', '14:25', `Block 4: ${w.b4}`, b4Info),
    B('14:25', '14:35', 'Tageszettel'),
  ];

  if (w.typ === 'sandwich') {
    res.blocks = [
      B('10:20', '10:30', 'Start-Ritual'),
      B('10:30', '10:36', 'Fakten einprägen', '6 min'),
      B('10:36', '11:26', 'Textverständnis', '50 min'),
      B('11:26', '11:33', 'Fakten abfragen', '20 Fragen in 7 min, ohne Hilfe'),
      B('11:33', '11:45', 'Auswerten'),
      B('11:45', '11:55', 'Pause'),
      B('11:55', '13:05', w.nw, nwInfo || 'Ab 12:55 Karten schreiben'),
      ...ende,
    ];
  } else if (w.typ === 'mitte') {
    res.blocks = [
      B('10:20', '10:30', 'Start-Ritual'),
      B('10:30', '10:40', 'Fakten einprägen', '6 min, dann Buch weg und NW aufschlagen'),
      B('10:40', '11:45', w.nw, (nwInfo || 'Störphase, ab 11:35 Karten schreiben')),
      B('11:45', '11:55', 'Fakten abfragen und auswerten', '20 Fragen in 7 min, dann verlorene Stationen markieren'),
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
