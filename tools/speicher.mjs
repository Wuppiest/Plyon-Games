// Trägt assets/speicher.js als erstes Skript in jedes Spiel ein, damit jedes seinen eigenen Speicher hat.
// Läuft auch beim Veröffentlichen, neue Spiele brauchen also nichts Besonderes. Mehrfach ausführen ist unschädlich.
import fs from 'node:fs';
import path from 'node:path';

export function insert(html, tag) {
  if (html.includes('assets/speicher.js"')) return html;
  const at = /<head(\s[^>]*)?>/i.exec(html) ?? /<html(\s[^>]*)?>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  // Steht vor dem Treffer schon ein Skript, ist es nicht der echte Kopf
  const pos = at && !/<script/i.test(html.slice(0, at.index)) ? at.index + at[0].length : 0;
  return html.slice(0, pos) + (pos ? '\n' : '') + tag + (pos ? '' : '\n') + html.slice(pos);
}

if (process.argv[1] === import.meta.filename) {
  const root = path.resolve(import.meta.dirname, '..');
  const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(`${dir}/${e.name}`) : /\.html?$/i.test(e.name) ? [`${dir}/${e.name}`] : []);
  let n = 0;
  for (const f of files(root + '/games')) {
    const old = fs.readFileSync(f, 'utf8');
    const neu = insert(old, `<script src="${path.relative(path.dirname(f), root).split(path.sep).join('/')}/assets/speicher.js"></script>`);
    if (neu !== old) { fs.writeFileSync(f, neu); n++; }
  }
  console.log(`${n} Spiele mit eigenem Speicher versehen`);
}
