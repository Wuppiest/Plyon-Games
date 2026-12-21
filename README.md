# Plyon Games

HTML-Spielhalle für GitHub Pages.

## Neues Spiel einfügen

Datei in `games/<kategorie>/` legen und auf `main` pushen (oder auf GitHub hochladen). Fertig.

- Ein Spiel als eine Datei: `games/arcade/snake.html`
- Ein Spiel mit eigenen Dateien: `games/arcade/snake/index.html`
- Neue Kategorie: einfach einen neuen Ordner in `games/` anlegen

Der Name kommt aus dem `<title>` des Spiels, sonst aus dem Dateinamen.

**Eigenes Cover (optional):** `games/arcade/snake.png` neben die Datei legen, bei Spielordnern `cover.png` in den Ordner. Ohne Bild entsteht automatisch ein Pixel-Cover.

## Einmalig einrichten

Settings → Pages → Source: **GitHub Actions**.

## Lokal testen

```
node tools/build.mjs
python3 -m http.server
```
