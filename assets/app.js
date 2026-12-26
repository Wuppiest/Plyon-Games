// Kern der Seite: lädt die Spieleliste, kennt die Adressen, wechselt den Bereich und zeigt das laufende Spiel.
import { LOCAL, call, me, write } from './api.js';
import { area, sweep, wearArea } from './areas.js';
import { rest, spotOf } from './bewegung.js';
import { addTime, areaOf, data, map, options, played, reload, setGames, toggleFav } from './data.js';
import { createBar } from './duell.js';
import { play as nowPlaying } from './freunde.js';
import { createHall } from './hall.js';
import { insert } from './insert.js';
import { createAccount } from './konto.js';
import { launch } from './launch.js';
import { createLibrary, wear, wide } from './library.js';
import { createOnline, readCode } from './online.js';
import { PIXEL_STAR, STAR, calm, el, paintFav, touch } from './parts.js';
import { askProblem } from './problem.js';
import { noDare, report } from './scores.js';
import { createSocial, openSocial } from './soziales.js';
import { onTap } from './meldungen.js';
import { createTreff } from './treff.js';
import { before, begin, end, idOf, lowBoards } from './staende.js';
import { askStand } from './standfrage.js';
import { daily, loadDaily } from './tag.js';

const $ = id => document.getElementById(id);
const HOME = { modern: '', arcade: '#arcade' }, NAME = { modern: 'Plyon Games', arcade: 'Plyon Games Arcade' };
let current = null, starting = false, loaded = null, favsChanged = false, first = true;

/* Ohne Account sieht man nur die Anmeldung (Klasse "zu" am html, setzt schon das kleine Skript im Kopf von index.html) */
const page = document.documentElement, shut = () => !LOCAL && !me();
let letIn; const inside = new Promise(ok => { letIn = ok; });
function gate() {
  page.classList.toggle('zu', shut());
  if (shut()) dispatchEvent(new Event('plyon:anmelden')); else { letIn(); dispatchEvent(new Event('plyon:offen')); }
  backdrop();
}

/* Bereiche */
const share = { go, onPlay: play, onType: untype, onRated };
const views = {
  arcade: createHall({ ...share, onOther: q => change('modern', q), onClose: () => starting || back(), busy: () => area() !== 'arcade' || !!current || starting || online.open }),
  modern: createLibrary({ ...share, onOther: q => change('arcade', q), onHome: quiet => { if (quiet) { history.replaceState(history.state, '', home()); route(); } else if (!starting) back(); } }),
};
const view = () => views[area()], home = () => location.pathname + location.search + HOME[area()];
const title = g => { document.title = g ? `${g.title} | ${NAME[area()]}` : NAME[area()]; };
function enter(name) {
  if (name !== area()) { view().leave(); wearArea(name); view().enter(); }
}
// Wechsel mit Übergang, words: Suche mitnehmen
let changing = false;
async function change(name, words = '') {
  if (changing) return;
  if (name === area()) { if (location.hash && location.hash !== HOME[name]) go(HOME[name]); else view().home?.(); return scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); }
  changing = true;
  await sweep(name, document.querySelector(`.switch [data-area=${name}]`), () => { go(HOME[name]); if (words) view().search(words); else scrollTo(0, 0); });
  changing = false;
}

/* Soziales. steps: so viele Schritte ist die Seite im Verlauf vom letzten Ort weg */
const bild = g => g.wide ? el('img', { src: encodeURI(g.wide), alt: '', loading: 'lazy', decoding: 'async' }) : g.cover && !g.arcade ? el('img', { src: encodeURI(g.cover), alt: '', loading: 'lazy' }) : views.arcade.cover(g);
const treff = createTreff({
  go(hash, swap) {
    if (!hash.startsWith('#soziales')) return go(hash);
    if (swap) history.replaceState(history.state, '', hash); else history.pushState({ in: true, steps: (history.state?.steps ?? 0) + 1 }, '', hash);
    route();
  },
  onList() { if (history.state?.steps > 1) return history.back(); history.replaceState(history.state, '', '#soziales'); route(); },
  onClose() { const n = history.state?.steps; if (n) return history.go(-n); history.replaceState(null, '', home()); route(); },
  art: bild, tint: g => { if (area() === 'modern') wear(g); }, onJoin: enterRoom,
  // Raum aufmachen und den Freund gleich einladen. Zurück führt wieder in den Chat.
  async onTogether(g, gid) { const code = await online.together(g, gid); if (treff.on && location.hash === '#soziales=' + gid) enterRoom(code); },
});
// Eingeladen oder gerade aufgemacht: gleich hinein, der Name steht ja fest
function enterRoom(code) { if (starting || online.code === code) return; history.pushState({ in: true }, '', '#raum=' + code); route(null, me()?.nick); }
let spot = null; // von hier aus geht Soziales auf
const openTreff = (gid, from) => { spot = from ?? null; const hash = gid ? '#soziales=' + gid : '#soziales', on = treff.on; if (on && location.hash === hash) return; history[on ? 'replaceState' : 'pushState'](on ? history.state : { in: true, steps: 1 }, '', hash); route(); };

/* Neue Sterne gleich überall zeigen, ohne umzusortieren */
function onRated(g, rated) {
  if (String(g.rated ?? '') === String(rated ?? '')) return;
  g.rated = rated; views[areaOf(g)].rated(g);
}

/* Box, Spiel und Raum haben eigene Adressen (#box=<id>, #spiel=<id>, #freunde=<id>, #raum=<code>, #studio=<name>, #soziales, #soziales=<Plyon ID>, #arcade): lassen sich teilen, Zurück im Browser geht einen Schritt zurück */
function go(hash, from) { history.pushState({ in: true }, '', hash || location.pathname + location.search); return route(from); }
function back() {
  if (history.state?.in) return history.back();
  history.replaceState(null, '', home()); route();
}
function untype() { if (location.hash.startsWith('#studio=')) history.replaceState(history.state, '', home()); }

// Mit Animation: in Arcade wandert das Modul in die Konsole, sonst klickt ein Mauszeiger auf das Bild. Dahinter lädt schon das Spiel.
const animate = (game, from) => area() === 'arcade' ? insert({ from, card: views.arcade.cart(game), cover: views.arcade.cover(game) })
  : launch({ from, pic: wide(game), title: game.title, bar: innerHeight <= 480 && innerWidth > innerHeight ? 0 : 52 });
const ready = () => Promise.race([loaded, new Promise(ok => setTimeout(ok, area() === 'arcade' ? 2500 : 8000))]); // dauert es länger, lädt das Spiel sichtbar zu Ende
async function play(game, from) {
  if (starting || current || !game) return;
  const hash = '#spiel=' + encodeURIComponent(game.id);
  if (calm.matches || !from.animate) return go(hash);
  starting = true;
  try {
    const run = animate(game, from);
    if (from.matches('.cart')) from.classList.add('taken');
    await run.clicked;
    go(hash);
    await run.done;
    await ready();
    run.reveal();
  } catch (e) {
    console.error(e); document.querySelector('.insert,.launch')?.remove();
    if (!current) go(hash);
  }
  from.classList.remove('taken'); starting = false;
}

const online = createOnline({ find: id => data.byId.get(id), card: g => areaOf(g) === 'arcade' ? views.arcade.cart(g) : wide(g), color: g => views.arcade.color(g), onStart: playOnline, onClose: () => starting || back(),
  onGame: g => { enter(areaOf(g)); if (areaOf(g) === 'modern') wear(g); view().covered = true; }, onRoom: (code, name) => { history.replaceState(history.state, '', '#raum=' + code); route(null, name); } });
// Alle sind da: das Bild aus dem Warteraum startet das Spiel. Revanche und Wiedereinstieg starten direkt.
async function playOnline(game, from, code, path) {
  const open = () => { online.hideLobby(); start(game, path); title(game); };
  if (starting || !from || calm.matches || !from.animate) return open();
  starting = true;
  try {
    const run = animate(game, from);
    from.style.visibility = 'hidden';
    await run.clicked;
    if (online.code === code) { open(); await run.done; await ready(); }
    else await run.done;
    run.reveal();
  } catch (e) {
    console.error(e); document.querySelector('.insert,.launch')?.remove();
    if (online.code === code && !current) open();
  }
  starting = false;
}

// Zurück aus dem Spiel: Das Bild vom Spiel schrumpft auf seinen Platz auf der Seite. Wo der Browser das nicht kann, ist es sofort weg.
let leaving = null;
function leave() {
  if (leaving) return leaving;
  if (!document.startViewTransition || calm.matches || rest.on || document.hidden) return start(null);
  const frame = $('player'), to = area() === 'modern' ? document.querySelector('.page-pic .wide') : null;
  frame.style.viewTransitionName = 'bild';
  const run = document.startViewTransition(() => { frame.style.viewTransitionName = ''; start(null); if (to) to.style.viewTransitionName = 'bild'; });
  run.ready.catch(() => {});
  run.finished.catch(() => {}).finally(() => { if (to) to.style.viewTransitionName = ''; });
  return leaving = run.updateCallbackDone.catch(e => { console.error(e); start(null); }).finally(() => { leaving = null; });
}

// Von einer Benachrichtigung aus (sw.js): in den Chat, in den Raum oder zu den Anfragen
function lead(hash) {
  if (starting) return;
  if (hash === '#anfragen') return openSocial('asks');
  const [, kind, id] = hash.match(/^#(raum|soziales)=([\w-]+)$/) ?? [];
  if (kind === 'raum') enterRoom(id); else if (kind) openTreff(id);
}
onTap(lead);

async function route(from, name) {
  if (shut()) return;
  if (location.hash === '#anfragen') { history.replaceState(history.state, '', home()); setTimeout(openSocial, 0, 'asks'); }
  const social = !LOCAL && location.hash.match(/^#soziales(?:=(ich|\d{4}-\d{4}))?$/);
  if (social) {
    const under = online.open && !current; // der Warteraum geht gerade darüber weg
    if (current) start(null);
    if (online.open) online.close();
    view().covered = true; document.title = 'Soziales | Plyon Games';
    return treff.open(social[1] ?? '', under ? false : spot ?? (first ? null : spotOf($('soziales'))));
  }
  spot = null; treff.close(/^#(raum|freunde)=/.test(location.hash) ? 'unten' : /^#(spiel|box|studio)=/.test(location.hash) ? 'weiter' : spotOf($('soziales')));
  let kind = '', id = '';
  try { [, kind = '', id = ''] = location.hash.match(/^#(spiel|box|freunde|raum|studio)=(.+)/) ?? []; id = decodeURIComponent(id); } catch { /* kaputter Link */ }
  if (kind === 'raum') {
    if (online.code && online.code === readCode(id)) return;
    if (current) start(null);
    view().covered = true;
    document.title = 'Raum | Plyon Games';
    return online.join(readCode(id) || 'XXXXXX', name);
  }
  const target = data.byId.get(id) ?? null, game = kind === 'spiel' ? target : null, studio = kind === 'studio' && data.games.some(g => g.studio === id) ? id : '';
  if (online.open) { if (current) await leave(); online.close(); }
  enter(target ? areaOf(target) : studio ? area() : location.hash === HOME.arcade ? 'arcade' : 'modern');
  const v = view();
  if (kind === 'freunde' && target?.online) {
    if (v.game && v.game !== target) v.close(true);
    v.covered = true; title(target);
    return online.setup(target);
  }
  if (studio) {
    if (current) start(null);
    if (v.game) v.close(true);
    v.covered = false; document.title = `${studio} | ${NAME[area()]}`;
    return v.search(studio);
  }
  // Die Box oder Seite bleibt hinter dem laufenden Spiel offen, damit man danach bewerten kann
  let closing = null;
  if (kind === 'box' && target) v.open(target, from instanceof Element ? from : null);
  else if (v.game && v.game !== game) closing = v.close(!!game);
  v.covered = !!game;
  title(target);
  if (game !== current) { if (game || closing) start(game); else await leave(); }
  if (game) { if (area() === 'modern') wear(game); return; }
  if (v.game) { if (!(from instanceof Element) && !first) v.focus(); return; } // über einen Link gekommen: noch nichts markieren
  await closing;
  if (current || v.game || v !== view()) return;
  // Die Box steht wieder an ihrem Platz. Neu sortiert wird das Regal erst beim nächsten Zeichnen, sonst taucht sofort eine zweite auf.
  if (favsChanged) { favsChanged = false; v.redraw(); }
  v.focus();
}

/* Spiel */
const duel = createBar($('duel')); // was bei einer Herausforderung noch fehlt
let since = 0; // Spielzeit zählt nur, solange die Seite zu sehen ist
function clock(on) { if (since && current) addTime(current, (Date.now() - since) / 1000); since = on ? Date.now() : 0; }
document.addEventListener('visibilitychange', () => { if (current) clock(!document.hidden); });
addEventListener('pagehide', () => { if (current) clock(false); });
function start(game, net) {
  if (current) clock(false);
  end(); noDare(); current = game; nowPlaying(game?.id ?? ''); // sehen die Freunde
  $('player').hidden = !game;
  document.body.classList.toggle('playing', !!game);
  if (!game) {
    duel.stop(); $('stage').replaceChildren();
    if (document.fullscreenElement) document.exitFullscreen();
    return;
  }
  $('player-title').textContent = game.title; duel.start(game, net);
  paintFav($('player-fav'), game, area() === 'arcade' ? PIXEL_STAR : STAR);
  const src = (net || game.path).split('/').map(encodeURIComponent).join('/');
  const frame = el('iframe', { title: game.title, allow: 'fullscreen; autoplay; gamepad; accelerometer; gyroscope' });
  let seen; loaded = new Promise(ok => { seen = ok; frame.onload = () => { if (!frame.src && !frame.srcdoc) return; frame.focus(); tame(frame); if (!net) { tell(frame, game); duel.tell(frame); } ok(); }; });
  $('stage').replaceChildren(frame);
  // Erst den neuesten Spielstand aus dem Account, dann das Spiel
  const id = idOf(net || game.path);
  before(id, two => { seen(); return askStand($('stage'), game, two); }).catch(console.error).then(() => {
    if (!frame.isConnected) return;
    begin(id); played(game); if (!document.hidden) clock(true); if (areaOf(game) === 'modern') favsChanged = true; // "Weiterspielen" und die Liste neu zeichnen
    if (game.mp && !net) loadAlone(frame, src); else frame.src = src;
  });
  if (net) online.attach(frame);
  fit();
}
lowBoards(id => !!data.byId.get(id)?.board?.low);
// Favoriten oder zuletzt gespielt kamen von einem anderen Gerät
addEventListener('plyon:stand', e => {
  if (!e.detail.page || !reload() || !data.games.length) return;
  if (current || starting || view().game || view().covered) favsChanged = true; else view().redraw();
});
// Finger oder Maus? Das Spiel fragt beim Start danach und zeigt Touch-Knöpfe nur bei Fingern (assets/speicher.js)
const merkeFinger = an => { try { sessionStorage.setItem('plyon.finger', an ? '1' : '0'); } catch { /* gesperrt */ } };
addEventListener('pointerdown', e => { if (e.isTrusted) merkeFinger(e.pointerType !== 'mouse'); }, true);
addEventListener('keydown', e => { if (e.isTrusted && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) merkeFinger(false); }, true);

// Das Spiel bekommt seine Einstellungen, sobald es da ist, und noch einmal, wenn es sich selbst bereit meldet
function tell(frame, game) { if (game.options) frame.contentWindow?.postMessage({ type: 'plyon:settings', settings: options.get(game) }, '*'); }
addEventListener('message', e => {
  const frame = $('stage').firstChild;
  if (!frame || e.source !== frame.contentWindow || !current || online.code) return;
  if (e.data?.type === 'plyon:ready') { tell(frame, current); duel.tell(frame); }
  // Spiele mit assets/party.js fragen nach einer Partie unter Freunden: Hier spielt man alleine
  if (e.data?.type === 'plyon:mp:ready') { tell(frame, current); frame.contentWindow.postMessage({ type: 'plyon:allein' }, '*'); duel.tell(frame); }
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

// Hinter der Anmeldung laufen Szenen aus den Spielen (tools/bilder/film.cjs), in Arcade aus den Pixelspielen. Bis der Film da ist, bei „Bewegung reduzieren“ und im Stromsparmodus steht dort das erste Bild.
const high = matchMedia('(orientation:portrait)');
function backdrop() {
  if (!shut()) return $('tor').replaceChildren();
  const src = `assets/anmelden/${area()}-${high.matches ? 'h' : 'q'}`; $('tor').style.backgroundImage = `url(${src}.jpg)`;
  if (calm.matches) return $('tor').replaceChildren();
  const v = el('video', { src: src + '.mp4', muted: true, loop: true, playsInline: true, disablePictureInPicture: true, onplaying: () => v.classList.add('on') }); v.setAttribute('muted', '');
  $('tor').replaceChildren(v); v.play().catch(() => { /* darf nicht von alleine laufen, dann bleibt das Bild */ });
}
for (const m of [high, calm]) m.addEventListener('change', () => shut() && backdrop());
document.addEventListener('visibilitychange', () => { if (!document.hidden) $('tor').firstChild?.play().catch(() => {}); });

/* Start */
history.scrollRestoration = 'manual'; // wohin gescrollt wird, wissen die Bereiche selbst
for (const a of document.querySelectorAll('.switch a')) a.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); change(a.dataset.area); };
$('back').onclick = back;
if (LOCAL) $('problem').hidden = true; else $('problem').onclick = () => askProblem(current, $('stage'), !!online.code);
$('player-fav').onclick = () => { toggleFav(current); paintFav($('player-fav'), current, area() === 'arcade' ? PIXEL_STAR : STAR); favsChanged = true; };
if (document.fullscreenEnabled) $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen().then(() => $('stage').firstChild?.focus(), () => {});
else $('full').hidden = true;
addEventListener('hashchange', () => route());
addEventListener('popstate', e => { rest.on = !!e.hasUAVisualTransition; route(); setTimeout(() => { rest.on = false; }, 60); });
addEventListener('keydown', e => { if (e.key === 'Escape' && (view().game || online.open) && !current && !starting) back(); });
new ResizeObserver(fit).observe($('stage'));

if (!LOCAL) {
  createAccount({ corner: $('konto'), shut });
  createSocial({ button: $('soziales'), room: () => online.code, onOpen: openTreff, sees: treff.sees, onJoin: enterRoom });
}

wearArea(area());
view().enter();
// Abgemeldet, gesperrt oder gelöscht, auch von woanders: Alles, was läuft, hört auf, und die Anmeldung steht wieder da
addEventListener('plyon:konto', () => { if (!page.classList.contains('zu')) { if (shut()) { try { sessionStorage.setItem('plyon.still', '1'); } catch { /* gesperrt */ } location.reload(); } } else if (!shut()) { if (document.startViewTransition && !calm.matches) document.startViewTransition(gate); else gate(); } });
gate();
const today = loadDaily();
try {
  const res = await fetch('games.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  setGames(await res.json());
  const rate = all => data.games.forEach(g => { g.rated = all?.[g.id]; }), seen = () => JSON.stringify(data.games.map(g => g.rated));
  rate(map('totals'));
  if (!daily('modern')) await Promise.race([today, new Promise(ok => setTimeout(ok, 900))]); // Spiel des Tages, sonst kommt es nach
  views.arcade.setup(); views.modern.setup();
  // Die Durchschnitte kommen vom Server. Bis dahin gelten die vom letzten Besuch.
  if (!LOCAL) call('GET', 'totals').then(all => { const old = seen(); write('plyon.totals', all); rate(all); if (seen() !== old) for (const v of Object.values(views)) if (!v.game) v.redraw(); }, e => console.warn(e.message));
  if (shut()) { page.classList.remove('wait'); page.classList.add('da'); await inside; }
  if (!location.hash && area() === 'arcade') history.replaceState(null, '', HOME.arcade); // zuletzt war man in Arcade
  await route(); first = false;
} catch (e) {
  console.error(e);
  view().fail('Spieleliste fehlt', 'games.json konnte nicht geladen werden. Prüf deine Verbindung und lad die Seite neu.',
    el('button', { className: 'btn', textContent: 'Neu laden', onclick: () => location.reload() }));
}
page.classList.remove('wait'); page.classList.add('da'); // der Auftakt darf aufhören (auftakt.js)
