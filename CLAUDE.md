# Plyon Games

Statische Seite ohne Framework und ohne Abhängigkeiten.

- **Neues Spiel:** Datei unverändert nach `games/<kategorie>/<name>.html` legen (mit eigenen Dateien: `games/<kategorie>/<name>/index.html`). Mehr ist nicht nötig. Spieldateien nicht komplett lesen, `index.html` und `assets/` nicht anfassen.
- Beschreibung in der Spielebox: eine Zeile `<name>: Text` in `games/infos.txt` (oder `<meta name="plyon:info" content="…">` im Spiel). Bei neuen Spielen eine kurze ergänzen.
- `games.json` wird von `tools/build.mjs` erzeugt und beim Veröffentlichen immer neu gebaut. Nach neuen Spielen lokal bauen und mit einchecken.
- Handy: Spiele ohne Touch-Steuerung als `<kategorie>/<name>` in `games/nur-tastatur.txt` eintragen. Ist ein Spiel auf dem Handy abgeschnitten, `<meta name="plyon:size" content="BREITExHÖHE">` (Mindestgröße in px) in den Kopf setzen, der Player verkleinert es dann passend.
- Mehrspieler-Spiele (Kennung `plyon:mp:`) startet der Player gegen den Computer, eine Online-Gegenstelle gibt es hier nicht.
- Prüfen: `node --test tools/build.test.mjs && node tools/build.mjs`
- `assets/scene.js` Hintergrund und Automat, `assets/cover.js` automatische Cover, `assets/box.js` geöffnete Spielebox, `assets/reviews.js` Sterne und Kommentare (Server-Adresse in `assets/config.js`, leer = nur im Browser), `assets/insert.js` Startanimation (Modul in Konsole), `assets/app.js` Regale, Suche, Player.
- `server/`: Cloudflare Worker mit SQLite im Durable Object, muss im kostenlosen Plan bleiben. Cloudflare veröffentlicht ihn selbst bei Änderungen auf `main`. Admin-Seite unter `/admin`, Passwort als Secret `ADMIN_KEY` nur bei Cloudflare. Prüfen: `cd server && npm install && npm test`. Was gespeichert wird, steht in `datenschutz.html`, bei Änderungen mitziehen.
