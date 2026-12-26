// Spiel des Tages: je Bereich eins, ausgelost aus den Spielen mit "day" in games.json (Modus, der zählt).
// Der Tag wechselt um Mitternacht in Deutschland. Dann steht der Sieger fest und die Liste des Tages wird gelöscht.
import { join, userOfAccount } from './accounts.js';
import { DAY, MIN, fail } from './util.js';

const AREAS = ['modern', 'arcade'], TOP = 10;
const uhr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const parts = at => Object.fromEntries(uhr.formatToParts(at).map(p => [p.type, p.value]));
export const dayOf = at => { const p = parts(at); return `${p.year}-${p.month}-${p.day}`; };
export const before = day => new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);
// So viele Millisekunden bis Mitternacht, auch an Tagen mit 23 oder 25 Stunden
export function left(at) {
  const p = parts(at), day = dayOf(at);
  let end = at - at % 1000 + DAY - (p.hour * 3600 + p.minute * 60 + +p.second) * 1000;
  while (dayOf(end) === day) end += 60 * MIN;
  while (dayOf(end - 1000) !== day) end -= 60 * MIN;
  return end - at;
}

export class Daily {
  constructor(store) {
    this.s = store; this.sql = store.sql; this.closed = '';
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS days (day TEXT, area TEXT, game TEXT, mode TEXT, winner TEXT, pts INTEGER, PRIMARY KEY (day, area)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS daily (day TEXT, game TEXT, user TEXT, pts INTEGER, at INTEGER, PRIMARY KEY (day, game, user)) WITHOUT ROWID;`);
  }
  free() { return `COALESCE(a.ban, 0) <= ${Date.now()}`; } // Gesperrte zählen so lange nicht mit

  async route(method, body, query, signed, user, who) {
    const now = await this.today();
    if (method === 'GET') return { day: now.day, left: left(Date.now()), areas: Object.fromEntries(now.list.map(d => [d.area, this.show(d, user, true)])) };
    signed();
    const d = now.list.find(x => x.game === (body.id ?? query.id));
    if (method === 'POST') {
      if (!d || body.day !== now.day) fail(409, 'Das Spiel des Tages hat gewechselt');
      const { score } = body;
      if ((body.mode ?? '') !== d.mode) fail(400, 'Heute zählt ein anderer Modus');
      if (!Number.isInteger(score) || score < 1 || score > 1e9) fail(400, 'Diese Punktzahl geht nicht');
      this.s.limit(`t:${who}`, 60, 10 * MIN); this.s.limit('tagespunkte', 8000, DAY);
      this.sql.exec('INSERT INTO daily VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET at = CASE WHEN excluded.pts > pts THEN excluded.at ELSE at END, pts = MAX(pts, excluded.pts)', now.day, d.game, user, d.low ? -score : score, Date.now());
      return this.show(d, user);
    }
    if (method === 'DELETE') {
      if (!d) fail(409, 'Das Spiel des Tages hat gewechselt');
      this.sql.exec('DELETE FROM daily WHERE day = ? AND game = ? AND user = ?', now.day, d.game, user);
      return this.show(d, user);
    }
    fail(404, 'Nicht gefunden');
  }

  // Die Spiele von heute. Beim ersten Aufruf am Tag wird abgerechnet und ausgelost.
  async today() {
    const day = dayOf(Date.now()), games = await this.s.list(this.closed === dayOf(Date.now()) ? 60 * MIN : MIN);
    this.close(day);
    const have = new Map(this.sql.exec('SELECT area, game, mode FROM days WHERE day = ?', day).toArray().map(d => [d.area, d]));
    for (const area of AREAS) {
      const old = have.get(area), g = old && games.get(old.game);
      if (g?.board && g.area === area) continue;
      if (old) { this.sql.exec('DELETE FROM daily WHERE day = ? AND game = ?', day, old.game); this.sql.exec('DELETE FROM days WHERE day = ? AND area = ?', day, area); have.delete(area); } // Spiel gibt es nicht mehr
      const pick = this.pick(area, games);
      if (!pick) continue;
      const mode = games.get(pick).day;
      this.sql.exec('INSERT INTO days (day, area, game, mode) VALUES (?, ?, ?, ?)', day, area, pick, mode);
      have.set(area, { area, game: pick, mode });
    }
    return { day, list: [...have.values()].map(d => ({ ...d, day, low: !!games.get(d.game).board.low })) };
  }
  // Erst kommen alle dran, die noch nie oder am längsten nicht mehr dran waren
  pick(area, games) {
    const last = new Map(this.sql.exec('SELECT game, MAX(day) AS day FROM days WHERE area = ? GROUP BY game', area).toArray().map(d => [d.game, d.day]));
    const all = [...games].filter(([, g]) => g.area === area && typeof g.day === 'string').map(([id]) => id), fresh = all.filter(id => !last.has(id));
    const pool = fresh.length ? fresh : all.sort((a, b) => last.get(a) < last.get(b) ? -1 : 1).slice(0, Math.max(1, all.length >> 2));
    return pool[Math.random() * pool.length | 0];
  }
  // Vergangene Tage: Sieger festhalten, die Listen löschen
  close(day) {
    if (this.closed === day) return;
    for (const d of this.sql.exec('SELECT day, area, game FROM days WHERE day < ? AND winner IS NULL', day).toArray()) {
      const best = this.s.one(`SELECT s.user, s.pts FROM daily s ${join('s')} WHERE s.day = ? AND s.game = ? AND ${this.free()} ORDER BY s.pts DESC, s.at LIMIT 1`, d.day, d.game);
      this.sql.exec('UPDATE days SET winner = ?, pts = ? WHERE day = ? AND area = ?', best?.user ?? '', best?.pts ?? 0, d.day, d.area);
    }
    this.sql.exec('DELETE FROM daily WHERE day < ?', day);
    this.closed = day;
  }

  show(d, user, all) {
    const rows = this.sql.exec(`SELECT a.nick AS name, s.user, s.pts, s.user = ? AS mine FROM daily s ${join('s')} WHERE s.day = ? AND s.game = ? AND a.id IS NOT NULL AND ${this.free()} ORDER BY s.pts DESC, s.at`, user || '-', d.day, d.game).toArray();
    const score = r => Math.abs(r.pts), users = this.s.friends.users(user), mates = users && new Set(JSON.parse(users));
    const list = l => { const at = l.findIndex(r => r.mine); return { count: l.length, top: l.slice(0, TOP).map(r => ({ name: r.name, score: score(r), mine: !!r.mine })), me: at < 0 ? null : { score: score(l[at]), rank: at + 1 } }; };
    const out = { id: d.game, mode: d.mode, ...list(rows), ...(mates && { friends: list(rows.filter(r => mates.has(r.user))) }) };
    if (!all) return out;
    const y = this.s.one(`SELECT s.game, s.mode, s.pts, a.nick AS name, s.user = ? AS mine FROM (SELECT *, winner AS user FROM days WHERE day = ? AND area = ?) s ${join('s')} WHERE a.id IS NOT NULL AND ${this.free()}`, user || '-', before(d.day), d.area);
    return { ...out, last: y ? { id: y.game, mode: y.mode, name: y.name, score: score(y), mine: !!y.mine } : null };
  }

  wins(account) { return this.s.one('SELECT COUNT(*) n FROM days WHERE winner = ?', userOfAccount(account)).n; }
  drop(user) { this.sql.exec('DELETE FROM daily WHERE user = ?', user); this.sql.exec("UPDATE days SET winner = '' WHERE winner = ?", user); }
}
