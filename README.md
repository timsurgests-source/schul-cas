# Schul-CAS

Freier CAS-Rechner für den Unterricht als installierbare Web-App (PWA).
Alle Rechnungen laufen lokal auf dem Gerät, es werden keine Daten übertragen.
Nach dem ersten Laden funktioniert die App auch offline.

Dies ist ein unabhängiges Schulprojekt und steht in keiner Verbindung zu einem Taschenrechnerhersteller.

## Auf dem iPad installieren

1. Die Seite in Safari öffnen.
2. Teilen-Symbol → „Zum Home-Bildschirm“.
3. Einmal online starten, bis der Rechenkern geladen ist. Danach läuft sie auch ohne Internet.

## Bedienung

Eingabe tippen (Bildschirmtasten oder ⌨︎ für die Systemtastatur) und **EXE** drücken.
Die Bedienung lehnt sich an gängige CAS-Taschenrechner an: Menüs „Aktion“ (Vorlage einfügen) und „Interaktiv“ (Befehl auf die Eingabe anwenden, fehlende Angaben per Dialog), Werkzeugleiste mit ⇔ (exakt/dezimal), Statusleiste für die Modi, frühere Zeilen antippen zum Bearbeiten.
Beispiele: `solve(x^2-4=0,x)`, `factor(x^2-5x+6)`, `diff(sin(x)*x,x)`, `integrate(x^2,x,0,1)`, `f(x):=x^3-3x`.
Im Modul **Grafik**: Funktionen y1, y2 … zeichnen, Funktionsscharen mit Schiebereglern (Parameter werden automatisch erkannt), Wertetabelle, Zoomen/Verschieben, Analyse (Nullstellen, Extrem-, Wende-, Schnittpunkte, Integral).
Im Modul **Stochastik**: Kennzahlen aus Listen (auch Erwartungswert/Varianz einer Verteilung), Binomialverteilung mit Histogramm, Normalverteilung mit Glockenkurve und Quantil, Simulation (Zufallszahlen, Bernoulli-Ketten), Konfidenzintervalle.

Im Modul **3D**: Punkte, Vektoren, Geraden und Ebenen (Koordinaten-, Parameter-, Normalenform oder drei Punkte) eingeben, drehbar darstellen und Lagebeziehungen, Schnittpunkte/-geraden, Abstände, Winkel, Lotfußpunkte berechnen.

Im Modul **Tabelle**: Tabellenkalkulation mit Formeln (`=SUMME(A1:A10)`, `=MITTELWERT`, `=STABW`, `=ZUFALLSBEREICH(1;6)`, `=ZÄHLENWENN`, `=WENN` …), Ausfüllen nach unten mit relativen/absoluten Bezügen, „Neu berechnen“ für Simulationen und Diagramme (Säulen, Punkte, Linie).

Im Bereich **Aufgaben**: Lehrkräfte erstellen Aufgaben mit Schritten, erwarteten Ergebnissen (Prüfung mit Giac auf Gleichwertigkeit) und Tipps, Rückmeldung sofort oder erst am Ende. Geteilt wird per Link/QR-Code (die Aufgabe steckt komprimiert im Link). Schüler erhalten am Ende einen Abgabe-Code mit dem kompletten Rechenweg (bei über 3.900 Zeichen in Teilen, passend für Forms), den die Lehrkraft unter „Abgabe ansehen“ abspielt. Kein Server; Lösungen im Link und Abgabe-Code sind nur verschleiert, nicht fälschungssicher.

Aufgaben lassen sich als Text importieren und exportieren (Reiter Aufgaben → Importieren/Exportieren):

```
# Titel
Text: Aufgabentext
Rückmeldung: Ende        (oder: sofort)
Schritt: Anweisung
Ergebnis: 3x^2-3         (mehrere Lösungen: x=-1; x=1)
Toleranz: 0.01           (optional)
Tipp: erster Tipp        (beliebig viele)
```

In der Statusleiste lassen sich Standard/Dezimal, Reell/Komplex und Rad/Grad umschalten.

## Aufbau

| Datei | Zweck |
|---|---|
| `index.html`, `app.js`, `style.css` | Oberfläche (Main-Anwendung mit Verlauf und Tastatur) |
| `task.js` | Aufgaben, Abgabe-Code, Abspielen |
| `lib/qrcode.mjs` | QR-Code-Erzeugung (qrcode-generator von Kazuhiko Arase, MIT-Lizenz) |
| `table.js` | Tabellenkalkulation |
| `geo.js` | 3D-Geometrie |
| `stat.js` | Stochastik-Modul |
| `graph.js` | Grafik-Modul (Graphen, Schieberegler, Wertetabelle, Analyse) |
| `cas.js`, `cas-worker.js` | Rechenkern läuft in einem Hintergrund-Thread (Web Worker); lange Rechnungen lassen sich abbrechen |
| `giac/giac.js`, `giac/giac.wasm` | Rechenkern Giac/Xcas als WebAssembly (ca. 14 MB) |
| `katex/` | Formeldarstellung (KaTeX, MIT-Lizenz) |
| `sw.js` | Service Worker für den Offline-Betrieb |
| `manifest.webmanifest`, `icons/` | Installation auf dem Home-Bildschirm |

Nach Änderungen an Dateien in `sw.js` die Konstante `VERSION` erhöhen, damit installierte Apps das Update laden.

## Lizenz und Herkunft

- Dieses Projekt: GNU GPL v3 oder später (siehe `LICENSE`).
- Rechenkern: [Giac/Xcas](https://xcas.univ-grenoble-alpes.fr/) von Bernard Parisse, GPL-3.
  WebAssembly-Build aus dem npm-Paket [`@basthon/xcas-wasm`](https://www.npmjs.com/package/@basthon/xcas-wasm) 0.1.5 (GPL-3.0-or-later),
  Quelltext von Giac: <https://xcas.univ-grenoble-alpes.fr/> bzw. <https://forge.apps.education.fr/basthon/xcas-wasm>.
  Einzige Änderung in `giac/giac.js`: `UI.add_evalf` ist auf `0` gesetzt, damit an exakte Ergebnisse keine Dezimalnäherung angehängt wird.
- [KaTeX](https://katex.org/) 0.19.1, MIT-Lizenz (`katex/LICENSE`).
