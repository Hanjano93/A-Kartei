# A-Kartei

Karteikarten-App für die TMSnat-Vorbereitung. Läuft als installierbare Web-App (PWA) auf iPhone, Android-Tablet und im Browser, komplett offline, mit optionalem Sync über Supabase.

## Funktionen

- Wiederholung nach dem Anki-Prinzip (Nochmal / Schwer / Gut / Leicht, Lernschritte 1 und 10 min)
- Jede Karte kommt vor dem Testtag noch einmal dran
- Karten mit Formeln (KaTeX, Chemie über mhchem), Fotos und Bildern mit abgedeckten Stellen
- Fehlerheft mit Ursache, täglich 3 alte Fehler, Wochenauswertung
- Tagesplan nach dem Masterplan G2 überarbeitet 2.0, Countdown bis zum Test
- Statistik pro Fach, Prognose, Simulationsergebnisse
- Import aus Text (z. B. von Claude erstellte Karten), Backup als JSON

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html`, `css/app.css` | Oberfläche |
| `js/app.js` | Router, Heute-Seite, Lernmodus |
| `js/cards.js` | Karten anlegen und bearbeiten, Liste, Bilder abdecken |
| `js/more.js` | Fehlerheft, Statistik, Einstellungen, Import/Export |
| `js/srs.js` | Wiederholungs-Algorithmus |
| `js/plan.js` | Tagesplan (hier anpassen, wenn sich der Lernplan ändert) |
| `js/store.js`, `js/db.js` | Daten im Speicher und in IndexedDB |
| `js/sync.js`, `config.js`, `supabase/setup.sql` | Sync |
| `sw.js` | Offline-Cache, erzeugt mit `node tools/build-sw.mjs` |

Kein Build-Schritt nötig. Nach jeder Änderung an Dateien `node tools/build-sw.mjs` ausführen, damit die installierte App das Update bekommt.

Lokal testen: `python3 -m http.server 8765` und `http://localhost:8765` öffnen.

Einrichtung Schritt für Schritt: siehe `ANLEITUNG.md`.
