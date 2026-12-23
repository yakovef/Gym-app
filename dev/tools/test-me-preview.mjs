// Runs tools/test-preview.mjs (data safety + sun theme) against my own full builds, without touching
// dist/next.html or dist/index.html: the same checks, with the two file names swapped.
//   python3 build.py --channel preview --out dist/me-full.html && python3 build.py --out dist/me-full-live.html
//   node tools/test-me-preview.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(HERE, 'test-preview.mjs'), 'utf8');
const nNext = src.split("'dist/next.html'").length - 1, nLive = src.split("'dist/index.html'").length - 1;
if (!nNext || !nLive) { console.log('FAIL test-preview.mjs no longer names its files the way this wrapper expects'); process.exit(1); }
for (const f of ['dist/me-full.html', 'dist/me-full-live.html']) if (!fs.existsSync(path.join(HERE, '..', f))) { console.log('FAIL missing ' + f + ' (build it first)'); process.exit(1); }
const tmp = path.join(HERE, '.test-me-preview.tmp.mjs');
fs.writeFileSync(tmp, src.split("'dist/next.html'").join("'dist/me-full.html'").split("'dist/index.html'").join("'dist/me-full-live.html'"));
console.log(`test-preview.mjs against dist/me-full.html (${nNext}x) and dist/me-full-live.html (${nLive}x)`);
process.on('exit', () => { try { fs.unlinkSync(tmp); } catch (e) {} });
await import(pathToFileURL(tmp).href);
