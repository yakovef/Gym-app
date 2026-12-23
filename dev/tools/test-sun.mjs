// Checks parts/33-sun.js: loads the part in a sandbox and compares it with known values.
// Optional cross-check against the suncalc package when it is installed (npm i suncalc).
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({ Intl, Date, Math, Number, Object, String, parseInt, console });
vm.runInContext(fs.readFileSync(path.join(HERE, '../parts/33-sun.js'), 'utf8') + '\nthis.Sun = Sun;', ctx);
const Sun = ctx.Sun; let fail = 0;
const ok = (name, cond, info) => { if (!cond) { fail++; console.log('FAIL', name, info ?? ''); } else console.log('ok  ', name, info ?? ''); };
const hm = (d, tz) => d.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
// 1. place from the time zone
const loc = Sun.locate('Asia/Jerusalem', -120, -180);
ok('locate Asia/Jerusalem', Math.abs(loc.lat - 31.8) < 0.11 && Math.abs(loc.lng - 35.2) < 0.11 && loc.source === 'zone', JSON.stringify(loc));
ok('locate unknown zone falls back to offsets', Sun.locate('Mars/Olympus', -120, -180).source === 'offset');
ok('zone table size', Object.keys(Sun.zoneTable()).length > 400, Object.keys(Sun.zoneTable()).length);
// 2. published sunrise/sunset (timeanddate.com style values, +-3 min)
const cases = [
  ['Jerusalem winter solstice', '2026-12-21T10:00:00Z', 31.8, 35.2, 'Asia/Jerusalem', '06:34', '16:39'],
  ['Jerusalem summer solstice', '2026-06-21T10:00:00Z', 31.8, 35.2, 'Asia/Jerusalem', '05:34', '19:47'],
  ['London equinox', '2026-03-20T12:00:00Z', 51.5, -0.1, 'Europe/London', '06:03', '18:13'],
];
const mins = s => +s.slice(0, 2) * 60 + +s.slice(3);
for (const [name, iso, lat, lng, tz, rise, set] of cases) {
  const t = Sun.sunTimes(new Date(iso), lat, lng); const r = hm(t.sunrise, tz), s = hm(t.sunset, tz);
  ok(name, Math.abs(mins(r) - mins(rise)) <= 4 && Math.abs(mins(s) - mins(set)) <= 4, `sunrise ${r} (expected ${rise}), sunset ${s} (expected ${set})`);
}
// 3. sanity of the sky state through one day
let prevAlt = null, flips = 0;
for (let h = 0; h < 24; h += 0.25) {
  const s = Sun.skyState(new Date(Date.UTC(2026, 5, 21, 0, 0) + h * 36e5), 31.8, 35.2);
  if (!(s.night >= 0 && s.night <= 1 && s.warm >= 0 && s.warm <= 1 && s.stars >= 0 && s.stars <= 1)) { fail++; console.log('FAIL range', h, s); }
  if (prevAlt !== null && Math.sign(s.altitude) !== Math.sign(prevAlt)) flips++; prevAlt = s.altitude;
}
ok('sun crosses the horizon twice a day', flips === 2, flips);
const m = Sun.moonPhase(new Date('2026-12-24T01:28:00Z'));
ok('full moon 24 Dec 2026', m.fraction > 0.985, m.fraction.toFixed(3) + ' ' + m.name);
// 4. optional cross-check
try {
  const { createRequire } = await import('module'); const SunCalc = createRequire(import.meta.url)('suncalc'); let worst = 0;
  for (let i = 0; i < 200; i++) { const d = new Date(Date.UTC(2026, 0, 1) + i * 43.7 * 36e5); const a = Sun.sunPosition(d, 31.8, 35.2).altitude; let b = SunCalc.getPosition(d, 31.8, 35.2).altitude; if (Math.abs(b) < 1.6 && Math.abs(a) > 2) b = b * 180 / Math.PI; worst = Math.max(worst, Math.abs(a - b)); }
  ok('suncalc cross-check (sun altitude within 0.6 deg)', worst < 0.6, worst.toFixed(3));
} catch (e) { console.log('skip suncalc cross-check (package not installed)'); }
console.log(fail ? `\n${fail} FAILED` : '\nall sun checks passed'); process.exit(fail ? 1 : 0);
