// Bereich Plyon Games: Bibliothek mit Liste links, großem Bild, Reihen und allen Covern. Jedes Spiel hat eine eigene Seite.
import { LOCAL } from './api.js';
import { rise } from './bewegung.js';
import { count, data, duration, fold, fresh, inArea, isFav, lastPlayed, loved, matches, score, timeOf, toggleFav } from './data.js';
import { STAR, calm, el, paintFav, players, reviews, settings, stars, touch } from './parts.js';
import { dayBoard, hasBoard, section } from './scores.js';
import { daily } from './tag.js';

const $ = id => document.getElementById(id), page = document.documentElement;
const HOP = [{ transform: ['none', 'scale(1.3)', 'none'] }, { duration: 260, easing: 'ease-out' }];
const LINES = {
  play: '<path d="M8 5.6v12.8a1 1 0 0 0 1.5.9l10.6-6.4a1 1 0 0 0 0-1.8L9.5 4.7A1 1 0 0 0 8 5.6z" fill="currentColor" stroke="none"/>',
  friends: '<circle cx="9" cy="8.5" r="3.3"/><path d="M2.8 19.2c.5-3.3 3-5.2 6.2-5.2s5.7 1.9 6.2 5.2"/><path d="M15.5 5.4a3.3 3.3 0 0 1 0 6.2M18 14.6c1.8.8 2.9 2.4 3.2 4.6"/>',
  dice: '<path d="M3.5 7.5h3.2c4.8 0 5.8 9 10.6 9h3.2M3.5 16.5h3.2c1.9 0 3.2-1.4 4.2-3.1M13.1 10.6c1-1.7 2.3-3.1 4.2-3.1h3.2M18 4.5l3 3-3 3M18 13.5l3 3-3 3"/>',
  back: '<path d="M14.5 5 7.5 12l7 7"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${LINES[name]}</svg>`;

/* Farbe des Spiels: games/farben.txt, sonst eine feste aus dieser Reihe */
const PAINT = ['#2f9488', '#d97a2b', '#3d86c6', '#cc4b40', '#6f9f3b', '#d9a52a', '#3c90a8', '#b86a3f'];
export const tone = g => g.color ?? PAINT[[...g.id].reduce((h, c) => h * 31 + c.charCodeAt(0) >>> 0, 7) % PAINT.length];
export function dark(hex) { // Schrift auf dieser Farbe: dunkel oder weiß
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b > .3;
}
export function wear(g) { // Die Seite nimmt die Farbe des Spiels an
  page.style.setProperty('--c', tone(g)); page.style.setProperty('--on', dark(tone(g)) ? '#0e1f26' : '#fff');
}

const day = d => new Date(d).toLocaleDateString('de', { day: 'numeric', month: 'long', year: 'numeric' });

/* Bilder */
const longest = s => Math.max(...s.split(/[\s-]+/).map(w => w.length)); // danach richtet sich die Größe des Titels, solange ein Spiel keinen Schriftzug hat
const load = (src, props) => { const img = el('img', { alt: '', decoding: 'async', draggable: false, ...props, src: encodeURI(src) }); img.onerror = () => img.remove(); return img; };
// Cover hochkant. Hat ein Spiel noch keins, steht der Titel auf seiner Farbe.
export function poster(g, now) {
  const p = el('span', { className: g.top ? 'poster top' : 'poster' });
  p.style.setProperty('--c', tone(g)); p.style.setProperty('--on', dark(tone(g)) ? '#0e1f26' : '#fff');
  if (!g.logo) { p.append(el('b', { textContent: g.title })); p.style.setProperty('--n', longest(g.title)); }
  if (g.cover) p.append(load(g.cover, { loading: now ? 'eager' : 'lazy' }));
  return p;
}
const letters = (g, now) => g.logo ? load(g.logo, { className: 'letters', loading: now ? 'eager' : 'lazy' }) : el('b', { className: 'letters', textContent: g.title });
// Breites Bild mit Schriftzug, für die große Fläche oben, "Weiterspielen", den Warteraum und den Spielstart
export function wide(g, now = true) {
  const w = el('span', { className: 'wide' }, ...(g.wide ? [load(g.wide, { className: 'pic', loading: now ? 'eager' : 'lazy' })] : []), letters(g, now));
  for (const [k, v] of [['--c', tone(g)], ['--on', dark(tone(g)) ? '#0e1f26' : '#fff'], ['--s', g.wide ? g.shade ?? '#0c171c' : 'transparent'], ['--n', longest(g.title)]]) w.style.setProperty(k, v);
  return w;
}

// go(hash, von): Adresse aufrufen, onPlay(game, bild): starten, onOther(suche): in den anderen Bereich, onType(): es wird gesucht, onRated(game, [Sterne, Anzahl]), onHome(): zur Übersicht
export function createLibrary({ go, onPlay, onOther, onType, onRated, onHome }) {
  const root = $('library'), field = $('find');
  let games = [], category = '', order = 'name', pick = null, open = null, sheet = null, board = null, kept = 0, stale = false;

  const goTo = (hash, from) => e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); go(hash, from ?? e.currentTarget); };
  const hash = g => '#box=' + encodeURIComponent(g.id);
  const link = (g, cls, ...kids) => { const a = el('a', { className: cls, href: hash(g), onclick: goTo(hash(g)) }, ...kids); a.dataset.id = g.id; return a; };
  const range = g => { const n = Object.keys(g.online); return n.length > 1 ? `${n[0]}-${n.at(-1)}` : n[0]; };
  const chip = g => el('span', { className: 'rated', innerHTML: `${STAR}<b>${g.rated[0].toLocaleString('de')}</b>` });

  function card(g) {
    const a = link(g, g.top ? 'card low' : 'card', poster(g), ...(g.online ? [el('span', { className: 'mp', innerHTML: `${icon('friends')}<b>${range(g)}</b>` })] : []), ...(g.rated ? [chip(g)] : []));
    a.title = g.title;
    a.setAttribute('aria-label', [g.title, g.online && `Multiplayer, ${players(g)}`, g.rated && stars(g.rated)].filter(Boolean).join(', '));
    return el('li', {}, a);
  }
  function tile(g) {
    const t = timeOf(g), a = link(g, 'tile', wide(g, false), el('small', { textContent: t ? `${lastPlayed(t)}, ${duration(t)}` : '' }));
    a.setAttribute('aria-label', g.title);
    return el('li', {}, a);
  }
  function news(g) { // ein oder zwei neue Spiele: breites Bild mit Beschreibung daneben
    const a = link(g, 'tile', wide(g, false), el('span', {}, el('b', { textContent: g.title }), el('span', { textContent: g.info ?? '' }), el('small', { textContent: `Seit ${day(g.added)} dabei` })));
    return el('li', {}, a);
  }
  const shelf = (name, list, make = card) => {
    const s = el('section', { className: 'strip' + (make === tile ? ' wides' : make === news ? ' news' : '') }, el('h2', { textContent: name }), el('ul', {}, ...list.map(make)));
    s.dataset.name = name; return s;
  };

  /* Liste links */
  function side() {
    const q = fold(field.value.trim()), hits = games.filter(g => !q || matches(g, q)), at = $('list').scrollTop;
    const row = g => { const a = link(g, 'row', poster(g), el('span', { textContent: g.title })); if (g === open) a.setAttribute('aria-current', 'page'); return el('li', {}, a); };
    const group = (name, l) => l.length ? [el('details', { open: true }, el('summary', {}, name, el('span', { textContent: l.length })), el('ul', {}, ...l.map(row)))] : [];
    const shut = new Set([...$('list').querySelectorAll('details:not([open])')].map(d => d.dataset.name));
    const home = el('a', { className: 'row home', href: './', innerHTML: `${icon('grid')}<span>Übersicht</span>`, onclick: goTo('') });
    if (!open && !q) home.setAttribute('aria-current', 'page');
    $('list').replaceChildren(home, ...(q ? group('Treffer', hits) : [...group('Favoriten', data.favs.map(i => data.byId.get(i)).filter(g => games.includes(g))), ...cats().flatMap(c => group(c, hits.filter(g => g.category === c)))]));
    for (const d of $('list').querySelectorAll('details')) { d.dataset.name = d.querySelector('summary').firstChild.data; if (shut.has(d.dataset.name)) d.open = false; }
    $('list').scrollTop = at;
  }
  const cats = () => [...new Set(games.map(g => g.category))].sort((a, b) => a.localeCompare(b, 'de'));

  /* Übersicht */
  const other = not => { const l = games.filter(g => g !== not && !(touch.matches && g.keys)); return l[Math.random() * l.length | 0] ?? not; };
  // Spiel des Tages, steht oben, bis jemand ein anderes sehen will
  const today = () => games.find(g => g.id === daily('modern')?.id) ?? null;
  let turned = false;
  function feature(g, turn) {
    pick = g;
    const pic = link(g, 'feature-pic', wide(g)); pic.setAttribute('aria-label', g.title);
    const play = el('button', { className: 'btn gold', innerHTML: `${icon('play')}<span>Spielen</span>`, onclick: () => onPlay(g, pic) });
    const next = el('button', { className: 'btn', innerHTML: `${icon('dice')}<span>Anderes Spiel</span>`, onclick: () => { turned = true; feature(other(g), true); $('feature').querySelector('.next').focus({ preventScroll: true }); } });
    next.classList.add('next');
    const day = today(), head = g === day ? el('h2', { textContent: 'Spiel des Tages' }) : day ? el('button', { type: 'button', className: 'link', textContent: 'Zum Spiel des Tages', onclick: () => { turned = false; feature(day, true); } }) : '';
    const board = g === day ? dayBoard('modern', id => data.byId.get(id), old => go(hash(old))) : null;
    const old = $('feature').querySelector('.feature-pic .wide')?.cloneNode(true);
    $('feature').replaceChildren(pic, el('div', { className: board ? 'feature-bar day' : 'feature-bar' }, el('div', { className: 'feature-text' }, head, el('p', { textContent: g.info || 'Zu diesem Spiel gibt es noch keine Beschreibung.' }), ...(board ? [el('div', { className: 'go' }, play, next)] : [])), board ?? el('div', { className: 'go' }, play, next)));
    if (!open) wear(g);
    if (turn && old && !calm.matches) { // das neue Bild schiebt sich über das alte
      old.classList.add('old'); pic.prepend(old);
      const now = pic.lastChild, slide = { duration: 620, easing: 'cubic-bezier(.7,0,.15,1)' };
      now.animate({ clipPath: ['inset(0 0 0 100%)', 'inset(0)'] }, slide).finished.finally(() => old.remove());
      old.animate({ transform: ['none', 'translateX(-12%)'] }, slide);
      now.querySelector('.letters')?.animate({ transform: ['translateX(120px)', 'none'], opacity: [0, 1] }, { duration: 520, delay: 180, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    }
  }
  addEventListener('plyon:tag', () => { const g = today(); if (!games.length || !g || turned && pick !== g) return; if (pick === g || root.hidden || open) feature(g); else feature(g, true); });
  const sorts = {
    name: [() => 0], neu: [(a, b) => (b.added ?? '').localeCompare(a.added ?? '')], sterne: [(a, b) => score(b) - score(a)],
    zuletzt: [(a, b) => (timeOf(b)?.[1] ?? 0) - (timeOf(a)?.[1] ?? 0)],
  };
  function grid() {
    const words = field.value.trim(), q = fold(words), hits = games.filter(g => q ? matches(g, q) : !category || g.category === category || category === 'Multiplayer' && g.online);
    const studio = q && hits.find(g => g.studio && fold(g.studio) === q)?.studio, there = q ? inArea('arcade').filter(g => matches(g, q)).length : 0;
    $('all-title').textContent = studio ? `Von ${studio}` : q ? 'Treffer' : 'Alle Spiele';
    $('all-count').textContent = count(hits.length);
    $('grid').replaceChildren(...[...hits].sort(sorts[order][0]).map(card));
    $('tabs').hidden = !!q; $('order').parentNode.hidden = !!q || hits.length < 2;
    $('none').replaceChildren(...(hits.length ? [] : [el('p', { textContent: games.length ? 'Dazu gibt es hier kein Spiel.' : 'Noch keine Spiele. Leg eine HTML-Datei in den Ordner games, dann steht sie hier.' })]),
      ...(there ? [el('button', { className: 'btn', textContent: `${there} Treffer in Arcade`, onclick: () => onOther(words) })] : []));
    root.classList.toggle('finding', !!q);
    for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.cat === category);
  }
  function rows() {
    const own = data.recent.map(i => data.byId.get(i)).filter(g => games.includes(g)).slice(0, 8), favs = data.favs.map(i => data.byId.get(i)).filter(g => games.includes(g));
    const neu = fresh(games), best = loved(games);
    $('rows').replaceChildren(...(own.length ? [shelf('Weiterspielen', own, tile)] : []), ...(favs.length ? [shelf('Favoriten', favs)] : []), ...(neu.length ? [shelf('Neu', neu, neu.length < 3 ? news : card)] : []), ...(best.length > 2 ? [shelf('Beliebt', best)] : []));
  }
  function redraw() {
    if (open || root.hidden) { stale = true; side(); return; }
    const all = () => [...$('rows').children], at = new Map(all().map(s => [s.dataset.name, s.lastChild.scrollLeft])), top = $('grid').getBoundingClientRect().top;
    stale = false; side(); rows(); grid();
    for (const s of all()) s.lastChild.scrollLeft = at.get(s.dataset.name) ?? 0;
    const off = $('grid').getBoundingClientRect().top - top;
    if (scrollY && off) scrollBy(0, off);
  }

  /* Seite zu einem Spiel */
  function build(g) {
    const pic = el('div', { className: 'page-pic' }, wide(g));
    const fav = el('button', { className: 'btn fav', onclick: () => { toggleFav(g); paintFav(fav, g, STAR); stale = true; side(); } }); paintFav(fav, g, STAR);
    const same = games.filter(x => x !== g && x.category === g.category);
    board = hasBoard(g) ? section(g) : null;
    sheet = el('article', { className: 'page' },
      el('div', { className: 'crumb' }, el('button', { className: 'btn', innerHTML: `${icon('back')}<span>Bibliothek</span>`, onclick: onHome })),
      pic,
      el('div', { className: 'page-bar' },
        el('div', { className: 'go' }, el('button', { className: 'btn gold play', innerHTML: `${icon('play')}<span>Spielen</span>`, onclick: () => onPlay(g, pic) }),
          ...(g.online && !LOCAL ? [el('button', { className: 'btn', innerHTML: `${icon('friends')}<span>Mit Freunden</span>`, onclick: () => go('#freunde=' + encodeURIComponent(g.id)) })] : []), fav),
        el('dl', { className: 'stats' })),
      el('div', { className: 'page-in' },
        el('div', { className: 'page-main' }, el('h1', { className: 'sr', textContent: g.title }), el('p', { className: 'lead', textContent: g.info || 'Zu diesem Spiel gibt es noch keine Beschreibung.' }),
          ...(g.options ? [settings(g)] : []), reviews(g, { star: STAR, hop: HOP, onRated })),
        el('aside', {}, ...(board ? [board] : []), el('section', { className: 'facts' }, el('h3', { textContent: 'Zum Spiel' }), el('dl', {},
          ...(g.studio ? [fact('Studio', el('button', { type: 'button', className: 'link', textContent: g.studio, title: `Alle Spiele von ${g.studio}`, onclick: () => go('#studio=' + encodeURIComponent(g.studio)) }))] : []),
          fact('Kategorie', g.category), fact('Steuerung', g.keys ? 'Tastatur' : 'Touch und PC'), ...(g.added ? [fact('Dabei seit', day(g.added))] : []))))),
      ...(same.length ? [shelf(g.category === 'Multiplayer' ? 'Mehr mit Freunden' : `Mehr aus ${g.category}`, same.sort(() => Math.random() - .5).slice(0, 10))] : []));
    stats();
    return pic;
  }
  const fact = (k, v) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, v));
  function stats() {
    const t = timeOf(open);
    sheet.querySelector('.stats').replaceChildren(fact('Zuletzt gespielt', t ? lastPlayed(t) : 'Noch nie'), ...(t ? [fact('Spielzeit', duration(t))] : []), fact('Spieler', players(open)));
  }
  // Das Cover wächst zum großen Bild der Seite und wieder zurück, wo der Browser das kann
  function morph(from, change) {
    if (!from || calm.matches || !document.startViewTransition || document.hidden) { change(); return null; }
    from.style.viewTransitionName = 'bild';
    let to = null;
    const run = document.startViewTransition(() => { from.style.viewTransitionName = ''; to = change(); if (to) to.style.viewTransitionName = 'bild'; });
    run.finished.catch(() => {}).finally(() => { if (to) to.style.viewTransitionName = ''; from.style.viewTransitionName = ''; });
    run.ready.catch(() => {});
    return run.finished.catch(() => {});
  }
  const face = a => a?.querySelector?.('.poster,.wide') ?? null;

  addEventListener('pointermove', e => { // Cover neigen sich leicht zum Zeiger
    if (e.pointerType !== 'mouse' || root.hidden || calm.matches) return;
    const a = e.target.closest?.('.card'); if (!a) return;
    const r = a.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    a.style.setProperty('--x', x.toFixed(3)); a.style.setProperty('--y', y.toFixed(3));
  }, { passive: true });
  field.oninput = () => { onType(); if (open) onHome(true); side(); grid(); if (field.value) scrollTo(0, 0); };
  field.onkeydown = e => { if (e.key === 'Enter' && field.value.trim()) { e.preventDefault(); $('grid').querySelector('a')?.click(); } else if (e.key === 'Escape' && field.value) { e.stopPropagation(); field.value = ''; field.oninput(); } };
  $('order').onchange = () => { order = $('order').value; grid(); deal(); };
  const deal = () => rise($('grid').children, { y: 26, ms: 320, gap: 18, most: 24 }); // Cover werden neu ausgelegt

  return {
    redraw,
    setup() {
      games = inArea('modern');
      $('tabs').replaceChildren(...['', ...cats()].map(c => { const b = el('button', { textContent: c || 'Alle', onclick: () => { category = c; grid(); deal(); b.scrollIntoView({ block: 'nearest', inline: 'center' }); } }); b.dataset.cat = c; return b; }));
      field.placeholder = `${games.length} Spiele durchsuchen`;
      if (games.length) feature(today() ?? other(null)); else $('feature').hidden = true;
      side(); rows(); grid();
    },
    enter() { root.hidden = false; if (stale) redraw(); if (!open && pick) wear(pick); },
    leave() { if (open) this.close(true); kept = scrollY; root.hidden = true; root.inert = false; },
    home() { if (field.value) { field.value = ''; side(); grid(); } },
    search(text) { if (field.value !== text) { field.value = text; side(); grid(); } kept = 0; scrollTo(0, 0); },
    rated(g) { for (const a of root.querySelectorAll('.card')) if (a.dataset.id === g.id) { a.querySelector('.rated')?.remove(); if (g.rated) a.append(chip(g)); } },
    get game() { return open; },
    open(g, from) {
      if (open === g) return;
      const was = open; open = g;
      if (!was && !root.hidden) kept = scrollY;
      morph(face(from), () => {
        sheet?.remove(); const pic = build(g);
        $('overview').hidden = true; $('main').append(sheet);
        wear(g); side(); scrollTo(0, 0);
        $('list').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
        rise(sheet.querySelectorAll('.page-bar,.page-main>:not(.sr),aside>*,.strip'), { y: 40, ms: 420, gap: 55, delay: 120 });
        if (from) sheet.querySelector('.play').focus({ preventScroll: true });
        return pic.firstChild;
      });
    },
    close(now) {
      if (!open) return null;
      const was = open; open = null;
      const back = () => { sheet?.remove(); sheet = board = null; $('overview').hidden = false; if (pick) wear(pick); if (stale) redraw(); else side(); scrollTo(0, kept); return face([...$('overview').querySelectorAll('.card,.tile,.feature-pic')].find(a => a.dataset.id === was.id && a.getBoundingClientRect().bottom > 60 && a.getBoundingClientRect().top < innerHeight)); };
      if (now) { back(); return null; }
      return morph(sheet?.querySelector('.page-pic .wide'), back);
    },
    set covered(v) { root.inert = v; },
    focus() { if (open) { stats(); board?.refresh(); sheet.querySelector('.play').focus({ preventScroll: true }); } },
    fail(title, text, btn) { $('feature').hidden = true; $('none').replaceChildren(el('h2', { textContent: title }), el('p', { textContent: text }), btn); },
  };
}
