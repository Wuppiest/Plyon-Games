// Spielstart: Das Modul fliegt aus dem Regal in den Schlitz der Konsole, der Bildschirm geht an und wird zum Spiel.
const U = 4, W = 88, H = 52, SX = 26, SY = 11, SW = 36, SH = 27; // Konsole und Bildschirm in Kunstpixeln
const CARD_W = 132, CARD_X = (W * U - CARD_W) / 2, HOVER = -184, IN = -22;
const INK = '#0a0a14';

function drawConsole(cv) {
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), p = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // Schlitz
  p(24, 0, 40, 6, INK); p(25, 1, 38, 4, '#33205a'); p(25, 1, 38, 1, '#8a63c8');
  // Korpus mit abgestuften Ecken
  p(4, 4, 80, 48, INK); p(2, 6, 84, 44, INK); p(0, 9, 88, 38, INK);
  p(5, 5, 78, 46, '#5b3a94'); p(3, 7, 82, 42, '#5b3a94'); p(1, 10, 86, 36, '#5b3a94');
  p(5, 5, 78, 1, '#8a63c8'); p(3, 7, 2, 1, '#8a63c8'); p(83, 7, 2, 1, '#8a63c8'); p(1, 10, 1, 34, '#7a54b6');
  p(5, 49, 78, 2, '#33205a'); p(3, 47, 2, 2, '#33205a'); p(83, 47, 2, 2, '#33205a'); p(86, 10, 1, 36, '#33205a');
  // Bildschirmrahmen
  p(SX - 4, SY - 3, SW + 8, SH + 9, INK); p(SX - 3, SY - 2, SW + 6, SH + 7, '#232a45');
  p(SX - 1, SY - 1, SW + 2, SH + 2, INK); p(SX + 13, SY + SH + 2, 10, 1, '#5b678c');
  // Steuerkreuz
  p(9, 17, 6, 14, INK); p(5, 21, 14, 6, INK); p(10, 18, 4, 12, '#aab4cc'); p(6, 22, 12, 4, '#aab4cc'); p(10, 29, 4, 1, '#7d88a6'); p(6, 25, 4, 1, '#7d88a6'); p(14, 25, 4, 1, '#7d88a6');
  // Knöpfe
  for (const [x, y, c, l, d] of [[75, 16, '#e8b84e', '#f7d98a', '#b7842f'], [68, 25, '#58b3ac', '#6fe8d5', '#2f6f78']]) {
    p(x, y, 8, 8, INK); p(x + 1, y + 1, 6, 6, c); p(x + 1, y + 1, 6, 1, l); p(x + 1, y + 6, 6, 1, d);
  }
  // Lautsprecher, Start und Auswahl
  for (let i = 0; i < 4; i++) p(69 + i * 3, 38, 1, 6, INK);
  p(6, 39, 6, 2, INK); p(14, 39, 6, 2, INK);
}

const box = (cls, ...kids) => { const d = document.createElement('div'); d.className = cls; d.append(...kids); return d; };

// from: Element, an dem das Modul losfliegt, card: eigenes Modul-Element, cover: Bild für den Bildschirm.
// clicked: Modul ist eingerastet, done: alles ist schwarz verdeckt, reveal(): das Spiel wird langsam hell.
// Tippen oder eine Taste überspringt.
export function insert({ from, card, cover }) {
  const r = from.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  const cv = document.createElement('canvas'); drawConsole(cv);
  const screen = box('con-screen', cover), led = box('con-led'), body = box('con-body', cv, screen, led);
  const slotCard = box('con-card', card), rig = box('con-rig', slotCard, body), shade = box('insert-shade'), root = box('insert', box('insert-bg'), rig, shade);
  root.setAttribute('aria-hidden', 'true'); card.tabIndex = -1;

  const s = Math.min(1.5, vw / (W * U + 20), vh / 412);
  const left = (vw - W * U * s) / 2, top = (vh - (H * U - HOVER) * s) / 2 - HOVER * s;
  const cx = (SX + SW / 2) * U, cy = (SY + SH / 2) * U; // Bildschirmmitte
  const at = (x, y, k) => `translate(${x - cx * k}px,${y - cy * k}px) scale(${k})`; // Bildschirmmitte liegt auf x, y
  const full = Math.max(vw / (SW * U), vh / (SH * U)) * 1.06, home = at(left + cx * s, top + cy * s, s);
  rig.style.transform = home;
  document.body.append(root);

  const k0 = r.width / CARD_W / s, x0 = (r.left - left) / s, y0 = (r.top - top) / s;
  const pose = (x, y, k = 1, turn = 0) => `translate(${x}px,${y}px) rotate(${turn}deg) scale(${k})`;
  const anims = [
    // Ab dem Einrasten ganz dicht, weil dahinter schon das Spiel lädt
    root.firstChild.animate([{ opacity: 0 }, { opacity: .9, offset: .32 }, { opacity: .9, offset: .8 }, { opacity: 1 }], { duration: 940, fill: 'both' }),
    body.animate({ transform: [`translateY(${(vh - top) / s + 20}px)`, 'none'] }, { duration: 420, delay: 80, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'both' }),
    // Beim Flug liegt das Modul vor der Konsole, danach dahinter, also im Schlitz
    slotCard.animate({ zIndex: [2, 2] }, { duration: 560 }),
    slotCard.animate([
      { transform: pose(x0, y0, k0), easing: 'cubic-bezier(.4,0,.2,1)' },
      { transform: pose((x0 + CARD_X) / 2, Math.min(y0, HOVER) * .35 + (y0 + HOVER) * .325, (k0 + 1.12) / 2, x0 > CARD_X ? 7 : -7), offset: .3, easing: 'cubic-bezier(.2,.6,.3,1)' },
      { transform: pose(CARD_X, HOVER), offset: .62 },
      { transform: pose(CARD_X, HOVER), offset: .7, easing: 'ease-in' },
      { transform: pose(CARD_X, IN) },
    ], { duration: 900, fill: 'both' }),
    // Einrasten
    rig.animate([0, 7, -3, 2, 0].map(y => ({ transform: at(left + cx * s, top + cy * s + y * s, s) })), { duration: 200, delay: 890 }),
    led.animate({ opacity: [0, 1] }, { duration: 1, delay: 960, fill: 'both' }),
    screen.firstChild.animate({ opacity: [0, .9, .2, 1] }, { duration: 220, delay: 1000, easing: 'steps(4)', fill: 'both' }),
    rig.animate({ transform: [home, at(vw / 2, vh / 2, full)] }, { duration: 420, delay: 1420, easing: 'cubic-bezier(.6,0,.8,.4)', fill: 'forwards' }),
    shade.animate({ opacity: [0, 1] }, { duration: 260, delay: 1600, easing: 'ease-in', fill: 'both' }),
  ];
  const skip = e => { if (e.repeat) return; e.preventDefault(); e.stopPropagation(); anims.forEach(a => a.finish()); };
  root.onclick = skip;
  addEventListener('keydown', skip, true);
  return {
    clicked: led.getAnimations()[0].finished,
    done: Promise.all(anims.map(a => a.finished)).then(() => { removeEventListener('keydown', skip, true); root.onclick = null; }),
    reveal() {
      root.style.pointerEvents = 'none';
      root.animate({ opacity: [1, 0] }, { duration: 800, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => root.remove());
    },
  };
}
