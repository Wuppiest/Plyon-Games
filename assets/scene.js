// Animierte Spielhalle (Hintergrund) und der grosse Automat, alles in echten Pixeln gezeichnet.
const GLYPH = {
  P: '11110 10001 10001 11110 10000 10000 10000', L: '10000 10000 10000 10000 10000 10000 11111',
  Y: '10001 10001 01010 00100 00100 00100 00100', O: '01110 10001 10001 10001 10001 10001 01110',
  N: '10001 11001 11001 10101 10011 10011 10001', G: '01111 10000 10000 10011 10001 10001 01111',
  A: '01110 10001 10001 11111 10001 10001 10001', M: '10001 11011 10101 10101 10001 10001 10001',
  E: '11111 10000 10000 11110 10000 10000 11111', S: '01111 10000 10000 01110 00001 00001 11110',
  R: '11110 10001 10001 11110 10100 10010 10001', C: '01111 10000 10000 10000 10000 10000 01111',
  D: '11110 10001 10001 10001 10001 10001 11110',
};
const INK = '#0a0a14', TEAL = '#6fe8d5', GOLD = '#e8b84e', CORAL = '#f0716a', CAB_H = 118, CAB_LOW = 89; // auf dem Handy endet der Automat unter dem Pult
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const pen = g => (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
const noise = i => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };

export function drawCabinet(cv) {
  cv.width = 80; cv.height = CAB_H;
  const p = pen(cv.getContext('2d'));
  // Umriss, Korpus
  p(3, 1, 66, 116, INK); p(4, 0, 64, 118, INK);
  p(5, 1, 62, 115, '#4b2f7a'); p(5, 1, 3, 115, '#6a45a3'); p(64, 1, 3, 115, '#33205a');
  // Leuchtschild
  p(7, 2, 58, 14, INK); p(8, 3, 56, 12, GOLD); p(8, 3, 56, 1, '#f7d98a'); p(8, 14, 56, 1, '#b7842f');
  // Bildschirmrahmen
  p(6, 17, 60, 46, INK); p(7, 18, 58, 44, '#232a45'); p(8, 19, 56, 42, INK);
  // Pult
  p(3, 64, 66, 20, INK); p(4, 65, 64, 18, '#2f6f78'); p(4, 65, 64, 2, '#58b3ac'); p(4, 81, 64, 2, '#1c474f');
  // Unterteil mit Münzklappe
  p(5, 84, 62, 1, INK);
  p(24, 101, 24, 13, INK); p(25, 102, 22, 11, '#33205a');
  for (const x of [29, 39]) { p(x, 104, 4, 6, INK); p(x + 1, 105, 2, 4, '#d8453f'); p(x + 1, 105, 1, 1, '#f58a78'); }
  p(5, 114, 62, 2, '#2a1a4a');
  // Hebelsockel
  p(69, 64, 9, 9, INK); p(69, 65, 8, 7, '#7d88a6'); p(69, 65, 8, 2, '#aab4cc');
}

export function startScene(cv, isPaused) {
  const g = cv.getContext('2d'), p = pen(g), back = document.createElement('canvas');
  let W = 0, H = 0, wide = false, row = false, small = null, floor = 0, machines = [], stars = [], visible = true, tick = 0;

  function word(text, x, y, s, color, core, lit) {
    [...text].forEach((ch, i) => {
      if (ch === ' ') return;
      const on = lit(i);
      GLYPH[ch].split(' ').forEach((row, j) => [...row].forEach((b, k) => {
        if (b === '0') return;
        const X = x + (i * 6 + k) * s, Y = y + j * s;
        if (on) { g.globalAlpha = .13; p(X - 2, Y - 2, s + 4, s + 4, color); g.globalAlpha = 1; }
      }));
      GLYPH[ch].split(' ').forEach((row, j) => [...row].forEach((b, k) => {
        if (b === '0') return;
        const X = x + (i * 6 + k) * s, Y = y + j * s;
        p(X, Y, s, s, on ? color : '#3a3550'); if (on && s > 1) p(X, Y, 1, 1, core);
      }));
    });
  }

  function machine(b, x, c) { // 30 x 62, steht auf dem Boden
    const y = floor - 58, [hi, mid, lo] = c;
    b(x - 1, y - 1, 32, 64, INK); b(x, y, 30, 62, mid); b(x, y, 2, 62, hi); b(x + 28, y, 2, 62, lo);
    b(x + 3, y + 2, 24, 7, INK); b(x + 4, y + 3, 22, 5, hi);
    b(x + 3, y + 12, 24, 19, INK);
    b(x - 2, y + 34, 34, 9, INK); b(x - 1, y + 35, 32, 6, lo); b(x - 1, y + 35, 32, 1, hi);
    b(x + 6, y + 33, 2, 4, '#aab4cc'); b(x + 5, y + 31, 4, 3, '#d8453f');
    b(x + 17, y + 37, 2, 2, GOLD); b(x + 21, y + 37, 2, 2, TEAL); b(x + 25, y + 37, 2, 2, '#f58a78');
    b(x + 9, y + 47, 12, 9, INK); b(x + 12, y + 49, 2, 4, GOLD); b(x + 16, y + 49, 2, 4, GOLD);
  }

  function resize() {
    const wpx = document.documentElement.clientWidth, phone = wpx <= 700 || innerHeight <= 480, unit = phone ? 3 : 4;
    const w = Math.ceil(wpx / unit / 2) * 2; // gerade, dann hat das Bild eine echte Mitte
    // Was übersteht, verteilt sich auf beide Seiten: Schild, Automat und Umschalter stehen genau untereinander
    const left = Math.round((wpx - w * unit) / 2 * devicePixelRatio) / devicePixelRatio + 'px';
    cv.style.left = left; document.documentElement.style.setProperty('--wall', left);
    if (w === W && phone === small) return;
    W = w; small = phone; wide = W >= 150; row = W >= 236; // row: der ganze Name passt nebeneinander aufs Schild
    H = (phone ? CAB_LOW : CAB_H) + 5 + (row ? 27 : 43);
    document.documentElement.style.setProperty('--p', unit + 'px');
    document.documentElement.style.setProperty('--hero-h', H);
    cv.width = back.width = W; cv.height = back.height = H;
    cv.style.width = W * unit + 'px';
    floor = H - (phone ? 14 : 26);

    const b = pen(back.getContext('2d'));
    // Wand
    b(0, 0, W, H, '#2a2232'); for (let x = 3; x < W; x += 9) b(x, 0, 3, H, '#2f2639');
    // Fensterfront mit Stadt
    const wy = row ? 27 : 42, wh = floor - wy - 22;
    b(0, wy - 3, W, wh + 6, INK); b(0, wy - 2, W, 2, '#8a5a33'); b(0, wy + wh, W, 2, '#8a5a33');
    b(0, wy, W, wh, '#0d1730');
    for (let y = 0; y < 12; y++) for (let x = 0; x < W; x++) if ((x + y) % 2 === 0 && noise(x * 7 + y) < y / 12) b(x, wy + wh - 36 + y, 1, 1, '#1b2f57');
    b(0, wy + wh - 24, W, 24, '#1b2f57');
    stars = []; for (let i = 0; i < W / 4; i++) stars.push([noise(i) * W | 0, wy + 1 + noise(i + 500) * (wh - 34) | 0, i]);
    const mx = wide ? W * .24 | 0 : 9;
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i * i + j * j < 30) b(mx + i, wy + 12 + j, 1, 1, i + j > 3 ? '#cbbf9f' : '#f3e9d2');
    for (let x = -4, i = 0; x < W; i++) {
      const w2 = 9 + noise(i + 40) * 12 | 0, h = 12 + noise(i + 90) * 26 | 0;
      b(x, wy + wh - h, w2, h, i % 2 ? '#101a33' : '#142244');
      for (let yy = wy + wh - h + 2; yy < wy + wh - 2; yy += 3) for (let xx = x + 2; xx < x + w2 - 1; xx += 3) if (noise(xx * 3 + yy * 17) > .66) b(xx, yy, 1, 1, noise(xx + yy) > .3 ? GOLD : TEAL);
      x += w2 - 1;
    }
    if (wide) for (let x = W / 2 % 38; x < W; x += 38) { b(x - 2, wy, 4, wh, INK); b(x - 1, wy, 2, wh, '#6d4526'); }
    // Teppich
    b(0, floor, W, H - floor, '#1a2145'); b(0, floor - 2, W, 2, INK); b(0, floor - 5, W, 3, '#5a3820');
    for (let y = floor + 2; y < H; y += 6) for (let x = (y - floor) % 12 ? 2 : 8; x < W; x += 12) { b(x, y, 2, 2, noise(x + y) > .5 ? '#5c3f8f' : '#2f6f78'); b(x + 5, y + 2, 1, 1, '#34437a'); }
    // Automatenreihe links und rechts
    machines = [];
    const colors = [['#f58a78', '#b03a3f', '#74242f'], ['#78a4ec', '#34589f', '#22396d'], ['#8fe0a0', '#2f7d57', '#1c4e3a'], ['#f7d98a', '#c08a35', '#7d5722']];
    for (let k = 0, d = 50; W / 2 + d < W + 10; k++, d += 38) for (const side of [1, -1]) {
      const x = Math.round(side > 0 ? W / 2 + d : W / 2 - d - 30), i = k * 2 + (side > 0);
      machine(b, x, colors[(i * 3 + k) % 4]); machines.push([x + 4, floor - 45, i]);
    }
    frame();
  }

  function screen(x, y, i) { // 22 x 17
    const t = tick + i * 13;
    p(x, y, 22, 17, '#081226');
    if (i % 4 === 0) { // Invasoren
      const s = Math.abs(t % 16 - 8) / 2 | 0;
      for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) { p(x + 1 + s + k * 4, y + 2 + r * 4, 3, 2, r ? '#f58a78' : '#8fe07a'); p(x + 1 + s + k * 4 + t % 2, y + 4 + r * 4, 1, 1, '#f3e9d2'); }
      p(x + 9 + s, y + 15, 3, 1, TEAL); p(x + 10 + s, y + 13 - t % 6, 1, 2, GOLD);
    } else if (i % 4 === 1) { // Pong
      const bx = Math.abs(t % 32 - 16) + 3, by = Math.abs(t * 3 % 26 - 13) + 1;
      p(x + 11, y, 1, 17, '#22396d'); p(x + 1, y + Math.min(12, by), 1, 5, TEAL); p(x + 20, y + Math.max(0, by - 3), 1, 5, '#f58a78'); p(x + bx, y + by, 1, 1, '#fff');
    } else if (i % 4 === 2) { // Rennen
      p(x, y, 22, 6, '#4a2468'); p(x, y + 6, 22, 11, '#1c4e3a');
      for (let r = 0; r < 11; r++) { const w = 4 + r; p(x + 11 - w / 2, y + 6 + r, w, 1, '#3a3f55'); if ((r + t) % 4 < 2) p(x + 11, y + 6 + r, 1, 1, '#f3e9d2'); }
      p(x + 9 + (Math.sin(t / 5) * 2 | 0), y + 13, 4, 3, '#d8453f');
    } else { // Schlange
      for (let k = 0; k < 9; k++) { const a = (t + k) % 52, X = a < 18 ? a : a < 26 ? 18 : a < 44 ? 44 - a : 0, Y = a < 18 ? 0 : a < 26 ? a - 18 : a < 44 ? 8 : 52 - a; p(x + 2 + X, y + 4 + Y, 1, 1, k === 8 ? '#f3e9d2' : '#8fe07a'); }
      p(x + 11, y + 8, 1, 1, '#d8453f');
    }
  }

  function room() {
    g.drawImage(back, 0, 0);
    for (const [x, y, i] of stars) if ((tick + i * 7) % 46 > 5) p(x, y, 1, 1, i % 4 ? '#7f8db5' : '#f3e9d2');
    for (const [x, y, i] of machines) if (x > -24 && x < W) {
      screen(x, y, i);
      g.globalAlpha = .16 + (tick + i * 3) % 9 / 90; p(x - 3, floor + 4, 28, 3, TEAL); p(x, floor + 7, 22, 2, TEAL); g.globalAlpha = 1;
    }
  }

  function frame() {
    // Vor der Anmeldung hängt nur das Leuchtschild da, dahinter läuft der Film (backdrop in app.js)
    if (document.documentElement.classList.contains('zu')) g.clearRect(0, 0, W, H); else room();
    const f = tick % 74, lit = k => i => !(i === k && (f === 40 || f === 42 || f === 43 || f === 46));
    if (row) { const x = W / 2 - 107; word('PLYON', x, 7, 2, TEAL, '#fff', lit(2)); word('GAMES', x + 72, 7, 2, GOLD, '#fff', lit(9)); word('ARCADE', x + 144, 7, 2, CORAL, '#fff', lit(9)); }
    else { const x = W / 2 - 35; word('PLYON', x, 7, 1, TEAL, '#fff', lit(9)); word('GAMES', x + 41, 7, 1, GOLD, '#fff', lit(9)); word('ARCADE', x, 19, 2, CORAL, '#fff', lit(2)); }
  }

  resize();
  addEventListener('resize', resize); addEventListener('plyon:offen', frame);
  new IntersectionObserver(e => { visible = e.at(-1).isIntersecting; }).observe(cv);
  setInterval(() => { if (visible && !document.hidden && !calm.matches && !isPaused()) { tick++; frame(); } }, 110);
}
