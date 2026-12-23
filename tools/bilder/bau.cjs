// Baut die Bilder für Spiele im hellen Bereich "Plyon Games": Cover hochkant, breites Bild und Schriftzug.
//
// 1. Zwei Aufnahmen aus dem Spiel ohne Menüs nach tools/bilder/roh/ legen (wird nicht eingecheckt):
//    <name>-h.jpg hochkant, ab 800 x 1200, und <name>-q.jpg quer, ab 1600 x 900 (png geht auch)
// 2. In bilder.json eine Zeile ergänzen, Schlüssel ist die ID aus games.json:
//    t   Schriftzug, | trennt die Zeilen: "Leuchtturm|wacht". Jede Zeile wird gleich breit.
//    f   Schrift, Name eines Pakets @fontsource/<f>, zum Spiel passend und möglichst je Spiel eine andere
//    h,q Ausschnitt [x, y, Zoom] in der Aufnahme, x und y von 0 bis 1 sind die Bildmitte. Beim breiten Bild gehört das Motiv nach rechts.
//    p   wo der Schriftzug auf dem Cover steht: o oben, u unten, m Mitte (my: Höhe von 0 bis 1)
//    a,b Farbe des Schriftzugs auf dem Cover und (falls anders) auf dem breiten Bild
//    c   Farbe des Spiels, die Seite nimmt sie an. Kein Lila.
//    Selten nötig: hm größte Zeilenhöhe (Anteil der Breite), n Nebel hinter dem Schriftzug auf dem Cover von 0 bis 1, nc dessen Farbe,
//    s Schattenfarbe hinter dem Schriftzug auf dem breiten Bild, sk wie stark sie abweicht, fx Filter (brightness(1.3)), over darf hochkant über den Bildrand, flip breites Bild spiegeln
// 3. node tools/bilder/bau.cjs <name …>      (ohne Namen: alle, von denen Aufnahmen da sind)
//
// Ergebnis neben dem Spiel: <name>.webp, <name>-breit.webp, <name>-schrift.webp (Spielordner: cover.webp, breit.webp, schrift.webp),
// dazu die Farben in games/farben.txt. Braucht Playwright mit Chromium und npm. Danach node tools/build.mjs.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..'), RAW = path.join(__dirname, 'roh'), FONTS = path.join(RAW, 'schriften'), PAINT = path.join(ROOT, 'games/farben.txt');
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'bilder.json'), 'utf8')), only = process.argv.slice(2);

const shot = (name, kind) => ['jpg', 'png'].map(x => path.join(RAW, `${name}-${kind}.${x}`)).find(f => fs.existsSync(f));
const uri = f => `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(f, 'base64')}`;
// Schrift holen und als CSS mit eingebetteten Dateien zurückgeben: [css, Name, Stärke]
function font(name) {
  const dir = path.join(FONTS, 'node_modules/@fontsource', name);
  if (!fs.existsSync(dir)) { fs.mkdirSync(FONTS, { recursive: true }); execFileSync('npm', ['install', '--prefix', FONTS, '--no-audit', '--no-fund', '--silent', `@fontsource/${name}`], { stdio: 'inherit' }); }
  const weight = ['900', '800', '700', '400'].find(w => fs.existsSync(path.join(dir, w + '.css'))) ?? '400';
  const css = fs.readFileSync(path.join(dir, weight + '.css'), 'utf8').replace(/url\(\.\/files\/([^)]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(dir, 'files', f), 'base64')})`);
  return [css, css.match(/font-family:\s*'([^']+)'/)[1], weight];
}

// Läuft im Browser
async function paint([s, family, weight, high, broad]) {
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('Aufnahme nicht lesbar')); i.src = src; });
  const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), rgba = (c, a) => `rgba(${c.map(Math.round)},${a})`;
  const light = c => { const [r, g, b] = hex(c).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b > .3; };
  const canvas = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; return [c, g]; };
  await document.fonts.load(`${weight} 100px "${family}"`, s.t);

  // Zeilen auf gleiche Breite bringen und eng stapeln
  function letters(W, gap) {
    const [, g] = canvas(1, 1); g.font = `${weight} 200px "${family}"`; let y = 0;
    const lines = s.t.split('|').map(t => {
      const m = g.measureText(t), w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, k = Math.min(W / w, W * (s.hm ?? .46) / h);
      const line = { t, k, x: m.actualBoundingBoxLeft * k, y: y + m.actualBoundingBoxAscent * k, w: w * k }; y += h * k + gap; return line;
    });
    return { lines, W: Math.max(...lines.map(l => l.w)), H: y - gap };
  }
  const write = (g, { lines }, x, y, color) => { g.fillStyle = color; for (const l of lines) { g.font = `${weight} ${200 * l.k}px "${family}"`; g.fillText(l.t, x + l.x, y + l.y); } };
  function crop(im, W, H, [cx, cy, zoom = 1], { over, flip } = {}) {
    const [c, g] = canvas(W, H), k = Math.max(W / im.width, H / im.height) * zoom, w = im.width * k, h = im.height * k; let x = W / 2 - cx * w, y = H / 2 - cy * h;
    x = Math.min(0, Math.max(W - w, x)); if (!over) y = Math.min(0, Math.max(H - h, y));
    if (flip) { g.translate(W, 0); g.scale(-1, 1); }
    g.filter = s.fx ?? 'none';
    if (y > 0) g.drawImage(im, 0, 0, im.width, 2, x, 0, w, y + 1); // über den Rand hinaus geht die letzte Zeile weiter
    if (y + h < H) g.drawImage(im, 0, im.height - 2, im.width, 2, x, y + h - 1, w, H - y - h + 1);
    g.drawImage(im, x, y, w, h); g.filter = 'none'; g.setTransform(1, 0, 0, 1, 0, 0); return [c, g];
  }
  // Mittlere Farbe einer Fläche und wie unruhig sie ist
  function look(g, x, y, w, h) {
    const d = g.getImageData(x | 0, y | 0, w | 0, h | 0).data, n = d.length / 4, m = [0, 0, 0]; let busy = 0;
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) m[j] += d[i + j] / n;
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) busy += Math.abs(d[i + j] - m[j]) / n / 3;
    return [m, busy];
  }
  const out = {};
  { // Cover: Schriftzug auf dem Bild, dahinter Nebel in der Farbe des Bildes
    const W = 880, H = 1320, M = 62, [c, g] = crop(await load(high), W, H, s.h, { over: s.over }), L = letters(W - 2 * M, 26), top = s.p === 'o', y = s.p === 'm' ? H * (s.my ?? .5) - L.H / 2 : top ? M + 4 : H - M - L.H;
    const [m, busy] = look(g, M, y, L.W, L.H), k = s.p === 'm' ? 0 : s.n ?? Math.min(.9, .25 + busy / 45);
    if (k) {
      const near = L.H + M, far = Math.min(H, near * 1.75), e = Math.min(.9, near / far), color = s.nc ? hex(s.nc) : light(s.a) ? mix(m, [0, 0, 0], .42) : mix(m, [255, 255, 255], .3);
      const f = g.createLinearGradient(0, top ? 0 : H, 0, top ? far : H - far); f.addColorStop(0, rgba(color, k)); f.addColorStop(e * .8, rgba(color, k * .92)); f.addColorStop(e + (1 - e) * .45, rgba(color, k * .42)); f.addColorStop(1, rgba(color, 0));
      g.fillStyle = f; g.fillRect(0, 0, W, H);
    }
    write(g, L, M, y, s.a); const [small, sg] = canvas(440, 660); sg.drawImage(c, 0, 0, 440, 660); out.cover = small.toDataURL('image/webp', .84);
  }
  { // Breites Bild und Schriftzug getrennt, den Schatten dahinter macht modern.css
    const W = 1600, H = 800, [c, g] = crop(await load(broad), W, H, s.q, { flip: s.flip }), color = s.b ?? s.a, [m] = look(g, 50, H * .5, W * .45, H * .45);
    const shade = s.s ? hex(s.s) : light(color) ? mix(m, [0, 0, 0], s.sk ?? .5) : mix(m, [255, 255, 255], s.sk ?? .35);
    out.shade = '#' + shade.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); out.breit = c.toDataURL('image/webp', .8);
    const L = letters(1000, 32), k = Math.min(1, 900 / L.W, 640 / L.H), [l, lg] = canvas(Math.ceil((L.W + 8) * k), Math.ceil((L.H + 8) * k)); lg.scale(k, k); write(lg, L, 4, 4, color); out.schrift = l.toDataURL('image/webp', .9);
  }
  return out;
}

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage(), fonts = new Map(); await page.setContent('<body>');
  const head = '# Farben der Spiele im hellen Bereich: "name: Farbe Schatten", geschrieben von tools/bilder/bau.cjs.\n# Die Seite nimmt die erste Farbe an, die zweite liegt auf dem breiten Bild hinter dem Schriftzug.\n# "oben": Der Schriftzug steht oben auf dem Cover, das Multiplayer-Schild kommt dann nach unten. Ohne Zeile wählt die Seite selbst eine Farbe.\n';
  const paints = new Map((fs.existsSync(PAINT) ? fs.readFileSync(PAINT, 'utf8').split('\n') : []).map(l => l.match(/^([^#:\s]+):\s*(.+)$/)).filter(Boolean).map(m => [m[1], m[2]]));
  for (const [id, s] of Object.entries(CONFIG)) {
    const name = id.split('/').pop(), shots = [shot(name, 'h'), shot(name, 'q')];
    if (only.length ? !only.includes(name) : !shots.every(Boolean)) continue;
    if (!shots.every(Boolean)) { console.log(`${name}: Aufnahmen fehlen in tools/bilder/roh/`); process.exitCode = 1; continue; }
    if (!fonts.has(s.f)) { const [css, family, weight] = font(s.f); await page.addStyleTag({ content: css }); fonts.set(s.f, [family, weight]); }
    const out = await page.evaluate(paint, [s, ...fonts.get(s.f), ...shots.map(uri)]), dir = path.join(ROOT, 'games', id), folder = fs.existsSync(dir) && fs.statSync(dir).isDirectory();
    for (const k of ['cover', 'breit', 'schrift']) fs.writeFileSync(folder ? path.join(dir, k + '.webp') : dir + (k === 'cover' ? '' : '-' + k) + '.webp', Buffer.from(out[k].split(',')[1], 'base64'));
    paints.set(name, `${s.c} ${out.shade}${s.p === 'o' ? ' oben' : ''}`); console.log(name);
  }
  fs.writeFileSync(PAINT, head + [...paints].sort(([a], [b]) => a.localeCompare(b, 'de')).map(([n, c]) => `${n}: ${c}\n`).join('')); await browser.close();
})();
