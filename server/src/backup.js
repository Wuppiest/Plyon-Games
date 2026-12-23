import { DurableObject } from 'cloudflare:workers';
import { DAY } from './util.js';

const KEEP = 14, PART = 400_000; // Tage; Zeichen je Zeile, weil eine Zeile höchstens 2 MB fasst

// Tägliche Sicherungen, bewusst in einer eigenen Datenbank neben der eigentlichen
export class Backup extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, at INTEGER, info TEXT) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS parts (day TEXT, n INTEGER, data TEXT, PRIMARY KEY (day, n)) WITHOUT ROWID;`);
  }
  save(day, text, info) {
    this.ctx.storage.transactionSync(() => {
      const old = new Date(Date.parse(day) - KEEP * DAY).toISOString().slice(0, 10);
      for (const t of ['days', 'parts']) this.sql.exec(`DELETE FROM ${t} WHERE day = ? OR day <= ?`, day, old);
      for (let n = 0; n * PART < text.length; n++) this.sql.exec('INSERT INTO parts VALUES (?, ?, ?)', day, n, text.slice(n * PART, (n + 1) * PART));
      this.sql.exec('INSERT INTO days VALUES (?, ?, ?)', day, Date.now(), info);
    });
  }
  list() { return this.sql.exec('SELECT * FROM days ORDER BY day DESC').toArray(); }
  load(day) { return this.sql.exec('SELECT data FROM parts WHERE day = ? ORDER BY n', day).toArray().map(p => p.data).join(''); }
}
