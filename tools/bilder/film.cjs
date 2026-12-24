// Filme für den Hintergrund der Anmeldung: node tools/bilder/film.cjs <name> <h|q> nimmt eine Szene auf (roh/film-<name>-<h|q>.mp4), node tools/bilder/film.cjs fertig modern|arcade schneidet daraus assets/anmelden/.
// Vorher im Hauptordner: python3 -m http.server 8170. Die Uhr im Spiel läuft von Hand, Bild für Bild, darum ist der Film flüssig, auch wenn der Rechner langsam ist. Aufgenommen wird nur die Leinwand, ohne Anzeigen.
const { chromium } = require('playwright'), fs = require('fs'), { execFileSync } = require('child_process');
const FPS = 24, SEK = 5.4, BLENDE = .7, ROH = __dirname + '/roh/', ZIEL = __dirname + '/../../assets/anmelden/';
const party = (spiel, t = 4) => ({ spiel, los: t => { const G = Party.da, W = G.W, echt = W.bild; G.test.auto = true; W.bild = () => {}; document.querySelector('.sp-start .haupt').click(); __lauf(() => G.phase === 'lauf' && G.t >= t, 4000); W.bild = echt; }, wert: t });
// Kernschutz: Der Computer zielt selbst, dazu gleich ein paar Fähigkeiten und eine spätere Welle
const kern = (spiel, sek) => ({ spiel, los: sek => { document.querySelector('.sp-start .haupt').click(); const echt = W.bild; W.bild = () => {}; const karte = () => document.querySelector('.sp-karte')?.click(); window.__vor = () => { karte(); const Z = N.Z; Z.hp = Math.max(Z.hp, 3); const a = Kern.bot({ ...Z, energie: 0 }); if (a !== null) Z.ziel = a; }; __lauf(() => N.Z.t >= sek, 9000); W.bild = echt; }, wert: sek });
// Arcade: Der Computer steuert mit A.zeiger oder tippt, sek = so weit im Spiel
const pixel = (spiel, sek, vor) => ({ spiel, pixel: true, los: ([sek, vor]) => { document.querySelector('#los').click(); __lauf(() => A.lauf === 'spiel', 60); window.__vor = (0, eval)('(' + vor + ')'); __lauf(() => A.t >= sek * 60, 99999); if (A.lauf !== 'spiel') throw new Error('schon vorbei'); }, wert: [sek, vor.toString()] });
const SZENEN = {
  'rocket-drift': pixel('arcade/rocket-drift', 25, () => { const o = tore[0]; zeit = 14; ich.blink = 0; ich.leben = 3; Object.assign(A.zeiger, { da: true, x: o.x + (o.x - ich.x) * .1 - ich.vx * 12, y: o.y + (o.y - ich.y) * .1 - ich.vy * 12 }); }),
  'apple-worm': pixel('arcade/apple-worm', 20, () => { ich.l = Math.max(ich.l, 60); let b = null, n = 1e9; for (const a of aepfel) { const w = Math.atan2(a.y - ich.y, a.x - ich.x) - ich.w, d = Math.hypot(a.x - ich.x, a.y - ich.y) * (1.2 - Math.cos(w)); if (d < n) { n = d; b = a; } } for (const w of wuermer) if (w !== ich && !w.weg) for (const q of [w, ...w.p]) { const x = q.x ?? q[0], y = q.y ?? q[1]; if (Math.hypot(x - ich.x, y - ich.y) < 45) b = { x: 2 * ich.x - x, y: 2 * ich.y - y }; } Object.assign(A.zeiger, { da: true, x: b.x - kam.x + A.W / 2, y: b.y - kam.y + A.H / 2 }); }),
  'shiny-diamond': pixel('arcade/shiny-diamond', 25, () => { tot = () => {}; const t = tore.find(t => t.x > ich.x - 14), m = t ? t.m : A.H / 2, v = ich.y + ich.v * 5 - m; if (Math.abs(v) > 9 && Math.sign(v) === ich.s) dreh(); }),
  'bubble-pop': pixel('arcade/bubble-pop', 40, () => { if (A.t % 16) return; const b = blasen.filter(b => !b.weg && b.y < A.H * .62 && !/bombe|stachel|igel|qualle|mine/.test(b.art)).sort((a, b) => a.y - b.y)[0]; if (b) __tipp(b.x, b.y); }),
  orbit: pixel('arcade/orbit', 40, () => { leben = 3; const nah = (x, y) => kometen.some(k => !(k.warte > 0) && [0, 8, 16, 24].some(n => Math.hypot(k.x + k.vx * n - x, k.y + k.vy * n - y) < 30)); let w = null; if (nah(erde.x, erde.y)) w = erde.w + (window.__s ??= 1) * .7; else { const s = staub.map(s => [Math.abs(Math.atan2(Math.sin(Math.atan2(s.y - M.y, s.x - M.x) - erde.w), Math.cos(Math.atan2(s.y - M.y, s.x - M.x) - erde.w))), s]).sort((a, b) => a[0] - b[0])[0]; if (s) return Object.assign(A.zeiger, { da: true, x: s[1].x, y: s[1].y }); w = erde.w + .4; } Object.assign(A.zeiger, { da: true, x: M.x + Math.cos(w) * M.r, y: M.y + Math.sin(w) * M.r }); }),
  trainswitch: pixel('puzzle/trainswitch', 75, () => { const hin = (e, f) => e.halt !== undefined ? e.halt === f : e.aus.some(g => hin(g.zu, f)); for (const w of weichen) { const z = zuege.filter(z => z.gleis.zu === w).sort((a, b) => (a.gleis.l - a.s) - (b.gleis.l - b.s))[0]; if (z && !w.fest && z.gleis.l - z.s < 60 && !hin(w.aus[w.an ? 1 : 0].zu, z.f)) w.an = !w.an; } }),
  schneewalze: party('zu-viert/schneewalze'), brandungsritt: party('zu-viert/brandungsritt'), nussflitzer: party('zu-viert/nussflitzer'), dinohupf: party('zu-viert/dinohupf'), lianenflug: party('zu-dritt/lianenflug'), heuhatz: party('zu-dritt/heuhatz', 9),
};
const SCHNITT = { modern: ['brandungsritt', 'nussflitzer', 'dinohupf', 'schneewalze', 'lianenflug', 'heuhatz'], arcade: ['apple-worm', 'rocket-drift', 'bubble-pop', 'trainswitch', 'orbit', 'shiny-diamond'] };

const uhr = () => {
  let t = 1000, n = 0; const wartet = new Map(), start = 1.75e12;
  performance.now = () => t; Date.now = () => start + t;
  window.requestAnimationFrame = f => { wartet.set(++n, f); return n; }; window.cancelAnimationFrame = i => wartet.delete(i);
  window.__tick = ms => { t += ms; const jetzt = [...wartet.values()]; wartet.clear(); window.__vor?.(); for (const f of jetzt) f(t); };
  window.__tipp = (x, y) => { const c = A.cv ?? document.querySelector('#feld canvas'), r = c.getBoundingClientRect(), o = { bubbles: true, pointerId: 1, pointerType: 'touch', clientX: r.left + x / A.W * r.width, clientY: r.top + y / A.H * r.height }; for (const n of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(n, o)); };
  window.__lauf = (bis, max) => { for (let i = 0; i < max && !bis(); i++) __tick(1000 / 60); if (!bis()) throw new Error('kam nicht so weit'); };
};
async function aufnahme(name, art) {
  const s = SZENEN[name], [width, height] = art === 'h' ? [480, 854] : [960, 540], ordner = fs.mkdtempSync(require('os').tmpdir() + '/film-');
  const br = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] }), p = await br.newPage({ viewport: { width, height } });
  try {
    p.on('pageerror', e => console.log('FEHLER', e.message.slice(0, 200)));
    await p.addInitScript(uhr); if (s.pixel) { await p.addInitScript(() => { window.__pixel = true; }); await p.route('**/assets/arcade.js*', async r => { const a = await r.fetch(); r.fulfill({ response: a, body: (await a.text()).replace('o.form || [.62, 1.5]', '[.5, 1.8]') }); }); } await p.goto(`http://127.0.0.1:8170/games/${s.spiel}.html`); await p.waitForFunction(() => document.querySelector('canvas') && document.readyState === 'complete', null, { polling: 100 }); await p.waitForTimeout(800);
    for (let i = 0; i < 5; i++) await p.evaluate(() => __tick(16));
    await p.evaluate(([f, w]) => (0, eval)('(' + f + ')')(w), [s.los.toString(), s.wert]);
    for (let i = 0; i < 20; i++) await p.evaluate(() => { for (let k = 0; k < 3; k++) __tick(1000 / 60); });
    for (let i = 0; i < FPS * (s.sek ?? SEK); i++) {
      const bild = await p.evaluate(([ms, w, h]) => { __tick(ms); const alle = [...document.querySelectorAll('canvas')].filter(c => c.clientWidth > 100), cv = alle.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0], z = window.__cv ??= Object.assign(document.createElement('canvas'), { width: w, height: h }), g = z.getContext('2d'); const k = Math.max(w / cv.width, h / cv.height); g.imageSmoothingEnabled = !window.__pixel; g.drawImage(cv, (w - cv.width * k) / 2, (h - cv.height * k) / 2, cv.width * k, cv.height * k); return z.toDataURL('image/jpeg', .93); }, [1000 / FPS, width, height]);
      fs.writeFileSync(`${ordner}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(bild.split(',')[1], 'base64'));
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', FPS, '-i', ordner + '/%04d.jpg', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', `${ROH}film-${name}-${art}.mp4`]);
    console.log(name, art, 'fertig');
  } finally { await br.close(); fs.rmSync(ordner, { recursive: true }); }
}
// Hintereinander mit weichen Übergängen. Das Ende blendet in den Anfang über, damit die Schleife nicht springt.
function schnitt(bereich) {
  fs.mkdirSync(ZIEL, { recursive: true });
  for (const art of ['q', 'h']) {
    const teile = SCHNITT[bereich], ein = [...teile, teile[0]].flatMap(n => ['-i', `${ROH}film-${n}-${art}.mp4`]), len = SEK - BLENDE;
    let f = '', vor = '[0:v]'; for (let i = 1; i <= teile.length; i++) { f += `${vor}[${i}:v]xfade=transition=fade:duration=${BLENDE}:offset=${(len * i).toFixed(3)}[v${i}];`; vor = `[v${i}]`; }
    f += `${vor}trim=start=${BLENDE}:end=${(len * teile.length + BLENDE).toFixed(3)},setpts=PTS-STARTPTS[o]`;
    const aus = `${ZIEL}${bereich}-${art}`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...ein, '-filter_complex', f, '-map', '[o]', '-an', '-c:v', 'libx264', '-profile:v', 'main', '-crf', bereich === 'arcade' ? '30' : '31', '-preset', 'veryslow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', aus + '.mp4']);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', aus + '.mp4', '-frames:v', '1', '-q:v', '6', aus + '.jpg']);
    console.log(aus.split('/').pop(), fs.statSync(aus + '.mp4').size >> 10, 'KB');
  }
}
const [, , was, art] = process.argv;
if (was === 'fertig') schnitt(art); else aufnahme(was, art).catch(e => { console.log('ABBRUCH', was, art, e.message.slice(0, 300)); process.exit(1); });
