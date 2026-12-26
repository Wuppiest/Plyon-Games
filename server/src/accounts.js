// Accounts: anlegen, anmelden, ändern, sperren. Gehört zum Store, eine Datenbank für alles.
// Passwörter liegen nur als Hash da. Auch der Betreiber kann sie nicht lesen, nur neu setzen.
import { codeMail, ready, send } from './mail.js';
import { DAY, LINK, MIN, clean, fail, sha, userOf } from './util.js';

export const SCHEMA = `
  CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, gid TEXT UNIQUE, first TEXT, last TEXT, email TEXT UNIQUE, nick TEXT, nickkey TEXT UNIQUE, pass TEXT,
    at INTEGER, seen INTEGER, op INTEGER DEFAULT 0, ban INTEGER DEFAULT 0, reason TEXT DEFAULT '', mail INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, account INTEGER, until INTEGER) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS by_account ON sessions (account);
  CREATE TABLE IF NOT EXISTS codes (ticket TEXT PRIMARY KEY, kind TEXT, account INTEGER, email TEXT, data TEXT, code TEXT, tries INTEGER, sent INTEGER, until INTEGER) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS pics (account INTEGER PRIMARY KEY, data TEXT);
  CREATE INDEX IF NOT EXISTS comments_by_user ON comments (user);
  CREATE INDEX IF NOT EXISTS scores_by_user ON scores (user);`;
export const COLS = ['id', 'gid', 'first', 'last', 'email', 'nick', 'nickkey', 'pass', 'at', 'seen', 'op', 'ban', 'reason', 'mail']; // für die Sicherung, Bilder sind nicht dabei
export const BIG = 30_000; // so lang darf eine Anfrage mit Profilbild sein

const STAY = 180 * DAY, VALID = 10 * MIN, TRIES = 5, PER_DAY = 400, // ein Code gilt 10 Minuten; Gmail verschickt höchstens 500 Mails am Tag
   EVER = 9e15, RESERVED = /^(admin(istrator)?|operator|moderator|plyon(games)?|system)$/;
export const SESSION = /^s[0-9a-f]{64}$/;
// Einträge von Accounts tragen als user "acc:<id>", die von Gästen den Hash ihres Browsers
export const userOfAccount = id => 'acc:' + id;
export const join = t => `LEFT JOIN accounts a ON a.id = CASE WHEN substr(${t}.user, 1, 4) = 'acc:' THEN CAST(substr(${t}.user, 5) AS INTEGER) END`;

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const random = n => crypto.getRandomValues(new Uint8Array(n));
const VERSION = 'p3'; // 3 mal 100000 Runden PBKDF2, mehr als 100000 auf einmal lässt Cloudflare nicht zu
async function stretch(password, salt) {
  let key = new TextEncoder().encode(password.normalize('NFKC'));
  for (let i = 0; i < 3; i++) {
    const k = await crypto.subtle.importKey('raw', key, 'PBKDF2', false, ['deriveBits']);
    key = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(`${salt}:${i}`), iterations: 100_000 }, k, 256));
  }
  return hex(key);
}
const seal = async password => { const salt = hex(random(16)); return `${VERSION}$${salt}$${await stretch(password, salt)}`; };
async function fits(password, sealed) {
  const [, salt, want] = (sealed ?? `${VERSION}$${'0'.repeat(32)}$`).split('$'); // ohne Account genauso lange rechnen, sonst verrät die Dauer, wer hier angemeldet ist
  const got = await stretch(typeof password === 'string' ? password.slice(0, 200) : '', salt);
  let diff = got.length ^ want.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ (want.charCodeAt(i) || 0);
  return diff === 0;
}

function checkName(v, what) {
  const s = clean(v, false).replace(/\s+/g, ' ');
  if (!s || [...s].length > 40 || !/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(s)) fail(400, `Bitte gib deinen ${what} ein`);
  return s;
}
function checkEmail(v) {
  const s = clean(v, false).toLowerCase();
  if (s.length > 120 || !/^[^\s@<>"',;:()]+@[^\s@<>"',;:()]+\.[a-z\p{L}]{2,}$/u.test(s)) fail(400, 'Diese E-Mail-Adresse stimmt nicht');
  return s;
}
function checkPass(v) {
  if (typeof v !== 'string' || [...v].length < 8) fail(400, 'Das Passwort braucht mindestens 8 Zeichen');
  if (v.length > 200) fail(400, 'Das Passwort ist zu lang');
  return v;
}
const nickKey = s => s.normalize('NFKC').toLowerCase();
function checkNick(v, any) {
  const s = clean(v, false);
  if (!/^[\p{L}\p{N}_.-]{3,20}$/u.test(s)) fail(400, 'Der Nutzername braucht 3 bis 20 Zeichen: Buchstaben, Zahlen, Punkt, Strich oder Unterstrich');
  if (LINK.test(s)) fail(400, 'Links sind hier nicht erlaubt');
  if (!any && RESERVED.test(nickKey(s))) fail(409, 'Diesen Nutzernamen gibt es schon');
  return s;
}
const until = t => t >= EVER ? 'für immer' : 'bis ' + new Date(t).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });

export class Accounts {
  constructor(store) { this.s = store; this.sql = store.sql; store.sql.exec(SCHEMA); }
  one(...a) { return this.s.one(...a); }

  // Wer steckt hinter diesem Schlüssel? null, wenn niemand (mehr) angemeldet ist
  async who(token) {
    if (!SESSION.test(token)) return null;
    const hash = await sha(token), now = Date.now(), a = this.one('SELECT a.*, s.until, s.hash AS session FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.hash = ? AND s.until > ?', hash, now);
    if (!a || a.ban > now) return null;
    if (now - a.seen > DAY / 4) { this.sql.exec('UPDATE accounts SET seen = ? WHERE id = ?', now, a.id); this.sql.exec('UPDATE sessions SET until = ? WHERE hash = ?', now + STAY, hash); }
    return a;
  }
  view(id) {
    const a = this.one('SELECT id, gid, first, last, email, nick, op, at FROM accounts WHERE id = ?', id);
    return { gid: a.gid, first: a.first, last: a.last, email: a.email, nick: a.nick, op: !!a.op, at: a.at, pic: this.one('SELECT data FROM pics WHERE account = ?', id)?.data ?? '' };
  }
  async open(id, device) {
    const token = 's' + hex(random(32)), hash = await sha(token), guest = await userOf(device);
    this.s.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', hash, id, Date.now() + STAY);
      this.sql.exec('UPDATE accounts SET seen = ? WHERE id = ?', Date.now(), id);
      // höchstens zehn Geräte, das am längsten unbenutzte fliegt raus
      this.sql.exec('DELETE FROM sessions WHERE account = ? AND hash NOT IN (SELECT hash FROM sessions WHERE account = ? ORDER BY until DESC LIMIT 10)', id, id);
      if (guest) this.claim(guest, userOfAccount(id));
    });
    return { token, account: this.view(id) };
  }
  // Was dieser Browser vorher als Gast geschrieben hat, gehört jetzt zum Account
  claim(guest, user) {
    this.sql.exec('UPDATE comments SET user = ? WHERE user = ?', user, guest);
    this.sql.exec('UPDATE OR IGNORE ratings SET user = ? WHERE user = ?', user, guest); // hat der Account schon bewertet, gilt das
    this.unrate(guest);
    for (const g of this.sql.exec('SELECT id, game, mode, pts, at FROM scores WHERE user = ?', guest).toArray()) {
      const own = this.one('SELECT id, pts FROM scores WHERE user = ? AND game = ? AND mode = ?', user, g.game, g.mode);
      if (own && own.pts >= g.pts) { this.sql.exec('DELETE FROM scores WHERE id = ?', g.id); continue; }
      if (own) this.sql.exec('DELETE FROM scores WHERE id = ?', own.id);
      this.sql.exec('UPDATE scores SET user = ? WHERE id = ?', user, g.id);
    }
  }
  unrate(user) {
    for (const r of this.sql.exec('SELECT game, stars FROM ratings WHERE user = ?', user).toArray()) this.sql.exec('UPDATE totals SET sum = sum - ?, n = n - 1 WHERE game = ?', r.stars, r.game);
    this.sql.exec('DELETE FROM ratings WHERE user = ?', user);
  }
  // Account weg, mit allem, was dazugehört
  drop(id) {
    const user = userOfAccount(id);
    const friends = this.s.friends.drop(id);
    this.s.ctx.storage.transactionSync(() => {
      this.unrate(user);
      this.sql.exec('DELETE FROM reports WHERE comment IN (SELECT id FROM comments WHERE user = ?)', user);
      for (const t of ['comments', 'scores']) this.sql.exec(`DELETE FROM ${t} WHERE user = ?`, user);
      this.s.daily.drop(user); this.s.saves.drop(id);
      for (const t of ['sessions', 'pics']) this.sql.exec(`DELETE FROM ${t} WHERE account = ?`, id);
      this.sql.exec('DELETE FROM accounts WHERE id = ?', id);
    });
    this.s.friends.push(friends);
  }
  free(field, value, but = 0) {
    if (this.one(`SELECT 1 x FROM accounts WHERE ${field} = ? AND id <> ?`, value, but)) fail(409, field === 'email' ? 'Mit dieser E-Mail-Adresse gibt es schon einen Account' : 'Diesen Nutzernamen gibt es schon');
  }
  setNick(id, nick) { this.free('nickkey', nickKey(nick), id); this.sql.exec('UPDATE accounts SET nick = ?, nickkey = ? WHERE id = ?', nick, nickKey(nick), id); }

  /* Bestätigungscodes per E-Mail. Eingeschaltet werden sie unter /admin, wenn eine Testmail ankam. Vorher geht alles ohne. */
  get codes() { return ready(this.s.env) && this.one("SELECT v FROM meta WHERE k = 'codes'")?.v === '1'; }
  // Merkt sich, was nach dem richtigen Code passieren soll, und schickt ihn los. Der Browser bekommt nur den Zettel (ticket).
  async ask(kind, email, who, { account = 0, data = {} } = {}) {
    const ticket = hex(random(24)), key = await sha(ticket);
    this.sql.exec('INSERT INTO codes VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0)', key, kind, account, email, JSON.stringify(data), '');
    try { await this.post(key, ticket, email, kind, who); } catch (e) { this.sql.exec('DELETE FROM codes WHERE ticket = ?', key); throw e; }
    return { ticket, email };
  }
  async post(key, ticket, email, kind, who) {
    const { s } = this, mark = await sha(s.salt + email);
    s.limit(`m:${who}`, 20, 60 * MIN); s.limit(`m:${mark}`, 6, 60 * MIN); s.limit('mails', PER_DAY, DAY);
    let n; do n = crypto.getRandomValues(new Uint32Array(1))[0]; while (n >= 4_294_000_000);
    const code = String(n % 1e6).padStart(6, '0'), now = Date.now();
    this.sql.exec('UPDATE codes SET code = ?, tries = 0, sent = ?, until = ? WHERE ticket = ?', await sha(s.salt + ticket + code), now, now + VALID, key);
    try { await send(s.env, codeMail(email, code, kind)); }
    catch (e) { console.error('Mail', e.message); fail(503, 'Die E-Mail mit dem Code ging gerade nicht raus. Prüf die Adresse oder versuch es später noch mal.'); }
  }
  async confirm(body, me) {
    const ticket = String(body.ticket ?? '').slice(0, 100), key = await sha(ticket), c = this.one('SELECT * FROM codes WHERE ticket = ?', key);
    if (!c || c.until <= Date.now() || c.tries >= TRIES) fail(410, 'Dieser Code gilt nicht mehr. Lass dir einen neuen schicken.');
    this.sql.exec('UPDATE codes SET tries = tries + 1 WHERE ticket = ?', key); // vor dem Vergleichen, sonst gehen gleichzeitige Versuche durch
    if (await sha(this.s.salt + ticket + String(body.code ?? '').replace(/\D/g, '')) !== c.code) fail(400, c.tries + 1 >= TRIES ? 'Zu oft falsch. Lass dir einen neuen Code schicken.' : 'Der Code stimmt nicht');
    if (c.kind === 'mail' && me?.id !== c.account) fail(401, 'Du bist nicht mehr angemeldet');
    if (!this.one('DELETE FROM codes WHERE ticket = ? RETURNING ticket', key)) fail(410, 'Dieser Code gilt nicht mehr. Lass dir einen neuen schicken.');
    if (c.kind === 'new') return this.open(this.create({ ...JSON.parse(c.data), email: c.email }, 1), body.device);
    this.free('email', c.email, c.account);
    if (c.kind === 'login') this.allowed(c.account);
    this.sql.exec('UPDATE accounts SET email = ?, mail = 1 WHERE id = ?', c.email, c.account);
    return c.kind === 'mail' ? { account: this.view(c.account) } : this.open(c.account, body.device);
  }
  create({ first, last, email, nick, pass }, mail = 0) {
    this.free('email', email); this.free('nickkey', nickKey(nick)); // während des Rechnens kann jemand schneller gewesen sein
    let gid;
    do { const n = String(crypto.getRandomValues(new Uint32Array(1))[0] % 9e7 + 1e7); gid = `${n.slice(0, 4)}-${n.slice(4)}`; } while (this.one('SELECT 1 x FROM accounts WHERE gid = ?', gid));
    return this.one('INSERT INTO accounts (gid, first, last, email, nick, nickkey, pass, at, seen, mail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', gid, first, last, email, nick, nickKey(nick), pass, Date.now(), Date.now(), mail).id;
  }
  // Gibt es den Account noch, und ist er nicht gesperrt?
  allowed(id) {
    const a = this.one('SELECT ban, reason, mail, email FROM accounts WHERE id = ?', id);
    if (!a) fail(401, 'E-Mail oder Passwort stimmt nicht');
    if (a.ban > Date.now()) fail(403, `Dein Account ist ${until(a.ban)} gesperrt.${a.reason ? ` Grund: ${a.reason}` : ''}`);
    return a;
  }

  async route(method, path, body, token, who) {
    const { s } = this, me = await this.who(token);
    if (method === 'POST' && path === 'check') { // für die einzelnen Schritte beim Anlegen
      s.limit(`k:${who}`, 60, 10 * MIN);
      if ('email' in body) this.free('email', checkEmail(body.email));
      if ('nick' in body) this.free('nickkey', nickKey(checkNick(body.nick)));
      return { ok: true };
    }
    if (method === 'POST' && path === 'register') {
      const first = checkName(body.first, 'Vornamen'), last = checkName(body.last, 'Nachnamen'), email = checkEmail(body.email), nick = checkNick(body.nick), password = checkPass(body.password);
      this.free('email', email); this.free('nickkey', nickKey(nick));
      s.limit(`n:${who}`, 10, 60 * MIN); s.limit('konten', 500, DAY);
      const pass = await seal(password);
      const data = { first, last, nick, pass };
      return this.codes ? this.ask('new', email, who, { data }) : this.open(this.create({ ...data, email }), body.device);
    }
    if (method === 'POST' && path === 'login') {
      const email = clean(body.email, false).toLowerCase().slice(0, 120);
      s.limit(`l:${who}`, 30, 15 * MIN); s.limit(`l:${who}:${await sha(s.salt + email)}`, 8, 15 * MIN);
      const a = this.one('SELECT id, pass FROM accounts WHERE email = ?', email);
      if (!await fits(body.password, a?.pass) || !a) fail(401, 'E-Mail oder Passwort stimmt nicht');
      const now = this.allowed(a.id);
      if (!this.codes) return this.open(a.id, body.device);
      // Wurde die Adresse noch nie bestätigt, darf man sie hier berichtigen, sonst käme man nach einem Tippfehler nie wieder rein
      const to = !now.mail && body.to ? checkEmail(body.to) : now.email;
      this.free('email', to, a.id);
      return { ...await this.ask('login', to, who, { account: a.id }), fix: !now.mail };
    }
    if (method === 'POST' && path === 'code') { s.limit(`c:${who}`, 60, 10 * MIN); return this.confirm(body, me); }
    if (method === 'POST' && path === 'again') {
      const ticket = String(body.ticket ?? '').slice(0, 100), key = await sha(ticket), c = this.one('SELECT * FROM codes WHERE ticket = ?', key);
      if (!c) fail(410, 'Das ist zu lange her. Fang bitte noch mal von vorne an.');
      if (Date.now() - c.sent < 30_000) fail(429, 'Gerade erst verschickt. Schau auch im Spam-Ordner nach.');
      await this.post(key, ticket, c.email, c.kind, who);
      return { ok: true };
    }
    if (!me) fail(401, 'Du bist nicht mehr angemeldet');
    if (method === 'GET' && !path) return this.view(me.id);
    if (method === 'POST' && path === 'logout') { this.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha(token)); return { ok: true }; }
    const prove = async () => {
      s.limit(`v:${me.id}`, 10, 15 * MIN);
      if (!await fits(body.password, me.pass)) fail(403, 'Dein Passwort stimmt nicht');
    };
    if (method === 'POST' && path === 'delete') {
      await prove();
      if (me.op) fail(403, 'Ein Operator-Account lässt sich so nicht löschen');
      this.drop(me.id); return { ok: true };
    }
    if (method === 'PUT' && !path) {
      s.limit(`e:${me.id}`, 30, 60 * MIN);
      if ('nick' in body) this.setNick(me.id, checkNick(body.nick, me.op));
      else if ('email' in body) { const email = checkEmail(body.email); await prove(); this.free('email', email, me.id); if (this.codes) return this.ask('mail', email, who, { account: me.id }); this.sql.exec('UPDATE accounts SET email = ?, mail = 0 WHERE id = ?', email, me.id); }
      else if ('pass' in body) {
        checkPass(body.pass); await prove();
        const pass = await seal(body.pass), hash = await sha(token);
        this.sql.exec('UPDATE accounts SET pass = ? WHERE id = ?', pass, me.id);
        this.sql.exec('DELETE FROM sessions WHERE account = ? AND hash <> ?', me.id, hash); // andere Geräte müssen sich neu anmelden
        s.friends.out(me.id);
      } else if (body.pic === '') this.sql.exec('DELETE FROM pics WHERE account = ?', me.id);
      else if ('pic' in body) {
        if (typeof body.pic !== 'string' || body.pic.length > BIG - 100 || !/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(body.pic)) fail(400, 'Dieses Bild geht nicht');
        this.sql.exec('INSERT OR REPLACE INTO pics VALUES (?, ?)', me.id, body.pic);
      } else fail(400, 'Nichts zu ändern');
      if ('nick' in body || 'pic' in body) s.friends.push([me.id, ...s.friends.circle(me.id)]);
      return this.view(me.id);
    }
    fail(404, 'Nicht gefunden');
  }

  // Für die Verwaltung. full: mit dem Admin-Passwort angemeldet, sonst als Operator. Operatoren können einander nichts tun.
  async manage(method, path, body, query, full) {
    if (method === 'GET' && !path) {
      const q = clean(query.q ?? '', false).toLowerCase().slice(0, 60).replace(/[\\%_]/g, '\\$&'), now = Date.now(), where = [], args = [];
      if (q) { where.push(`(nickkey LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR gid LIKE ? ESCAPE '\\' OR first || ' ' || last LIKE ? ESCAPE '\\')`); args.push(...Array(4).fill(`%${q}%`)); }
      if (query.banned) { where.push('ban > ?'); args.push(now); }
      where.push('id < ?'); args.push(Number(query.before) || Number.MAX_SAFE_INTEGER);
      return { count: this.one('SELECT COUNT(*) n FROM accounts').n, list: this.sql.exec(`SELECT id, gid, first, last, email, nick, at, seen, op, mail, ban > ${now} AS banned FROM accounts WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 100`, ...args).toArray() };
    }
    const id = Number(path.match(/^\/(\d{1,15})$/)?.[1]), a = id && this.one('SELECT * FROM accounts WHERE id = ?', id);
    if (!a) fail(404, 'Diesen Account gibt es nicht');
    const user = userOfAccount(id), now = Date.now(), show = more => {
      const { pass, nickkey, ...rest } = this.one('SELECT * FROM accounts WHERE id = ?', id);
      return { ...rest, ban: rest.ban > now ? rest.ban >= EVER ? -1 : rest.ban : 0, pic: this.one('SELECT data FROM pics WHERE account = ?', id)?.data ?? '', devices: this.one('SELECT COUNT(*) n FROM sessions WHERE account = ? AND until > ?', id, now).n,
        comments: this.sql.exec('SELECT id, game, text, at, hidden FROM comments WHERE user = ? ORDER BY id DESC LIMIT 100', user).toArray(), scores: this.sql.exec('SELECT id, game, mode, pts, at FROM scores WHERE user = ? ORDER BY id DESC LIMIT 100', user).toArray(), ...more };
    };
    if (method === 'GET') return show();
    if (a.op && !full) fail(403, 'Das ist ein Operator-Account');
    if (method === 'DELETE') { this.drop(id); return { ok: true }; }
    if (method !== 'POST') fail(404, 'Nicht gefunden');
    const out = () => { this.sql.exec('DELETE FROM sessions WHERE account = ?', id); this.s.friends.out(id); };
    if ('ban' in body) { // Tage, -1 für immer, 0 wieder frei
      if (!Number.isInteger(body.ban) || body.ban < -1 || body.ban > 3650) fail(400, 'Diese Dauer geht nicht');
      this.sql.exec('UPDATE accounts SET ban = ?, reason = ? WHERE id = ?', body.ban < 0 ? EVER : body.ban ? now + body.ban * DAY : 0, body.ban ? [...clean(body.reason, false)].slice(0, 200).join('') : '', id);
      if (body.ban) out();
      return show();
    }
    if (body.newpass) {
      const ABC = 'abcdefghjkmnpqrstuvwxyz23456789', password = [...random(48)].filter(b => b < 248).slice(0, 12).map(b => ABC[b % 31]).join('').replace(/(.{4})(?=.)/g, '$1-');
      const pass = await seal(password);
      this.sql.exec('UPDATE accounts SET pass = ? WHERE id = ?', pass, id); out();
      return show({ password });
    }
    if (body.logout) { out(); return show(); }
    if (body.pic === '') { this.sql.exec('DELETE FROM pics WHERE account = ?', id); return show(); }
    if ('nick' in body) { this.setNick(id, checkNick(body.nick, full)); return show(); }
    if ('op' in body && full) { this.sql.exec('UPDATE accounts SET op = ? WHERE id = ?', body.op ? 1 : 0, id); return show(); }
    fail(400, 'Nichts zu ändern');
  }
}
