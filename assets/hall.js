// Bereich Arcade: Spielhalle mit Automat, Regalen und der Box, die aufklappt.
import { drawCover } from './cover.js';
import { boxFace, chip, createDetail } from './box.js';
import { count, data, fold, fresh, inArea, loved, matches, toggleFav } from './data.js';
import { PIXEL_STAR, calm, el, paintFav, touch } from './parts.js';
import { drawCabinet, startScene } from './scene.js';
import { dayBoard } from './scores.js';
import { daily } from './tag.js';

const $ = id => document.getElementById(id);
const COLORS = ['#f0716a', '#5fb8f0', '#77cf6e', '#eab04a', '#ab95f5', '#f58f4f', '#4fcdb9', '#ee86bb', '#b9c65a', '#9fb0d6', '#d88f6a', '#5fd3e6', '#d98be8', '#e6d36a'];

// go(hash, von): Adresse aufrufen, onPlay(game, modul): starten, onOther(suche): in den anderen Bereich, onType(): es wird gesucht, onRated(game, [Sterne, Anzahl]), onClose(): zurück, busy(): Halle gerade nicht zu sehen
export function createHall({ go, onPlay, onOther, onType, onRated, onClose, busy }) {
  const root = $('hall');
  let games = [], category = '', pick = null, spinning = false, lastBox = '', awake = false;
  const colorOf = new Map(), color = g => colorOf.get(g.category);

  function cover(game) {
    if (!game.cover) return drawCover(game.id);
    const img = el('img', { src: encodeURI(game.cover), alt: '', loading: 'lazy' });
    img.onerror = () => img.replaceWith(drawCover(game.id));
    return img;
  }

  /* Regale */
  // Modul, liegt in der geöffneten Box und wandert in die Konsole
  function cart(game) {
    const c = el('button', { className: 'cart' }, el('span', { className: 'cover' }, cover(game)), el('span', { className: 'name', textContent: game.title }));
    c.style.setProperty('--cat', color(game));
    return c;
  }
  function box(game) {
    const btn = el('button', { className: 'box', title: game.title, onclick: () => go('#box=' + encodeURIComponent(game.id), btn) }, ...boxFace(game, cover(game)));
    btn.dataset.id = game.id;
    const fav = el('button', { className: 'fav' });
    fav.dataset.fav = game.id;
    paintFav(fav, game, PIXEL_STAR);
    fav.onclick = () => {
      const shelf = fav.closest('.shelf').dataset.name;
      toggleFav(game); redraw();
      // Fokus behalten, weil die Regale neu gezeichnet werden
      [...root.querySelectorAll('.fav')].find(f => f.dataset.fav === game.id && f.closest('.shelf').dataset.name === shelf)?.focus({ preventScroll: true });
    };
    if (game.keys) btn.append(el('span', { className: 'keys', textContent: 'Nur Tastatur' }));
    const li = el('li', {}, btn, fav);
    li.style.setProperty('--cat', color(game));
    return li;
  }
  // strip: auf dem Handy eine Reihe zum Wischen, all: Kategorie hinter dem Knopf "Alle zeigen"
  function shelf(name, list, { note = count(list.length), strip = false, all = '' } = {}) {
    const s = el('section', { className: strip ? 'shelf strip' : 'shelf' },
      el('h2', {}, name, el('span', { textContent: note }), ...(all && list.length > 2 ? [el('button', {
        className: 'more', textContent: 'Alle zeigen', ariaLabel: `Alle Spiele in ${name} zeigen`, onclick: () => { setCategory(all); toShelves(); },
      })] : [])),
      el('ul', { className: 'row' }, ...list.map(box)));
    s.dataset.name = name;
    return s;
  }
  // Spiel des Tages: Box links, daneben die Tafel mit den ersten Plätzen
  function today() {
    const g = games.find(x => x.id === daily('arcade')?.id), board = g && dayBoard('arcade', id => data.byId.get(id), old => go('#box=' + encodeURIComponent(old.id)));
    if (!board) return null;
    const s = el('section', { className: 'shelf day' }, el('h2', { textContent: 'Spiel des Tages' }), el('div', { className: 'day-in' }, el('ul', { className: 'row' }, box(g)),
      el('div', { className: 'day-side' }, el('h3', { textContent: g.title }), el('p', { className: 'day-info', textContent: g.info ?? '' }), board, el('button', { className: 'btn gold', textContent: 'Spielen', onclick: e => onPlay(g, s.querySelector('.box') ?? e.currentTarget) }))));
    s.dataset.name = 'Spiel des Tages'; return s;
  }
  addEventListener('plyon:tag', () => {
    const old = root.querySelector('.shelf.day'), now = !category && !$('search').value.trim() && games.length && today();
    if (old && now) old.replaceWith(now); else if (old || now) redraw();
  });
  function message(title, text, ...btns) {
    return el('div', { className: 'empty' }, el('strong', { textContent: title }), text, ...(btns.length ? [el('br'), ...btns] : []));
  }
  function render() {
    const words = $('search').value.trim(), q = fold(words), out = [];
    const hits = games.filter(g => q ? matches(g, q) : !category || g.category === category), there = q ? inArea('modern').filter(g => matches(g, q)).length : 0;
    const over = there ? [el('button', { className: 'btn', textContent: `${there} Treffer in Plyon Games`, onclick: () => onOther(words) })] : [];
    if (!games.length) out.push(message('Noch keine Spiele', 'Leg eine HTML-Datei in den Ordner games, dann steht sie hier im Regal.'));
    else if (!hits.length) out.push(message('Nichts gefunden', 'Dazu gibt es in Arcade kein Spiel.', ...over, ...(over.length ? [] : [el('button', {
      className: 'btn', textContent: 'Alle Spiele zeigen', onclick: () => { $('search').value = ''; setCategory(''); $('search').focus(); },
    })])));
    else if (q) out.push(shelf(hits.find(g => g.studio && fold(g.studio) === q)?.studio ?? 'Treffer', hits), ...over.map(b => el('div', { className: 'empty' }, b)));
    else {
      if (!category) {
        const day = today(); if (day) out.push(day);
        const mine = [...new Set([...data.favs, ...data.recent.slice(0, 6)].map(i => data.byId.get(i)))].filter(g => games.includes(g));
        if (mine.length) out.push(shelf('Dein Regal', mine, { note: 'Favoriten und zuletzt gespielt', strip: true }));
        const neu = fresh(games), best = loved(games);
        if (neu.length) out.push(shelf('Neu', neu, { strip: true }));
        if (best.length > 2) out.push(shelf('Beliebt', best, { note: 'Am besten bewertet', strip: true }));
      }
      for (const c of colorOf.keys()) { const l = hits.filter(g => g.category === c); if (l.length) out.push(shelf(c, l, category ? {} : { strip: true, all: c })); }
    }
    $('shelves').replaceChildren(...out);
  }
  // Neu zeichnen, ohne dass das sichtbare Regal springt oder eine gewischte Reihe zurückläuft
  function redraw() {
    const all = () => [...root.querySelectorAll('.shelf')], rows = new Map(all().map(s => [s.dataset.name, s.querySelector('.row').scrollLeft]));
    const seen = all().find(s => s.getBoundingClientRect().bottom > innerHeight / 3), name = seen?.dataset.name, top = seen?.getBoundingClientRect().top;
    render();
    if (root.hidden) return;
    for (const s of all()) s.querySelector('.row').scrollLeft = rows.get(s.dataset.name) ?? 0;
    const now = all().find(s => s.dataset.name === name);
    if (now && scrollY) scrollBy(0, now.getBoundingClientRect().top - top);
  }
  function setCategory(c) {
    category = c;
    const row = $('filters');
    for (const b of row.children) {
      b.setAttribute('aria-pressed', b.dataset.cat === c);
      if (b.dataset.cat === c) row.scrollLeft = b.offsetLeft - row.offsetLeft - 20;
    }
    render();
  }
  // Nach Filter oder Suche zum Regalanfang, falls man weiter unten steht
  function toShelves(always) {
    const bar = root.querySelector('.bar'), top = $('shelves').offsetTop - bar.offsetHeight - (parseFloat(getComputedStyle(bar).top) || 0);
    if (always || scrollY > top) scrollTo(0, top);
  }
  function search(text) { if ($('search').value !== text) { $('search').value = text; render(); } toShelves(true); }

  /* Automat, schlägt auf Touch-Geräten nur Spiele vor, die dort auch gehen */
  function show(game) { $('pick-title').textContent = game.title; $('pick-cover').replaceChildren(cover(game)); }
  const other = not => { const l = games.filter(g => g !== not && !(touch.matches && g.keys)); return l[Math.random() * l.length | 0] ?? not; };
  async function spin() {
    if (spinning || !games.length) return;
    spinning = true;
    const next = other(pick), wait = ms => new Promise(r => setTimeout(r, ms));
    $('pick-play').disabled = true;
    if (!calm.matches) {
      $('lever').classList.add('pulled');
      let g = pick;
      for (let i = 0; i < 9; i++) {
        g = other(g); $('pick-cover').replaceChildren(cover(g));
        if (i === 3) $('lever').classList.remove('pulled');
        await wait(60 + i * 12);
      }
    }
    show(pick = next);
    $('pick-play').disabled = false; spinning = false;
  }

  const detail = createDetail({ color, cover, card: cart, onPlay: c => onPlay(detail.game, c), onOnline: g => go('#freunde=' + encodeURIComponent(g.id)), onStudio: name => go('#studio=' + encodeURIComponent(name)), onRated, onClose });
  $('search').oninput = () => { onType(); render(); toShelves(touch.matches && $('search').value); }; // sonst verdeckt die Handy-Tastatur die Treffer
  $('lever').onclick = spin;
  $('pick-play').onclick = () => pick && onPlay(pick, $('pick-cover'));

  return {
    cart, cover, color, redraw, search,
    setup() {
      games = inArea('arcade');
      [...new Set(games.map(g => g.category))].sort((a, b) => a.localeCompare(b, 'de')).forEach((c, i) => colorOf.set(c, COLORS[i % COLORS.length]));
      $('filters').replaceChildren(...['', ...colorOf.keys()].map(c => {
        const b = el('button', { className: 'btn small', textContent: c || 'Alle', onclick: () => { setCategory(c); toShelves(); } });
        b.dataset.cat = c; if (c) b.style.setProperty('--cat', color({ category: c }));
        return b;
      }));
      setCategory('');
      if (games.length) { show(pick = other(null)); $('pick-play').disabled = false; $('lever').disabled = games.length < 2; }
    },
    // Die Halle läuft erst an, wenn jemand sie betritt
    enter() { root.hidden = false; if (!awake) { awake = true; drawCabinet($('cabinet')); startScene($('scene'), () => busy() || !!detail.game); } },
    leave() { detail.hide(true); root.hidden = true; root.inert = false; },
    // Neue Sterne gleich auf den Boxen im Regal zeigen, ohne es umzusortieren
    rated(g) { for (const b of root.querySelectorAll('.box')) if (b.dataset.id === g.id) { b.querySelector('.rated')?.remove(); if (g.rated) b.append(chip(g.rated)); } },
    get game() { return detail.game; },
    open(g, from) { lastBox = g.id; if (detail.game !== g) detail.show(g, from); root.inert = true; },
    close(now) { return detail.game ? detail.hide(now) : null; },
    // covered: das Spiel oder der Warteraum liegt darüber
    set covered(v) { root.inert = v || !!detail.game; detail.inert = v; },
    focus() {
      if (detail.game) return detail.focus();
      const f = document.activeElement;
      if (lastBox && (f === document.body || !f?.isConnected)) [...root.querySelectorAll('.box')].findLast(b => b.dataset.id === lastBox)?.focus({ preventScroll: true });
    },
    fail(...kids) { $('shelves').replaceChildren(message(...kids)); },
  };
}
