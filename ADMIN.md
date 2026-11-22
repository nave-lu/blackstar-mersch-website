# Admin-Bereich Black Star Mersch

Wie bei Rondpoint, Krombach und HB Péiteng: **„Login“ ganz unten links im Footer** (neben „© 2026 Black Star Mersch“), danach bearbeitet der Verein die Website direkt auf der Seite, am Computer und am Handy.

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

## Speichern (direkt über GitHub, kein eigener Server)

`assets/edit/site.js` → `CONFIG.mode: 'github'`. Beim Speichern schreibt der Browser **einen Commit** ins Repository `nave-lu/blackstar-mersch-website`:
`assets/edit/content.js` (alle Änderungen) + neue Fotos unter `assets/uploads/`. GitHub Pages zeigt den neuen Stand nach etwa 1–2 Minuten (Browser mit altem Zwischenspeicher bis zu 10 Minuten). Die Person, die gespeichert hat, sieht ihn sofort. Jede Speicherung steht im Git-Verlauf und lässt sich zurückholen.

**Ersteinrichtung (Nave, einmalig, 3 Minuten):**
1. GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate new token. Repository access: nur `nave-lu/blackstar-mersch-website`. Permissions: **Contents → Read and write**. Ablaufdatum im Kalender eintragen.
2. Auf der Website unten links **„Login“** → das Fenster „Admin einrichten“ erscheint (nur solange es noch kein Konto gibt) → Schlüssel, Benutzername (z. B. `comite`) und Passwort (mind. 12 Zeichen) eingeben → „Einrichten“.

Der Schlüssel wird dabei im Browser verschlüsselt und als `assets/edit/accounts.json` ins Repo geschrieben. Er steht nirgends im Klartext: Er ist mit einem Zufallsschlüssel verschlüsselt (AES-GCM), und dieser ist für jedes Konto mit dessen Passwort verschlüsselt (PBKDF2-SHA-256, 600 000 Runden). Deshalb **lange Passwörter** verwenden.

**Danach unter „Mehr → Konten & GitHub-Schlüssel“:** Personen hinzufügen oder entfernen, eigenes Passwort ändern, abgelaufenen GitHub-Schlüssel ersetzen. Passwort vergessen: eine andere Person setzt ein neues Konto an; geht niemand mehr, `assets/edit/accounts.json` löschen und neu einrichten.

**Alternative mit Server (wie Rondpoint):** Cloudflare-Worker in `worker/`, dann liegt der Schlüssel nur beim Worker. Einrichten: `cd worker && npx wrangler deploy`, Secrets `GITHUB_TOKEN`, `SESSION_SECRET`, `ADMIN_USERS` (Konten mit `node scripts/admin-user.mjs <name>`), dann in `site.js` `mode: 'worker'` und `api: 'https://blackstar-admin.<konto>.workers.dev'`. Test: `node tests/worker.test.mjs`.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `assets/edit/content.js` | veröffentlichter Stand (`window.BSM_PUBLISHED`), schreibt nur der Admin |
| `assets/edit/accounts.json` | Konten und verschlüsselter GitHub-Schlüssel (entsteht bei der Ersteinrichtung) |
| `assets/edit/site.js` | für alle Besucher, klein: wendet den Stand an (Texte, Fotos, Listen), „Login“ im Footer, lädt den Editor nach |
| `assets/edit/defaults.js` | Grundstand der Listen (Diashow, Sponsoren, Erfolge, Agenda, Trainingsplan) |
| `assets/edit/editor.js`, `editor.css` | Editor, lädt erst nach dem Login |
| `assets/ballsponsors.js` | Grundstand der Spielball-Sponsoren |
| `worker/` | Alternative mit Cloudflare-Worker: Login (PBKDF2, signiertes Token), Commit über die GitHub-API |
| `tests/worker.test.mjs` | `node tests/worker.test.mjs` |

Format des Stands: `texts` (je Sprache `lu/fr/de/en` nach `data-i18n`-Schlüssel, `*` für Texte ohne Schlüssel nach Seite und Position), `photos` (Original → neues Foto, `""` = ausgeblendet), `hero`, `sponsors`, `timeline`, `agenda`, `plan`, `ballSponsors`, `news`, `newsHidden`, `gameEdits` (nach FLBB-Spielnummer), `ownGames`.

Hinweis für Entwickler: Texte ohne `data-i18n` werden über ihre Position auf der Seite gefunden. Wer später die HTML-Struktur einer Seite umbaut, prüft danach im Admin, ob geänderte Texte noch an der richtigen Stelle stehen.
