// Spielstart in Plyon Games: Das Bild rückt in die Mitte, ein Mauszeiger macht einen Doppelklick darauf, und es öffnet sich wie ein Fenster zum Spiel.
import { dark } from './library.js';

const POINTER = '<svg viewBox="0 0 28 34" aria-hidden="true"><path d="M3 2.5v24.2l6.1-5.4 4.2 9.6 5-2.2-4.2-9.4h8.2z" fill="#0f1d23" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>';
const box = (cls, ...kids) => { const d = document.createElement('div'); d.className = cls; d.append(...kids); return d; };

// from: Bild, das losfliegt, pic: eigenes Bild-Element dafür, bar: Höhe der Spielleiste, title: steht im Fensterkopf.
// Am Ende steht ein Ladebild: der Schriftzug auf seiner Farbe. Gibt dasselbe zurück wie insert.js: clicked (das Spiel darf laden, hier
// erst mit dem Ladebild, sonst stockt das Fenster beim Aufgehen), done (alles verdeckt), reveal() (Ladebild weg).
export function launch({ from, pic, bar, title }) {
  const r = from.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  const head = box('launch-head', title), face = box('launch-face', pic), tile = box('launch-tile', head, face), hand = box('launch-hand'), ring = box('launch-ring'), root = box('launch', box('launch-bg'), tile, ring, hand);
  const letters = pic.querySelector('.letters'), plain = box('launch-plain'), color = name => pic.style.getPropertyValue(name), shade = color('--s') === 'transparent' ? color('--c') : color('--s'), dash = box('launch-dash'), wait = box('launch-wait', dash);
  plain.style.background = shade; plain.style.color = dark(shade) ? '#0e1f26' : '#fff'; plain.append(wait); letters.before(plain);
  hand.innerHTML = POINTER; root.setAttribute('aria-hidden', 'true');
  // Ziel in der Mitte: quer 16 zu 9, auf dem Handy so breit wie es passt
  const w = Math.min(vw * .74, vh * .9, 620), h = w * 9 / 16, x = (vw - w) / 2, y = (vh - h) / 2;
  const at = (l, t, w2, h2, rad) => ({ left: l + 'px', top: t + 'px', width: w2 + 'px', height: h2 + 'px', borderRadius: rad + 'px' });
  Object.assign(tile.style, at(x, y, w, h, 14));
  document.body.append(root);

  const cx = x + w * .56, cy = y + h * .6, hx = Math.min(vw + 40, cx + vw * .34), hy = vh + 40;
  const go = (px, py, k = 1) => `translate(${px}px,${py}px) scale(${k})`;
  const T = 660, D = 180, OPEN = T + 2 * D + 10; // Ankunft, Abstand der zwei Klicks, Fenster geht auf
  const press = [1, .94, 1.02, 1].map(scale => ({ transform: `scale(${scale})` }));
  const anims = [
    root.firstChild.animate({ opacity: [0, 1] }, { duration: 260, easing: 'ease-out', fill: 'both' }),
    tile.animate([at(r.left, r.top, r.width, r.height, 0), at(x, y, w, h, 14)], { duration: 430, easing: 'cubic-bezier(.5,0,.1,1)', fill: 'backwards' }),
    // Der Zeiger kommt im Bogen von unten rechts
    hand.animate([
      { transform: go(hx, hy), easing: 'cubic-bezier(.3,.1,.3,1)' },
      { transform: go(cx + (hx - cx) * .22, cy + (hy - cy) * .12), offset: .72, easing: 'cubic-bezier(.3,0,.2,1)' },
      { transform: go(cx, cy) },
    ], { duration: 460, delay: T - 480, fill: 'both' }),
    ...[0, 1].flatMap(i => [
      hand.firstChild.animate({ transform: ['none', 'scale(.8)', 'none'] }, { duration: 150, delay: T + i * D, easing: 'ease-out' }),
      tile.animate(press, { duration: 170, delay: T + 20 + i * D, easing: 'ease-out', composite: 'add' }),
      ring.animate([{ opacity: .9, transform: `translate(${cx}px,${cy}px) scale(.2)` }, { opacity: 0, transform: `translate(${cx}px,${cy}px) scale(1)` }], { duration: 380, delay: T + 40 + i * D, easing: 'cubic-bezier(.1,.7,.3,1)' }),
    ]),
    // Fenster auf: oben entsteht die Leiste, der Rest füllt den Bildschirm
    tile.animate([at(x, y, w, h, 14), at(0, 0, vw, vh, 0)], { duration: 430, delay: OPEN, easing: 'cubic-bezier(.6,0,.15,1)', fill: 'forwards' }),
    head.animate({ height: ['0px', bar + 'px'], opacity: [0, 1] }, { duration: 320, delay: OPEN, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'both' }),
    hand.firstChild.animate({ opacity: [1, 0] }, { duration: 200, delay: OPEN + 60, fill: 'forwards' }),
    plain.animate({ opacity: [0, 1] }, { duration: 260, delay: OPEN + 260, easing: 'ease-in-out', fill: 'both' }),
  ];
  // Dauert das Laden länger, läuft unter dem Schriftzug ein Strich hin und her. Schon jetzt gestartet, damit er sich auch bewegt, während das Spiel rechnet.
  wait.animate({ opacity: [0, 1] }, { duration: 250, delay: OPEN + 1000, fill: 'both' });
  dash.animate({ transform: ['translateX(-100%)', 'translateX(250%)'] }, { duration: 1100, delay: OPEN + 1000, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out', fill: 'backwards' });
  const skip = e => { if (e.repeat) return; e.preventDefault(); e.stopPropagation(); anims.forEach(a => a.finish()); };
  root.onclick = skip;
  addEventListener('keydown', skip, true);
  const done = Promise.all(anims.map(a => a.finished)).then(() => { removeEventListener('keydown', skip, true); root.onclick = null; });
  return {
    clicked: done, done,
    reveal() {
      root.style.pointerEvents = 'none';
      for (const n of [letters, head]) n.animate({ opacity: [1, 0] }, { duration: 220, easing: 'ease-out', fill: 'forwards' });
      root.animate({ opacity: [1, 0] }, { duration: 520, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => root.remove());
    },
  };
}
