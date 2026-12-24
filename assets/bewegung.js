// Übergänge für alles außerhalb der Spiele. Was aufgeht, wächst aus dem Knopf, auf den man gedrückt hat, und verschwindet auch wieder dorthin.
// Plyon Games bewegt sich weich, Arcade in groben Stufen. Bei „Bewegung reduzieren“ passiert nichts davon, dann wechselt alles sofort.
import { area } from './areas.js';
import { calm } from './parts.js';

export const rest = { on: false }; // kurz an, wenn der Browser den Schritt zurück schon selbst gezeigt hat (Wischen am Handy)
const still = () => calm.matches || rest.on || document.hidden;
const ease = (ms, leaving) => area() === 'arcade' ? `steps(${Math.max(4, Math.round(ms / 40))})` : leaving ? 'cubic-bezier(.5,0,.8,.4)' : 'cubic-bezier(.2,.8,.2,1)';

export function move(node, frames, ms, { leaving = false, ...more } = {}) {
  return still() || !node?.animate ? null : node.animate(frames, { duration: ms, easing: ease(ms, leaving), ...more });
}
// Mehrere Teile kommen kurz nacheinander herein
export function rise(nodes, { x = 0, y = 20, ms = 340, gap = 45, delay = 0, most = 12 } = {}) {
  [...nodes].slice(0, most).forEach((n, i) => move(n, [{ opacity: 0, transform: `translate(${x}px,${y}px)` }], ms, { delay: delay + i * gap, fill: 'backwards' }));
}
// Geht hinaus und ist danach weg. Klicks gehen schon vorher hindurch.
export function out(node, frames, ms, more) {
  const run = move(node, frames, ms, { leaving: true, fill: 'forwards', ...more });
  if (!run) return node.remove();
  node.inert = true; node.style.pointerEvents = 'none';
  run.finished.catch(() => {}).then(() => node.remove());
}
// Dasselbe für etwas, das stehen bleibt oder gleich neu gefüllt wird: Eine Kopie geht hinaus. under: hinter dem Neuen
export function ghost(node, frames, ms, { under = false, ...more } = {}) {
  if (still()) return;
  const copy = node.cloneNode(true), a = [node, ...node.querySelectorAll('*')], b = [copy, ...copy.querySelectorAll('*')];
  b.forEach(n => n.removeAttribute('id')); copy.setAttribute('aria-hidden', 'true');
  node[under ? 'before' : 'after'](copy);
  a.forEach((n, i) => { if (n.tagName === 'CANVAS' && n.width && n.height) b[i].getContext('2d').drawImage(n, 0, 0); if (n.scrollTop) b[i].scrollTop = n.scrollTop; if (n.scrollLeft) b[i].scrollLeft = n.scrollLeft; });
  out(copy, frames, ms, more);
}

/* Ganze Seite aus einer Stelle heraus und wieder hinein. spot: Rechteck auf dem Bildschirm */
const cut = r => `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px round ${area() === 'arcade' ? 0 : Math.min(18, r.width / 2)}px)`;
const FULL = 'inset(0px 0px 0px 0px round 0px)';
export const spotOf = node => { const r = node?.getBoundingClientRect(); return r?.width ? r : null; };
export function grow(node, spot) { move(node, spot ? { clipPath: [cut(spot), FULL] } : { opacity: [0, 1] }, spot ? 440 : 200); }
export function shrink(node, spot) {
  if (spot) out(node, [{ clipPath: FULL, opacity: 1 }, { opacity: 1, offset: .75 }, { clipPath: cut(spot), opacity: 0 }], 340, { easing: area() === 'arcade' ? 'steps(8)' : 'cubic-bezier(.5,0,.2,1)' });
  else out(node, { opacity: [1, 0] }, 180);
}

/* Fenster von unten, verdeckt dabei schon alles dahinter */
const LOW = 'inset(100% 0px 0px 0px round 24px 24px 0px 0px)', UP = 'inset(0% 0px 0px 0px round 0px 0px 0px 0px)';
export function lift(node, inner) { move(node, { clipPath: [LOW, UP] }, 420); move(inner, { transform: ['translateY(160px)', 'none'] }, 420); }
export function lower(node, inner) { move(inner, { transform: ['none', 'translateY(120px)'] }, 280, { leaving: true, fill: 'forwards' }); out(node, { clipPath: [UP, LOW] }, 280); }

/* Pop-up an einem der runden Knöpfe */
export const popIn = panel => move(panel, { opacity: [0, 1, 1], transform: ['scale(.55)', 'none'] }, 280);
export const popOut = panel => ghost(panel, { opacity: [1, 0], transform: ['none', 'scale(.6)'] }, 170);
