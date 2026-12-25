// Auftakt beim Öffnen: "Plyon Games" steht da, Games hüpft hoch, Arcade kommt darunter, alles wird zu einem Joystick, der wackelt, und dann ist man drin.
// Läuft als erstes im body und für sich alleine. Die Seite lädt dahinter und meldet sich mit der Klasse "da" am html (app.js), so lange wackelt der Joystick weiter.
// Tippen oder eine Taste überspringt. Nicht bei Links zu einem Spiel oder Raum und nicht bei „Bewegung reduzieren“.
// In Plyon Games ist alles glatt, in Arcade ist der Joystick aus Pixeln.
(() => {
  const page = document.documentElement, pixel = page.dataset.area === 'arcade';
  let still = matchMedia('(prefers-reduced-motion:reduce)').matches || (location.hash && location.hash !== '#arcade');
  try { if (sessionStorage.getItem('plyon.still')) { sessionStorage.removeItem('plyon.still'); still = true; } } catch { /* gesperrt */ } // gerade abgemeldet
  if (still) return;

  const C = pixel ? { bg: '#0b1020', ink: '#f3e9d2', red: '#f0716a', dark: '#a83a48', light: '#ffc2b0', rim: '#05070f', top: '#4a60a6', side: '#2c3b69', low: '#1c274d', stick: '#a3aecb', shade: '#5d6a94', hole: '#141c38', knob: '#e8b84e', knobLow: '#9c7426' }
    : { bg: '#f6f8f9', ink: '#11242b', red: '#e2463b', dark: '#b22f2a', light: '#ff9d8c', rim: '', top: '#38545f', side: '#1d343d', low: '#11242b', stick: '#a9b9bf', shade: '#74878f', hole: '#0c1a20', knob: '#e2463b', knobLow: '#a02a26' };
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.id = 'auftakt'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, part = (t, a, b) => clamp((t - a) / (b - a)), mix = (a, b, k) => a + (b - a) * k;
  const soft = k => k * k * (3 - 2 * k), spring = k => k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-5.2 * k) * Math.cos(9.5 * k); // schießt etwas über und pendelt aus

  /* Der Joystick, Mitte bei 0/0, rund 100 breit. lean: Neigung, press: Knopf gedrückt */
  function joystick(c, lean, press) {
    const slab = (y0, y1, w0, w1, r) => { c.beginPath(); c.moveTo(-w0 + r, y0); c.lineTo(w0 - r, y0); c.quadraticCurveTo(w0, y0, w0 + (w1 - w0) * .2, y0 + r * .8); c.lineTo(w1, y1); c.lineTo(-w1, y1); c.lineTo(-w0 - (w1 - w0) * .2, y0 + r * .8); c.quadraticCurveTo(-w0, y0, -w0 + r, y0); c.closePath(); };
    const box = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); }, oval = (x, y, rx, ry) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); }, fill = f => { c.fillStyle = f; c.fill(); };
    const px = 9, py = 27, len = 55, bx = px + Math.sin(lean) * len, by = py - Math.cos(lean) * len;
    c.lineJoin = c.lineCap = 'round';
    if (C.rim) { // Umriss, nur in Arcade
      c.strokeStyle = c.fillStyle = C.rim; c.lineWidth = 7;
      slab(15, 40, 38, 47, 5); c.stroke(); box(-47, 36, 94, 20, 5); c.stroke();
      c.lineWidth = 15; c.beginPath(); c.moveTo(px, py); c.lineTo(bx, by); c.stroke(); oval(bx, by, 21, 21); c.fill();
    }
    box(-47, 34, 94, 22, 6); fill(C.side); c.save(); c.clip(); c.fillStyle = C.low; c.fillRect(-50, 49, 100, 9); c.restore();
    slab(15, 40, 38, 47, 5); fill(C.top);
    oval(px, py, 15, 6.5); fill(C.hole);
    c.strokeStyle = C.shade; c.lineWidth = 8; c.beginPath(); c.moveTo(px, py); c.lineTo(bx, by); c.stroke();
    c.strokeStyle = C.stick; c.lineWidth = 4; c.beginPath(); c.moveTo(px - 1.6, py - 1); c.lineTo(bx - 1.6, by); c.stroke();
    const up = press ? 1 : 4.5; box(-32, 29 - up, 17, up + 1, 0); fill(C.knobLow); oval(-23.500, 30, 8.500, 4); fill(C.knobLow); oval(-23.500, 30 - up, 8.500, 4); fill(C.knob);
    oval(bx, by, 18, 18); fill(C.dark); c.save(); c.clip(); oval(bx - 2.500, by - 3, 17.500, 17.500); fill(C.red); c.restore();
    oval(bx - 7, by - 8, 4.600, 3.800); fill(C.light);
  }
  const PAL = [...new Set(Object.values(C).filter(Boolean))].map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5), 16), h]);
  const near = (r, gr, b) => PAL.reduce((a, p) => { const d = (p[0] - r) ** 2 + (p[1] - gr) ** 2 + (p[2] - b) ** 2; return d < a[0] ? [d, p] : a; }, [1e9])[1];
  // Bild aus Punkten: draw malt in ein kleines Blatt, jeder volle Punkt kommt mit seiner Farbe zurück
  function dots(w, h, draw) {
    const c = sheet(w, h); draw(c); const d = c.getImageData(0, 0, w, h).data, out = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 3] > 120) out.push([x, y, near(d[i], d[i + 1], d[i + 2])]); }
    return out;
  }

  /* Maße, bei jeder neuen Fenstergröße frisch */
  let W, H, D, size, gap, line, base, xA, xB, xC, wide, joy, p, parts;
  const font = arcade => `${arcade || pixel ? `600 ${size * (arcade && !pixel ? 1.04 : 1)}px Pixel` : `760 ${size}px "Plyon Sans"`},system-ui,sans-serif`;
  function measure() {
    W = cv.clientWidth; H = cv.clientHeight; D = Math.min(3, devicePixelRatio || 1); cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    size = 100; const w = (t, a) => { g.font = font(a); return g.measureText(t).width; };
    const all = w('Plyon') + 26 + Math.max(w('Games'), w('Arcade', true)); size = Math.min(104, H * .2, 100 * W * .84 / all);
    gap = size * .26; line = size * .94; g.font = font(); base = g.measureText('P').actualBoundingBoxAscent / 2;
    const a = w('Plyon'), b = w('Games'), c = w('Arcade', true); wide = a + gap + Math.max(b, c);
    xA = (W - a - gap - b) / 2; xB = xA + a + gap; xC = (W - wide) / 2 - xA; // am Anfang steht "Plyon Games" mittig, am Ende alles zusammen
    joy = Math.min(pixel ? 270 : 240, W * .55, H * .42) / 100; p = pixel ? Math.max(4, Math.round(joy * 100 / 34 / 2) * 2) : 3; parts = null;
  }
  // Stand der drei Wörter zur Zeit t (s)
  function words(c, t, only) {
    t += .2; const hop = part(t, .85, 1.6), h = spring(hop), dip = Math.sin(part(t, .7, .86) * Math.PI) * size * .05, come = spring(part(t, 1.08, 1.85)), nudge = Math.sin(part(t, 1.16, 1.42) * Math.PI) * size * .07, x = xC * soft(part(t, .85, 1.25)), y = H / 2 + base, q = v => pixel ? Math.round(v / 2) * 2 : v;
    c.textBaseline = 'alphabetic';
    if (!only) { c.fillStyle = C.ink; c.font = font(); c.fillText('Plyon', q(xA + x), q(y)); c.fillText('Games', q(xB + x), q(y + dip - h * line / 2 - nudge)); }
    if (only === false || part(t, 1.08, 1.2) <= 0) return;
    c.save(); c.globalAlpha *= part(t, 1.08, 1.2); c.fillStyle = C.red; c.font = font(true);
    const s = Math.min(1.03, mix(.55, 1, come)), ay = y + line / 2 + Math.max(-.05, 1 - come) * size * .5; c.translate(q(xB + x), q(ay)); c.scale(s, s); c.fillText('Arcade', 0, 0); c.restore();
  }
  // Jeder Punkt der Schrift bekommt einen Platz im Joystick: Arcade wird zur Kugel und zum Knopf, der Rest zum Gehäuse
  function pair() {
    const s = pixel ? p / 2 : 3, w = Math.ceil(W / s), h = Math.ceil(H / s), n = pixel ? p : 3, side = Math.ceil(joy * 124 / n), mid = side / 2;
    const text = only => dots(w, h, c => { c.scale(1 / s, 1 / s); words(c, 9, only); }).map(([x, y, col]) => [x * s, y * s, col, s]);
    const goal = dots(side, side, c => { c.translate(mid, mid); c.scale(joy / n, joy / n); joystick(c, 0, false); }).flatMap(([x, y, col]) => {
      const X = W / 2 + (x - mid) * n, Y = H / 2 + (y - mid) * n; return pixel ? [[X, Y, col, s], [X + s, Y, col, s], [X, Y + s, col, s], [X + s, Y + s, col, s]] : [[X, Y, col, n]]; });
    const warm = c => [C.red, C.dark, C.light, C.knob, C.knobLow].includes(c[2][3]), order = l => l.sort((a, b) => a[0] - b[0] || a[1] - b[1]), out = [];
    for (const [from, to] of [[order(text(false)), order(goal.filter(c => !warm(c)))], [order(text(true)), order(goal.filter(warm))]]) {
      const n = Math.max(from.length, to.length); if (!from.length || !to.length) continue;
      for (let i = 0; i < n; i++) { const a = from[i * from.length / n | 0], b = to[i * to.length / n | 0], r = Math.random(); out.push({ a, b, late: .34 * clamp((H / 2 + joy * 55 - b[1]) / (joy * 110)) + r * .1, bow: (r - .5) * size * 1.5 + (a[0] < W / 2 ? -1 : 1) * size * .35 }); }
    }
    return out;
  }
  function stick(lean, press, scale = 1, alpha = 1, up = 0) {
    g.save(); g.globalAlpha = alpha; g.translate(W / 2, H / 2 - up);
    if (!pixel) { g.scale(joy * scale, joy * scale); joystick(g, lean, press); return g.restore(); }
    const side = Math.ceil(joy * 124 / p), mid = side / 2;
    for (const [x, y, col] of dots(side, side, c => { c.translate(mid, mid); c.scale(joy / p, joy / p); joystick(c, lean, press); })) { g.fillStyle = col[3]; g.fillRect((x - mid) * p * scale, (y - mid) * p * scale, p * scale + .3, p * scale + .3); }
    g.restore();
  }

  /* Ablauf in Sekunden */
  const MORPH = 1.95, STAND = 2.8, LEAN = [[0, 0], [.16, -.42], [.34, .42], [.5, -.36], [.64, .1], [.76, .42], [.96, 0]], LOOP = .96;
  const leanAt = t => { const i = LEAN.findIndex(l => l[0] > t); if (i < 1) return 0; const [a, u] = LEAN[i - 1], [b, v] = LEAN[i]; return mix(u, v, soft((t - a) / (b - a))); };
  let zero = 0, leave = 0, skip = false, blocks = null, last = -1;
  function open(k) { // der Vorhang geht von der Mitte aus auf, in Arcade in Klötzen
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    const far = Math.hypot(W, H) / 2;
    if (!pixel) { const r = far * 1.04 * k * k * (2.2 - 1.2 * k); if (r > 0) { g.beginPath(); g.arc(W / 2, H / 2, r, 0, 7); g.fill(); } } else {
      const S = 28; if (!blocks) { blocks = []; for (let y = H / 2 % S - S; y < H; y += S) for (let x = W / 2 % S - S; x < W; x += S) blocks.push([x, y, Math.hypot(x + S / 2 - W / 2, y + S / 2 - H / 2) / far * .74 + Math.random() * .24]); }
      for (const [x, y, at] of blocks) if (k > at) g.fillRect(Math.floor(x), Math.floor(y), S + 1, S + 1);
    }
    g.globalCompositeOperation = 'source-over';
  }
  function frame(now) {
    zero ||= now; let t = (now - zero) / 1000;
    if (pixel) { const s = Math.floor(t * 30); if (s === last && !leave) return requestAnimationFrame(frame); last = s; }
    g.setTransform(D, 0, 0, D, 0, 0); g.globalAlpha = 1; g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    const play = t - STAND, ready = page.classList.contains('da');
    if (!leave && (skip || play > LOOP && (ready || t > 9) && play % LOOP < .1)) leave = now;
    const k = leave ? (now - leave) / (skip ? 320 : 560) : 0;
    if (k >= 1) return done();
    if (leave) open(k);
    if (t < MORPH) { g.globalAlpha = part(t, 0, .22) * (1 - k); words(g, t); }
    else if (t < STAND) {
      parts ??= pair(); const q = (t - MORPH) / (STAND - MORPH);
      g.globalAlpha = 1 - k; if (q < .1) { g.globalAlpha = (1 - q * 10) * (1 - k); words(g, 9); g.globalAlpha = 1 - k; }
      for (const { a, b, late, bow } of parts) {
        const m = soft(clamp((q - late * .9) / .56)), arc = Math.sin(m * Math.PI), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        let x = a[0] + dx * m - dy / l * bow * arc, y = a[1] + dy * m + dx / l * bow * arc; if (pixel) { x = Math.round(x / 2) * 2; y = Math.round(y / 2) * 2; }
        const s = mix(a[3], b[3], m) + .35, u = a[2], v = b[2]; g.fillStyle = m <= 0 ? u[3] : m >= 1 ? v[3] : `rgb(${mix(u[0], v[0], m) | 0},${mix(u[1], v[1], m) | 0},${mix(u[2], v[2], m) | 0})`; g.fillRect(x, y, s, s);
      }
      if (!pixel && q > .9) stick(0, false, 1, (q - .9) * 10 * (1 - k));
    } else {
      const at = leave && !skip ? 0 : play % LOOP; // beim Laden wackelt er weiter
      stick(leanAt(at), at > .3 && at < .42 || at > .66 && at < .78 || leave && !skip && k < .3, 1 + (leave ? k * k * .5 : Math.sin(part(t, STAND, STAND + .14) * Math.PI) * .05), 1 - k * k);
    }
    requestAnimationFrame(frame);
  }
  function done() { removeEventListener('resize', again); removeEventListener('keydown', key, true); cv.remove(); }
  const again = () => { blocks = null; measure(); };
  const key = e => { if (skip) return; skip = true; if (/^(Escape|Enter| )$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); } };
  cv.onclick = () => { skip = true; }; addEventListener('keydown', key, true); addEventListener('resize', again);
  // Ohne die Schriften sähe es falsch aus, aber ewig wartet hier niemand
  Promise.race([Promise.all([document.fonts.load('760 60px "Plyon Sans"', 'Plyon Games'), document.fonts.load('600 60px Pixel', 'Arcade')]), new Promise(ok => setTimeout(ok, 1500))]).catch(() => {}).then(() => { measure(); cv.style.background = 'none'; requestAnimationFrame(frame); });
})();
