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

test('Sterne, Kommentare, Meldungen, Admin', { timeout: 60_000 }, async t => {
  const list = createServer((_, r) => r.end('[{"id":"arcade/snake"},{"id":"puzzle/memory"}]')).listen(0);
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
  assert.equal((await call('DELETE', `comments/${id}`)).comments.length, 0);

  // Bremse gegen Spam: höchstens fünf in zehn Minuten je Anschluss
  const codes = []; for (let i = 0; i < 6; i++) codes.push((await write('Nr ' + i, { ip: '9.9.9.9' })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  for (let i = 0; i < 10; i++) await call('GET', 'admin/comments', { as: 'falsch', ip: '8.8.8.8' });
  assert.equal((await call('GET', 'admin/comments', { as: KEY, ip: '8.8.8.8' })).status, 429);
});
