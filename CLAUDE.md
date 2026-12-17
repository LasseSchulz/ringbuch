# CLAUDE.md – Regeln für RINGBUCH

Lies zuerst `PROJECT_STATUS.md` (aktueller Stand, nächste Schritte), dann `docs/ARCHITECTURE.md`
und `docs/ANALYTICS.md`.

## Produktprinzipien (Reihenfolge = Priorität)

1. Eingabegeschwindigkeit (Stoß in 3–5 s, Recovery-Check < 30 s)
2. Datenintegrität und -sicherheit
3. Wissenschaftlich nachvollziehbare Auswertungen
4. Bedienbarkeit · 5. Visualisierung · 6. Offline · 7. Erweiterbarkeit · 8. Wartbarkeit · 9. Performance · 10. Datenschutz

## Technologie

React 19 · TypeScript strict · Vite 8 · Tailwind CSS 4 · Dexie 4 (IndexedDB) · Zod 4 · Recharts 3 ·
lucide-react · vite-plugin-pwa (Workbox) · Vitest · Playwright · Oxlint. Node ≥ 22.12.

Eigene UI-Komponenten in `src/components/ui` (shadcn-Stil, ohne Radix). `cn()` nutzt tailwind-merge.

## Architekturregeln

- UI → `src/database/repositories.ts` (schreibend) bzw. `useAppData()` (lesend). Keine Dexie-Aufrufe
  in Komponenten außer dort, wo es dokumentiert ist (Undo-Wiederherstellung im Live-Modus).
- Alle Berechnungen sind reine Funktionen in `src/analytics/` und haben Unit-Tests.
- Validierung zentral in `src/database/schemas.ts` (Zod). Jede Schreiboperation validiert.
- Schema-Änderungen: neue `this.version(n)` in `db.ts` mit `upgrade()`, alte Versionen nie ändern,
  `SCHEMA_VERSION` erhöhen, Migrations-Test schreiben, Backup-Import älterer Versionen sicherstellen.
- Einheiten: Weiten in **ganzen cm** (`distanceCm`), Gewichte in **g** (`shotWeightG`).
  Trainingstag `localDate` (YYYY-MM-DD, Zeitzone aus Settings, Standard Europe/Berlin),
  Zeitpunkte als ISO-UTC.
- `null` = nicht erfasst. Niemals fehlende Werte als 0 speichern oder anzeigen.
- Jede Entität hat `athleteId` (Mehrathleten/Sync/Trainer vorbereitet).
- Demo-Daten nur in der Datenbank `ringbuch-demo`.
- Strings deutsch; Enum-Labels in `src/i18n/labels.ts`.

## Sportwissenschaftliche Regeln

- Nur `status === 'valid'` mit gemessener Weite zählt für Weitenkennzahlen.
- Wettkampf-PB/SB (Einheiten vom Typ `competition`) und Trainingsbestleistungen nie vermischen.
- Kennzahlen getrennt nach Kugelgewicht und (im Training) Technik.
- Top-3 nur bei ≥ 3 gültigen Stößen; sonst nicht anzeigen bzw. klar beschriften.
- Ausgelassene Versuche zählen nicht als ungültig (nicht in der Gültigkeitsquote).
- Korrelation ≠ Kausalität; kleine Stichproben kennzeichnen; keine Diagnosen, keine Prognosen.
- Keine erfundenen Formate (z. B. Enode) und keine vorgetäuschten Funktionen.

## Qualität

- Vor Abschluss: `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e`.
- Keine funktionslosen Buttons. Zukünftige Module nur als „In Entwicklung“ ohne Link.
- Keine fest codierten Beispielwerte in produktiven Komponenten.
- Nach jeder Phase `PROJECT_STATUS.md` aktualisieren (inkl. tatsächlich ausgeführter Tests).

## Namenskonventionen

- Komponenten `PascalCase.tsx`, Hooks `useX.ts(x)`, reine Module `camelCase.ts`.
- Features unter `src/features/<bereich>/`. Routen deutsch (`/training`, `/eintragen`, `/daten`).
