// Soziales: Knopf oben links mit Pop-up. Reiter "Freunde" (wer ist online, Einladungen) und "Anfragen" (offene und neue). Unten geht es zur großen Seite (treff.js).
// Dazu die Meldung, wenn dich jemand in einen Raum einlädt oder dir schreibt.
import { me, read, write } from './api.js';
import { ghost, move, out, popIn, popOut } from './bewegung.js';
import { data } from './data.js';
import { lineFor } from './duell.js';
import { accept, ask, drop as unfriend, friendOf, friends, loaded, picOf, refresh, uninvite } from './freunde.js';
import { face } from './konto.js';
import { bells } from './meldungen.js';
import { el } from './parts.js';

export const openSocial = tab => dispatchEvent(new CustomEvent('plyon:soziales', { detail: tab }));
export const friendFace = (f, className) => face({ nick: f.nick, pic: picOf(f) }, className);
const titleOf = id => data.byId.get(id)?.title ?? 'ein Spiel';
// Eine Zeile zum Freund: Neues zuerst, dann was er spielt, sonst die letzte Nachricht
export function lineOf(f) {
  if (f.unread && f.chat) return lineFor(f.chat, f.nick);
  if (f.play) return `spielt ${titleOf(f.play)}`;
  if (f.chat) return lineFor(f.chat, f.nick);
  return f.on ? 'online' : 'offline';
}

// onJoin(code): in den Raum gehen, room(): Raum, in dem man gerade ist, onOpen(gid, stelle): große Seite, bei gid gleich mit dem Chat, sie wächst aus der Stelle heraus, sees(gid): Ist dieser Chat gerade zu sehen?
export function createSocial({ button, onJoin, room, onOpen, sees }) {
  let panel = null, tab = 'friends', body, tabs, timer = 0, note = null, gone = 0;
  const badge = el('span', { className: 'dot-n', hidden: true }), seen = new Set();
  button.append(badge);

  function paint() {
    const { asks, invites } = friends(), n = asks.length + invites.length + friends().friends.filter(f => f.unread).length;
    button.hidden = !me(); badge.hidden = !n; badge.textContent = n > 9 ? '9+' : n;
    button.setAttribute('aria-label', n ? `Soziales, ${n} neu` : 'Soziales');
    if (!me()) close();
    if (panel && !panel.hidden) draw();
    knock();
  }

  /* Pop-up */
  function show(name) {
    if (!panel) {
      body = el('div', { className: 'soz-body', id: 'soz-body', role: 'tabpanel', tabIndex: -1 });
      tabs = Object.fromEntries([['friends', 'Freunde'], ['asks', 'Anfragen']].map(([k, label]) => [k, el('button', { type: 'button', role: 'tab', id: `soz-${k}`, onclick: () => turn(k) }, label, el('b', { hidden: true }))]));
      const row = el('div', { className: 'soz-tabs', role: 'tablist', ariaLabel: 'Soziales' }, tabs.friends, tabs.asks);
      row.onkeydown = e => { if (/^Arrow(Left|Right)$/.test(e.key)) { turn(tab === 'friends' ? 'asks' : 'friends'); tabs[tab].focus(); } };
      for (const t of Object.values(tabs)) t.setAttribute('aria-controls', 'soz-body');
      panel = el('div', { className: 'konto soz', role: 'dialog', ariaLabel: 'Soziales', tabIndex: -1, hidden: true }, row, el('button', { type: 'button', className: 'konto-x', ariaLabel: 'Schließen', textContent: '×', onclick: () => close() }), body,
        el('div', { className: 'soz-foot' }, el('button', { type: 'button', className: 'btn', textContent: 'Soziales öffnen', onclick: () => leap('') })));
      panel.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') close(); };
      document.body.append(panel);
    }
    const fresh = panel.hidden;
    panel.hidden = false; button.setAttribute('aria-expanded', 'true');
    turn(name ?? 'friends'); refresh(); clearInterval(timer); timer = setInterval(refresh, 45_000);
    if (!fresh) return;
    popIn(panel);
    (name === 'asks' && matchMedia('(hover: hover)').matches ? body.querySelector('input') : tabs[tab])?.focus({ preventScroll: true });
  }
  // Aus dem Pop-up wird die große Seite
  function leap(gid) { const spot = panel.getBoundingClientRect(); close(true); onOpen(gid, spot); }
  function close(leap) {
    if (!panel || panel.hidden) return;
    const inside = panel.contains(document.activeElement);
    if (leap === true) ghost(panel, { opacity: [1, 0] }, 200); else popOut(panel);
    panel.hidden = true; clearInterval(timer); button.setAttribute('aria-expanded', 'false');
    if (inside) button.focus({ preventScroll: true });
  }
  button.onclick = () => panel && !panel.hidden ? close() : show();
  addEventListener('pointerdown', e => { if (panel && !panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) close(); }, true);
  addEventListener('plyon:soziales', e => show(e.detail));

  function turn(name) {
    const dir = name === tab ? 0 : name === 'asks' ? 1 : -1, high = panel.offsetHeight;
    tab = name; body.replaceChildren(); body.scrollTop = 0;
    for (const [k, t] of Object.entries(tabs)) { t.setAttribute('aria-selected', k === tab); t.tabIndex = k === tab ? 0 : -1; }
    body.setAttribute('aria-labelledby', `soz-${tab}`); draw();
    if (!dir || !high) return;
    move(body, { opacity: [0, 1], transform: [`translateX(${dir * 60}px)`, 'none'] }, 260); move(panel, { height: [high + 'px', panel.offsetHeight + 'px'] }, 260);
  }
  // Knopf, der auf den Server wartet. Fehler stehen unten im Reiter.
  const act = (label, job, className = 'btn small') => el('button', { type: 'button', className, textContent: label, onclick: async e => {
    const b = e.currentTarget, status = body.querySelector('.status'); b.disabled = true; status.textContent = '';
    try { await job(); } catch (x) { b.disabled = false; const s = body.querySelector('.status'); if (s) s.textContent = x.message; }
  } });
  const person = (f, text, ...more) => el('li', { className: 'on' in f ? f.on ? 'on' : 'off' : '' }, friendFace(f), el('div', {}, el('strong', { textContent: f.nick }), el('small', { textContent: text })), ...more);
  const pair = (yes, no) => el('div', { className: 'soz-two' }, yes, no);

  function draw() {
    const s = friends(), n = { friends: s.invites.length, asks: s.asks.length };
    for (const [k, t] of Object.entries(tabs)) { t.lastChild.textContent = n[k]; t.lastChild.hidden = !n[k]; }
    // Beim Neuzeichnen bleiben Eingabe und Meldung stehen
    const form = body.querySelector('.soz-new') ?? (tab === 'asks' ? newAsk() : null), status = body.querySelector('.status') ?? el('p', { className: 'status', role: 'status' });
    const typing = form?.contains(document.activeElement) ? document.activeElement : null, from = typing?.selectionStart, top = body.scrollTop, inside = !typing && body.contains(document.activeElement);
    body.replaceChildren(...(tab === 'friends' ? list(s) : pending(s, form, status)), ...(tab === 'friends' ? [status] : []));
    body.scrollTop = top;
    if (typing) { typing.focus({ preventScroll: true }); if (from != null) typing.setSelectionRange?.(from, from); } else if (inside) body.focus({ preventScroll: true });
  }
  function list(s) {
    if (!loaded()) return [el('p', { className: 'konto-note', textContent: 'Einen Moment …' })];
    const all = [...s.friends].sort((a, b) => b.on - a.on), on = all.filter(f => f.on).length;
    return [
      ...(s.invites.length ? [el('h3', { textContent: 'Einladungen' }), el('ul', { className: 'soz-list' }, ...s.invites.map(i => person(i, data.byId.get(i.game)?.title ?? 'Ein Spiel', pair(
        el('button', { type: 'button', className: 'btn small gold', textContent: 'Beitreten', onclick: () => join(i) }), act('Ablehnen', () => uninvite(i.code)))))), ...(all.length ? [el('h3', { textContent: 'Freunde' })] : [])] : []),
      ...(all.length ? [el('p', { className: 'soz-count', textContent: on ? `${on} von ${all.length} online` : 'Gerade ist niemand online' }), el('ul', { className: 'soz-list' }, ...all.map(friend)), ...bell()]
        : [el('div', { className: 'soz-none' }, el('p', { textContent: 'Hier stehen deine Freunde. Füg den ersten mit seiner Plyon ID hinzu.' }), el('button', { type: 'button', className: 'btn gold', textContent: 'Freund hinzufügen', onclick: () => { turn('asks'); body.querySelector('input').focus({ preventScroll: true }); } }))]),
    ];
  }
  // Einmal anbieten: Benachrichtigungen, wenn Plyon Games zu ist
  function bell() {
    if (!['aus', 'app'].includes(bells()) || read('plyon.bescheid') === false) return [];
    return [el('div', { className: 'soz-bell' }, el('p', { textContent: 'Willst du auch Bescheid bekommen, wenn Plyon Games zu ist?' }), pair(
      el('button', { type: 'button', className: 'btn small gold', textContent: 'Einschalten', onclick: () => { close(); dispatchEvent(new Event('plyon:bescheid')); } }),
      el('button', { type: 'button', className: 'btn small', textContent: 'Nein danke', onclick: () => { write('plyon.bescheid', false); draw(); body.focus({ preventScroll: true }); } })))];
  }
  // Antippen öffnet den Chat
  function friend(f) {
    const li = person(f, lineOf(f)), b = el('button', { type: 'button', className: 'soz-who', title: `Mit ${f.nick} schreiben`, onclick: () => leap(f.gid) }, ...li.childNodes);
    if (f.unread) { li.classList.add('new'); b.append(el('b', { className: 'soz-n', textContent: f.unread, ariaLabel: `${f.unread} neu` })); }
    li.append(b); return li;
  }
  function newAsk() {
    const input = el('input', { id: 'soz-id', inputMode: 'numeric', autocomplete: 'off', maxLength: 9, placeholder: '1234-5678' }), btn = el('button', { className: 'btn gold', type: 'submit', textContent: 'Anfragen', disabled: true });
    input.oninput = e => {
      const d = input.value.replace(/\D/g, '').slice(0, 8), end = input.selectionStart === input.value.length;
      if (end || d.length === 8) input.value = d.length > 4 || d.length === 4 && !e.inputType?.startsWith('delete') ? `${d.slice(0, 4)}-${d.slice(4)}` : d;
      btn.disabled = d.length !== 8;
    };
    return el('form', { className: 'soz-new', onsubmit: async e => {
      e.preventDefault(); if (btn.disabled) return;
      const status = body.querySelector('.status'), gid = input.value; btn.disabled = true; status.textContent = ''; status.classList.remove('good');
      try {
        const s = await ask(gid), f = s.friends.find(x => x.gid === gid), a = s.asked.find(x => x.gid === gid);
        input.value = ''; status.classList.add('good'); status.textContent = f ? `${f.nick} ist jetzt dein Freund.` : `Anfrage an ${a?.nick ?? gid} ist raus.`;
      } catch (x) { status.textContent = x.message; btn.disabled = false; }
    } }, el('label', { htmlFor: 'soz-id', textContent: 'Plyon ID von deinem Freund' }), el('div', { className: 'soz-line' }, input, btn));
  }
  function pending(s, form, status) {
    const id = me()?.gid ?? '', copy = el('button', { type: 'button', className: 'link', textContent: 'Kopieren', onclick: async () => { try { await navigator.clipboard.writeText(id); copy.textContent = 'Kopiert'; } catch { copy.textContent = 'Geht nicht'; } setTimeout(() => { copy.textContent = 'Kopieren'; }, 1600); } });
    return [form, status, el('p', { className: 'soz-mine' }, 'Deine Plyon ID: ', el('strong', { textContent: id }), copy),
      el('h3', { textContent: 'An dich' }), s.asks.length ? el('ul', { className: 'soz-list' }, ...s.asks.map(f => person(f, 'möchte dein Freund sein', pair(act('Annehmen', () => accept(f.gid), 'btn small gold'), act('Ablehnen', () => unfriend(f.gid)))))) : el('p', { className: 'konto-note', textContent: 'Keine offenen Anfragen.' }),
      ...(s.asked.length ? [el('h3', { textContent: 'Von dir' }), el('ul', { className: 'soz-list' }, ...s.asked.map(f => person(f, 'hat noch nicht geantwortet', act('Zurückziehen', () => unfriend(f.gid), 'link'))))] : [])];
  }

  /* Einladung: erscheint überall, auch über einem laufenden Spiel */
  function join(i) { close(); hush(); uninvite(i.code).catch(e => console.warn(e.message)); onJoin(i.code); }
  function hush() { clearTimeout(gone); if (note) out(note, { opacity: [1, 0], transform: ['translate(-50%,0)', 'translate(-50%,-24px)'] }, 160); note = null; }
  function knock() {
    const { invites } = friends(), now = invites.map(i => i.code + i.at);
    if (note?.dataset.id && !now.includes(note.dataset.id)) hush(); // abgesagt oder schon gestartet
    const i = invites.find(x => !seen.has(x.code + x.at));
    if (!i) return;
    seen.add(i.code + i.at);
    if (room() === i.code) return;
    hush();
    note = el('div', { className: 'soz-note', role: 'alert' }, friendFace(i), el('p', {}, el('strong', { textContent: i.nick }), ` lädt dich ein: ${data.byId.get(i.game)?.title ?? 'ein Spiel'}`), el('div', { className: 'soz-two' },
      el('button', { type: 'button', className: 'btn small gold', textContent: 'Beitreten', onclick: () => join(i) }), el('button', { type: 'button', className: 'btn small', textContent: 'Später', onclick: hush })));
    note.dataset.id = i.code + i.at; drop();
  }
  function drop() {
    (document.fullscreenElement ?? document.body).append(note);
    move(note, { opacity: [0, 1], transform: ['translate(-50%,-40px)', 'translate(-50%,0)'] }, 300);
  }
  // Neue Nachricht: kurz zeigen. Im Spiel lässt sie jeden Klick durch, sonst öffnet sie den Chat. Eine Einladung geht vor.
  addEventListener('plyon:nachricht', ({ detail: { gid, m } }) => {
    const f = friendOf(gid);
    if (!m || m.mine || !f || note?.dataset.id || sees(gid)) return;
    const play = document.body.classList.contains('playing'), text = [...lineFor(m, f.nick).replace(/\n/g, ' ')], words = el('p', { role: 'status' }, el('strong', { textContent: f.nick }), el('span', { textContent: text.length > 90 ? text.slice(0, 88).join('') + ' …' : text.join('') }));
    hush();
    note = play ? el('div', { className: 'soz-note msg pass' }, friendFace(f), words) : el('button', { type: 'button', className: 'soz-note msg', onclick: e => { const spot = e.currentTarget.getBoundingClientRect(); hush(); close(); onOpen(gid, spot); } }, friendFace(f), words);
    note.dataset.von = gid; drop(); gone = setTimeout(hush, 5000);
  });
  document.addEventListener('fullscreenchange', () => { if (note) (document.fullscreenElement ?? document.body).append(note); });
  addEventListener('plyon:freunde', () => { paint(); if (note?.dataset.von && !friendOf(note.dataset.von)?.unread) hush(); }); // schon gelesen
  addEventListener('plyon:konto', paint);
  addEventListener('plyon:meldungen', paint);
  paint();
}
