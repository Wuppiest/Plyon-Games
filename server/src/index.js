// Plyon-Server: Accounts, Sterne, Kommentare, Bestenlisten und Räume zum Online-Spielen. Läuft als Cloudflare Worker im kostenlosen Plan.
import { Store } from './store.js';
import { Room } from './room.js';
import { Backup } from './backup.js';
import { BIG } from './accounts.js';
import { BODY } from './saves.js';
import { CODE } from './util.js';
import ADMIN from './admin.js';
export { Backup, Room, Store };

const JSON_HEAD = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const MAX_BODY = 4096;
const bearer = req => req.headers.get('authorization')?.match(/^Bearer (.{1,200})$/)?.[1] ?? '';

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('origin');
    const cors = origin === env.SITE ? { 'access-control-allow-origin': origin, vary: 'origin' } : { vary: 'origin' };
    const send = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...JSON_HEAD, ...cors } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors,
      'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' } });
    if (url.pathname === '/admin' && req.method === 'GET') return new Response(ADMIN, { headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" } });
    if (!url.pathname.startsWith('/api/')) return send(404, { error: 'Nicht gefunden' });

    // Schreiben darf nur unsere Seite (oder die Admin-Seite auf diesem Server)
    if (req.method !== 'GET' && origin !== env.SITE && origin !== url.origin) return send(403, { error: 'Falsche Seite' });
    if (url.pathname === '/api/friends/ws') {
      if (origin !== env.SITE) return send(403, { error: 'Falsche Seite' });
      return req.headers.get('upgrade') === 'websocket' ? env.STORE.get(env.STORE.idFromName('main'), { locationHint: 'weur' }).fetch(req) : send(426, { error: 'Nur als WebSocket' });
    }
    const pic = url.pathname.match(/^\/api\/pic\/(\d{4}-\d{4})$/)?.[1];
    if (pic && req.method === 'GET') {
      const [, type, data] = (await env.STORE.get(env.STORE.idFromName('main'), { locationHint: 'weur' }).pic(pic, url.searchParams.get('v') ?? '')).match(/^data:(image\/(?:webp|jpeg|png));base64,(.+)$/) ?? [];
      return data ? new Response(Uint8Array.from(atob(data), c => c.charCodeAt(0)), { headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=604800', 'cross-origin-resource-policy': 'cross-origin' } }) : send(404, { error: 'Kein Bild' });
    }
    // Räume: api/rooms/<code> zeigt, wer da ist, api/rooms/<code>/ws ist die Verbindung zur Partie
    const [, code, live] = url.pathname.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/) ?? [];
    if (code && req.method === 'GET') {
      if (!CODE.test(code)) return send(404, { error: 'Diesen Raum gibt es nicht' });
      const room = env.ROOM.get(env.ROOM.idFromName(code), { locationHint: 'weur' });
      if (live) {
        if (origin !== env.SITE) return send(403, { error: 'Falsche Seite' });
        return req.headers.get('upgrade') === 'websocket' ? room.fetch(req) : send(426, { error: 'Nur als WebSocket' });
      }
      const info = await room.info(bearer(req)).catch(e => { console.error(e); return undefined; });
      return info ? send(200, info) : info === null ? send(404, { error: 'Diesen Raum gibt es nicht oder nicht mehr' }) : send(503, { error: 'Der Server hat gerade ein Problem' });
    }
    let body = {};
    if (req.method === 'PUT' || req.method === 'POST') {
      const max = url.pathname === '/api/account' ? BIG : /^\/api\/saves(\/(load|schnell))?$/.test(url.pathname) ? BODY : MAX_BODY; // Profilbild, Spielstände
      if (Number(req.headers.get('content-length')) > max) return send(413, { error: 'Zu lang' });
      const text = await req.text();
      if (text.length > max) return send(413, { error: 'Zu lang' });
      try { body = JSON.parse(text || '{}'); } catch { return send(400, { error: 'Kein gültiges JSON' }); }
      if (!body || typeof body !== 'object') return send(400, { error: 'Kein gültiges JSON' });
    }
    // Beim Schließen der Seite kommt der Browser nicht mehr dazu, erst nach Erlaubnis zu fragen (CORS). Ohne eigene Kopfzeilen muss er das nicht, dann steht die Anmeldung im Text.
    const token = url.pathname === '/api/saves/schnell' && /^s?[0-9a-f]{40,64}$/.test(body.token) ? body.token : bearer(req);
    try {
      const store = env.STORE.get(env.STORE.idFromName('main'), { locationHint: 'weur' });
      const [status, out] = await store.handle({
        method: req.method, path: url.pathname.slice(5), query: Object.fromEntries(url.searchParams), body, token,
        ip: req.headers.get('cf-connecting-ip') ?? 'lokal',
      });
      return send(status, out);
    } catch (e) {
      console.error(e);
      return send(503, { error: 'Der Server hat gerade ein Problem' });
    }
  },
};
