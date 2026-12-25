// Gerüst für kleine 2D-Spiele: Leinwand, Menü, Anzeige, Ton, Effekte, Steuerung, Rekord. Als Skript im <head> laden (nach icons.js).
// const A = Arcade({ name, titel, farbe, hilfe, w, h (oder flaeche + form), modi, anzeige, pad, wahlHoehe + knopf (Antwortknöpfe unter dem Feld, A.knoepfe), start, schritt, male, taste, tipp, los })
// hilfe: {Text am PC|Text am Handy} zeigt je nach Gerät das Passende.
// reise: [{ n: 'Welt', t: 'ein Satz', level: [{ ziel: 'Rette 8 Leute', tipp: 'Neu: …', s: [Punkte für 2, für 3 Sterne], …eigene Werte }] }] gibt den Modus „Reise“ (steht im Menü vorn).
//   Sterne: A.geschafft(leben) zählt Leben als Sterne, sonst Punkte aus s; sterne: 'Satz' erklärt es am Ende, wenn welche fehlen.
//   Im Level steht A.level (sonst null), das Spiel zeigt mit A.ziel(ist, soll) den Stand und ruft A.geschafft(sterne?) oder A.ende(text). Der erste eigene Modus (sonst „Endlos“) zählt für die Bestenliste.
// kraefte: { id: { n: 'Name', t: 'was sie macht', b: 'Zeichen', max: 3 } }: A.waehle(danach) hält an und lässt eine von dreien aussuchen, A.kraft.id sagt, wie oft man sie hat. kraftNeu(id) wird dabei aufgerufen.
// Das Spiel rechnet immer 60 Schritte pro Sekunde, egal wie schnell der Bildschirm ist. Vorlage: games/arcade/mirror.html
function Arcade(o) {
  const LEVEL = (o.reise || []).flatMap((w, welt) => w.level.map((l, i) => ({ ...l, welt, name: `${welt + 1}-${i + 1}` }))), haupt = o.modi ? Object.keys(o.modi)[0] : LEVEL.length ? 'endlos' : '';
  if (LEVEL.length) o.modi = { reise: ['Reise', `${LEVEL.length} Level mit Sternen`], ...(o.modi || { endlos: ['Endlos', o.endlos || 'Für die Bestenliste'] }) };
  const root = new URL('.', Arcade.src), el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
  const lies = (k, v) => { try { return localStorage.getItem(k) ?? v; } catch { return v; } }, merk = (k, v) => { try { localStorage.setItem(k, v); } catch { /* privat */ } };
  const ICON = {
    ton: 'M1 5h3l4-3v12l-4-3H1zM10 5h1v1h1v4h-1v1h-1zM12 3h1v1h1v2h1v4h-1v2h-1v1h-1v-2h1v-2h1V7h-1V5h-1z', stumm: 'M1 5h3l4-3v12l-4-3H1zM10 5h2v1h1v1h1V6h1V5h1v2h-1v2h1v2h-1v-1h-1V9h-1v1h-1v1h-2V9h1V7h-1z',
    pause: 'M3 2h4v12H3zM9 2h4v12H9z', links: 'M10 2v12H8v-1H7v-1H6v-1H5v-1H4V9H3V7h1V6h1V5h1V4h1V3h1V2z',
  };
  const jeNachGeraet = t => t.replace(/\{([^|{}]*)\|([^{}]*)\}/g, (_, pc, handy) => matchMedia('(pointer:coarse)').matches ? handy : pc);
  const svg = (n, dreh = 0) => `<svg viewBox="0 0 16 16" width="24" height="24" fill="currentColor" style="rotate:${dreh}deg"><path d="${ICON[n]}"/></svg>`;

  document.head.append(el('style', { textContent: `
@font-face{font-family:Pixel;src:url(${root}fonts/pixelify.woff2) format("woff2");font-weight:400 700;unicode-range:U+20-2F,U+3A-17F}
@font-face{font-family:Figtree;src:url(${root}fonts/figtree.woff2) format("woff2");font-weight:300 900}
:root{--a:${o.farbe || '#6fe8d5'};--gold:#e8b84e;--cream:#f3e9d2;--ink:#05070f;--mute:#a3aecb;color-scheme:dark}
*{box-sizing:border-box;margin:0}[hidden]{display:none!important}
body{height:100dvh;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#0b1020;color:var(--cream);font:500 15px/1.4 Figtree,system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none}
button{font:600 18px/1 Pixel,Figtree,sans-serif;color:var(--cream);border:0;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
button:focus-visible{outline:3px solid #fff;outline-offset:3px}
#kopf{height:46px;display:flex;align-items:center;gap:clamp(10px,3.5vw,20px)}
#kopf small{display:block;font-size:12px;line-height:1;color:var(--mute);margin-bottom:3px;white-space:nowrap}
#kopf b{display:block;height:21px;font:700 21px/1 Figtree,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}
#kopf .herz{display:flex;gap:3px;align-items:center}
.herz i{width:18px;height:16px;background:#2c3b69;clip-path:polygon(11% 0,39% 0,39% 13%,61% 13%,61% 0,89% 0,89% 13%,100% 13%,100% 50%,89% 50%,89% 63%,78% 63%,78% 75%,66% 75%,66% 88%,57% 88%,57% 100%,43% 100%,43% 88%,34% 88%,34% 75%,22% 75%,22% 63%,11% 63%,11% 50%,0 50%,0 13%,11% 13%)}
.herz .da{background:#ff5a5f}
#kopf button{flex:none;width:44px;height:44px;padding:0;display:grid;place-items:center;background:#24305a;box-shadow:inset 0 -4px #151d3b}
#kopf .luecke{flex:1}#kopf.voll{gap:clamp(7px,2.2vw,20px)}#kopf.voll b{font-size:18px}#kopf.voll .herz i{width:14px;height:13px}#kopf.voll .herz{gap:2px}
#feld{position:relative;flex:none;box-shadow:0 0 0 4px var(--ink),0 0 0 8px #2c3b69}
#feld canvas{display:block;width:100%;height:100%;image-rendering:pixelated}
#menu{position:fixed;inset:0;z-index:5;overflow:auto;display:grid;place-items:center;padding:16px;background:rgba(11,16,32,.84);touch-action:pan-y}
#menu>div{width:min(440px,100%);text-align:center}
h1{font:500 clamp(26px,min(12.5vmin,calc(150vw/${Math.max(8, ...o.titel.split(' ').map(w => w.length))})),66px)/1 Pixel,sans-serif;color:var(--a);text-shadow:4px 4px 0 var(--ink);text-wrap:balance}
#text{margin:12px auto 16px;font-size:16px;max-width:400px;text-wrap:pretty}#text b{font-size:20px;color:var(--gold)}
#modi{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px;margin-bottom:12px}
#modi button{min-height:48px;padding:8px;font:700 15px/1.15 Figtree,sans-serif;background:#24305a;box-shadow:inset 0 -4px #151d3b,0 0 0 3px var(--ink)}
#modi small{display:block;margin-top:3px;font:500 12px/1.25 Figtree,sans-serif;color:var(--mute)}
#modi [aria-pressed=true]{background:var(--a);color:var(--ink)}#modi [aria-pressed=true] small{color:#1b2238}
#los{margin:6px 0;padding:17px 34px;font-size:22px;color:#2a1c08;background:var(--gold);box-shadow:inset 0 4px #f7d98a,inset 0 -4px #b7842f,0 0 0 4px var(--ink)}
#los:active,#modi button:active,#kopf button:active{transform:translateY(3px)}
#reise{margin:0 0 12px;padding:10px;background:#151d3b;box-shadow:0 0 0 3px var(--ink)}
#reise header{display:grid;grid-template-columns:44px 1fr 44px;align-items:center;margin-bottom:8px}#reise header button{height:44px;background:none;display:grid;place-items:center}#reise header button:disabled{opacity:.25}
#reise header b{display:block;font:500 20px/1.1 Pixel,sans-serif;color:var(--a)}#reise header small{font-size:13px;color:var(--mute)}
#reise>div{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}#reise>div button{min-height:46px;padding:4px 0 5px;font:700 17px/1.1 Figtree,sans-serif;background:#24305a;box-shadow:inset 0 -4px #151d3b}#reise>div button:disabled{opacity:.35}#reise>div [aria-pressed=true]{background:var(--a);color:var(--ink)}
.st{display:flex;justify-content:center;gap:2px;margin-top:3px}.st i{width:9px;height:9px;background:#0b1020;clip-path:polygon(50% 0,65% 35%,100% 38%,74% 62%,82% 100%,50% 79%,18% 100%,26% 62%,0 38%,35% 35%)}.st .da{background:var(--gold)}[aria-pressed=true] .st i:not(.da){background:rgb(5 7 15/.35)}[aria-pressed=true] .st .da{background:#7a4b00}
#text .st{gap:8px;margin:4px 0 12px}#text .st i{width:44px;height:44px;background:#24305a}#text .st .da{background:var(--gold);animation:stern .3s backwards steps(5)}#text .st i:nth-child(2){animation-delay:.18s}#text .st i:nth-child(3){animation-delay:.36s}@keyframes stern{from{scale:0}70%{scale:1.3}}
#kraft{display:grid;gap:10px}#kraft button{display:grid;grid-template-columns:46px 1fr;gap:2px 12px;align-items:center;min-height:70px;padding:10px 14px;text-align:left;background:#24305a;box-shadow:inset 0 -4px #151d3b,0 0 0 3px var(--ink)}#kraft button:hover,#kraft button:focus-visible{background:#33427a}
#kraft i{grid-row:1/3;font:normal 34px/1 Figtree;text-align:center;color:var(--a)}#kraft b{font:700 17px/1.2 Figtree,sans-serif}#kraft small{font:500 14px/1.3 Figtree,sans-serif;color:var(--mute)}
#habe{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 14px;margin-bottom:14px;font-size:14px;color:var(--mute)}
#hinweis{position:absolute;z-index:2;left:50%;top:8px;translate:-50%;width:max-content;max-width:calc(100% - 16px);padding:7px 12px;background:rgb(5 7 15/.88);color:var(--cream);font-size:15px;line-height:1.35;text-align:center;text-wrap:balance;pointer-events:none;transition:opacity .25s}#hinweis.weg{opacity:0}
#hinweis.zeile{position:static;translate:none;flex:none;display:grid;align-content:center;height:36px;max-width:none;padding:0 4px;background:none;font-size:14px;line-height:18px;overflow:hidden}#hinweis.zeile.ruhig{color:var(--mute)}
@media (prefers-reduced-motion:reduce){#text .st .da{animation:none}}
#pad{display:none;width:100%;gap:8px;padding:0 10px max(10px,env(safe-area-inset-bottom));justify-content:space-between;align-items:end;touch-action:none}
#pad div{display:flex;gap:8px}
#pad button{width:clamp(44px,16.4vw,84px);height:64px;padding:0;font-size:clamp(14px,4.2vw,18px);display:grid;place-items:center;background:#24305a;box-shadow:inset 0 -5px #151d3b,0 0 0 4px var(--ink);touch-action:none}
#pad .an{background:var(--gold);color:#2a1c08;box-shadow:inset 0 -5px #b7842f,0 0 0 4px var(--ink)}
#wahl{flex:none;display:grid;gap:8px;touch-action:manipulation}
#wahl button{min-width:0;padding:4px 6px;display:grid;place-content:center;gap:3px;font:700 clamp(16px,4.6vw,20px)/1.1 Figtree,sans-serif;background:#24305a;box-shadow:inset 0 -4px #151d3b,0 0 0 3px var(--ink)}
#wahl small{font:700 13px/1 Figtree,sans-serif;color:var(--mute);white-space:nowrap}
#wahl button:active{transform:translateY(3px)}#wahl .gut{background:#3f9d55;box-shadow:inset 0 -4px #245c33,0 0 0 3px var(--ink)}#wahl .falsch{background:#b52a45;box-shadow:inset 0 -4px #6b1628,0 0 0 3px var(--ink)}#wahl .aus{opacity:.35}#wahl button small{color:inherit;opacity:.85;font-size:16px}
@media (pointer:coarse){#pad:not(:empty){display:flex}body:has(#pad:not(:empty)){justify-content:space-between;padding-top:6px}#pad .m{color:var(--a)}
@media (orientation:landscape){#pad{position:fixed;inset:auto 0 0}}}` }));

  const anzeige = o.anzeige || { punkte: 'Punkte', rekord: 'Rekord' }, werte = {}, kopf = el('div', { id: 'kopf', className: Object.keys(anzeige).length > 4 ? 'voll' : '' });
  for (const k in anzeige) { const w = el(k === 'leben' ? 'b' : 'b', { className: k === 'leben' ? 'herz' : '' }); werte[k] = w; if (k === 'rekord') w.style.color = 'var(--gold)'; kopf.append(el('div', {}, el('small', { textContent: anzeige[k] }), w)); }
  const knopfTon = el('button', { ariaLabel: 'Ton' }), knopfPause = el('button', { ariaLabel: 'Pause', innerHTML: svg('pause') });
  kopf.append(el('span', { className: 'luecke' }), knopfTon, knopfPause);
  const cv = el('canvas'), feld = el('div', { id: 'feld' }, cv), g = cv.getContext('2d'), pad = el('div', { id: 'pad' }), wahl = el('div', { id: 'wahl' });
  const titel = el('h1'), text = el('p', { id: 'text' }), modi = el('div', { id: 'modi' }), los = el('button', { id: 'los' });
  const reise = el('div', { id: 'reise', hidden: true }), kraft = el('div', { id: 'kraft', hidden: true }), habe = el('div', { id: 'habe', hidden: true }), tipp = el('div', { id: 'hinweis', className: 'weg' }); feld.append(tipp);
  const menu = el('div', { id: 'menu' }, el('div', {}, titel, text, habe, modi, reise, kraft, los));

  let modus = lies(o.name + '_modus'), ton = lies('arcade_ton', '1') === '1', punkte = 0, teile = [], spruch = [], ruettel = 0, blitz = null, ac, letzte = 0, rest = 0, uhr = 0, endText = '', vorher = 0, tippUhr = 0, danach = null, sieg = 0;
  if (o.modi && !(modus in o.modi)) modus = Object.keys(o.modi)[0];
  let geholt = []; try { geholt = JSON.parse(lies(o.name + '_reise', '[]')); } catch { /* kaputt */ }
  let nr = Math.max(0, LEVEL.findIndex((_, i) => !geholt[i])), welt = LEVEL[nr]?.welt ?? 0;
  const offen = i => i === 0 || !!geholt[i - 1] || !!geholt[i], sterneZeile = n => `<span class="st">${[1, 2, 3].map(i => `<i class="${i <= n ? 'da' : ''}"></i>`).join('')}</span>`;
  const schluessel = () => o.name + '_best' + (o.modi && modus !== haupt ? '_' + modus : ''), rekord = () => +lies(schluessel(), 0) || 0;
  const taste = new Set(), an = (...c) => c.some(k => taste.has(k));

  const A = {
    g, spiel: o, W: 0, H: 0, t: 0, lauf: 'menu', taste, zeiger: { x: 0, y: 0, da: false, neu: false },
    get modus() { return modus; }, get links() { return an('ArrowLeft', 'KeyA'); }, get rechts() { return an('ArrowRight', 'KeyD'); }, get hoch() { return an('ArrowUp', 'KeyW'); }, get runter() { return an('ArrowDown', 'KeyS'); },
    level: null, kraft: {}, get punkte() { return punkte; }, get rekord() { return rekord(); },
    zahl: (a, b) => a + Math.random() * (b - a), ganz: (a, b) => a + Math.floor(Math.random() * (b - a + 1)), wahl: l => l[Math.random() * l.length | 0], mitte: (v, a, b) => Math.max(a, Math.min(b, v)),
    zeig(k, v) { const w = werte[k]; if (!w) return; if (k === 'leben') { const n = Math.max(v, A.maxLeben || 3); if (n > 4) return w.replaceChildren(el('i', { className: 'da' }), String(v)); if (w.children.length !== n) w.replaceChildren(...Array.from({ length: n }, () => el('i'))); [...w.children].forEach((h, i) => { h.className = i < v ? 'da' : ''; }); } else if (w.textContent !== String(v)) w.textContent = v; },
    plus(n, x, y, farbe) { punkte += n; A.zeig('punkte', punkte); if (!A.level && punkte > rekord()) { merk(schluessel(), punkte); A.zeig('rekord', punkte); if (vorher > 0 && !A.jubel) { A.jubel = true; A.sag(A.W / 2, A.H * .3, 'Neuer Rekord!', '#ffd166', 16, 90); A.klang('level'); } } if (x !== undefined) A.sag(x, y, '+' + n, farbe); },
    ton(f, dauer = .1, art = 'square', laut = .07, zu = 0, spaet = 0) {
      if (!ton || !ac) return; const q = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + spaet;
      q.type = art; q.frequency.setValueAtTime(Math.max(20, f), t); if (zu) q.frequency.exponentialRampToValueAtTime(Math.max(20, zu), t + dauer); v.gain.setValueAtTime(laut, t); v.gain.exponentialRampToValueAtTime(.0001, t + dauer); q.connect(v).connect(ac.destination); q.start(t); q.stop(t + dauer);
    },
    rausch(dauer = .3, laut = .2, tief = 900) {
      if (!ton || !ac) return; const b = ac.createBuffer(1, ac.sampleRate * dauer, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const q = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); q.buffer = b; f.type = 'lowpass'; f.frequency.value = tief; v.gain.value = laut; q.connect(f).connect(v).connect(ac.destination); q.start();
    },
    klang(n, h = 0) {
      const s = 1 + h * .06;
      if (n === 'muenze') { A.ton(880 * s, .07, 'square', .06); A.ton(1318 * s, .12, 'square', .06, 0, .06); } else if (n === 'treffer') A.ton(320 * s, .08, 'square', .07, 180); else if (n === 'sprung') A.ton(300 * s, .12, 'square', .06, 640 * s);
      else if (n === 'boom') { A.rausch(.35, .22, 700); A.ton(140, .3, 'sawtooth', .09, 40); } else if (n === 'extra') [523, 784, 1047].forEach((f, i) => A.ton(f, .11, 'triangle', .1, 0, i * .06)); else if (n === 'level') [523, 659, 784, 1047].forEach((f, i) => A.ton(f, .15, 'triangle', .1, 0, i * .08)); else if (n === 'aus') A.ton(330, .6, 'sawtooth', .1, 45); else if (n === 'schuss') A.ton(900, .08, 'square', .04, 220);
    },
    funken(x, y, farben, n = 12, kraft = 2, fall = .04) { farben = [].concat(farben); for (let i = 0; i < n && teile.length < 400; i++) { const a = Math.random() * 7, v = kraft * (.25 + Math.random()); teile.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 18 + Math.random() * 18, f: farben[i % farben.length], fall }); } },
    sag(x, y, t, farbe = '#ffd166', gross = 12, dauer = 45) { spruch.push({ x, y, t: String(t), farbe, gross, z: dauer, voll: dauer }); if (spruch.length > 14) spruch.shift(); },
    // Antwortknöpfe unter dem Feld: [{ t: 'Text', u: 'klein darunter', art: 'gut' | 'falsch' | 'aus' }], gedrückt ruft das Spiel knopf(nr) auf, am PC auch mit 1 bis 9
    knoepfe(liste, spalten = 2) { wahl.style.gridTemplateColumns = `repeat(${spalten},1fr)`; wahl.replaceChildren(...liste.map((k, i) => { const b = el('button', { textContent: k.t, className: k.art || '', tabIndex: -1 }); if (k.u) b.append(el('small', { textContent: k.u })); b.onclick = () => { b.blur(); if (A.lauf === 'spiel') o.knopf(i); }; return b; })); },
    ruettel(n) { ruettel = Math.max(ruettel, n); }, blitz(farbe = '#fff', n = 6) { blitz = { farbe, z: n, voll: n }; },
    kreis(x, y, r, f) { g.fillStyle = f; x = Math.round(x); y = Math.round(y); for (let j = -Math.floor(r); j <= r; j++) { const b = Math.round(Math.sqrt(r * r - j * j)); if (b > 0) g.fillRect(x - b, y + j, b * 2, 1); } },
    ring(x, y, r, f, dick = 1) { g.fillStyle = f; const n = Math.max(12, r * 6 | 0); for (let i = 0; i < n; i++) { const a = i / n * 6.2832; g.fillRect(Math.round(x + Math.cos(a) * r - dick / 2), Math.round(y + Math.sin(a) * r - dick / 2), dick, dick); } },
    linie(x, y, x2, y2, f, dick = 1) { g.fillStyle = f; const n = Math.ceil(Math.max(Math.abs(x2 - x), Math.abs(y2 - y), 1)); for (let i = 0; i <= n; i++) g.fillRect(Math.round(x + (x2 - x) * i / n - dick / 2), Math.round(y + (y2 - y) * i / n - dick / 2), dick, dick); },
    // Pixelbild aus Zeilen: Farben nach Buchstaben, Punkt = leer
    bild(zeilen, farben) { const F = { w: '#ffffff', k: '#0b1020', r: '#ff5a5f', R: '#b52a45', o: '#ff9a3d', y: '#ffd166', Y: '#d9891f', g: '#a5ec6a', G: '#4fae6a', b: '#6fc8ff', B: '#2f7fe0', p: '#b48cff', P: '#7a4fd0', s: '#d5def2', S: '#7d92cc', n: '#a88d66', N: '#7a5a3c', t: '#6fe8d5', T: '#2fb5a8', m: '#ff9bb0', ...farben }; const c = el('canvas', { width: Math.max(...zeilen.map(z => z.length)), height: zeilen.length }), x = c.getContext('2d'); zeilen.forEach((z, j) => [...z].forEach((q, i) => { if (F[q]) { x.fillStyle = F[q]; x.fillRect(i, j, 1, 1); } })); return c; },
    setz(b, x, y, dreh = 0, mal = 1, spiegel = 1) { g.save(); g.translate(Math.round(x), Math.round(y)); if (dreh) g.rotate(dreh); g.scale(mal * spiegel, mal); g.imageSmoothingEnabled = false; g.drawImage(b, -Math.floor(b.width / 2), -Math.floor(b.height / 2)); g.restore(); },
    // Spielkarte, Mitte bei x/y: farbe 0 Herz, 1 Karo, 2 Pik, 3 Kreuz, wert als Text; zu = Rückseite, grau = gerade nicht spielbar, rand = Farbe des Rahmens
    karte(x, y, farbe, wert, { b = 34, h = 48, zu, grau, rand } = {}) {
      const F = this.farben4 ||= [['.rr.rr.', 'rrrrrrr', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], ['...r...', '..rrr..', '.rrrrr.', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], ['...k...', '..kkk..', '.kkkkk.', 'kkkkkkk', 'kkkkkkk', '...k...', '..kkk..'], ['..kkk..', '..kkk..', 'kkkkkkk', 'kkkkkkk', 'kk.k.kk', '...k...', '..kkk..']].map(z => A.bild(z, { r: '#d9384a', k: '#232845' }));
      x = Math.round(x - b / 2); y = Math.round(y - h / 2); g.fillStyle = rand || '#05070f'; g.fillRect(x - 1, y + 1, b + 2, h - 2); g.fillRect(x + 1, y - 1, b - 2, h + 2); if (rand) g.fillRect(x - 2, y + 2, b + 4, h - 4);
      if (zu) { g.fillStyle = '#f3e9d2'; g.fillRect(x, y, b, h); g.fillStyle = '#b52a45'; g.fillRect(x + 2, y + 2, b - 4, h - 4); g.fillStyle = '#e0687a'; for (let j = 0; j < h - 8; j += 4) for (let i = j / 4 % 2 * 2; i < b - 8; i += 4) g.fillRect(x + 4 + i, y + 4 + j, 2, 2); return; }
      g.fillStyle = grau ? '#b4b0ae' : '#fffaf0'; g.fillRect(x, y, b, h); g.fillStyle = grau ? '#9a9694' : '#e0d6c4'; g.fillRect(x, y + h - 2, b, 2); const gr = Math.max(10, Math.min(15, h * .29)) | 0; g.font = `800 ${gr}px Figtree,sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = farbe < 2 ? '#d9384a' : '#232845'; g.fillText(wert, x + 3, y + gr * .62 + 1); A.setz(F[farbe], x + b - 6, y + 7, 0, 1); A.setz(F[farbe], x + b / 2 + 1, y + h * .64, 0, h > 58 ? 3 : h > 36 ? 2 : 1);
    },
    schrift(t, x, y, farbe = '#f3e9d2', gross = 12, lage = 'center') { g.font = `700 ${gross}px Figtree,sans-serif`; g.textAlign = lage; g.textBaseline = 'middle'; g.fillStyle = '#05070f'; g.fillText(t, x + 1, y + 1); g.fillStyle = farbe; g.fillText(t, x, y); },
    sterne(n = 60, tempo = 0) { const W = A.W, H = A.H; for (let i = 0; i < n; i++) { const e = i % 3, z = Math.sin(i * 12.9898) * 43758.5453, q = Math.sin(i * 78.233) * 12543.123, x = (z - Math.floor(z)) * W, y = ((q - Math.floor(q)) * H + A.t * tempo * (e + 1) / 3) % H; g.fillStyle = ['#2c3b69', '#4f63a3', '#7d92cc'][e]; if (e < 2 || (A.t + i * 9) % 120 > 12) g.fillRect(x | 0, y | 0, 1, e === 2 && i % 2 ? 2 : 1); } },
    ende(t = '') { if (A.lauf !== 'spiel') return; A.lauf = 'aus'; endText = t; sieg = 0; uhr = 55; for (const k of taste) loslassen(k); },
    // Reise: Level geschafft. Ohne Zahl entscheiden die Punkte (level.s) über die Sterne
    geschafft(sterne, t = '') { if (A.lauf !== 'spiel') return; const [a, b] = A.level?.s || [0, 0]; sieg = A.mitte(sterne ?? 1 + (punkte >= a) + (punkte >= b), 1, 3); A.lauf = 'aus'; endText = t; uhr = 60; A.klang('level'); A.funken(A.W / 2, A.H * .4, ['#ffd166', o.farbe || '#6fe8d5', '#fff'], 50, 4); for (const k of taste) loslassen(k); },
    ziel(ist, soll) { if (!A.level) return; werte.rekord && (werte.rekord.textContent = `${Math.min(ist, soll)}/${soll}`); },
    hinweis(t, dauer = 280) { tippUhr = dauer; tippZeigen(t); },
    // Eine von drei Kräften aussuchen, das Spiel steht so lange still
    waehle(dann, titelText = 'Such dir was aus') {
      const L = Object.entries(o.kraefte || {}).filter(([k, v]) => (A.kraft[k] || 0) < (v.max ?? 1) && !(v.wenn && !v.wenn())), drei = []; while (L.length && drei.length < 3) drei.push(L.splice(Math.random() * L.length | 0, 1)[0]);
      if (!drei.length || A.lauf !== 'spiel') return dann?.();
      const nimm = k => { A.kraft[k] = (A.kraft[k] || 0) + 1; o.kraftNeu?.(k); A.klang('extra'); A.lauf = 'spiel'; menu.hidden = true; letzte = performance.now(); rest = 0; danach = null; dann?.(); };
      if (A.auto) return nimm(drei[0][0]); // Testlauf
      A.lauf = 'wahl'; taste.clear(); A.zeiger.da = false; danach = drei.map(([k]) => () => nimm(k)); zeigMenue(titelText, '', ''); modi.hidden = reise.hidden = los.hidden = true; kraft.hidden = false; const seit = performance.now();
      kraft.replaceChildren(...drei.map(([k, v]) => { const n = A.kraft[k] || 0, b = el('button', {}, el('i', { textContent: v.b || '' }), el('b', { textContent: v.n + (n ? ` ${n + 1}` : '') }), el('small', { textContent: v.t })); b.onclick = () => performance.now() - seit > 260 && nimm(k); return b; }));
    },
    test(m, i = 0) { modus = m; nr = i; welt = LEVEL[i]?.welt ?? 0; menu.hidden = true; neu(); A.lauf = 'spiel'; }, get sieg() { return A.lauf !== 'spiel' && sieg; }, anzahl: LEVEL.length, // für Tests
    dunkel(x, y, r, farbe = 'rgba(3,8,20,.8)') { g.fillStyle = farbe; g.beginPath(); g.rect(0, 0, A.W, A.H); g.moveTo(x + r, y); g.arc(x, y, r, Math.PI * 2, 0, true); g.fill(); }, // alles dunkel bis auf einen Lichtkreis
    balken(x, y, b, h, teil, farbe = '#ff5a5f') { g.fillStyle = '#05070f'; g.fillRect(x - 1, y - 1, b + 2, h + 2); g.fillStyle = '#2c3b69'; g.fillRect(x, y, b, h); g.fillStyle = farbe; g.fillRect(x, y, Math.round(b * A.mitte(teil, 0, 1)), h); },
    hol: (k, v) => { try { return JSON.parse(lies(o.name + '_' + k, null)) ?? v; } catch { return v; } }, leg: (k, v) => merk(o.name + '_' + k, JSON.stringify(v)),
    pause() { if (A.lauf !== 'spiel') return; A.lauf = 'pause'; taste.clear(); zeigMenue('Pause', o.pausenText?.() ?? `Punkte: <b>${punkte}</b>`, 'Weiter'); modi.hidden = reise.hidden = true; zeigKraft(); },
  };
  const loslassen = k => { taste.delete(k); };
  // Hinweis in einer eigenen Zeile über dem Feld, damit er nichts verdeckt. Danach steht dort ruhig die Aufgabe. Nur auf sehr flachen Bildschirmen liegt er kurz im Bild
  let zeile = false;
  function tippZeigen(t) { const l = !t && zeile && A.level; tipp.innerHTML = l ? `Level ${l.name}: ${jeNachGeraet(l.ziel || '')}` : jeNachGeraet(t); tipp.className = (zeile ? 'zeile ' : '') + (t ? '' : l ? 'ruhig' : 'weg'); }

  addEventListener('plyon:finger', () => groesse());
  function groesse() {
    if (!feld.isConnected) return; const eigen = LEVEL.length > 0 && innerHeight >= 560; if (eigen !== zeile) { zeile = eigen; if (eigen) feld.before(tipp); else feld.append(tipp); tipp.classList.toggle('zeile', eigen); }
    const padH = pad.children.length && matchMedia('(pointer:coarse)').matches && innerHeight > innerWidth ? 88 : 0, bw = innerWidth - 20, bh = innerHeight - 46 - 34 - padH - (o.wahlHoehe ? o.wahlHoehe + 14 : 0) - (zeile ? 46 : 0);
    if (A.lauf === 'menu' || !A.W) { let [w, h] = [o.w, o.h]; if (o.flaeche) { const [a, b] = o.form || [.62, 1.5], v = A.mitte(bw / bh, a, b); w = Math.round(Math.sqrt(o.flaeche * v) / 2) * 2; h = Math.round(w / v / 2) * 2; } if (w !== A.W || h !== A.H) { A.W = cv.width = w; A.H = cv.height = h; o.masse?.(); } }
    const s = Math.min(bw / A.W, bh / A.H, o.maxMal || 4); feld.style.width = A.W * s + 'px'; feld.style.height = A.H * s + 'px'; kopf.style.width = tipp.style.width = Math.min(bw, Math.max(A.W * s, 340)) + 'px'; if (!zeile) tipp.style.width = ''; if (o.wahlHoehe) { wahl.style.width = Math.min(bw, Math.max(A.W * s + 8, 340), 640) + 'px'; wahl.style.height = o.wahlHoehe + 'px'; }
  }
  function zeigMenue(t, x, k) { titel.textContent = t; text.innerHTML = x; los.textContent = k; menu.hidden = false; menu.scrollTop = 0; modi.hidden = !o.modi; reise.hidden = !LEVEL.length || modus !== 'reise'; kraft.hidden = habe.hidden = true; los.hidden = !k; }
  function zeigKraft() { const L = Object.entries(A.kraft); habe.hidden = !L.length; habe.replaceChildren(...L.map(([k, n]) => el('span', { textContent: `${o.kraefte[k].b || ''} ${o.kraefte[k].n}${n > 1 ? ' ' + n : ''}` }))); }
  function reiseZeigen() {
    if (!LEVEL.length) return; const w = o.reise[welt], L = LEVEL.map((l, i) => [l, i]).filter(([l]) => l.welt === welt), summe = L.reduce((a, [, i]) => a + (geholt[i] | 0), 0), geh = d => { const b = el('button', { innerHTML: svg('links', d < 0 ? 0 : 180), ariaLabel: d < 0 ? 'Welt davor' : 'Nächste Welt', disabled: !o.reise[welt + d] }); b.onclick = () => { welt += d; reiseZeigen(); }; return b; };
    reise.replaceChildren(el('header', {}, geh(-1), el('div', {}, el('b', { textContent: w.n }), el('small', { textContent: `${summe} von ${L.length * 3} Sternen` })), geh(1)),
      el('div', {}, ...L.map(([, i], j) => { const b = el('button', { textContent: j + 1, ariaPressed: i === nr, disabled: !offen(i), ariaLabel: `Level ${LEVEL[i].name}, ${geholt[i] | 0} Sterne` }); b.insertAdjacentHTML('beforeend', sterneZeile(geholt[i] | 0)); b.onclick = () => { nr = i; reiseZeigen(); vorschau(); if (A.lauf === 'menu') neu(); }; return b; })));
    reise.hidden = modus !== 'reise';
  }
  const vorschau = () => { const l = LEVEL[nr]; if (modus === 'reise' && l && A.lauf === 'menu') { los.textContent = 'Spielen'; titel.textContent = o.titel; text.innerHTML = `<strong>Level ${l.name}:</strong> ${jeNachGeraet(l.ziel || '')}`; } };
  function neu() {
    punkte = 0; teile = []; spruch = []; ruettel = 0; blitz = null; A.jubel = false; A.t = 0; taste.clear(); Object.assign(A.zeiger, { da: false, neu: false, bewegt: -99 });
    A.kraft = {}; A.level = modus === 'reise' ? LEVEL[nr] : null; A.nr = nr; sieg = 0; if (werte.rekord) werte.rekord.previousSibling.textContent = A.level ? 'Ziel' : anzeige.rekord;
    A.hinweis('', 0); vorher = rekord(); A.zeig('punkte', 0); A.zeig('rekord', A.level ? A.level.name : vorher); o.start(modus);
  }
  function beginne() {
    try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { /* kein Ton */ }
    if (A.lauf === 'pause') A.lauf = 'spiel'; else if (A.lauf === 'menu') { groesse(); if (sieg && LEVEL[nr + 1] && modus === 'reise') { nr++; welt = LEVEL[nr].welt; } neu(); A.lauf = 'spiel'; if (A.level) A.hinweis(A.level.tipp || A.level.ziel || '', A.level.tipp ? 420 : 200); o.los?.(); } else return;
    menu.hidden = true; los.blur(); A.ton(440, .08); letzte = performance.now(); rest = 0;
  }
  function modiZeigen() {
    if (o.modi) modi.replaceChildren(...Object.entries(o.modi).map(([k, [n, t]]) => { const b = el('button', { textContent: n, ariaPressed: k === modus }); if (t) b.append(el('small', { textContent: t })); b.onclick = () => { modus = k; merk(o.name + '_modus', k); sieg = 0; modiZeigen(); if (k === 'reise') vorschau(); else { titel.textContent = o.titel; text.innerHTML = jeNachGeraet(o.hilfe); } neu(); }; return b; }));
    reiseZeigen();
    knopfTon.innerHTML = svg(ton ? 'ton' : 'stumm'); knopfTon.ariaPressed = ton;
  }
  function schritt() {
    A.t++;
    for (const p of teile) { p.x += p.vx; p.y += p.vy; p.vx *= .97; p.vy = p.vy * .97 + p.fall; p.z--; } teile = teile.filter(p => p.z > 0);
    for (const p of spruch) { p.y -= .35; p.z--; } spruch = spruch.filter(p => p.z > 0);
    if (tippUhr > 0 && A.lauf === 'spiel' && !--tippUhr) tippZeigen(''); if (ruettel > 0) ruettel--; if (blitz && --blitz.z <= 0) blitz = null;
    if (A.lauf === 'spiel') { o.schritt(); A.zeiger.neu = false; }
    else if (A.lauf === 'aus' && --uhr <= 0) { A.lauf = 'menu'; A.hinweis('', 0); if (A.level) return reiseEnde(); const r = rekord(); parent.postMessage({ type: 'plyon:score', score: punkte, mode: modus }, '*'); // Bestenliste, siehe games/bestenlisten.txt
      zeigMenue(o.endTitel?.(punkte) || (punkte > vorher ? 'Neuer Rekord!' : 'Vorbei'), `${endText ? endText + '<br>' : ''}Punkte: <b>${punkte}</b> &nbsp; Rekord: <b>${r}</b>`, 'Nochmal'); los.focus({ preventScroll: true }); }
  }
  function reiseEnde() {
    const alt = geholt[nr] | 0; if (sieg > alt) { geholt[nr] = sieg; for (let i = 0; i < nr; i++) geholt[i] ??= 0; merk(o.name + '_reise', JSON.stringify(geholt)); }
    const letztes = sieg && !LEVEL[nr + 1], l = LEVEL[nr]; reiseZeigen();
    zeigMenue(sieg ? letztes ? 'Reise geschafft!' : 'Geschafft!' : 'Fast!', (sieg ? sterneZeile(sieg) : '') + `${endText ? endText + '<br>' : ''}${sieg ? sieg < 3 && l.s ? `Punkte: <b>${punkte}</b>, für ${sieg + 1} Sterne brauchst du ${l.s[sieg - 1]}` : `Punkte: <b>${punkte}</b>${sieg < 3 && o.sterne ? '<br>' + o.sterne : ''}` : `Level ${l.name}: ${jeNachGeraet(l.ziel || '')}`}`, sieg && !letztes ? 'Weiter' : 'Noch mal'); los.focus({ preventScroll: true });
  }
  function zeichne() {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = o.grund || '#0b1020'; g.fillRect(0, 0, A.W, A.H);
    if (ruettel) g.translate((Math.random() - .5) * ruettel * .7 | 0, (Math.random() - .5) * ruettel * .7 | 0);
    g.save(); o.male(g); g.restore();
    for (const p of teile) { g.fillStyle = p.f; const n = p.z > 14 ? 2 : 1; g.fillRect(p.x | 0, p.y | 0, n, n); }
    for (const p of spruch) { g.globalAlpha = Math.min(1, p.z / 12); g.font = `700 ${p.gross}px Figtree,sans-serif`; const b = Math.min(A.W / 2, g.measureText(p.t).width / 2 + 4); A.schrift(p.t, A.mitte(p.x, b, A.W - b), Math.max(8, p.y), p.farbe, p.gross); } g.globalAlpha = 1;
    if (blitz) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = .5 * blitz.z / blitz.voll; g.fillStyle = blitz.farbe; g.fillRect(0, 0, A.W, A.H); g.globalAlpha = 1; }
  }
  function bildlauf(jetzt) {
    requestAnimationFrame(bildlauf); rest += Math.min(jetzt - letzte, 100); letzte = jetzt; let n = 0;
    while (rest >= 15.9 && n++ < 6) { rest = Math.max(0, rest - 1000 / 60); if (A.lauf !== 'pause') schritt(); }
    if (n) zeichne();
  }

  // Tasten
  const druecke = (c, wieder) => { if (A.lauf !== 'spiel') return; if (!wieder) { taste.add(c); const z = /^(?:Digit|Numpad)([1-9])$/.exec(c); if (z && z[1] <= wahl.children.length) o.knopf(z[1] - 1); o.taste?.(c); } };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) { if (e.code !== 'Space' || A.lauf === 'spiel' || document.activeElement === document.body) e.preventDefault(); }
    if (e.repeat) return;
    if (['Escape', 'KeyP', 'KeyH'].includes(e.code)) return A.lauf === 'pause' ? beginne() : A.pause();
    if (A.lauf === 'wahl') { const z = /^(?:Digit|Numpad)([1-3])$/.exec(e.code); if (z) danach?.[z[1] - 1]?.(); return; }
    if (A.lauf !== 'spiel') { if ((e.code === 'Space' || e.code === 'Enter') && !menu.hidden && document.activeElement?.tagName !== 'BUTTON') beginne(); return; }
    druecke(e.code);
  });
  addEventListener('keyup', e => loslassen(e.code)); addEventListener('blur', () => { taste.clear(); A.zeiger.da = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) A.pause(); });
  // Maus und Finger, in Feld-Koordinaten
  const orte = e => { const r = cv.getBoundingClientRect(); if (!r.width) return; A.zeiger.x = (e.clientX - r.left) / r.width * A.W; A.zeiger.y = (e.clientY - r.top) / r.height * A.H; A.zeiger.finger = e.pointerType !== 'mouse'; };
  addEventListener('pointerdown', e => { if (A.lauf !== 'spiel' || e.target.closest('button') || pad.contains(e.target)) return; orte(e); A.zeiger.da = A.zeiger.neu = true; A.zeiger.nr = e.pointerId; o.tipp?.(A.zeiger.x, A.zeiger.y); });
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' && (!A.zeiger.da || e.pointerId !== A.zeiger.nr)) return; orte(e); A.zeiger.bewegt = A.t; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (A.zeiger.da && e.pointerId === A.zeiger.nr) { A.zeiger.da = false; o.auf?.(A.zeiger.x, A.zeiger.y); } });
  // Tasten auf dem Bildschirm: pad: 'ArrowLeft ArrowRight | Space=Sprung'
  if (o.pad) for (const teil of o.pad.split('|')) pad.append(el('div', {}, ...teil.trim().split(/\s+/).filter(Boolean).map(z => {
    const [c, n] = z.split('='), b = el('button', { className: n ? 'm' : '', tabIndex: -1, ariaLabel: n || c }); if (n) b.textContent = n.replace(/_/g, ' '); else b.innerHTML = svg('links', { ArrowLeft: 0, ArrowUp: 90, ArrowRight: 180, ArrowDown: 270 }[c]);
    const hoch = () => { b.classList.remove('an'); loslassen(c); }; b.onpointerdown = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* schon weg */ } b.classList.add('an'); druecke(c); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = hoch; b.oncontextmenu = e => e.preventDefault(); return b;
  })));

  los.onclick = beginne; knopfPause.onclick = () => A.pause(); knopfTon.onclick = () => { ton = !ton; merk('arcade_ton', ton ? '1' : '0'); modiZeigen(); knopfTon.blur(); };
  addEventListener('resize', groesse);
  // Erst wenn das Spiel fertig geladen ist (das Skript steht unter dem Aufruf)
  const fertig = () => { document.title = o.titel; document.body.append(kopf, feld, ...(o.wahlHoehe ? [wahl] : []), pad, menu); groesse(); modiZeigen(); neu(); zeigMenue(o.titel, jeNachGeraet(o.hilfe), 'Spielen'); if (nr) vorschau(); requestAnimationFrame(t => { letzte = t; bildlauf(t); }); };
  setTimeout(fertig);
  window.plyonDuell?.(() => A.lauf === 'spiel' || A.lauf === 'aus' ? { score: punkte, mode: modus } : null, m => { if (A.lauf !== 'menu' || !o.modi) return; m = m in o.modi ? m : haupt; modus = m; if (menu.isConnected) { modiZeigen(); titel.textContent = o.titel; text.innerHTML = jeNachGeraet(o.hilfe); reise.hidden = m !== 'reise'; neu(); } });
  return A;
}
Arcade.src = document.currentScript.src;
