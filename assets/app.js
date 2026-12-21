import { drawCover } from './cover.js';
import { drawCabinet, startScene } from './scene.js';

const $ = id => document.getElementById(id);
const COLORS = ['#f0716a', '#5fb8f0', '#77cf6e', '#eab04a', '#ab95f5', '#f58f4f', '#4fcdb9', '#ee86bb', '#b9c65a', '#9fb0d6', '#d88f6a', '#5fd3e6', '#d98be8', '#e6d36a'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const store = {
  get(k) { try { const v = JSON.parse(localStorage.getItem('plyon.' + k)); return Array.isArray(v) ? v : []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem('plyon.' + k, JSON.stringify(v)); } catch { /* privater Modus */ } },
};
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

let games = [], byId = new Map(), colorOf = new Map();
let favs = store.get('favs'), recent = store.get('recent');
let category = '', pick = null, spinning = false, current = null, lastFocus = null;

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids); return n;
}
function cover(game) {
  if (!game.cover) return drawCover(game.id);
  const img = el('img', { src: encodeURI(game.cover), alt: '', loading: 'lazy' });
  img.onerror = () => img.replaceWith(drawCover(game.id));
  return img;
}

/* Favoriten */
const STAR = '<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><path class="star-edge" d="M5 0h2v1h1v2h4v3h-1v1h-1v2h1v3H8v-1H4v1H1V9h1V7H1V6H0V3h4V1h1z"/><path class="star-in" d="M5 1h2v3h4v1h-1v1H9v3h1v2H8v-1H7V9H5v1H4v1H2V9h1V6H2V5H1V4h4z"/></svg>';
function paintFav(btn, game) {
  const on = favs.includes(game.id);
  btn.innerHTML = STAR;
  btn.setAttribute('aria-pressed', on);
  btn.setAttribute('aria-label', `${game.title} als Favorit`);
}
function toggleFav(game) {
  favs = favs.includes(game.id) ? favs.filter(i => i !== game.id) : [game.id, ...favs];
  store.set('favs', favs);
}

/* Regale */
function cart(game) {
  const label = el('span', { className: 'cover' }, cover(game));
  const btn = el('button', { className: 'cart', title: game.title, onclick: () => open(game) }, label, el('span', { className: 'name', textContent: game.title }));
  const fav = el('button', { className: 'fav' });
  fav.dataset.fav = game.id;
  paintFav(fav, game);
  fav.onclick = () => {
    const shelf = fav.closest('.shelf').dataset.name;
    toggleFav(game); render();
    // Fokus behalten, weil die Regale neu gezeichnet werden
    [...document.querySelectorAll('.fav')].find(f => f.dataset.fav === game.id && f.closest('.shelf').dataset.name === shelf)?.focus({ preventScroll: true });
  };
  const li = el('li', {}, btn, fav);
  li.style.setProperty('--cat', colorOf.get(game.category));
  return li;
}
function shelf(name, list, note = list.length === 1 ? '1 Spiel' : `${list.length} Spiele`) {
  const s = el('section', { className: 'shelf' },
    el('h2', {}, name, el('span', { textContent: note })),
    el('ul', { className: 'row' }, ...list.map(cart)));
  s.dataset.name = name;
  return s;
}
function message(title, text, btn) {
  return el('div', { className: 'empty' }, el('strong', { textContent: title }), text, ...(btn ? [el('br'), btn] : []));
}
function render() {
  const q = fold($('search').value.trim()), out = [];
  const hits = games.filter(g => (!category || g.category === category) && (!q || fold(g.title + ' ' + g.category).includes(q)));
  if (!games.length) out.push(message('Noch keine Spiele', 'Leg eine HTML-Datei in den Ordner games, dann steht sie hier im Regal.'));
  else if (!hits.length) out.push(message('Nichts gefunden', 'Dazu gibt es hier kein Spiel.', el('button', {
    className: 'btn', textContent: 'Alle Spiele zeigen', onclick: () => { $('search').value = ''; setCategory(''); $('search').focus(); },
  })));
  else if (q) out.push(shelf('Treffer', hits));
  else {
    if (!category) {
      const mine = [...new Set([...favs, ...recent])].map(i => byId.get(i)).filter(Boolean);
      if (mine.length) out.push(shelf('Dein Regal', mine, 'Favoriten und zuletzt gespielt'));
    }
    for (const c of colorOf.keys()) { const l = hits.filter(g => g.category === c); if (l.length) out.push(shelf(c, l)); }
  }
  $('shelves').replaceChildren(...out);
}
function setCategory(c) {
  category = c;
  for (const b of $('filters').children) b.setAttribute('aria-pressed', b.dataset.cat === c);
  render();
}
// Nach Filter oder Suche zum Regalanfang, falls man weiter unten steht
function toShelves() {
  const top = $('shelves').offsetTop - document.querySelector('.bar').offsetHeight;
  if (scrollY > top) scrollTo(0, top);
}

/* Automat */
function show(game) { $('pick-title').textContent = game.title; $('pick-cover').replaceChildren(cover(game)); }
const other = not => { const l = games.filter(g => g !== not); return l[Math.random() * l.length | 0] ?? not; };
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

/* Spiel: die Adresse #spiel=<id> lässt sich teilen, Zurück im Browser schliesst das Spiel */
function open(game) { location.hash = 'spiel=' + encodeURIComponent(game.id); }
function route() {
  let id = '';
  try { id = decodeURIComponent(location.hash.match(/^#spiel=(.+)/)?.[1] ?? ''); } catch { /* kaputter Link */ }
  const game = byId.get(id) ?? null;
  if (game === current) return;
  const wasOpen = current; current = game;
  $('player').hidden = !game; $('hall').inert = !!game;
  document.body.classList.toggle('playing', !!game);
  document.title = game ? `${game.title} | Plyon Games` : 'Plyon Games';
  if (!game) {
    $('stage').replaceChildren();
    if (document.fullscreenElement) document.exitFullscreen();
    render(); lastFocus?.isConnected && lastFocus.focus({ preventScroll: true });
    return;
  }
  if (!wasOpen) lastFocus = document.activeElement;
  recent = [game.id, ...recent.filter(i => i !== game.id)].slice(0, 6);
  store.set('recent', recent);
  $('player-title').textContent = game.title;
  paintFav($('player-fav'), game);
  const src = game.path.split('/').map(encodeURIComponent).join('/');
  const frame = el('iframe', { title: game.title, allow: 'fullscreen; autoplay; gamepad; accelerometer; gyroscope' });
  frame.onload = () => frame.focus();
  if (game.mp) loadAlone(frame, src); else frame.src = src;
  $('stage').replaceChildren(frame);
}
// Mehrspieler-Spiele warten im iframe auf eine Plyon-Gegenstelle. Mit parent = window halten sie sich
// für direkt geöffnet und starten ihren eingebauten Modus gegen den Computer.
async function loadAlone(frame, src) {
  try {
    const res = await fetch(src);
    if (!res.ok) throw new Error(res.status);
    const html = await res.text(), base = new URL(src, location.href).href;
    frame.srcdoc = html.replace(/^\s*(<!doctype[^>]*>)?/i, m => `${m}<base href="${base}"><script>Object.defineProperty(window,'parent',{value:window})</script>`);
  } catch (e) { console.error(e); frame.src = src; }
}

/* Start */
drawCabinet($('cabinet'));
startScene($('scene'), () => !!current);
$('search').oninput = () => { render(); toShelves(); };
$('lever').onclick = spin;
$('pick-play').onclick = () => pick && open(pick);
$('back').onclick = () => { history.pushState(null, '', location.pathname + location.search); route(); };
$('player-fav').onclick = () => { toggleFav(current); paintFav($('player-fav'), current); };
if (document.fullscreenEnabled) $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen().then(() => $('stage').firstChild?.focus(), () => {});
else $('full').hidden = true;
addEventListener('hashchange', route);
addEventListener('popstate', route);

try {
  const res = await fetch('games.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  games = await res.json();
  byId = new Map(games.map(g => [g.id, g]));
  [...new Set(games.map(g => g.category))].sort((a, b) => a.localeCompare(b, 'de')).forEach((c, i) => colorOf.set(c, COLORS[i % COLORS.length]));
  $('filters').append(...['', ...colorOf.keys()].map(c => {
    const b = el('button', { className: 'btn small', textContent: c || 'Alle', onclick: () => { setCategory(c); toShelves(); } });
    b.dataset.cat = c; if (c) b.style.setProperty('--cat', colorOf.get(c));
    return b;
  }));
  setCategory('');
  if (games.length) { show(pick = other(null)); $('pick-play').disabled = false; $('lever').disabled = games.length < 2; }
  route();
} catch (e) {
  console.error(e);
  $('shelves').replaceChildren(message('Spieleliste fehlt', 'games.json konnte nicht geladen werden. Prüf deine Verbindung und lad die Seite neu.',
    el('button', { className: 'btn', textContent: 'Neu laden', onclick: () => location.reload() })));
}
