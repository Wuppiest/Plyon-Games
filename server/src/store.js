import { DurableObject } from 'cloudflare:workers';
import { Accounts, COLS, SESSION, join, userOfAccount } from './accounts.js';
import { Daily } from './daily.js';
import { Friends } from './friends.js';
import { ready, send } from './mail.js';
import { Saves } from './saves.js';
import { PROFILE } from './social.js';
import { DAY, LINK, MIN, clean, fail, newCode, sha, userOf } from './util.js';

const PAGE = 30, HIDE_AT = 3; // so viele Meldungen blenden einen Kommentar aus
const today = () => new Date().toISOString().slice(0, 10);
const average = t => t?.n ? Math.round(t.sum / t.n * 10) / 10 : 0;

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
      CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, mode TEXT, user TEXT, name TEXT, pts INTEGER, at INTEGER, UNIQUE (game, mode, user));
      CREATE INDEX IF NOT EXISTS by_pts ON scores (game, mode, pts DESC, at);
      CREATE TABLE IF NOT EXISTS bugs (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, text TEXT, info TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, n INTEGER, until INTEGER) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID;`);
    this.accounts = new Accounts(this); this.friends = new Friends(this); this.daily = new Daily(this); this.saves = new Saves(this);
    this.sql.exec("INSERT OR IGNORE INTO meta VALUES ('salt', ?)", crypto.randomUUID() + crypto.randomUUID());
    this.salt = this.one("SELECT v FROM meta WHERE k = 'salt'").v;
    ctx.waitUntil(ctx.storage.getAlarm().then(a => a ?? ctx.storage.setAlarm(Date.now() + MIN)));
  }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }

  // Verbindung für Freunde: eine je offener Seite, sie schläft, solange nichts passiert
  async fetch(req) {
    try { this.limit(`w:${(await sha(this.salt + (req.headers.get('cf-connecting-ip') ?? 'lokal'))).slice(0, 32)}`, 200, 10 * MIN); } catch { return new Response(null, { status: 429 }); }
    return this.friends.accept();
  }
  webSocketMessage(ws, raw) { return this.friends.message(ws, raw); }
  webSocketClose(ws) { try { ws.close(1000); } catch { /* schon zu */ } this.friends.gone(ws); }
  webSocketError(ws) { this.friends.gone(ws); }
  // Profilbild für Freundeslisten, eigene Adresse, damit der Browser es sich merken kann. part: siehe friends.js
  pic(gid, part) { return this.one('SELECT data FROM pics p JOIN accounts a ON a.id = p.account WHERE a.gid = ? AND substr(data, length(data) / 2, 24) = ?', gid, part)?.data ?? ''; }

  async handle(r) {
    try { return [200, await this.route(r)]; }
    catch (e) { if (e.status) return [e.status, { error: e.message }]; throw e; }
  }

  async route({ method, path, query, body, token, ip }) {
    const who = (await sha(this.salt + ip)).slice(0, 32);
    if (path.startsWith('admin/')) return this.admin(method, path.slice(6), token, who, query, body);
    if (path === 'account' || path.startsWith('account/')) return this.accounts.route(method, path.slice(8), body, token, who);
    // Angemeldet zählt der Account, sonst der zufällige Schlüssel im Browser
    const me = await this.accounts.who(token), user = me ? userOfAccount(me.id) : await userOf(token);
    let m;
    if (method === 'GET' && /^friends(\/|$)/.test(path)) return this.friends.route(method, path.slice(8), body, me ?? fail(401, 'Du bist nicht mehr angemeldet'), query);
    if (path === 'saves' || path.startsWith('saves/')) return this.saves.route(method, path.slice(5), body, query, me ?? fail(401, 'Du bist nicht mehr angemeldet'));
    if (method === 'GET' && path === 'game') { await this.known(query.id); return this.game(query.id, user, Number(query.before) || 0); }
    if (method === 'GET' && path === 'totals') return Object.fromEntries(this.sql.exec('SELECT game, sum, n FROM totals WHERE n > 0').toArray().map(t => [t.game, [average(t), t.n]]));
    if (method === 'GET' && path === 'scores') { const low = await this.board(query.id, query.mode ?? ''); return this.scores(query.id, query.mode ?? '', low, user); }
    if (method === 'GET' && path === 'daily') return this.daily.route(method, body, query, null, user, who);
    if (method === 'GET') fail(404, 'Nicht gefunden');
    if (!user) fail(401, SESSION.test(token) ? 'Du bist nicht mehr angemeldet' : 'Kein Schlüssel');
    const signed = () => me ?? fail(401, 'Melde dich dafür mit deinem Plyon Account an');

    if (path === 'friends' || path.startsWith('friends/')) return this.friends.route(method, path.slice(8), body, signed(), query);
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
    if (method === 'POST' && path === 'rooms') {
      const n = body.n;
      if (!(await this.known(body.id, g => g.online.includes(n))).online.includes(n)) fail(400, 'Dieses Spiel geht so noch nicht online');
      this.limit(`p:${who}`, 30, 60 * MIN);
      for (;;) {
        const code = newCode();
        if (await this.env.ROOM.get(this.env.ROOM.idFromName(code), { locationHint: 'weur' }).create(code, body.id, n)) return { code };
      }
    }
    if (method === 'POST' && path === 'comments') {
      const name = signed().nick, text = clean(body.text, true);
      if (!text || [...text].length > 300) fail(400, 'Bitte 1 bis 300 Zeichen schreiben');
      if (LINK.test(text)) fail(400, 'Links sind hier nicht erlaubt');
      await this.known(body.id);
      if (this.one('SELECT 1 x FROM comments WHERE game = ? AND user = ? AND text = ?', body.id, user, text)) fail(409, 'Das hast du hier schon geschrieben');
      this.limit(`c:${who}`, 5, 10 * MIN);
      this.limit(`d:${who}`, 40, DAY);
      this.limit('alle', 3000, DAY);
      this.sql.exec('INSERT INTO comments (game, user, name, text, at) VALUES (?, ?, ?, ?, ?)', body.id, user, name, text, Date.now());
      return this.game(body.id, user, 0);
    }
    // Problem melden: ohne Name und ohne Kennung des Browsers, zu sehen nur in der Verwaltung
    if (method === 'POST' && path === 'bugs') {
      const text = clean(body.text, true), info = clean(body.info, true);
      if (!text || [...text].length > 500) fail(400, 'Bitte 1 bis 500 Zeichen schreiben');
      if (info.length > 1500) fail(400, 'Zu lang');
      await this.known(body.id);
      this.limit(`b:${who}`, 8, 60 * MIN);
      this.limit('probleme', 500, DAY);
      this.sql.exec('INSERT INTO bugs (game, text, info, at) VALUES (?, ?, ?, ?)', body.id, text, info, Date.now());
      return { ok: true };
    }
    // Bestenlisten: je Spiel, Modus und Account zählt nur das beste Ergebnis. Punkte kommen vom Spiel im Browser, prüfen kann der Server sie nicht.
    if (method === 'POST' && path === 'scores') {
      const { id, score } = body, mode = body.mode ?? '', name = signed().nick, low = await this.board(id, mode);
      if (!Number.isInteger(score) || score < 1 || score > 1e9) fail(400, 'Diese Punktzahl geht nicht');
      this.limit(`s:${who}`, 60, 10 * MIN);
      this.limit('punkte', 8000, DAY);
      this.sql.exec('INSERT INTO scores (game, mode, user, name, pts, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET name = excluded.name, at = CASE WHEN excluded.pts > pts THEN excluded.at ELSE at END, pts = MAX(pts, excluded.pts)',
        id, mode, user, name, low ? -score : score, Date.now());
      return this.scores(id, mode, low, user);
    }
    if (method === 'DELETE' && path === 'scores') {
      const mode = query.mode ?? '', low = await this.board(query.id, mode);
      this.sql.exec('DELETE FROM scores WHERE game = ? AND mode = ? AND user = ?', query.id, mode, user);
      return this.scores(query.id, mode, low, user);
    }
    if (path === 'daily') return this.daily.route(method, body, query, signed, user, who);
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
    const rows = this.sql.exec(`SELECT c.id, COALESCE(a.nick, c.name) AS name, c.text, c.at, c.user = ? AS mine FROM comments c ${join('c')} WHERE c.game = ? AND c.id < ? AND (c.hidden = 0 OR c.user = ?) AND COALESCE(a.ban, 0) <= ${Date.now()} ORDER BY c.id DESC LIMIT ${PAGE + 1}`,
      user || '-', id, before || Number.MAX_SAFE_INTEGER, user || '-').toArray();
    return { stars: mine?.stars ?? 0, average: average(t), count: t?.n ?? 0,
      comments: rows.slice(0, PAGE).map(c => ({ ...c, mine: !!c.mine })), more: rows.length > PAGE };
  }
  // Gibt es die Liste? Gibt zurück, ob weniger besser ist (Zeiten)
  async board(id, mode) {
    const has = g => g.board && (g.board.modes ? g.board.modes.some(m => m[0] === mode) : mode === ''), g = await this.known(id, has);
    if (typeof mode !== 'string' || !has(g)) fail(400, 'Dafür gibt es keine Bestenliste');
    return !!g.board.low;
  }
  // Die ersten zehn und der eigene Platz. friends: dasselbe nur unter Freunden, dort zählt auch der Platz nur unter ihnen
  scores(id, mode, low, user) {
    const free = `COALESCE(a.ban, 0) <= ${Date.now()}`; // Gesperrte zählen so lange nicht mit
    const top = this.sql.exec(`SELECT COALESCE(a.nick, s.name) AS name, s.pts, s.user = ? AS mine FROM scores s ${join('s')} WHERE s.game = ? AND s.mode = ? AND ${free} ORDER BY s.pts DESC, s.at LIMIT 10`, user || '-', id, mode).toArray();
    const me = user && this.one('SELECT pts, at FROM scores WHERE game = ? AND mode = ? AND user = ?', id, mode, user), value = p => low ? -p : p, users = this.friends.users(user);
    const mates = users && this.sql.exec(`SELECT a.nick AS name, s.pts, s.user = ? AS mine FROM scores s ${join('s')} WHERE s.game = ? AND s.mode = ? AND s.user IN (SELECT value FROM json_each(?)) AND ${free} ORDER BY s.pts DESC, s.at`, user, id, mode, users).toArray(), at = mates && mates.findIndex(s => s.mine);
    return { top: top.map(s => ({ name: s.name, score: value(s.pts), mine: !!s.mine })), me: me ? { score: value(me.pts),
      rank: 1 + this.one(`SELECT COUNT(*) n FROM scores s ${join('s')} WHERE s.game = ? AND s.mode = ? AND ${free} AND (s.pts > ? OR (s.pts = ? AND s.at < ?))`, id, mode, me.pts, me.pts, me.at).n } : null,
      ...(mates && { friends: { count: mates.length, top: mates.slice(0, 10).map(s => ({ name: s.name, score: value(s.pts), mine: !!s.mine })), me: at < 0 ? null : { score: value(mates[at].pts), rank: at + 1 } } }) };
  }
  remove(id) { this.sql.exec('DELETE FROM reports WHERE comment = ?', id); this.sql.exec('DELETE FROM comments WHERE id = ?', id); }

  // Gibt zurück, zu wievielt das Spiel online geht und ob es eine Bestenliste hat.
  // Nur Spiele, die es auf der Seite gibt. Neues (Spiel oder das, was fresh sucht) kennt der Server nach spätestens einer Minute.
  async known(id, fresh = () => true) {
    if (typeof id !== 'string' || !id || id.length > 200) fail(400, 'Spiel fehlt');
    if (this.ids?.has(id) && fresh(this.ids.get(id))) return this.ids.get(id);
    await this.list();
    if (!this.ids.has(id)) fail(404, 'Dieses Spiel gibt es nicht');
    return this.ids.get(id);
  }
  // Alle Spiele der Seite, höchstens max Millisekunden alt
  async list(max = MIN) {
    if (!this.ids || Date.now() - this.idsAt > max) {
      const res = await fetch(this.env.GAMES_URL, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (res?.ok) { this.ids = new Map((await res.json()).map(g => [g.id, { title: g.title, online: Object.keys(g.online ?? {}).map(Number), board: g.board, area: g.arcade ? 'arcade' : 'modern', day: g.day }])); }
      else if (!this.ids) fail(503, 'Spieleliste nicht erreichbar');
      this.idsAt = Date.now();
    }
    return this.ids;
  }

  limit(key, max, span) {
    const now = Date.now(), l = this.one('SELECT n, until FROM limits WHERE key = ?', key);
    if (!l || l.until <= now) this.sql.exec('INSERT OR REPLACE INTO limits VALUES (?, 1, ?)', key, now + span);
    else if (l.n >= max) fail(429, 'Das war gerade etwas viel. Versuch es später noch mal.');
    else this.sql.exec('UPDATE limits SET n = n + 1 WHERE key = ?', key);
  }
  // Jede Stunde: abgelaufene Zähler weg, damit keine Spuren von Anschlüssen liegen bleiben, und einmal am Tag eine Sicherung
  async alarm() {
    await this.ctx.storage.setAlarm(Date.now() + 60 * MIN); // zuerst, damit ein Fehler die Kette nicht abreißt
    this.sql.exec('DELETE FROM limits WHERE until <= ?', Date.now()); this.sql.exec('DELETE FROM sessions WHERE until <= ?', Date.now()); this.sql.exec('DELETE FROM codes WHERE until <= ?', Date.now()); this.friends.tidy();
    if (this.one("SELECT v FROM meta WHERE k = 'backup'")?.v !== today()) await this.backup();
  }
  dump() { return { at: new Date().toISOString(), ...Object.fromEntries(['accounts', 'friends', 'ratings', 'comments', 'scores', 'days', 'daily'].map(t => [t, this.sql.exec(`SELECT * FROM ${t}`).toArray()])), profiles: this.sql.exec(`SELECT ${PROFILE} FROM profiles`).toArray() }; }
  get safe() { return this.env.BACKUP.get(this.env.BACKUP.idFromName('main'), { locationHint: 'weur' }); }
  async backup() {
    const d = this.dump();
    await this.safe.save(today(), JSON.stringify(d), `${d.comments.length} Kommentare, ${d.ratings.length} Bewertungen, ${d.scores.length} Punktzahlen, ${d.accounts.length} Accounts`);
    this.sql.exec("INSERT OR REPLACE INTO meta VALUES ('backup', ?)", today());
  }
  // Holt zurück, was seit der Sicherung fehlt. Was es noch gibt, bleibt wie es ist.
  restore(d) {
    this.ctx.storage.transactionSync(() => {
      for (const [t, cols] of Object.entries({ accounts: COLS, friends: ['a', 'b', 'ok', 'at'], profiles: PROFILE, ratings: ['game', 'user', 'stars', 'at'], comments: ['id', 'game', 'user', 'name', 'text', 'at', 'hidden', 'checked'], scores: ['game', 'mode', 'user', 'name', 'pts', 'at'], days: ['day', 'area', 'game', 'mode', 'winner', 'pts'], daily: ['day', 'game', 'user', 'pts', 'at'] }))
        for (const row of d[t] ?? []) this.sql.exec(`INSERT OR IGNORE INTO ${t} (${cols}) VALUES (${cols.map(() => '?')})`, ...cols.map(c => row[c]));
      this.sql.exec('DELETE FROM totals'); this.sql.exec('INSERT INTO totals SELECT game, SUM(stars), COUNT(*) FROM ratings GROUP BY game');
    });
    this.daily.closed = '';
  }

  async admin(method, path, key, who, query, body) {
    // Operatoren kommen mit ihrem Account an Accounts, Kommentare und Bestenlisten, alles andere braucht das Admin-Passwort
    if (SESSION.test(key)) {
      if (!(await this.accounts.who(key))?.op) fail(403, 'Das dürfen nur Operatoren');
      if (!/^(accounts|comments|scores|chats)(\/|$)/.test(path)) fail(403, 'Dafür brauchst du das Admin-Passwort');
      return this.manage(method, path, query, body, false);
    }
    const real = this.env.ADMIN_KEY ?? '';
    if (real.length < 12) fail(503, 'Das Admin-Passwort fehlt noch oder ist kürzer als 12 Zeichen');
    const bad = this.one('SELECT n FROM limits WHERE key = ? AND until > ?', `a:${who}`, Date.now());
    if (bad?.n >= 10) fail(429, 'Zu viele Versuche. In einer Stunde geht es wieder.');
    if (await sha(this.salt + key) !== await sha(this.salt + real)) { this.limit(`a:${who}`, 10, 60 * MIN); fail(401, 'Falsches Passwort'); }
    return this.manage(method, path, query, body, true);
  }
  async manage(method, path, query, body, full) {
    let m;
    if (path === 'accounts' || path.startsWith('accounts/')) return this.accounts.manage(method, path.slice(8), body, query, full);
    if (method === 'GET' && path === 'comments') {
      const where = query.reported ? 'WHERE EXISTS (SELECT 1 FROM reports r WHERE r.comment = c.id)' : 'WHERE c.id < ?';
      return this.sql.exec(`SELECT c.id, c.game, COALESCE(a.nick, c.name) AS name, c.text, c.at, c.hidden, (SELECT COUNT(*) FROM reports r WHERE r.comment = c.id) AS reports FROM comments c ${join('c')} ${where} ORDER BY c.id DESC LIMIT 100`,
        ...(query.reported ? [] : [Number(query.before) || Number.MAX_SAFE_INTEGER])).toArray();
    }
    if (method === 'GET' && path === 'chats') return this.friends.social.reports();
    if (method === 'DELETE' && (m = path.match(/^chats\/(\d{1,15})$/))) { this.friends.social.done(Number(m[1])); return { ok: true }; }
    if (method === 'GET' && path === 'scores') return this.sql.exec(`SELECT s.id, s.game, s.mode, COALESCE(a.nick, s.name) AS name, s.pts, s.at FROM scores s ${join('s')} WHERE s.id < ? ORDER BY s.id DESC LIMIT 100`, Number(query.before) || Number.MAX_SAFE_INTEGER).toArray();
    if (method === 'DELETE' && (m = path.match(/^scores\/(\d{1,15})$/))) {
      const s = this.one('SELECT game, user FROM scores WHERE id = ?', Number(m[1])); // geschummelt: dann auch aus der Liste des Tages
      if (s) this.sql.exec('DELETE FROM daily WHERE game = ? AND user = ?', s.game, s.user);
      this.sql.exec('DELETE FROM scores WHERE id = ?', Number(m[1])); return { ok: true };
    }
    // E-Mail-Codes: einschalten geht nur, wenn eine Testmail an das eigene Konto wirklich rausging
    if (path === 'mail') {
      const { env } = this;
      if (method === 'POST') {
        if (body.on) {
          if (!ready(env)) fail(400, 'MAIL_USER und MAIL_PASS fehlen noch bei Cloudflare');
          const text = 'Das Verschicken klappt. Plyon Games fragt jetzt beim Anmelden und Erstellen nach einem Code.';
          try { await send(env, { to: env.MAIL_USER.trim(), subject: 'Plyon Games: Testmail', text, html: `<p>${text}</p>` }); }
          catch (e) { fail(502, e.smtp === 535 || e.smtp === 534 ? 'Google nimmt die Adresse oder das App-Passwort nicht an. Prüf MAIL_USER und MAIL_PASS.' : `Das Verschicken klappt nicht: ${e.message}`); }
        }
        this.sql.exec("INSERT OR REPLACE INTO meta VALUES ('codes', ?)", body.on ? '1' : '0');
      } else if (method !== 'GET') fail(404, 'Nicht gefunden');
      return { set: ready(env), on: this.accounts.codes, user: env.MAIL_USER?.trim() ?? '' };
    }
    if (method === 'GET' && path === 'bugs') return this.sql.exec('SELECT * FROM bugs ORDER BY id DESC LIMIT 500').toArray();
    if (method === 'DELETE' && (m = path.match(/^bugs\/(\d{1,15})$/))) { this.sql.exec('DELETE FROM bugs WHERE id = ?', Number(m[1])); return { ok: true }; }
    if (method === 'GET' && path === 'backup') return this.dump();
    if (path === 'backups') { if (method === 'POST') await this.backup(); return this.safe.list(); }
    if ((m = path.match(/^backups\/(\d{4}-\d\d-\d\d)$/))) {
      const text = await this.safe.load(m[1]);
      if (!text) fail(404, 'Diese Sicherung gibt es nicht');
      if (method === 'GET') return JSON.parse(text);
      if (method === 'POST') { this.restore(JSON.parse(text)); return { ok: true }; }
    }
    if ((m = path.match(/^comments\/(\d{1,15})$/))) {
      const id = Number(m[1]);
      if (method === 'DELETE') { this.remove(id); return { ok: true }; }
      if (method === 'POST') { this.sql.exec('UPDATE comments SET hidden = 0, checked = 1 WHERE id = ?', id); this.sql.exec('DELETE FROM reports WHERE comment = ?', id); return { ok: true }; }
    }
    fail(404, 'Nicht gefunden');
  }
}
