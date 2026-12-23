import { drawCover } from './cover.js';
import { boxFace, chip, createDetail } from './box.js';
import { insert } from './insert.js';
import { createOnline, readCode } from './online.js';
import { drawCabinet, startScene } from './scene.js';
import { askProblem } from './problem.js';
import { report } from './scores.js';
import { LOCAL, call } from './api.js';

const $ = id => document.getElementById(id);
const COLORS = ['#f0716a', '#5fb8f0', '#77cf6e', '#eab04a', '#ab95f5', '#f58f4f', '#4fcdb9', '#ee86bb', '#b9c65a', '#9fb0d6', '#d88f6a', '#5fd3e6', '#d98be8', '#e6d36a'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const store = {
  get(k) { try { const v = JSON.parse(localStorage.getItem('plyon.' + k)); return Array.isArray(v) ? v : []; } catch { return []; } },
  map(k) { try { const v = JSON.parse(localStorage.getItem('plyon.' + k)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } },
  set(k, v) { try { localStorage.setItem('plyon.' + k, JSON.stringify(v)); } catch { /* privater Modus */ } },
};
// Einstellungen alleine, je Spiel: { id: { schluessel: wert } }
const options = {
  all() { try { return JSON.parse(localStorage.getItem('plyon.options')) ?? {}; } catch { return {}; } },
  get(g) { const own = options.all()[g.id] ?? {}; return Object.fromEntries((g.options ?? []).map(o => [o.key, o.values.includes(own[o.key]) ? own[o.key] : o.std])); },
  set(g, key, v) { const all = options.all(); store.set('options', { ...all, [g.id]: { ...all[g.id], [key]: v } }); },
};
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

let games = [], byId = new Map(), colorOf = new Map();
let favs = store.get('favs'), recent = store.get('recent');
let category = '', pick = null, spinning = false, current = null, lastBox = '', favsChanged = false;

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
// Modul, liegt in der geöffneten Box und wandert in die Konsole
function cart(game) {
  const c = el('button', { className: 'cart' }, el('span', { className: 'cover' }, cover(game)), el('span', { className: 'name', textContent: game.title }));
  c.style.setProperty('--cat', colorOf.get(game.category));
  return c;
}
function box(game) {
  const btn = el('button', { className: 'box', title: game.title, onclick: () => go('#box=' + encodeURIComponent(game.id), btn) }, ...boxFace(game, cover(game)));
  btn.dataset.id = game.id;
  const fav = el('button', { className: 'fav' });
  fav.dataset.fav = game.id;
  paintFav(fav, game);
  fav.onclick = () => {
    const shelf = fav.closest('.shelf').dataset.name;
    toggleFav(game); redraw();
    // Fokus behalten, weil die Regale neu gezeichnet werden
    [...document.querySelectorAll('.fav')].find(f => f.dataset.fav === game.id && f.closest('.shelf').dataset.name === shelf)?.focus({ preventScroll: true });
  };
  if (game.keys) btn.append(el('span', { className: 'keys', textContent: 'Nur Tastatur' }));
  const li = el('li', {}, btn, fav);
  li.style.setProperty('--cat', colorOf.get(game.category));
  return li;
}
// strip: auf dem Handy eine Reihe zum Wischen, all: Kategorie hinter dem Knopf "Alle zeigen"
function shelf(name, list, { note = list.length === 1 ? '1 Spiel' : `${list.length} Spiele`, strip = false, all = '' } = {}) {
  const s = el('section', { className: strip ? 'shelf strip' : 'shelf' },
    el('h2', {}, name, el('span', { textContent: note }), ...(all && list.length > 2 ? [el('button', {
      className: 'more', textContent: 'Alle zeigen', ariaLabel: `Alle Spiele in ${name} zeigen`, onclick: () => { setCategory(all); toShelves(); },
    })] : [])),
    el('ul', { className: 'row' }, ...list.map(box)));
  s.dataset.name = name;
  return s;
}
function message(title, text, btn) {
  return el('div', { className: 'empty' }, el('strong', { textContent: title }), text, ...(btn ? [el('br'), btn] : []));
}
function render() {
  const q = fold($('search').value.trim()), out = [];
  const hits = games.filter(g => q ? fold(`${g.title} ${g.category} ${g.studio ?? ''}`).includes(q) : !category || g.category === category);
  if (!games.length) out.push(message('Noch keine Spiele', 'Leg eine HTML-Datei in den Ordner games, dann steht sie hier im Regal.'));
  else if (!hits.length) out.push(message('Nichts gefunden', 'Dazu gibt es hier kein Spiel.', el('button', {
    className: 'btn', textContent: 'Alle Spiele zeigen', onclick: () => { $('search').value = ''; setCategory(''); $('search').focus(); },
  })));
  else if (q) out.push(shelf(hits.find(g => g.studio && fold(g.studio) === q)?.studio ?? 'Treffer', hits));
  else {
    if (!category) {
      const mine = [...new Set([...favs, ...recent].map(i => byId.get(i)))].filter(Boolean);
      if (mine.length) out.push(shelf('Dein Regal', mine, { note: 'Favoriten und zuletzt gespielt', strip: true }));
      // Neu: was in den letzten zwei Monaten dazukam. Der Grundstock vom ersten Tag zählt nicht.
      const first = games.reduce((a, g) => g.added < a ? g.added : a, '9'), since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
      const fresh = games.filter(g => g.added > first && g.added >= since).sort((a, b) => b.added.localeCompare(a.added)).slice(0, 12);
      if (fresh.length) out.push(shelf('Neu', fresh, { strip: true }));
      // Beliebt: ab drei Bewertungen und vier Sternen. Wenige Stimmen zählen vorsichtiger, als kämen fünf mit drei Sternen dazu.
      const score = ([average, n]) => (average * n + 15) / (n + 5), loved = games.filter(g => g.rated?.[1] >= 3 && g.rated[0] >= 4).sort((a, b) => score(b.rated) - score(a.rated)).slice(0, 12);
      if (loved.length > 2) out.push(shelf('Beliebt', loved, { note: 'Am besten bewertet', strip: true }));
    }
    for (const c of colorOf.keys()) { const l = hits.filter(g => g.category === c); if (l.length) out.push(shelf(c, l, category ? {} : { strip: true, all: c })); }
  }
  $('shelves').replaceChildren(...out);
}
// Neu zeichnen, ohne dass das sichtbare Regal springt oder eine gewischte Reihe zurückläuft
function redraw() {
  const all = () => [...document.querySelectorAll('.shelf')], rows = new Map(all().map(s => [s.dataset.name, s.querySelector('.row').scrollLeft]));
  const seen = all().find(s => s.getBoundingClientRect().bottom > innerHeight / 3), name = seen?.dataset.name, top = seen?.getBoundingClientRect().top;
  render();
  for (const s of all()) s.querySelector('.row').scrollLeft = rows.get(s.dataset.name) ?? 0;
  const now = all().find(s => s.dataset.name === name);
  if (now && scrollY) scrollBy(0, now.getBoundingClientRect().top - top);
}
function setCategory(c) {
  category = c;
  const box = $('filters');
  for (const b of box.children) {
    b.setAttribute('aria-pressed', b.dataset.cat === c);
    if (b.dataset.cat === c) box.scrollLeft = b.offsetLeft - box.offsetLeft - 20;
  }
  render();
}
// Nach Filter oder Suche zum Regalanfang, falls man weiter unten steht
function toShelves(always) {
  const top = $('shelves').offsetTop - document.querySelector('.bar').offsetHeight;
  if (always || scrollY > top) scrollTo(0, top);
}

/* Automat */
function show(game) { $('pick-title').textContent = game.title; $('pick-cover').replaceChildren(cover(game)); }
// Der Automat schlägt auf Touch-Geräten nur Spiele vor, die dort auch gehen
const touch = matchMedia('(hover: none) and (pointer: coarse)');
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

/* Box, Spiel und Raum haben eigene Adressen (#box=<id>, #spiel=<id>, #freunde=<id>, #raum=<code>, #studio=<name>): lassen sich teilen, Zurück im Browser geht einen Schritt zurück */
const detail = createDetail({ color: g => colorOf.get(g.category), cover, card: cart, options, onPlay: c => play(detail.game, c), onOnline: g => go('#freunde=' + encodeURIComponent(g.id)), onStudio: name => go('#studio=' + encodeURIComponent(name)), onRated, onClose: () => inserting || back() });
// Neue Sterne gleich auf den Boxen im Regal zeigen, ohne es umzusortieren
function onRated(game, rated) {
  if (String(game.rated ?? '') === String(rated ?? '')) return;
  game.rated = rated;
  for (const b of document.querySelectorAll('.box')) if (b.dataset.id === game.id) { b.querySelector('.rated')?.remove(); if (rated) b.append(chip(rated)); }
}
function go(hash, from) { history.pushState({ in: true }, '', hash); route(from); }
function back() {
  if (history.state?.in) return history.back();
  history.replaceState(null, '', location.pathname + location.search); route();
}
// Mit Animation: das Modul wandert in die Konsole, dahinter lädt schon das Spiel
let inserting = false;
async function play(game, from) {
  if (inserting || current || !game) return;
  const hash = '#spiel=' + encodeURIComponent(game.id);
  if (calm.matches || !from.animate) return go(hash);
  inserting = true;
  try {
    const run = insert({ from, card: cart(game), cover: cover(game) });
    if (from.matches('.cart')) from.classList.add('taken');
    await run.clicked;
    go(hash);
    await run.done;
    await Promise.race([loaded, new Promise(ok => setTimeout(ok, 2500))]); // sehr große Spiele laden sichtbar zu Ende
    run.reveal();
  } catch (e) {
    console.error(e); document.querySelector('.insert')?.remove();
    if (!current) go(hash);
  }
  from.classList.remove('taken'); inserting = false;
}
let loaded = null;

const online = createOnline({ find: id => byId.get(id), card: cart, color: g => colorOf.get(g.category), onStart: playOnline, onClose: () => inserting || back(),
  onRoom: (code, name) => { history.replaceState(history.state, '', '#raum=' + code); route(null, name); } });
// Alle sind da: das Modul wandert aus dem Warteraum in die Konsole. Revanche und Wiedereinstieg starten direkt.
async function playOnline(game, from, code, path) {
  const open = () => { online.hideLobby(); start(game, path); document.title = `${game.title} | Plyon Games`; };
  if (inserting || !from || calm.matches || !from.animate) return open();
  inserting = true;
  try {
    const run = insert({ from, card: cart(game), cover: cover(game) });
    from.style.visibility = 'hidden';
    await run.clicked;
    if (online.code === code) { open(); await run.done; await Promise.race([loaded, new Promise(ok => setTimeout(ok, 2500))]); }
    else await run.done;
    run.reveal();
  } catch (e) {
    console.error(e); document.querySelector('.insert')?.remove();
    if (online.code === code && !current) open();
  }
  inserting = false;
}
async function route(from, name) {
  let kind = '', id = '';
  try { [, kind = '', id = ''] = location.hash.match(/^#(spiel|box|freunde|raum|studio)=(.+)/) ?? []; id = decodeURIComponent(id); } catch { /* kaputter Link */ }
  if (kind === 'raum') {
    if (online.code && online.code === readCode(id)) return;
    if (current) start(null);
    $('hall').inert = detail.inert = true;
    document.title = 'Raum | Plyon Games';
    return online.join(readCode(id) || 'XXXXXX', name);
  }
  const target = byId.get(id) ?? null, game = kind === 'spiel' ? target : null;
  if (online.open) { if (current) start(null); online.close(); }
  if (kind === 'freunde' && target?.online) {
    lastBox = target.id; $('hall').inert = detail.inert = true;
    if (detail.game && detail.game !== target) detail.hide(true);
    return online.setup(target);
  }
  if (kind === 'studio' && games.some(g => g.studio === id)) {
    if (current) start(null);
    if (detail.game) detail.hide(true);
    $('hall').inert = false; document.title = `${id} | Plyon Games`;
    if ($('search').value !== id) { $('search').value = id; render(); }
    return toShelves(true);
  }
  if (target) lastBox = target.id;
  // Die Box bleibt hinter dem laufenden Spiel offen, damit man danach bewerten kann
  let closing = null;
  if (kind === 'box' && target) { if (detail.game !== target) detail.show(target, from instanceof Element ? from : null); }
  else if (detail.game && detail.game !== game) closing = detail.hide(!!game);
  $('hall').inert = !!target; detail.inert = !!game;
  document.title = target ? `${target.title} | Plyon Games` : 'Plyon Games';
  if (game !== current) start(game);
  if (game) return;
  if (detail.game) { if (!(from instanceof Element)) detail.focus(); return; }
  await closing;
  if (current || detail.game) return;
  const f = document.activeElement;
  // Die Box steht wieder an ihrem Platz. Neu sortiert wird das Regal erst beim nächsten Zeichnen, sonst taucht sofort eine zweite auf.
  if (favsChanged) { favsChanged = false; redraw(); }
  if (lastBox && (f === document.body || !f?.isConnected)) [...document.querySelectorAll('.box')].findLast(b => b.dataset.id === lastBox)?.focus({ preventScroll: true });
}
function start(game, net) {
  current = game;
  $('player').hidden = !game;
  document.body.classList.toggle('playing', !!game);
  if (!game) {
    $('stage').replaceChildren();
    if (document.fullscreenElement) document.exitFullscreen();
    return;
  }
  recent = [game.id, ...recent.filter(i => i !== game.id)].slice(0, 6);
  store.set('recent', recent);
  $('player-title').textContent = game.title;
  paintFav($('player-fav'), game);
  const src = (net || game.path).split('/').map(encodeURIComponent).join('/');
  const frame = el('iframe', { title: game.title, allow: 'fullscreen; autoplay; gamepad; accelerometer; gyroscope' });
  loaded = new Promise(ok => { frame.onload = () => { if (!frame.src && !frame.srcdoc) return; frame.focus(); tame(frame); if (!net) tell(frame, game); ok(); }; });
  if (game.mp && !net) loadAlone(frame, src); else frame.src = src;
  $('stage').replaceChildren(frame);
  if (net) online.attach(frame);
  fit();
}
// Das Spiel bekommt seine Einstellungen, sobald es da ist, und noch einmal, wenn es sich selbst bereit meldet
function tell(frame, game) { if (game.options) frame.contentWindow?.postMessage({ type: 'plyon:settings', settings: options.get(game) }, '*'); }
addEventListener('message', e => {
  const frame = $('stage').firstChild;
  if (!frame || e.source !== frame.contentWindow || !current || online.code) return;
  if (e.data?.type === 'plyon:ready') tell(frame, current);
  if (e.data?.type === 'plyon:score' || e.data?.type === 'plyon-highscore') report(current, e.data, $('stage'));
});
// Kleine Bühne: Das Spiel bekommt trotzdem seine Mindestgröße (plyon:size, sonst 430 px Höhe) und wird
// dafür verkleinert. Sonst sind im Querformat Menüs und Startknöpfe abgeschnitten.
function fit() {
  const frame = $('stage').firstChild;
  if (!frame || !frame.clientWidth) return;
  const { style } = frame;
  style.width = style.height = style.transform = '';
  const [w, h] = current?.size ?? [0, touch.matches ? 430 : 0];
  const s = Math.min(1, frame.clientWidth / w, frame.clientHeight / h);
  if (s < 1) Object.assign(style, { width: 100 / s + '%', height: 100 / s + '%', transform: `scale(${s})`, transformOrigin: '0 0' });
}
// Auf Touch-Geräten im Spiel abschalten, was nur stört: Zoomen, Textmarkieren, Halten-Menü, Gummiband-Scrollen
function tame(frame) {
  if (!touch.matches) return;
  try {
    const d = frame.contentDocument, st = d.createElement('style');
    st.textContent = 'html{touch-action:pan-x pan-y;overscroll-behavior:none;-webkit-text-size-adjust:100%}'
      + 'body{overscroll-behavior:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}'
      + 'body :not(input,textarea){-webkit-user-select:none;user-select:none}button{touch-action:manipulation}';
    d.head.prepend(st);
  } catch { /* Spiel hat auf eine fremde Seite gewechselt */ }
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
startScene($('scene'), () => !!current || inserting || !!detail.game || online.open);
$('search').oninput = () => { if (location.hash.startsWith('#studio=')) history.replaceState(history.state, '', location.pathname + location.search); render(); toShelves(touch.matches && $('search').value); }; // sonst verdeckt die Handy-Tastatur die Treffer
$('lever').onclick = spin;
$('pick-play').onclick = () => pick && play(pick, $('pick-cover'));
$('back').onclick = back;
if (LOCAL) $('problem').hidden = true; else $('problem').onclick = () => askProblem(current, $('stage'), !!online.code);
$('player-fav').onclick = () => { toggleFav(current); paintFav($('player-fav'), current); favsChanged = true; };
if (document.fullscreenEnabled) $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen().then(() => $('stage').firstChild?.focus(), () => {});
else $('full').hidden = true;
addEventListener('hashchange', () => route());
addEventListener('popstate', () => route());
addEventListener('keydown', e => { if (e.key === 'Escape' && (detail.game || online.open) && !current && !inserting) back(); });
new ResizeObserver(fit).observe($('stage'));

try {
  const res = await fetch('games.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  games = await res.json();
  byId = new Map(games.flatMap(g => [g.id, ...(g.also ?? [])].map(id => [id, g]))); // zusammengelegte Fassungen bleiben unter ihrer alten Adresse erreichbar
  [...new Set(games.map(g => g.category))].sort((a, b) => a.localeCompare(b, 'de')).forEach((c, i) => colorOf.set(c, COLORS[i % COLORS.length]));
  $('filters').append(...['', ...colorOf.keys()].map(c => {
    const b = el('button', { className: 'btn small', textContent: c || 'Alle', onclick: () => { setCategory(c); toShelves(); } });
    b.dataset.cat = c; if (c) b.style.setProperty('--cat', colorOf.get(c));
    return b;
  }));
  favs = [...new Set(favs.map(i => byId.get(i)?.id ?? i))]; // Favoriten auf alte Fassungen mitnehmen
  const rate = all => games.forEach(g => { g.rated = all?.[g.id]; });
  rate(store.map('totals'));
  setCategory('');
  // Die Durchschnitte kommen vom Server. Bis dahin gelten die vom letzten Besuch.
  if (!LOCAL) call('GET', 'totals').then(all => { const old = JSON.stringify(games.map(g => g.rated)); store.set('totals', all); rate(all); if (!detail.game && JSON.stringify(games.map(g => g.rated)) !== old) redraw(); }, e => console.warn(e.message));
  if (games.length) { show(pick = other(null)); $('pick-play').disabled = false; $('lever').disabled = games.length < 2; }
  route();
} catch (e) {
  console.error(e);
  $('shelves').replaceChildren(message('Spieleliste fehlt', 'games.json konnte nicht geladen werden. Prüf deine Verbindung und lad die Seite neu.',
    el('button', { className: 'btn', textContent: 'Neu laden', onclick: () => location.reload() })));
}
