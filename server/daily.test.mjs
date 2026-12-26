// Spiel des Tages ohne laufenden Server: Zeitumstellung, Auslosen über viele Tage, Abrechnung um Mitternacht
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
registerHooks({ resolve: (s, c, next) => s.startsWith('cloudflare:') ? { url: 'data:text/javascript,export class DurableObject{};export const connect=0', shortCircuit: true } : next(s, c) });
const { Daily, before, dayOf, left } = await import('./src/daily.js');

test('Mitternacht in Deutschland, auch bei der Zeitumstellung', () => {
  for (const [t, day, end] of [['2026-12-25T22:59:59.500Z', '2026-12-25', '2026-12-25T23:00:00.000Z'], ['2026-07-01T22:00:00Z', '2026-07-02', '2026-07-02T22:00:00.000Z'],
    ['2026-03-28T23:30:00Z', '2026-03-29', '2026-03-29T22:00:00.000Z'], ['2026-10-24T22:30:00Z', '2026-10-25', '2026-10-25T23:00:00.000Z'], ['2026-10-25T12:00:00Z', '2026-10-25', '2026-10-25T23:00:00.000Z']]) {
    const at = Date.parse(t); assert.equal(dayOf(at), day); assert.equal(new Date(at + left(at)).toISOString(), end, t);
  }
  assert.equal(before('2026-03-01'), '2026-02-28');
});

test('Auslosen und Abrechnen', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-24T12:00:00Z') });
  const db = new DatabaseSync(':memory:'), sql = { exec(q, ...a) { if (q.trim().startsWith('CREATE') || !a.length && !/^\s*SELECT/.test(q)) { db.exec(q); return { toArray: () => [] }; } const r = db.prepare(q).all(...a).map(x => ({ ...x })); return { toArray: () => r }; } };
  db.exec("CREATE TABLE accounts (id INTEGER PRIMARY KEY, nick TEXT, ban INTEGER DEFAULT 0); INSERT INTO accounts (id, nick) VALUES (1, 'Ada'), (2, 'Bo'), (3, 'Cy')");
  const games = new Map([...'abcdef'].map(x => ['m/' + x, { board: { unit: 'Zeit', low: true }, area: 'modern', day: '' }]).concat([...'xyz'].map(x => ['a/' + x, { board: { unit: 'Punkte' }, area: 'arcade', day: 'k' }]), [['a/nie', { board: {}, area: 'arcade' }]]));
  const store = { sql, one: (q, ...a) => sql.exec(q, ...a).toArray()[0], list: async () => games, limit() {}, friends: { users: () => '' } }, d = new Daily(store);
  const get = (u = '') => d.route('GET', {}, {}, null, u, 'w'), post = (u, id, score, mode = '') => get().then(n => d.route('POST', { id, score, mode, day: n.day }, {}, () => {}, 'acc:' + u, 'w'));

  let n = await get(); const first = n.areas.modern.id;
  assert.deepEqual([n.day, (await get()).areas.modern.id, n.areas.modern.last], ['2026-12-24', first, null]);
  await post(1, first, 9000); await post(2, first, 7000); await post(3, first, 5000); await post(1, n.areas.arcade.id, 10, 'k');
  db.exec('UPDATE accounts SET ban = 9999999999999 WHERE id = 3'); // gesperrt: zählt nicht
  t.mock.timers.setTime(Date.parse('2026-12-24T23:00:01Z'));
  n = await get('acc:2');
  assert.deepEqual([n.day, n.areas.modern.last, n.areas.arcade.last.name, n.areas.modern.count], ['2026-12-25', { id: first, mode: '', name: 'Bo', score: 7000, mine: true }, 'Ada', 0]);
  assert.deepEqual([d.wins(1), d.wins(2), d.wins(3), db.prepare('SELECT COUNT(*) n FROM daily').get().n], [1, 1, 0, 0]);
  await assert.rejects(d.route('POST', { id: first, score: 5, mode: '', day: '2026-12-24' }, {}, () => {}, 'acc:1', 'w'), e => e.status === 409);

  // Erst kommen alle einmal dran, danach nie dasselbe zweimal hintereinander. Spiele ohne "day" nie.
  const seen = { modern: [first, n.areas.modern.id], arcade: [] };
  for (let i = 1; i < 40; i++) { t.mock.timers.setTime(Date.parse('2026-12-25T12:00:00Z') + i * 864e5); n = await get(); for (const a in seen) seen[a].push(n.areas[a].id); }
  assert.equal(new Set(seen.modern.slice(0, 6)).size, 6); assert.ok(!seen.arcade.includes('a/nie'));
  for (const l of Object.values(seen)) assert.ok(l.every((g, i) => g !== l[i + 1]));

  // Fliegt das Spiel mittendrin von der Seite, wird neu gelost. Niemand hat gespielt: kein Sieger. Account weg: Sieg weg.
  games.delete(n.areas.arcade.id); const neu = await get(); assert.notEqual(neu.areas.arcade.id, n.areas.arcade.id); assert.equal(neu.areas.modern.id, n.areas.modern.id);
  assert.equal(neu.areas.modern.last, null); d.drop('acc:1'); assert.equal(d.wins(1), 0);
});

test('Herausforderungen laufen nach drei Tagen ab', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-24T12:00:00Z') });
  const db = new DatabaseSync(':memory:'), sql = { exec(q, ...a) { if (!a.length && !/^\s*SELECT/.test(q)) { db.exec(q); return { toArray: () => [] }; } const r = db.prepare(q).all(...a).map(x => ({ ...x })); return { toArray: () => r }; } };
  // So sah die Tabelle vor den Herausforderungen aus: Die neuen Spalten müssen dazukommen, alte Nachrichten bleiben
  db.exec("CREATE TABLE accounts (id INTEGER PRIMARY KEY, gid TEXT); INSERT INTO accounts VALUES (1, 'eins'), (2, 'zwei'); CREATE TABLE chat (id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER, b INTEGER, sender INTEGER, text TEXT, at INTEGER); INSERT INTO chat (a, b, sender, text, at) VALUES (1, 2, 1, 'alt', 1)");
  const { Social } = await import('./src/social.js'), raus = [], bell = [], store = { sql, one: (q, ...a) => sql.exec(q, ...a).toArray()[0], limit() {} };
  const s = new Social({ s: store, sql, bell: { tell: (id, kind) => bell.push([id, kind]) }, tell: (ids, m) => raus.push([...ids, m]) }), d = s.duels; new Social({ s: store, sql, tell() {} });
  const alt = db.prepare('SELECT * FROM chat').all(); assert.deepEqual([alt.length, alt[0].text, alt[0].duel], [1, 'alt', null]);
  d.start('x/zeit', '', true, 1, 2, -5000, 1); d.tidy(); assert.equal(d.open(2).length, 1); assert.deepEqual([d.open(2)[0].score, d.open(2)[0].mine], [5000, false]);
  t.mock.timers.setTime(Date.parse('2026-12-27T12:00:01Z')); raus.length = 0; d.tidy();
  assert.deepEqual(bell, [[2, 'duel'], [2, 'duel'], [1, 'duel']]); // Karte an den einen, das Ergebnis an beide
  assert.equal(d.open(2).length, 0); const zu = id => raus.find(([x, m]) => x === id && m.t === 'msg')[1].m;
  assert.deepEqual([zu(1).res, zu(1).duel.won, zu(1).duel.how, zu(2).duel.won, zu(2).mine], [true, true, 'zeit', false, false]);
  d.tidy(); assert.equal(db.prepare('SELECT COUNT(*) n FROM duels').get().n, 1); db.exec('DELETE FROM chat'); d.tidy(); assert.equal(db.prepare('SELECT COUNT(*) n FROM duels').get().n, 0);
});
