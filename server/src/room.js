// Ein Raum = eine Partie unter Freunden. Der Server vergibt Plätze, merkt sich den letzten Spielstand und reicht Züge weiter.
// Die Regeln kennt nur das Spiel selbst, es prüft jeden ankommenden Zug.
import { DurableObject } from 'cloudflare:workers';
import { DAY, LINK, clean, userOf } from './util.js';

// Live-Spiele (Skizzo) schicken viele kleine Nachrichten statt ganzer Züge. Die letzten bleiben im Arbeitsspeicher, damit nach einem Funkloch nichts fehlt.
const LIVE = 8192, KEEP = 800, KEEP_SIZE = 2_000_000, QUIET = 12_000;
const MAX = 32_768, SOCKETS = 12, MOVES = 3000;
const int = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
// Einstellungen kommen vom Host und gehen an alle Spiele weiter: nur kurze, einfache Werte
function tidy(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const all = Object.entries(s);
  return all.length <= 12 && all.every(([k, v]) => /^[a-z]{1,20}$/.test(k) && (typeof v === 'boolean' || Number.isFinite(v) || typeof v === 'string' && /^[\p{L}\d ]{1,20}$/u.test(v))) ? Object.fromEntries(all) : null;
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.speed = new Map();
    this.newLog();
    // Antwortet auf Lebenszeichen, ohne den Raum aufzuwecken
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.r = await ctx.storage.get('room') ?? null; });
  }

  async create(code, game, n) {
    if (this.r) return false;
    this.r = { code, game, n, seats: Array(n).fill(null), status: 'wait', round: 0, out: [], ver: 0, turn: null, state: null, result: null, last: null, again: [], host: null, settings: {}, at: Date.now() };
    await this.ctx.storage.put('room', this.r);
    await this.ctx.storage.setAlarm(Date.now() + DAY);
    return true;
  }
  async info(token) {
    if (!this.r) return null;
    const user = await userOf(token), { code, game, n, seats } = this.r;
    return { code, game, n, players: seats.filter(Boolean).map(s => s.name), mine: !!user && seats.some(s => s?.user === user), full: seats.every(Boolean), host: !!user && seats[this.hostSeat()]?.user === user };
  }
  /* Live-Nachrichten: { i, from, to ('all' oder Platz), data, at }. heard: wann zuletzt etwas von einem Platz kam, seen: seine letzte Nummer */
  newLog() { this.log = { id: Math.random().toString(36).slice(2), n: 0, size: 0, list: [], seen: {}, heard: {} }; }
  pass(from, to, body) {
    const L = this.log, text = JSON.stringify(body), e = { i: ++L.n, from, to, text, at: Date.now() };
    L.list.push(e); L.size += text.length;
    while (L.list.length > KEEP || L.size > KEEP_SIZE) L.size -= L.list.shift().text.length;
    for (const ws of this.ctx.getWebSockets()) this.hand(ws, e);
  }
  hand(ws, e, late = 0) {
    const seat = this.seatOf(ws);
    if (seat < 0 || seat === e.from || e.to !== 'all' && e.to !== seat) return;
    try { ws.send(`{"t":"msg","e":"${this.log.id}","i":${e.i},"from":${e.from},"late":${late},${e.text.slice(1)}`); } catch { /* schon zu */ }
  }
  // got: [Kennung, letzte Nummer], die dieser Browser schon hat. Fehlt etwas davon, holt sich das Spiel den Stand neu
  replay(ws, got) {
    const L = this.log, [id, i] = got;
    if (id !== L.id || !int(i, L.n + 1) || i < L.n - L.list.length) return ws.send(JSON.stringify({ t: 'gap', log: [L.id, L.n] }));
    for (const e of L.list) if (e.i > i) this.hand(ws, e, Date.now() - e.at);
  }
  // 24 Stunden nach dem letzten Zug ist der Raum samt Namen weg
  async alarm() {
    const left = this.r ? this.r.at + DAY - Date.now() : 0;
    if (left > 1000) return this.ctx.storage.setAlarm(Date.now() + left);
    for (const ws of this.ctx.getWebSockets()) this.kick(ws, 4004, 'Der Raum ist abgelaufen.');
    this.r = null;
    await this.ctx.storage.deleteAll();
  }

  async fetch() {
    if (this.ctx.getWebSockets().length >= SOCKETS) return new Response(null, { status: 429 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (!this.r) this.kick(server, 4004, 'Diesen Raum gibt es nicht oder nicht mehr.');
    return new Response(null, { status: 101, webSocket: client });
  }
  kick(ws, code, text) { try { ws.send(JSON.stringify({ t: 'bye', text })); ws.close(code, 'bye'); } catch { /* schon zu */ } }
  seatOf(ws) { return ws.deserializeAttachment()?.seat ?? -1; }
  online(except) {
    const on = new Set();
    for (const ws of this.ctx.getWebSockets()) if (ws !== except && ws.readyState === 1) on.add(this.seatOf(ws));
    return on;
  }
  // Wer den Raum aufgemacht hat. Ist er wieder gegangen, übernimmt der Nächste
  hostSeat() { const s = this.r.seats, i = s.findIndex(x => x && x.user === this.r.host); return i < 0 ? s.findIndex(Boolean) : i; }
  // Alle bekommen immer den ganzen Stand, so kann nach einem Funkloch nichts fehlen
  tell(except) {
    const r = this.r, on = this.online(except);
    const body = { t: 'room', code: r.code, game: r.game, n: r.n, status: r.status, round: r.round, ver: r.ver, turn: r.turn, state: r.state, result: r.result, host: this.hostSeat(), lead: r.lead ?? 0, log: [this.log.id, this.log.n], settings: r.settings ?? {},
      players: r.seats.map((s, i) => s && { name: s.name, on: on.has(i), again: r.again.includes(i) }),
      ...(r.out.length && { out: r.seats.map((_, i) => r.out.includes(i)), resigned: r.out }) };
    for (const ws of this.ctx.getWebSockets()) {
      const seat = this.seatOf(ws);
      if (ws !== except && seat >= 0) try { ws.send(JSON.stringify({ ...body, seat })); } catch { /* schon zu */ }
    }
  }
  async save() { this.r.at = Date.now(); await this.ctx.storage.put('room', this.r); }
  // Platz 1 beginnt immer, weil viele Spiele dort das Brett auslegen. Damit jeder mal anfängt, rücken alle pro Runde weiter.
  start() {
    const r = this.r, first = r.settings?.beginnt;
    const by = r.round ? 1 : first === 'Host' ? this.hostSeat() : first === 'Gast' ? (this.hostSeat() + 1) % r.n : Math.random() * r.n | 0;
    r.seats = r.seats.map((_, i) => r.seats[(i + by) % r.n]);
    for (const ws of this.ctx.getWebSockets()) { const s = this.seatOf(ws); if (s >= 0) ws.serializeAttachment({ seat: (s - by + r.n) % r.n }); }
    Object.assign(r, { status: 'play', round: r.round + 1, ver: 0, turn: 0, state: null, result: null, last: null, again: [], out: [], lead: this.hostSeat() });
    this.newLog();
  }
  next(seat) { const r = this.r; for (let k = 0; k < r.n; k++) { const s = (seat + k) % r.n; if (!r.out.includes(s)) return s; } return seat; }
  finish(result) { Object.assign(this.r, { status: 'done', turn: null, result }); }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX) return this.kick(ws, 4009, 'Diese Nachricht war zu groß.');
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const now = Date.now(), sp = this.speed.get(ws), cost = m.t === 'msg' ? .1 : 1;
    if (!sp || now - sp.at > 10_000) this.speed.set(ws, { at: now, n: cost });
    else if ((sp.n += cost) > 40) return this.kick(ws, 4008, 'Das war gerade etwas viel.');
    if (!this.r) return this.kick(ws, 4004, 'Diesen Raum gibt es nicht oder nicht mehr.');
    if (m.t === 'join') return this.join(ws, m);
    const seat = this.seatOf(ws), r = this.r;
    if (seat < 0 || !r.seats[seat]) return;

    if (m.t === 'leave') {
      if (r.status !== 'wait') return;
      r.seats[seat] = null; ws.serializeAttachment(null);
      await this.save(); return this.tell();
    }
    // Nur der Host stellt ein und startet, und erst, wenn alle wirklich da sind
    if (m.t === 'set' || m.t === 'start') {
      if (r.status !== 'wait' || seat !== this.hostSeat()) return;
      r.settings = tidy(m.settings) ?? r.settings ?? {};
      if (m.t === 'start') { const on = this.online(); if (r.seats.every((s, i) => s && on.has(i))) this.start(); }
      await this.save(); return this.tell();
    }
    if (m.t === 'again') {
      if (r.status !== 'done' || m.round !== r.round || r.again.includes(seat)) return;
      r.again.push(seat);
      if (r.again.length === r.n) this.start();
      await this.save(); return this.tell();
    }
    if (m.round !== r.round) return;
    // Live-Spiele: weiterreichen (msg), Stand für Neuladen merken (save), Lebenszeichen (beat), Leitung übernehmen (lead)
    const L = this.log;
    if (m.t === 'beat') { L.heard[seat] = now; if (seat === r.lead) for (const o of this.ctx.getWebSockets()) if (o !== ws) try { o.send('{"t":"beat"}'); } catch { /* schon zu */ } return; }
    if (m.t === 'msg' || m.t === 'save') {
      if (!Number.isFinite(m.c)) return;
      L.heard[seat] = now;
      ws.send(JSON.stringify({ t: 'ok', c: m.c }));
      if (r.status !== 'play' || m.c <= (L.seen[seat] ?? 0) || raw.includes('<')) return;
      L.seen[seat] = m.c;
      if (m.t === 'msg') { if (raw.length <= LIVE && m.data && typeof m.data === 'object' && (m.to === 'all' || int(m.to, r.n))) this.pass(seat, m.to, { data: m.data }); }
      else if (seat === r.lead && m.state && typeof m.state === 'object') { r.state = m.state; await this.save(); }
      return;
    }
    // Ein Browser leitet das Spiel. Schweigt er zu lange (Handy gesperrt), macht ein anderer weiter
    if (m.t === 'lead') {
      if (r.status !== 'play' || m.was !== r.lead || seat === r.lead || now - (L.heard[r.lead] ?? 0) < QUIET) return;
      r.lead = seat; L.heard[seat] = now;
      this.pass(-1, 'all', { lead: seat });
      return this.save();
    }
    if (m.t === 'move') {
      if (m.ver < r.ver && r.last === seat) return this.tell(); // kam schon an, nur die Antwort ging verloren
      const ok = r.status === 'play' && r.turn === seat && m.ver === r.ver && r.ver < MOVES && int(m.turn, r.n) && m.state && typeof m.state === 'object' && !raw.includes('<');
      if (!ok) { ws.send(JSON.stringify({ t: 'no', text: 'Der Zug wurde nicht angenommen.' })); return this.tell(); }
      Object.assign(r, { state: m.state, turn: this.next(m.turn), ver: r.ver + 1, last: seat });
      await this.save(); return this.tell();
    }
    if (m.t === 'end' && r.status === 'play' && (m.live ? seat === r.lead : r.last === seat || r.turn === seat)) {
      // Manche Spiele melden den letzten Zug nur mit dem Ende
      if (m.state && typeof m.state === 'object' && !raw.includes('<')) { r.state = m.state; r.ver++; }
      this.finish({ winner: int(m.winner, r.n) ? m.winner : null, ranking: Array.isArray(m.ranking) ? m.ranking.filter(i => int(i, r.n)).slice(0, r.n) : [], reason: clean(m.reason, false).replace(/[<>&"']/g, '').slice(0, 120) });
      await this.save(); return this.tell();
    }
    if (m.t === 'resign' && r.status === 'play' && !r.out.includes(seat)) {
      r.out.push(seat);
      const left = [...Array(r.n).keys()].filter(i => !r.out.includes(i)), reason = `${r.seats[seat].name} hat aufgegeben`;
      // Zu dritt und zu viert spielen die anderen weiter, außer es lag noch kein Brett
      if (left.length < 2 || !r.state) this.finish({ winner: left.length === 1 ? left[0] : null, ranking: [...left, ...r.out.toReversed()], reason });
      else {
        if (Array.isArray(r.state.out) && r.state.out.length === r.n) r.state.out[seat] = typeof r.state.out[seat] === 'number' ? 1 : true;
        r.ver++; r.last = null; r.turn = this.next(r.turn);
      }
      await this.save(); return this.tell();
    }
  }

  async join(ws, m) {
    const user = await userOf(m.key), r = this.r;
    if (!user) return this.kick(ws, 4001, 'Dein Browser hat keinen Schlüssel geschickt.');
    let seat = r.seats.findIndex(s => s?.user === user);
    if (seat < 0) {
      // Namen landen auch in den Spielen, deshalb keine Zeichen, aus denen HTML werden könnte
      const name = clean(m.name, false).replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim();
      if (!name || [...name].length > 20 || LINK.test(name)) return this.kick(ws, 4000, 'Bitte einen Spitznamen mit höchstens 20 Zeichen, ohne Links.');
      seat = r.seats.indexOf(null);
      if (seat < 0) return this.kick(ws, 4003, 'Der Raum ist schon voll.');
      if (!r.seats.some(Boolean)) r.host = user;
      r.seats[seat] = { user, name };
      await this.save();
    }
    for (const other of this.ctx.getWebSockets()) if (other !== ws && this.seatOf(other) === seat) { other.serializeAttachment(null); this.kick(other, 4002, 'Du spielst gerade in einem anderen Tab weiter.'); }
    ws.serializeAttachment({ seat });
    this.tell();
    if (r.status === 'play') { if (Array.isArray(m.got) && m.round === r.round) this.replay(ws, m.got); else delete this.log.seen[seat]; }
  }
  // Ohne Antwort hält der Browser die Verbindung noch lange für halb offen
  webSocketClose(ws) { try { ws.close(1000); } catch { /* schon zu */ } this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { this.speed.delete(ws); if (this.r && this.seatOf(ws) >= 0) this.tell(ws); }
}
