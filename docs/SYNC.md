# Geräteabgleich

Freiwillig. Ohne Anmeldung verlässt nichts das Gerät. Die App arbeitet immer mit der lokalen Datenbank,
der Abgleich (`src/services/sync/`) tauscht nur Unterschiede aus.

- **Unterschiede** findet `engine.ts` durch Vergleich mit `syncState` (Hash je Datensatz). Schreibwege müssen nichts
  über den Abgleich wissen. Fehlt ein bereits abgeglichener Datensatz lokal, gilt er als gelöscht. Wer Tabellen
  komplett leert, muss deshalb auch `syncState` und `syncMeta` leeren.
- **Konflikt:** Pro Datensatz gewinnt die spätere Änderung. Die Einstellungen sind ein einziger Datensatz.
  Design und Backup-Datum bleiben pro Gerät.
- **Auslöser:** Start, Änderung (3 s), wieder online, App im Vordergrund, jede Minute.
- **Anhalten** statt raten: anderes Profil, gelöschte Cloud-Kopie, Daten einer neueren App-Version.
- **Zugriff:** `supabase/setup.sql`, Row Level Security, jedes Konto sieht nur eigene Zeilen, ein freigeschalteter Trainer auch die seines Athleten. Der Publishable Key ist
  öffentlich. Ein Secret Key darf nie in den Code.
- **Anmeldung:** E-Mail + Passwort. Login-Links würden auf iOS in Safari statt in der installierten App öffnen.
  Konten legt der Athlet im Dashboard an, öffentliche Registrierung ist abgeschaltet.

## Trainerzugang

- `sync_members` verbindet Athlet und Trainer. Eintragen und entfernen kann nur der Athlet (Karte „Trainerzugang“ unter `/daten`).
- Der Trainer liest alles. Schreiben darf er `plans`, `competitions`, `coachNotes`, dazu `exercises` (ohne Löschen) und von
  `settings` nur Techniken und Kugelgewichte (braucht der Plan-Import). `sync_push` prüft das auf dem Server.
- Ein Konto mit eigenen Trainingsdaten kann kein Trainer werden. Den Zugang deshalb in einem anderen Browser testen.
- Abmelden oder Ende des Zugangs entfernt die Kopie auf dem Trainergerät, sobald es online ist.

Einrichten: `setup.sql` erneut ausführen (Daten bleiben) → Konto unter Authentication → Users anlegen → E-Mail in der App freischalten.

## Einrichtung

1. Projekt in einer EU-Region anlegen (das bestehende liegt in West EU, Irland, `eu-west-1`).
2. `supabase/setup.sql` im SQL Editor ausführen.
3. Authentication → Sign In / Providers: „Allow new users to sign up“ ausschalten.
4. Authentication → Users: Konto mit E-Mail und Passwort anlegen (automatisch bestätigt).
5. Projekt-URL und Publishable Key in `src/services/sync/config.ts` eintragen.

Tests: `tests/unit/sync.test.ts` und `tests/e2e/sync.spec.ts` nutzen `tests/syncBackend.mjs` (echtes SQL in PGlite).

## Schlaf und Kurz-Check

Seit 0.7.0 blendet `setup.sql` diese Tabelle für Trainer aus. Bestehende Projekte müssen die Datei einmal neu ausführen. Daten bleiben erhalten.
