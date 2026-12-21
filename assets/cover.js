// Automatische Pixel-Cover: gleiche Spiel-ID ergibt immer dasselbe Bild.
const W = 54, H = 40;
const SKIES = [
  ['#0d1730', '#1c3a66', '#2f6f9f'], ['#1d1236', '#4a2468', '#b0487a'], ['#0b2426', '#14504c', '#3b9a74'],
  ['#2a1420', '#7a2f35', '#e07a3f'], ['#141a3c', '#36408a', '#8c8ee8'], ['#231a12', '#5a3820', '#c98f42'],
];
const TOYS = ['#e8b84e', '#6fe8d5', '#f58a78', '#a9b4ff', '#8fe07a', '#f3e9d2'];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function rng(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => { h = h + 0x6d2b79f5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export function drawCover(id) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), r = rng(id), n = k => r() * k | 0;
  const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const sky = SKIES[n(SKIES.length)], c1 = TOYS[n(TOYS.length)];
  let c2 = TOYS[n(TOYS.length)]; if (c2 === c1) c2 = '#ffffff';

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H * 2 + (BAYER[y % 4 * 4 + x % 4] / 16 - .5) * .7;
    px(x, y, 1, 1, sky[v < .5 ? 0 : v < 1.4 ? 1 : 2]);
  }
  const ink = '#05070f';
  [() => { // Hügel
    for (let i = 0; i < 14; i++) px(n(W), n(18), 1, 1, '#f3e9d2');
    px(36 + n(8), 4, 7, 7, '#f3e9d2');
    const a = r() * 6, b = r() * 6;
    for (let x = 0; x < W; x++) { const y = 27 + Math.round(Math.sin(x / 8 + a) * 3 + Math.sin(x / 4 + b)); px(x, y, 1, H, ink); px(x, y + 1, 1, 2, c2); }
  }, () => { // Klötze
    for (let x = 0; x < W; x += 6) for (let k = 1 + n(4); k > 0; k--) {
      const y = H - k * 6 + 2, c = TOYS[n(TOYS.length)]; px(x, y, 6, 6, ink); px(x, y, 5, 5, c); px(x, y, 5, 1, '#ffffff88');
    }
  }, () => { // Weltraum
    for (let i = 0; i < 34; i++) px(n(W), n(H), 1, 1, i % 3 ? '#a3aecb' : '#ffffff');
    const x = 6 + n(40), y = 6 + n(8), R = 5 + n(3);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R) px(x + i, y + j, 1, 1, i + j > 2 ? sky[0] : c2);
  }, () => { // Bodenraster
    px(0, 26, W, H, ink);
    for (const y of [26, 28, 31, 35]) px(0, y, W, 1, c2);
    for (let k = -8; k <= 8; k++) for (let y = 26; y < H; y++) px(Math.round(W / 2 + k * (3 + (y - 26) * .5)), y, 1, 1, c2);
  }][n(4)]();

  // Gespiegelte Figur mit Umriss, 9 x 8 Felder zu je 2 Pixeln
  const on = new Set();
  for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++)
    if (r() < (x > 2 ? .82 : x > 0 ? .55 : .3) || (x === 4 && y > 0 && y < 7)) { on.add(x + ',' + y); on.add(8 - x + ',' + y); }
  const ox = 18, oy = 13;
  for (const s of on) { const [x, y] = s.split(',').map(Number); px(ox + x * 2 - 1, oy + y * 2 - 1, 4, 4, ink); }
  for (const s of on) { const [x, y] = s.split(',').map(Number); px(ox + x * 2, oy + y * 2, 2, 2, c1); if (y > 5) px(ox + x * 2, oy + y * 2, 2, 2, '#00000033'); }
  for (const x of [2, 5]) { px(ox + x * 2, oy + 4, 4, 4, '#fff'); px(ox + x * 2 + 1, oy + 5, 2, 3, ink); }
  return cv;
}
