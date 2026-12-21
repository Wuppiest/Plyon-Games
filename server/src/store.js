import { DurableObject } from 'cloudflare:workers';

const MIN = 60_000, DAY = 1440 * MIN, PAGE = 30, HIDE_AT = 3; // so viele Meldungen blenden einen Kommentar aus
const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };
async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// Steuerzeichen und unsichtbare Zeichen raus, Leerraum zusammenfassen
const clean = (v, lines) => {
  if (typeof v !== 'string') return '';
  const s = v.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\p{Cc}\p{Zl}\p{Zp}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, c => c === '\n' && lines ? c : c === '\n' || c === '\t' ? ' ' : '');
  return s.replace(/\p{M}{4,}/gu, '').replace(/\n{3,}/g, '\n\n').trim();
};
const LINK = /https?:|www\.|\b[\w-]+\.(com|de|net|org|io|ru|gg|xyz|info|shop|link|me|tv|to)\b/i;

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql; this.ids = null; this.idsAt = 0;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS ratings (game TEXT, user TEXT, stars INTEGER, at INTEGER, PRIMARY KEY (game, user)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS totals (game TEXT PRIMARY KEY, sum INTEGER, n INTEGER) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, user TEXT, name TEXT, text TEXT, at INTEGER, hidden INTEGER DEFAULT 0, checked INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS by_game ON comments (game, id);
      CREATE TABLE IF NOT EXISTS reports (comment INTEGER, who TEXT, PRIMARY KEY (comment, who)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, n INTEGER, until INTEGER) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID;`);
    this.sql.exec("INSERT OR IGNORE INTO meta VALUES ('salt', ?)", crypto.randomUUID() + crypto.randomUUID());
    this.salt = this.one("SELECT v FROM meta WHERE k = 'salt'").v;
  }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }

  async handle(r) {
    try { return [200, await this.route(r)]; }
    catch (e) { if (e.status) return [e.status, { error: e.message }]; throw e; }
  }

  async route({ method, path, query, body, token, ip }) {
    const who = (await sha(this.salt + ip)).slice(0, 32);
    if (path.startsWith('admin/')) return this.admin(method, path.slice(6), token, who, query);
    // Jeder Browser hat einen zufälligen Schlüssel, gespeichert wird nur sein Hash
    const user = /^[\w-]{32,64}$/.test(token) ? await sha(token) : '';
    let m;
    if (method === 'GET' && path === 'game') { await this.known(query.id); return this.game(query.id, user, Number(query.before) || 0); }
    if (method === 'GET') fail(404, 'Nicht gefunden');
    if (!user) fail(401, 'Kein Schlüssel');

    if (method === 'PUT' && path === 'rating') {
      const s = body.stars;
      if (!Number.isInteger(s) || s < 1 || s > 5) fail(400, 'Bitte 1 bis 5 Sterne');
      await this.known(body.id);
      this.limit(`r:${who}`, 60, 10 * MIN);
      this.ctx.storage.transactionSync(() => {
        const old = this.one('SELECT stars FROM ratings WHERE game = ? AND user = ?', body.id, user);
        this.sql.exec('INSERT INTO ratings VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET stars = excluded.stars, at = excluded.at', body.id, user, s, Date.now());
        this.sql.exec('INSERT INTO totals VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET sum = sum + ?, n = n + ?', body.id, s, s - (old?.stars ?? 0), old ? 0 : 1);
      });
      return this.game(body.id, user, 0);
    }
    if (method === 'POST' && path === 'comments') {
      const name = clean(body.name, false).replace(/\s+/g, ' '), text = clean(body.text, true);
      if (!name || [...name].length > 20) fail(400, 'Bitte einen Spitznamen mit höchstens 20 Zeichen');
      if (!text || [...text].length > 300) fail(400, 'Bitte 1 bis 300 Zeichen schreiben');
      if (LINK.test(text) || LINK.test(name)) fail(400, 'Links sind hier nicht erlaubt');
      await this.known(body.id);
      if (this.one('SELECT 1 x FROM comments WHERE game = ? AND user = ? AND text = ?', body.id, user, text)) fail(409, 'Das hast du hier schon geschrieben');
      this.limit(`c:${who}`, 5, 10 * MIN);
      this.limit(`d:${who}`, 40, DAY);
      this.limit('alle', 3000, DAY);
      this.sql.exec('INSERT INTO comments (game, user, name, text, at) VALUES (?, ?, ?, ?, ?)', body.id, user, name, text, Date.now());
      return this.game(body.id, user, 0);
    }
    if ((m = path.match(/^comments\/(\d{1,15})$/)) && method === 'DELETE') {
      const c = this.one('SELECT game FROM comments WHERE id = ? AND user = ?', Number(m[1]), user);
      if (!c) fail(404, 'Kommentar nicht gefunden');
      this.remove(Number(m[1]));
      return this.game(c.game, user, 0);
    }
    if ((m = path.match(/^comments\/(\d{1,15})\/report$/)) && method === 'POST') {
      const id = Number(m[1]), c = this.one('SELECT checked FROM comments WHERE id = ?', id);
      if (!c) fail(404, 'Kommentar nicht gefunden');
      this.limit(`m:${who}`, 20, 60 * MIN);
      // Pro Anschluss zählt eine Meldung. Vom Admin freigegebene Kommentare bleiben sichtbar.
      if (!c.checked) {
        this.sql.exec('INSERT OR IGNORE INTO reports VALUES (?, ?)', id, who);
        if (this.one('SELECT COUNT(*) n FROM reports WHERE comment = ?', id).n >= HIDE_AT) this.sql.exec('UPDATE comments SET hidden = 1 WHERE id = ?', id);
      }
      return { ok: true };
    }
    fail(404, 'Nicht gefunden');
  }

  game(id, user, before) {
    const t = this.one('SELECT sum, n FROM totals WHERE game = ?', id), mine = user && this.one('SELECT stars FROM ratings WHERE game = ? AND user = ?', id, user);
    const rows = this.sql.exec(`SELECT id, name, text, at, user = ? AS mine FROM comments WHERE game = ? AND id < ? AND (hidden = 0 OR user = ?) ORDER BY id DESC LIMIT ${PAGE + 1}`,
      user || '-', id, before || Number.MAX_SAFE_INTEGER, user || '-').toArray();
    return { stars: mine?.stars ?? 0, average: t?.n ? Math.round(t.sum / t.n * 10) / 10 : 0, count: t?.n ?? 0,
      comments: rows.slice(0, PAGE).map(c => ({ ...c, mine: !!c.mine })), more: rows.length > PAGE };
  }
  remove(id) { this.sql.exec('DELETE FROM reports WHERE comment = ?', id); this.sql.exec('DELETE FROM comments WHERE id = ?', id); }

  // Nur Spiele, die es auf der Seite gibt. Neue Spiele kennt der Server nach spätestens einer Minute.
  async known(id) {
    if (typeof id !== 'string' || !id || id.length > 200) fail(400, 'Spiel fehlt');
    if (this.ids?.has(id)) return;
    if (!this.ids || Date.now() - this.idsAt > MIN) {
      const res = await fetch(this.env.GAMES_URL, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (res?.ok) { this.ids = new Set((await res.json()).map(g => g.id)); this.idsAt = Date.now(); }
      else if (!this.ids) fail(503, 'Spieleliste nicht erreichbar');
    }
    if (!this.ids.has(id)) fail(404, 'Dieses Spiel gibt es nicht');
  }

  limit(key, max, span) {
    const now = Date.now(), l = this.one('SELECT n, until FROM limits WHERE key = ?', key);
    if (!l || l.until <= now) this.sql.exec('INSERT OR REPLACE INTO limits VALUES (?, 1, ?)', key, now + span);
    else if (l.n >= max) fail(429, 'Das war gerade etwas viel. Versuch es später noch mal.');
    else this.sql.exec('UPDATE limits SET n = n + 1 WHERE key = ?', key);
    this.ctx.waitUntil(this.ctx.storage.getAlarm().then(a => a ?? this.ctx.storage.setAlarm(now + 60 * MIN)));
  }
  // Räumt abgelaufene Zähler weg, damit keine Spuren von Anschlüssen liegen bleiben
  async alarm() {
    this.sql.exec('DELETE FROM limits WHERE until <= ?', Date.now());
    if (this.one('SELECT 1 x FROM limits LIMIT 1')) await this.ctx.storage.setAlarm(Date.now() + 60 * MIN);
  }

  async admin(method, path, key, who, query) {
    const real = this.env.ADMIN_KEY ?? '';
    if (real.length < 12) fail(503, 'Das Admin-Passwort fehlt noch oder ist kürzer als 12 Zeichen');
    const bad = this.one('SELECT n FROM limits WHERE key = ? AND until > ?', `a:${who}`, Date.now());
    if (bad?.n >= 10) fail(429, 'Zu viele Versuche. In einer Stunde geht es wieder.');
    if (await sha(this.salt + key) !== await sha(this.salt + real)) { this.limit(`a:${who}`, 10, 60 * MIN); fail(401, 'Falsches Passwort'); }
    let m;
    if (method === 'GET' && path === 'comments') {
      const where = query.reported ? 'WHERE EXISTS (SELECT 1 FROM reports r WHERE r.comment = c.id)' : 'WHERE c.id < ?';
      return this.sql.exec(`SELECT c.id, c.game, c.name, c.text, c.at, c.hidden, (SELECT COUNT(*) FROM reports r WHERE r.comment = c.id) AS reports FROM comments c ${where} ORDER BY c.id DESC LIMIT 100`,
        ...(query.reported ? [] : [Number(query.before) || Number.MAX_SAFE_INTEGER])).toArray();
    }
    if (method === 'GET' && path === 'backup') return { at: new Date().toISOString(), ratings: this.sql.exec('SELECT * FROM ratings').toArray(), comments: this.sql.exec('SELECT * FROM comments').toArray() };
    if ((m = path.match(/^comments\/(\d{1,15})$/))) {
      const id = Number(m[1]);
      if (method === 'DELETE') { this.remove(id); return { ok: true }; }
      if (method === 'POST') { this.sql.exec('UPDATE comments SET hidden = 0, checked = 1 WHERE id = ?', id); this.sql.exec('DELETE FROM reports WHERE comment = ?', id); return { ok: true }; }
    }
    fail(404, 'Nicht gefunden');
  }
}
