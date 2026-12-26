// Benachrichtigungen aufs Handy (Web Push): Meldung bei Nachricht, Herausforderung, Einladung und Freundschaftsanfrage, auch wenn die Seite zu ist. Gehört zu friends.js.
// Der Browser gibt uns eine Adresse bei Google, Apple, Mozilla oder Microsoft, dorthin geht der Text verschlüsselt (RFC 8291), lesen kann ihn nur das Gerät.
// Unser Schlüssel (VAPID) entsteht beim ersten Mal von selbst und liegt nur in dieser Datenbank. Je Anmeldung gibt es höchstens eine Adresse: abgemeldet heißt still.
import { DAY, MIN, fail } from './util.js';

export const KINDS = ['msg', 'duel', 'room', 'ask'];
// jmt17.google.com geben manche Chrome-Versionen statt fcm.googleapis.com aus
const HOSTS = /^(fcm\.googleapis\.com|jmt17\.google\.com|[\w-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com)$/;
const utf = new TextEncoder(), P256 = { name: 'ECDH', namedCurve: 'P-256' };
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const bytes = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const glue = (...parts) => { const all = parts.map(p => typeof p === 'string' ? utf.encode(p) : new Uint8Array(p)), out = new Uint8Array(all.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of all) { out.set(p, at); at += p.length; } return out; };
async function hkdf(salt, secret, info, n) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: glue(info) }, key, n * 8));
}
// Verschlüsselt text für ein Gerät (aes128gcm). own und salt gibt nur der Test vor
export async function lock(text, p256dh, auth, own, salt = crypto.getRandomValues(new Uint8Array(16))) {
  own ??= await crypto.subtle.generateKey(P256, true, ['deriveBits']);
  const theirs = bytes(p256dh), pub = await crypto.subtle.exportKey('raw', own.publicKey);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, P256, false, []) }, own.privateKey, 256);
  const secret = await hkdf(bytes(auth), shared, glue('WebPush: info\0', theirs, pub), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, 'Content-Encoding: aes128gcm\0', 16), 'AES-GCM', false, ['encrypt']);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: await hkdf(salt, secret, 'Content-Encoding: nonce\0', 12) }, key, glue(text, [2]));
  return glue(salt, [0, 0, 16, 0, 65], pub, data); // Satzlänge 4096, dann unser Schlüssel für diese eine Meldung
}

export class Push {
  constructor(friends) {
    this.f = friends; this.s = friends.s; this.sql = friends.sql; this.tickets = new Map(); this.pair = null;
    // off: diese Arten will das Gerät nicht
    this.sql.exec(`CREATE TABLE IF NOT EXISTS push (session TEXT PRIMARY KEY, account INTEGER, endpoint TEXT UNIQUE, p256dh TEXT, auth TEXT, off TEXT DEFAULT '', at INTEGER) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS push_account ON push (account);`);
  }
  one(...a) { return this.s.one(...a); }

  async make() {
    const old = () => this.one("SELECT v FROM meta WHERE k = 'vapid'")?.v;
    if (!old()) {
      const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const v = JSON.stringify({ key: b64(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) });
      this.sql.exec("INSERT OR IGNORE INTO meta VALUES ('vapid', ?)", v);
    }
    const { key, jwk } = JSON.parse(old());
    return { key, sign: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  }
  keys() { return this.pair ??= this.make().catch(e => { this.pair = null; throw e; }); }
  // Ausweis für den Dienst, gilt 12 Stunden und wird so lange weiterbenutzt
  async ticket(origin) {
    const { key, sign } = await this.keys(), now = Date.now(), old = this.tickets.get(origin);
    if (old?.until > now) return old.text;
    const part = o => b64(utf.encode(JSON.stringify(o))), head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp: Math.floor(now / 1000) + 43_200, sub: this.s.env.SITE })}`;
    const text = `vapid t=${head}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sign, utf.encode(head)))}, k=${key}`;
    this.tickets.set(origin, { text, until: now + DAY / 4 }); return text;
  }

  // Ergebnis: Antwort vom Dienst. Kennt er die Adresse nicht mehr, vergessen wir sie auch.
  async send(d, m, ttl = 3 * DAY) {
    const res = await fetch(d.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000), body: await lock(JSON.stringify(m), d.p256dh, d.auth),
      headers: { authorization: await this.ticket(new URL(d.endpoint).origin), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl / 1000), urgency: 'high' } });
    await res.body?.cancel();
    if (res.status === 404 || res.status === 410) this.sql.exec('DELETE FROM push WHERE endpoint = ?', d.endpoint);
    else if (!res.ok) console.warn('Push', new URL(d.endpoint).host, res.status);
    return res.status;
  }
  // Bescheid an alle Geräte dieses Accounts, die das wollen. Wer die Seite gerade vor sich hat, sieht es dort.
  // write(games) liefert { title, body, tag, hash }: gleicher tag ersetzt die alte Meldung, hash ist die Stelle auf der Seite
  tell(id, kind, write) {
    if (this.f.looks(id)) return;
    const to = this.sql.exec('SELECT p.* FROM push p JOIN sessions s ON s.hash = p.session WHERE p.account = ? AND s.until > ?', id, Date.now()).toArray().filter(d => !d.off.split(',').includes(kind));
    if (to.length) this.s.ctx.waitUntil(this.s.list(DAY).catch(() => this.s.ids).then(games => {
      const m = write(games ?? new Map()), text = [...m.body.replace(/\s+/g, ' ')];
      m.body = text.length > 200 ? text.slice(0, 198).join('') + ' …' : text.join('');
      return Promise.all(to.map(d => this.send(d, m, kind === 'room' ? 15 * MIN : undefined).catch(e => console.warn('Push', e.message))));
    }).catch(e => console.error(e)));
  }
  drop(id) { this.sql.exec('DELETE FROM push WHERE account = ?', id); }
  tidy() { this.sql.exec('DELETE FROM push WHERE session NOT IN (SELECT hash FROM sessions)'); }

  // Nur unsere vier Dienste, sonst könnte man den Server irgendwohin schicken. PUSH_HOST nur zum Testen
  check({ endpoint, p256dh, auth }) {
    try {
      const u = new URL(endpoint), test = this.s.env.PUSH_HOST;
      if (endpoint.length <= 1000 && !u.username && (u.protocol === 'https:' && !u.port && HOSTS.test(u.hostname) || test && u.host === test)
        && bytes(p256dh).length === 65 && bytes(p256dh)[0] === 4 && bytes(auth).length === 16) return u.href;
    } catch { /* kaputt */ }
    fail(400, 'Mit diesem Browser klappen Benachrichtigungen leider nicht');
  }
  async route(method, path, body, me) {
    const mine = () => this.one('SELECT * FROM push WHERE session = ?', me.session);
    if (method === 'PUT' && path === 'push') {
      this.s.limit(`pu:${me.id}`, 60, 60 * MIN);
      const url = this.check(body), off = KINDS.filter(k => Array.isArray(body.off) && body.off.includes(k)).join();
      await crypto.subtle.importKey('raw', bytes(body.p256dh), P256, false, []).catch(() => fail(400, 'Mit diesem Browser klappen Benachrichtigungen leider nicht'));
      if (!this.one('SELECT 1 x FROM sessions WHERE hash = ?', me.session)) fail(401, 'Du bist nicht mehr angemeldet');
      this.sql.exec('DELETE FROM push WHERE endpoint = ? OR session = ?', url, me.session); // vorher war hier vielleicht jemand anderes angemeldet
      this.sql.exec('INSERT INTO push VALUES (?, ?, ?, ?, ?, ?, ?)', me.session, me.id, url, body.p256dh, body.auth, off, Date.now());
    } else if (method === 'DELETE' && path === 'push') this.sql.exec('DELETE FROM push WHERE session = ?', me.session);
    else if (method === 'POST' && path === 'push/test') {
      const d = mine() ?? fail(409, 'Schalte die Benachrichtigungen erst ein');
      this.s.limit(`pt:${me.id}`, 10, 10 * MIN);
      const status = await this.send(d, { title: 'Plyon Games', body: 'Es klappt. So sieht es aus, wenn dir jemand schreibt.', tag: 'probe', hash: '' }, MIN).catch(e => { console.warn('Push', e.message); return 0; });
      if (status === 404 || status === 410) fail(410, 'Dein Browser hat die Benachrichtigungen beendet. Schalte sie noch mal ein.');
      if (status < 200 || status > 299) fail(502, `Der Dienst von deinem Browser nimmt die Meldung gerade nicht an${status ? ` (${status})` : ''}. Versuch es später noch mal.`);
    } else if (method !== 'GET' || path !== 'push') fail(404, 'Nicht gefunden');
    const d = mine();
    return { key: (await this.keys()).key, endpoint: d?.endpoint ?? '' };
  }
}
