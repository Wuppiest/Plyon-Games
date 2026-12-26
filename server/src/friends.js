// Freunde: Anfragen über die Plyon ID, wer gerade online ist und was er spielt, Einladungen in Räume. Chat und Profile stehen in social.js, Benachrichtigungen aufs Handy in push.js. Gehört zum Store, eine Datenbank für alles.
// Jede offene Seite hält eine Verbindung. Der Server schickt darüber immer den ganzen Stand, sobald sich für jemanden etwas ändert.
import { userOfAccount } from './accounts.js';
import { Push } from './push.js';
import { Social } from './social.js';
import { CODE, DAY, MIN, fail } from './util.js';

const FRESH = 100_000; // so alt darf das letzte Lebenszeichen sein, Seiten im Hintergrund melden sich nur jede Minute
const VALID = 15 * MIN, MOST = 200, OPEN = 30;
const GID = /^\d{4}-\d{4}$/;

export class Friends {
  constructor(store) {
    this.s = store; this.sql = store.sql; this.ctx = store.ctx; this.speed = new Map(); this.want = new WeakMap();
    // a hat b gefragt, ok = 1: angenommen. Jedes Paar steht nur einmal da.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS friends (a INTEGER, b INTEGER, ok INTEGER DEFAULT 0, at INTEGER, PRIMARY KEY (a, b)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS friends_b ON friends (b);
      CREATE TABLE IF NOT EXISTS invites (room TEXT, guest INTEGER, giver INTEGER, game TEXT, at INTEGER, PRIMARY KEY (room, guest)) WITHOUT ROWID;`);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // weckt den Server nicht auf
    this.bell = new Push(this); this.social = new Social(this);
  }
  one(...a) { return this.s.one(...a); }
  pair(x, y) { return this.one('SELECT a, b, ok FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', x, y, y, x); }
  circle(id) { return this.sql.exec('SELECT CASE WHEN a = ? THEN b ELSE a END AS id FROM friends WHERE ok = 1 AND (a = ? OR b = ?)', id, id, id).toArray().map(r => r.id); }

  // Ich und meine Freunde als JSON, so wie sie in den Bestenlisten stehen (acc:<id>). '' ohne Account
  users(user) { const id = Number(user?.match(/^acc:(\d+)$/)?.[1]); return id ? JSON.stringify([id, ...this.circle(id)].map(userOfAccount)) : ''; }

  /* Verbindungen. except: geht gerade zu. Ergebnis: Account -> Spiel, das er gerade spielt, sonst '' */
  present(except) {
    const on = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const { id, at, play } = ws.deserializeAttachment() ?? {};
      if (id && ws !== except && ws.readyState === 1 && this.fresh(ws, at)) on.set(id, play || on.get(id) || '');
    }
    return on;
  }
  // Hat er die Seite gerade vor sich? Der Browser sagt Bescheid, wenn sie im Hintergrund ist oder lange nichts passiert (freunde.js)
  looks(id) {
    return this.ctx.getWebSockets().some(ws => { const a = ws.deserializeAttachment(); return a?.id === id && !a.away && ws.readyState === 1 && this.fresh(ws, a.at); });
  }
  fresh(ws, at) { return Date.now() - Math.max(at, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0) < FRESH; }
  // Kleine Nachricht an alle offenen Seiten dieser Accounts
  tell(ids, m) {
    const want = new Set(ids), text = JSON.stringify(m);
    for (const ws of this.ctx.getWebSockets()) if (want.has(ws.deserializeAttachment()?.id)) try { ws.send(text); } catch { /* schon zu */ }
  }
  // Der ganze Stand. more: was noch dabei stehen soll
  push(ids, except, more) {
    const want = new Set(ids), on = this.present(except), texts = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const { id } = ws.deserializeAttachment() ?? {};
      if (!want.has(id) || ws === except) continue;
      if (!texts.has(id)) texts.set(id, JSON.stringify({ t: 'state', ...this.state(id, on), ...more }));
      try { ws.send(texts.get(id)); } catch { /* schon zu */ }
    }
  }
  state(id, on = this.present()) {
    // pic ist nur ein Stück aus dem Bild. Wer es kennt, bekommt das ganze (api/pic), Raten geht nicht.
    const who = r => ({ gid: r.gid, nick: r.nick, pic: r.pic ?? '' }), cols = 'a.id, a.gid, a.nick, (SELECT substr(data, length(data) / 2, 24) FROM pics WHERE account = a.id) AS pic';
    const list = this.sql.exec(`SELECT ${cols}, f.a AS asker, f.ok, f.at FROM friends f JOIN accounts a ON a.id = CASE WHEN f.a = ? THEN f.b ELSE f.a END WHERE f.a = ? OR f.b = ? ORDER BY a.nickkey`, id, id, id).toArray();
    const inv = (mine, other) => this.sql.exec(`SELECT ${cols}, i.room, i.game, i.at FROM invites i JOIN accounts a ON a.id = i.${other} WHERE i.${mine} = ? AND i.at > ? ORDER BY i.at DESC`, id, Date.now() - VALID).toArray();
    return {
      friends: list.filter(r => r.ok).map(r => ({ ...who(r), on: on.has(r.id), play: on.get(r.id) ?? '', was: this.social.was(r.id), ...this.social.brief(id, r.id) })),
      asks: list.filter(r => !r.ok && r.asker !== id).map(who), asked: list.filter(r => !r.ok && r.asker === id).map(r => ({ gid: r.gid, nick: r.nick })),
      invites: inv('guest', 'giver').map(r => ({ ...who(r), code: r.room, game: r.game, at: r.at })), invited: inv('giver', 'guest').map(r => ({ gid: r.gid, code: r.room })), duels: this.social.duels.open(id),
    };
  }
  accept() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server); server.serializeAttachment({ at: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }
  async message(ws, raw) {
    const now = Date.now(), sp = this.speed.get(ws);
    if (!sp || now - sp.at > 10_000) this.speed.set(ws, { at: now, n: 1 }); else if (++sp.n > 20) return this.shut(ws);
    let m; try { m = JSON.parse(String(raw).slice(0, 500)); } catch { return; }
    if (m?.t === 'hi') {
      const a = await this.s.accounts.who(String(m.token));
      if (!a) return this.shut(ws);
      const before = this.present(ws).has(a.id);
      ws.serializeAttachment({ id: a.id, gid: a.gid, at: now, ...(m.away && { away: 1 }) });
      this.push(before ? [a.id] : [a.id, ...this.circle(a.id)]);
      if (m.play) await this.play(ws, m.play);
    } else if (m?.t === 'play') await this.play(ws, m.game);
    else if (m?.t === 'away') { const a = ws.deserializeAttachment(); if (a?.id) ws.serializeAttachment({ ...a, away: m.on ? 1 : 0 }); }
    else if (m?.t === 'read') {
      const { id } = ws.deserializeAttachment() ?? {}, other = id && this.one('SELECT id, gid FROM accounts WHERE gid = ?', String(m.gid));
      if (other && this.pair(id, other.id)?.ok) this.social.read({ id }, other, m.id);
    } else if (m?.t === 'state') {
      const { id } = ws.deserializeAttachment() ?? {};
      if (id) try { ws.send(JSON.stringify({ t: 'state', ...this.state(id) })); } catch { /* schon zu */ }
    }
  }
  // Das Spiel im Browser geht auf oder zu. Freunde bekommen nur diese Änderung, nicht den ganzen Stand.
  async play(ws, game) {
    game = typeof game === 'string' ? game : ''; this.want.set(ws, game);
    if (game) game = await this.s.known(game).then(() => game, () => '');
    const a = ws.deserializeAttachment();
    if (!a?.id || game && this.want.get(ws) !== game) return; // inzwischen läuft etwas anderes
    const old = this.present().get(a.id) ?? '';
    if (game && this.social.hidden(a.id)) game = '';
    ws.serializeAttachment({ ...a, play: game });
    if (game) this.social.played(a.id, game);
    this.news(a.id, a.gid, old);
  }
  news(id, gid, old, except) {
    const play = this.present(except).get(id) ?? '';
    if (play !== old) this.tell(this.circle(id), { t: 'play', gid, play, was: this.social.was(id) });
  }
  // „Freunde sehen, was ich spiele“ aus oder wieder an. An gilt ab dem nächsten Spiel.
  hide(id, on) {
    if (on) for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.id === id) ws.serializeAttachment({ ...a, play: '' }); }
    this.push(this.circle(id));
  }
  shut(ws) { try { ws.send('{"t":"out"}'); ws.close(4001, 'bye'); } catch { /* schon zu */ } }
  gone(ws) {
    this.speed.delete(ws);
    const { id, gid, play } = ws.deserializeAttachment() ?? {};
    if (!id) return;
    if (!this.present(ws).has(id)) this.push(this.circle(id), ws);
    else if (play) this.news(id, gid, play, ws); // in einem anderen Fenster noch da
  }
  // Gesperrt oder überall abgemeldet: Die offenen Seiten merken es sofort
  out(id) { for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment()?.id === id) this.shut(ws); }
  drop(id) {
    const old = this.sql.exec('SELECT a, b FROM friends WHERE a = ? OR b = ?', id, id).toArray().flatMap(r => [r.a, r.b]).filter(x => x !== id);
    this.sql.exec('DELETE FROM friends WHERE a = ? OR b = ?', id, id); this.sql.exec('DELETE FROM invites WHERE guest = ? OR giver = ?', id, id); this.social.drop(id); this.bell.drop(id);
    this.out(id); return old;
  }
  // Jede Stunde: alte Einladungen weg und Verbindungen, die sich nie angemeldet haben
  tidy() {
    this.sql.exec('DELETE FROM invites WHERE at <= ?', Date.now() - VALID); this.social.duels.tidy(); this.bell.tidy();
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (!a?.id && Date.now() - (a?.at ?? 0) > MIN) this.shut(ws); }
  }

  async route(method, path, body, me, query = {}) {
    const { s } = this, tell = other => { this.push([me.id, other]); return this.state(me.id); };
    if (method === 'GET' && !path) return this.state(me.id);
    if (/^(profile|chat|duel)(\/|$)/.test(path)) return this.social.route(method, path, body, query, me);
    if (/^push(\/|$)/.test(path)) return this.bell.route(method, path, body, me);
    if (method === 'POST' && path === 'uninvite') { // Gast sagt ab, oder der Host startet oder macht den Raum zu
      const rows = this.sql.exec('DELETE FROM invites WHERE room = ? AND (guest = ? OR giver = ?) RETURNING guest, giver', String(body.code), me.id, me.id).toArray();
      if (rows.length) this.push(rows.flatMap(r => [r.guest, r.giver]));
      return this.state(me.id);
    }
    const digits = String((method === 'DELETE' ? path : body.gid) ?? '').replace(/\D/g, ''), gid = `${digits.slice(0, 4)}-${digits.slice(4)}`;
    if (method === 'POST' && !path) s.limit(`fa:${me.id}`, 40, 60 * MIN); // sonst könnte man alle IDs durchprobieren
    if (!GID.test(gid)) fail(400, 'Eine Plyon ID hat 8 Ziffern, zum Beispiel 1234-5678');
    const other = this.one('SELECT id, nick, ban FROM accounts WHERE gid = ?', gid);
    if (!other) fail(404, 'Diese Plyon ID gibt es nicht');
    const p = this.pair(me.id, other.id), yes = () => this.sql.exec('UPDATE friends SET ok = 1, at = ? WHERE a = ? AND b = ?', Date.now(), p.a, p.b);
    if (method === 'DELETE') { // Freund entfernen, Anfrage ablehnen oder zurückziehen
      this.sql.exec('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', me.id, other.id, other.id, me.id);
      this.sql.exec('DELETE FROM invites WHERE (guest = ? AND giver = ?) OR (guest = ? AND giver = ?)', me.id, other.id, other.id, me.id);
      this.social.end(me.id, other.id);
      return tell(other.id);
    }
    if (method !== 'POST') fail(404, 'Nicht gefunden');
    const mate = () => this.bell.tell(other.id, 'ask', () => ({ title: me.nick, body: 'ist jetzt dein Freund', tag: `anfrage-${me.gid}`, hash: `#soziales=${me.gid}` }));
    if (!path) {
      if (other.id === me.id) fail(400, 'Das ist deine eigene Plyon ID');
      if (p?.ok) fail(409, `${other.nick} ist schon dein Freund`);
      if (p?.a === me.id) fail(409, `Du hast ${other.nick} schon gefragt`);
      const n = (q, id) => this.one(`SELECT COUNT(*) n FROM friends WHERE ${q}`, ...Array(q.split('?').length - 1).fill(id)).n;
      if (n('ok = 1 AND (a = ? OR b = ?)', me.id) >= MOST || n('ok = 0 AND a = ?', me.id) >= OPEN) fail(409, 'Mehr Freunde oder offene Anfragen gehen gerade nicht');
      if (p) { yes(); mate(); } // beide haben gefragt
      else {
        if (n('ok = 0 AND b = ?', other.id) >= 100) fail(409, `${other.nick} hat gerade zu viele offene Anfragen`);
        s.limit(`fb:${me.id}:${other.id}`, 3, DAY); // wer ablehnt, soll nicht dauernd wieder gefragt werden
        this.sql.exec('INSERT INTO friends VALUES (?, ?, 0, ?)', me.id, other.id, Date.now());
        this.bell.tell(other.id, 'ask', () => ({ title: me.nick, body: 'möchte dein Freund sein', tag: `anfrage-${me.gid}`, hash: '#anfragen' }));
      }
      return tell(other.id);
    }
    if (path === 'accept') {
      if (!p || p.ok || p.a === me.id) fail(404, 'Diese Anfrage gibt es nicht mehr');
      yes(); mate(); return tell(other.id);
    }
    if (path === 'invite') {
      if (!p?.ok) fail(403, 'Einladen kannst du nur Freunde');
      if (!CODE.test(body.code)) fail(404, 'Diesen Raum gibt es nicht mehr');
      s.limit(`fi:${me.id}`, 60, 10 * MIN);
      const room = await s.env.ROOM.get(s.env.ROOM.idFromName(body.code), { locationHint: 'weur' }).info(body.key);
      if (!room) fail(404, 'Diesen Raum gibt es nicht mehr');
      if (!room.host) fail(403, 'Einladen kann nur der Host');
      if (room.full) fail(409, 'Der Raum ist schon voll');
      this.sql.exec('INSERT OR REPLACE INTO invites VALUES (?, ?, ?, ?, ?)', body.code, other.id, me.id, room.game, Date.now());
      this.bell.tell(other.id, 'room', games => ({ title: me.nick, body: `lädt dich ein: ${games.get(room.game)?.title ?? 'ein Spiel'}`, tag: `raum-${me.gid}`, hash: `#raum=${body.code}` }));
      return tell(other.id);
    }
    fail(404, 'Nicht gefunden');
  }
}
