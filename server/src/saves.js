// Spielstände im Account: je Spiel ein Paket, dazu "seite" für Favoriten, Spielzeit und Einstellungen. Was darin steht, weiß nur der Browser (assets/staende.js).
// Gehört zum Store. In die Sicherung kommen sie nicht: Jedes Gerät hat selbst noch eine Fassung und schickt sie wieder her.
import { MIN, DAY, fail } from './util.js';

export const BODY = 1_500_000; // so lang darf eine Anfrage sein
const ONE = 1_000_000, ALL = 8_000_000, MANY = 600; // Zeichen je Paket und je Account, Pakete je Account
const ID = /^(?!.*\.\.)(seite|[\p{L}\p{N} ._'()+&!-]+(\/[\p{L}\p{N} ._'()+&!-]+)+)$/u;

export class Saves {
  constructor(store) {
    this.s = store; this.sql = store.sql;
    // rev: Fassung, zugleich die Zeit. device: von welchem Gerät sie kam
    this.sql.exec('CREATE TABLE IF NOT EXISTS saves (account INTEGER, id TEXT, rev INTEGER, device TEXT, size INTEGER, data TEXT, PRIMARY KEY (account, id))');
  }
  one(...a) { return this.s.one(...a); }
  drop(id) { this.sql.exec('DELETE FROM saves WHERE account = ?', id); }

  route(method, path, body, query, me) {
    const { s, sql } = this;
    if (method === 'GET' && !path) { // was es gibt: { id: [Fassung, Gerät] }
      const rows = query.id ? sql.exec('SELECT id, rev, device FROM saves WHERE account = ? AND id = ?', me.id, query.id) : sql.exec('SELECT id, rev, device FROM saves WHERE account = ?', me.id);
      return { list: Object.fromEntries(rows.toArray().map(r => [r.id, [r.rev, r.device]])) };
    }
    if (method === 'POST' && path === '/load') { // so viele, wie in eine Antwort passen, den Rest fragt der Browser noch mal
      if (!Array.isArray(body.ids) || body.ids.length > MANY) fail(400, 'Das geht so nicht');
      s.limit(`sl:${me.id}`, 300, 10 * MIN);
      const list = {}; let sum = 0;
      for (const id of body.ids) {
        const r = typeof id === 'string' && this.one('SELECT rev, device, size, data FROM saves WHERE account = ? AND id = ?', me.id, id);
        if (!r) continue;
        if (sum && sum + r.size > BODY) break;
        sum += r.size; list[id] = { rev: r.rev, device: r.device, data: r.data };
      }
      return { list };
    }
    if (method === 'PUT' && !path || method === 'POST' && path === '/schnell') {
      const { device, list } = body;
      if (!/^[0-9a-f]{16}$/.test(device) || !Array.isArray(list) || !list.length || list.length > MANY) fail(400, 'Das geht so nicht');
      for (const p of list) {
        if (typeof p?.id !== 'string' || p.id.length > 160 || !ID.test(p.id) || !Number.isInteger(p.base) || typeof p.data !== 'string' || !/^[pg]/.test(p.data)) fail(400, 'Das geht so nicht');
        if (p.data.length > ONE) fail(413, 'Dieser Spielstand ist zu groß');
      }
      s.limit(`ss:${me.id}`, 200, 10 * MIN); s.limit('staende', 15_000, DAY); // der kostenlose Plan schreibt 100000 Zeilen am Tag
      const saved = {}, other = {};
      s.ctx.storage.transactionSync(() => {
        const has = this.one('SELECT COUNT(*) n, COALESCE(SUM(size), 0) size FROM saves WHERE account = ?', me.id);
        for (const { id, base, data } of list) {
          const old = this.one('SELECT rev, device, size FROM saves WHERE account = ? AND id = ?', me.id, id);
          // Kam die Fassung hier von einem anderen Gerät und kennt dieses sie noch nicht, entscheidet der Browser. Eigene ältere darf es immer ersetzen.
          if (old && old.rev !== base && old.device !== device) { other[id] = { rev: old.rev, device: old.device, data: this.one('SELECT data FROM saves WHERE account = ? AND id = ?', me.id, id).data }; continue; }
          has.n += old ? 0 : 1; has.size += data.length - (old?.size ?? 0);
          if (has.n > MANY || has.size > ALL) fail(413, 'Der Platz für deine Spielstände ist voll');
          const rev = Math.max(Date.now(), (old?.rev ?? 0) + 1);
          sql.exec('INSERT INTO saves VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET rev = excluded.rev, device = excluded.device, size = excluded.size, data = excluded.data', me.id, id, rev, device, data.length, data);
          saved[id] = rev;
        }
      });
      if (Object.keys(saved).length) s.friends.tell([me.id], { t: 'save', device, ids: Object.keys(saved) }); // die anderen offenen Geräte holen es sich gleich
      return { saved, other };
    }
    fail(404, 'Nicht gefunden');
  }
}
