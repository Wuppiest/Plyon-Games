// Freunde herausfordern: "Schlag meine 4.200 Punkte in Ikarus". Gehört zu social.js, die Karte dazu ist eine Nachricht im Chat (chat.duel), das Ergebnis eine zweite (res = 1).
// a hat die Punkte vorgelegt, b will sie in drei Tagen schlagen, so oft er will. Gleich viel reicht nicht. Wer verliert, kann einmal Revanche verlangen.
// Punkte liegen wie in scores so da, dass mehr immer besser ist (Zeiten negativ). Prüfen kann der Server sie nicht.
import { DAY, MIN, fail } from './util.js';

const TIME = 3 * DAY, MOST = 10; // so viele laufen zwischen zwei Freunden höchstens in eine Richtung

export class Duels {
  constructor(social) {
    this.c = social; this.s = social.s; this.sql = social.sql;
    // won: 0 läuft, 1 a hat gewonnen, 2 b. how: '' geschlagen, zeit, auf (aufgegeben). rev: ist eine Revanche, next: Revanche gab es schon
    this.sql.exec(`CREATE TABLE IF NOT EXISTS duels (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT, mode TEXT, low INTEGER, a INTEGER, b INTEGER, pa INTEGER, pb INTEGER, at INTEGER, until INTEGER, won INTEGER DEFAULT 0, how TEXT DEFAULT '', rev INTEGER DEFAULT 0, next INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS duels_a ON duels (a, won);
      CREATE INDEX IF NOT EXISTS duels_b ON duels (b, won);`);
  }
  one(...a) { return this.s.one(...a); }
  // So sieht es einer der beiden. mine: Ich habe vorgelegt. got: bester Versuch dagegen
  view(d, me) {
    if (typeof d === 'number') d = this.one('SELECT * FROM duels WHERE id = ?', d);
    if (!d) return null;
    const value = p => d.low ? -p : p, mine = d.a === me, quiet = mine && !d.won && this.c.hidden(d.b); // wer nicht zeigt, was er spielt, verrät auch keine Versuche
    return { id: d.id, game: d.game, mode: d.mode, mine, score: value(d.pa), got: d.pb === null || quiet ? null : value(d.pb), until: d.until, won: d.won ? (d.won === 1) === mine : null, how: d.how, rev: !!d.rev, next: !!d.next };
  }
  // Alles, was für mich noch läuft
  open(me) {
    return this.sql.exec('SELECT d.*, x.gid FROM duels d JOIN accounts x ON x.id = CASE WHEN d.a = ? THEN d.b ELSE d.a END WHERE d.won = 0 AND (d.a = ? OR d.b = ?) ORDER BY d.id DESC', me, me, me).toArray().map(d => ({ gid: d.gid, ...this.view(d, me) }));
  }
  tell(id) {
    const d = this.one('SELECT * FROM duels WHERE id = ?', id), gid = x => this.one('SELECT gid FROM accounts WHERE id = ?', x)?.gid;
    if (d) for (const [me, other] of [[d.a, d.b], [d.b, d.a]]) this.c.f.tell([me], { t: 'duel', gid: gid(other), d: this.view(d, me) });
    return d;
  }
  // Dieselbe Zeile wie lineFor() in assets/duell.js, für die Benachrichtigung
  line(id, me, res, games) {
    const d = this.view(id, me), g = games.get(d?.game), title = g?.title ?? 'einem Spiel';
    if (!d) return 'Herausforderung';
    if (res) return `${d.won ? 'Du hast' : 'hat'} gewonnen: ${g?.title ?? 'Herausforderung'}`;
    if (d.rev) return `will Revanche in ${title}`;
    const s = Math.floor(d.score / 1000), two = n => String(n).padStart(2, '0'), time = `${s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${two(s % 60)},${two(Math.floor(d.score % 1000 / 10))}`;
    return g?.board?.low ? `Schlag meine Zeit ${time} in ${title}` : `Schlag meine ${String(d.score).replace(/\B(?=(\d{3})+$)/g, '.')} ${g?.board?.unit ?? 'Punkte'} in ${title}`;
  }
  // from: wer die Karte schickt, bei einer Revanche ist das b
  start(game, mode, low, a, b, pa, from, rev) {
    if (this.one('SELECT 1 x FROM duels WHERE won = 0 AND a = ? AND b = ? AND game = ? AND mode = ?', a, b, game, mode)) fail(409, 'Diese Herausforderung läuft schon');
    if (this.one('SELECT COUNT(*) n FROM duels WHERE won = 0 AND a = ? AND b = ?', a, b).n >= MOST) fail(409, 'Zwischen euch laufen gerade schon genug Herausforderungen');
    this.s.limit(`du:${from}`, 40, 60 * MIN); this.s.limit('duelle', 3000, DAY);
    const { id } = this.one('INSERT INTO duels (game, mode, low, a, b, pa, at, until, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', game, mode, low ? 1 : 0, a, b, pa, Date.now(), Date.now() + TIME, rev ? 1 : 0);
    this.tell(id); this.c.post(a, b, from, 'Herausforderung', id);
    return this.view(id, from);
  }
  finish(id, won, how, from) {
    this.sql.exec('UPDATE duels SET won = ?, how = ? WHERE id = ?', won, how, id);
    const d = this.tell(id); this.c.post(d.a, d.b, from, 'Herausforderung vorbei', id, 1);
  }

  async route(method, path, body, me) {
    if (method !== 'POST') fail(404, 'Nicht gefunden');
    if (path === 'duel') {
      const { game, score } = body, mode = body.mode ?? '';
      this.c.friend(me, body.gid);
      const low = await this.s.board(game, mode), other = this.c.friend(me, body.gid); // während board() kann die Freundschaft vorbei sein
      if (!Number.isInteger(score) || score < 1 || score > 1e9) fail(400, 'Diese Punktzahl geht nicht');
      return this.start(game, mode, low, me.id, other.id, low ? -score : score, me.id);
    }
    const [, id, what] = path.match(/^duel\/(\d{1,15})(?:\/(stop|again))?$/) ?? [], d = id && this.one('SELECT * FROM duels WHERE id = ? AND (a = ? OR b = ?)', Number(id), me.id, me.id);
    if (!d) fail(404, 'Diese Herausforderung gibt es nicht mehr');
    if (what === 'again') { // Verlierer will noch mal: Jetzt gilt, was der Gewinner geschafft hat
      const [winner, points] = d.won === 1 ? [d.a, d.pa] : [d.b, d.pb];
      if (!d.won || winner === me.id) fail(400, 'Revanche geht nur, wenn du verloren hast');
      if (d.next) fail(409, 'Die Revanche gab es schon');
      const v = this.start(d.game, d.mode, d.low, winner, me.id, points, me.id, true);
      this.sql.exec('UPDATE duels SET next = 1 WHERE id = ?', d.id); this.tell(d.id);
      return v;
    }
    if (d.b !== me.id) fail(403, 'Das ist deine eigene Herausforderung');
    if (d.won) return this.view(d, me.id); // schon entschieden, zum Beispiel auf einem anderen Gerät
    if (what === 'stop') this.finish(d.id, 1, 'auf', me.id);
    else {
      const { score } = body;
      if (!Number.isInteger(score) || score < 1 || score > 1e9) fail(400, 'Diese Punktzahl geht nicht');
      this.s.limit(`dv:${me.id}`, 200, 10 * MIN);
      const pts = d.low ? -score : score;
      if (d.pb === null || pts > d.pb) this.sql.exec('UPDATE duels SET pb = ? WHERE id = ?', pts, d.id);
      if (pts > d.pa) this.finish(d.id, 2, '', me.id); else this.tell(d.id);
    }
    return this.view(d.id, me.id);
  }

  end(x, y) { this.sql.exec('DELETE FROM duels WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', x, y, y, x); }
  drop(id) { this.sql.exec('DELETE FROM duels WHERE a = ? OR b = ?', id, id); }
  // Jede Stunde: Zeit um, dann hat gewonnen, wer vorgelegt hat. Entschiedenes verschwindet, wenn es im Chat nicht mehr steht.
  tidy() {
    for (const { id } of this.sql.exec('SELECT id FROM duels WHERE won = 0 AND until <= ?', Date.now()).toArray()) this.finish(id, 1, 'zeit', 0);
    this.sql.exec('DELETE FROM duels WHERE won > 0 AND NOT EXISTS (SELECT 1 FROM chat WHERE chat.duel = duels.id)');
  }
}
