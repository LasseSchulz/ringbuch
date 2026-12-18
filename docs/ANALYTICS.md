# Analytics – Formeln, Methoden, Grenzen

Code: `src/analytics/stats.ts`, `src/analytics/throwing.ts`, `src/analytics/ranges.ts`.
Tests: `tests/unit/analytics.test.ts`.

## Grundregeln

- **Gültige Messung:** `status = 'valid'` **und** `distanceCm ≠ null`. Nur diese gehen in Weiten­kennzahlen ein.
  Ein ungültiger Stoß mit gemessener Weite (z. B. übergetreten bei 19,00 m) zählt nie.
- **Vergleichsgruppe:** gleiches Kugelgewicht **und** gleiche Technik (Training). Wettkampf-PB/SB
  gelten pro Kugelgewicht über alle Techniken.
- **Fehlende Werte** sind `null` und werden als „–“ bzw. „fehlt“ angezeigt, nie als 0.
- **Ausreißer** werden nicht entfernt.

## Kennzahlen

| Kennzahl | Definition |
|---|---|
| Bester Stoß | max(gültige Weiten) |
| Top-3 Ø | Mittel der drei größten gültigen Weiten; **nur bei n ≥ 3**, sonst nicht angezeigt (UI: „n < 3“) |
| Ø / Median | arithmetisches Mittel / Median der gültigen Weiten |
| Standardabweichung | **Stichproben-SD** (Bessel, n − 1); nur bei n ≥ 2 |
| Spannweite | max − min der gültigen Weiten |
| Variationskoeffizient | SD / Ø × 100 (%) |
| Gültigkeitsquote | gültig / ausgeführt × 100; ausgeführt = gültig + ungültig (ausgelassen zählt nicht) |
| Wettkampf-PB | bester gültiger Stoß in Einheiten vom Typ Wettkampf, je Kugelgewicht (zusätzlich Halle/Freiluft) |
| Saisonbestleistung (WK) | wie PB, eingeschränkt auf den Saisonzeitraum |
| Trainingsbest | bester gültiger Trainingsstoß je Gewicht (und Technik, falls gefiltert) – getrennt von WK |
| Vergleich mit vorheriger Einheit | jüngste frühere Einheit mit gültigen Stößen derselben Gruppe; Top-3 wenn beide n ≥ 3, sonst Bester |
| Kugelgewicht-Verhältnis | Bester(Gewicht X) / Bester(Wettkampfgewicht) × 100, gleicher Zeitraum, nur Training. Beispiel: 17,00 / 18,50 = 91,89 % |
| Stoßvolumen | ausgeführte Versuche pro ISO-Woche (Mo–So), nach Gewicht |
| Session-RPE-Belastung | RPE (0–10) × Dauer (min). Beispiel 7 × 90 = 630. Fehlt eins von beiden → keine Belastung (Einheit wird als „ohne RPE/Dauer“ gezählt) |
| Konstanz-Verlauf | VarK je Einheit, nur Einheiten mit ≥ 3 gültigen Stößen |
| Lineare Regression (vorbereitet) | OLS y = a + b·x mit R²; ≥ 3 Punkte, Varianz in x nötig |

## Kraftraum (Phase 2)

| Kennzahl | Definition |
|---|---|
| Volumen | Σ Gewicht (kg) × Wiederholungen. Sätze ohne Gewicht gibt es nicht (Pflichtfeld). |
| Werte pro Wiederholung | Ø = Mittel der erfassten Wdh.; Geschwindigkeitsverlust = (schnellste − letzte) / schnellste × 100. Nur bei ≥ 2 erfassten Wdh. und erfasster letzter Wdh., sonst „–“. |
| Satz-Geschwindigkeit | schnellste Wiederholung, wenn jede Wdh. erfasst ist, sonst eingetragener Ø. Grund: Der Satz-Ø sinkt mit dem geplanten Verlust und ließe lange Sätze zu schwer aussehen. Vom Athleten bestätigt: Die Zielgeschwindigkeit gilt für den Beginn des Satzes (Ø-Geschwindigkeit **einer** Wiederholung), der Verlust zählt ab dort. |
| Einschätzung Satz | Im Ziel: Satz-Geschwindigkeit in Ziel ± 0,05 m/s und VL ≤ Limit · Schneller als Ziel: darüber (neutral, normal bei Steigerungssätzen) · Unter Ziel: darunter · Verlust zu hoch: VL > Limit · Nicht alle Wdh.: weniger Wiederholungen als geplant = Gewicht zu schwer (gilt nicht für leichtere Steigerungssätze ohne überschrittenes Limit). |
| Arbeitssätze im Ziel | Anteil „Im Ziel“ an allen Sätzen mit Messwert und Ziel, ohne „Schneller als Ziel“. |
| Gewicht × Phase | schnellste Satz-Geschwindigkeit je Gewicht und Trainingsplan (Phase = Plan, der den Tag abdeckt). |
| VL-Limit | erfasster Geschwindigkeitsverlust ≤ geplantes Limit. |
| Top-Satz | schwerster Satz einer Einheit (bei Gleichstand höhere Geschwindigkeit). Hängt vom Plan ab, kein reiner Leistungsindikator. |
| LV-Profil | lineare Regression v = a + b·kg über Sätze einer Übung im Zeitraum. Nur bei ≥ 4 Sätzen mit Geschwindigkeit, Lastspanne ≥ 15 % und negativer Steigung. Last bei Zielgeschwindigkeit = (v − a)/b, als „Schätzung“ beschriftet, außerhalb ±5 % des gemessenen Lastbereichs als „extrapoliert“. |
| Ø-Last im Zielbereich | Mittel der Lasten aller Sätze mit Satz-Geschwindigkeit innerhalb Ziel ± 0,05 m/s. Fallback, wenn die Lasten für eine Regression zu ähnlich sind (typisch beim VBT-Training nur mit Arbeitssätzen). |

Nicht umgesetzt (bewusst): 1RM-Schätzung. Sie braucht eine übungsspezifische minimale Geschwindigkeit
(MVT), die individuell bestimmt werden muss; `Exercise.mvtMps` ist dafür reserviert.
Mittlere und maximale Geschwindigkeit werden nie gemischt (`meanVelocityMps` vs. `peakVelocityMps`).

## Sprints (1080)

Vergleichbar sind nur Läufe mit gleicher Strecke und gleichem Widerstand.

| Kennzahl | Definition |
|---|---|
| Top-Speed | höchste Geschwindigkeit (m/s) laut 1080. Wichtigste Kennzahl für Athlet und Trainer, die Zeit hängt von mehr Faktoren ab. |
| Bestzeit | kürzeste Zeit. |
| Ø über Bestzeit | (Ø Zeit / Bestzeit des Tages − 1) × 100, ab 3 Läufen. |
| Anderes Gewicht | erfasster Widerstand ≠ Plan. Läufe ohne Angabe zählen nicht. |
| Wert in Klammern | z. B. „3,77 (0,74) s“ = erste 5 m. Wird auf Wunsch des Athleten nicht übernommen. |

## Erholung

| Kennzahl | Definition |
|---|---|
| Schlaf | Minuten schlafend. Aus Apple Health: Summe von Kern, Tief, REM und „schlafend“, Überschneidungen einmal gezählt, ohne „wach“ und „im Bett“. Längster Schlaf, der am Tag des Checks endet. |
| Kurz-Check | Mittel der Antworten (1–5, 5 = am besten), ab 3 Antworten. Eigenes Tagebuch, kein validierter Test und keine Diagnose. |
| „zu sonst“ | Ø letzte 7 Tage gegen Ø der 28 Tage davor, ab 7 Werten. |

## Woche für Woche und Saisons

Je Woche der schwerste Satz, der beste Trainingsstoß (Kugel und Technik getrennt) und der höchste Top-Speed (Strecke und Widerstand getrennt).
„Erste → letzte“ lässt Deload-Wochen weg. Bei gleichem Gewicht und gleichen Wiederholungen wird die Geschwindigkeit verglichen.
Saisons nutzen dieselbe Auswertung über ihren Zeitraum, Wettkampf- und Trainingsbestleistungen bleiben getrennt.

## Trainingsblöcke

Ein Block ist ein Trainingsplan. Jeder Tag gehört zum Plan, der ihn abdeckt (bei Überschneidung zum später begonnenen).

| Kennzahl | Definition |
|---|---|
| Gemacht / geplant | Plantage mit Stößen bzw. Kraft bis gestern; heute zählt erst, wenn eine Einheit eingetragen ist. |
| Erster → letzter Tag | schwerster Satz (bei Gleichstand mehr Wdh.) am ersten und letzten Tag der Übung, ohne Deload-Wochen, ab 2 Tagen. |
| Pro Woche | Mittel über Wochen mit Training. |
| Zu schwer | Unter Ziel, Verlust zu hoch oder nicht alle Wdh. |
| Stoßweiten | nur Training, je Kugel und Technik. Wettkämpfe getrennt. |

## Sprungtests

| Kennzahl | Definition |
|---|---|
| RKI | Sprunghöhe (m) / Bodenkontaktzeit (s). Aus dem Bericht übernommen, bei Handeingabe berechnet. |
| Tagesbester | höchster Wert, bei Kontaktzeit der niedrigste. Versuche ohne Messwert zählen nicht; im Bericht markierte mit Messwert zählen. |
| Vergleich | nur gleiche Sprungart, beim Drop Jump gleiche Kastenhöhe. Gegen den letzten Testtag und gegen den Schnitt der bis zu 8 vorherigen Tagesbesten. |
| Üblicher Bereich | z = (Tagesbester − Schnitt) / Stichproben-SD der vorherigen Tagesbesten, ab 3 Tagen. \|z\| < 1 = üblich. |
| PB | bester Wert aus erfassten Tests und den im Bericht genannten Bestwerten (als „laut Bericht“ gekennzeichnet). |

Keine Normwerte und keine Ermüdungs- oder Verletzungsdiagnose.

## Zeiträume

7 / 30 / 90 Tage, 6 Monate (183 Tage), 1 Jahr (365 Tage) jeweils inklusive heute;
Saison = Saisondefinition; Gesamt; individueller Zeitraum. Trainingstag = `localDate` in der
eingestellten Zeitzone (Standard Europe/Berlin).

## Interpretationsregeln

- Alle Vergleiche sind **beschreibend**. Korrelation ist keine Kausalität.
- Das Kugelgewicht-Verhältnis ist kein Nachweis für einen Trainingseffekt.
- Training vs. Wettkampf: bei < 5 Wettkampfeinheiten als „sehr kleine Stichprobe“ gekennzeichnet.
- Für Phase 4 vorgesehene Schwellen für Korrelationen (konfigurierbar, keine Garantie):
  < 5 Paare keine Anzeige · 5–14 sehr geringe Datengrundlage · 15–29 explorativ · ≥ 30 erweitert.
  Mehrere Stöße desselben Tages werden vorher auf Einheit/Tag/Woche aggregiert.
- Keine medizinischen Aussagen, keine Verletzungs- oder Leistungsprognosen.
