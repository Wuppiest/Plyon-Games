// Freunde herausfordern: "Schlag meine 4.200 Punkte in Ikarus" (Server: server/src/duels.js).
// Hier stehen die Texte, die Karte im Chat (treff.js), das Fenster "Freund herausfordern" (aus Spielleiste, Bestenliste und Rekordhinweis) und die Leiste, die im Spiel zeigt, was noch fehlt.
// Ergebnisse meldet scores.js mit round(). Was gerade nicht ankommt, liegt in plyon.duell.<Plyon ID> und geht später raus.
// Stand während der Runde: Die Leiste schickt plyon:duell ans Spiel, plyonDuell() in speicher.js antwortet mit plyon:punkte. Kann ein Spiel das nicht, steht dort nur das Ziel.
import { me, read, write } from './api.js';
import { move, out, popIn } from './bewegung.js';
import { data } from './data.js';
import { attempt, challenge, friendOf, friends, giveUp, rematch, unsend } from './freunde.js';
import { el } from './parts.js';
import { show, words } from './scores.js';
import { friendFace } from './soziales.js';

const game = id => data.byId.get(id), boardOf = d => game(d.game)?.board;
const modeOf = (g, mode) => g?.board?.modes?.length > 1 ? g.board.modes.find(m => m[0] === mode)?.[1] ?? '' : '';
const name = d => { const g = game(d.game), m = modeOf(g, d.mode); return `${g?.title ?? 'Ein Spiel'}${m ? `, ${m}` : ''}`; };
const points = d => { const b = boardOf(d); return b ? words(b, d.score) : String(d.score); }, short = (d, n) => { const b = boardOf(d); return b ? show(b, n) : String(n); };
const beats = (d, a, b) => boardOf(d)?.low ? a < b : a > b;
// Zusammengezählte Listen und Aufgaben, die jeden Tag anders sind, wären ungerecht
export const fair = (g, mode) => !!g?.board && !/^(gesamt|tag|riff)$/.test(mode) && (g.board.modes ? g.board.modes.some(m => m[0] === mode) : !mode);
export const canAsk = () => !!me() && friends().friends.length > 0;
function left(until) {
  const h = (until - Date.now()) / 36e5;
  return h < 0 ? 'die Zeit ist um' : h < 1 ? 'nur noch ein paar Minuten' : h < 24 ? `noch ${Math.ceil(h)} ${Math.ceil(h) === 1 ? 'Stunde' : 'Stunden'}` : `noch ${Math.round(h / 24)} ${Math.round(h / 24) === 1 ? 'Tag' : 'Tage'}`;
}
const upper = t => t[0].toUpperCase() + t.slice(1), dare = d => boardOf(d)?.low ? `meine Zeit ${points(d)}` : `meine ${points(d)}`;

/* Eine Zeile zur Nachricht, für Listen und Meldungen. nick: der Freund */
export function lineFor(m, nick) {
  if (!('duel' in m)) return `${m.mine ? 'Du: ' : ''}${m.text}`;
  const d = m.duel; if (!d) return 'Herausforderung';
  if (m.res) return `${d.won ? 'Du hast' : `${nick} hat`} gewonnen: ${game(d.game)?.title ?? 'Ein Spiel'}`;
  return `${m.mine ? 'Du: ' : ''}${d.rev ? `Revanche in ${game(d.game)?.title ?? 'einem Spiel'}` : `Schlag ${dare(d)} in ${game(d.game)?.title ?? 'einem Spiel'}`}`;
}
export const listLine = (d, nick) => d.mine ? `${nick} soll ${dare(d)} schlagen` : `Schlag ${nick}: ${points(d)}`;

/* Karte im Chat. picture(game), onPlay(game), onDone(): etwas hat sich getan */
export function card(m, f, { picture, onPlay }) {
  const d = m.duel, g = d && game(d.game), said = el('p', { className: 'status', role: 'status' });
  const act = (label, job, className = 'btn small', sure = '') => { const b = el('button', { type: 'button', className, textContent: label, onclick: async () => {
    if (sure && b.textContent !== sure) { b.textContent = sure; return; }
    b.disabled = true; said.textContent = '';
    try { await job(); } catch (e) { b.disabled = false; said.textContent = e.message; }
  } }); return b; };
  if (!d) return el('div', { className: 'duel-res' }, el('p', { textContent: 'Diese Herausforderung gibt es nicht mehr.' }));
  const again = !d.next && d.won === false && g ? [act('Revanche', async () => { const v = await rematch(f.gid, d.id); aimAt(v); onPlay(g); }, 'btn small gold')] : [];
  if (m.res) {
    const [win, lose] = d.won === d.mine ? [d.score, d.got] : [d.got, d.score];
    const why = d.how === 'zeit' ? 'Die Zeit ist um' : d.how === 'auf' ? d.mine ? `${f.nick} hat aufgegeben` : 'Du hast aufgegeben' : '';
    return el('div', { className: `duel-res${d.won ? ' won' : ''}` }, el('strong', { textContent: d.won ? 'Du hast gewonnen' : `${f.nick} hat gewonnen` }),
      el('p', { textContent: `${name(d)}: ${lose === null ? points({ ...d, score: win }) : `${short(d, win)} zu ${short(d, lose)}`}` }), ...(why ? [el('p', { textContent: why })] : []), ...again, said);
  }
  const title = `${d.rev ? 'Revanche: ' : ''}${d.mine ? d.rev ? `${f.nick} will deine ${points(d)} schlagen` : upper(boardOf(d)?.low ? `schlag meine Zeit ${points(d)}` : `schlag meine ${points(d)}`) : d.rev ? `Schlag die ${points(d)} von ${f.nick}` : upper(`schlag ${dare(d)}`)}`;
  const state = d.won !== null ? 'Schon entschieden' : d.got === null ? d.mine ? `${f.nick} hat es noch nicht versucht, ${left(d.until)}` : `${upper(left(d.until))} Zeit`.replace('ist um Zeit', 'ist um').replace('Minuten Zeit', 'Minuten')
    : `${d.mine ? `Bester Versuch von ${f.nick}` : 'Dein bester Versuch'}: ${short(d, d.got)}, ${left(d.until)}`;
  return el('div', { className: `duel-card${d.won !== null ? ' over' : ''}` }, ...(g ? [picture(g)] : []), el('div', { className: 'duel-text' }, el('strong', { textContent: title }), el('p', { textContent: name(d) }), el('small', { textContent: state })),
    ...(d.won !== null ? [] : [el('div', { className: 'duel-acts' }, ...(d.mine ? m.mine ? [act('Zurückziehen', () => unsend(m.id), 'link', 'Wirklich zurückziehen?')] : []
      : [...(g ? [act('Spielen', async () => { aimAt(d); onPlay(g); }, 'btn small gold')] : []), act('Aufgeben', () => giveUp(f.gid, d.id), 'link', 'Wirklich aufgeben?')]))]), said);
}

/* Fenster: Womit und wen? choices: [{ mode, score, label }] */
let shut = null;
export const closeAsk = () => shut?.();
export function askFriend(g, choices) {
  shut?.();
  const before = document.activeElement, list = el('ul', { className: 'soz-list' }), text = el('p', { className: 'duel-what' }), status = el('p', { className: 'status', role: 'status' });
  let now = choices[0];
  const pick = choices.length > 1 && el('div', { className: 'duel-pick', role: 'group', ariaLabel: 'Womit?' }, ...choices.map(c => el('button', { type: 'button', onclick: () => { now = c; paint(); } }, el('small', { textContent: c.label }), el('b', { textContent: show(g.board, c.score) }))));
  const box = el('div', { className: 'duel-box', role: 'dialog', ariaModal: 'true', ariaLabel: 'Freund herausfordern', tabIndex: -1 }, el('button', { type: 'button', className: 'konto-x', textContent: '×', ariaLabel: 'Schließen', onclick: () => shut() }), el('h2', { textContent: 'Freund herausfordern' }), ...(pick ? [pick] : []), text, list, status);
  const root = el('div', { className: 'duel-ask', onclick: e => { if (e.target === root) shut(); } }, box);
  function paint() {
    const d = { game: g.id, mode: now.mode, score: now.score };
    text.textContent = `„Schlag ${dare(d)} in ${name(d)}.“ Drei Tage Zeit.`;
    if (pick) [...pick.children].forEach((b, i) => b.setAttribute('aria-pressed', choices[i] === now));
    const held = document.activeElement?.closest?.('.duel-box li')?.dataset.gid;
    list.replaceChildren(...[...friends().friends].sort((a, b) => b.on - a.on).map(f => {
      const runs = friends().duels.some(x => x.gid === f.gid && x.mine && x.game === g.id && x.mode === now.mode), b = el('button', { type: 'button', className: `btn small${runs ? '' : ' gold'}`, textContent: runs ? 'Läuft' : 'Los', ariaLabel: runs ? `${f.nick} ist schon herausgefordert` : `${f.nick} herausfordern`, disabled: runs, onclick: async () => {
        b.disabled = true; status.textContent = ''; status.classList.remove('good');
        try { await challenge(f.gid, g.id, now.mode, now.score); status.classList.add('good'); status.textContent = `${f.nick} ist herausgefordert.`; } catch (e) { status.textContent = e.message; }
        paint();
      } }), li = el('li', { className: f.on ? 'on' : 'off' }, friendFace(f), el('div', {}, el('strong', { textContent: f.nick }), el('small', { textContent: f.on ? 'online' : 'offline' })), b);
      li.dataset.gid = f.gid; return li;
    }));
    if (held) (list.querySelector(`[data-gid="${held}"] button:enabled`) ?? box).focus({ preventScroll: true });
  }
  const keys = e => {
    e.stopPropagation();
    if (e.key === 'Escape') return shut();
    if (e.key !== 'Tab') return;
    const all = [...box.querySelectorAll('button:enabled')], end = e.shiftKey ? all[0] : all.at(-1); // bleibt im Fenster
    if (document.activeElement === end || !all.includes(document.activeElement)) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0]).focus(); }
  };
  addEventListener('plyon:freunde', paint); document.addEventListener('keydown', keys, true);
  shut = () => { shut = null; removeEventListener('plyon:freunde', paint); document.removeEventListener('keydown', keys, true); out(root, { opacity: [1, 0] }, 160); (before?.isConnected ? before : document.querySelector('#stage iframe'))?.focus({ preventScroll: true }); };
  paint(); (document.fullscreenElement ?? document.body).append(root); move(root, { opacity: [0, 1] }, 160); popIn(box); box.focus({ preventScroll: true });
}

/* Ergebnisse. Gibt die Herausforderungen zurück, die damit geschlagen sind: { d, nick, done: true, sobald der Server es weiß } */
const place = () => `plyon.duell.${me()?.gid}`, waiting = () => { const v = read(place()); return v && typeof v === 'object' ? v : {}; };
const running = new Map();
function hand(gid, id) {
  if (running.has(id)) return running.get(id);
  const score = waiting()[id], run = attempt(gid, id, score).then(() => true, e => { if (!e.status || e.status === 429 || e.status >= 500) return false; return null; }).then(ok => { // false: später noch mal, null: gibt es nicht mehr
    running.delete(id); const w = waiting();
    if (ok !== false && w[id] === score) { delete w[id]; write(place(), w); }
    return ok;
  });
  running.set(id, run); return run;
}
export function round(g, mode, score) {
  if (!me()) return [];
  const mine = friends().duels.filter(d => !d.mine && d.game === g.id && d.mode === mode), hits = [];
  for (const d of mine) {
    const old = waiting()[d.id] ?? d.got;
    if (old === null || beats(d, score, old)) {
      write(place(), { ...waiting(), [d.id]: score });
      const done = hand(d.gid, d.id); if (beats(d, score, d.score)) hits.push({ d, nick: friendOf(d.gid)?.nick ?? 'Dein Freund', done });
    }
  }
  bar?.round(g, mode, score);
  return hits;
}
let retry = 0;
addEventListener('plyon:freunde', () => {
  if (!me() || Date.now() - retry < 5000) return;
  const w = waiting(), ids = Object.keys(w); if (!ids.length) return;
  retry = Date.now();
  for (const id of ids) { const d = friends().duels.find(x => x.id === Number(id)); if (d) hand(d.gid, d.id); }
});

/* Leiste über dem Spiel. Sie kommt nur beim Start und zwischen zwei Runden dazu, damit sich im Spiel nichts verschiebt. */
let wanted = null, bar = null; // wanted: über die Karte im Chat gestartet
export const aimAt = d => { wanted = d; };
export function createBar(root) {
  const fill = el('i'), who = el('span'), rest = el('b', { role: 'status' }); root.append(fill, who, rest);
  let g = null, frame = null, d = null, choose = false;
  const say = (text, part = 0, className = '') => { if (rest.textContent !== text) rest.textContent = text; fill.style.transform = `scaleX(${Math.max(0, Math.min(1, part))})`; root.className = `duel-bar ${className}`; };
  const goal = () => say(points(d));
  function find() {
    const all = g ? friends().duels.filter(x => !x.mine && x.game === g.id) : [];
    d = all.find(x => x.id === (d ?? wanted)?.id) ?? all[0] ?? null; root.hidden = !d; if (!d) return;
    const m = modeOf(g, d.mode); who.textContent = `Schlag ${friendOf(d.gid)?.nick ?? 'deinen Freund'}${m ? `: ${m}` : ''}`; goal();
  }
  const tell = () => { if (d) frame?.contentWindow?.postMessage({ type: 'plyon:duell', mode: d.mode, los: choose }, '*'); };
  addEventListener('message', e => {
    if (!d || !frame || e.source !== frame.contentWindow || e.data?.type !== 'plyon:punkte') return;
    const { score, mode } = e.data; if (!(score >= 0)) return;
    if (g.board.modes ? mode !== d.mode : mode === 'reise') return say(`Zählt nur bei „${modeOf(g, d.mode) || g.board.modes?.[0][1] || 'Endlos'}“`);
    if (g.board.low) return goal();
    if (score > d.score) say('Du liegst vorne', 1, 'ahead'); else if (!score) goal(); else say(`Noch ${show(g.board, d.score + 1 - score)}`, score / d.score);
  });
  return bar = {
    start(game, net) { g = net || !game.board ? null : game; frame = null; d = null; const w = wanted?.game === game.id ? wanted : null; choose = !!w; wanted = w; find(); wanted = null; },
    // Das Spiel ist da oder hat sich bereit gemeldet
    tell(f) { frame = f; tell(); choose = false; },
    stop() { g = d = frame = null; root.hidden = true; closeAsk(); },
    round(game, mode, score) {
      if (game !== g) return;
      if (!d) { find(); return tell(); }
      if (d.mode !== mode) return;
      if (beats(d, score, d.score)) { say('Geschlagen', 1, 'ahead'); d = null; } // die nächste kommt nach der nächsten Runde
      else say(`Es ${!g.board.low && Math.abs(d.score - score) === 0 ? 'fehlte 1' : `haben ${show(g.board, g.board.low ? score - d.score : d.score + 1 - score)} gefehlt`}`, g.board.low ? 0 : score / d.score);
    },
  };
}
