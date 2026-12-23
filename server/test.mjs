// Startet den Server lokal (wrangler dev) und spielt die wichtigsten Fälle durch: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8791, BASE = `http://127.0.0.1:${PORT}`, SITE = 'http://seite.test', KEY = 'ein-langes-passwort';
const user = c => c.repeat(40);

test('Sterne, Kommentare, Meldungen, Admin, Räume', { timeout: 60_000 }, async t => {
  const list = createServer((_, r) => r.end('[{"id":"arcade/snake","board":{"unit":"Punkte","modes":[["a","A"],["b","B"]]}},{"id":"geschick/climbup","board":{"unit":"Zeit","low":true}},{"id":"puzzle/memory"},{"id":"zu-zweit/duell","online":{"2":"a.html","3":"b.html"}}]')).listen(0);
  const dev = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--persist-to', mkdtempSync(join(tmpdir(), 'plyon-')), '--show-interactive-dev-session=false',
    '--var', `SITE:${SITE}`, '--var', `GAMES_URL:http://127.0.0.1:${list.address().port}/`, '--var', `ADMIN_KEY:${KEY}`], { detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  t.after(() => { try { process.kill(-dev.pid); } catch { /* schon weg */ } list.close(); });
  for (let i = 0; ; i++) { try { await fetch(BASE); break; } catch { if (i > 100) throw new Error('Server startet nicht'); await new Promise(r => setTimeout(r, 300)); } }

  const call = async (method, path, { as = user('a'), ip = '1.1.1.1', body, origin = SITE } = {}) => {
    const r = await fetch(`${BASE}/api/${path}`, { method, headers: { origin, 'cf-connecting-ip': ip, ...(as && { authorization: `Bearer ${as}` }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, cors: r.headers.get('access-control-allow-origin'), ...(await r.json().then(j => Array.isArray(j) ? { list: j } : j)) };
  };
  const rate = (stars, o) => call('PUT', 'rating', { ...o, body: { id: 'arcade/snake', stars } });
  const write = (text, o) => call('POST', 'comments', { ...o, body: { id: 'arcade/snake', name: 'Mia', text } });

  let r = await call('GET', 'game?id=arcade%2Fsnake', { as: '' });
  assert.deepEqual([r.status, r.cors, r.count, r.comments], [200, SITE, 0, []]);
  assert.equal((await call('GET', 'game?id=gibts%2Fnicht')).status, 404);

  await rate(5); r = await rate(2, { as: user('b') });
  assert.deepEqual([r.stars, r.average, r.count], [2, 3.5, 2]);
  r = await rate(4);
  assert.deepEqual([r.stars, r.average, r.count], [4, 3, 2]);
  for (const s of [0, 6, 2.5, '5', null]) assert.equal((await rate(s)).status, 400);
  assert.equal((await rate(5, { as: '' })).status, 401);
  assert.equal((await rate(5, { origin: 'https://boese.test' })).status, 403);
  assert.equal((await call('GET', 'game?id=arcade%2Fsnake', { origin: 'https://boese.test' })).cors, null);

  r = await write('  <b>Toll</b>\u202e\n\n\n\nweiter  ');
  assert.equal(r.comments[0].text, '<b>Toll</b>\n\nweiter');
  assert.equal(r.comments[0].mine, true);
  assert.equal('user' in r.comments[0], false);
  const id = r.comments[0].id;
  assert.equal((await write('<b>Toll</b>\n\nweiter')).status, 409);
  for (const x of ['', 'x'.repeat(301), 'schau auf www.spam.de', 5]) assert.equal((await write(x)).status, 400);
  assert.equal((await call('POST', 'comments', { body: { id: 'arcade/snake', name: '', text: 'a' } })).status, 400);
  assert.equal((await call('DELETE', `comments/${id}`, { as: user('b') })).status, 404);

  // Drei Meldungen vom selben Anschluss zählen einmal
  for (const c of 'bcd') await call('POST', `comments/${id}/report`, { as: user(c), ip: '2.2.2.2' });
  const seen = async () => (await call('GET', 'game?id=arcade%2Fsnake', { as: user('e') })).comments.length;
  assert.equal(await seen(), 1);
  for (const n of [3, 4]) await call('POST', `comments/${id}/report`, { as: user('b'), ip: `2.2.2.${n}` });
  assert.equal(await seen(), 0);

  assert.equal((await call('GET', 'admin/comments', { as: 'falsch' })).status, 401);
  r = await call('GET', 'admin/comments?reported=1', { as: KEY });
  assert.deepEqual([r.list.length, r.list[0].reports, r.list[0].hidden], [1, 3, 1]);
  await call('POST', `admin/comments/${id}`, { as: KEY, origin: BASE });
  assert.equal(await seen(), 1);
  r = await call('GET', 'admin/backup', { as: KEY });
  assert.deepEqual([r.ratings.length, r.comments.length], [2, 1]);
  assert.deepEqual((await call('GET', 'totals', { as: '' }))['arcade/snake'], [3, 2]);

  // Problem melden: landet nur in der Verwaltung, ohne Kennung
  const bug = (text, o = {}) => call('POST', 'bugs', { ip: '4.4.4.4', ...o, body: { id: 'arcade/snake', text, info: 'iPhone\nFehler: x', ...o.body } });
  assert.equal((await bug('Bild steht')).ok, true);
  for (const x of [bug(''), bug('x'.repeat(501)), bug('a', { body: { info: 'x'.repeat(1501) } })]) assert.equal((await x).status, 400);
  assert.equal((await bug('a', { body: { id: 'gibts/nicht' } })).status, 404);
  assert.equal((await call('GET', 'bugs')).status, 404);
  assert.equal((await call('GET', 'admin/bugs', { as: 'falsch' })).status, 401);
  r = await call('GET', 'admin/bugs', { as: KEY });
  assert.deepEqual([r.list.length, Object.keys(r.list[0]), r.list[0].text, r.list[0].info], [1, ['id', 'game', 'text', 'info', 'at'], 'Bild steht', 'iPhone\nFehler: x']);
  await call('DELETE', `admin/bugs/${r.list[0].id}`, { as: KEY, origin: BASE });
  assert.equal((await call('GET', 'admin/bugs', { as: KEY })).list.length, 0);
  for (let i = 0; i < 7; i++) r = await bug('Nr ' + i);
  assert.equal(r.status, 200); assert.equal((await bug('zu viel')).status, 429);

  // Bestenlisten: nur das beste Ergebnis zählt, bei Zeiten das kleinste
  const score = (n, o = {}) => call('POST', 'scores', { ...o, body: { id: 'arcade/snake', mode: 'a', name: 'Mia', score: n, ...o.body } });
  r = await score(50); assert.deepEqual([r.status, r.top, r.me], [200, [{ name: 'Mia', score: 50, mine: true }], { score: 50, rank: 1 }]);
  r = await score(80, { as: user('b'), body: { name: 'Tom' } }); assert.deepEqual([r.top.map(s => s.name), r.top[0].mine, r.top[1].mine, r.me.rank], [['Tom', 'Mia'], true, false, 1]);
  r = await score(20); assert.deepEqual(r.me, { score: 50, rank: 2 });
  r = await score(80, { body: { name: 'Mia 2' } }); assert.deepEqual([r.top.map(s => s.name), r.me], [['Tom', 'Mia 2'], { score: 80, rank: 2 }]); // gleich viel: wer zuerst da war
  for (let i = 0; i < 11; i++) r = await score(100 + i, { as: String(i % 10).repeat(39) + 'abcdefghijk'[i], ip: '3.3.3.3' });
  assert.deepEqual([r.top.length, r.top[0].score], [10, 110]);
  r = await call('GET', 'scores?id=arcade%2Fsnake&mode=a'); assert.deepEqual([r.top.length, r.me], [10, { score: 80, rank: 13 }]);
  assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=b', { as: '' })).top.length, 0);
  for (const b of [{ score: 0 }, { score: 1.5 }, { score: '9' }, { score: 2e9 }, { mode: 'x' }, { mode: null }, { mode: ['a'] }, { name: '' }, { name: 'www.spam.de' }, { id: 'puzzle/memory' }]) assert.equal((await score(5, { body: b })).status, 400, JSON.stringify(b));
  assert.equal((await score(5, { as: '' })).status, 401);
  const time = (n, u) => call('POST', 'scores', { as: user(u), body: { id: 'geschick/climbup', name: u, score: n } });
  await time(9000, 'a'); await time(7000, 'b'); r = await time(8000, 'a'); assert.deepEqual([r.top.map(s => s.score), r.me], [[7000, 8000], { score: 8000, rank: 2 }]);
  r = await call('DELETE', 'scores?id=geschick%2Fclimbup'); assert.deepEqual([r.top.length, r.me], [1, null]);

  // Sicherung: Gelöschtes lässt sich zurückholen, Neues bleibt
  r = await call('POST', 'admin/backups', { as: KEY, origin: BASE });
  assert.deepEqual([r.list.length, r.list[0].info], [1, '1 Kommentare, 2 Bewertungen, 14 Punktzahlen']);
  const day = r.list[0].day;
  assert.equal((await call('GET', 'admin/backups', { as: 'falsch' })).status, 401);
  assert.equal((await call('GET', 'admin/backups/2020-01-01', { as: KEY })).status, 404);
  assert.equal((await call('GET', `admin/backups/${day}`, { as: KEY })).scores.length, 14);
  assert.equal((await call('DELETE', `comments/${id}`)).comments.length, 0);
  r = await call('GET', 'admin/scores', { as: KEY }); await call('DELETE', `admin/scores/${r.list.find(s => s.name === 'Tom').id}`, { as: KEY, origin: BASE });
  await rate(1); await score(500); assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=a', { as: user('b') })).me, null);
  assert.equal((await call('POST', `admin/backups/${day}`, { as: KEY, origin: BASE })).ok, true);
  r = await call('GET', 'game?id=arcade%2Fsnake'); assert.deepEqual([r.comments[0].text, r.average, r.count], ['<b>Toll</b>\n\nweiter', 1.5, 2]);
  assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=a', { as: user('b') })).me.score, 80);
  assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=a')).me.score, 500);
  assert.equal((await call('DELETE', `comments/${id}`)).comments.length, 0);

  // Räume
  assert.equal((await call('POST', 'rooms', { body: { id: 'arcade/snake', n: 2 } })).status, 400);
  const { code } = await call('POST', 'rooms', { body: { id: 'zu-zweit/duell', n: 2 } });
  assert.equal((await call('POST', 'rooms', { body: { id: 'zu-zweit/duell', n: 4 } })).status, 400);
  assert.match(code, /^[A-Z2-9]{6}$/);
  assert.equal((await call('GET', 'rooms/AAAAAA')).status, 404);
  assert.equal((await call('GET', 'rooms/quatsch')).status, 404);
  const open = (who, name, c = code, origin = SITE) => new Promise((ok, no) => {
    const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/rooms/${c}/ws`, { headers: { origin } }), p = { ws, all: [], closed: 0 };
    p.say = m => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
    p.until = async f => { for (let i = 0; i < 100; i++) { const m = p.all.at(-1); if (m && f(m)) return m; await new Promise(r => setTimeout(r, 30)); } assert.fail('kam nicht an: ' + f + ' ' + JSON.stringify(p.all.at(-1))); };
    ws.onopen = () => { if (name !== undefined) p.say({ t: 'join', key: user(who), name }); ok(p); };
    ws.onmessage = e => p.all.push(e.data === 'pong' ? 'pong' : JSON.parse(e.data)); ws.onclose = e => { p.closed = e.code; }; ws.onerror = no;
  });
  await assert.rejects(open('a', 'Mia', code, 'https://boese.test'));
  await (await open('a', 'Mia', 'BBBBBB')).until(m => m.t === 'bye');
  await (await open('a', ' <> ')).until(m => m.t === 'bye');
  const mia = await open('a', '<b>Mia</b>');
  await mia.until(m => m.status === 'wait' && m.seat === 0 && m.players[0].name === 'bMia/b' && !m.players[1]);
  mia.say({ t: 'start' }); await new Promise(r => setTimeout(r, 100)); assert.equal(mia.all.at(-1).status, 'wait'); // alleine geht es nicht los
  let tom = await open('b', 'Tom');
  // Erst startet der Host, und nur seine Einstellungen zählen
  await tom.until(m => m.players?.[1]?.on && m.host === 0); tom.say({ t: 'start', settings: { runden: 9 } }); await new Promise(r => setTimeout(r, 150));
  assert.deepEqual([tom.all.at(-1).status, tom.all.at(-1).settings], ['wait', {}]);
  mia.say({ t: 'set', settings: { runden: 5, blut: false, beginnt: 'Gast' } }); await tom.until(m => m.settings.runden === 5);
  mia.say({ t: 'set', settings: { boese: '<img>' } }); mia.say({ t: 'start' });
  let s = await tom.until(m => m.status === 'play' && m.round === 1);
  assert.deepEqual(s.settings, { runden: 5, blut: false, beginnt: 'Gast' }); assert.equal(s.seat, 0); assert.equal(s.host, 1);
  assert.equal(s.turn, 0); assert.equal(s.players[s.seat].name, 'Tom');
  let T = s.seat, M = 1 - T;
  assert.equal('user' in s.players[0], false);
  await (await open('c', 'Leo')).until(m => m.t === 'bye' && /voll/.test(m.text));
  r = await call('GET', `rooms/${code}`, { as: user('b') });
  assert.deepEqual([r.game, r.n, r.mine, r.full], ['zu-zweit/duell', 2, true, true]);
  assert.equal((await call('GET', `rooms/${code}`, { as: '' })).mine, false);

  let who = T ? [mia, tom] : [tom, mia];
  const move = (p, ver, turn, state = { z: ver }) => p.say({ t: 'move', round: 1, ver, turn, state });
  move(who[1], 0, s.turn); await who[1].until(m => m.t === 'room' && who[1].all.some(x => x.t === 'no'));
  assert.equal(who[1].all.at(-1).ver, 0);
  move(who[0], 0, 1 - s.turn); await who[1].until(m => m.ver === 1 && m.state.z === 0 && m.turn === 1 - s.turn);
  move(who[0], 0, 1 - s.turn); await new Promise(r => setTimeout(r, 200)); // doppelt geschickt zählt einmal
  assert.equal(who[0].all.at(-1).ver, 1); assert.equal(who[0].all.some(x => x.t === 'no'), false);
  move(who[1], 1, s.turn, { x: '<img>' }); await who[1].until(m => m.t === 'room' && who[1].all.filter(x => x.t === 'no').length === 2);
  // Funkloch: der andere sieht es, danach geht es mit demselben Stand weiter
  tom.ws.close(); await mia.until(m => m.players?.[T].on === false); assert.equal(tom.ws.readyState, 3);
  tom = await open('b', 'egal'); await tom.until(m => m.ver === 1 && m.seat === T && m.players[T].name === 'Tom'); await mia.until(m => m.players[T].on);
  const tom2 = await open('b', ''); await tom2.until(m => m.seat === T); await tom.until(m => m.t === 'bye'); await mia.until(m => m.players[T].on);
  tom2.say('ping'); await tom2.until(m => m === 'pong');
  tom2.say({ t: 'resign', round: 1 }); await mia.until(m => m.status === 'done' && m.result.winner === M && /Tom/.test(m.result.reason));
  mia.say({ t: 'again', round: 1 }); await tom2.until(m => m.status === 'done' && m.players[M].again);
  tom2.say({ t: 'again', round: 1 }); await mia.until(m => m.status === 'play' && m.round === 2 && m.ver === 0 && m.state === null && m.turn === 0 && m.settings.runden === 5 && m.seat === T && m.players[T].name === 'Mia'.replace('Mia', 'bMia/b'));
  for (let i = 0; i < 45; i++) mia.say({ t: 'x' });
  await mia.until(m => m.t === 'bye'); tom2.ws.close();
  // Zu dritt: Aufgeben lässt die anderen weiterspielen, das Ende darf den letzten Zug gleich mitbringen
  const c3 = (await call('POST', 'rooms', { body: { id: 'zu-zweit/duell', n: 3 } })).code, trio = [];
  for (const u of 'abc') trio.push(await open(u, 'Spieler ' + u, c3));
  await trio[0].until(m => m.players?.every(p => p?.on)); trio[0].say({ t: 'start' });
  for (const p of trio) await p.until(m => m.status === 'play');
  trio.sort((a, b) => a.all.at(-1).seat - b.all.at(-1).seat);
  trio[0].say({ t: 'move', round: 1, ver: 0, turn: 1, state: { out: [0, 0, 0] } }); await trio[1].until(m => m.ver === 1);
  trio[1].say({ t: 'resign', round: 1 }); await trio[2].until(m => m.ver === 2 && m.turn === 2 && m.state.out[1] === 1 && m.out[1] && !m.out[0] && m.status === 'play');
  trio[2].say({ t: 'move', round: 1, ver: 2, turn: 0, state: { out: [0, 1, 0] } }); await trio[0].until(m => m.ver === 3);
  trio[0].say({ t: 'move', round: 1, ver: 3, turn: 1, state: { out: [0, 1, 0] } }); await trio[2].until(m => m.ver === 4 && m.turn === 2);
  trio[2].say({ t: 'end', round: 1, winner: 0, ranking: [0, 2, 1], state: { fertig: 1 } }); await trio[1].until(m => m.status === 'done' && m.state.fertig === 1 && m.ver === 5 && m.result.winner === 0);
  trio.forEach(p => p.ws.close());
  // Zwei schnelle Züge vom selben Platz, der erste kommt noch mal an: kein Fehler, nichts doppelt
  const c4 = (await call('POST', 'rooms', { body: { id: 'zu-zweit/duell', n: 2 } })).code, x = await open('a', 'Mia', c4), y = await open('b', 'Tom', c4);
  await x.until(m => m.players?.every(p => p?.on)); x.say({ t: 'start', settings: { beginnt: 'Host' } }); await x.until(m => m.status === 'play' && m.seat === 0);
  for (const [ver, turn] of [[0, 0], [1, 1], [0, 0]]) x.say({ t: 'move', round: 1, ver, turn, state: { z: ver } });
  await y.until(m => m.ver === 2); await new Promise(r => setTimeout(r, 150));
  assert.equal(x.all.some(m => m.t === 'no'), false); assert.deepEqual([x.all.at(-1).ver, x.all.at(-1).state.z], [2, 1]); x.ws.close(); y.ws.close();
  // Live-Spiele: Nachrichten gehen nur an die Richtigen, nach einem Funkloch kommt genau das Fehlende, Leitung wechselt erst nach Funkstille
  const c5 = (await call('POST', 'rooms', { body: { id: 'zu-zweit/duell', n: 3 } })).code, live = [];
  for (const u of 'abc') live.push({ u, p: await open(u, 'Spieler ' + u, c5) });
  await live[0].p.until(m => m.players?.every(p => p?.on)); live[0].p.say({ t: 'start', settings: { beginnt: 'Host' } });
  for (const l of live) await l.p.until(m => m.status === 'play');
  const [h, g, k] = live.map(l => l.p), msgs = p => p.all.filter(m => m.t === 'msg').map(m => [m.from, m.data?.x ?? 'lead ' + m.lead]), settle = () => new Promise(r => setTimeout(r, 200));
  assert.deepEqual([h.all.at(-1).seat, h.all.at(-1).lead], [0, 0]);
  const say = (p, c, x, to = 'all') => p.say({ t: 'msg', round: 1, c, to, data: { x } });
  say(h, 1, 'a'); say(h, 1, 'a'); say(h, 2, 'nur g', 1); say(h, 3, '<b>'); say(h, 4, 'falsch', 7); say(g, 1, 'b', 0); await settle();
  assert.deepEqual([msgs(h), msgs(g), msgs(k)], [[[1, 'b']], [[0, 'a'], [0, 'nur g']], [[0, 'a']]]);
  assert.deepEqual(h.all.filter(m => m.t === 'ok').map(m => m.c), [1, 1, 2, 3, 4]);
  const lastMsg = k.all.findLast(m => m.t === 'msg'), got = [lastMsg.e, lastMsg.i];
  k.ws.close(); await h.until(m => m.players?.[2].on === false); say(h, 5, 'c'); say(h, 6, 'geheim', 1); say(h, 7, 'd'); await settle();
  const back = await open('c', undefined, c5); back.say({ t: 'join', key: user('c'), got, round: 1 }); await settle();
  assert.deepEqual(msgs(back), [[0, 'c'], [0, 'd']]);
  back.say({ t: 'join', key: user('c'), got: ['alt', 3], round: 1 }); await back.until(m => m.t === 'gap');
  g.say({ t: 'save', round: 1, c: 2, state: { v: 'nein' } }); h.say({ t: 'save', round: 1, c: 8, state: { v: 1 } }); g.say({ t: 'lead', round: 1, was: 0 }); await settle();
  assert.equal(msgs(k).some(m => /lead/.test(m[1])), false);
  await new Promise(r => setTimeout(r, 12_500)); g.say({ t: 'lead', round: 1, was: 0 }); back.say({ t: 'lead', round: 1, was: 0 });
  await h.until(m => m.lead === 1); await settle(); assert.equal(back.all.filter(m => m.t === 'msg' && 'lead' in m).length, 1);
  h.say({ t: 'end', round: 1, live: true, ranking: [0, 1, 2] }); await settle(); assert.equal(h.all.at(-1).status, undefined);
  g.say({ t: 'end', round: 1, live: true, ranking: [1, 0, 2] }); const fin = await h.until(m => m.status === 'done');
  assert.deepEqual([fin.state, fin.result.ranking], [{ v: 1 }, [1, 0, 2]]);
  for (const p of [h, g, back]) p.ws.close();
  // Vor dem Start gibt "leave" den Platz wieder frei
  const c2 = (await call('POST', 'rooms', { body: { id: 'zu-zweit/duell', n: 2 } })).code, leo = await open('c', 'Leo', c2);
  await leo.until(m => m.players?.[0]); leo.say({ t: 'leave' }); await new Promise(r => setTimeout(r, 150));
  assert.deepEqual((await call('GET', `rooms/${c2}`)).players, []); leo.ws.close();

  // Bremse gegen Spam: höchstens fünf in zehn Minuten je Anschluss
  const codes = []; for (let i = 0; i < 6; i++) codes.push((await write('Nr ' + i, { ip: '9.9.9.9' })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  for (let i = 0; i < 10; i++) await call('GET', 'admin/comments', { as: 'falsch', ip: '8.8.8.8' });
  assert.equal((await call('GET', 'admin/comments', { as: KEY, ip: '8.8.8.8' })).status, 429);
});
