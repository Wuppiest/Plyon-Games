# Plyon Games

HTML-Spielhalle für GitHub Pages.

## Neues Spiel einfügen

Datei in `games/<kategorie>/` legen und auf `main` pushen (oder auf GitHub hochladen). Fertig.

- Ein Spiel als eine Datei: `games/arcade/snake.html`
- Ein Spiel mit eigenen Dateien: `games/arcade/snake/index.html`
- Neue Kategorie: einfach einen neuen Ordner in `games/` anlegen

Der Name kommt aus dem `<title>` des Spiels, sonst aus dem Dateinamen.

**Beschreibung (optional):** eine Zeile `meinspiel: Worum es geht` in `games/infos.txt`. Sie steht dann in der aufgeklappten Spielebox.

**Handy (optional):** Spiele ohne Touch-Steuerung in `games/nur-tastatur.txt` eintragen, dann steht auf dem Handy „Nur Tastatur“ dabei. Wird ein Spiel auf dem Handy abgeschnitten, hilft `<meta name="plyon:size" content="400x560">` im Kopf der Datei.

**Mehrere Fassungen:** Gleicher Dateiname in `games/gegen-den-Bot/`, `games/zu-zweit/`, `games/zu-dritt/` und `games/zu-viert/` ergibt eine einzige Box. Online unter Freunden gehen nur Fassungen, die in `games/online.txt` stehen.

**Eigenes Cover (optional):** `games/arcade/snake.png` neben die Datei legen, bei Spielordnern `cover.png` in den Ordner. Ohne Bild entsteht automatisch ein Pixel-Cover.

## Einmalig einrichten

Settings → Pages → Source: **GitHub Actions**.

## Lokal testen

```
node tools/build.mjs
python3 -m http.server
```
