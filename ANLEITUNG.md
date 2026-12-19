# A-Kartei einrichten (Sonntag, ca. 45 Minuten)

Die App ist fertig gebaut und getestet. Damit sie auf iPhone und Tablet läuft und sich abgleicht, fehlen noch drei Dinge:
GitHub (macht die App erreichbar), Supabase (Sync) und die Installation auf beiden Geräten.
Alles ist kostenlos, du brauchst keine Kreditkarte.

## 1. GitHub-Account (10 min)

1. Auf **github.com** auf „Sign up“ tippen und einen kostenlosen Account anlegen. E-Mail bestätigen.
   Tipp: Der Benutzername steht später in der Adresse deiner App (`deinname.github.io/a-kartei`).
2. GitHub mit Claude verbinden: **claude.ai/connect-github** öffnen und den Schritten folgen.
3. Danach in dieser Session schreiben: „GitHub ist verbunden“. Ich lege dann das Repository an,
   lade die App hoch und schalte GitHub Pages ein. Dafür musst du nur noch einmal etwas bestätigen.

## 2. Supabase für den Sync (15 min)

1. **supabase.com** öffnen, „Start your project“, mit GitHub anmelden.
2. „New project“: Name `a-kartei`, ein Datenbank-Passwort generieren lassen (musst du dir nicht merken),
   Region **Central EU (Frankfurt)**, Plan **Free**. Warten, bis das Projekt fertig ist (1 bis 2 Minuten).
3. Links auf **SQL Editor**, dann „New query“. Den kompletten Inhalt der Datei `supabase/setup.sql`
   einfügen und auf **Run** tippen. Es sollte „Success“ erscheinen.
4. Links auf **Authentication → Users → Add user → Create new user**: deine E-Mail und ein Passwort eintragen,
   **Auto Confirm User** anhaken, speichern. Mit diesen Daten meldest du dich später in der App an.
5. Unter **Authentication → Sign In / Providers** die Option **Allow new users to sign up** ausschalten.
   So kann sich niemand Fremdes in deinem Projekt registrieren.
6. Oben auf **Connect** (oder Project Settings → API Keys) tippen und zwei Werte kopieren:
   - **Project URL** (sieht aus wie `https://abcdefgh.supabase.co`)
   - **Publishable key** (beginnt mit `sb_publishable_`) oder, falls nur der angezeigt wird, den **anon public key**

   Diese beiden Werte darfst du mir schicken, sie sind dafür gedacht, öffentlich in einer App zu stehen.
   **Niemals** den „secret“- oder „service_role“-Key weitergeben.

## 3. App installieren (5 min)

**iPhone:** Die App-Adresse in **Safari** öffnen (nicht Chrome), unten auf das Teilen-Symbol tippen,
„Zum Home-Bildschirm“ wählen, „Hinzufügen“. Ab jetzt die App nur noch über das Gehirn-Symbol öffnen.

**Samsung-Tablet:** Die Adresse in **Chrome** öffnen, oben rechts auf ⋮, dann „App installieren“
(oder „Zum Startbildschirm hinzufügen“).

Auf beiden Geräten: Zahnrad oben rechts → Sync → mit E-Mail und Passwort aus Schritt 2.4 anmelden.

## 4. Kurztest (5 min)

1. Auf dem iPhone eine Testkarte anlegen.
2. Auf dem Tablet unter Einstellungen „Jetzt synchronisieren“ tippen. Die Karte sollte erscheinen.
3. Flugmodus am iPhone an, App öffnen: Sie muss trotzdem laufen.
4. Testkarte wieder löschen.

## 5. Zwei Wecker stellen

Push-Mitteilungen kann eine Web-App auf dem iPhone nicht zuverlässig senden. Stell dir deshalb in der Uhr-App
einen Wecker für **13:05** (Mo bis Sa, Karteikarten laut Plan) und optional einen am Abend für die 10 Minuten.

---

## Karten von Claude erstellen lassen

In einem Chat mit Claude zum Beispiel schreiben:

> Erstelle mir Karteikarten zu Kapitel „3.2 Zellatmung“ aus meinem TMSnat-Biologiebuch.
> Maximal 5 Karten, nur prüfungsrelevante Fakten. Format: eine Karte pro Zeile,
> `Bio | 3.2 Zellatmung | Frage | Antwort`. Formeln in `$...$`, Chemie als `$\ce{...}$`.

Die Zeilen kopieren und in der App unter Einstellungen → „Karten importieren“ einfügen.
Ehrlicher Hinweis: Karten, die du selbst formulierst, behältst du meistens besser. Nutze den Import
für Fleißarbeit wie Listen und Formeln, nicht als Ersatz fürs eigene Durcharbeiten.

## Gut zu wissen

- **Alles funktioniert offline.** Änderungen werden gesendet, sobald wieder Internet da ist (grüner Punkt oben = synchron).
- **Supabase pausiert kostenlose Projekte nach etwa 7 Tagen ohne Nutzung.** Wenn du täglich lernst, passiert das nicht.
  Falls doch: auf supabase.com einloggen und das Projekt mit „Restore“ wieder starten. Deine Daten bleiben erhalten.
- **Backup:** Einstellungen → „Backup speichern“ erzeugt eine Datei mit allem. Einmal pro Woche schadet nicht.
- **Tastatur (Tablet mit Tastatur):** Leertaste = Antwort zeigen, 1 bis 4 = bewerten, Strg+Z = rückgängig.
