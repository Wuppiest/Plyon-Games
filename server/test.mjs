// Startet den Server lokal (wrangler dev) und spielt die wichtigsten Fälle durch: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createServer as createNet } from 'node:net';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8791, BASE = `http://127.0.0.1:${PORT}`, SITE = 'http://seite.test', KEY = 'ein-langes-passwort';
const user = c => c.repeat(40);

// Nachgebauter Mailserver: nimmt alles an, was sich wie Gmail erwartet anmeldet, und merkt sich die Mails
function postamt() {
  const p = { mails: [], pass: 'abcdefghijklmnop' };
  p.net = createNet(s => {
    let buf = '', data = false, mail = {};
    s.on('error', () => {}); s.write('220 test ESMTP\r\n');
    s.on('data', d => {
      buf += d;
      for (;;) {
        const end = buf.indexOf(data ? '\r\n.\r\n' : '\r\n'); if (end < 0) return;
        const line = buf.slice(0, end); buf = buf.slice(end + (data ? 5 : 2));
        if (data) { data = false; mail.raw = line; mail.text = Buffer.from(line.split('base64\r\n\r\n')[1].split('\r\n--teil')[0], 'base64').toString(); mail.code = mail.text.match(/\d{6}/)?.[0]; p.mails.push(mail); mail = {}; s.write('250 ok\r\n'); }
        else if (/^EHLO/.test(line)) { s.write('250-test\r\n250-SIZE 100\r\n'); setTimeout(() => s.write('250 AUTH PLAIN\r\n'), 5); }
        else if (/^AUTH PLAIN /.test(line)) s.write(Buffer.from(line.slice(11), 'base64').toString() === `\0plyon@test.de\0${p.pass}` ? '235 ok\r\n' : '535-5.7.8 Username and Password\r\n535 not accepted\r\n');
        else if (/^RCPT/.test(line)) { mail.to = line.match(/<(.*)>/)[1]; s.write(mail.to.startsWith('kaputt') ? '550 no such user\r\n' : '250 ok\r\n'); }
        else if (line === 'DATA') { data = true; s.write('354 go\r\n'); }
        else if (line === 'QUIT') s.end('221 bye\r\n');
        else s.write('250 ok\r\n');
      }
    });
  }).listen(0, '127.0.0.1');
  return p;
}

// Nachgebauter Push-Dienst: prüft den Ausweis und entschlüsselt wie ein Browser
function glocke() {
  const g = { kam: [], status: 201 }, un = s => Buffer.from(s, 'base64url');
  g.net = createServer((q, r) => {
    const parts = []; q.on('data', d => parts.push(d)).on('end', () => {
      const [, jwt, k] = q.headers.authorization.match(/^vapid t=(.+), k=(.+)$/), [h, c, sig] = jwt.split('.'), claim = JSON.parse(un(c)), key = un(k);
      const pub = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: key.subarray(1, 33).toString('base64url'), y: key.subarray(33).toString('base64url') } });
      const good = verify('sha256', Buffer.from(`${h}.${c}`), { key: pub, dsaEncoding: 'ieee-p1363' }, un(sig)) && claim.aud === `http://${g.host}` && claim.exp > Date.now() / 1000 && claim.exp < Date.now() / 1000 + 86400 && !!claim.sub;
      const d = g.dev[q.url.slice(1)], b = Buffer.concat(parts), salt = b.subarray(0, 16), from = b.subarray(21, 86), data = b.subarray(86);
      const secret = Buffer.from(hkdfSync('sha256', d.ecdh.computeSecret(from), d.auth, Buffer.concat([Buffer.from('WebPush: info\0'), d.ecdh.getPublicKey(), from]), 32));
      const x = createDecipheriv('aes-128-gcm', Buffer.from(hkdfSync('sha256', secret, salt, 'Content-Encoding: aes128gcm\0', 16)), Buffer.from(hkdfSync('sha256', secret, salt, 'Content-Encoding: nonce\0', 12)));
      x.setAuthTag(data.subarray(-16)); const text = Buffer.concat([x.update(data.subarray(0, -16)), x.final()]);
      g.kam.push({ to: q.url.slice(1), key: k, good, ttl: Number(q.headers.ttl), ...JSON.parse(text.subarray(0, -1)) }); r.writeHead(g.status).end();
    });
  }).listen(0, '127.0.0.1');
  g.dev = {}; g.neu = n => { const ecdh = createECDH('prime256v1'); ecdh.generateKeys(); const auth = randomBytes(16); g.dev[n] = { ecdh, auth }; return { endpoint: `http://${g.host}/${n}`, p256dh: ecdh.getPublicKey('base64url'), auth: auth.toString('base64url') }; };
  g.until = async n => { for (let i = 0; i < 100 && g.kam.length < n; i++) await new Promise(r => setTimeout(r, 30)); assert.equal(g.kam.length, n, JSON.stringify(g.kam)); return g.kam.at(-1); };
  return g;
}

test('Sterne, Kommentare, Meldungen, Admin, Räume', { timeout: 60_000 }, async t => {
  const list = createServer((_, r) => r.end('[{"id":"arcade/snake","arcade":true,"day":"a","board":{"unit":"Punkte","modes":[["a","A"],["b","B"]]}},{"id":"geschick/climbup","board":{"unit":"Zeit","low":true},"day":""},{"id":"puzzle/memory"},{"id":"zu-zweit/duell","online":{"2":"a.html","3":"b.html"}}]')).listen(0);
  const amt = postamt(), bell = glocke(); await Promise.all([amt, bell].map(x => new Promise(ok => x.net.on('listening', ok)))); bell.host = `127.0.0.1:${bell.net.address().port}`;
  const dev = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--persist-to', mkdtempSync(join(tmpdir(), 'plyon-')), '--show-interactive-dev-session=false',
    '--var', `SITE:${SITE}`, '--var', `GAMES_URL:http://127.0.0.1:${list.address().port}/`, '--var', `ADMIN_KEY:${KEY}`, '--var', 'MAIL_USER:plyon@test.de', '--var', 'MAIL_PASS:abcd efgh ijkl mnop', '--var', `PUSH_HOST:${bell.host}`, '--var', `MAIL_HOST:127.0.0.1:${amt.net.address().port}`], { detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  t.after(() => { try { process.kill(-dev.pid); } catch { /* schon weg */ } list.close(); amt.net.close(); bell.net.close(); });
  for (let i = 0; ; i++) { try { await fetch(BASE); break; } catch { if (i > 100) throw new Error('Server startet nicht'); await new Promise(r => setTimeout(r, 300)); } }

  const call = async (method, path, { as = user('a'), ip = '1.1.1.1', body, origin = SITE } = {}) => {
    const r = await fetch(`${BASE}/api/${path}`, { method, headers: { origin, 'cf-connecting-ip': ip, ...(as && { authorization: `Bearer ${as}` }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, cors: r.headers.get('access-control-allow-origin'), ...(await r.json().then(j => Array.isArray(j) ? { list: j } : j)) };
  };
  // Accounts: u steht für den Browser, konto[u] ist die Anmeldung
  const konto = {}, neu = async (u, nick, ip = '7.7.7.' + u.charCodeAt(0), mehr = {}) => {
    const x = await call('POST', 'account/register', { as: '', ip, body: { first: 'Mia', last: 'Muster', email: nick + '@x.de', password: 'geheim-' + u, nick, device: user(u), ...mehr } });
    if (x.token) konto[u] = x.token; return x;
  };
  const rate = (stars, o) => call('PUT', 'rating', { ...o, body: { id: 'arcade/snake', stars } });
  const write = (text, o) => call('POST', 'comments', { as: konto.a, ...o, body: { id: 'arcade/snake', text } });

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

  // Schreiben geht nur mit Account. Was vorher vom selben Browser kam, wandert mit.
  assert.equal((await write('Hallo', { as: user('a') })).status, 401);
  r = await neu('a', 'Mia');
  assert.equal(r.status, 200); assert.match(r.token, /^s[0-9a-f]{64}$/); assert.match(r.account.gid, /^\d{4}-\d{4}$/);
  assert.deepEqual({ ...r.account, gid: 0, at: 0 }, { gid: 0, first: 'Mia', last: 'Muster', email: 'mia@x.de', nick: 'Mia', op: false, at: 0, pic: '' });
  assert.equal((await call('GET', 'game?id=arcade%2Fsnake', { as: konto.a })).stars, 4);
  assert.deepEqual([(await call('GET', 'game?id=arcade%2Fsnake')).stars, (await call('GET', 'game?id=arcade%2Fsnake')).count], [0, 2]);
  for (const [m, st] of [[{ email: 'MIA@x.de ', nick: 'Neu' }, 409], [{ nick: 'mIA', email: 'n@x.de' }, 409], [{ nick: 'ab' }, 400], [{ nick: 'mit leer' }, 400], [{ nick: 'Admin', email: 'n@x.de' }, 409], [{ email: 'quatsch' }, 400], [{ password: 'kurz' }, 400], [{ first: '' }, 400], [{ last: '<b>' }, 400]])
    assert.equal((await neu('z', 'Zoe', '7.7.7.1', m)).status, st, JSON.stringify(m));
  assert.deepEqual([(await call('POST', 'account/check', { body: { email: 'mia@x.de' } })).status, (await call('POST', 'account/check', { body: { nick: 'frei' } })).status], [409, 200]);
  await neu('b', 'Tom');

  r = await write('  <b>Toll</b>\u202e\n\n\n\nweiter  ');
  assert.equal(r.comments[0].text, '<b>Toll</b>\n\nweiter');
  assert.deepEqual([r.comments[0].mine, r.comments[0].name], [true, 'Mia']);
  assert.equal('user' in r.comments[0], false);
  const id = r.comments[0].id;
  assert.equal((await write('<b>Toll</b>\n\nweiter')).status, 409);
  for (const x of ['', 'x'.repeat(301), 'schau auf www.spam.de', 5]) assert.equal((await write(x)).status, 400);
  assert.equal((await call('DELETE', `comments/${id}`, { as: konto.b })).status, 404);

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
  assert.deepEqual([r.ratings.length, r.comments.length, r.accounts.length], [2, 1, 2]); assert.match(r.accounts[0].pass, /^p3\$/);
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
  const score = (n, o = {}) => call('POST', 'scores', { as: konto.a, ...o, body: { id: 'arcade/snake', mode: 'a', score: n, ...o.body } });
  assert.equal((await score(50, { as: user('a') })).status, 401);
  r = await score(50); assert.deepEqual([r.status, r.top, r.me], [200, [{ name: 'Mia', score: 50, mine: true }], { score: 50, rank: 1 }]);
  r = await score(80, { as: konto.b }); assert.deepEqual([r.top.map(s => s.name), r.top[0].mine, r.top[1].mine, r.me.rank], [['Tom', 'Mia'], true, false, 1]);
  r = await score(20); assert.deepEqual(r.me, { score: 50, rank: 2 });
  assert.equal((await call('PUT', 'account', { as: konto.a, body: { nick: 'Mia_2' } })).nick, 'Mia_2');
  r = await score(80); assert.deepEqual([r.top.map(s => s.name), r.me], [['Tom', 'Mia_2'], { score: 80, rank: 2 }]); // gleich viel: wer zuerst da war
  for (let i = 0; i < 11; i++) { const u = 'cdefghijklm'[i]; assert.equal((await neu(u, 'Spieler' + u)).status, 200); r = await score(100 + i, { as: konto[u], ip: '3.3.3.3' }); }
  assert.deepEqual([r.top.length, r.top[0].score], [10, 110]);
  r = await call('GET', 'scores?id=arcade%2Fsnake&mode=a', { as: konto.a }); assert.deepEqual([r.top.length, r.me], [10, { score: 80, rank: 13 }]);
  assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=b', { as: '' })).top.length, 0);
  for (const b of [{ score: 0 }, { score: 1.5 }, { score: '9' }, { score: 2e9 }, { mode: 'x' }, { mode: null }, { mode: ['a'] }, { id: 'puzzle/memory' }]) assert.equal((await score(5, { body: b })).status, 400, JSON.stringify(b));
  assert.equal((await score(5, { as: '' })).status, 401);
  const time = (n, u) => call('POST', 'scores', { as: konto[u], body: { id: 'geschick/climbup', score: n } });
  await time(9000, 'a'); await time(7000, 'b'); r = await time(8000, 'a'); assert.deepEqual([r.top.map(s => s.score), r.me], [[7000, 8000], { score: 8000, rank: 2 }]);
  r = await call('DELETE', 'scores?id=geschick%2Fclimbup', { as: konto.a }); assert.deepEqual([r.top.length, r.me], [1, null]);

  // Spiel des Tages: je Bereich eins, eigene Liste für heute
  const heute = (await call('GET', 'daily', { as: '' }));
  assert.deepEqual([heute.areas.arcade, heute.areas.modern.id], [{ id: 'arcade/snake', mode: 'a', count: 0, top: [], me: null, last: null }, 'geschick/climbup']);
  assert.ok(heute.left > 0 && heute.left <= 25 * 36e5); assert.match(heute.day, /^20\d\d-\d\d-\d\d$/);
  const tag = (n, o = {}) => call('POST', 'daily', { as: konto.a, ...o, body: { id: 'arcade/snake', mode: 'a', day: heute.day, score: n, ...o.body } });
  assert.equal((await tag(5, { as: user('a') })).status, 401);
  assert.deepEqual([(await tag(30)).me, (await tag(20)).me, (await tag(40, { as: konto.b })).top.map(s => s.name)], [{ score: 30, rank: 1 }, { score: 30, rank: 1 }, ['Tom', 'Mia_2']]);
  for (const [b, s] of [[{ score: 0 }, 400], [{ score: '9' }, 400], [{ mode: 'b' }, 400], [{ day: '2020-01-01' }, 409], [{ id: 'puzzle/memory' }, 409]]) assert.equal((await tag(5, { body: b })).status, s, JSON.stringify(b));
  await tag(9000, { body: { id: 'geschick/climbup', mode: '' } }); r = await tag(7000, { as: konto.b, body: { id: 'geschick/climbup', mode: '' } });
  assert.deepEqual([r.top.map(s => s.score), r.me.rank], [[7000, 9000], 1]);
  r = await call('DELETE', 'daily?id=geschick%2Fclimbup', { as: konto.b }); assert.deepEqual([r.count, r.me], [1, null]);
  assert.deepEqual((await call('GET', 'daily', { as: konto.a })).areas.arcade.me, { score: 30, rank: 2 });

  // Sicherung: Gelöschtes lässt sich zurückholen, Neues bleibt
  r = await call('POST', 'admin/backups', { as: KEY, origin: BASE });
  assert.deepEqual([r.list.length, r.list[0].info], [1, '1 Kommentare, 2 Bewertungen, 14 Punktzahlen, 13 Accounts']);
  const day = r.list[0].day;
  assert.equal((await call('GET', 'admin/backups', { as: 'falsch' })).status, 401);
  assert.equal((await call('GET', 'admin/backups/2020-01-01', { as: KEY })).status, 404);
  assert.equal((await call('GET', `admin/backups/${day}`, { as: KEY })).scores.length, 14);
  assert.equal((await call('DELETE', `comments/${id}`, { as: konto.a })).comments.length, 0);
  r = await call('GET', 'admin/scores', { as: KEY }); await call('DELETE', `admin/scores/${r.list.find(s => s.name === 'Tom' && s.game === 'arcade/snake').id}`, { as: KEY, origin: BASE });
  await rate(1, { as: konto.a }); await score(500); assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=a', { as: konto.b })).me, null);
  assert.equal((await call('POST', `admin/backups/${day}`, { as: KEY, origin: BASE })).ok, true);
  r = await call('GET', 'game?id=arcade%2Fsnake'); assert.deepEqual([r.comments[0].text, r.average, r.count], ['<b>Toll</b>\n\nweiter', 1.5, 2]);
  assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=a', { as: konto.b })).me.score, 80);
  assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=a', { as: konto.a })).me.score, 500);
  assert.equal((await call('DELETE', `comments/${id}`, { as: konto.a })).comments.length, 0);

  // Anmelden, ändern, abmelden
  const login = (email, password, o = {}) => call('POST', 'account/login', { as: '', ip: '6.6.6.6', ...o, body: { email, password } }), acc = (body, as = konto.a) => call('PUT', 'account', { as, body });
  assert.deepEqual([(await login('mia@x.de', 'falsch')).status, (await login('niemand@x.de', 'geheim-a')).status, (await login(5, null)).status], [401, 401, 401]);
  r = await login(' Mia@X.de', 'geheim-a'); assert.equal(r.status, 200); const zweit = r.token;
  assert.equal((await acc({ email: 'neu@x.de', password: 'falsch' })).status, 403);
  assert.equal((await acc({ email: 'tom@x.de', password: 'geheim-a' })).status, 409);
  assert.equal((await acc({ email: 'neu@x.de', password: 'geheim-a' })).email, 'neu@x.de');
  assert.equal((await acc({ nick: 'tom' })).status, 409); assert.equal((await acc({ nick: 'mia_2' })).nick, 'mia_2');
  assert.equal((await acc({ pass: 'kurz', password: 'geheim-a' })).status, 400);
  assert.equal((await acc({ pass: 'ganz neues', password: 'geheim-a' })).status, 200);
  assert.deepEqual([(await call('GET', 'account', { as: zweit })).status, (await call('GET', 'account', { as: konto.a })).status], [401, 200]); // andere Geräte sind raus
  assert.deepEqual([(await login('neu@x.de', 'geheim-a')).status, (await login('neu@x.de', 'ganz neues')).status], [401, 200]);
  const pic = 'data:image/webp;base64,' + 'A'.repeat(20_000);
  assert.equal((await acc({ pic })).pic, pic); assert.equal((await acc({ pic: 'data:image/svg+xml;base64,AAAA' })).status, 400); assert.equal((await acc({ pic: pic + 'A'.repeat(12_000) })).status, 413); assert.equal((await acc({ pic: '' })).pic, ''); await acc({ pic });
  assert.equal((await call('POST', 'comments', { as: konto.a, body: { id: 'arcade/snake', text: 'x'.repeat(5000) } })).status, 413);
  for (let i = 0; i < 8; i++) r = await login('tom@x.de', 'falsch', { ip: '6.6.6.7' });
  assert.equal(r.status, 401); assert.equal((await login('tom@x.de', 'geheim-b', { ip: '6.6.6.7' })).status, 429);

  // Operator: nur wer dazu gemacht wurde, und das geht nur mit dem Admin-Passwort
  const op = (method, path, body, as = konto.a) => call(method, 'admin/' + path, { as, body });
  assert.equal((await op('GET', 'accounts')).status, 403); assert.equal((await op('GET', 'accounts', null, '')).status, 401);
  r = await op('GET', 'accounts?q=mia_2', null, KEY); assert.deepEqual([r.count, r.list.length, 'pass' in r.list[0]], [13, 1, false]); const miaId = r.list[0].id;
  assert.equal((await op('POST', `accounts/${miaId}`, { op: true }, KEY)).op, 1);
  assert.equal((await call('GET', 'account', { as: konto.a })).op, true);
  for (const [q, n] of [['', 13], ['tom@', 1], ['mia muster', 13], ['%', 0], ['spieler', 11]]) assert.equal((await op('GET', 'accounts?q=' + encodeURIComponent(q))).list.length, n, q);
  const tomId = (await op('GET', 'accounts?q=tom')).list[0].id;
  r = await op('GET', `accounts/${tomId}`); assert.deepEqual([r.first, r.last, r.email, r.scores.length, r.ban, 'pass' in r, 'nickkey' in r], ['Mia', 'Muster', 'tom@x.de', 2, 0, false, false]);
  for (const p of ['backup', 'backups', 'bugs']) assert.equal((await op('GET', p)).status, 403, p); // da stehen Passwort-Hashes drin
  assert.equal((await op('POST', `accounts/${tomId}`, { op: true })).status, 400);
  assert.equal((await op('POST', `accounts/${miaId}`, { ban: 1 })).status, 403);
  assert.equal((await op('POST', `accounts/${tomId}`, { ban: 0.5 })).status, 400);
  await write('Tom war da', { as: konto.b, ip: '5.5.5.5' }); assert.equal(await seen(), 1);
  assert.equal((await op('POST', `accounts/${tomId}`, { ban: -1, reason: 'Beleidigungen' })).ban, -1);
  assert.equal(await seen(), 0); assert.equal((await call('GET', 'scores?id=arcade%2Fsnake&mode=a')).top.some(s => s.name === 'Tom'), false);
  assert.equal((await write('noch mal', { as: konto.b, ip: '5.5.5.5' })).status, 401);
  r = await login('tom@x.de', 'geheim-b'); assert.equal(r.status, 403); assert.match(r.error, /für immer gesperrt.*Beleidigungen/);
  await op('POST', `accounts/${tomId}`, { ban: 0 }); assert.equal(await seen(), 1);
  const { password } = await op('POST', `accounts/${tomId}`, { newpass: true }); assert.match(password, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  assert.equal((await login('tom@x.de', 'geheim-b')).status, 401); r = await login('tom@x.de', password); assert.equal(r.status, 200); konto.b = r.token;
  assert.equal((await call('POST', 'account/delete', { as: konto.b, body: { password: 'falsch' } })).status, 403);
  assert.equal((await call('POST', 'account/delete', { as: konto.b, body: { password } })).ok, true);
  assert.deepEqual([await seen(), (await login('tom@x.de', password)).status, (await op('GET', 'accounts')).count], [0, 401, 12]);
  assert.equal((await op('DELETE', `accounts/${tomId + 1}`)).ok, true); assert.equal((await op('GET', `accounts/${tomId + 1}`)).status, 404);
  assert.equal((await call('POST', 'account/logout', { as: konto.a, body: {} })).ok, true); assert.equal((await op('GET', 'accounts')).status, 403);
  konto.a = (await login('neu@x.de', 'ganz neues')).token; assert.ok(konto.a);

  // Codes per E-Mail: erst aus, einschalten geht nur mit Admin-Passwort und wenn die Testmail rausgeht
  const adm = (method, path, body) => call(method, 'admin/' + path, { as: KEY, body }), last = () => amt.mails.at(-1), post = (path, body, o = {}) => call('POST', 'account/' + path, { as: '', ip: '8.1.1.1', ...o, body });
  assert.deepEqual([(await adm('GET', 'mail')).on, (await op('GET', 'mail')).status, amt.mails.length], [false, 403, 0]);
  amt.pass = 'anders'; r = await adm('POST', 'mail', { on: true }); assert.equal(r.status, 502); assert.match(r.error, /App-Passwort/); assert.equal((await adm('GET', 'mail')).on, false);
  amt.pass = 'abcdefghijklmnop'; r = await adm('POST', 'mail', { on: true }); assert.deepEqual([r.on, r.user, last().to], [true, 'plyon@test.de', 'plyon@test.de']);
  // Erstellen: Den Account gibt es erst nach dem richtigen Code
  const lea = { first: 'Lea', last: 'Lang', email: 'lea@x.de', password: 'geheim-lea', nick: 'Lea' };
  const falsch = c => c === '000000' ? '000001' : '000000', zahl = async () => (await adm('GET', 'accounts')).count, vorher = await zahl();
  r = await post('register', lea); assert.deepEqual([r.status, r.token, r.email, last().to], [200, undefined, 'lea@x.de', 'lea@x.de']); assert.match(last().code, /^\d{6}$/);
  assert.equal(JSON.stringify(r).includes(last().code), false); assert.equal(await zahl(), vorher);
  assert.equal((await post('code', { ticket: r.ticket, code: falsch(last().code) })).status, 400); assert.equal((await post('code', { ticket: 'quatsch', code: last().code })).status, 410);
  assert.equal((await post('again', { ticket: r.ticket })).status, 429); // nicht sofort noch mal
  const { ticket } = r; r = await post('code', { ticket, code: ` ${last().code.slice(0, 3)} ${last().code.slice(3)} ` }); assert.equal(r.status, 200); assert.equal(r.account.nick, 'Lea'); konto.l = r.token;
  assert.equal((await post('code', { ticket, code: last().code })).status, 410); assert.equal(await zahl(), vorher + 1);
  assert.equal((await adm('GET', 'accounts?q=lea@')).list[0].mail, 1);
  // Anmelden: falsches Passwort verschickt nichts, nach fünf falschen Codes ist Schluss, auch gleichzeitig
  let n = amt.mails.length; assert.equal((await post('login', { email: 'lea@x.de', password: 'falsch' })).status, 401); assert.equal(amt.mails.length, n);
  r = await post('login', { email: 'lea@x.de', password: 'geheim-lea' }); assert.deepEqual([r.token, r.fix], [undefined, false]);
  const viele = await Promise.all(Array.from({ length: 8 }, () => post('code', { ticket: r.ticket, code: falsch(last().code) }))); assert.deepEqual(viele.map(v => v.status).sort(), [400, 400, 400, 400, 400, 410, 410, 410]);
  assert.equal((await post('code', { ticket: r.ticket, code: last().code })).status, 410);
  r = await post('login', { email: 'lea@x.de', password: 'geheim-lea', to: 'fremd@x.de' }); assert.equal(last().to, 'lea@x.de'); // bestätigte Adresse lässt sich so nicht umbiegen
  await adm('POST', `accounts/${(await adm('GET', 'accounts?q=lea@')).list[0].id}`, { ban: 1 }); assert.equal((await post('code', { ticket: r.ticket, code: last().code })).status, 403);
  const leaId = (await adm('GET', 'accounts?q=lea@')).list[0].id; await adm('POST', `accounts/${leaId}`, { ban: 0 });
  r = await post('login', { email: 'lea@x.de', password: 'geheim-lea' }); konto.l = (await post('code', { ticket: r.ticket, code: last().code })).token; assert.ok(konto.l);
  // Nie bestätigte Adresse: darf man beim Anmelden berichtigen
  r = await post('login', { email: 'neu@x.de', password: 'ganz neues' }); assert.equal(r.fix, true);
  assert.equal((await post('login', { email: 'neu@x.de', password: 'ganz neues', to: 'lea@x.de' })).status, 409);
  r = await post('login', { email: 'neu@x.de', password: 'ganz neues', to: 'mia-neu@x.de' }); assert.equal(last().to, 'mia-neu@x.de');
  r = await post('code', { ticket: r.ticket, code: last().code }); assert.equal(r.account.email, 'mia-neu@x.de');
  // E-Mail ändern gilt erst nach dem Code, und nur für den, der angemeldet ist
  r = await acc({ email: 'lea2@x.de', password: 'geheim-lea' }, konto.l); assert.equal(last().to, 'lea2@x.de'); assert.equal((await call('GET', 'account', { as: konto.l })).email, 'lea@x.de');
  assert.equal((await post('code', { ticket: r.ticket, code: last().code })).status, 401);
  assert.equal((await post('code', { ticket: r.ticket, code: last().code }, { as: konto.l })).account.email, 'lea2@x.de');
  // Geht die Mail nicht raus, bleibt nichts hängen. Zu viele Mails an eine Adresse gehen nicht.
  assert.equal((await post('register', { ...lea, email: 'kaputt@x.de', nick: 'Kaputt' })).status, 503);
  for (let i = 0; i < 7; i++) r = await post('register', { ...lea, email: 'flut@x.de', nick: 'Flut' }, { ip: '8.2.2.' + i }); assert.equal(r.status, 429);
  assert.equal('codes' in (await adm('GET', 'backup')), false);
  assert.equal((await adm('POST', 'mail', { on: false })).on, false); assert.ok((await post('login', { email: 'lea2@x.de', password: 'geheim-lea' })).token);

  // Freunde: Anfrage über die Plyon ID, annehmen, online, einladen
  const fr = (as, path = '', body, method = 'POST') => call(method, 'friends' + path, { as, ...(method === 'POST' && { body }) }), sicht = as => call('GET', 'friends', { as });
  const F = {}; for (const [k, nick] of [['u', 'Ute'], ['v', 'Veit'], ['w', 'Wim']]) { const x = await call('POST', 'account/register', { as: '', ip: '8.3.3.' + k.charCodeAt(0), body: { first: nick, last: 'Test', email: `${k}@freunde.de`, password: 'geheim-' + k, nick } }); F[k] = { t: x.token, gid: x.account.gid }; }
  const offen = as => new Promise((ok, no) => {
    const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/friends/ws`, { headers: { origin: SITE } }), p = { ws, all: [] };
    p.until = async f => { for (let i = 0; i < 100; i++) { const m = p.all.at(-1); if (m && f(m)) return m; await new Promise(r => setTimeout(r, 30)); } assert.fail('kam nicht an: ' + f + ' ' + JSON.stringify(p.all.at(-1))); };
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hi', token: as })); ok(p); }; ws.onmessage = e => p.all.push(JSON.parse(e.data)); ws.onerror = no;
  });
  assert.equal((await sicht('')).status, 401); assert.equal((await fr(F.u.t, '', { gid: 'quatsch' })).status, 400); assert.equal((await fr(F.u.t, '', { gid: F.u.gid })).status, 400);
  const ute = await offen(F.u.t), veit = await offen(F.v.t); await ute.until(m => m.t === 'state' && !m.friends.length); await veit.until(m => m.t === 'state');
  await (await offen('s' + '0'.repeat(64))).until(m => m.t === 'out');
  r = await fr(F.u.t, '', { gid: F.v.gid.replace('-', ' ') }); assert.deepEqual([r.asked, r.friends], [[{ gid: F.v.gid, nick: 'Veit' }], []]);
  await veit.until(m => m.asks[0]?.nick === 'Ute'); assert.equal((await fr(F.u.t, '', { gid: F.v.gid })).status, 409); assert.equal((await fr(F.u.t, '/accept', { gid: F.v.gid })).status, 404);
  assert.equal(/email|Test|first|last/.test(JSON.stringify(await sicht(F.v.t))), false); // echte Namen und Adressen gehen niemanden etwas an
  r = await fr(F.v.t, '/accept', { gid: F.u.gid }); assert.deepEqual(r.friends, [{ gid: F.u.gid, nick: 'Ute', pic: '', on: true, play: '', was: null, chat: null, unread: 0 }]); await ute.until(m => m.friends[0]?.on && !m.asked.length);
  await call('PUT', 'account', { as: F.v.t, body: { pic: 'data:image/png;base64,' + 'QUJDREVGR0hJSktM'.repeat(20) } }); const teil = (await ute.until(m => m.friends[0].pic)).friends[0].pic;
  const bild = v => fetch(`${BASE}/api/pic/${F.v.gid}?v=${encodeURIComponent(v)}`); assert.deepEqual([(await bild(teil)).status, (await bild(teil)).headers.get('content-type'), (await bild('')).status, (await bild('falsch')).status], [200, 'image/png', 404, 404]);
  // Beide fragen einander: gleich Freunde. Ablehnen und zurückziehen gehen über dieselbe Adresse
  await fr(F.w.t, '', { gid: F.u.gid }); r = await fr(F.u.t, '', { gid: F.w.gid }); assert.deepEqual(r.friends.map(f => [f.nick, f.on]), [['Veit', true], ['Wim', false]]);
  r = await fr(F.u.t, '/' + F.w.gid, 0, 'DELETE'); assert.equal(r.friends.length, 1); assert.equal((await sicht(F.w.t)).friends.length, 0);
  // Bestenliste nur mit Freunden: ich und sie, mit eigenen Plätzen. Fremde stehen nur bei allen.
  const punkte = (as, n, id = 'arcade/snake', mode = 'a') => call('POST', 'scores', { as, ip: '8.3.4.4', body: { id, mode, score: n } }), liste = as => call('GET', 'scores?id=arcade%2Fsnake&mode=a', { as });
  await punkte(F.w.t, 70); await punkte(F.v.t, 60); r = await punkte(F.u.t, 5);
  assert.deepEqual(r.friends, { count: 2, top: [{ name: 'Veit', score: 60, mine: false }, { name: 'Ute', score: 5, mine: true }], me: { score: 5, rank: 2 } }); assert.ok(r.me.rank > 10); assert.equal(r.top.some(s => s.name === 'Ute'), false);
  assert.deepEqual([(await liste(F.w.t)).friends.top.map(s => s.name), 'friends' in await liste('')], [['Wim'], false]);
  await punkte(F.v.t, 9000, 'geschick/climbup', ''); r = await punkte(F.u.t, 8000, 'geschick/climbup', ''); assert.deepEqual(r.friends.top.map(s => [s.name, s.score]), [['Ute', 8000], ['Veit', 9000]]); // Zeiten: weniger ist besser
  const tags = (as, n) => call('POST', 'daily', { as, body: { id: 'arcade/snake', mode: 'a', day: heute.day, score: n } }); await tags(F.w.t, 3); await tags(F.v.t, 1); r = await tags(F.u.t, 2);
  assert.deepEqual([r.friends.top.map(s => s.name), r.friends.me, r.count > r.friends.count], [['Ute', 'Veit'], { score: 2, rank: 1 }, true]); assert.equal('friends' in (await call('GET', 'daily', { as: '' })).areas.arcade, false);
  for (const k of ['u', 'v', 'w']) { await call('DELETE', 'scores?id=arcade%2Fsnake&mode=a', { as: F[k].t }); await call('DELETE', 'scores?id=geschick%2Fclimbup', { as: F[k].t }); await call('DELETE', 'daily?id=arcade%2Fsnake', { as: F[k].t }); }
  assert.deepEqual((await liste(F.u.t)).friends, { count: 0, top: [], me: null });
  // Einladen darf nur der Host, und nur Freunde
  const raum = (await call('POST', 'rooms', { body: { id: 'zu-zweit/duell', n: 2 } })).code, lade = (as, gid, key, code = raum) => fr(as, '/invite', { gid, code, key });
  assert.equal((await lade(F.u.t, F.v.gid, user('a'))).status, 403); // noch sitzt niemand im Raum
  const platz = new WebSocket(`${BASE.replace('http', 'ws')}/api/rooms/${raum}/ws`, { headers: { origin: SITE } }); await new Promise(ok => { platz.onmessage = ok; platz.onopen = () => platz.send(JSON.stringify({ t: 'join', key: user('a'), name: 'Ute' })); });
  assert.deepEqual([(await lade(F.u.t, F.v.gid, user('b'))).status, (await lade(F.u.t, F.w.gid, user('a'))).status, (await lade(F.u.t, F.v.gid, user('a'), 'BBBBBB')).status], [403, 403, 404]);
  r = await lade(F.u.t, F.v.gid, user('a')); assert.deepEqual(r.invited, [{ gid: F.v.gid, code: raum }]);
  let da = await veit.until(m => m.invites[0]); assert.deepEqual([da.invites[0].nick, da.invites[0].code, da.invites[0].game], ['Ute', raum, 'zu-zweit/duell']);
  await fr(F.w.t, '/uninvite', { code: raum }); assert.equal((await sicht(F.v.t)).invites.length, 1); // Fremde können keine Einladung löschen
  await fr(F.v.t, '/uninvite', { code: raum }); await ute.until(m => !m.invited.length); platz.close();
  // Was Freunde gerade spielen
  const sag = (p, m) => p.ws.send(JSON.stringify(m));
  sag(veit, { t: 'play', game: 'gibt/es-nicht' }); sag(veit, { t: 'play', game: 'arcade/snake' });
  let kam = await ute.until(m => m.t === 'play' && m.play); assert.deepEqual([kam.gid, kam.play, kam.was[0]], [F.v.gid, 'arcade/snake', 'arcade/snake']);
  assert.equal((await sicht(F.u.t)).friends[0].play, 'arcade/snake');
  sag(veit, { t: 'play', game: '' }); kam = await ute.until(m => m.t === 'play' && !m.play); assert.equal(kam.was[0], 'arcade/snake');
  // Profil: nur unter Freunden, ohne echten Namen
  const pro = (as, gid = '') => call('GET', 'friends/profile?gid=' + gid, { as }), setz = (as, body) => call('PUT', 'friends/profile', { as, body });
  r = await setz(F.v.t, { about: '  Ich mag   Schlangen ', favs: ['arcade/snake', 'arcade/snake'] }); assert.deepEqual([r.about, r.favs, r.hide], ['Ich mag Schlangen', ['arcade/snake'], false]);
  assert.deepEqual([(await setz(F.v.t, { about: 'x'.repeat(161) })).status, (await setz(F.v.t, { about: 'www.boese.de' })).status, (await setz(F.v.t, { favs: ['gibt/es-nicht'] })).status, (await setz(F.v.t, { favs: Array(5).fill('arcade/snake') })).status], [400, 400, 404, 400]);
  r = await pro(F.u.t, F.v.gid); assert.deepEqual([r.nick, r.about, r.last[0][0], 'hide' in r], ['Veit', 'Ich mag Schlangen', 'arcade/snake', false]); assert.equal(/email|freunde\.de|Test|first/.test(JSON.stringify(r)), false);
  assert.equal((await pro(F.w.t, F.v.gid)).status, 403); assert.equal((await pro('')).status, 401);
  // Verstecken: letzte Spiele weg, neue kommen nicht mehr an
  assert.equal((await setz(F.v.t, { hide: true })).hide, true); await ute.until(m => m.t === 'state' && m.friends[0].was === null);
  sag(veit, { t: 'play', game: 'arcade/snake' }); await new Promise(k => setTimeout(k, 200)); r = (await sicht(F.u.t)).friends[0]; assert.deepEqual([r.on, r.play, r.was], [true, '', null]);
  assert.equal((await setz(F.v.t, { about: 'Neu' })).hide, true); await setz(F.v.t, { hide: false }); sag(veit, { t: 'play', game: 'arcade/snake' }); await ute.until(m => m.t === 'play' && m.play === 'arcade/snake'); sag(veit, { t: 'play', game: '' });
  // Chat: nur unter Freunden, kommt sofort an, zählt Ungelesenes
  const schreib = (as, gid, text) => fr(as, '/chat', { gid, text }), chat = (as, gid, before = '') => call('GET', `friends/chat?gid=${gid}&before=${before}`, { as });
  assert.deepEqual([(await schreib(F.w.t, F.v.gid, 'Hallo')).status, (await chat(F.w.t, F.v.gid)).status, (await schreib(F.u.t, F.v.gid, '  ')).status, (await schreib(F.u.t, F.v.gid, 'x'.repeat(501))).status, (await schreib(F.u.t, F.v.gid, 'https://x.de')).status], [403, 403, 400, 400, 400]);
  const eins = await schreib(F.u.t, F.v.gid, 'Hallo Veit\nSpielst du mit?'); assert.deepEqual([eins.mine, eins.text], [true, 'Hallo Veit\nSpielst du mit?']);
  kam = await veit.until(m => m.t === 'msg'); assert.deepEqual([kam.gid, kam.m.mine, kam.m.id], [F.u.gid, false, eins.id]);
  r = (await sicht(F.v.t)).friends[0]; assert.deepEqual([r.unread, r.chat.text, r.chat.mine], [1, 'Hallo Veit Spielst du mit?', false]); assert.equal((await sicht(F.u.t)).friends[0].unread, 0);
  sag(veit, { t: 'read', gid: F.u.gid, id: 999999 }); kam = await veit.until(m => m.t === 'read'); assert.equal(kam.unread, 0);
  const zwei = await schreib(F.v.t, F.u.gid, 'Du Doofkopf'); assert.equal((await sicht(F.v.t)).friends[0].unread, 0); assert.equal((await sicht(F.u.t)).friends[0].unread, 1);
  r = await chat(F.u.t, F.v.gid); assert.deepEqual([r.list.map(m => m.id), r.more], [[eins.id, zwei.id], false]); assert.deepEqual((await chat(F.u.t, F.v.gid, zwei.id)).list.map(m => m.id), [eins.id]);
  // Melden bringt die Nachricht in die Verwaltung, sonst sieht sie dort niemand
  assert.equal((await adm('GET', 'chats')).list.length, 0); assert.equal((await fr(F.v.t, `/chat/${zwei.id}/report`, {})).status, 400); assert.equal((await fr(F.w.t, `/chat/${zwei.id}/report`, {})).status, 404);
  for (let i = 0; i < 2; i++) assert.equal((await fr(F.u.t, `/chat/${zwei.id}/report`, {})).ok, true);
  r = (await adm('GET', 'chats')).list; assert.deepEqual([r.length, r[0].nick, r[0].giver, r[0].text, r[0].before.map(b => [b.nick, b.text])], [1, 'Veit', 'Ute', 'Du Doofkopf', [['Ute', 'Hallo Veit\nSpielst du mit?']]]);
  assert.equal((await fr(F.u.t, `/chat/${zwei.id}`, 0, 'DELETE')).status, 403); assert.equal((await fr(F.v.t, `/chat/${zwei.id}`, 0, 'DELETE')).ok, true); await ute.until(m => m.gone === zwei.id && m.friends[0].unread === 0);
  assert.equal((await adm('GET', 'chats')).list.length, 1); await adm('DELETE', 'chats/' + r[0].id); assert.equal((await adm('GET', 'chats')).list.length, 0);
  for (let i = 0; i < 40; i++) r = await schreib(F.u.t, F.v.gid, 'Nummer ' + i); assert.equal(r.status, 429);
  r = await chat(F.v.t, F.u.gid); assert.deepEqual([r.list.length, r.more], [40, false]); r = await adm('GET', 'backup'); assert.equal('chat' in r, false); assert.deepEqual(r.profiles.find(p => p.about).about, 'Neu');
  // Herausfordern: nur Freunde, nur Spiele mit Bestenliste, gleich viel reicht nicht
  const duell = (as, body, path = '') => fr(as, '/duel' + path, body), stark = { gid: F.v.gid, game: 'arcade/snake', mode: 'a', score: 100 };
  assert.deepEqual([(await duell(F.w.t, stark)).status, (await duell(F.u.t, { ...stark, game: 'gibt/es-nicht' })).status, (await duell(F.u.t, { ...stark, score: 1.5 })).status, (await duell(F.u.t, { ...stark, mode: 'quatsch' })).status], [403, 404, 400, 400]);
  let du = await duell(F.u.t, stark); assert.deepEqual([du.mine, du.score, du.got, du.won, du.rev], [true, 100, null, null, false]); assert.equal((await duell(F.u.t, stark)).status, 409);
  kam = await veit.until(m => m.t === 'msg' && m.m.duel); assert.deepEqual([kam.gid, kam.m.mine, kam.m.duel.mine, kam.m.duel.score, kam.m.res], [F.u.gid, false, false, 100, undefined]);
  r = await sicht(F.v.t); assert.deepEqual([r.duels.length, r.duels[0].gid, r.duels[0].id, r.friends[0].unread > 0], [1, F.u.gid, du.id, true]);
  assert.deepEqual([(await duell(F.u.t, { score: 500 }, '/' + du.id)).status, (await duell(F.w.t, { score: 500 }, '/' + du.id)).status, (await duell(F.v.t, {}, `/${du.id}/again`)).status, (await fr(F.v.t, `/chat/${kam.m.id}/report`, {})).status], [403, 404, 400, 400]);
  await duell(F.v.t, { score: 80 }, '/' + du.id); kam = await ute.until(m => m.t === 'duel' && m.d.got === 80); assert.equal(kam.d.won, null);
  await setz(F.v.t, { hide: true }); assert.equal((await sicht(F.u.t)).duels[0].got, null); await setz(F.v.t, { hide: false });
  assert.deepEqual([(await duell(F.v.t, { score: 60 }, '/' + du.id)).got, (await duell(F.v.t, { score: 100 }, '/' + du.id)).won], [80, null]);
  r = await duell(F.v.t, { score: 130 }, '/' + du.id); assert.deepEqual([r.won, r.got, r.how], [true, 130, '']); kam = await ute.until(m => m.t === 'msg' && m.m.res); assert.deepEqual([kam.m.mine, kam.m.duel.won, kam.m.duel.got], [false, false, 130]);
  assert.equal((await duell(F.v.t, { score: 999 }, '/' + du.id)).got, 130); assert.equal((await sicht(F.u.t)).duels.length, 0);
  // Revanche: nur der Verlierer, nur einmal, gegen die neuen Punkte. Aufgeben zählt als verloren
  assert.equal((await duell(F.v.t, {}, `/${du.id}/again`)).status, 400); const rev = await duell(F.u.t, {}, `/${du.id}/again`); assert.deepEqual([rev.mine, rev.score, rev.rev], [false, 130, true]); assert.equal((await duell(F.u.t, {}, `/${du.id}/again`)).status, 409);
  r = await duell(F.u.t, {}, `/${rev.id}/stop`); assert.deepEqual([r.won, r.how], [false, 'auf']);
  // Zurückziehen: Karte löschen
  du = await duell(F.u.t, stark); const karte = (await chat(F.u.t, F.v.gid)).list.at(-1); assert.equal(karte.duel.id, du.id); await fr(F.u.t, `/chat/${karte.id}`, 0, 'DELETE'); await veit.until(m => m.gone === karte.id && !m.duels.length); assert.equal((await duell(F.v.t, { score: 500 }, '/' + du.id)).status, 404);
  await duell(F.u.t, stark); assert.equal('duels' in (await adm('GET', 'backup')), false);
  // Freund weg: Chat weg
  await fr(F.v.t, '/' + F.u.gid, 0, 'DELETE'); assert.equal((await chat(F.v.t, F.u.gid)).status, 403); await fr(F.v.t, '', { gid: F.u.gid }); await fr(F.u.t, '/accept', { gid: F.v.gid }); assert.equal((await chat(F.v.t, F.u.gid)).list.length, 0); assert.equal((await sicht(F.v.t)).duels.length, 0);
  await ute.until(m => m.t === 'state' && m.friends[0]?.on && !m.friends[0].chat);
  // Verbindung weg: offline. Sicherung nimmt Freunde mit. Account weg: Freund weg
  veit.ws.close(); await ute.until(m => m.friends[0].on === false); assert.equal((await adm('GET', 'backup')).friends.length, 1);
  await call('POST', 'account/delete', { as: F.v.t, body: { password: 'geheim-v' } }); await ute.until(m => !m.friends.length); ute.ws.close();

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

  // Spielstände: hochladen, anderes Gerät bekommt Bescheid, Streit entscheidet der Browser
  const G1 = 'a'.repeat(16), G2 = 'b'.repeat(16), sv = {}; for (const n of ['Sina', 'Sven']) sv[n] = (await call('POST', 'account/register', { as: '', ip: '8.5.5.' + n.length + n.charCodeAt(1), body: { first: n, last: 'Test', email: n + '@stand.de', password: 'geheim-sv', nick: n } })).token;
  const hoch = (as, device, ...l) => call('PUT', 'saves', { as, body: { device, list: l.map(([id, base, data]) => ({ id, base, data })) } }), was = async (as, q = '') => (await call('GET', 'saves' + q, { as })).list, hol = (as, ...ids) => call('POST', 'saves/load', { as, body: { ids } });
  assert.deepEqual([(await call('GET', 'saves', { as: '' })).status, (await hoch('', G1, ['seite', 0, 'pX'])).status, (await hol('', 'seite')).status], [401, 401, 401]);
  const zu = await offen(sv.Sina); await zu.until(m => m.t === 'state');
  r = await hoch(sv.Sina, G1, ['seite', 0, 'p1'], ['zu-zweit/schach3d', 0, 'pschach']); const v1 = r.saved.seite; assert.ok(v1 > 1e12); assert.deepEqual(r.other, {});
  const bescheid = await zu.until(m => m.t === 'save'); assert.deepEqual([bescheid.device, bescheid.ids], [G1, ['seite', 'zu-zweit/schach3d']]); zu.ws.close();
  assert.deepEqual(await was(sv.Sina, '?id=seite'), { seite: [v1, G1] }); assert.equal(Object.keys(await was(sv.Sina)).length, 2); assert.deepEqual(await was(sv.Sven), {}); assert.deepEqual((await hol(sv.Sven, 'seite')).list, {});
  r = await hoch(sv.Sina, G2, ['seite', 0, 'p2'], ['arcade/snake', 0, 'pneu']); assert.deepEqual([r.other.seite, Object.keys(r.saved)], [{ rev: v1, device: G1, data: 'p1' }, ['arcade/snake']]); // kennt die andere Fassung noch nicht
  r = await hoch(sv.Sina, G2, ['seite', v1, 'p2']); assert.ok(r.saved.seite > v1); assert.equal((await hoch(sv.Sina, G1, ['seite', v1, 'p3'])).other.seite.data, 'p2');
  assert.ok((await hoch(sv.Sina, G2, ['seite', 0, 'p4'])).saved.seite); assert.equal((await hol(sv.Sina, 'seite', 'gibts/nicht')).list.seite.data, 'p4'); // eigene ältere darf es ersetzen
  for (const [id, base, data] of [['../x', 0, 'p'], ['', 0, 'p'], ['a/b', 'x', 'p'], ['a/b', 0, 'quatsch'], ['a/b', 0, 5]]) assert.equal((await hoch(sv.Sina, G1, [id, base, data])).status, 400, id);
  assert.equal((await hoch(sv.Sina, 'x', ['a/b', 0, 'p'])).status, 400); assert.equal((await hoch(sv.Sina, G1, ['a/b', 0, 'p' + 'x'.repeat(1_000_000)])).status, 413); assert.equal((await hoch(sv.Sina, G1, ['a/b', 0, 'p' + 'x'.repeat(1_600_000)])).status, 413);
  for (let i = 0; i < 9; i++) r = await hoch(sv.Sina, G1, ['gross/' + i, 0, 'p' + 'x'.repeat(900_000)]); assert.equal(r.status, 413); assert.match(r.error, /voll/); // Platz je Account
  const eilig = await fetch(`${BASE}/api/saves/schnell`, { method: 'POST', headers: { origin: SITE }, body: JSON.stringify({ token: sv.Sven, device: G1, list: [{ id: 'arcade/snake', base: 0, data: 'peilig' }] }) }); assert.equal(eilig.status, 200); assert.equal((await hol(sv.Sven, 'arcade/snake')).list['arcade/snake'].data, 'peilig');
  assert.equal((await fetch(`${BASE}/api/saves/schnell`, { method: 'POST', headers: { origin: SITE }, body: '{"token":"s0"}' })).status, 401);
  r = await hol(sv.Sina, 'gross/0', 'gross/1', 'seite'); assert.deepEqual(Object.keys(r.list), ['gross/0']);
  assert.equal(JSON.stringify(await call('GET', 'admin/backup', { as: KEY })).includes('gross/0'), false);
  assert.equal((await call('POST', 'account/delete', { as: sv.Sina, body: { password: 'geheim-sv' } })).ok, true); assert.equal((await was(sv.Sina)), undefined);

  // Benachrichtigungen: nur wenn die Seite nicht zu sehen ist, nur was man will, und nach dem Abmelden nichts mehr
  const P = {}; for (const [k, nick] of [['p', 'Pia'], ['q', 'Quin']]) { const x = await call('POST', 'account/register', { as: '', ip: '8.6.6.' + k.charCodeAt(0), body: { first: nick, last: 'Geheim', email: `${k}@push.de`, password: 'geheim-' + k, nick } }); P[k] = { t: x.token, gid: x.account.gid }; }
  const push = (method, as, body, path = '') => call(method, 'friends/push' + path, { as, body }), handy = bell.neu('handy');
  r = await push('GET', P.q.t); assert.equal(r.endpoint, ''); const vapid = r.key; assert.equal(Buffer.from(vapid, 'base64url').length, 65); assert.equal((await push('GET', '')).status, 401);
  for (const bad of ['https://boese.test/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://x@fcm.googleapis.com/x', 'https://fcm.googleapis.com.boese.test/x', 'quatsch', 5]) assert.equal((await push('PUT', P.q.t, { ...handy, endpoint: bad })).status, 400, bad);
  assert.equal((await push('PUT', P.q.t, { ...handy, p256dh: 'AAAA' })).status, 400); assert.equal((await push('PUT', P.q.t, { ...handy, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url') })).status, 400);
  assert.equal((await push('POST', P.q.t, {}, '/test')).status, 409);
  assert.deepEqual(await push('PUT', P.q.t, { ...handy, off: ['room', 'quatsch'] }), { status: 200, cors: SITE, key: vapid, endpoint: handy.endpoint });
  await push('POST', P.q.t, {}, '/test'); let m = await bell.until(1); assert.deepEqual([m.good, m.key, m.title, m.tag], [true, vapid, 'Plyon Games', 'probe']);
  await fr(P.p.t, '', { gid: P.q.gid }); m = await bell.until(2); assert.deepEqual([m.title, m.body, m.hash], ['Pia', 'möchte dein Freund sein', '#anfragen']);
  await fr(P.q.t, '/accept', { gid: P.p.gid }); await fr(P.p.t, '/chat', { gid: P.q.gid, text: 'Hallo\n' + 'ä'.repeat(400) }); m = await bell.until(3);
  assert.deepEqual([m.title, m.body.slice(0, 8), [...m.body].length, m.tag, m.hash, m.ttl], ['Pia', 'Hallo ää', 200, `chat-${P.p.gid}`, `#soziales=${P.p.gid}`, 259200]); assert.equal(/Geheim|push\.de/.test(JSON.stringify(bell.kam)), false);
  await fr(P.p.t, '/duel', { gid: P.q.gid, game: 'arcade/snake', mode: 'a', score: 1234567 }); m = await bell.until(4); assert.equal(m.body, 'Schlag meine 1.234.567 Punkte in einem Spiel');
  // Seite offen und zu sehen: keine Meldung. Im Hintergrund wieder schon. Eigene Nachrichten nie.
  const da2 = await offen(P.q.t); await da2.until(m => m.t === 'state'); await fr(P.p.t, '/chat', { gid: P.q.gid, text: 'siehst du' }); await da2.until(m => m.t === 'msg'); await new Promise(k => setTimeout(k, 300)); assert.equal(bell.kam.length, 4);
  da2.ws.send('{"t":"away","on":true}'); await new Promise(k => setTimeout(k, 100)); await fr(P.p.t, '/chat', { gid: P.q.gid, text: 'jetzt' }); assert.equal((await bell.until(5)).body, 'jetzt');
  da2.ws.send('{"t":"away","on":false}'); await new Promise(k => setTimeout(k, 100)); await fr(P.p.t, '/chat', { gid: P.q.gid, text: 'wieder da' }); await new Promise(k => setTimeout(k, 300)); assert.equal(bell.kam.length, 5); da2.ws.close(); await new Promise(k => setTimeout(k, 200));
  await push('PUT', P.q.t, { ...handy, off: ['msg'] }); await fr(P.p.t, '/chat', { gid: P.q.gid, text: 'still' }); await new Promise(k => setTimeout(k, 300)); assert.equal(bell.kam.length, 5);
  // Zweites Gerät, dann meldet sich dort jemand anderes an: Die Adresse gehört immer nur einem
  const q2 = (await call('POST', 'account/login', { as: '', ip: '8.6.6.9', body: { email: 'q@push.de', password: 'geheim-q' } })).token; await push('PUT', q2, { ...bell.neu('tablet') }); await fr(P.p.t, '/chat', { gid: P.q.gid, text: 'zwei' }); assert.equal((await bell.until(6)).to, 'tablet');
  await push('PUT', P.p.t, handy); assert.equal((await push('GET', P.q.t)).endpoint, ''); await push('DELETE', P.p.t); assert.equal((await push('GET', P.p.t)).endpoint, '');
  await call('POST', 'account/logout', { as: q2, body: {} }); await fr(P.p.t, '/chat', { gid: P.q.gid, text: 'weg' }); await new Promise(k => setTimeout(k, 300)); assert.equal(bell.kam.length, 6);
  await push('PUT', P.q.t, handy); bell.status = 500; assert.equal((await push('POST', P.q.t, {}, '/test')).status, 502); assert.ok((await push('GET', P.q.t)).endpoint);
  bell.status = 410; assert.equal((await push('POST', P.q.t, {}, '/test')).status, 410); assert.equal((await push('GET', P.q.t)).endpoint, ''); // Browser hat die Adresse aufgegeben
  assert.equal(/vapid|p256dh/.test(JSON.stringify(await call('GET', 'admin/backup', { as: KEY }))), false);

  // Bremse gegen Spam: höchstens fünf in zehn Minuten je Anschluss
  const codes = []; for (let i = 0; i < 6; i++) codes.push((await write('Nr ' + i, { ip: '9.9.9.9' })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  for (let i = 0; i < 10; i++) await call('GET', 'admin/comments', { as: 'falsch', ip: '8.8.8.8' });
  assert.equal((await call('GET', 'admin/comments', { as: KEY, ip: '8.8.8.8' })).status, 429);
});
