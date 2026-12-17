# PROJECT_STATUS

_Stand: 17.12.2026 · Version 0.1.0 · Schema v1_

## Deployment

Live unter <https://lasseschulz.github.io/ringbuch/> (GitHub Pages, Repo `LasseSchulz/ringbuch`, öffentlich).
Geprüft am 17.12.2026 mit Chromium: Seite lädt, Service Worker aktiv, Neuladen offline funktioniert.

## Aktuelle Phase

**Phase 1 – Core Application: abgeschlossen.** Nächste: Phase 2 (Strength & Recovery).

## Fertig und getestet (Phase 1)

- Projektstruktur, Designsystem (Dark + Light, Inter lokal gebündelt, validierte Diagrammpalette)
- Responsive Navigation: einklappbare Sidebar + Header (Datum, Saison, Eintragen, Offline-, Backup-Status)
  am Desktop; Bottom-Navigation mit zentralem Eintragen-Button am Handy
- Onboarding (Profil, Saison, Kugelgewichte, Wettkampfgewicht, Techniken) und optionaler Demo-Modus
  (separate Datenbank, ~5 Monate synthetische Daten)
- IndexedDB-Datenbank (Dexie), versioniertes Schema, Zod-Validierung, Repositories, Transaktionen
- **Live Training Mode:** großer Ziffernblock + Tastatur (Komma/Punkt, Enter = gültig, Shift+Enter =
  ungültig), Gewicht/Technik bleiben gesetzt und sind mit einem Tipp wechselbar, „Ungültig“ mit/ohne Weite
  + Schnellauswahl Grund, „Auslassen“ bei Wettkampf-Einheiten, letzten Versuch rückgängig (mit
  Wiederherstellen), jeden Versuch antippen und korrigieren, Doppel-Speicher-Schutz, automatische
  Speicherung, Wiederaufnahme nach Neuladen. Live-Statistik je Gewicht+Technik: Letzter, Bester,
  Top-3 Ø, Ø, gültig/gesamt, Quote, Vergleich mit letzter vergleichbarer Einheit, Versuchsverlauf.
- Einheitenabschluss: Dauer (Vorschlag), RPE, Qualität, Schwerpunkte, Notizen → Zusammenfassung
- Nachtragen vergangener Einheiten (Datum/Uhrzeit)
- Trainingshistorie: Liste nach Monaten, Kalender, Suche, Filter (Art, Gewicht, Technik, Ort, Zeitraum),
  Detailansicht mit Kennzahlen je Gruppe und Versuchsdiagramm, Bearbeiten, Löschen mit Bestätigung,
  Duplizieren, Vergleich von 2–6 Einheiten, CSV-Export einer Einheit
- Dashboard: Wettkampf-PB, Saisonbest (WK), Trainingsbest, letzte Einheit Top-3 mit Delta, Stöße/Woche,
  Belastung/Woche (fehlende RPE gekennzeichnet), Countdown Saisonhöhepunkt, Weitenverlauf (Bester,
  Top-3, Wettkämpfe markiert), Stoßvolumen nach Gewicht, Belastung, Kugelgewicht-Vergleich;
  Filter Gewicht/Technik/Zeitraum (7T, 30T, 90T, 6M, Saison, 1J, Gesamt, individuell)
- Analysen (Basis): Bestleistungs-Matrix (WK Halle/Freiluft, Training je Technik), Konstanz-Verlauf (VarK),
  Training vs. Wettkampf
- Datenverwaltung: JSON-Backup, Wiederherstellung mit Vorschau/Versions-/Duplikat-/Konfliktprüfung
  (Zusammenführen oder Ersetzen, transaktional), CSV-Export Stöße/Einheiten mit Zeitraum und
  Formelinjektions-Schutz, Persistenz-Anfrage, Speicheranzeige, Backup-Erinnerung, Alles-Löschen
- Einstellungen: Profil, Theme, Zeitzone, Backup-Erinnerung, Saisons, Kugelgewichte (eigene, WK-Gewicht),
  Techniken / Trainingsarten / Technik-Tags (hinzufügen, umbenennen, ausblenden), Ungültig-Gründe
- PWA: Manifest, Icons, Service Worker (offline), Update-Hinweis

## Testergebnisse (tatsächlich ausgeführt am 17.12.2026, Node 22.11 mit nachinstallierten Bindings)

| Prüfung | Ergebnis |
|---|---|
| `tsc -b` (strict) | ✅ 0 Fehler |
| `oxlint` | ✅ 0 Fehler, 24 Warnungen (Hook-Abhängigkeiten, bewusst) |
| Vitest | ✅ 62/62 – inkl. Pflichtfall (18,45 / 18,25 / 80 %), Dezimalkomma, PB/SB, Trennung Gewicht und Training/WK, Gültigkeitsquote, Bearbeiten/Löschen, zwei Einheiten am selben Tag, sRPE, Regression, Zeitzone/ISO-Woche, CSV-Escaping, Duplikate, Migration (Schema v1), Backup-Roundtrip, Merge-Konflikte, Wiederaufnahme |
| Produktionsbuild | ✅ (Warnung: JS-Chunk > 500 kB) |
| Playwright E2E | ✅ 13 bestanden, 2 übersprungen (Tastatur-Test nur Desktop) auf 375, 390, 768, 1280, 1920 px: Onboarding → Live-Modus (Referenzfall) → Doppel-Speicher → Undo → Neuladen/Wiederaufnahme → Abschluss → Dashboard; Tastatureingabe; Backup-Download; Offline-Neuladen |
| Visuelle Prüfung | Dashboard, Live-Modus, Historie, Detail im Browser bei 375 und 1280 px, Dark + Light |

**Nicht automatisiert getestet:** Wiederherstellen über die UI (Logik ist unit-getestet),
Installation auf echtem iPhone/Android, Kalenderansicht und Vergleichsansicht per E2E.

## Bekannte Punkte / technische Schulden

- Node < 22.12: npm überspringt Rolldown/Oxlint-Bindings. Lösung: Node aktualisieren.
- Bundle ~1 MB (315 kB gzip) → Route-Code-Splitting.
- i18n nur vorbereitet (Labels zentral, viele Texte noch in Komponenten).
- Excel-Export (mehrere Tabellenblätter) noch nicht umgesetzt → Phase 2 (SheetJS aus offizieller Quelle, nicht npm-`xlsx` 0.18).
- „Nächster Wettkampf“-Countdown erst mit Wettkampfmodul (Phase 3); bis dahin Saisonhöhepunkt-Countdown.
- Ausgelassene Versuche nur in Einheiten vom Typ Wettkampf direkt erfassbar (sonst über Bearbeiten).

## Nächste konkrete Schritte (Phase 2)

1. **Echte Enode-Exportdatei** vom Athleten besorgen (Format nicht erfinden).
2. Generischer CSV-Import-Assistent (Papa Parse): Trennzeichen/Encoding, Vorschau, Spaltenzuordnung
   mit Vorschlag, Übungsnamen-Mapping, Zahlen-/Datumsformat, Validierung, Fehlerzeilen, Duplikate,
   Importhistorie, Import rückgängig (`importBatches`, `importMappings` existieren im Schema).
3. Kraftraum: Übungen, manuelle Eingabe, Satz-/Wiederholungsebene, Last-Geschwindigkeits-Profil
   (mittlere vs. maximale Geschwindigkeit nie mischen), geschätztes 1RM nur mit übungsspezifischem MVT.
4. Recovery-Check (< 30 s), transparenter heuristischer Readiness-Score, 7/28-Tage-Belastung.
5. Excel-Export, Route-Code-Splitting.

## Einstiegspunkt für die nächste Sitzung

`CLAUDE.md` lesen → `npm install` (Node ≥ 22.12) → `npm test && npm run build` → mit Phase-2-Schritt 1/2 beginnen.
