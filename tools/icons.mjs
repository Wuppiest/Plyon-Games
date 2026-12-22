// Ersetzt alle Emojis in Spielen und Seite durch die Zeichen unserer Icon-Schrift und bindet assets/icons.js ein.
// Läuft auch beim Veröffentlichen, neue Spiele brauchen also nichts Besonderes. Mehrfach ausführen ist unschädlich.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const MAP = new Map(JSON.parse(/new Map\((".*?")\.split/.exec(fs.readFileSync(root + '/assets/icons.js', 'utf8'))[1]).split(' ').map(e => [e.slice(0, -1), e.slice(-1)]));
const FALLBACK = MAP.get('⭐');
const EMOJI = /\p{RI}\p{RI}|[0-9#*]\uFE0F?\u20E3|(?![0-9#*©®™])\p{Emoji}(?:\p{EMod}|\uFE0F|\uFE0E)?(?:\u200D\p{Emoji}(?:\p{EMod}|\uFE0F)?)*/gu;
const unknown = new Set();
export const convert = s => {
  // geschriebene Codes (&#9829; \u2665 \u{1F525}) erst in Zeichen verwandeln, aber nur wenn es Emojis sind
  const lit = (all, cp) => { const c = String.fromCodePoint(...cp); return MAP.has(c.replace(/\uFE0F/g, '')) ? c : all; };
  s = s.replace(/&#(x[0-9a-f]+|\d+);/gi, (a, n) => lit(a, [n[0] === 'x' || n[0] === 'X' ? parseInt(n.slice(1), 16) : +n]))
    .replace(/(?<!\\)\\u\{([0-9a-f]+)\}/gi, (a, n) => lit(a, [parseInt(n, 16)]))
    .replace(/(?<!\\)(?:\\ud[89ab][0-9a-f]{2}\\ud[c-f][0-9a-f]{2}|\\u2[0-9a-f]{3})(?:\\ufe0f)?/gi, a => { const c = JSON.parse(`"${a}"`); return MAP.has(c.replace(/\uFE0F/g, '')) ? c : a; });
  s = s.replace(/<title>[^<]*<\/title>/i, t => t.replace(EMOJI, '').replace(/>\s+/, '>'));
  return s.replace(EMOJI, e => {
    const k = e.replace(/[\uFE0E\uFE0F]|\p{EMod}/gu, ''), hit = MAP.get(k) ?? MAP.get([...k][0]);
    if (!hit) unknown.add(e);
    return hit ?? FALLBACK;
  });
};

const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? files(dir + '/' + f.name) : dir + '/' + f.name);
if (process.argv[1] === import.meta.filename) {
  const ICON = /[\uE000-\uE3FF]/; let n = 0;
  const all = [...files(root + '/games'), ...files(root + '/assets'), root + '/index.html', root + '/datenschutz.html']
    .filter(f => /\.(html|js|css|txt)$/.test(f) && !f.endsWith('/assets/icons.js'));
  const used = new Set();
  for (const f of all) {
    const old = fs.readFileSync(f, 'utf8'), s = convert(old);
    if (ICON.test(s)) used.add(f);
    if (s !== old) { fs.writeFileSync(f, s); n++; }
  }
  for (const f of all.filter(f => f.endsWith('.html') && f.includes('/games/'))) {
    // Spiele mit eigenem Ordner: zählt auch, was in ihren Skripten steht
    const own = path.dirname(f), isDir = path.basename(f) === 'index.html';
    if (!used.has(f) && !(isDir && [...used].some(u => u.startsWith(own + '/')))) continue;
    const s = fs.readFileSync(f, 'utf8'); if (s.includes('assets/icons.js"')) continue;
    const tag = `<script src="${path.relative(own, root).split(path.sep).join('/')}/assets/icons.js"></script>`;
    fs.writeFileSync(f, /<head[^>]*>/i.test(s) ? s.replace(/<head[^>]*>/i, h => h + '\n' + tag) : /<!doctype[^>]*>/i.test(s) ? s.replace(/<!doctype[^>]*>/i, h => h + '\n' + tag) : tag + '\n' + s);
  }
  console.log(`${n} Dateien umgestellt`, unknown.size ? 'ohne eigenes Icon: ' + [...unknown].join(' ') : '');
}
