// Mit Freunden spielen: Raum aufmachen, Freunde einladen, Host stellt ein und startet, Züge zwischen Spiel und Server hin- und herreichen.
// Das Spiel spricht per postMessage (plyon:mp:ready/start/move/update/end/resign/error), der Server schickt immer den ganzen Stand.
// Live-Spiele wie Skizzo schicken stattdessen kleine Nachrichten (plyon:mp:send/save, zurück msg/lead/sync), ein Browser leitet (host).
import { call, getName, me, read, setName, socket, token, write } from './api.js';
import { lift, lower, rise } from './bewegung.js';
import { friends, invite, loaded, refresh, uninvite } from './freunde.js';
import { friendFace, openSocial } from './soziales.js';

const ROOM = 'plyon.room'; // letzter Raum, zum Zurückkommen
const OWN = 'plyon.eigen'; // was jeder nur für sich einstellt, z. B. { ansicht: '2D' } (Schach schreibt es auch selbst)
const CODE = /^[A-HJKMNP-Z2-9]{6}$/;
export const readCode = s => { const c = String(s).trim().toUpperCase().match(/(?:RAUM=)?([A-Z0-9]{6})$/)?.[1] ?? ''; return CODE.test(c) ? c : ''; };

const COUNT = { 2: 'zu zweit', 3: 'zu dritt', 4: 'zu viert' };

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids); return n;
}

// find(id): Spiel, card(game): Modul oder Bild, color(game). onGame(game): das Fenster gehört jetzt zu diesem Spiel, onRoom(code): Adresse setzen, onStart(game, modul, code, datei): Spiel öffnen, onClose(): zurück
export function createOnline({ find, card, color, onGame, onRoom, onStart, onClose }) {
  let root = null, panel, cart = null, game = null, code = '', name = '', wish = null; // wish: { code, gid }, wen der Host gleich einlädt
  let ws = null, tries = 0, timer = 0, beat = 0, pong = true, opened = false;
  let seatsN = 2, room = null, round = 0, ver = 0, over = false, outbox = [], frame = null, ready = false, note = null, rows = null;
  // Live-Nachrichten: was noch nicht bestätigt ist, was ankam, bevor das Spiel bereit war, bis wohin wir alles haben
  let live = false, queue = [], inbox = [], got = null, count = 0, pulse = 0, lead = 0, heard = 0, behind = false;

  /* Fenster */
  function dialog(g, on = !!root) { // on: Das Fenster war schon offen, dann wechselt nur der Inhalt
    root?.remove();
    game = g; cart = null;
    panel = el('div', { className: 'lobby-in' });
    root = el('div', { className: 'detail lobby', role: 'dialog', ariaModal: 'true' }, el('div', { className: 'detail-bg', onclick: onClose }), panel,
      el('button', { className: 'btn small detail-close', ariaLabel: 'Schließen', textContent: '×', onclick: onClose }));
    root.setAttribute('aria-labelledby', 'lobby-title');
    if (g) { root.style.setProperty('--cat', color(g)); onGame(g); }
    document.body.append(root);
    if (!on) lift(root, panel);
  }
  function view(title, ...kids) {
    if (game && !cart) { cart = card(game); cart.inert = true; }
    const next = !!panel.firstChild;
    panel.replaceChildren(...(cart ? [el('div', { className: 'lobby-card' }, cart)] : []), el('h2', { id: 'lobby-title', textContent: title }), ...kids);
    if (next) rise(panel.querySelectorAll(':scope > :not(.lobby-card)'), { x: 44, y: 0, ms: 280, gap: 30 });
  }
  const status = (text = '') => el('p', { className: 'status', role: 'status', textContent: text });
  function nameField() {
    const nick = me()?.nick; // angemeldet steht der Name fest
    if (nick) return [el('input', { type: 'hidden', value: nick }), el('p', { className: 'lobby-note', textContent: `Du spielst als ${nick}.` })];
    const input = el('input', { id: 'lobby-name', maxLength: 20, value: name || getName(), autocomplete: 'nickname', placeholder: 'Nicht dein echter Name', enterKeyHint: 'done' });
    return [input, el('label', { htmlFor: 'lobby-name', textContent: 'Dein Spitzname' })];
  }
  // Formular mit Spitzname und einem Knopf, der eine Weile braucht
  function form(label, job, extra = []) {
    const [input, lab] = nameField(), msg = status(), btn = el('button', { className: 'btn gold', type: 'submit', textContent: label });
    const check = () => { btn.disabled = !input.value.trim(); };
    input.oninput = check; check();
    const f = el('form', { onsubmit: async e => {
      e.preventDefault();
      if (btn.disabled) return;
      name = input.value.trim(); setName(name); btn.disabled = true; msg.textContent = '';
      try { await job(); } catch (err) { console.error(err); msg.textContent = err.message; }
      check();
    } }, lab, input, ...extra, btn, msg);
    return f;
  }

  // Erster Schritt: Raum aufmachen
  function setup(g) {
    const on = !!root; close(true); dialog(g, on);
    const mine = root, counts = Object.keys(g.online).map(Number);
    let n = counts[0];
    const pick = el('div', { className: 'lobby-row lobby-pick', role: 'group', ariaLabel: 'Anzahl der Spieler' }, ...counts.map(c => {
      const b = el('button', { type: 'button', className: 'btn', textContent: COUNT[c].replace('z', 'Z'), onclick: () => { n = c; [...pick.children].forEach(x => x.setAttribute('aria-pressed', x === b)); } });
      b.setAttribute('aria-pressed', c === n); return b;
    }));
    const last = read(ROOM), back = last?.game === g.id && Date.now() - last.at < 864e5 && CODE.test(last.code)
      ? [el('button', { className: 'link', type: 'button', textContent: 'Zurück in den letzten Raum', onclick: () => onRoom(last.code) })] : [];
    view('Mit Freunden spielen',
      el('p', { textContent: counts.length > 1 ? `${g.title}: Wie viele seid ihr?` : `${g.title} spielt ihr ${COUNT[n]}. Mach einen Raum auf und lad deine Freunde ein.` }),
      ...(counts.length > 1 ? [pick] : []),
      form('Raum aufmachen', async () => { const r = await call('POST', 'rooms', { id: g.id, n }); if (root === mine) onRoom(r.code, name); }),
      ...back);
    root.querySelector('.gold').focus({ preventScroll: true });
  }

  // Aus dem Chat: Raum zu zweit, der Freund wird eingeladen, sobald man selbst drin sitzt. Gibt den Code zurück.
  async function together(g, gid) {
    const r = await call('POST', 'rooms', { id: g.id, n: 2 });
    wish = { code: r.code, gid }; return r.code;
  }

  // Über einen Link oder nach dem Aufmachen. as: Name, wenn gerade erst eingegeben
  async function join(c, as) {
    const on = !!root; close(true); code = c; name = as ?? '';
    dialog(game, on); view('Raum', el('p', { textContent: 'Einen Moment …' }));
    const mine = root;
    let info;
    try {
      info = await call('GET', `rooms/${c}`);
      if (root !== mine) return;
      if (!find(info.game)) throw new Error('Dieses Spiel kennt die Seite nicht. Lad sie einmal neu.');
    } catch (e) { if (root === mine) problem(e.message); return; }
    if (find(info.game) !== game) dialog(find(info.game));
    seatsN = info.n;
    if (!game.online?.[seatsN]) return problem('Diese Partie kennt die Seite nicht mehr. Lad sie einmal neu.');
    if (info.mine || as) { waiting(); return connect(); }
    if (info.full) return problem('Der Raum ist schon voll.');
    const host = info.players[0];
    view(host ? `${host} lädt dich ein` : 'Der Raum ist noch offen', el('p', { textContent: `${game.title} ${COUNT[seatsN]}, jeder auf seinem Gerät.` }), form('Mitspielen', async () => { waiting(); connect(); }));
    root.querySelector('.gold').focus({ preventScroll: true });
  }
  function problem(text) {
    stop();
    if (frame) return say(text);
    view('Das klappt nicht', el('p', { textContent: text }), el('button', { className: 'btn', textContent: 'Zurück', onclick: onClose }));
  }

  // Warteraum: Der Host lädt Freunde ein, stellt ein und startet
  function waiting() {
    view('Raum ist offen', el('ul', { className: 'lobby-seats' }), el('div', { className: 'lobby-friends', hidden: true }), el('div', { className: 'lobby-set' }),
      el('button', { className: 'btn gold lobby-start', textContent: 'Spiel starten', hidden: true, onclick: () => send({ t: 'start', settings: chosen() }) }),
      el('p', { className: 'lobby-note', role: 'status' }));
    rows = null; refresh(); seats();
    root.querySelector('.detail-close').focus({ preventScroll: true });
  }
  // Freunde zum Einladen, nur beim Host und solange ein Platz frei ist
  function guests() {
    const box = panel?.querySelector('.lobby-friends');
    if (!box) return;
    box.hidden = !room || room.status !== 'wait' || room.seat !== room.host || room.players.every(Boolean);
    if (box.hidden) return box.replaceChildren();
    const s = friends(), here = new Set(room.players.map(p => p?.name)), all = [...s.friends].sort((a, b) => b.on - a.on), held = document.activeElement?.closest?.('.lobby-friends li')?.dataset.gid;
    const status = box.querySelector('.status') ?? el('p', { className: 'status', role: 'status' });
    box.replaceChildren(el('h3', { textContent: 'Freunde einladen' }), ...(all.length ? [el('ul', { className: 'soz-list' }, ...all.map(f => {
      const asked = s.invited.some(i => i.gid === f.gid && i.code === code), b = el('button', { type: 'button', className: asked ? 'btn small' : 'btn small gold', textContent: asked ? 'Eingeladen' : 'Einladen', disabled: asked, onclick: async () => {
        b.disabled = true; status.textContent = '';
        try { await invite(f.gid, code); } catch (e) { b.disabled = false; status.textContent = e.message; }
      } });
      const li = el('li', { className: f.on ? 'on' : 'off' }, friendFace(f), el('div', {}, el('strong', { textContent: f.nick }), el('small', { textContent: f.on ? 'online' : 'offline' })), here.has(f.nick) ? el('span', { className: 'soz-here', textContent: 'ist im Raum' }) : b);
      li.dataset.gid = f.gid; return li;
    }))] : [el('p', { className: 'konto-note', textContent: loaded() ? 'Du hast noch keine Freunde auf Plyon. Füg sie mit ihrer Plyon ID hinzu, dann kannst du sie hier einladen.' : 'Einen Moment …' })]),
      ...(loaded() ? [el('button', { type: 'button', className: all.length ? 'link' : 'btn gold', textContent: all.length ? 'Noch jemanden hinzufügen' : 'Freund hinzufügen', onclick: () => openSocial('asks') })] : []), status);
    if (wish?.code === code && ws?.readyState === 1) { const { gid } = wish; wish = null; invite(gid, code).catch(e => { status.textContent = e.message; }); }
    if (held) box.querySelector(`[data-gid="${held}"] button`)?.focus({ preventScroll: true });
  }
  addEventListener('plyon:freunde', guests);
  function seats() {
    const ul = panel?.querySelector('.lobby-seats');
    if (!ul) return;
    const list = room?.players ?? Array(seatsN).fill(null);
    ul.replaceChildren(...list.map((p, i) => el('li', { className: p?.on ? 'on' : '' }, el('strong', { textContent: p ? p.name + (i === room.seat ? ' (du)' : '') : 'Freier Platz' }), p ? (p.on ? 'ist da' : 'kommt gleich zurück') + (i === room.host ? ', Host' : '') : 'wartet')));
    const go = panel.querySelector('.lobby-start'), host = !!room && room.seat === room.host, all = list.every(p => p?.on), free = list.filter(p => !p).length;
    go.hidden = !host; go.disabled = !all; options(host); guests();
    const away = list.filter(p => p && !p.on).map(p => p.name).join(' und ');
    panel.querySelector('.lobby-note').textContent = !room ? 'Verbinde …' : free ? `Noch ${free === 1 ? 'ein Platz' : `${free} Plätze`} frei.` : away ? `${away} ist gerade weg.`
      : host ? 'Alle da! Du kannst starten.' : `Alle da! ${room.players[room.host]?.name ?? 'Der Host'} startet das Spiel.`;
  }

  /* Einstellungen: Der Host stellt für alle ein, "own" jeder für sich */
  const spec = () => [...(game.settings?.[seatsN] ?? []), ...(game.zugleich ? [] : [{ key: 'beginnt', name: 'Wer fängt an?', values: seatsN === 2 ? ['Zufall', 'Host', 'Gast'] : ['Zufall', 'Host'], std: 'Zufall' }])];
  const current = s => { const v = (s.own ? read(OWN) : room?.settings)?.[s.key]; return s.values.includes(v) ? v : s.std; };
  const chosen = () => Object.fromEntries(spec().filter(s => !s.own).map(s => [s.key, current(s)]));
  const words = v => v === true ? 'Ja' : v === false ? 'Nein' : String(v);
  function options(host) {
    const box = panel.querySelector('.lobby-set');
    if (!room) return;
    if (rows?.host !== host) {
      rows = Object.assign(spec().map(s => {
        const id = `set-${s.key}`, edit = host || s.own;
        const f = edit ? el('select', { id, onchange: () => {
          const v = s.values[f.selectedIndex];
          if (s.own) return write(OWN, { ...read(OWN), [s.key]: v });
          room.settings = { ...chosen(), [s.key]: v }; send({ t: 'set', settings: room.settings });
        } }, ...s.values.map(v => el('option', { textContent: words(v) }))) : el('strong', { id });
        return { s, f, row: el('div', { className: 'lobby-opt' }, el(edit ? 'label' : 'span', { ...(edit && { htmlFor: id }), textContent: s.name + (s.own ? ' (nur bei dir)' : '') }), f) };
      }), { host });
      box.replaceChildren(...(rows.length ? [el('h3', { textContent: 'Einstellungen' })] : []), ...rows.map(r => r.row));
    }
    for (const { s, f } of rows) { const v = current(s); if (f.options) f.selectedIndex = s.values.indexOf(v); else f.textContent = words(v); }
  }

  /* Verbindung */
  function connect() {
    clearTimeout(timer);
    const me = ws = socket(`rooms/${code}/ws`);
    let sent = false;
    pong = true;
    me.onopen = () => { sent = true; me.send(JSON.stringify({ t: 'join', key: token(), name: name || getName(), ...(live && got && { got, round }) })); behind = true; };
    me.onmessage = e => {
      if (me !== ws) return;
      pong = true;
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      if (m.t === 'room') { tries = 0; got ??= m.log; update(m); if (behind) { behind = false; queue.forEach(send); } }
      else if (m.t === 'msg') {
        got = [m.e, m.i];
        if ('lead' in m) { lead = m.lead; heard = Date.now(); pass({ type: 'plyon:mp:lead', seat: lead }); }
        else { if (m.from === lead) heard = Date.now(); pass({ type: 'plyon:mp:msg', from: m.from, data: m.data, late: m.late }); }
      }
      else if (m.t === 'ok') queue = queue.filter(x => x.c > m.c);
      else if (m.t === 'beat') heard = Date.now();
      else if (m.t === 'gap') { got = m.log; pass({ type: 'plyon:mp:sync' }); }
      else if (m.t === 'no') { outbox = []; ver = -1; post({ type: 'plyon:mp:error', text: m.text }); }
      else if (m.t === 'bye') problem(m.text);
    };
    me.onclose = () => { if (me === ws) again(); };
    clearInterval(beat);
    beat = setInterval(ping, 20000);
  }
  function again() {
    const old = ws; ws = null; old?.close(); clearInterval(beat); clearTimeout(timer);
    if (tries > 0 || !room) say('Keine Verbindung. Ich versuche es weiter …', true);
    timer = setTimeout(connect, Math.min(8000, 400 * 2 ** tries++));
  }
  // Handys kappen die Verbindung im Hintergrund, ohne es zu melden
  function ping(wait = 6000) {
    if (ws?.readyState !== 1) return;
    const me = ws; pong = false; me.send('ping');
    setTimeout(() => { if (me === ws && !pong) again(); }, wait);
  }
  function stop() { const old = ws; ws = null; old?.close(); clearInterval(beat); clearTimeout(timer); }
  const send = m => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !code) return;
    if (ws) ping(2500); else if (room) { tries = 0; connect(); }
  });

  addEventListener('online', () => { if (ws) ping(2500); });

  function update(r) {
    const first = !room || r.round !== round;
    room = r; name = r.players[r.seat].name;
    write(ROOM, { code, game: r.game, at: Date.now() });
    if (r.status === 'wait') return seats();
    if (first) {
      if (r.round === 1) recall();
      round = r.round; outbox = []; frame = null; ready = false;
      quiet(); lead = r.lead; got = r.log;
      const c = root ? cart : null; seats();
      onStart(game, c, code, game.online[seatsN]); opened = true;
      return;
    }
    notice();
    // Was der Server schon hat, muss nicht noch mal hin. Der Rest ging im Funkloch verloren.
    if (r.status === 'done') queue = [];
    outbox = r.status === 'done' ? [] : outbox.filter(m => m.t !== 'move' || m.ver >= r.ver);
    if (!ready) return;
    if (r.ver > ver || r.status === 'done' && !over) { ver = r.ver; over = r.status === 'done'; post({ type: 'plyon:mp:update', ...shape() });
      // Manche passen ihr Brett erst dann richtig ein, wenn es wirklich da ist
      if (r.ver === 1) setTimeout(() => frame?.contentWindow?.dispatchEvent(new Event('resize')), 150);
    }
    else outbox.forEach(send);
  }

  /* Spiel */
  const shape = () => ({ state: room.state, ver: room.ver, turn: room.turn ?? undefined, status: room.status, result: room.result ?? undefined, ...(room.out && { out: room.out, resigned: room.resigned }) });
  const post = m => { if (ready) frame?.contentWindow?.postMessage(m, location.origin); };
  // Live-Nachrichten gehen der Reihe nach ins Spiel, auch wenn es noch lädt
  const pass = m => { if (ready) post(m); else inbox.push(m); };
  function quiet() { clearInterval(pulse); pulse = 0; live = false; queue = []; inbox = []; got = null; }
  function goLive() {
    if (live) return;
    live = true; heard = Date.now();
    let old = null;
    pulse = setInterval(() => {
      if (room?.status !== 'play') return;
      if (room.seat === lead) send({ t: 'beat', round });
      // Der Leiter schweigt: Handy gesperrt oder Seite zu
      else if (Date.now() - heard > 15000) send({ t: 'lead', round, was: lead });
      if (queue.length && queue[0] === old) ping(2500);
      old = queue[0];
    }, 5000);
  }
  // keim: für alle gleich und in jeder Runde anders, damit sich das Spiel daraus dasselbe Brett würfeln kann
  const seed = () => [...code + round].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261) % 2147483647;
  const begin = () => post({ type: 'plyon:mp:start', keim: seed(), seat: room.seat, host: lead, names: room.players.map(p => p.name), settings: { ...chosen(), ...Object.fromEntries(spec().filter(s => s.own).map(s => [s.key, current(s)])) }, ...shape() });
  function attach(f) {
    frame = f; ready = false;
    note = el('div', { className: 'net', role: 'status', hidden: true });
    f.after(note); notice();
  }
  addEventListener('message', e => {
    const d = e.data;
    if (!frame || e.source !== frame.contentWindow || !room || typeof d?.type !== 'string') return;
    const kind = d.type.replace('plyon:mp:', '');
    if (kind === 'ready') {
      ready = true; ver = room.ver; over = room.status === 'done';
      begin(); inbox.splice(0).forEach(post); return;
    }
    if (over || room.status !== 'play') return;
    if (kind === 'send' || kind === 'save') {
      goLive();
      const m = { t: kind === 'send' ? 'msg' : 'save', round, c: ++count, ...(kind === 'send' ? { to: d.to, data: d.data } : { state: d.state }) };
      if (!d.kurz) { queue.push(m); if (queue.length > 350) queue.shift(); } // kurz: Positionen und Ähnliches, nach einem Funkloch wertlos
      if (!behind) send(m);
      return;
    }
    let m = null;
    if (kind === 'move') { m = { t: 'move', round, ver, turn: d.turn, state: d.state }; ver++; }
    else if (kind === 'end') m = { t: 'end', round, state: d.state, winner: d.winner, ranking: d.ranking, reason: d.reason, ...(live && { live }) };
    else if (kind === 'resign') m = { t: 'resign', round };
    // Kommt kein Lebenszeichen zurück, wird neu verbunden und der Zug noch mal geschickt
    if (m) { outbox.push(m); send(m); if (ws?.readyState > 1) again(); else ping(4000); }
  });

  // Streifen über dem Spiel: nur sichtbar, wenn etwas los ist
  function say(text, soft, ...btns) {
    if (!note) { const n = panel?.querySelector('.lobby-note'); if (n) n.textContent = text; return; }
    note.replaceChildren(el('span', { textContent: text }), ...btns); note.hidden = !text;
  }
  function notice() {
    if (!room || !note) return;
    const others = room.players.filter((p, i) => i !== room.seat), away = others.filter(p => !p.on).map(p => p.name);
    if (room.status === 'done') {
      const mine = room.players[room.seat].again, want = others.filter(p => p.again).map(p => p.name);
      if (mine) return say(`Warte auf ${others.filter(p => !p.again).map(p => p.name).join(' und ')} …`);
      return say(want.length ? `${want.join(' und ')} will eine Revanche!` : 'Noch eine Runde?', false,
        el('button', { className: 'btn small gold', textContent: 'Revanche', onclick: () => send({ t: 'again', round }) }));
    }
    say(away.length ? `${away.join(' und ')} ist gerade weg. Der Spielstand bleibt.` : '');
  }

  // Gestartet oder zugemacht: Offene Einladungen gelten nicht mehr
  function recall() { if (friends().invited.some(i => i.code === code)) uninvite(code).catch(e => console.warn(e.message)); }

  // Fenster weg, sobald das Modul in der Konsole steckt
  function hideLobby() { root?.remove(); root = panel = cart = rows = null; }
  // now: ohne Übergang, weil gleich das nächste Fenster kommt
  function close(now) {
    if (room?.status === 'wait') { recall(); send({ t: 'leave' }); } // Platz wieder frei
    if (root && !now) { lower(root, panel); root = null; }
    stop(); hideLobby(); quiet();
    code = ''; room = frame = note = null; round = ver = tries = 0; ready = over = opened = false; outbox = [];
  }
  return { setup, together, join, close, attach, hideLobby, get code() { return code; }, get open() { return !!root || !!code; }, get playing() { return opened; } };
}
