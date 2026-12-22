import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { scan } from './build.mjs';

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
  put('games/puzzle/kaputt/a.html'); put('games/puzzle/kaputt/b.html');
  put('games/zu-zweit/duell.html', "<title>Duell</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/nur-tastatur.txt', 'arcade/snake\n');
  put('games/gegen-den-Bot/duell.html', '<title>Duell Solo</title>');
  put('games/zu-viert/duell.html', "<title>Duell zu viert</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/zu-dritt/allein.html', "<title>Allein</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/zu-viert/malen.html', "<title>Malen</title><script>parent.postMessage({type:'plyon:mp:ready'},'*')</script>");
  put('games/online.txt', '# Hinweis\nzu-zweit/duell\nzu-viert/duell\narcade/snake 2-3\nzu-viert/malen 2-4\n');
  put('games/einstellungen.txt', '# Hinweis: x=Y: 1\nsnake: quatsch\nduell: runden=Runden: 3, 5*; blut=Blut: ja, nein*; @ansicht=Ansicht: 3D, 2D\nzu-viert/duell: ziel=Ziel: 7\n');
  put('games/infos.txt', '# Hinweis: nichts\nduell: Zwei gegen: alle\nlose: x\npuzzle/block: Klötze\n');
  put('games/lose.html', '<meta name="plyon:info" content="Eigener Text">');
  put('games/ordner/index.html');
  const { games, warnings } = scan(root);
  const by = Object.fromEntries(games.map(g => [g.id, g]));
  assert.equal(games.length, 9);
  assert.deepEqual(by['arcade/snake'], { id: 'arcade/snake', title: 'Snake & Co', category: 'Arcade', path: 'games/arcade/snake.html', cover: 'games/arcade/snake.png', keys: true, online: { 2: 'games/arcade/snake.html', 3: 'games/arcade/snake.html' }, settings: { 2: [], 3: [] } });
  assert.equal(by['arcade/mein-spiel'].title, 'Mein Spiel');
  assert.equal(by['puzzle/block'].category, 'Knobeln');
  assert.deepEqual(by['puzzle/block'].size, [600, 500]);
  assert.equal(by['puzzle/block'].cover, 'games/puzzle/block/cover.webp');
  assert.equal(by['puzzle/solo/solo'].path, 'games/puzzle/solo/solo.html');
  assert.equal(by['lose'].category, 'Sonstige');
  assert.equal(by['ordner'].title, 'Ordner');
  assert.deepEqual(by['zu-zweit/duell'], { id: 'zu-zweit/duell', title: 'Duell', category: 'Multiplayer', path: 'games/gegen-den-Bot/duell.html', info: 'Zwei gegen: alle',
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
  assert.equal(warnings.length, 2);
});
