// Geöffnete Spielebox: fliegt aus dem Regal, klappt auf und zeigt Infos, Modul, Sterne und Kommentare.
import { LOCAL, addComment, getReview, removeComment, setStars } from './reviews.js';

const W = 132, H = 184; // eine Hälfte der Hülle, so groß wie die Box im Regal
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const STAR = '<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><path class="star-edge" d="M5 0h2v1h1v2h4v3h-1v1h-1v2h1v3H8v-1H4v1H1V9h1V7H1V6H0V3h4V1h1z"/><path class="star-in" d="M5 1h2v3h4v1h-1v1H9v3h1v2H8v-1H7V9H5v1H4v1H2V9h1V6H2V5H1V4h4z"/></svg>';

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids); return n;
}

// Vorderseite der Box, im Regal und auf dem Deckel gleich
export function boxFace(game, cover) {
  return [
    el('span', { className: 'box-top', textContent: 'Plyon' }),
    el('span', { className: 'box-art' }, cover),
    el('span', { className: 'box-name', textContent: game.title }),
  ];
}

// color, cover(game), card(game): Farbe, Bild und Modul zum Spiel. onPlay(modul) und onClose() meldet die Box zurück.
export function createDetail({ color, cover, card, onPlay, onClose }) {
  let game = null, root = null, wrap, kase, lid, sheet, cart, from = null, anims = [], move = null, slots = [];

  // Weg der Box: Platz im Regal, herausziehen, geschlossen in der Mitte, aufgeklappt. Rückwärts stellt er sie zurück.
  function path(k) {
    const r = from.getBoundingClientRect(), t = wrap.getBoundingClientRect(), s = r.width / W, x = r.left - t.left - W * s, y = r.top - t.top;
    const pose = (x, y, z) => `translate(${x}px,${y}px) scale(${z})`; // die rechte Hälfte ist die geschlossene Box
    return [
      { transform: pose(x, y, s), easing: 'cubic-bezier(.3,0,.4,1)' },
      { transform: pose(x - W * s * .06, y - H * s * .24, s * 1.06), offset: .22, easing: 'cubic-bezier(.4,0,.2,1)' },
      { transform: pose(-W * k / 2, 0, k), offset: .58, easing: 'cubic-bezier(.4,0,.2,1)' },
      { transform: pose(0, 0, k) },
    ];
  }

  function facts(g) {
    const bot = g.mp || g.category === 'Gegen den Bot';
    return el('dl', {}, ...[['Kategorie', g.category], ['Spieler', bot ? 'Du gegen Computer' : '1 Spieler'], ['Steuerung', g.keys ? 'Tastatur' : 'Touch und PC']]
      .flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  }

  function reviews(g) {
    const stars = el('div', { className: 'rate', role: 'group', ariaLabel: 'Deine Bewertung' });
    const verdict = el('span', { className: 'verdict' }), status = el('p', { className: 'status', role: 'status' });
    const list = el('ul', { className: 'comments' });
    const text = el('textarea', { id: 'comment', maxLength: 300, rows: 2, placeholder: 'Wie findest du das Spiel?' });
    const send = el('button', { className: 'btn small', textContent: 'Speichern', type: 'submit', disabled: true });
    const run = async (job, done) => {
      status.textContent = '';
      try { paint(await job()); done?.(); } catch (e) { console.error(e); status.textContent = 'Das konnte dein Browser nicht speichern. Im privaten Modus geht das oft nicht.'; }
    };
    const btns = [1, 2, 3, 4, 5].map(n => {
      const b = el('button', { type: 'button', innerHTML: STAR, ariaLabel: n === 1 ? '1 Stern' : `${n} Sterne` });
      b.onclick = () => run(() => setStars(g.id, n)).then(() => {
        if (!calm.matches) btns.slice(0, n).forEach((x, i) => x.animate({ transform: ['none', 'translateY(-8px)', 'none'] }, { duration: 200, delay: i * 40, easing: 'steps(4)' }));
      });
      return b;
    });
    stars.append(...btns);
    function paint(r) {
      btns.forEach((b, i) => { b.classList.toggle('on', i < r.stars); b.setAttribute('aria-pressed', i + 1 === r.stars); });
      verdict.textContent = r.stars ? `${r.stars} von 5` : 'Noch nicht bewertet';
      list.replaceChildren(...r.comments.map(c => el('li', {},
        el('p', { textContent: c.text }),
        el('time', { textContent: new Date(c.at).toLocaleDateString('de', { day: 'numeric', month: 'long', year: 'numeric' }) }),
        el('button', { type: 'button', className: 'link', textContent: 'Löschen', onclick: () => run(() => removeComment(g.id, c.id), () => text.focus({ preventScroll: true })) }))));
    }
    text.oninput = () => { send.disabled = !text.value.trim(); };
    const form = el('form', { onsubmit: e => {
      e.preventDefault();
      const t = text.value.trim();
      if (t) run(() => addComment(g.id, t), () => { text.value = ''; send.disabled = true; });
    } }, el('label', { htmlFor: 'comment', textContent: 'Kommentar' }), text, send);
    getReview(g.id).then(paint);
    return el('section', { className: 'reviews' }, el('h3', { textContent: 'Deine Bewertung' }), el('div', { className: 'rate-row' }, stars, verdict), form, status, list,
      ...(LOCAL ? [el('p', { className: 'local', textContent: 'Sterne und Kommentare siehst bisher nur du, auf diesem Gerät.' })] : []));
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
    sheet = el('div', { className: 'sheet' },
      el('h2', { id: 'detail-title', textContent: g.title }), el('p', { textContent: g.info || 'Zu diesem Spiel gibt es noch keine Beschreibung.' }), play, reviews(g));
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
        move = kase.animate(path(k), { duration: 1100, fill: 'backwards' }),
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

  // Zuklappen und zurück ins Regal: dieselbe Animation rückwärts
  async function hide(now) {
    if (!root) return;
    const mine = root; game = null;
    if (!now && anims.length && from?.isConnected) {
      root.inert = true;
      move.effect.setKeyframes(path(size())); // Platz neu messen, falls sich etwas verschoben hat
      anims.forEach(a => { a.effect.updateTiming({ fill: 'both' }); a.updatePlaybackRate(-1.4); a.play(); });
      await Promise.all(anims.map(a => a.finished)).catch(() => {});
    }
    if (root === mine) drop();
  }

  addEventListener('resize', size);
  return { show, hide, get game() { return game; }, set inert(v) { if (root) root.inert = v; }, focus() { cart?.classList.remove('taken'); root?.querySelector('.gold').focus({ preventScroll: true }); } };
}
