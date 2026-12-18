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
- **Zugriff:** `supabase/setup.sql`, Row Level Security, jedes Konto sieht nur eigene Zeilen. Der Publishable Key ist
  öffentlich. Ein Secret Key darf nie in den Code.
- **Anmeldung:** E-Mail + Passwort. Login-Links würden auf iOS in Safari statt in der installierten App öffnen.
  Konten legt der Athlet im Dashboard an, öffentliche Registrierung ist abgeschaltet.

## Einrichtung

1. Projekt in einer EU-Region anlegen (das bestehende liegt in West EU, Irland, `eu-west-1`).
2. `supabase/setup.sql` im SQL Editor ausführen.
3. Authentication → Sign In / Providers: „Allow new users to sign up“ ausschalten.
4. Authentication → Users: Konto mit E-Mail und Passwort anlegen (automatisch bestätigt).
5. Projekt-URL und Publishable Key in `src/services/sync/config.ts` eintragen.

Tests: `tests/unit/sync.test.ts` und `tests/e2e/sync.spec.ts` nutzen `tests/syncBackend.mjs` (echtes SQL in PGlite).
