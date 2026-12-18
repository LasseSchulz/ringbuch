# PROJECT_STATUS

_Stand: 18.12.2026 · Version 0.7.0 · Schema v7_

## Deployment

Live unter <https://lasseschulz.github.io/ringbuch/> (GitHub Pages, Repo `LasseSchulz/ringbuch`, öffentlich).
Geprüft am 17.12.2026 mit Chromium: Seite lädt, Service Worker aktiv, Neuladen offline funktioniert.

## Aktuelle Phase

**Phase 1 – Core Application: abgeschlossen.**
**Phase 2a – Trainingsplan & Kraftraum: abgeschlossen.** Offen in Phase 2: Recovery/Readiness, Excel-Export,
Enode-CSV-Import (blockiert: Enode bietet Einzelsportlern keinen dokumentierten Export, keine öffentliche API).

## Geräteabgleich (v0.4.1): eingeschaltet

- Getestet gegen lokales Postgres (PGlite) mit dem echten `supabase/setup.sql` und mit zwei simulierten Geräten.
- Supabase-Projekt des Athleten (kostenlos, Region Irland `eu-west-1`, EU). Geprüft am 18.12.2026: Tabellen und Funktionen
  vorhanden, ohne Anmeldung alles gesperrt, Registrierung abgeschaltet.
- Abgleich mit dem echten Konto auf iPhone und MacBook vom Athleten bestätigt (18.12.2026).

## Erholung, Vergleiche, Neustart (v0.7.0)

- `/erholung` und Karte auf der Startseite: Schlaf und Kurz-Check, nur für den Athleten. Schlaf per Kurzbefehl und Zwischenablage oder von Hand.
- „Was lief gut / schlecht“ bei Stoß, Kraft und Sprint, gesammelt in Block und Saison.
- Blöcke: Tabelle „Woche für Woche“. Saisons: eigene Auswertung und Vergleich.
- Datenverwaltung → „Neu anfangen“: löscht Trainingsdaten überall, Konten und Trainerzugang bleiben.
- **Offen:** Athlet muss `supabase/setup.sql` einmal neu ausführen. Das echte Format der Schlafdaten aus dem Kurzbefehl ist ungetestet (keine Dokumentation gefunden).
- **Nicht gebaut:** Excel-Export (gewünscht, nicht dringend), Krankheitspausen.

## Sprints am 1080 (v0.6.0)

- `/sprints`: Eingabe aus dem Plan vorbereitet, Bild der Auswertung wird auf dem Gerät gelesen, Korrektur von Hand, Verlauf,
  Plan-Abgleich. Auch im Tagesplan, auf der Trainer-Startseite und in den Trainingsblöcken.
- Geprüft mit einem echten Foto (liegt nicht im Repo): alle 5 Läufe richtig, auch gedreht, dunkel, verkleinert. Stark unscharfe Bilder
  werden komplett zum Prüfen markiert. Online und offline in Chromium getestet.
- Auf dem iPhone vom Athleten bestätigt. v0.6.1: Top-Speed als Hauptkennzahl, Klammerwerte (erste 5 m) werden nicht übernommen.
- **Offen:** Echtes Bild mit zwei Serien (bisher nur nachgezeichnet).

## Trainerzugang, Wettkämpfe, Notizen, Blöcke (v0.5.0)

- **Trainerkonto:** eigene Startseite (Tagesbericht mit jedem Satz, Wochenüberblick, Stoßleistung), alle Auswertungen,
  Plan-Import, Wettkämpfe, Notizen. Trainingsdaten nur lesbar: in der Oberfläche, in der lokalen Datenbank
  (`installTrainerGuard`) und auf dem Server (`sync_push`). Athlet schaltet per E-Mail frei und beendet den Zugang.
- **Wettkämpfe** (`/wettkaempfe`), **Trainingsblöcke** (`/bloecke`), **Notizen** je Woche/Übung auf der Planseite,
  sichtbar im Tagesplan und beim Krafttraining.
- Tests (18.12.2026): Typecheck, Lint ohne Fehler, Vitest 161/161, Build, Playwright 63 bestanden / 2 übersprungen.
  Trainerablauf mit zwei Browsern gegen das echte SQL in PGlite, Upgrade des alten SQL ohne Datenverlust.
- **v0.5.1:** Erster Bildschirm fragt zuerst nach der Rolle. Trainer mit versehentlich angelegtem, leerem Profil: beim
  Anmelden automatisch ersetzt bzw. „Als Trainer nutzen“ unter Datenverwaltung. Vitest 162/162, Playwright 68 bestanden / 2 übersprungen.
- Trainerzugang mit dem echten Projekt vom Athleten bestätigt (18.12.2026).

## Fertig und getestet (Phase 2a)

- **Trainingsplan** (`/plan`): Wochenvorlage (Mo–So, Blöcke Stöße / Kraft / Notiz), gilt für einen
  Datumsbereich und wiederholt sich jede Woche. Editor mit Blöcken verschieben, Tag kopieren,
  Duplizieren für den Folgezeitraum, Löschen (Einheiten bleiben erhalten), ungespeicherte Änderungen
  werden angezeigt.
- **Plan aus PDF** (v0.2.1): Trainer-PDF(s) mit Wochentabelle Montag–Sonntag direkt importieren. Mozilla pdf.js
  liest den Text samt Position auf dem Gerät (nichts wird hochgeladen, pdf.js wird erst bei Bedarf geladen).
  Erkennung (`src/services/pdfPlan/parse.ts`, rein + getestet): Spalten über die Wochentags-Überschriften,
  Blöcke über fette Schrift, „KW: 42-47“ + Jahr aus dem Dateinamen → Zeitraum, Stoß-Serien („4x5 + 6/4-Sprung+ 6,8kg“),
  Übungen („Reißen 4x3“, mehrere Übungen + „je 4x8“), Ziele („(0,70 m/s - VL: 30%)“). Alles andere bleibt Text.
  Vorschau zeigt pro Tag die erkannten Blöcke; Scans ohne Text werden erkannt und abgelehnt.
  Geprüft mit den 4 echten Trainer-PDFs (Ergebnis identisch mit der Handabschrift).
- **Plandatei** (`ringbuch-plan`, JSON, Namen statt IDs): Import mit Vorschau (neue Übungen, Technikvarianten,
  Kugelgewichte; gleicher Name + Startdatum ersetzt), Export einzelner oder aller Pläne.
- **„Heute laut Plan“** auf Dashboard und Planseite, mit Vor/Zurück, Startknöpfen für Stoß- und Krafteinheit.
- Stoßeinheit aus Plan: Gewicht/Technik der ersten Serie vorbelegt, im Live-Modus Plan-Chips mit
  Fortschritt (z. B. 3/20) zum schnellen Wechseln.
- **Kraftraum** (`/kraft`): Live-Eingabe pro Satz (Gewicht mit ±2,5-kg-Tasten, Wdh. vorbelegt aus Plan,
  Ø-Geschwindigkeit m/s, Geschwindigkeitsverlust %), Ziel erreicht ✓ / darunter ↓, VL über Limit markiert,
  Doppel-Speicher-Schutz, Rückgängig, Sätze bearbeiten/löschen (Neunummerierung), Übungen ergänzen,
  Wiederaufnahme nach Neuladen, Abschluss mit Datum/Dauer/RPE/Notizen, Detailseite, Wiederholen,
  Löschen. Hinweise im Live-Modus: letzter Top-Satz, Ø-Last im Zielbereich bzw. LV-Profil-Schätzung.
- **Kraft-Analyse:** Top-Satz-Verlauf, Last-Geschwindigkeits-Profil (Scatter + Regression, nur wenn
  belastbar), Ø-Last im Zielbereich (±0,05 m/s) als Alternative, Volumen/Woche, Verlaufstabelle.
- **Übungsbibliothek** mit 8 Startübungen, anlegen/umbenennen/archivieren.
- Belastung (sRPE) auf dem Dashboard zählt Stoß- **und** Krafteinheiten.
- Backup/Restore inkl. neuer Tabellen (strikt validiert), Backups mit Schema v1 bleiben importierbar.
- Demo-Modus mit Demo-Plan und ~5 Monaten Krafteinheiten.
- Route-Code-Splitting für Nebenseiten.
- Navigation: Kraftraum in der Handy-Leiste; Trainingsplan und Analysen unter „Mehr“.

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

## Testergebnisse Phase 2a (tatsächlich ausgeführt am 17.12.2026)

| Prüfung | Ergebnis |
|---|---|
| `tsc -b` (strict) | ✅ 0 Fehler |
| `oxlint` | ✅ 0 Fehler (nur Hook-Warnungen) |
| Vitest | ✅ 103/103 (12 neu für PDF-Erkennung; Phase 2a: 29 neu: LV-Profil, Zielbereich, Ziel-/VL-Status, Trefferquote, Top-Satz, Wochenvolumen, Plan-Auswahl nach Datum, ISO-Wochentag, Satz-Eingabe/Dezimalkomma, Satznummerierung, Doppel-Speicher, Löschen + Undo, Datums-Kaskade, Löschen-Kaskade, Plandatei Import/Ersetzen/Export, Fehlerfälle, Backup v2 + v1, **Migration Datenbank v1 → v2**) |
| Produktionsbuild | ✅ (Hauptchunk weiterhin ~1 MB, da Dashboard + Recharts Startseite sind) |
| Playwright E2E | ✅ 28 bestanden, 2 übersprungen auf 375/390/768/1280/1920 px – neu: PDF-Import mit synthetischer PDF; Plan-Import → Heute laut Plan → Krafteinheit → Sätze (Ziel ✓/↓, ±2,5 kg, Validierung, Übungswechsel, Neuladen) → Abschluss → Detail → Analyse; Plan-Editor speichern/neu laden |
| Visuelle Prüfung | Dashboard (Heute laut Plan), Kraft-Live, Kraft-Analyse, Plan-Editor bei 375 px im Demo-Modus |

Nicht getestet: echtes Gerät, Plan-Export-Download per E2E.

## Testergebnisse Phase 1 (ausgeführt am 17.12.2026, Node 22.11 mit nachinstallierten Bindings)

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
- Hauptchunk ~1 MB (Dashboard mit Recharts ist die Startseite); Nebenseiten sind ausgelagert.
- Plan-Fortschritt im Stoß-Live-Modus zählt Stöße pro Gewicht+Technik; zwei Plan-Serien mit identischem
  Gewicht und Technik teilen sich den Zähler.
- Plan gilt als Wochenvorlage; einzelne abweichende Tage (z. B. Wettkampfwoche) brauchen einen eigenen,
  kürzeren Plan (bei Überschneidung gewinnt der später beginnende).
- i18n nur vorbereitet (Labels zentral, viele Texte noch in Komponenten).
- Excel-Export (mehrere Tabellenblätter) noch nicht umgesetzt → Phase 2 (SheetJS aus offizieller Quelle, nicht npm-`xlsx` 0.18).
- „Nächster Wettkampf“-Countdown erst mit Wettkampfmodul (Phase 3); bis dahin Saisonhöhepunkt-Countdown.
- Ausgelassene Versuche nur in Einheiten vom Typ Wettkampf direkt erfassbar (sonst über Bearbeiten).

## Feedback vom Praxistest auf dem iPhone (18.12.2026)

- ✅ v0.2.2: Kopfzeile der Live-Ansichten lag unter der iPhone-Statusleiste, Zurück/Beenden nicht antippbar.
  Behoben; Regressionstest `tests/e2e/safeArea.spec.ts` (emulierte Safe Area; schlägt mit altem Code fehl).
  Gesamtlauf danach: Vitest 103/103, Playwright 33 bestanden, 2 übersprungen.
- PDF-Import auf dem echten Gerät vom Athleten bestätigt.

- ✅ v0.3.0 (alle vier Wünsche umgesetzt):
  1. **Kraft:** ein Feld pro Wiederholung („072“ → 0,72, springt weiter), Ø und Geschwindigkeitsverlust berechnet,
     Einschätzung je Satz (`setVerdict`), leichtere Steigerungssätze neutral und nicht in der Quote, Tabelle Gewicht ×
     Trainingsphase. „Nur Ø“ und „Ohne“ bleiben möglich. Rückmeldung steht im Eingabebereich statt als Toast.
  2. **Stoßen:** „Weiten eintragen“ / „Nur zählen“ (Standard bei Techniktraining), jederzeit umschaltbar; Schwerpunkte
     beim Start, live, beim Abschluss und nachträglich, eigene Schwerpunkte werden gemerkt; Trainingsart beim Abschluss änderbar.
  3. **Sprungtests** (`/sprungtests`): SJ, DJ, CMJ mit/ohne Arme; Handeingabe und PDF-Bericht mit Vorschau.
  4. **Spezielle Kraft** aus Excel in die Wochenpläne. Ein erneuter PDF-Import ersetzt den Plan, danach Excel neu importieren.

  Ausgeführt am 18.12.2026: `tsc` 0 Fehler, `oxlint` 0 Fehler, Vitest 122/122 (u. a. Migration v2 → v3, Backup Schema 2),
  Playwright 48 bestanden, 2 übersprungen (375–1920 px). Originaldateien (4 Trainer-PDFs, Excel, Sprungbericht) lokal
  komplett durchgespielt, sie liegen nicht im Repo. Nicht getestet: echtes iPhone.

- ✅ v0.3.1: Regel des Athleten: Ziel gilt für den Satzbeginn, unter der Verlustgrenze wird abgebrochen, nicht alle Wdh. geschafft
  = Gewicht zu schwer. Neu: Stopp-Grenze im Live-Modus, „Nur n geschafft“, Einschätzung „Nicht alle Wdh.“.

Gewünscht, noch offen: Sync iPhone/MacBook + Trainerzugriff, weiterhin offline nutzbar. Braucht Backend mit Login.
Vorher Anbieter, Kosten und Datenschutz vorlegen (Entscheidung des Athleten).

## Nächste konkrete Schritte (Rest Phase 2)

1. Recovery-Check (< 30 s), transparenter heuristischer Readiness-Score, 7/28-Tage-Belastung.
2. Excel-Export (Stöße, Einheiten, Sätze als Tabellenblätter).
3. Enode-CSV-Import erst, wenn eine echte Exportdatei vorliegt (Trainer-/Vereinsportal „Data export“
   oder Datenauskunft nach DSGVO Art. 20). Format nicht erfinden. Generischer CSV-Assistent ist vorbereitet
   (`importBatches`, `importMappings`, `StrengthSet.source = 'import'`).
4. Wiederholungen liegen eingebettet in `StrengthSet.repVelocitiesMps`; die Tabelle `strengthReps` bleibt für Importdaten reserviert.

## Einstiegspunkt für die nächste Sitzung

`CLAUDE.md` lesen → `npm install` (Node ≥ 22.12) → `npm test && npm run build` → mit Phase-2-Schritt 1/2 beginnen.
