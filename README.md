# Plyon Games

HTML-Spielesammlung für GitHub Pages, in zwei Bereichen: **Plyon Games** und **Plyon Games Arcade** (alles im Pixel-Look). Oben am Rand wird gewechselt.

## Neues Spiel einfügen

Datei in `games/<kategorie>/` legen und auf `main` pushen (oder auf GitHub hochladen). Fertig.

- Ein Spiel als eine Datei: `games/arcade/snake.html`
- Ein Spiel mit eigenen Dateien: `games/arcade/snake/index.html`
- Neue Kategorie: einfach einen neuen Ordner in `games/` anlegen

Der Name kommt aus dem `<title>` des Spiels, sonst aus dem Dateinamen.

**Bereich:** Neue Spiele stehen in Plyon Games. Soll eins nach Arcade, den Dateinamen in `games/arcade.txt` eintragen. Spiele mit `assets/arcade.js` oder `assets/retro.js` landen dort von alleine.

**Beschreibung (optional):** eine Zeile `meinspiel: Worum es geht` in `games/infos.txt`.

**Handy (optional):** Spiele ohne Touch-Steuerung in `games/nur-tastatur.txt` eintragen, dann steht auf dem Handy „Nur Tastatur“ dabei. Wird ein Spiel auf dem Handy abgeschnitten, hilft `<meta name="plyon:size" content="400x560">` im Kopf der Datei.

**Mehrere Fassungen:** Gleicher Dateiname in `games/gegen-den-Bot/`, `games/zu-zweit/`, `games/zu-dritt/` und `games/zu-viert/` ergibt ein einziges Spiel. Online unter Freunden gehen nur Fassungen, die in `games/online.txt` stehen.

**Eigenes Cover (optional):** Bild mit dem Namen des Spiels neben die Datei legen, bei Spielordnern `cover` in den Ordner. In Plyon Games hochkant als `.webp` (440 x 660), in Arcade als `.png` (116 x 112). Ohne Bild steht der Titel auf einer Farbe, in Arcade entsteht ein Pixel-Muster. Breites Bild und Schriftzug baut `tools/bilder/bau.cjs`.

## Einmalig einrichten

Settings → Pages → Source: **GitHub Actions**.

## Lokal testen

```
node tools/build.mjs
python3 -m http.server
```
