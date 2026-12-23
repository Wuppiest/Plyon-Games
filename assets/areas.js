// Zwei Bereiche: Plyon Games (modern.css) und Plyon Games Arcade (style.css). Hier wird zwischen beiden gewechselt.
import { write } from './api.js';
import { calm } from './parts.js';

const page = document.documentElement;
export const area = () => page.dataset.area;
// Den Anfang macht das kleine Skript im Kopf von index.html, sonst blitzt kurz der falsche Bereich auf
export function wearArea(name) {
  page.dataset.area = name;
  for (const l of document.querySelectorAll('link[data-area]')) l.media = l.dataset.area === name ? 'all' : 'not all';
  document.querySelector('meta[name=theme-color]').content = name === 'arcade' ? '#2a2232' : '#f6f8f9';
  mark(name);
  write('plyon.area', name);
}
function mark(name) {
  for (const a of document.querySelectorAll('.switch a')) { if (a.dataset.area === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
}
// Gescrollt: Dann bekommt die Leiste oben eine Kante
addEventListener('scroll', () => page.classList.toggle('down', scrollY > 2), { passive: true });

// Erst rutscht der Schalter, dann breitet sich der andere Bereich von ihm aus. change() tauscht, sobald alles verdeckt ist.
export async function sweep(to, tab, change) {
  if (calm.matches || !tab.animate) return change();
  mark(to); await new Promise(ok => setTimeout(ok, 150));
  const r = tab.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (to === 'arcade') return blocks(x, y, change);
  const sheet = document.createElement('div'), far = Math.hypot(Math.max(x, innerWidth - x), innerHeight) + 40;
  sheet.className = 'sweep'; document.body.append(sheet);
  await sheet.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 460, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' }).finished;
  change();
  await sheet.animate({ opacity: [1, 0] }, { duration: 320, easing: 'ease-out', fill: 'forwards' }).finished;
  sheet.remove();
}
// In die Spielhalle: Der Bildschirm zerfällt in grobe Pixel und baut sich neu auf
function blocks(x, y, change) {
  const S = 28, cv = document.createElement('canvas'), W = cv.width = Math.ceil(innerWidth / S), H = cv.height = Math.ceil(innerHeight / S), g = cv.getContext('2d');
  cv.className = 'sweep'; cv.style.cssText = `width:${W * S}px;height:${H * S}px;background:none`; document.body.append(cv);
  const far = Math.hypot(Math.max(x, innerWidth - x), innerHeight), cells = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) cells.push([i, j, Math.hypot((i + .5) * S - x, (j + .5) * S - y) / far * .72 + Math.random() * .28, Math.random()]);
  const T = 420;
  return new Promise(done => {
    let start = 0, half = false;
    const step = t => {
      start ||= t;
      const p = (t - start) / T, out = p > 1.12;
      g.clearRect(0, 0, W, H);
      if (out && !half) { half = true; change(); start = t - 1.12 * T; }
      const q = out ? p - 1.12 : p;
      for (const [i, j, at, c] of cells) {
        const d = q - at; if (out ? d > 0 : d < 0) continue;
        g.fillStyle = Math.abs(d) < .1 && c < .3 ? ['#e8b84e', '#6fe8d5', '#f0716a'][c * 10 | 0] : '#0b1020';
        g.fillRect(i, j, 1, 1);
      }
      if (q > 1 && out) { cv.remove(); done(); } else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
