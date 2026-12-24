// Retro-Look für Spiele. Im Kopf des Spiels, vor allen anderen Skripten:
//   <script src="../../assets/retro.js" data-px="3"></script>
// Das Spiel zeichnet wie gewohnt auf sein <canvas>. Gezeigt wird es in groben Pixeln und in den
// Farben der Seite, Text bleibt lesbar darüber. data-px: Pixelgröße, data-skip: Canvas-Selektor ohne Umbau.
// data-pad: Tasten auf dem Bildschirm, wenn das Spiel eine Tastatur will (Aufbau siehe unten).
// data-scene: Kulisse, wo das Spiel leer ist (city, space, wall, grid). data-text="pixel": Text mit verpixeln.
(() => {
  const me = document.currentScript, PX0 = +me.dataset.px || 3, SKIP = me.dataset.skip || '.kein-retro';
  const PAL = ('0b1020 241a33 2a2a35 454860 6b6e85 14261f 161d37 222d55 34437a 4f63a3 7d92cc a3aecb d5def2 ffffff f3e9d2 d9c39a a88d66 7a5a3c 4a3324 2a1c08 ' +
    'b7842f e8b84e f7d98a fff2a8 ff9a3d d9601f 8f3414 ff5a5f d12f48 7e1836 3d1026 ff9bb0 e85d9e 9a3b86 4c1f5c b48cff 7a4fd0 432a86 ' +
    '6fe8d5 2fb5a8 17706f 0f3d47 6fc8ff 2f7fe0 1c4a9a a5ec6a 4fbf4f 22803f 124a2c 0b2a22').split(' ')
    .map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)));
  // Nachschlagetabelle: 5 Bit je Kanal → Palettenfarbe
  const LUT = new Uint32Array(32768);
  for (let i = 0; i < 32768; i++) {
    const r = (i >> 10) * 8.226, g = (i >> 5 & 31) * 8.226, b = (i & 31) * 8.226;
    let best = 1e9, c;
    for (const p of PAL) {
      const m = (r + p[0]) / 2, dr = r - p[0], dg = g - p[1], db = b - p[2];
      const d = (2 + m / 256) * dr * dr + 4 * dg * dg + (3 - m / 256) * db * db;
      if (d < best) { best = d; c = p; }
    }
    LUT[i] = 0xff000000 | c[2] << 16 | c[1] << 8 | c[0];
  }
  // data-light < 1 hellt dunkle Spiele auf
  const LIGHT = Uint8Array.from({ length: 256 }, (_, v) => 255 * (v / 255) ** (+me.dataset.light || 1));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v - 7.5) * 1.1);

  // Kulisse in Pixelauflösung, nur dunkle Farben, damit das Spiel gut zu sehen bleibt
  const NIGHT = LUT[0];
  function scene(kind, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const q = getContext.call(c, '2d'); let seed = 7;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, box = (col, x, y, a, b) => { q.fillStyle = '#' + col; q.fillRect(x | 0, y | 0, a | 0, b | 0); };
    box('0b1020', 0, 0, w, h);
    if (kind === 'wall') {
      for (let y = 0; y < h; y += 8) for (let x = -(y / 8 % 2) * 8; x < w; x += 16) box(rnd() < .15 ? '1d2136' : '141a31', x + 1, y + 1, 15, 7);
    } else if (kind === 'grid') {
      for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) if ((x + y) / 12 % 2) box('10172c', x, y, 12, 12);
    } else {
      for (let i = w * h / 260; i > 0; i--) box(['222d55', '34437a', '4f63a3', '5c4a2e'][rnd() * 4 | 0], rnd() * w, rnd() * h, 1, 1);
      if (kind === 'city') {
        const m = Math.max(5, w * .05 | 0); box('d9c39a', w * .78, h * .12, m, m); box('0b1020', w * .78 - 1, h * .12 - 1, 2, 2); box('a88d66', w * .78 + m / 2, h * .12 + m / 2, 2, 2);
        for (const [col, win, top] of [['111831', '1a2342', .5], ['161d37', '4a3f35', .32]]) for (let x = -4; x < w;) {
          const b = 9 + rnd() * 14 | 0, t = h * top * (.35 + rnd() * .65) | 0; box(col, x, h - t, b, t);
          for (let y = h - t + 3; y < h - 2; y += 5) for (let k = x + 2; k < x + b - 2; k += 4) if (rnd() < .3) box(win, k, y, 2, 2);
          x += b + (rnd() * 3 | 0);
        }
      }
    }
    return new Uint32Array(q.getImageData(0, 0, w, h).data.buffer);
  }

  function quant(s, w, h, back) {
    const img = s.getImageData(0, 0, w, h), d = img.data, u = new Uint32Array(d.buffer);
    for (let y = 0, i = 0; y < h; y++) for (let q = 0; q < w; q++, i++) {
      const a = d[i * 4 + 3]; if (a < 110) { u[i] = back ? back[i] : 0; continue; }
      const e = BAYER[(y & 3) * 4 + (q & 3)] * Math.min(1, (d[i * 4] + d[i * 4 + 1] * 2 + d[i * 4 + 2]) / 480), r = LIGHT[d[i * 4]] + e, g = LIGHT[d[i * 4 + 1]] + e, b = LIGHT[d[i * 4 + 2]] + e;
      u[i] = LUT[(r < 0 ? 0 : r > 255 ? 31 : r >> 3) << 10 | (g < 0 ? 0 : g > 255 ? 31 : g >> 3) << 5 | (b < 0 ? 0 : b > 255 ? 31 : b >> 3)];
      if (back && u[i] === NIGHT) u[i] = back[i];
    }
    s.putImageData(img, 0, 0);
  }

  const P = HTMLCanvasElement.prototype, C = CanvasRenderingContext2D.prototype;
  const getContext = P.getContext, W = Object.getOwnPropertyDescriptor(P, 'width'), H = Object.getOwnPropertyDescriptor(P, 'height');
  const FONT = Object.getOwnPropertyDescriptor(C, 'font');
  const EMOJI = /[\uE100-\uE3FF]/; // farbige Icons aus icons.js
  const all = [];

  // Schrift der Seite, nie kleiner als lesbar
  const fontOf = f => f.replace(/(\d*\.?\d+)px\s*(\/\s*[\d.]+)?.*$/, (_, n) => {
    n = Math.max(12, Math.round(n));
    return n < 17 ? `${n}px Figtree, sans-serif` : `${n}px Pixel, Figtree, sans-serif`;
  }).replace(/\b(italic|bold|bolder|lighter|normal|[1-9]00)\b/g, '').trim().replace(/^/, '600 ');
  const clear = v => typeof v === 'string' ? /^(rgba|hsla)\(.*,\s*(0?\.\d+|0)\s*\)$|^transparent$|^#[0-9a-f]{6}(?!ff)[0-9a-f]{2}$/i.test(v) : v && v.retroClear;

  function wrap(cv) {
    const g = getContext.call(cv, '2d');
    const back = document.createElement('canvas'), text = document.createElement('canvas'), small = document.createElement('canvas');
    const x = getContext.call(back, '2d'), t = getContext.call(text, '2d'), s = getContext.call(small, '2d', { willReadFrequently: true });
    const it = { dirty: true };
    let hasText = false, back2, PX = PX0;
    const size = (w, h) => {
      W.set.call(cv, w); H.set.call(cv, h);
      w = cv.width; h = cv.height;
      back.width = text.width = w; back.height = text.height = h;
      PX = Math.max(PX0, Math.ceil(Math.sqrt(w * h / 180000))); // große Fenster: gröbere Pixel statt Ruckeln
      small.width = Math.max(1, Math.ceil(w / PX)); small.height = Math.max(1, Math.ceil(h / PX));
      back2 = me.dataset.scene && w > 200 && scene(me.dataset.scene, small.width, small.height);
      hasText = false; it.dirty = true;
    };
    Object.defineProperty(cv, 'width', { get: () => W.get.call(cv), set: v => size(v, H.get.call(cv)) });
    Object.defineProperty(cv, 'height', { get: () => H.get.call(cv), set: v => size(W.get.call(cv), v) });
    size(cv.width, cv.height);

    // Was deckend übermalt wird, verschwindet auch aus der Schrift-Ebene
    const wipe = (a, b, w, h) => {
      if (!hasText) return;
      const m = x.getTransform(); t.setTransform(m); t.clearRect(a - 1, b - 1, w + 2, h + 2);
      if (Math.abs(w * m.a) >= cv.width * .98 && Math.abs(h * m.d) >= cv.height * .98) { t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, cv.width, cv.height); hasText = false; }
    };
    for (const k of ['fill', 'stroke', 'strokeRect', 'putImageData']) x[k] = (...a) => { it.dirty = true; return C[k].apply(x, a); };
    x.clearRect = (...a) => { it.dirty = true; wipe(...a); C.clearRect.apply(x, a); };
    x.fillRect = (...a) => { it.dirty = true; if (hasText && x.globalAlpha > .98 && !clear(x.fillStyle)) wipe(...a); C.fillRect.apply(x, a); };
    x.drawImage = (...a) => {
      it.dirty = true;
      if (hasText && x.globalAlpha > .98) { const n = a.length, i = n > 5 ? 5 : 1; wipe(a[i], a[i + 1], n > 3 ? a[i + 2] : a[0].width, n > 3 ? a[i + 3] : a[0].height); }
      C.drawImage.apply(x, a);
    };
    for (const k of ['createLinearGradient', 'createRadialGradient']) x[k] = (...a) => {
      const q = C[k].apply(x, a), add = q.addColorStop;
      q.addColorStop = (o, c) => { if (clear(c)) q.retroClear = true; add.call(q, o, c); };
      return q;
    };
    x.roundRect = (a, b, w, h) => x.rect(a, b, w, h);
    Object.defineProperty(x, 'shadowBlur', { get: () => 0, set() {} });
    Object.defineProperty(x, 'font', { get: () => FONT.get.call(x), set: v => FONT.set.call(x, fontOf(String(v))) });
    for (const k of ['fillText', 'strokeText']) x[k] = (str, a, b, max) => {
      it.dirty = true; str = String(str);
      if (me.dataset.text === 'pixel') return C[k].call(x, str, a, b);
      if (EMOJI.test(str)) {
        // Icons werden verpixelt, der Text daneben bleibt lesbar
        const parts = str.split(/([\uE100-\uE3FF]+)/).filter(Boolean);
        if (parts.length === 1) return C[k].call(x, str, a, b);
        const al = x.textAlign, full = C.measureText.call(x, str).width;
        let q = a - (al === 'center' ? full / 2 : al === 'right' || al === 'end' ? full : 0);
        x.textAlign = 'left';
        for (const v of parts) { const n = C.measureText.call(x, v).width; if (v.trim()) x[k](v, q, b); q += n; }
        x.textAlign = al; return;
      }
      hasText = true;
      t.setTransform(x.getTransform()); t.globalAlpha = Math.max(x.globalAlpha, .001);
      for (const p of ['textAlign', 'textBaseline', 'fillStyle', 'strokeStyle', 'lineWidth']) t[p] = x[p];
      t.font = FONT.get.call(x);
      // blasse Hinweise lesbar machen
      if (typeof t.fillStyle === 'string') { const m = /^rgba\((.*), ([\d.]+)\)$/.exec(t.fillStyle); if (m && +m[2] > .08 && +m[2] < .75) t.fillStyle = `rgba(${m[1]}, .75)`; }
      // zu dunkle Schrift aufhellen
      const hex = /^#(..)(..)(..)$/.exec(t.fillStyle);
      if (hex && !me.dataset.dark) { const v = hex.slice(1).map(z => parseInt(z, 16)), m = Math.max(...v); if (m < 150) t.fillStyle = `rgb(${v.map(z => Math.round((z + 12) * 175 / (m + 12)))})`; }
      // zu breite Zeilen passend verkleinern
      const wide = t.measureText(str).width * Math.abs(t.getTransform().a || 1), room = Math.min(cv.width * .95, max || 1e9);
      if (wide > room) t.font = t.font.replace(/[\d.]+(?=px)/, n => Math.max(9, n * room / wide));
      if (k === 'fillText') { const f = t.fillStyle, o = Math.max(1, parseFloat(/[\d.]+(?=px)/.exec(t.font)) / 12); t.fillStyle = 'rgba(5,7,15,.8)'; C.fillText.call(t, str, a + o, b + o); t.fillStyle = f; }
      C[k].call(t, str, a, b);
    };
    it.show = () => {
      it.dirty = false;
      const w = small.width, h = small.height;
      if (!cv.width || !cv.height) return;
      s.imageSmoothingEnabled = true; s.clearRect(0, 0, w, h);
      s.drawImage(back, 0, 0, cv.width, cv.height, 0, 0, cv.width / PX, cv.height / PX);
      try { quant(s, w, h, back2); } catch { /* fremdes Bild ohne Freigabe: ohne Palette zeigen */ }
      g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
      g.drawImage(small, 0, 0, w * PX, h * PX);
      if (hasText) g.drawImage(text, 0, 0);
    };
    all.push(it);
    return x;
  }
  P.getContext = function (kind, o) {
    if (kind !== '2d' || !this.isConnected || this.matches(SKIP)) return getContext.call(this, kind, o);
    return this.retro ||= wrap(this);
  };
  // Bild als Pixelbild: retroImage(img, 180) → Canvas mit 180 px Kantenlänge
  window.retroImage = (img, n) => {
    const c = document.createElement('canvas'); c.width = c.height = n;
    const s = getContext.call(c, '2d', { willReadFrequently: true });
    s.imageSmoothingQuality = 'high'; s.drawImage(img, 0, 0, n, n); quant(s, n, n);
    return c;
  };
  // Diese Spiele zählen in Bildern. Auf Schirmen mit 120 oder 144 Hz liefen sie sonst doppelt so schnell: höchstens 60 Bilder pro Sekunde
  const raf = window.requestAnimationFrame.bind(window), STEP = 1000 / 60;
  let queue = new Map(), nr = 0, waiting = false, before = 0, due = 0;
  const tick = t => {
    due = Math.min(due + t - before, STEP * 1.5); before = t;
    if (due < STEP - 1.5) return raf(tick);
    due = Math.max(0, due - STEP); waiting = false;
    const now = queue; queue = new Map();
    for (const f of now.values()) try { f(t); } catch (e) { reportError(e); }
  };
  window.requestAnimationFrame = f => { queue.set(++nr, f); if (!waiting) { waiting = true; raf(tick); } return nr; };
  window.cancelAnimationFrame = i => queue.delete(i);

  // Tasten auf dem Bildschirm für Spiele, die eine Tastatur wollen: data-pad="ArrowLeft ArrowRight | Space=Sprung"
  // Vor dem Strich links, danach rechts. Ohne Text gibt es bei Pfeiltasten einen Pfeil. Nur zu sehen, wenn mit dem Finger gespielt wird.
  if (me.dataset.pad) addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style'), pad = document.createElement('div');
    css.textContent = `html.mit-maus .pad{display:none}.pad{position:fixed;inset:auto 0 0;z-index:40;display:flex;justify-content:space-between;align-items:flex-end;padding:10px max(12px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));pointer-events:none}
.pad>div{display:grid;grid-auto-flow:column;gap:10px;align-items:end}.pad>.kreuz{grid-template:"a o b" "l u r"/62px 62px 62px;gap:6px}
.pad button{pointer-events:auto;min-width:66px;height:62px;padding:0 12px;border:0;font:700 17px Pixel,sans-serif;color:#f3e9d2;background:rgba(34,45,85,.88);box-shadow:inset 0 4px #4f63a3,inset 0 -4px #161d3a,0 0 0 4px #05070f;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.pad .kreuz button{min-width:0;width:62px;padding:0}.pad button.an{background:#e8b84e;color:#2a1c08;box-shadow:inset 0 -4px #b7842f,0 0 0 4px #05070f}.pad svg{width:26px;height:26px;display:block;margin:auto;fill:currentColor}
@media(orientation:portrait){html.mit-finger body{justify-content:flex-start!important;padding-top:8px!important}}`;
    pad.className = 'pad';
    const TURN = { ArrowUp: 0, ArrowRight: 90, ArrowDown: 180, ArrowLeft: 270 }, AREA = { ArrowUp: 'o', ArrowRight: 'r', ArrowDown: 'u', ArrowLeft: 'l' };
    for (const part of me.dataset.pad.split('|')) {
      const box = document.createElement('div'), list = part.trim().split(/\s+/).filter(Boolean);
      if (list.length > 2 && list.every(k => k in TURN)) box.className = 'kreuz';
      for (const one of list) {
        const [code, label] = one.split('='), b = document.createElement('button'), key = code === 'Space' ? ' ' : code.replace(/^Key/, '').replace(/^[A-Z]$/, c => c.toLowerCase());
        if (label) b.textContent = label.replace(/_/g, ' '); else b.innerHTML = `<svg viewBox="0 0 8 8" style="rotate:${TURN[code]}deg"><path d="M3 0h2v1h1v1h1v1h1v1H5v4H3V4H0V3h1V2h1V1h1z"/></svg>`;
        b.ariaLabel = label ?? code; b.tabIndex = -1; if (box.className) b.style.gridArea = AREA[code];
        const send = type => { const e = new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }), n = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32 }[code] ?? key.toUpperCase().charCodeAt(0); for (const p of ['keyCode', 'which']) Object.defineProperty(e, p, { get: () => n }); document.body.dispatchEvent(e); };
        const up = () => { if (b.className) { b.className = ''; send('keyup'); } };
        b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (!b.className) { b.className = 'an'; send('keydown'); } };
        b.onpointerup = b.onpointercancel = b.onlostpointercapture = up; b.oncontextmenu = e => e.preventDefault();
        box.append(b);
      }
      pad.append(box);
    }
    document.head.append(css); document.body.append(pad);
  });

  raf(function loop() { raf(loop); for (const i of all) if (i.dirty) i.show(); });
  // Schrift kommt nach dem ersten Bild: einmal neu zeigen
  document.fonts?.load('16px Pixel');
})();
