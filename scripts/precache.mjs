// Regenerate sw.js after changing the game or its assets.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = ['index.html', 'manifest.webmanifest'];
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (!entry.isFile() || entry.name.startsWith('.')) continue;
  if (entry.name === 'sw.js' || entry.name === 'index.html') continue;
  if (/\.(js|html|css)$/.test(entry.name)) files.push(entry.name);
}

async function collectAssets(dir) {
  for (const entry of await readdir(root + dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const file = dir + entry.name;
    if (entry.isDirectory()) await collectAssets(file + '/');
    if (entry.isFile() && !/\.(txt|map|md)$/i.test(file)) files.push(file);
  }
}
await collectAssets('assets/');

const worker = await readFile(root + 'sw.js', 'utf8');
const section = /\/\/ BEGIN PRECACHE\n[^]*?\/\/ END PRECACHE/;
if (!section.test(worker)) throw Error('Missing precache markers in sw.js');
const hash = createHash('sha256').update(worker.replace(section, ''));
for (const file of files.sort()) hash.update(file).update(await readFile(root + file));
const build = hash.digest('hex').slice(0, 16);
const urls = files.map((file) => file.split('/').map(encodeURIComponent).join('/'));
const block = `// BEGIN PRECACHE
const build = '${build}';
const files = ${JSON.stringify(urls, null, 2)};
// END PRECACHE`;
await writeFile(
  root + 'sw.js',
  worker.replace(section, () => block)
);
console.log(`Bubble Atlas ${build} will precache ${files.length} files.`);
