# PokéPortfolio 1.5

Sammlungs-App (PWA) für Pokémon-Karten und versiegelte Produkte. Daten nur auf dem Gerät.

## Veröffentlichen (GitHub Actions)
Settings → Pages → Source "GitHub Actions". Jeder Push auf `main` testet, baut und veröffentlicht.

## Tägliche Preise
In der App: Mehr → Kartenliste exportieren → `watchlist.json` im Repository unter `data/` hochladen.
`.github/workflows/pages.yml` läuft täglich (05:23 UTC, kann sich verspäten), ergänzt `data/preise.json` und veröffentlicht neu.
Die App trägt fehlende Tage beim Öffnen nach. Karten aus der Suche und Sealed-Produkte mit Cardmarket-Nummer (aus der öffentlichen Cardmarket-Preisdatei).
Schaltet GitHub den Zeitplan wegen Inaktivität ab: Actions → Workflow → Enable.

## Neu in 1.13
- Angebots-Check warnt bei Preisen weit unter Marktwert (ab 10 € Wert: unter 70 % bzw. 50 %).
- Grading (PSA): Durchschnitt aus den Chancen auf 10, 9 und „8 oder schlechter“, dazu das Verlustrisiko.
- Kein Verkaufssignal: Der Rückvergleich (US, 2024–2026) zeigte, dass Karten nach „+30 % und −8 % vom Hoch“
  nach 26 Wochen meist weiter gestiegen waren (Median +22 %, nur in 26 % der Fälle niedriger).
- Ideen aus github.com/Jakeschincariol/card-skill (MIT), ohne Code-Übernahme.

## Neu in 1.12
- Grading: „Neue Karte prüfen“, Ergebnis als PSA-Maßstab gekennzeichnet.
- Angebot: „Gekauft“ erst, wenn jede Karte einen Wert hat.
- Zweiter täglicher Lauf am Nachmittag für aktuelle Verlaufsdaten.
- Der Cardmarket-Download wird nach einem Fehlschlag nicht mehr bei jedem Öffnen wiederholt.
- Hinweis auf der Übersicht, wenn Positionen in der Kartenliste fehlen.

## Neu in 1.11
- Grading: erst alle Fotos (Vorder-, Rückseite, zwei Streiflicht), dann „Auswerten“. Rückseite wird vorausgewählt,
  offene Punkte werden benannt. Die endgültige Einschätzung gibt es erst nach deiner Kontrolle.

## Neu in 1.10
- Grading: Ecken und Kanten einzeln vergrößert, helle Stellen auf der Rückseite markiert, Fehlerliste mit Ausschnitten,
  Streiflichtfotos mit Kontrast, Prüfbild zum Speichern. Regeln in `src/lib/inspect.ts`.

## Neu in 1.9
- Analyse → **Grading**: Foto entzerren, Zentrierung messen, Detailfotos, Zustands-Check, Einschätzung (PSA-Maßstab, AOG grob)
  und Kosten-Nutzen. Alles auf dem Gerät, Fotos werden nicht gespeichert. Grenzen in `src/lib/grading.ts`.

## Neu in 1.8
- Angebot: **Gekauft**-Knopf (legt Karten mit anteiligem Preis an) und deutscher Wert aus deinen Anpassungen.
- Ein Handwert blockiert am selben Tag nicht mehr den automatischen Preis.
- Sealed ohne 7-/30-Tage-Schnitt nimmt den Trend.

## Neu in 1.7
- Reiter Analyse: **Angebot** (Wert, Gebot 80 %, Obergrenze 87 %), **Lücken** (fehlende Karten je Set), **Wünsche** (mit Wunschpreis).
- Wunschliste und Wunschpreise sind Teil der Sicherung.

## Neu in 1.6
- Detailansicht: eine Grafik „Marktverlauf“ (US-Markt bis zum ersten Cardmarket-Tag, dann Cardmarket, dazu der eigene Wert).
- Neuer Reiter **Analyse**: Suche (auch deutsche Pokémon-Namen), Filter, Signale mit Rückvergleich, Setvergleich,
  Ziehchancen (`src/data/pullraten.ts`), Suchlinks und Merkliste. 
- Berechnung beim Veröffentlichen in `scripts/analyse.py`.

## Verlaufsdaten (Pokemarkt)
Beim Veröffentlichen baut `scripts/build-history.py` aus dem privaten Repository `Pokemarkt` die Dateien unter `verlauf/`:
TCGplayer (USD) für alle Karten, Cardmarket (EUR) nur für `data/watchlist.json` und `data/merkliste.json`.
Nötig: Secret `POKEMARKT_TOKEN` (fine-grained Token, nur `Pokemarkt`, Contents: Read-only). Läuft es ab, neu eintragen.

## Neu in 1.3
Packs-Bilanz, deutsche Sealed-Namen, eigener Cardmarket-Link, Fehler beim Preisfeld behoben, Nebel-Design, GitHub-Pages-Ausgabe.
Die Produktliste wird direkt bei Cardmarket geladen; blockiert das, einmal per Datei importieren (die Netlify-Weiterleitung entfällt).

## Später (vereinbart)
- Cardmarket-Preisdatei einbinden bzw. automatisch laden
- Ältere Preishistorie nachladen/importieren
- Datensicherung nach iCloud bzw. Synchronisierung mit dem PC

## Preise
| Was | Quelle | Wie |
|---|---|---|
| Einzelkarten aus der Suche | Cardmarket-Werte über TCGdex | beim App-Start (höchstens 1× täglich) oder per Knopf |
| Versiegelte Produkte | offizielle Cardmarket-Dateien | du lädst sie herunter und importierst sie |
| Alles andere | dein eigener Wert | manuell |

Cardmarket-Dateien: https://www.cardmarket.com/Data/Download → Pokémon → Price Guide und Produktliste (Nicht-Einzelkarten).

**Grenzen**
- Werte sind Richtwerte je Produkt, nicht getrennt nach Sprache oder Zustand. Bei deutschen, gespielten oder gegradeten Karten ggf. eigenen Wert eintragen.
- Keine Aktualisierung, während die App geschlossen ist.
- Fehlt für eine Ausführung (z. B. Reverse Holo) ein Preis, wird keiner angezeigt.
- TCGdex: kostenlos, ohne Schlüssel; kein festes Limit veröffentlicht, Bitte um rücksichtsvolle Nutzung (https://tcgdex.dev/faq). Datenbank unter MIT-Lizenz.
- Für die Cardmarket-Dateien nennt die Ankündigung keine eigenen Nutzungsbedingungen; es gelten die AGB von Cardmarket. Nur privat nutzen, nicht weiterverbreiten.

## Noch nicht mit echten Diensten getestet
Die Entwicklungsumgebung konnte TCGdex und Cardmarket nicht erreichen. Kartensuche und Preisabruf wurden mit nachgebildeten
Antworten getestet (Aufbau laut TCGdex-Quellcode; Feldnamen der Cardmarket-Dateien laut github.com/mtgban/go-cardmarket).
Ob die Produktliste automatisch lädt direkt, zeigt sich erst online.
Auch ein echtes iPhone stand nicht zur Verfügung (Test: Chromium in iPhone-Größe).

## Für Entwickler
Node.js 20.19+ oder 22+.
```bash
npm install
npm run dev     # lokal
npm test        # Tests
npm run build   # erzeugt dist/
```
Aufbau: `src/lib` (Berechnung, Speicher, Backup, Preisanbieter), `src/ui` (Oberfläche).
Neue Preisquelle: `PriceProvider` in `src/lib/prices.ts` implementieren.
