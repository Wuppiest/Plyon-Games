// Soziales, die große Seite (#soziales, #soziales=<Plyon ID>, #soziales=ich): Freundesliste, was gerade gespielt wird, Chat und Profile.
// Verbindung und Stand stehen in freunde.js, das kleine Pop-up oben links in soziales.js.
import { me } from './api.js';
import { area } from './areas.js';
import { ghost, grow, move, out, rise, shrink } from './bewegung.js';
import { data, fold, isFav, lastPlayed } from './data.js';
import { card, listLine } from './duell.js';
import { challenge, drop, friendOf, friends, loaded, messages, profile, refresh, reportMessage, saveProfile, seen, uninvite, unsend, write } from './freunde.js';
import { face } from './konto.js';
import { el } from './parts.js';
import { records, show as points, words } from './scores.js';
import { friendFace, lineOf, openSocial } from './soziales.js';

const FAVS = 4, WIDE = matchMedia('(min-width:1180px)'), TWO = matchMedia('(min-width:760px)');
const day = t => new Date(t).setHours(0, 0, 0, 0), clock = t => new Date(t).toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' });
const dayName = t => { const n = Math.round((day(Date.now()) - day(t)) / 864e5); return n < 1 ? 'Heute' : n === 1 ? 'Gestern' : new Date(t).toLocaleDateString('de', { weekday: 'long', day: 'numeric', month: 'long' }); };
const game = id => data.byId.get(id);

// go(hash, ersetzen): Adresse aufrufen, onList(): zurück zur Liste, onClose(): Seite verlassen, art(game): Bild zum Spiel, tint(game): Die Seite nimmt seine Farbe an, onTogether(game, gid): Raum aufmachen und einladen, onJoin(code): in den Raum gehen
export function createTreff({ go, onList, onClose, art, tint, onTogether, onJoin }) {
  let root = null, who = '', list, count, main, mine, log, tab = 'chat', msgs = [], older = false, busy = false, turn = 0, timer = 0, head = null, info = null, bar = null, pick = null, before = null;
  const drafts = new Map();

  const button = (textContent, onclick, className = 'btn small') => el('button', { type: 'button', textContent, onclick, className });
  const picture = (g, className = '') => el('span', { className: `treff-art ${className}` }, ...(g ? [art(g)] : []));
  const toGame = g => go('#box=' + encodeURIComponent(g.id));
  const note = text => el('p', { className: 'treff-note', textContent: text });

  /* Gerüst */
  function build() {
    before = document.activeElement;
    list = el('ul', { className: 'treff-list' }); count = el('h3'); main = el('div', { className: 'treff-main', tabIndex: -1 }); mine = el('div', { className: 'treff-me' });
    root = el('div', { className: 'treff', role: 'dialog', ariaModal: 'true', ariaLabel: 'Soziales' }, el('div', { className: 'treff-side' },
      el('div', { className: 'treff-head' }, el('button', { type: 'button', className: 'konto-back', ariaLabel: 'Zurück', onclick: onClose }), el('h2', { textContent: 'Soziales', tabIndex: -1 }), Object.assign(button('Hinzufügen', () => openSocial('asks')), { ariaLabel: 'Freund hinzufügen' })),
      mine, el('nav', { className: 'treff-nav', ariaLabel: 'Freunde' }, count, list)), main);
    root.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); if (pick) choose(); else if (who && !TWO.matches) onList(); else onClose(); } };
    document.body.append(root); size();
    clearInterval(timer); timer = setInterval(refresh, 45_000); refresh();
  }
  // Die Tastatur am Handy schiebt sonst das Schreibfeld aus dem Bild
  function size() {
    if (!root) return;
    const v = visualViewport, up = !!v && v.scale < 1.05 && innerHeight - v.height > 120;
    root.classList.toggle('typing', up); root.style.height = up ? v.height + 'px' : ''; root.style.top = up ? v.offsetTop + 'px' : '';
    if (up) bottom();
  }
  for (const n of ['resize', 'scroll']) visualViewport?.addEventListener(n, size);

  /* Liste links */
  function side() {
    const a = me(), s = friends(), kept = document.activeElement?.closest?.('.treff-list button')?.dataset.gid, row = (gid, faces, name, text, ...more) => { const b = el('button', { type: 'button', onclick: () => go('#soziales=' + gid, !!who) }, faces, el('span', {}, el('strong', { textContent: name }), el('small', { textContent: text })), ...more); b.dataset.gid = gid; if (who === gid) b.setAttribute('aria-current', 'true'); return b; };
    if (!a) return;
    mine.replaceChildren(row('ich', face(a), a.nick, 'Dein Profil'));
    // Oben steht, wer spielt oder da ist, danach die letzten Gespräche
    const all = [...s.friends].sort((x, y) => !!y.unread - !!x.unread || !!y.play - !!x.play || y.on - x.on || (y.chat?.at ?? 0) - (x.chat?.at ?? 0));
    list.replaceChildren(...all.map(f => {
      const li = el('li', { className: `${f.on ? 'on' : 'off'}${f.unread ? ' new' : ''}${f.play && !f.unread ? ' plays' : ''}` }, row(f.gid, friendFace(f), f.nick, lineOf(f), ...(f.unread ? [el('b', { className: 'soz-n', textContent: f.unread, ariaLabel: `${f.unread} neu` })] : [])));
      return li;
    }));
    const on = all.filter(f => f.on).length; count.hidden = !all.length; count.textContent = on ? `Freunde, ${on} online` : 'Freunde';
    if (kept) list.querySelector(`[data-gid="${kept}"]`)?.focus({ preventScroll: true });
  }

  /* Ohne Auswahl: was die Freunde gerade spielen */
  function now() {
    const s = friends(), kept = main.contains(document.activeElement) ? document.activeElement.dataset.key : '';
    if (!loaded()) return main.replaceChildren(note('Einen Moment …'));
    if (!s.friends.length) return main.replaceChildren(el('div', { className: 'treff-none' }, el('h2', { textContent: 'Noch keine Freunde' }), el('p', { textContent: 'Lass dir die Plyon ID von jemandem geben und schick eine Anfrage. Dann siehst du hier, was ihr spielt, und ihr könnt euch schreiben.' }), button('Freund hinzufügen', () => openSocial('asks'), 'btn gold')));
    const live = s.friends.filter(f => f.play && game(f.play)), past = s.friends.filter(f => !f.play && f.was && game(f.was[0])).sort((a, b) => b.was[1] - a.was[1]).slice(0, 6);
    const key = (b, k) => { b.dataset.key = k; return b; };
    const cards = live.map(f => { const g = game(f.play); return el('li', { className: 'treff-card' }, key(el('button', { type: 'button', className: 'treff-pic', ariaLabel: `${g.title} ansehen`, onclick: () => toGame(g) }, picture(g)), 'p' + f.gid),
      el('div', {}, friendFace(f), el('p', {}, el('strong', { textContent: f.nick }), `spielt ${g.title}`)), el('div', { className: 'treff-acts' }, key(button('Auch spielen', () => toGame(g), 'btn small gold'), 'a' + f.gid), key(button('Schreiben', () => go('#soziales=' + f.gid)), 's' + f.gid))); });
    const duels = s.duels.filter(d => game(d.game) && friendOf(d.gid)).sort((a, b) => a.mine - b.mine).slice(0, 8);
    main.replaceChildren(...(duels.length ? [el('section', { className: 'treff-duels' }, el('h2', { textContent: 'Herausforderungen' }), el('ul', { className: 'treff-rows' }, ...duels.map(d => el('li', {}, key(el('button', { type: 'button', onclick: () => go('#soziales=' + d.gid) }, picture(game(d.game), 'small'), el('span', {}, el('strong', { textContent: game(d.game).title }), el('small', { textContent: listLine(d, friendOf(d.gid).nick) }))), 'd' + d.id)))))] : []),
      el('section', { className: 'treff-now' }, el('h2', { textContent: 'Gerade am Spielen' }), cards.length ? el('ul', {}, ...cards) : note('Gerade spielt niemand von deinen Freunden.')),
      ...(past.length ? [el('section', { className: 'treff-past' }, el('h3', { textContent: 'Zuletzt gespielt' }), el('ul', { className: 'treff-rows' }, ...past.map(f => gameRow(game(f.was[0]), `${f.nick}, ${lastPlayed([0, f.was[1]]).toLowerCase()}`))))] : []));
    if (kept) main.querySelector(`[data-key="${kept}"]`)?.focus({ preventScroll: true });
  }
  const gameRow = (g, text, extra) => el('li', {}, el('button', { type: 'button', onclick: () => toGame(g) }, picture(g, 'small'), el('span', {}, el('strong', { textContent: g.title }), el('small', { textContent: text })), ...(extra ? [extra] : [])));

  /* Ein Freund: Chat und Profil, auf breiten Bildschirmen nebeneinander */
  function person(f) {
    msgs = []; older = false; pick = null; bar = el('div', { className: 'treff-play' }); log = el('div', { className: 'treff-log', role: 'log', tabIndex: 0, ariaLabel: `Chat mit ${f.nick}` }, note('Einen Moment …'));
    head = el('div', { className: 'treff-with' }); info = el('section', { className: 'treff-info', ariaLabel: `Profil von ${f.nick}` }, note('Einen Moment …'));
    const text = el('textarea', { id: 'treff-text', rows: 1, maxLength: 500, placeholder: `Nachricht an ${f.nick}`, ariaLabel: `Nachricht an ${f.nick}`, enterKeyHint: 'send', value: drafts.get(f.gid) ?? '' });
    const send = el('button', { className: 'btn gold', textContent: 'Senden' }), status = el('p', { className: 'status', role: 'status' });
    const fit = () => { drafts.set(f.gid, text.value); send.disabled = busy || !text.value.trim(); text.style.height = ''; text.style.height = Math.min(text.scrollHeight + text.offsetHeight - text.clientHeight, 140) + 'px'; };
    const form = el('form', { className: 'treff-write', onsubmit: async e => {
      e.preventDefault(); const words = text.value.trim(); if (busy || !words) return;
      busy = true; send.disabled = true; status.textContent = '';
      try { await write(f.gid, words); if (text.value.trim() === words) text.value = ''; } catch (x) { status.textContent = x.message; }
      busy = false; fit();
    } }, status, el('div', {}, text, send));
    text.oninput = fit;
    text.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
    send.onpointerdown = e => e.preventDefault(); // Tastatur bleibt offen
    main.replaceChildren(head, el('section', { className: 'treff-chat', ariaLabel: 'Chat' }, bar, log, form), info);
    heading(f); offer(f); fit(); pull(); loadInfo(f.gid);
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) text.focus({ preventScroll: true });
  }
  function heading(f) {
    const g = f.play && game(f.play), kept = document.activeElement?.dataset?.tab, pick = (k, t) => { const b = button(t, () => { if (tab !== k) move(k === 'chat' ? info.previousSibling : info, [{ opacity: 0, transform: `translateX(${k === 'chat' ? -60 : 60}px)` }], 260); tab = k; main.dataset.tab = k; heading(friendOf(who)); if (k === 'chat') bottom(); look(); }, ''); b.dataset.tab = k; b.setAttribute('aria-pressed', tab === k); return b; };
    main.dataset.tab = tab;
    head.className = `treff-with ${f.on ? 'on' : 'off'}`;
    head.replaceChildren(el('button', { type: 'button', className: 'konto-back', ariaLabel: 'Zur Liste', onclick: onList }), friendFace(f), el('div', {}, el('h2', { textContent: f.nick }), el('small', { textContent: g ? `spielt ${g.title}` : f.on ? 'online' : 'offline' })), el('div', { className: 'treff-tabs' }, pick('chat', 'Chat'), pick('info', 'Profil')));
    if (kept) head.querySelector(`[data-tab="${kept}"]`)?.focus({ preventScroll: true });
  }
  /* Zusammen spielen: Leiste über dem Chat. Hat der Freund schon eingeladen, steht dort seine Einladung. */
  function offer(f) {
    const i = !pick && friends().invites.find(x => x.gid === f.gid), key = i ? i.code : pick ? 'pick' : 'open', duel = pick?.classList.contains('duel');
    if (bar.dataset.key === key) return;
    const held = bar.contains(document.activeElement); bar.dataset.key = key;
    bar.replaceChildren(...(i ? [el('p', {}, el('strong', { textContent: game(i.game)?.title ?? 'Ein Spiel' }), `${f.nick} wartet auf dich`), button('Beitreten', () => { uninvite(i.code).catch(e => console.warn(e.message)); onJoin(i.code); }, 'btn small gold')]
      : pick ? [el('p', {}, el('strong', { textContent: duel ? 'Mit welchem Rekord?' : 'Was wollt ihr spielen?' })), button('Abbrechen', () => choose())] : [button('Zusammen spielen', () => choose()), button('Herausfordern', () => choose(true))]));
    if (held) bar.querySelector('button').focus({ preventScroll: true });
  }
  // Auf und zu: Spiele, die zu zweit online gehen. Vorne steht, was der Freund gerade spielt, dann Favoriten und zuletzt Gespieltes. duel: eigene Rekorde, die der Freund schlagen soll
  function choose(duel) {
    const f = friendOf(who); if (!f) return;
    const chat = bar.parentNode;
    if (pick) { pick.remove(); pick = null; chat.classList.remove('picks'); offer(f); bottom(); rise([bar, log, chat.lastChild], { y: -24, ms: 260, gap: 0 }); return; }
    const find = el('input', { type: 'search', placeholder: 'Spiel suchen', ariaLabel: 'Spiel suchen', autocomplete: 'off' }), hits = el('ul'), said = el('p', { className: 'status', role: 'status' }), t = turn;
    if (duel === true) return pickRecord(f, find, hits, said, chat);
    const last = g => { const n = data.recent.indexOf(g.id); return n < 0 ? 99 : n; }, all = data.games.filter(g => g.online?.[2]).sort((a, b) => (b.id === f.play) - (a.id === f.play) || isFav(b) - isFav(a) || last(a) - last(b) || a.title.localeCompare(b.title, 'de'));
    const list = () => {
      const q = fold(find.value.trim()), found = all.filter(g => fold(g.title).includes(q));
      hits.replaceChildren(...(found.length ? found.map(g => el('li', {}, el('button', { type: 'button', onclick: async () => {
        hits.inert = true; said.textContent = ''; said.classList.add('good'); said.textContent = 'Raum wird aufgemacht …';
        try { await onTogether(g, f.gid); } catch (e) { if (t !== turn) return; hits.inert = false; said.classList.remove('good'); said.textContent = e.message; }
      } }, picture(g, 'small'), el('strong', { textContent: g.title }), ...(g.id === f.play ? [el('small', { textContent: `spielt ${f.nick} gerade` })] : [])))) : [el('li', {}, note('Dieses Spiel geht nicht online zu zweit.'))]));
    };
    find.oninput = list; list();
    pick = el('div', { className: 'treff-pick treff-games' }, find, said, hits); chat.classList.add('picks'); bar.after(pick); offer(f); rise([bar, find, ...hits.children], { y: 24, gap: 28 });
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) find.focus({ preventScroll: true });
  }
  function pickRecord(f, find, hits, said, chat) {
    const last = g => { const n = data.recent.indexOf(g.id); return n < 0 ? 99 : n; }, all = records().sort((a, b) => last(a.game) - last(b.game) || a.game.title.localeCompare(b.game.title, 'de'));
    const list = () => {
      const q = fold(find.value.trim()), found = all.filter(r => fold(r.game.title).includes(q));
      hits.replaceChildren(...(found.length ? found.map(({ game: g, mode, score }) => {
        const label = g.board.modes?.length > 1 ? g.board.modes.find(m => m[0] === mode)?.[1] : '', runs = friends().duels.some(d => d.gid === f.gid && d.mine && d.game === g.id && d.mode === mode);
        return el('li', {}, el('button', { type: 'button', disabled: runs, onclick: async () => {
          hits.inert = true; said.textContent = '';
          try { await challenge(f.gid, g.id, mode, score); if (pick) choose(); } catch (e) { hits.inert = false; said.textContent = e.message; }
        } }, picture(g, 'small'), el('span', {}, el('strong', { textContent: g.title }), el('small', { textContent: `${words(g.board, score)}${label ? `, ${label}` : ''}${runs ? ', läuft schon' : ''}` }))));
      }) : [el('li', {}, note(all.length ? 'Dazu hast du keinen Rekord.' : 'Spiel erst eine Runde in einem Spiel mit Bestenliste. Dann kannst du deinen Rekord hier verschicken.'))]));
    };
    find.oninput = list; list();
    pick = el('div', { className: 'treff-pick treff-games duel' }, ...(all.length ? [find] : []), said, hits); chat.classList.add('picks'); bar.after(pick); offer(f); rise([bar, find, ...hits.children], { y: 24, gap: 28 });
  }
  const chatSeen = () => !!root && !!who && who !== 'ich' && !document.hidden && (tab === 'chat' || WIDE.matches);
  function look() { if (chatSeen() && msgs.length) seen(who); }

  /* Nachrichten */
  async function pull(more) {
    const gid = who, t = turn;
    try {
      const r = await messages(gid, more ? msgs[0].id : ''); if (t !== turn || gid !== who) return;
      const high = log.scrollHeight - log.scrollTop;
      if (more) { msgs = [...r.list, ...msgs]; older = r.more; }
      else { const start = r.list[0]?.id ?? 0, old = msgs.filter(m => m.id < start); if (!msgs.length || !old.length || msgs.at(-1).id < start) { msgs = r.list; older = r.more; } else msgs = [...old, ...r.list]; }
      const first = !log.querySelector('ol,.btn'); draw(); if (first) move(log, { opacity: [0, 1] }, 260);
      if (more) log.scrollTop = log.scrollHeight - high; else bottom();
      look();
    } catch (e) { if (t === turn && !msgs.length) log.replaceChildren(note(e.message)); }
  }
  const bottom = () => { if (log) log.scrollTop = log.scrollHeight; };
  function draw(open) {
    const out = older ? [button('Ältere zeigen', e => { e.currentTarget.disabled = true; pull(true); })] : [];
    let ul = null, last = null;
    for (const m of msgs) {
      if (!last || day(last.at) !== day(m.at)) { out.push(el('h3', { textContent: dayName(m.at) })); ul = el('ol'); out.push(ul); last = null; }
      ul.append(bubble(m, !last || last.mine !== m.mine || m.at - last.at > 3e5, open === m.id)); last = m;
    }
    log.replaceChildren(...(msgs.length ? out : [note(`Schreib ${friendOf(who)?.nick ?? ''} die erste Nachricht. Lesen könnt sie nur ihr beide.`)]));
  }
  // Antippen zeigt Uhrzeit und was man damit machen kann
  function bubble(m, first, open) {
    if ('duel' in m) return el('li', { className: `duel${m.res ? ' res' : m.mine ? ' mine' : ''} first` }, card(m, friendOf(who) ?? { gid: who, nick: 'Dein Freund' }, { picture: g => picture(g, 'small'), onPlay: g => go('#spiel=' + encodeURIComponent(g.id)) }));
    const li = el('li', { className: `${m.mine ? 'mine' : ''}${first ? ' first' : ''}` }), b = el('button', { type: 'button', className: 'treff-msg', onclick: () => { const is = li.classList.contains('open'); for (const o of log.querySelectorAll('.open')) shut(o); if (!is) expand(); } }, m.text);
    const shut = o => { o.classList.remove('open'); o.querySelector('.treff-more')?.remove(); o.firstChild.setAttribute('aria-expanded', 'false'); };
    const expand = () => {
      const act = button(m.mine ? 'Löschen' : 'Melden', async () => {
        if (!m.mine && act.textContent === 'Melden') { act.textContent = 'Wirklich melden?'; said.textContent = 'Die Betreiber sehen dann diese und die zehn Nachrichten davor.'; return; }
        act.disabled = true;
        try { if (m.mine) await unsend(m.id); else { await reportMessage(m.id); act.textContent = 'Gemeldet'; said.textContent = 'Danke, wir schauen es uns an.'; } } catch (e) { act.disabled = false; said.textContent = e.message; }
      }, 'link'), said = el('small', { role: 'status' });
      li.classList.add('open'); b.setAttribute('aria-expanded', 'true'); li.append(el('div', { className: 'treff-more' }, el('time', { textContent: `${clock(m.at)} Uhr` }), act, said));
      if (m === msgs.at(-1)) bottom();
    };
    b.setAttribute('aria-expanded', 'false'); li.append(b); if (open) expand();
    return li;
  }
  addEventListener('plyon:nachricht', ({ detail: { gid, m, gone, d } }) => {
    if (!root || !who || who === 'ich') return;
    if (d) { if (gid === who && msgs.some(x => x.duel?.id === d.id)) { const top = log.scrollTop; msgs = msgs.map(x => x.duel?.id === d.id ? { ...x, duel: d } : x); draw(); log.scrollTop = top; } return; }
    if (gone) { if (msgs.some(x => x.id === gone)) { const top = log.scrollTop; msgs = msgs.filter(x => x.id !== gone); draw(); log.scrollTop = top; } return; }
    if (gid !== who || !msgs.length && friendOf(gid).unread > 1 || msgs.some(x => x.id === m.id)) return;
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
    msgs.push(m); draw(); if (near || m.mine) bottom();
    move(log.querySelector('ol:last-child>li:last-child'), [{ opacity: 0, transform: `translate(${m.mine ? 30 : -30}px,14px) scale(.9)` }], 260);
  });

  /* Profil */
  async function loadInfo(gid) {
    const t = turn;
    try { const p = await profile(gid === 'ich' ? '' : gid); if (t === turn && root) paintInfo(p); } catch (e) { if (t === turn && root) info.replaceChildren(note(e.message)); }
  }
  let shown = null;
  function paintInfo(p) {
    const first = !shown; shown = p;
    const own = who === 'ich', f = own ? { ...me(), on: true } : friendOf(who); if (!f) return;
    const g = !own && f.play && game(f.play), last = p.last.filter(([id]) => game(id) && !(g && id === f.play)), best = p.best.filter(b => game(b.game)?.board), favs = p.favs.map(game).filter(Boolean);
    const part = (name, ...kids) => el('section', {}, el('h3', { textContent: name }), ...kids);
    const points2 = b => { const { board } = game(b.game), mode = board.modes?.find(m => m[0] === b.mode)?.[1]; return `${points(board, b.score)}${board.low ? '' : ' ' + board.unit}${mode ? `, ${mode}` : ''}`; };
    info.replaceChildren(el('div', { className: 'treff-id' }, own ? face(me(), 'big') : friendFace(f, 'big'), el('div', {}, el('h2', { textContent: f.nick }), el('small', { textContent: `Plyon ID ${p.gid}` }), el('small', { textContent: `Dabei seit ${new Date(p.since).toLocaleDateString('de', { month: 'long', year: 'numeric' })}` }), ...(p.wins ? [el('small', { textContent: `${p.wins} ${p.wins === 1 ? 'Sieg' : 'Siege'} beim Spiel des Tages` })] : []))),
      ...(own ? edit(p) : p.about ? [el('p', { className: 'treff-about', textContent: p.about })] : []),
      ...(g ? [part('Spielt gerade', el('button', { type: 'button', className: 'treff-pic', onclick: () => toGame(g) }, picture(g), el('strong', { textContent: g.title })))] : []),
      ...(own ? [picker(p)] : favs.length ? [part('Lieblingsspiele', el('ul', { className: 'treff-favs' }, ...favs.map(tile)))] : []),
      ...(last.length ? [part('Zuletzt gespielt', el('ul', { className: 'treff-rows' }, ...last.map(([id, at]) => gameRow(game(id), lastPlayed([0, at])))))] : []),
      ...(best.length ? [part('Beste Plätze', el('ul', { className: 'treff-rows' }, ...best.map(b => gameRow(game(b.game), points2(b), el('b', { className: 'treff-rank', textContent: `Platz ${b.rank}` })))))] : []),
      ...(own ? [] : [leave(f)]));
    if (first) rise(info.children);
  }
  const tile = g => el('li', {}, el('button', { type: 'button', className: 'treff-pic', onclick: () => toGame(g) }, picture(g), el('strong', { textContent: g.title })));
  function leave(f) {
    const said = el('p', { className: 'status', role: 'status' }), b = button('Freund entfernen', async () => {
      if (b.textContent === 'Freund entfernen') { b.textContent = 'Wirklich entfernen?'; said.textContent = 'Euer Chat wird dabei gelöscht.'; return; }
      b.disabled = true; try { await drop(f.gid); } catch (e) { b.disabled = false; said.textContent = e.message; }
    }, 'link');
    return el('div', { className: 'treff-leave' }, b, said);
  }
  // Eigenes Profil: Text und Schalter speichern von alleine
  function edit(p) {
    const said = el('p', { className: 'status', role: 'status' }), save = async (body, text) => { said.classList.remove('good'); said.textContent = ''; try { shown = await saveProfile(body); said.classList.add('good'); said.textContent = text; return true; } catch (e) { said.textContent = e.message; return false; } };
    const about = el('textarea', { id: 'treff-about', rows: 2, maxLength: 160, value: p.about, placeholder: 'Zum Beispiel: Ich mag alles mit Autos' }), btn = button('Speichern', async () => { btn.disabled = true; if (!await save({ about: about.value }, 'Gespeichert.')) btn.disabled = false; }); btn.disabled = true;
    about.oninput = () => { btn.disabled = about.value.trim() === shown.about; };
    const box = el('input', { type: 'checkbox', checked: !p.hide, onchange: async () => { box.disabled = true; const ok = await save({ hide: !box.checked }, box.checked ? 'Ab dem nächsten Spiel sehen es deine Freunde.' : 'Deine Freunde sehen es nicht mehr.'); box.disabled = false; if (!ok) box.checked = !box.checked; } });
    return [el('div', { className: 'treff-form' }, el('label', { htmlFor: 'treff-about', textContent: 'Über dich' }), about, btn, el('label', { className: 'treff-check' }, box, el('span', { textContent: 'Freunde sehen, was ich spiele' })), said)];
  }
  function picker(p) {
    const now = new Set(p.favs.filter(game)), said = el('p', { className: 'status', role: 'status' }), show = el('ul', { className: 'treff-favs' }), all = el('div', { className: 'treff-pick', hidden: true });
    const find = el('input', { type: 'search', placeholder: 'Spiel suchen', ariaLabel: 'Spiel suchen', autocomplete: 'off' }), hits = el('ul');
    const open = button('Aussuchen', () => { all.hidden = !all.hidden; open.textContent = all.hidden ? 'Aussuchen' : 'Fertig'; if (!all.hidden) { find.value = ''; search(); if (matchMedia('(hover:hover)').matches) find.focus({ preventScroll: true }); } });
    const paint = () => show.replaceChildren(...[...now].map(id => tile(game(id))));
    const search = () => {
      const q = fold(find.value.trim());
      hits.replaceChildren(...data.games.filter(g => fold(g.title).includes(q)).sort((a, b) => now.has(b.id) - now.has(a.id) || isFav(b) - isFav(a) || a.title.localeCompare(b.title, 'de')).map(g => {
        const b = el('button', { type: 'button', onclick: async () => {
          const was = [...now]; said.textContent = '';
          if (now.has(g.id)) now.delete(g.id); else if (now.size >= FAVS) { said.textContent = `Höchstens ${FAVS} Spiele. Nimm erst eins raus.`; return; } else now.add(g.id);
          b.setAttribute('aria-pressed', now.has(g.id)); paint();
          try { shown = await saveProfile({ favs: [...now] }); } catch (e) { said.textContent = e.message; now.clear(); was.forEach(x => now.add(x)); b.setAttribute('aria-pressed', now.has(g.id)); paint(); }
        } }, picture(g, 'small'), el('strong', { textContent: g.title })); b.setAttribute('aria-pressed', now.has(g.id)); return el('li', {}, b);
      }));
    };
    find.oninput = search; paint(); all.append(find, hits);
    return el('section', {}, el('h3', { textContent: 'Lieblingsspiele' }), show, el('div', { className: 'treff-acts' }, open), said, all);
  }

  /* Von außen */
  function paint() {
    if (!root) return;
    if (!me()) return close();
    side();
    if (!who) return now();
    if (who === 'ich') return;
    const f = friendOf(who);
    if (!f) { if (loaded()) lost(); return; }
    if (!head) return start(); // kam über einen Link, bevor die Freunde da waren
    const g = f.play && game(f.play); if (g) tint(g);
    offer(f);
    const old = head.dataset.play ?? ''; heading(f);
    if (old !== (f.play ?? '')) { head.dataset.play = f.play ?? ''; loadInfo(who); }
    if ((f.chat?.id ?? 0) > (msgs.at(-1)?.id ?? 0)) pull(); else look();
  }
  function lost() { who = ''; start(); onList(); } // kein Freund (mehr)
  function start() {
    turn++; head = info = log = bar = pick = null; msgs = []; shown = null; main.dataset.tab = ''; main.scrollTop = 0; root.scrollTop = 0; root.classList.toggle('one', !!who); side();
    if (!who) return now();
    if (who === 'ich') { info = el('section', { className: 'treff-info own' }, note('Einen Moment …')); main.replaceChildren(el('div', { className: 'treff-with own' }, el('button', { type: 'button', className: 'konto-back', ariaLabel: 'Zur Liste', onclick: onList }), el('div', {}, el('h2', { textContent: 'Dein Profil' }))), info); return void loadInfo('ich'); }
    const f = friendOf(who);
    if (!f) { main.replaceChildren(note('Einen Moment …')); if (loaded()) lost(); return; }
    person(f); head.dataset.play = f.play ?? ''; const g = f.play && game(f.play); if (g) tint(g);
  }
  // spot: Von dieser Stelle aus wächst die Seite, false: sie steht sofort da
  function open(gid, spot) {
    const fresh = !root; if (fresh) build(); else if (gid === who) return;
    const push = !fresh && !TWO.matches && !gid !== !who, on = { easing: area() === 'arcade' ? 'steps(8)' : 'cubic-bezier(.3,.7,.1,1)' }; // am Handy schiebt sich der Chat über die Liste
    const edge = area() === 'arcade' ? '-4px 0 #2b3766' : '-10px 0 34px rgb(8 24 30/.28)', top = { boxShadow: [edge, edge] };
    if (push) ghost(root, { transform: ['none', `translateX(${gid ? -30 : 100}%)`], ...(gid ? {} : top) }, 360, { under: !!gid, ...on });
    who = gid; tab = 'chat'; start();
    if (push) move(root, { transform: [`translateX(${gid ? 100 : -30}%)`, 'none'], ...(gid ? top : {}) }, 360, on);
    else if (!fresh) move(main, [{ opacity: 0, transform: 'translateX(40px)' }], 280);
    else if (spot !== false) { grow(root, spot); rise([...root.firstChild.children, main], { y: 34, ms: 420, gap: 60, delay: spot ? 90 : 0 }); }
    if (fresh && !who) root.querySelector('.treff-head h2').focus({ preventScroll: true });
    else if (!fresh && !main.contains(document.activeElement) && !root.querySelector('.treff-side').contains(document.activeElement)) main.focus({ preventScroll: true });
  }
  // spot: Dorthin schrumpft die Seite. "weiter": Es geht zu einem Spiel. "unten": Etwas anderes legt sich darüber.
  function close(spot) {
    if (!root) return;
    if (spot === 'weiter') out(root, { opacity: [1, 0], transform: ['none', 'scale(1.06)'] }, 240); else if (spot === 'unten') out(root, { opacity: [1, 1] }, 420); else shrink(root, spot);
    clearInterval(timer); turn++; root = head = info = log = bar = pick = null; who = ''; msgs = [];
    if (before?.isConnected) before.focus({ preventScroll: true });
  }
  addEventListener('plyon:freunde', paint);
  addEventListener('plyon:konto', paint);
  document.addEventListener('visibilitychange', look);
  WIDE.addEventListener('change', look);
  return { open, close, get on() { return !!root; }, sees: gid => !!root && !document.hidden && (gid === who ? chatSeen() : TWO.matches || !who) }; // auch in der Liste ist Neues gleich zu sehen
}
