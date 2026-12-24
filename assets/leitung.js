// Verwaltung für Operatoren: alle Accounts mit ihren Angaben, sperren, neues Passwort, löschen. Prüfen tut der Server, hier wird nur gezeigt.
import { call, me } from './api.js';
import { move, out, rise } from './bewegung.js';
import { data } from './data.js';
import { face } from './konto.js';
import { el } from './parts.js';

const when = t => t ? new Date(t).toLocaleString('de', { dateStyle: 'medium', timeStyle: 'short' }) : 'nie';
const title = id => data.byId.get(id)?.title ?? id;
const TIMES = [[1, '1 Tag'], [7, '1 Woche'], [30, '1 Monat'], [365, '1 Jahr'], [-1, 'Für immer']];
let root = null;

export function openLead(from) {
  if (root) return;
  const list = el('ul', { className: 'lead-list' }), info = el('div', { className: 'lead-one', hidden: true }), count = el('p', { className: 'lead-count', role: 'status' });
  const search = el('input', { type: 'search', placeholder: 'Name, E-Mail oder ID', ariaLabel: 'Accounts durchsuchen', maxLength: 60, autocomplete: 'off', enterKeyHint: 'search' });
  const banned = el('button', { type: 'button', className: 'btn small', textContent: 'Gesperrte', onclick: () => { banned.setAttribute('aria-pressed', banned.getAttribute('aria-pressed') !== 'true'); load(); } }); banned.setAttribute('aria-pressed', 'false');
  const told = el('button', { type: 'button', className: 'btn small', textContent: 'Gemeldete Nachrichten', onclick: () => chats() });
  const more = el('button', { type: 'button', className: 'btn small', textContent: 'Mehr zeigen', hidden: true, onclick: () => load(last) });
  const all = el('div', { className: 'lead-all' }, el('div', { className: 'lead-find' }, search, banned), el('div', { className: 'lead-acts' }, told), count, list, more);
  const sheet = el('div', { className: 'lead-in', tabIndex: -1 }, el('div', { className: 'lead-head' }, el('h2', { id: 'lead-title', textContent: 'Accounts', tabIndex: -1 }), el('button', { type: 'button', className: 'konto-x', ariaLabel: 'Schließen', textContent: '×', onclick: close })), all, info);
  root = el('div', { className: 'leading', role: 'dialog', ariaModal: 'true' }, el('div', { className: 'lead-bg', onclick: close }), sheet); root.setAttribute('aria-labelledby', 'lead-title');
  let last = 0, turn = 0, timer = 0;
  const others = [...document.body.children].filter(n => !n.inert);
  others.forEach(n => { n.inert = true; });
  document.body.append(root);
  root.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') { if (info.hidden) close(); else home(); } };
  move(sheet, { transform: ['translateX(-104%)', 'none'] }, 380); move(root.firstChild, { opacity: [0, 1] }, 260);
  root.querySelector('h2').focus({ preventScroll: true });
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(load, 250); };

  function close() { clearTimeout(timer); turn++; move(sheet, { transform: ['none', 'translateX(-104%)'] }, 260, { leaving: true, fill: 'forwards' }); move(root.firstChild, { opacity: [1, 0] }, 260, { fill: 'forwards' }); out(root, { opacity: [1, 1] }, 260); root = null; others.forEach(n => { n.inert = false; }); from.focus({ preventScroll: true }); }
  function home() { info.hidden = true; all.hidden = false; sheet.scrollTop = 0; hold(); load(); slide(all, -1); }
  const slide = (part, dir) => move(part, [{ opacity: 0, transform: `translateX(${dir * 60}px)` }], 280); // tiefer hinein von rechts, zurück von links
  const hold = () => sheet.focus({ preventScroll: true }); // der gedrückte Knopf ist nach dem Neuzeichnen weg, Escape soll weiter gehen
  const tags = a => [...(a.op ? [el('b', { className: 'lead-tag', textContent: 'Operator' })] : []), ...(a.banned || a.ban ? [el('b', { className: 'lead-tag bad', textContent: 'Gesperrt' })] : [])];

  async function load(before) {
    const mine = ++turn, start = typeof before === 'number' ? before : 0;
    try {
      const r = await call('GET', `admin/accounts?q=${encodeURIComponent(search.value.trim())}&before=${start || ''}${banned.getAttribute('aria-pressed') === 'true' ? '&banned=1' : ''}`);
      if (mine !== turn) return;
      const first = !start && !list.firstChild; if (!start) list.replaceChildren();
      list.append(...r.list.map(a => el('li', {}, el('button', { type: 'button', onclick: () => show(a.id) }, face(a), el('span', {}, el('strong', { textContent: a.nick }), el('small', { textContent: `${a.first} ${a.last}` }), el('small', { textContent: a.email })), ...tags(a)))));
      if (first) rise(list.children, { x: -24, y: 0, gap: 30 });
      last = r.list.at(-1)?.id ?? 0; more.hidden = r.list.length < 100;
      count.textContent = !r.list.length && !start ? 'Kein Account passt dazu.' : `${r.count} ${r.count === 1 ? 'Account' : 'Accounts'} insgesamt`;
    } catch (e) { if (mine === turn) count.textContent = e.message; }
  }

  // Aus dem Chat gemeldet: die Nachricht und die zehn davor. Mehr aus Chats ist hier nicht zu sehen.
  async function chats(said = '') {
    const mine = ++turn;
    try {
      const l = await call('GET', 'admin/chats'); if (mine !== turn) return;
      const status = el('p', { className: 'status good', role: 'status', textContent: said || (l.length ? '' : 'Keine gemeldeten Nachrichten.') });
      info.replaceChildren(el('button', { type: 'button', className: 'link', textContent: 'Zurück zur Liste', onclick: home }), el('h3', { textContent: 'Gemeldete Nachrichten' }), status, ...l.map(r => el('section', { className: 'lead-chat' },
        el('small', { textContent: `${r.giver} hat ${r.nick} gemeldet, ${when(r.at)}` }), el('ul', { className: 'lead-items' }, ...[...r.before, { nick: r.nick, text: r.text, bad: true }].map(m => el('li', {}, el('div', {}, el('small', { textContent: m.nick }), el('p', { textContent: m.text })), ...(m.bad ? [el('b', { className: 'lead-tag bad', textContent: 'Gemeldet' })] : [])))),
        el('div', { className: 'lead-acts' }, el('button', { type: 'button', className: 'btn small', textContent: `${r.nick} ansehen`, onclick: () => show(r.account) }), el('button', { type: 'button', className: 'btn small', textContent: 'Erledigt', onclick: async e => { e.currentTarget.disabled = true; try { await call('DELETE', `admin/chats/${r.id}`); chats('Erledigt.'); } catch (x) { status.classList.remove('good'); status.textContent = x.message; } } })))));
      if (info.hidden) slide(info, 1); all.hidden = true; info.hidden = false; sheet.scrollTop = 0; hold();
    } catch (e) { if (mine === turn) count.textContent = e.message; }
  }

  // Ein Account mit allem, was gespeichert ist
  async function show(id) {
    const mine = ++turn;
    try { const a = await call('GET', `admin/accounts/${id}`); if (mine === turn) { slide(info, 1); all.hidden = true; info.hidden = false; draw(a); sheet.scrollTop = 0; hold(); } } catch (e) { if (mine === turn) count.textContent = e.message; }
  }
  function draw(a, said = '') {
    const status = el('p', { className: 'status good', role: 'status', textContent: said }), locked = !!a.op;
    const fact = (name, value) => [el('dt', { textContent: name }), el('dd', { textContent: value })];
    const act = (label, job, className = 'btn small') => el('button', { type: 'button', className, textContent: label, onclick: async e => {
      const b = e.currentTarget; b.disabled = true; status.classList.add('good'); status.textContent = '';
      try { await job(); } catch (x) { status.classList.remove('good'); status.textContent = x.message; }
      b.disabled = false;
    } });
    const post = async (body, text) => { const r = await call('POST', `admin/accounts/${a.id}`, body); draw(r, typeof text === 'function' ? text(r) : text); sheet.scrollTop = 0; hold(); };
    const time = el('select', { id: 'lead-time' }, ...TIMES.map(([v, t]) => el('option', { value: v, textContent: t }))), why = el('input', { id: 'lead-why', maxLength: 200, placeholder: 'Steht beim Anmelden da', autocomplete: 'off' });
    time.value = '7';
    const ban = a.ban ? el('section', {}, el('h3', { textContent: 'Gesperrt' }), el('p', { textContent: `${a.ban < 0 ? 'Für immer' : 'Bis ' + when(a.ban)}${a.reason ? `. Grund: ${a.reason}` : ''}` }), act('Wieder freigeben', () => post({ ban: 0 }, 'Account ist wieder frei.')))
      : el('section', {}, el('h3', { textContent: 'Sperren' }), el('div', { className: 'lead-ban' }, el('label', { htmlFor: 'lead-time', textContent: 'Wie lange' }), time, el('label', { htmlFor: 'lead-why', textContent: 'Grund' }), why),
        act('Account sperren', () => post({ ban: Number(time.value), reason: why.value }, 'Account ist gesperrt und überall abgemeldet.'), 'btn small gold'));
    const again = async text => { draw(await call('GET', `admin/accounts/${a.id}`), text); hold(); };
    const entry = (head, body, id, kind, said) => el('li', {}, el('div', {}, el('small', { textContent: head }), el('p', { textContent: body })), act('Löschen', async () => { await call('DELETE', `admin/${kind}/${id}`); await again(said); }, 'link'));
    info.replaceChildren(el('button', { type: 'button', className: 'link', textContent: 'Zurück zur Liste', onclick: home }),
      el('div', { className: 'lead-who' }, face(a, 'big'), el('div', {}, el('h3', { textContent: a.nick }), ...tags(a))), status,
      el('dl', {}, ...fact('Vorname', a.first), ...fact('Nachname', a.last), ...fact('E-Mail', a.mail ? `${a.email} (bestätigt)` : a.email), ...fact('Nutzername', a.nick), ...fact('Passwort', '•••••••• (nur verschlüsselt gespeichert)'), ...fact('Plyon ID', a.gid), ...fact('Erstellt', when(a.at)), ...fact('Zuletzt da', when(a.seen)), ...fact('Angemeldet auf', a.devices === 1 ? '1 Gerät' : `${a.devices} Geräten`)),
      ...(locked ? [el('p', { className: 'konto-note', textContent: a.gid === me()?.gid ? 'Das bist du. Deine Angaben änderst du oben rechts.' : 'Operatoren können sich nicht gegenseitig sperren oder ändern.' })] : [ban,
        el('section', {}, el('h3', { textContent: 'Ändern' }), el('div', { className: 'lead-acts' },
          act('Neues Passwort', () => confirm(`Neues Passwort für ${a.nick}? Das alte geht dann nicht mehr.`) && post({ newpass: true }, r => `Neues Passwort: ${r.password}  Schreib es dir auf, es wird nur einmal gezeigt.`)),
          act('Nutzername ändern', () => { const n = prompt('Neuer Nutzername', a.nick)?.trim(); return n && n !== a.nick && post({ nick: n }, 'Nutzername ist geändert.'); }),
          ...(a.pic ? [act('Bild entfernen', () => post({ pic: '' }, 'Bild ist weg.'))] : []), ...(a.devices ? [act('Überall abmelden', () => post({ logout: true }, 'Überall abgemeldet.'))] : []),
          act('Account löschen', async () => { if (confirm(`${a.nick} wirklich löschen? Kommentare, Sterne und Rekorde verschwinden mit.`)) { await call('DELETE', `admin/accounts/${a.id}`); home(); } })))]),
      el('section', {}, el('h3', { textContent: `Kommentare (${a.comments.length})` }), el('ul', { className: 'lead-items' }, ...a.comments.map(c => entry(`${title(c.game)}, ${when(c.at)}${c.hidden ? ', ausgeblendet' : ''}`, c.text, c.id, 'comments', 'Kommentar ist gelöscht.')))),
      el('section', {}, el('h3', { textContent: `Bestenlisten (${a.scores.length})` }), el('ul', { className: 'lead-items' }, ...a.scores.map(s => entry(`${title(s.game)}, ${when(s.at)}`, `${s.pts.toLocaleString('de')}${s.mode ? ` (${s.mode})` : ''}`, s.id, 'scores', 'Eintrag ist gelöscht.')))));
  }
  load();
}
