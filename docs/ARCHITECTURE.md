# Architektur

## Überblick

```
React-UI (features/*, components/*)
   │  liest: useAppData()  ── Live-Queries (dexie-react-hooks) auf alle Phase-1-Tabellen
   │  schreibt: database/repositories.ts  ── validiert mit Zod (database/schemas.ts)
   ▼
Dexie / IndexedDB  ── Datenbank "ringbuch" (echt) oder "ringbuch-demo" (Demo)
   ▲
analytics/*  ── reine Funktionen, keine I/O, vollständig unit-getestet
services/*   ── Backup/Restore, CSV-Export, Demo-Daten
```

- **Local-first:** Kein Backend. Alle Daten in IndexedDB. Service Worker (Workbox, `generateSW`)
  cached alle Assets für den Offline-Betrieb; Updates erscheinen als Hinweis „Neue Version verfügbar“.
- **Routing:** `HashRouter` – funktioniert auf jedem statischen Hosting ohne Server-Rewrite und offline.
- **Datenmengen:** Phase 1 lädt Einheiten und Stöße vollständig in den Speicher (Live-Query).
  Mehrere Jahre (≈ 50 000 Stöße) sind unkritisch. Ab Kraft-/Wiederholungsdaten (Phase 2)
  werden Abfragen pro Zeitraum/Index geladen.

## Datenmodell (Schema v7)

Schema v7 (0.7.0): `checkIns` (Schlaf und Kurz-Check, Id aus dem Datum) bekommt eine Oberfläche, Einheiten haben optional `wentWell`/`wentBadly`.
`checkIns` ist privat: Die Server-Regel `trainer_reads_records` gibt sie Trainern nicht, und die App überträgt sie erst,
wenn `sync_context` sie unter `private` meldet (neues `setup.sql`). Vorher bleiben sie auf dem Gerät.
Apple Health: Web-Apps haben keinen Zugriff. Ein eigener Kurzbefehl kopiert die Messungen, `parseHealthSleep` liest die Zwischenablage.
„Neu anfangen“ (`startOver`) leert alles außer Profil, Einstellungen, Übungen und Saisons, der Abgleich überträgt die Löschungen.


Schema v6 (0.6.0) ergänzt `sprintSessions` (Läufe eingebettet, Planziel als Kopie). Planziele liest `parseSprintPlan` aus dem
Text der Notizblöcke („1080 · 2x3x20m + 10kg“, optional „Ziel 3,80 s“).
Bild der 1080-Auswertung: `src/services/sprintPhoto/` mit Tesseract.js, selbst gehostet, läuft nur auf dem Gerät. Ablauf: Kopfzeile
finden → Tabelle entzerren → mehrere Durchgänge und jede Zelle einzeln → Abstimmung. Uneindeutiges wird zum Prüfen markiert.
Die ~7 MB werden erst bei der ersten Nutzung geladen und danach vom Service Worker behalten.

Schema v5 (0.5.0) ergänzt `coachNotes` (Notiz zu Woche und/oder Übung, `deload`, `loadPct`) und nutzt `competitions`.
Schreibzugriffe: `src/database/coaching.ts`. `useAppData().trainer` schaltet die Oberfläche auf Ansicht.
Schema v4 (0.4.0) ergänzt `syncState` und `syncMeta`.

Schema v3 (0.3.0) ergänzt `jumpTests` (eine Sprungart an einem Testtag, Versuche eingebettet) und optionale Felder ohne
Datenmigration: `StrengthSet.repVelocitiesMps`, `TrainingSession.withDistance` (fehlt = true), `repsText`/`note` an
Plan- und Einheitenpositionen. Gültige Stöße dürfen seitdem `distanceCm = null` haben („nur gezählt“).
Importe: `src/services/jumpPdf.ts` (Bericht), `src/services/xlsx.ts` + `specialPlan.ts` (Rotationsplan), beide ohne neue Abhängigkeit.


Schema v2 (Phase 2) ergänzt die Tabellen `plans` (Wochenvorlage mit eingebetteten Tagen/Blöcken/Positionen)
und `strengthSessions` (Krafteinheit mit kopierten Planzielen in `items`). `exercises` und `strengthSets`
waren in v1 reserviert und werden jetzt genutzt (`Exercise.archived`, `StrengthSet.velocityLossPct` neu).
`TrainingSession.planRef` (optional) verknüpft eine Stoßeinheit mit einem Plantag. Schreibzugriffe für
Phase 2 liegen in `src/database/strength.ts`, Plandatei in `src/services/planFile.ts`,
Berechnungen in `src/analytics/strength.ts`.

### Schema v1

Typen: `src/types/entities.ts`. Validierung: `src/database/schemas.ts`. Indizes: `src/database/db.ts`.

| Tabelle | Zweck | Status |
|---|---|---|
| `settings` (id `app`) | Einstellungen, Listen (Gewichte, Techniken, Trainingsarten, Tags), letztes Backup | Phase 1 |
| `athletes` | Athletenprofil | Phase 1 |
| `seasons` | Saisonzeiträume, optional Höhepunkt | Phase 1 |
| `sessions` | Trainingseinheit (Datum, Typ, Ort, Dauer, RPE, Qualität, Schwerpunkte, Status) | Phase 1 |
| `throws` | Einzelner Versuch (Weite cm, Gewicht g, Technik, Status, Grund, Gefühl, Tags, Video) | Phase 1 |
| `exercises`, `strengthSets`, `strengthReps` | Kraftraum, Satz- und Wiederholungsebene getrennt | Schema reserviert (Phase 2) |
| `importBatches`, `importMappings` | CSV-/Enode-Importe, rückgängig machbar | reserviert (Phase 2) |
| `checkIns`, `complaints` | Recovery, Beschwerden | reserviert (Phase 2) |
| `competitions` | Wettkampfverwaltung | reserviert (Phase 3) |
| `testDefinitions`, `testResults` | Athletik-Tests | reserviert (Phase 3) |
| `media` | Videoreferenzen | reserviert (Phase 3) |
| `trainingBlocks`, `plannedSessions`, `goals` | Planung | reserviert (Phase 5) |
| `savedAnalyses` | Gespeicherte Analyseansichten | reserviert (Phase 4) |

Wichtige Entscheidungen:

1. **Ganzzahlige Basiseinheiten** (cm, g): keine Gleitkommafehler bei Vergleichen/PB.
2. **`localDate` + ISO-Zeitstempel:** Trainingstag unabhängig von UTC; Zeitzone konfigurierbar.
3. **Denormalisierung am Stoß:** `context` (training/competition), `environment`, `localDate`
   werden von der Einheit kopiert und bei Änderungen der Einheit transaktional nachgezogen
   (`updateSession`). So brauchen Analysen keine Joins.
4. **Wettkampfkontext in Phase 1** = Einheit vom Typ `competition`. In Phase 3 verweist
   `throw.competitionId` auf einen Wettkampf; Wettkampfversuche bleiben im selben Stoß-Modell
   (keine Doppelerfassung).
5. **`athleteId` überall:** spätere Mehrathleten-/Trainerfähigkeit ohne Umbau.
6. **Demo strikt getrennt:** eigene IndexedDB-Datenbank; Umschaltung über `localStorage`
   (nur UI-Flag) + Neuladen.
7. **Doppel-Speicher-Schutz:** UI-Sperre während des Speicherns + Repository lehnt einen identischen
   Versuch innerhalb von 2 s ab (`DuplicateThrowError`).

## Datenflüsse

- **Live-Modus:** Eingabe (Ziffernblock oder Tastatur) → `parseDistance` → `addThrow` (Transaktion:
  Versuchsnummer vergeben, Duplikat prüfen, letzte Auswahl an der Einheit speichern) → Live-Query
  aktualisiert Statistik. Die Einheit bleibt `active`, bis sie abgeschlossen wird → Wiederaufnahme
  nach Absturz/Neuladen ohne Datenverlust.
- **Backup:** `createBackup` liest alle Tabellen in einer Lese-Transaktion → JSON
  `{format, schemaVersion, appVersion, exportedAt, tables}`.
- **Restore:** `analyzeBackup` (JSON-Parse, Format, Version, Zod-Validierung pro Zeile, Duplikate,
  Konflikte) → Vorschau → `restoreBackup` in **einer** Schreib-Transaktion (alles oder nichts).
  Modi: `replace` (leeren + schreiben) oder `merge` (neue ergänzen, bei gleicher ID gewinnt
  neueres `updatedAt`).

## Erweiterungspunkte

- **Sync/Backend (z. B. Supabase):** `repositories.ts` ist die einzige Schreibschicht. Ein Sync-Adapter
  kann dort Änderungen protokollieren (Outbox-Tabelle über neue Schema-Version) und `updatedAt`
  als Konfliktbasis nutzen. Sync muss explizit aktiviert werden.
- **Enode-Import (Phase 2):** generischer CSV-Assistent → `ImportMapping` (gespeicherte
  Spaltenzuordnung) → Adapter-Interface `ImportAdapter { detect(headers), map(row) }`.
  Ein echter Enode-Adapter wird erst mit einer realen Exportdatei geschrieben.
- **i18n:** Labels in `src/i18n`. Für Englisch: Strings aus Komponenten in Wörterbücher verschieben.

## Technische Schulden / bekannte Punkte

- Ein JS-Bundle (~1 MB, ~315 kB gzip) – Code-Splitting pro Route wäre möglich (Recharts lazy laden).
- Viele UI-Texte stehen noch direkt in Komponenten (i18n nur vorbereitet).
- `npm audit` meldet moderate Lücken in `glob`/`minimatch` innerhalb von `workbox-build`
  (nur Build-Zeit, nicht im ausgelieferten Code).
- Oxlint-Warnungen zu Hook-Abhängigkeiten (bewusst, Memo-Schlüssel) – keine Fehler.
