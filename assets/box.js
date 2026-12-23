// Geöffnete Spielebox: fliegt aus dem Regal, klappt auf und zeigt Infos, Modul, Sterne und Kommentare.
import { LOCAL } from './api.js';
import { PIXEL_STAR, calm, el, players, reviews, settings, stars } from './parts.js';
import { hasBoard, section } from './scores.js';

const W = 132, H = 184; // eine Hälfte der Hülle, so groß wie die Box im Regal
const HOP = [{ transform: ['none', 'translateY(-8px)', 'none'] }, { duration: 200, easing: 'steps(4)' }];

// Durchschnitt aus dem Regal: rated ist [Sterne, Anzahl]
export const chip = rated => el('span', { className: 'rated', title: stars(rated), innerHTML: `${PIXEL_STAR}<b>${rated[0].toLocaleString('de')}</b>` });
// Vorderseite der Box, im Regal und auf dem Deckel gleich
export function boxFace(game, cover) {
  return [
    el('span', { className: 'box-top', textContent: 'Plyon' }),
    el('span', { className: 'box-art' }, cover),
    ...(game.online ? [el('span', { className: 'tag', textContent: 'Multiplayer' })] : []),
    el('span', { className: 'box-name' }, el('b', { textContent: game.title }), ...(game.studio ? [el('small', { textContent: game.studio })] : [])),
    ...(game.rated ? [chip(game.rated)] : []),
  ];
}

// color, cover(game), card(game): Farbe, Bild und Modul zum Spiel. onPlay(modul), onOnline(game), onStudio(name), onRated(game, [Sterne, Anzahl]) und onClose() meldet die Box zurück.
export function createDetail({ color, cover, card, onPlay, onOnline, onStudio, onRated, onClose }) {
  let game = null, root = null, wrap, kase, lid, sheet, cart, board, from = null, anims = [], slots = [];

  const pose = (x, y, z) => `translate(${x}px,${y}px) scale(${z})`; // die rechte Hälfte ist die geschlossene Box
  function shelfPlace() {
    const r = from.getBoundingClientRect(), t = wrap.getBoundingClientRect(), s = r.width / W;
    return [r.left - t.left - W * s, r.top - t.top, s];
  }
  // Weg der Box: Platz im Regal, herausziehen, geschlossen in der Mitte, aufgeklappt
  function path(k) {
    const [x, y, s] = shelfPlace();
    return [
      { transform: pose(x, y, s), easing: 'cubic-bezier(.3,0,.4,1)' },
      { transform: pose(x - W * s * .06, y - H * s * .24, s * 1.06), offset: .22, easing: 'cubic-bezier(.4,0,.2,1)' },
      { transform: pose(-W * k / 2, 0, k), offset: .58, easing: 'cubic-bezier(.4,0,.2,1)' },
      { transform: pose(0, 0, k) },
    ];
  }

  function facts(g) {
    return el('dl', {}, ...[['Kategorie', g.category], ['Spieler', players(g)], ['Steuerung', g.keys ? 'Tastatur' : 'Touch und PC']]
      .flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  }

  function size() {
    if (!root) return;
    const vw = innerWidth, vh = innerHeight, side = vw > vh && vw >= 560;
    root.classList.toggle('side', side);
    const k = Math.min(1.9, side ? Math.min(vw * .44 / (2 * W), (vh - 48) / H) : Math.min((vw - 40) / (2 * W), vh * .36 / H));
    wrap.style.width = 2 * W * k + 'px'; wrap.style.height = H * k + 'px';
    kase.style.transform = `scale(${k})`;
    return k;
  }

  function show(g, source) {
    if (root) drop();
    game = g; from = source ?? null;
    cart = card(g); cart.onclick = () => onPlay(cart); cart.title = `${g.title} spielen`; cart.tabIndex = -1;
    const cov = el('div', { className: 'lid-out' }, ...boxFace(g, cover(g)));
    const star = from?.parentNode.querySelector('.fav')?.cloneNode(true); // der Stern geht mit
    if (star) { star.inert = true; cov.append(star); }
    lid = el('div', { className: 'lid' }, el('div', { className: 'lid-in' }, facts(g)), cov);
    kase = el('div', { className: 'case' }, el('div', { className: 'tray' }, cart), lid);
    wrap = el('div', { className: 'case-wrap' }, kase);
    const play = el('button', { className: 'btn gold', textContent: 'Spielen', onclick: () => onPlay(cart) });
    board = hasBoard(g) ? section(g) : null;
    sheet = el('div', { className: 'sheet' },
      el('h2', { id: 'detail-title', textContent: g.title }), ...(g.studio ? [el('p', { className: 'studio' }, 'von ', el('button', { type: 'button', className: 'link', textContent: g.studio, title: `Alle Spiele von ${g.studio}`, onclick: () => onStudio(g.studio) }))] : []), el('p', { textContent: g.info || 'Zu diesem Spiel gibt es noch keine Beschreibung.' }), 
      el('div', { className: 'sheet-go' }, play, ...(g.online && !LOCAL ? [el('button', { className: 'btn', textContent: 'Mit Freunden', onclick: () => onOnline(g) })] : [])), ...(g.options ? [settings(g)] : []), ...(board ? [board] : []), reviews(g, { star: PIXEL_STAR, hop: HOP, onRated }));
    const bg = el('div', { className: 'detail-bg', onclick: onClose });
    root = el('div', { className: 'detail', role: 'dialog', ariaModal: 'true' }, bg,
      el('div', { className: 'detail-in' }, wrap, sheet), el('button', { className: 'btn small detail-close', ariaLabel: 'Box schließen', textContent: '×', onclick: onClose }));
    root.setAttribute('aria-labelledby', 'detail-title');
    root.style.setProperty('--cat', color(g));
    root.addEventListener('wheel', e => { if (!sheet.contains(e.target) || sheet.scrollHeight <= sheet.clientHeight) e.preventDefault(); }, { passive: false });
    document.body.append(root);
    const k = size();
    if (from && !calm.matches && root.animate) {
      anims = [
        // Das Regal bleibt kurz hell, damit man die Lücke sieht
        bg.animate({ opacity: [0, 1] }, { duration: 420, delay: 240, fill: 'both' }),
        kase.animate(path(k), { duration: 1100, fill: 'backwards' }),
        lid.animate({ transform: ['rotateY(180deg)', 'rotateY(0deg)'] }, { duration: 480, delay: 600, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' }),
        sheet.animate({ opacity: [0, 1], transform: ['translateY(24px)', 'none'] }, { duration: 300, delay: 800, easing: 'ease-out', fill: 'backwards' }),
      ];
    }
    // Solange die Box draußen ist, ist ihr Platz leer, auch wenn sie in zwei Regalen steht
    slots = [...document.querySelectorAll('.box')].filter(b => b.dataset.id === g.id).map(b => b.parentNode);
    slots.forEach(li => { li.classList.add('out'); for (const c of li.children) c.style.visibility = 'hidden'; });
    play.focus({ preventScroll: true });
  }

  function drop() { root?.remove(); slots.forEach(li => { li.classList.remove('out'); for (const c of li.children) c.style.visibility = ''; }); root = game = null; anims = slots = []; }

  // Zuklappen und dabei in einem Zug zurück in die Lücke gleiten. Startet da, wo die Box gerade ist, auch mitten im Öffnen.
  async function hide(now) {
    if (!root) return;
    const mine = root; game = null;
    if (!now && anims.length && from?.isConnected) {
      root.inert = true;
      size();
      const bg = root.firstChild, look = e => getComputedStyle(e), at = look(kase).transform, seen = look(sheet).opacity, dark = look(bg).opacity;
      const angle = 180 * (1 - (anims[2].effect.getComputedTiming().progress ?? 1));
      anims.forEach(a => a.cancel());
      anims = [
        sheet.animate({ opacity: [seen, 0] }, { duration: 140, easing: 'ease-out', fill: 'both' }),
        root.lastChild.animate({ opacity: [1, 0] }, { duration: 140, fill: 'both' }),
        lid.animate({ transform: [`rotateY(${angle}deg)`, 'rotateY(180deg)'] }, { duration: 360, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' }),
        kase.animate({ transform: [at, pose(...shelfPlace())] }, { duration: 560, delay: 90, easing: 'cubic-bezier(.45,0,.15,1)', fill: 'both' }),
        bg.animate({ opacity: [dark, 0] }, { duration: 380, delay: 140, easing: 'ease-in-out', fill: 'both' }),
      ];
      await Promise.all(anims.map(a => a.finished)).catch(() => {});
    }
    if (root === mine) drop();
  }

  addEventListener('resize', size);
  return { show, hide, get game() { return game; }, set inert(v) { if (root) root.inert = v; }, focus() { board?.refresh(); cart?.classList.remove('taken'); root?.querySelector('.gold').focus({ preventScroll: true }); } };
}
