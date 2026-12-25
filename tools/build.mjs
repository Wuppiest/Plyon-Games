// Baut games.json aus dem Ordner games/. Aufruf: node tools/build.mjs
// games/<kategorie>/<spiel>.html  oder  games/<kategorie>/<spiel>/index.html (mit eigenen Dateien)
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const isHtml = f => /\.html?$/i.test(f);
const COVER = ['png', 'webp', 'jpg', 'jpeg', 'gif', 'svg'];
const GENERIC = /^(document|untitled|index|game|spiel|title|test|)$/i;
const PIXEL = /assets\/(arcade\.js|retro\.js|retro\.css)\b/;
const SEATS = { 'gegen-den-bot': 1, 'zu-zweit': 2, 'zu-dritt': 3, 'zu-viert': 4 };
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' };

const pretty = s => s.replace(/[-_]+/g, ' ').trim().replace(/(^|\s)\S/g, c => c.toUpperCase());
// Der Ordner arcade ist älter als der Bereich Arcade und heißt auf der Seite deshalb "Action"
const label = s => { const t = s.replace(/[-_]+/g, ' ').trim(); return t.toLowerCase() === 'arcade' ? 'Action' : t.charAt(0).toUpperCase() + t.slice(1); };
// NACHTLANDUNG steht in der Bibliothek als Nachtlandung
const calmDown = t => /\p{Lu}{5}/u.test(t) && t === t.toUpperCase() ? pretty(t.toLowerCase()) : t;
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

// Wann kam welche Datei dazu? Aus der Git-Geschichte, noch nicht eingecheckte Dateien fehlen darin.
export function addedDates(log) {
  const out = new Map(); let day = '';
  for (const l of log.split('\n')) if (l[0] === '@') day = l.slice(1); else if (l) out.set(l, day); // neueste zuerst, das älteste Datum bleibt stehen
  return out;
}

export function scan(root, dates) {
  const games = [], warnings = [];
  // Spiele ohne Touch-Steuerung, eine ID pro Zeile: bekommen auf dem Handy einen Hinweis
  const keysFile = join(root, 'games/nur-tastatur.txt');
  const keysOnly = new Set(existsSync(keysFile) ? readFileSync(keysFile, 'utf8').split(/\s+/) : []);
  // Bereich Arcade: alles mit unserem Pixel-Gerüst (arcade.js, retro.js, retro.css), dazu die Spiele aus games/arcade.txt
  const arcadeFile = join(root, 'games/arcade.txt'), inArcade = new Set();
  for (const l of existsSync(arcadeFile) ? readFileSync(arcadeFile, 'utf8').split('\n') : []) if (l.trim() && l[0] !== '#') inArcade.add(l.trim());
  // Farben für den hellen Bereich, geschrieben von tools/bilder/bau.cjs: "name: #Farbe #Schatten oben"
  const paintFile = join(root, 'games/farben.txt'), paints = new Map((existsSync(paintFile) ? readFileSync(paintFile, 'utf8').split('\n') : [])
    .map(l => l.match(/^([^#:\s]+):\s*(#[0-9a-f]{6})(?:\s+(#[0-9a-f]{6}))?(\s+oben)?\s*$/i)).filter(Boolean).map(([, id, color, shade, top]) => [id, { color, ...(shade && { shade }), ...(top && { top: true }) }]));
  // Beschreibungen, eine Zeile je Spiel: "name: Text" oder "kategorie/name: Text"
  const infoFile = join(root, 'games/infos.txt');
  const infos = new Map((existsSync(infoFile) ? readFileSync(infoFile, 'utf8').split('\n') : [])
    .map(l => l.match(/^([^#:\s][^:]*):\s*(.+)$/)).filter(Boolean).map(m => [m[1].trim(), m[2].trim()]));
  // Studios, eine Zeile je Studio: "Studio: name, kategorie/name", * gilt für alle übrigen
  const studioFile = join(root, 'games/studios.txt'), studios = new Map();
  for (const l of existsSync(studioFile) ? readFileSync(studioFile, 'utf8').split('\n') : []) {
    const [, studio, names] = l.match(/^([^#:\s][^:]*):\s*(.+)$/) ?? [];
    for (const n of names?.split(',') ?? []) studios.set(n.trim(), studio.trim());
  }
  // Spiele, die online unter Freunden gehen, eine Zeile je Datei: "zu-dritt/name".
  // Kann eine Datei alles selbst, auch alleine: "karten/name 2-4"
  const onlineFile = join(root, 'games/online.txt');
  const online = new Set((existsSync(onlineFile) ? readFileSync(onlineFile, 'utf8') : '').split('\n').map(l => l.trim()));
  const range = new Map([...online].map(l => l.match(/^([^#\s]+)\s+([2-4])-([2-4])$/)).filter(Boolean).map(m => [m[1], [2, 3, 4].filter(n => n >= m[2] && n <= m[3])]));
  // Einstellungen für die Partie unter Freunden (einstellungen.txt) und alleine (optionen.txt), Aufbau siehe Kopf der Dateien
  const readRules = file => new Map((existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8').split('\n') : [])
    .map(l => l.match(/^([^#:\s]+):\s*(.+)$/)).filter(Boolean).map(([, id, text]) => [id, text.split(';').map(part => {
      const [, own, key, name, list] = part.trim().match(/^(@?)([a-z]+)=([^:]+):\s*(.+)$/) ?? [];
      if (!key) { warnings.push(`${file}, ${id}: "${part.trim()}" nicht verstanden`); return null; }
      const all = list.split(',').map(v => v.trim()), value = v => v === 'ja' ? true : v === 'nein' ? false : /^\d+$/.test(v) ? Number(v) : v;
      return { key, name: name.trim(), values: all.map(v => value(v.replace(/\*$/, ''))), std: value((all.find(v => v.endsWith('*')) ?? all[0]).replace(/\*$/, '')), ...(own && { own: true }) };
    }).filter(Boolean)]));
  // Bestenlisten: "name: Einheit | modus=Name, modus=Name". Bei "Zeit" (Millisekunden) ist weniger besser.
  const boardFile = join(root, 'games/bestenlisten.txt'), boards = new Map((existsSync(boardFile) ? readFileSync(boardFile, 'utf8').split('\n') : [])
    .map(l => l.match(/^([^#:\s]+):\s*([^|]+?)\s*(?:\|\s*(.+))?$/)).filter(Boolean).map(([, id, unit, modes]) => [id, { unit, ...(unit === 'Zeit' && { low: true }),
      ...(modes && { modes: modes.split(',').map(m => { const i = m.indexOf('='); return [m.slice(0, i).trim(), m.slice(i + 1).trim()]; }) }) }]));
  // Spiel des Tages, siehe Kopf der Datei
  const dayFile = join(root, 'games/tag.txt'), notDaily = new Set();
  for (const l of existsSync(dayFile) ? readFileSync(dayFile, 'utf8').split('\n') : []) for (const n of l.match(/^nicht:(.+)/)?.[1].split(',') ?? []) notDaily.add(n.trim());
  const rules = readRules('games/einstellungen.txt'), solo = readRules('games/optionen.txt');
  const of = (map, path) => { const id = path.replace(/^games\//, '').replace(/(\/index)?\.html?$/i, ''); return map.get(id) ?? map.get(id.split('/').pop()); };
  // { Spielerzahl: Einstellungen }, passend zu "online"
  const settings = files => {
    const out = Object.entries(files).map(([n, p]) => [n, of(rules, p)]).filter(x => x[1]);
    return out.length && { settings: Object.fromEntries(out) };
  };
  const list = dir => readdirSync(join(root, dir), { withFileTypes: true })
    .filter(e => !/^[._]/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));

  const add = (path, name, category, covers, stem) => {
    const html = readFileSync(join(root, path), 'utf8');
    const meta = readMeta(html);
    const cover = covers.find(c => existsSync(join(root, c)));
    const id = path.replace(/^games\//, '').replace(/\/index\.html?$/i, '').replace(/\.html?$/i, '');
    const info = meta.info || infos.get(id) || infos.get(id.split('/').pop());
    const arcade = PIXEL.test(html) || inArcade.has(id) || inArcade.has(id.split('/').pop()), title = GENERIC.test(meta.title) ? pretty(name) : meta.title;
    const has = (key, file) => !arcade && existsSync(join(root, stem + file)) && { [key]: stem + file };
    games.push({
      id,
      title: arcade ? title : calmDown(title),
      category: meta.category || (category ? label(category) : 'Sonstige'),
      path,
      ...(info && { info }),
      ...(cover && { cover }), ...has('wide', 'breit.webp'), ...has('logo', 'schrift.webp'),
      // Mehrspieler-Spiel, das auf eine Plyon-Gegenstelle wartet: der Player startet es im Computer-Modus
      // Mindestgröße, z. B. <meta name="plyon:size" content="600x620">: auf kleineren Schirmen verkleinert der Player das Spiel
      ...(/^\d+x\d+$/.test(meta.size) && { size: meta.size.split('x').map(Number) }),
      ...(keysOnly.has(id) && { keys: true }),
      ...(arcade && { arcade: true }),
      ...(html.includes('assets/party.js') && { zugleich: true }), // alle spielen gleichzeitig, niemand fängt an
      ...(range.has(id) && { online: Object.fromEntries(range.get(id).map(n => [n, path])) }),
      ...(html.includes('plyon:mp:') && (!range.has(id) || SEATS[category.toLowerCase()]) && { mp: true }),
    });
  };
  const addFile = (dir, file, category) => {
    const base = file.replace(/\.html?$/i, '');
    add(`${dir}/${file}`, base, category, COVER.map(x => `${dir}/${base}.${x}`), `${dir}/${base}-`);
  };
  // Startdatei eines Spielordners: index.html, sonst die einzige HTML-Datei
  const entry = dir => {
    const html = list(dir).filter(e => e.isFile() && isHtml(e.name)).map(e => e.name);
    return html.find(f => /^index\.html?$/i.test(f)) ?? (html.length === 1 ? html[0] : null);
  };
  const addFolder = (dir, name, category, file) =>
    add(`${dir}/${file}`, name, category, COVER.map(x => `${dir}/cover.${x}`), `${dir}/`);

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
  // Fassungen eines Spiels (gegen den Bot, zu zweit, zu dritt, zu viert) werden eine Box.
  // Alleine startet die Bot-Fassung, "online" nennt je Spielerzahl die Datei für die Partie unter Freunden.
  const sets = new Map();
  for (const g of games) {
    const [folder, name] = g.id.split('/'), n = SEATS[folder.toLowerCase()];
    if (n && name) sets.set(name, [...(sets.get(name) ?? []), { g, n }]);
  }
  for (const set of sets.values()) {
    set.sort((a, b) => a.n - b.n);
    const main = set.find(v => v.n > 1) ?? set[0], net = set.filter(v => v.n > 1 && (v.g.online || online.has(v.g.id)));
    const { path, size, keys, mp } = set[0].g;
    const one = { ...main.g, title: main.g.title.replace(/ (Solo|zu (zweit|dritt|viert))$/i, ''), category: net.length ? 'Multiplayer' : 'Gegen den Bot', path,
      size, keys, mp, ...(net.length && { online: Object.assign({}, ...net.map(v => v.g.online ?? { [v.n]: v.g.path })) }), ...(set.length > 1 && { also: set.filter(v => v !== main).map(v => v.g.id) }) };
    for (const v of set) games.splice(games.indexOf(v.g), 1);
    games.push(JSON.parse(JSON.stringify(one)));
  }
  for (const n of studios.keys()) if (n !== '*' && !games.some(g => g.id === n || g.id.split('/').pop() === n)) warnings.push(`games/studios.txt: "${n}" gibt es nicht`);
  for (const g of games) {
    const studio = studios.get(g.id) ?? studios.get(g.id.split('/').pop()) ?? studios.get('*');
    if (studio) g.studio = studio;
    const board = boards.get(g.id) ?? boards.get(g.id.split('/').pop());
    if (board) g.board = board;
    if (board && board.unit !== 'Siege in Folge' && !g.keys && !notDaily.has(g.id) && !notDaily.has(g.id.split('/').pop())) g.day = board.modes?.[0][0] ?? ''; // Modus, der beim Spiel des Tages zählt
    if (!g.arcade) Object.assign(g, paints.get(g.id) ?? paints.get(g.id.split('/').pop()));
    if (dates) g.added = [g.path, ...[g.id, ...(g.also ?? [])].map(id => `games/${id}.html`)].map(p => dates.get(p)).filter(Boolean).sort()[0] ?? new Date().toISOString().slice(0, 10);
    if (g.online) Object.assign(g, settings(g.online));
    const own = of(solo, g.path);
    if (own) g.options = own;
  }
  for (const n of inArcade) if (!games.some(g => g.id === n || g.id.split('/').pop() === n)) warnings.push(`games/arcade.txt: "${n}" gibt es nicht`);
  for (const n of notDaily) if (!games.some(g => g.id === n || g.id.split('/').pop() === n)) warnings.push(`games/tag.txt: "${n}" gibt es nicht`);
  for (const n of boards.keys()) if (!games.some(g => g.id === n || g.id.split('/').pop() === n)) warnings.push(`games/bestenlisten.txt: "${n}" gibt es nicht`);
  games.sort((a, b) => a.title.localeCompare(b.title, 'de', { numeric: true }));
  return { games, warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let dates; // ohne Git fehlt nur die Reihe "Neu"
  try { dates = addedDates(execFileSync('git', ['-c', 'core.quotepath=off', 'log', '--format=@%cs', '--diff-filter=A', '--no-renames', '--name-only', '--', 'games'], { encoding: 'utf8', maxBuffer: 1e8 })); } catch (e) { console.warn('Achtung: keine Git-Geschichte', e.message); }
  const { games, warnings } = scan('.', dates);
  writeFileSync('games.json', JSON.stringify(games, null, 1) + '\n');
  warnings.forEach(w => console.warn('Achtung:', w));
  console.log(`${games.length} Spiele in games.json`);
}
