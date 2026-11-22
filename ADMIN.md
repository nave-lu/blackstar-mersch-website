# Admin-Bereich Black Star Mersch

Wie bei Rondpoint, Krombach und HB Péiteng: **„Login“ ganz unten im Footer** (hinter „created by nave“), danach bearbeitet der Verein die Website direkt auf der Seite, am Computer und am Handy.

## Für den Verein: Was man ändern kann

| Was | Wie |
|---|---|
| **Texte auf jeder Seite** | „✎ Bearbeiten: an“, Text antippen, lostippen, Enter. Menü, Überschriften und Knöpfe gibt es in 4 Sprachen: unter „Mehr → Sprache der Seite“ die Sprache wählen. |
| **Fotos überall** | Foto antippen → *Foto ersetzen* (Galerie oder Kamera), *Ausblenden* oder *Original*. Wird automatisch verkleinert. Gilt überall, wo dasselbe Foto vorkommt. |
| **Trainer, Komitee, Texte der Teams** | direkt auf der Seite antippen |
| **Spielbälle** (Inhalte → Spielbälle) | Heimspiel wählen, Name, Website, Logo. Logo-**Größe** und **Position** im Kreis mit Reglern, Vorschau wie auf der Seite. Ohne Logo steht der Name in der Kugel (wie bei Privatpersonen). |
| **Diashow** oben auf der Startseite | Fotos hinzufügen, ersetzen, Reihenfolge, löschen |
| **News** | neue Artikel (Datum, gelbe Kategorie, Titel, Kurztext, Text, Foto, optional ein Knopf mit Link), bestehende Artikel ein-/ausblenden |
| **Spiele** | Uhrzeit oder Datum eines FLBB-Spiels ändern, Spiel ausblenden, eigene Spiele (z. B. Freundschaftsspiele) hinzufügen. Änderungen bleiben auch nach dem täglichen FLBB-Abgleich. |
| **Trainings** | Zeiten und Halle pro Team und Wochentag; gilt für den Trainingsplan auf der Startseite **und** die Team-Seiten |
| **Erfolge** | die Leiste „Eis Geschicht“: Jahr + Text in 4 Sprachen |
| **Agenda** | Termine mit Titel in 4 Sprachen; vergangene verschwinden von selbst |
| **Sponsoren** | laufende Leiste auf der Startseite und Seite „Sponsoren“: Name, Website, Logo, Reihenfolge, ausblenden |

Leiste unten: **Bearbeiten an/aus · Inhalte · ↶ Rückgängig · Speichern · Mehr** (Kurzanleitung, Seite öffnen, Sprache, Seite zurücksetzen, Abmelden).
Nicht gespeicherte Änderungen bleiben beim Seitenwechsel erhalten. Zum Anklicken von Links „Bearbeiten: aus“.

## Demo (jetzt)

`assets/edit/site.js` → `CONFIG.mode: 'demo'`. Login **blackstar** / Passwort bei Nave (im Code steht nur der SHA-256-Hash). Gespeichert wird nur im Browser der Person (localStorage + IndexedDB für Fotos), andere Besucher sehen nichts davon.

## Live schalten (Nave, einmalig, ca. 20 Minuten)

Die Website bleibt auf GitHub Pages. Ein kleiner Cloudflare-Worker (`worker/`) prüft die Anmeldung und schreibt beim Speichern **einen Commit** ins Repository:
`assets/edit/content.js` (alle Änderungen) + neue Fotos unter `assets/uploads/`. GitHub Pages zeigt den neuen Stand nach etwa 1–2 Minuten; bis dahin sieht die Person, die gespeichert hat, ihren Stand schon. Jede Speicherung steht im Git-Verlauf und lässt sich zurückholen.

1. **GitHub-Schlüssel:** GitHub → Settings → Developer settings → Fine-grained tokens → nur Repository `nave-lu/blackstar-mersch-website`, Berechtigung **Contents: Read and write**. Ablaufdatum im Kalender eintragen.
2. **Worker veröffentlichen** (im Ordner `worker/`, einmal `npx wrangler login`):
   ```bash
   cd worker
   npx wrangler deploy
   npx wrangler secret put GITHUB_TOKEN      # Schlüssel aus Schritt 1
   npx wrangler secret put SESSION_SECRET    # z. B. Ausgabe von: openssl rand -base64 48
   ```
3. **Konten anlegen** (ein Konto pro Person, Passwort mindestens 12 Zeichen):
   ```bash
   node scripts/admin-user.mjs comite
   node scripts/admin-user.mjs nave
   ```
   Die Ausgaben zu einem Objekt zusammenfügen, z. B. `{"comite":"pbkdf2$…","nave":"pbkdf2$…"}`, und setzen:
   ```bash
   cd worker && npx wrangler secret put ADMIN_USERS
   ```
   Konto löschen = aus `ADMIN_USERS` entfernen (gilt sofort, auch für angemeldete Sitzungen).
4. **Website umschalten:** in `assets/edit/site.js` → `mode: 'live'` und `api: 'https://blackstar-admin.<konto>.workers.dev'` (Adresse aus Schritt 2), committen, pushen.
5. **Test:** auf www.blackstar-mersch.lu unten „Login“ → Text ändern → „Speichern“ → „Jetzt veröffentlichen“. Nach kurzer Zeit erscheint ein Commit „Website-Admin: Ännerunge vum …“.

Kosten: Cloudflare Free-Plan reicht (der Worker läuft nur beim Login und Speichern).
Eigene Domain der Website später in `worker/wrangler.jsonc` → `ALLOWED_ORIGINS` ergänzen, sonst blockiert der Browser das Speichern.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `assets/edit/content.js` | veröffentlichter Stand (`window.BSM_PUBLISHED`), schreibt nur der Worker |
| `assets/edit/site.js` | für alle Besucher, klein: wendet den Stand an (Texte, Fotos, Listen), „Login“ im Footer, lädt den Editor nach |
| `assets/edit/defaults.js` | Grundstand der Listen (Diashow, Sponsoren, Erfolge, Agenda, Trainingsplan) |
| `assets/edit/editor.js`, `editor.css` | Editor, lädt erst nach dem Login |
| `assets/ballsponsors.js` | Grundstand der Spielball-Sponsoren |
| `worker/` | Cloudflare-Worker: Login (PBKDF2, signiertes Token), Commit über die GitHub-API |
| `tests/worker.test.mjs` | `node tests/worker.test.mjs` |

Format des Stands: `texts` (je Sprache `lu/fr/de/en` nach `data-i18n`-Schlüssel, `*` für Texte ohne Schlüssel nach Seite und Position), `photos` (Original → neues Foto, `""` = ausgeblendet), `hero`, `sponsors`, `timeline`, `agenda`, `plan`, `ballSponsors`, `news`, `newsHidden`, `gameEdits` (nach FLBB-Spielnummer), `ownGames`.

Hinweis für Entwickler: Texte ohne `data-i18n` werden über ihre Position auf der Seite gefunden. Wer später die HTML-Struktur einer Seite umbaut, prüft danach im Admin, ob geänderte Texte noch an der richtigen Stelle stehen.
