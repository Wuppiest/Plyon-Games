// Soziales: Chat unter Freunden und Profile, Herausforderungen stehen in duels.js. Gehört zu friends.js, eine Datenbank für alles.
// Nachrichten sehen nur die beiden, die sich schreiben. Die Betreiber sehen nur, was jemand meldet.
import { join, userOfAccount } from './accounts.js';
import { Duels } from './duels.js';
import { DAY, LINK, MIN, clean, fail } from './util.js';

const PAGE = 40, KEEP = 500, FAVS = 4, LAST = 4; // so viele Nachrichten je Freundschaft bleiben stehen
export const PROFILE = ['account', 'about', 'favs', 'hide']; // für die Sicherung, Nachrichten sind bewusst nicht dabei
const list = v => { try { return JSON.parse(v || '[]'); } catch { return []; } };
const two = (x, y) => x < y ? [x, y] : [y, x]; // jede Freundschaft hat eine Reihenfolge, a ist die kleinere Nummer

export class Social {
  constructor(friends) {
    this.f = friends; this.s = friends.s; this.sql = friends.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER, b INTEGER, sender INTEGER, text TEXT, at INTEGER, duel INTEGER, res INTEGER);
      CREATE INDEX IF NOT EXISTS chat_pair ON chat (a, b, id);
      CREATE TABLE IF NOT EXISTS chatread (me INTEGER, other INTEGER, upto INTEGER, PRIMARY KEY (me, other)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS chatreports (id INTEGER PRIMARY KEY AUTOINCREMENT, message INTEGER, giver INTEGER, account INTEGER, text TEXT, before TEXT, at INTEGER, UNIQUE (giver, message));
      CREATE TABLE IF NOT EXISTS profiles (account INTEGER PRIMARY KEY, about TEXT DEFAULT '', favs TEXT DEFAULT '[]', last TEXT DEFAULT '[]', hide INTEGER DEFAULT 0);`);
    for (const c of ['duel', 'res']) try { this.sql.exec(`ALTER TABLE chat ADD COLUMN ${c} INTEGER`); } catch { /* gibt es schon */ }
    this.sql.exec('CREATE INDEX IF NOT EXISTS chat_duel ON chat (duel) WHERE duel IS NOT NULL');
    this.duels = new Duels(this);
  }
  one(...a) { return this.s.one(...a); }
  own(id) { return this.one('SELECT about, favs, last, hide FROM profiles WHERE account = ?', id) ?? { about: '', favs: '[]', last: '[]', hide: 0 }; }

  /* Was jemand spielt */
  hidden(id) { return !!this.own(id).hide; }
  played(id, game) {
    const last = [[game, Date.now()], ...list(this.own(id).last).filter(x => x[0] !== game)].slice(0, LAST);
    this.sql.exec('INSERT INTO profiles (account, last) VALUES (?, ?) ON CONFLICT DO UPDATE SET last = excluded.last', id, JSON.stringify(last));
  }
  was(id) { return list(this.own(id).last)[0] ?? null; }

  /* Chat. Für die Freundesliste: letzte Nachricht und wie viele noch ungelesen sind */
  brief(me, other) {
    const [a, b] = two(me, other), m = this.one('SELECT * FROM chat WHERE a = ? AND b = ? ORDER BY id DESC LIMIT 1', a, b);
    if (!m) return { chat: null, unread: 0 };
    const upto = this.one('SELECT upto FROM chatread WHERE me = ? AND other = ?', me, other)?.upto ?? 0;
    return { chat: { ...this.view(m, me), text: [...m.text.replace(/\n/g, ' ')].slice(0, 80).join('') },
      unread: m.id > upto ? this.one('SELECT COUNT(*) n FROM (SELECT 1 FROM chat WHERE a = ? AND b = ? AND id > ? AND sender <> ? LIMIT 99)', a, b, upto, me).n : 0 };
  }
  // duel: Karte zu einer Herausforderung, res: ihr Ergebnis
  view(m, me) { return { id: m.id, mine: m.sender === me, text: m.text, at: m.at, ...(m.duel && { duel: this.duels.view(m.duel, me), ...(m.res && { res: true }) }) }; }
  // Nachricht speichern und beiden schicken. sender 0: kommt von der Seite
  post(x, y, sender, text, duel = null, res = null) {
    const [a, b] = two(x, y), m = this.one('INSERT INTO chat (a, b, sender, text, at, duel, res) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *', a, b, sender, text, Date.now(), duel, res), gid = id => this.one('SELECT gid FROM accounts WHERE id = ?', id)?.gid;
    if (m.id % 25 === 0) this.sql.exec('DELETE FROM chat WHERE a = ? AND b = ? AND id <= (SELECT id FROM chat WHERE a = ? AND b = ? ORDER BY id DESC LIMIT 1 OFFSET ?)', a, b, a, b, KEEP);
    for (const [me, other] of [[y, x], [x, y]]) {
      this.f.tell([me], { t: 'msg', gid: gid(other), m: this.view(m, me) });
      if (me !== sender) this.f.bell.tell(me, duel ? 'duel' : 'msg', games => ({ title: this.one('SELECT nick FROM accounts WHERE id = ?', other)?.nick ?? 'Plyon Games', body: duel ? this.duels.line(duel, me, res, games) : text, tag: `chat-${gid(other)}`, hash: `#soziales=${gid(other)}` }));
    }
    return m;
  }
  read(me, other, upto) {
    if (!Number.isInteger(upto) || upto < 1) return;
    const [a, b] = two(me.id, other.id), top = this.one('SELECT MAX(id) m FROM chat WHERE a = ? AND b = ?', a, b).m ?? 0;
    this.sql.exec('INSERT INTO chatread VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET upto = MAX(upto, excluded.upto)', me.id, other.id, Math.min(upto, top));
    this.f.tell([me.id], { t: 'read', gid: other.gid, unread: this.brief(me.id, other.id).unread });
  }
  // Freundschaft vorbei: Der Chat verschwindet mit
  end(x, y) {
    this.sql.exec('DELETE FROM chat WHERE a = ? AND b = ?', ...two(x, y));
    this.duels.end(x, y);
    this.sql.exec('DELETE FROM chatread WHERE (me = ? AND other = ?) OR (me = ? AND other = ?)', x, y, y, x);
  }
  drop(id) {
    this.duels.drop(id);
    this.sql.exec('DELETE FROM chat WHERE a = ? OR b = ?', id, id); this.sql.exec('DELETE FROM chatread WHERE me = ? OR other = ?', id, id);
    this.sql.exec('DELETE FROM chatreports WHERE giver = ? OR account = ?', id, id); this.sql.exec('DELETE FROM profiles WHERE account = ?', id);
  }

  friend(me, v) {
    const other = this.one('SELECT id, gid, nick, at FROM accounts WHERE gid = ?', String(v ?? ''));
    if (!other || !this.f.pair(me.id, other.id)?.ok) fail(403, 'Das geht nur unter Freunden');
    return other;
  }
  async route(method, path, body, query, me) {
    const { s } = this;
    if (path === 'profile') {
      if (method === 'PUT') { await this.edit(me, body); return this.profile(me, me); }
      if (method === 'GET') { s.limit(`pg:${me.id}`, 200, 10 * MIN); return this.profile(!query.gid || query.gid === me.gid ? me : this.friend(me, query.gid), me); }
    }
    if (path === 'chat' && method === 'GET') {
      const other = this.friend(me, query.gid), rows = this.sql.exec('SELECT * FROM chat WHERE a = ? AND b = ? AND id < ? ORDER BY id DESC LIMIT ?', ...two(me.id, other.id), Number(query.before) || Number.MAX_SAFE_INTEGER, PAGE + 1).toArray();
      return { list: rows.slice(0, PAGE).reverse().map(m => this.view(m, me.id)), more: rows.length > PAGE };
    }
    if (path === 'chat' && method === 'POST') {
      const other = this.friend(me, body.gid), text = clean(body.text, true);
      if (!text || [...text].length > 500) fail(400, 'Bitte 1 bis 500 Zeichen schreiben');
      if (LINK.test(text)) fail(400, 'Links sind hier nicht erlaubt');
      s.limit(`cm:${me.id}`, 40, MIN); s.limit('chat', 12_000, DAY);
      return this.view(this.post(me.id, other.id, me.id, text), me.id);
    }
    if (/^duel(\/|$)/.test(path)) return this.duels.route(method, path, body, me);
    const id = Number(path.match(/^chat\/(\d{1,15})(?:\/report)?$/)?.[1]), m = id && this.one('SELECT * FROM chat WHERE id = ? AND (a = ? OR b = ?)', id, me.id, me.id);
    if (!m) fail(404, 'Diese Nachricht gibt es nicht mehr');
    const other = m.a === me.id ? m.b : m.a;
    if (method === 'DELETE' && !path.endsWith('report')) {
      if (m.sender !== me.id) fail(403, 'Löschen kannst du nur deine eigenen Nachrichten');
      if (m.duel && !m.res) this.sql.exec('DELETE FROM duels WHERE id = ? AND won = 0', m.duel); // zurückgezogen
      this.sql.exec('DELETE FROM chat WHERE id = ?', id); this.f.push([me.id, other], null, { gone: id });
      return { ok: true };
    }
    if (method === 'POST' && path.endsWith('report')) { // Mit der Nachricht gehen die zehn davor mit, sonst versteht man sie nicht
      if (m.sender === me.id) fail(400, 'Das ist deine eigene Nachricht');
      if (m.duel) fail(400, 'Herausforderungen kann man nicht melden');
      s.limit(`cr:${me.id}`, 10, 60 * MIN); s.limit('chatmeldungen', 200, DAY);
      const before = this.sql.exec('SELECT sender, text, at FROM chat WHERE a = ? AND b = ? AND id < ? AND duel IS NULL ORDER BY id DESC LIMIT 10', m.a, m.b, id).toArray().reverse();
      this.sql.exec('INSERT OR IGNORE INTO chatreports (message, giver, account, text, before, at) VALUES (?, ?, ?, ?, ?, ?)', id, me.id, m.sender, m.text, JSON.stringify(before.map(x => [x.sender === m.sender ? 1 : 0, x.text, x.at])), Date.now());
      return { ok: true };
    }
    fail(404, 'Nicht gefunden');
  }

  /* Profile: sehen Freunde und man selbst. Nie echter Name oder E-Mail. */
  profile(who, me) {
    const p = this.own(who.id), user = userOfAccount(who.id), best = [];
    for (const s of this.sql.exec('SELECT game, mode, pts, at FROM scores WHERE user = ? ORDER BY at DESC LIMIT 40', user).toArray())
      best.push({ game: s.game, mode: s.mode, score: Math.abs(s.pts), at: s.at, rank: 1 + this.one(`SELECT COUNT(*) n FROM scores s ${join('s')} WHERE s.game = ? AND s.mode = ? AND COALESCE(a.ban, 0) <= ${Date.now()} AND (s.pts > ? OR (s.pts = ? AND s.at < ?))`, s.game, s.mode, s.pts, s.pts, s.at).n });
    return { gid: who.gid, nick: who.nick, since: who.at, about: p.about, favs: list(p.favs), last: list(p.last), best: best.sort((x, y) => x.rank - y.rank || y.at - x.at).slice(0, 6), wins: this.s.daily.wins(who.id), ...(who.id === me.id && { hide: !!p.hide }) };
  }
  async edit(me, body) {
    this.s.limit(`pe:${me.id}`, 60, 60 * MIN);
    const p = this.own(me.id);
    if ('about' in body) {
      p.about = clean(body.about, false).replace(/\s+/g, ' ');
      if ([...p.about].length > 160) fail(400, 'Höchstens 160 Zeichen');
      if (LINK.test(p.about)) fail(400, 'Links sind hier nicht erlaubt');
    }
    if ('favs' in body) {
      if (!Array.isArray(body.favs) || body.favs.length > FAVS) fail(400, `Höchstens ${FAVS} Lieblingsspiele`);
      for (const g of body.favs) await this.s.known(g);
      p.favs = JSON.stringify([...new Set(body.favs)]);
    }
    if ('hide' in body) { p.hide = body.hide ? 1 : 0; if (p.hide) p.last = '[]'; }
    else Object.assign(p, { hide: this.own(me.id).hide }); // während known() kann sich das geändert haben
    if (!p.hide) p.last = this.own(me.id).last;
    this.sql.exec('INSERT OR REPLACE INTO profiles (account, about, favs, last, hide) VALUES (?, ?, ?, ?, ?)', me.id, p.about, p.favs, p.last, p.hide);
    if ('hide' in body) this.f.hide(me.id, !!p.hide);
  }

  /* Verwaltung: gemeldete Nachrichten */
  reports() {
    return this.sql.exec(`SELECT r.id, r.account, r.text, r.before, r.at, a.nick, a.gid, g.nick AS giver FROM chatreports r JOIN accounts a ON a.id = r.account JOIN accounts g ON g.id = r.giver ORDER BY r.id DESC LIMIT 200`).toArray()
      .map(r => ({ ...r, before: list(r.before).map(([his, text, at]) => ({ nick: his ? r.nick : r.giver, text, at })) }));
  }
  done(id) { this.sql.exec('DELETE FROM chatreports WHERE id = ?', id); }
}
