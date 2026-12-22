# Plyon Games

Statische Seite ohne Framework und ohne Abhängigkeiten.

- **Neues Spiel:** Datei unverändert nach `games/<kategorie>/<name>.html` legen (mit eigenen Dateien: `games/<kategorie>/<name>/index.html`). Mehr ist nicht nötig. Spieldateien nicht komplett lesen, `index.html` und `assets/` nicht anfassen.
- Beschreibung in der Spielebox: eine Zeile `<name>: Text` in `games/infos.txt` (oder `<meta name="plyon:info" content="…">` im Spiel). Bei neuen Spielen eine kurze ergänzen.
- `games.json` wird von `tools/build.mjs` erzeugt und beim Veröffentlichen immer neu gebaut. Nach neuen Spielen lokal bauen und mit einchecken.
- Handy: Spiele ohne Touch-Steuerung als `<kategorie>/<name>` in `games/nur-tastatur.txt` eintragen. Ist ein Spiel auf dem Handy abgeschnitten, `<meta name="plyon:size" content="BREITExHÖHE">` (Mindestgröße in px) in den Kopf setzen, der Player verkleinert es dann passend.
- Retro-Look für ein Spiel: `assets/retro.js` als erstes Skript im Kopf (macht aus dem Canvas grobe Pixel in Seitenfarben, Optionen stehen im Kopf der Datei), `assets/retro.css` als Letztes im Kopf (Schrift, Knöpfe, Menüs, Akzentfarbe `--a`). Vorlage: `games/arcade/stack.html`.
- Mehrspieler: Fassungen desselben Spiels liegen unter gleichem Dateinamen in `games/gegen-den-Bot/`, `zu-zweit/`, `zu-dritt/`, `zu-viert/` und werden beim Bauen zu einer Box. Alleine startet die Bot-Fassung, sonst läuft das Spiel (Kennung `plyon:mp:`) gegen den Computer.
- Online: Fassungen in `games/online.txt` (eine Zeile `zu-dritt/name`, oder `karten/name 2-4`, wenn eine Datei alleine und online kann) bekommen den Multiplayer-Tag und in der Box „Mit Freunden“. `assets/online.js` (Spielerzahl, Warteraum, Teilen, Vermittlung per postMessage), `server/src/room.js` (ein Durable Object je Raum, schickt immer den ganzen Stand, Platz 1 beginnt immer). Vor dem Eintragen mit so vielen Browsern wie Spielern testen.
- Warteraum: Nur der Host (wer den Raum aufmacht) stellt ein und startet. Einstellungen je Spiel in `games/einstellungen.txt` (Aufbau steht im Kopf der Datei), das Spiel bekommt sie als `settings` in `plyon:mp:start`. Nur Werte eintragen, die das Spiel auch liest.
- Prüfen: `node --test tools/build.test.mjs && node tools/build.mjs`
- `assets/scene.js` Hintergrund und Automat, `assets/cover.js` automatische Cover, `assets/box.js` geöffnete Spielebox, `assets/reviews.js` Sterne und Kommentare, `assets/api.js` Verbindung zum Server (Adresse in `assets/config.js`, leer = nur im Browser), `assets/insert.js` Startanimation (Modul in Konsole), `assets/app.js` Regale, Suche, Player.
- `server/`: Cloudflare Worker mit SQLite im Durable Object, muss im kostenlosen Plan bleiben. Cloudflare veröffentlicht ihn selbst bei Änderungen auf `main`. Admin-Seite unter `/admin`, Passwort als Secret `ADMIN_KEY` nur bei Cloudflare. Prüfen: `cd server && npm install && npm test`. Was gespeichert wird, steht in `datenschutz.html`, bei Änderungen mitziehen.
