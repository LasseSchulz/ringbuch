# RINGBUCH

Trainings-, Leistungs- und Analyseplattform für Kugelstoßen. Local-first Progressive Web App:
läuft im Browser, ist auf dem Handy installierbar, funktioniert offline und speichert alle Daten
ausschließlich lokal (IndexedDB). Kein Konto nötig, keine Tracker. Ein freiwilliger Geräteabgleich über ein eigenes Supabase-Projekt ist eingebaut (siehe docs/SYNC.md).

**Live:** <https://lasseschulz.github.io/ringbuch/>

**Stand:** Phase 1 (Stoßtraining, Live-Modus, Historie, Dashboard, Analysen-Basis, Backup/Export, Offline).
Details: [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Funktionen (Stand 0.7.0)

- Stoßtraining mit Live-Eingabe am Ring, Historie, Dashboard, Analysen
- Trainingsplan als Wochenvorlage, „Heute laut Plan“, Import aus Trainer-PDF (Wochentabelle, wird nur lokal gelesen) oder Plandatei (`.json`)
- Kraftraum: Sätze mit Gewicht, Wiederholungen und Enode-Werten (Ø m/s, Geschwindigkeitsverlust)
  von Hand erfassen, Ziel-Check, Top-Satz-Verlauf, Last-Geschwindigkeits-Profil, Volumen
- Geschwindigkeit pro Wiederholung mit automatischem Verlust und Einschätzung je Satz, Gewicht × Trainingsphase
- Technikeinheiten ohne Weiten (nur zählen) und Technikschwerpunkte für jede Einheit
- Sprungtests (Squat Jump, Drop Jump, CMJ) von Hand oder aus dem PDF-Bericht, mit Verlauf und Bestleistungen
- Spezielle Kraft aus einer Excel-Datei in die vorhandenen Wochenpläne übernehmen
- Trainerzugang mit eigener Startseite, Wettkampfkalender, Notizen zu Wochen und Übungen, Auswertung je Trainingsblock
- Sprints am 1080: Zeiten per Bild der Auswertung oder von Hand, Vergleich mit dem Plan, Verlauf
- Schlaf und täglicher Kurz-Check, für Trainer nicht sichtbar
- Wochen-, Block- und Saisonvergleich
- Backup/Restore, CSV-Export, offline, installierbar

Hinweis Enode: Es gibt keine öffentliche Enode-API und keinen dokumentierten Export für
Einzelsportler. RINGBUCH liest deshalb nichts automatisch aus Enode aus.

## Voraussetzungen

- **Node.js ≥ 22.12** (Vite 8 / Rolldown). Mit älteren Versionen (z. B. 22.11) überspringt npm die
  nativen Bindings von Rolldown und Oxlint, Build und Tests starten dann nicht.
  Update z. B. über <https://nodejs.org> oder `brew install node`.

## Entwicklung

```bash
npm install
npm run dev          # Entwicklungsserver, http://localhost:5173
npm test             # Unit-Tests (Vitest)
npm run typecheck    # TypeScript strict
npm run lint         # Oxlint
npm run build        # Produktionsbuild nach dist/ (inkl. Service Worker)
npm run preview      # Build lokal ansehen, http://localhost:4173
npm run test:e2e     # End-to-End (Playwright, einmalig: npx playwright install chromium)
npm run icons        # App-Icons neu erzeugen
```

## Deployment

Automatisch über GitHub Actions (`.github/workflows/deploy.yml`): Jeder Push auf `main` führt
Typecheck, Unit-Tests und Build aus und veröffentlicht `dist/` auf GitHub Pages.


`dist/` ist eine rein statische Seite (relative Pfade, Hash-Routing). Sie kann auf jedem statischen
Hosting liegen: GitHub Pages, Netlify, Cloudflare Pages, Vercel oder eigener Webserver.

Wichtig: **HTTPS ist Pflicht** – nur dann funktionieren Installation (PWA), Offline-Modus und
dauerhafter Speicher. `localhost` gilt ebenfalls als sicher.

Die Daten liegen pro Browser und pro Adresse (Origin). Ein Wechsel der Adresse bedeutet: Backup
exportieren und auf der neuen Adresse wiederherstellen.

## Installation auf dem Handy

- **iPhone (Safari):** Seite öffnen → Teilen → „Zum Home-Bildschirm“.
- **Android (Chrome):** Seite öffnen → Menü → „App installieren“.

Als installierte App startet RINGBUCH im Vollbild und der Browser behandelt den Speicher stabiler.

## Datenspeicherung, Backup, Wiederherstellung

- Alle Daten liegen in IndexedDB im Browser. Nichts verlässt das Gerät.
- Browserdaten löschen, Geräteverlust oder Speicherbereinigung durch das System löschen die Daten.
  Deshalb: **Datenverwaltung → Backup erstellen** regelmäßig nutzen (JSON-Datei, enthält alles).
  Das Dashboard erinnert nach einstellbarer Zeit.
- **Wiederherstellen:** Datenverwaltung → Wiederherstellen → Datei wählen → Vorschau prüfen →
  „Zusammenführen“ (ergänzt, neuere Version gewinnt) oder „Alles ersetzen“.
- **CSV-Export** für Excel: Stöße und Einheiten (Semikolon, Dezimalkomma, UTF-8 mit BOM),
  optional nach Zeitraum, einzelne Einheiten aus der Detailansicht.
- **Demo-Modus** nutzt eine eigene Datenbank (`ringbuch-demo`) und berührt echte Daten nie.

## Dokumentation

| Datei | Inhalt |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Projektregeln für die Weiterentwicklung (auch mit KI) |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Was fertig ist, was offen ist, Testergebnisse |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architektur, Datenmodell, Entscheidungen |
| [docs/ANALYTICS.md](docs/ANALYTICS.md) | Alle Formeln und Interpretationsregeln |
