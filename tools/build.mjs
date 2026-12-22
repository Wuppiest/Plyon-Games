// Baut games.json aus dem Ordner games/. Aufruf: node tools/build.mjs
// games/<kategorie>/<spiel>.html  oder  games/<kategorie>/<spiel>/index.html (mit eigenen Dateien)
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const isHtml = f => /\.html?$/i.test(f);
const COVER = ['png', 'webp', 'jpg', 'jpeg', 'gif', 'svg'];
const GENERIC = /^(document|untitled|index|game|spiel|title|test|)$/i;
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' };

const pretty = s => s.replace(/[-_]+/g, ' ').trim().replace(/(^|\s)\S/g, c => c.toUpperCase());
const label = s => { const t = s.replace(/[-_]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const decode = s => s
  .replace(/&#(x?)([0-9a-f]+);/gi, (m, x, n) => { const c = parseInt(n, x ? 16 : 10); return c <= 0x10ffff ? String.fromCodePoint(c) : m; })
  .replace(/&(\w+);/g, (m, n) => ENT[n] ?? m).replace(/\s+/g, ' ').trim();

export function readMeta(html) {
  const out = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const name = tag.match(/\bname\s*=\s*["']plyon:(\w+)["']/i)?.[1];
    const content = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (name && content) out[name.toLowerCase()] = decode(content[1] ?? content[2]);
  }
  out.title ??= decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
  return out;
}

export function scan(root) {
  const games = [], warnings = [];
  // Spiele ohne Touch-Steuerung, eine ID pro Zeile: bekommen auf dem Handy einen Hinweis
  const keysFile = join(root, 'games/nur-tastatur.txt');
  const keysOnly = new Set(existsSync(keysFile) ? readFileSync(keysFile, 'utf8').split(/\s+/) : []);
  // Beschreibungen, eine Zeile je Spiel: "name: Text" oder "kategorie/name: Text"
  const infoFile = join(root, 'games/infos.txt');
  const infos = new Map((existsSync(infoFile) ? readFileSync(infoFile, 'utf8').split('\n') : [])
    .map(l => l.match(/^([^#:\s][^:]*):\s*(.+)$/)).filter(Boolean).map(m => [m[1].trim(), m[2].trim()]));
  // Spiele, die online unter Freunden gehen: "kategorie/name: Anzahl Spieler"
  const onlineFile = join(root, 'games/online.txt');
  const online = new Map([...(existsSync(onlineFile) ? readFileSync(onlineFile, 'utf8') : '').matchAll(/^([^#:\s][^:]*):\s*([2-4])\s*$/gm)].map(m => [m[1].trim(), Number(m[2])]));
  const list = dir => readdirSync(join(root, dir), { withFileTypes: true })
    .filter(e => !/^[._]/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));

  const add = (path, name, category, covers) => {
    const html = readFileSync(join(root, path), 'utf8');
    const meta = readMeta(html);
    const cover = covers.find(c => existsSync(join(root, c)));
    const id = path.replace(/^games\//, '').replace(/\/index\.html?$/i, '').replace(/\.html?$/i, '');
    const info = meta.info || infos.get(id) || infos.get(id.split('/').pop());
    games.push({
      id,
      title: GENERIC.test(meta.title) ? pretty(name) : meta.title,
      category: meta.category || (category ? label(category) : 'Sonstige'),
      path,
      ...(info && { info }),
      ...(cover && { cover }),
      // Mehrspieler-Spiel, das auf eine Plyon-Gegenstelle wartet: der Player startet es im Computer-Modus
      // Mindestgröße, z. B. <meta name="plyon:size" content="600x620">: auf kleineren Schirmen verkleinert der Player das Spiel
      ...(/^\d+x\d+$/.test(meta.size) && { size: meta.size.split('x').map(Number) }),
      ...(keysOnly.has(id) && { keys: true }),
      ...(html.includes('plyon:mp:') && { mp: true }),
      ...(html.includes('plyon:mp:') && online.has(id) && { online: online.get(id) }),
    });
  };
  const addFile = (dir, file, category) => {
    const base = file.replace(/\.html?$/i, '');
    add(`${dir}/${file}`, base, category, COVER.map(x => `${dir}/${base}.${x}`));
  };
  // Startdatei eines Spielordners: index.html, sonst die einzige HTML-Datei
  const entry = dir => {
    const html = list(dir).filter(e => e.isFile() && isHtml(e.name)).map(e => e.name);
    return html.find(f => /^index\.html?$/i.test(f)) ?? (html.length === 1 ? html[0] : null);
  };
  const addFolder = (dir, name, category, file) =>
    add(`${dir}/${file}`, name, category, COVER.map(x => `${dir}/cover.${x}`));

  for (const e of list('games')) {
    const dir = `games/${e.name}`;
    if (e.isFile()) { if (isHtml(e.name)) addFile('games', e.name, ''); continue; }
    if (!e.isDirectory()) continue;
    const inside = list(dir);
    if (inside.some(f => f.isFile() && /^index\.html?$/i.test(f.name))) { addFolder(dir, e.name, '', entry(dir)); continue; }
    for (const g of inside) {
      if (g.isFile() && isHtml(g.name)) addFile(dir, g.name, e.name);
      else if (g.isDirectory()) {
        const file = entry(`${dir}/${g.name}`);
        if (file) addFolder(`${dir}/${g.name}`, g.name, e.name, file);
        else warnings.push(`${dir}/${g.name}: keine index.html gefunden, übersprungen`);
      }
    }
  }
  games.sort((a, b) => a.title.localeCompare(b.title, 'de', { numeric: true }));
  return { games, warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { games, warnings } = scan('.');
  writeFileSync('games.json', JSON.stringify(games, null, 1) + '\n');
  warnings.forEach(w => console.warn('Achtung:', w));
  console.log(`${games.length} Spiele in games.json`);
}
