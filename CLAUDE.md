# Plyon Games

Statische Seite ohne Framework und ohne Abhängigkeiten.

- **Neues Spiel:** Datei unverändert nach `games/<kategorie>/<name>.html` legen (mit eigenen Dateien: `games/<kategorie>/<name>/index.html`). Mehr ist nicht nötig. Spieldateien nicht komplett lesen, `index.html` und `assets/` nicht anfassen.
- `games.json` wird von `tools/build.mjs` erzeugt und beim Veröffentlichen immer neu gebaut. Nach neuen Spielen lokal bauen und mit einchecken.
- Prüfen: `node --test tools/build.test.mjs && node tools/build.mjs`
- `assets/scene.js` Hintergrund und Automat, `assets/cover.js` automatische Cover, `assets/app.js` Regale, Suche, Player.
