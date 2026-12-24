import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import vm from 'node:vm';
import { insert } from './speicher.mjs';
import { addedDates, scan } from './build.mjs';

test('findet Spiele, Kategorien, Titel und Cover', () => {
  const root = mkdtempSync(join(tmpdir(), 'plyon-'));
  const put = (p, s = '') => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); };
  put('games/arcade/snake.html', '<title>Snake &amp; Co</title>');
  put('games/arcade/snake.png');
  put('games/arcade/mein-spiel.html', '<title>Document</title>');
  put('games/puzzle/block/index.html', "<meta content='Knobeln' name='plyon:category'><meta name='plyon:size' content='600x500'><title>Block</title>");
  put('games/puzzle/block/cover.webp');
  put('games/puzzle/block/hilfe.html');
  put('games/puzzle/solo/solo.html', '<title>Solo</title>');
  put('games/puzzle/retro/index.html', '<title>Retro</title><script src="../../../assets/arcade.js"></script>');
  put('games/arcade.txt', '# Hinweis\nsnake\npuzzle/block\nweg\n');
  put('games/puzzle/kaputt/a.html'); put('games/puzzle/kaputt/b.html');
  put('games/zu-zweit/duell.webp'); put('games/zu-zweit/duell-breit.webp'); put('games/zu-zweit/duell-schrift.webp');
  put('games/puzzle/retro/breit.webp'); put('games/ordner/breit.webp');
  put('games/farben.txt', '# Hinweis: x\nduell: #a1b2c3 #000000\nordner: #123456 oben\nlose: rot\nsnake: #ffffff\n');
  put('games/zu-zweit/duell.html', "<title>Duell</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/nur-tastatur.txt', 'arcade/snake\n');
  put('games/gegen-den-Bot/duell.html', '<title>Duell Solo</title>');
  put('games/zu-viert/duell.html', "<title>Duell zu viert</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/zu-dritt/allein.html', "<title>Allein</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/zu-viert/malen.html', "<title>Malen</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/online.txt', '# Hinweis\nzu-zweit/duell\nzu-viert/duell\narcade/snake 2-3\nzu-viert/malen 2-4\n');
  put('games/einstellungen.txt', '# Hinweis: x=Y: 1\nsnake: quatsch\nduell: runden=Runden: 3, 5*; blut=Blut: ja, nein*; @ansicht=Ansicht: 3D, 2D\nzu-viert/duell: ziel=Ziel: 7\n');
  put('games/optionen.txt', 'gegen-den-Bot/duell: bot=Bot: leicht, mittel*\nblock: ton=Ton: ja*, nein\n');
  put('games/infos.txt', '# Hinweis: nichts\nduell: Zwei gegen: alle\nlose: x\npuzzle/block: Klötze\n');
  put('games/studios.txt', '# Hinweis: *\nA & B: *\nZwei Leute: duell, puzzle/block, gibtsnicht\n');
  put('games/bestenlisten.txt', '# Hinweis: x\nblock: Zeit\nlose: Punkte | a=Ruhig, b=Drei = viel\nweg: Punkte\n');
  put('games/lose.html', '<title>NACHTFAHRT 2</title><meta name="plyon:info" content="Eigener Text">');
  put('games/ordner/index.html');
  const { games, warnings } = scan(root, addedDates('@2026-02-02\n\ngames/zu-viert/duell.html\ngames/lose.html\n@2026-01-01\n\ngames/zu-zweit/duell.html\ngames/arcade/snake.html\ngames/lose.html\n'));
  const by = Object.fromEntries(games.map(g => [g.id, g]));
  assert.equal(games.length, 10);
  assert.deepEqual(games.filter(g => g.arcade).map(g => g.id).sort(), ['arcade/snake', 'puzzle/block', 'puzzle/retro']);
  assert.deepEqual(by['arcade/snake'], { id: 'arcade/snake', title: 'Snake & Co', category: 'Action', path: 'games/arcade/snake.html', cover: 'games/arcade/snake.png', keys: true, arcade: true, online: { 2: 'games/arcade/snake.html', 3: 'games/arcade/snake.html' }, settings: { 2: [], 3: [] }, studio: 'A & B', added: '2026-01-01' });
  assert.deepEqual([by['puzzle/block'].board, by['lose'].board, by['ordner'].board], [{ unit: 'Zeit', low: true }, { unit: 'Punkte', modes: [['a', 'Ruhig'], ['b', 'Drei = viel']] }, undefined]);
  assert.deepEqual([by['lose'].added, by['ordner'].added], ['2026-01-01', new Date().toISOString().slice(0, 10)]);
  assert.equal(by['arcade/mein-spiel'].title, 'Mein Spiel');
  assert.equal(by['puzzle/block'].category, 'Knobeln');
  assert.deepEqual(by['puzzle/block'].size, [600, 500]);
  assert.deepEqual(by['puzzle/block'].options, [{ key: 'ton', name: 'Ton', values: [true, false], std: true }]);
  assert.equal(by['lose'].options, undefined);
  assert.equal(by['puzzle/block'].cover, 'games/puzzle/block/cover.webp');
  assert.equal(by['puzzle/solo/solo'].path, 'games/puzzle/solo/solo.html');
  assert.equal(by['lose'].category, 'Sonstige');
  assert.equal(by['ordner'].title, 'Ordner');
  assert.equal(by['lose'].title, 'Nachtfahrt 2');
  assert.deepEqual([by['ordner'].wide, by['ordner'].logo, by['ordner'].color, by['ordner'].top, by['lose'].color, by['puzzle/retro'].wide], ['games/ordner/breit.webp', undefined, '#123456', true, undefined, undefined]);
  assert.deepEqual(by['zu-zweit/duell'], { id: 'zu-zweit/duell', title: 'Duell', category: 'Multiplayer', path: 'games/gegen-den-Bot/duell.html', info: 'Zwei gegen: alle', cover: 'games/zu-zweit/duell.webp', wide: 'games/zu-zweit/duell-breit.webp', logo: 'games/zu-zweit/duell-schrift.webp', color: '#a1b2c3', shade: '#000000', studio: 'Zwei Leute', added: '2026-01-01', options: [{ key: 'bot', name: 'Bot', values: ['leicht', 'mittel'], std: 'mittel' }],
    online: { 2: 'games/zu-zweit/duell.html', 4: 'games/zu-viert/duell.html' }, also: ['gegen-den-Bot/duell', 'zu-viert/duell'],
    settings: { 2: [{ key: 'runden', name: 'Runden', values: [3, 5], std: 5 }, { key: 'blut', name: 'Blut', values: [true, false], std: false }, { key: 'ansicht', name: 'Ansicht', values: ['3D', '2D'], std: '3D', own: true }],
      4: [{ key: 'ziel', name: 'Ziel', values: [7], std: 7 }] } });
  assert.deepEqual([by['zu-viert/malen'].category, by['zu-viert/malen'].mp, Object.keys(by['zu-viert/malen'].online)], ['Multiplayer', true, ['2', '3', '4']]);
  assert.equal(by['zu-dritt/allein'].category, 'Gegen den Bot');
  assert.equal(by['zu-dritt/allein'].mp, true);
  assert.equal(by['lose'].mp, undefined);
  assert.equal(by['zu-zweit/duell'].info, 'Zwei gegen: alle');
  assert.equal(by['lose'].info, 'Eigener Text');
  assert.equal(by['puzzle/block'].info, 'Klötze');
  assert.equal(by['puzzle/block'].studio, 'Zwei Leute');
  assert.equal(warnings.length, 5);
});

// So viel Browser, wie speicher.js zum Laden braucht
const browser = (mehr, pfad = 'games/a.html', window = {}) => {
  const klassen = new Set();
  window.matchMedia ??= q => ({ matches: /coarse|min-width:0px/.test(q) });
  return {
    window, URL, navigator: { maxTouchPoints: 0 }, performance, klassen,
    document: { baseURI: `https://x.de/${pfad}`, styleSheets: [], documentElement: { classList: { toggle: (k, an) => an ? klassen.add(k) : klassen.delete(k) } } },
    MutationObserver: class { observe() {} }, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
    addEventListener() {}, dispatchEvent() {}, ...mehr,
  };
};

test('speicher.js: jedes Spiel hat seinen eigenen Speicher', () => {
  const tag = '<script src="../../assets/speicher.js"></script>';
  assert.equal(insert('<!doctype html><html><head><title>x</title></head>', tag), `<!doctype html><html><head>\n${tag}<title>x</title></head>`);
  assert.equal(insert('<p>ohne Kopf</p>', tag), `${tag}\n<p>ohne Kopf</p>`);
  assert.equal(insert(insert('<head></head>', tag), tag), insert('<head></head>', tag));

  const code = readFileSync(new URL('../assets/speicher.js', import.meta.url), 'utf8');
  const echt = () => { // so klein wie nötig, aber mit den Schlüsseln als Eigenschaften wie im Browser
    const s = {};
    for (const [n, f] of Object.entries({ getItem: k => Object.hasOwn(s, k) ? s[k] : null, setItem: (k, v) => { s[k] = String(v); }, removeItem: k => { delete s[k]; } })) Object.defineProperty(s, n, { value: f });
    return s;
  };
  const topf = echt(), spiel = pfad => { const window = { localStorage: topf, sessionStorage: echt() }; vm.runInNewContext(code, browser({}, `Plyon-Games/games/${pfad}`, window)); return window.localStorage; };
  topf.setItem('save', 'fremd'); topf.setItem('rekord', '7'); topf.setItem('plyon.favs', '[]');
  const a = spiel('arcade/a.html'), b = spiel('puzzle/b/index.html');
  assert.equal(a.getItem('save'), null);
  a.setItem('save', 'A'); b.save = 'B';
  assert.deepEqual([a.getItem('save'), b.getItem('save'), a.length, a.key(0)], ['A', 'B', 1, 'save']);
  assert.equal(a.getItem('rekord'), '7'); // alter Stand zieht einmal um
  assert.equal(b.getItem('rekord'), null);
  a.clear();
  assert.deepEqual([a.getItem('save'), a.getItem('rekord'), b.save, 'nix' in b], [null, null, 'B', false]);
  assert.equal(a.getItem('plyon.favs'), '[]');
  topf.setItem('plyon.session', 'geheim'); a.removeItem('plyon.session');
  assert.deepEqual([a.getItem('plyon.session'), topf.getItem('plyon.session')], [null, 'geheim']); // die Anmeldung geht Spiele nichts an
});

test('speicher.js: ein kurzer Tipp mit dem zweiten Finger wird zum Klick', () => {
  const code = readFileSync(new URL('../assets/speicher.js', import.meta.url), 'utf8'), hoert = {};
  vm.runInNewContext(code, browser({ setTimeout: f => f(), MouseEvent: class { constructor(type) { this.type = type; } }, addEventListener: (t, f) => { hoert[t] = f; } }));
  let klicks = 0;
  const target = { tagName: 'BUTTON', isConnected: true, dispatchEvent: () => klicks++ };
  const tipp = ({ finger = 2, ms = 80, weg = 0, selbst = false }) => {
    const t = { identifier: 9, clientX: 5, clientY: 5, target };
    hoert.touchstart({ changedTouches: [t], touches: Array(finger), timeStamp: 0, defaultPrevented: selbst });
    hoert.touchend({ changedTouches: [{ ...t, clientX: 5 + weg }], touches: Array(finger - 1), timeStamp: ms });
    return klicks;
  };
  assert.equal(tipp({}), 1);
  assert.equal(tipp({ finger: 1 }), 1); // den schickt der Browser selbst
  assert.equal(tipp({ ms: 900 }), 1);
  assert.equal(tipp({ weg: 40 }), 1);
  assert.equal(tipp({ selbst: true }), 1); // das Spiel hat die Berührung schon verarbeitet
});

test('speicher.js: merkt sich die letzten Fehler für "Problem melden"', () => {
  const code = readFileSync(new URL('../assets/speicher.js', import.meta.url), 'utf8'), hoert = {}, window = {};
  vm.runInNewContext(code, browser({ addEventListener: (t, f) => { hoert[t] = f; } }, undefined, window));
  const wirf = message => hoert.error({ message, filename: 'https://x.de/games/a.html?v=1', lineno: 3, colno: 7 });
  wirf('kaputt'); wirf('kaputt');
  hoert.error({ target: { tagName: 'IMG', src: 'https://x.de/weg.png' } });
  hoert.unhandledrejection({ reason: new Error('nein') });
  assert.deepEqual([...window.plyonFehler], ['kaputt (a.html:3:7)', 'Nicht geladen: https://x.de/weg.png', 'nein']);
  for (let i = 0; i < 9; i++) wirf(i + 'x'.repeat(400));
  wirf('letzter');
  assert.deepEqual([window.plyonFehler.length <= 5, window.plyonFehler.at(-1), window.plyonFehler[2].length], [true, 'letzter (a.html:3:7)', 250]);
});

test('speicher.js: Finger schaltet Touch-Knöpfe ein, Maus und Tastatur schalten sie aus', () => {
  const code = readFileSync(new URL('../assets/speicher.js', import.meta.url), 'utf8'), hoert = {}, gemeldet = [];
  const merk = { 'plyon.finger': '0' }; // die Seite hat "Spielen" mit der Maus gesehen
  const b = browser({ addEventListener: (t, f) => { hoert[t] = f; }, dispatchEvent: e => gemeldet.push(e.detail), sessionStorage: { getItem: k => merk[k] ?? null, setItem: (k, v) => { merk[k] = v; } } });
  vm.runInNewContext(code, b);
  const stand = () => [b.window.plyonFinger(), [...b.klassen].join(), b.navigator.maxTouchPoints, merk['plyon.finger']];
  const maus = [false, 'mit-maus', 0, '0'], finger = [true, 'mit-finger', 1, '1'];
  assert.deepEqual(stand(), maus);
  hoert.pointerdown({ isTrusted: false, pointerType: 'touch' }); assert.deepEqual(stand(), maus); // vom Spiel nachgemacht
  hoert.pointerdown({ isTrusted: true, pointerType: 'touch' }); assert.deepEqual(stand(), finger);
  hoert.pointermove({ isTrusted: true, pointerType: 'mouse', movementX: 90, movementY: 0 }); assert.deepEqual(stand(), finger); // gleich nach dem Tippen
  hoert.keydown({ isTrusted: true, target: { tagName: 'INPUT' } }); assert.deepEqual(stand(), finger); // Bildschirmtastatur
  hoert.keydown({ isTrusted: true, target: { tagName: 'BODY' } }); assert.deepEqual(stand(), maus);
  assert.deepEqual(gemeldet, [true, false]);
});
