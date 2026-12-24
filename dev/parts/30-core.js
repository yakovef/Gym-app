'use strict';
/* =====================================================================
   GYM LOG v2 — CORE
   Everything every feature module relies on: utilities, dates, icons,
   storage + migration, exercise registry, units/format, calculations,
   router (history-aware), event delegation, UI primitives, charts,
   audio/haptics, wake lock, theme, install + backup helpers.
   ===================================================================== */
const APP_NAME = 'Gym Log';
const APP_VERSION = '3.0.0';
/* Release channel. build.py switches the next line for the preview build (--channel preview).
   The preview is served from the same address as the live app, so it keeps its data under its own
   keys and starts from a COPY of the live data: nothing done in the preview can touch the live app. */
const CHANNEL = 'live'; /*@CHANNEL*/
const LIVE_KEY = 'gymlog.v2';
const PREVIEW_KEY = 'gymlog.next';
const STORE_KEY = CHANNEL === 'preview' ? PREVIEW_KEY : LIVE_KEY;
const ACTIVE_KEY = STORE_KEY + '.active';
const SNAP_KEY = STORE_KEY + '.snapshot';
const COPIES_KEY = SNAP_KEY + 's';             /* every safety copy, each workout / routine / entry stored once */
const SEEN_KEY = LIVE_KEY + '.pvseen';         /* live channel: what of the preview's data has been decided on */
const BASE_KEY = PREVIEW_KEY + '.base';        /* preview channel: the content both logs last had in common (fingerprints) */
const UI_KEY = STORE_KEY + '.ui';     /* last applied look, read by the inline script in <head> before first paint */
const LB = 0.45359237;               // kg per lb
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/i.test(navigator.userAgent);

/* =====================================================================
   UTILITIES
   ===================================================================== */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const ESC_MAP = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC_MAP[c]); }
function uid(prefix){ return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function clamp(n, a, b){ return Math.min(b, Math.max(a, n)); }
function isNum(n){ return typeof n === 'number' && isFinite(n); }
function roundTo(n, step){ if(!step) return n; return Math.round(n / step) * step; }
function round2(n){ return Math.round(n * 100) / 100; }
function sum(arr, fn){ let t = 0; for(const x of arr) t += fn ? (fn(x) || 0) : (x || 0); return t; }
function debounce(fn, ms){ let h; const d = function(...a){ clearTimeout(h); h = setTimeout(() => fn.apply(this, a), ms); }; d.flush = (...a) => { clearTimeout(h); fn(...a); }; d.cancel = () => clearTimeout(h); return d; }
function deepClone(o){ return o == null ? o : JSON.parse(JSON.stringify(o)); }
function plural(n, one, many){ return n + ' ' + (n === 1 ? one : (many || one + 's')); }
function slug(s){ return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'x'; }
/* data-* attribute string from an object: attrs({id:'x', i:2}) → ' data-id="x" data-i="2"' */
function attrs(o){ if(!o) return ''; let s = ''; for(const k in o){ if(o[k] === undefined || o[k] === null) continue; s += ` data-${k}="${esc(o[k])}"`; } return s; }
/* Parse a user-typed number. Accepts "62,5", " 62.5 ", "1 000". Returns null when empty/invalid. */
function parseNum(v){
  if(v == null) return null;
  if(typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v).trim().replace(/\s+/g, '').replace(',', '.');
  if(s === '' || s === '-' || s === '.') return null;
  const n = Number(s);
  return isFinite(n) ? n : null;
}
/* Parse "m:ss", "h:mm:ss" or plain seconds into seconds. */
function parseDuration(v){
  if(v == null) return null;
  const s = String(v).trim();
  if(!s) return null;
  if(s.includes(':')){
    const parts = s.split(':').map(x => parseInt(x, 10));
    if(parts.some(isNaN)) return null;
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }
  const n = parseNum(s);
  return n == null ? null : Math.round(n);
}
function haptic(ms){ Fx.vibe(ms || 10); }
function logError(err, where){
  try{
    console.error(where || 'error', err);
    if(typeof S !== 'undefined' && S && S.meta){
      S.meta.errors = (S.meta.errors || []).slice(-9);
      S.meta.errors.push({at: Date.now(), where: where || '', msg: String(err && (err.stack || err.message) || err).slice(0, 400)});
    }
  }catch(e){}
}

/* =====================================================================
   DATES — always local calendar dates as 'YYYY-MM-DD' keys
   ===================================================================== */
const D = {
  key(d){ d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
  today(){ return D.key(new Date()); },
  parse(key){ const [y, m, d] = String(key).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); },
  fromTs(ts){ return D.key(new Date(ts)); },
  add(key, n){ const d = D.parse(key); d.setDate(d.getDate() + n); return D.key(d); },
  diff(a, b){ return Math.round((D.parse(a) - D.parse(b)) / 86400000); }, /* a - b in days */
  dow(key){ return D.parse(key).getDay(); },
  _wsCache: new Map(),
  weekStart(key){ const ws = (S && S.settings) ? S.settings.weekStart : 1; key = key || D.today(); const ck = ws + key; const hit = D._wsCache.get(ck); if(hit) return hit; const d = D.parse(key); const off = (d.getDay() - ws + 7) % 7; d.setDate(d.getDate() - off); const r = D.key(d); if(D._wsCache.size > 5000) D._wsCache.clear(); D._wsCache.set(ck, r); return r; },
  monthStart(key){ return String(key || D.today()).slice(0, 8) + '01'; },
  addMonths(key, n){ const d = D.parse(D.monthStart(key)); d.setMonth(d.getMonth() + n); return D.key(d); },
  daysInMonth(key){ const d = D.parse(key); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); },
  isToday(key){ return key === D.today(); },
  /* formatting */
  _fmts: new Map(),
  fmt(key, opts){
    try{
      const o = opts || {weekday:'short', month:'short', day:'numeric'};
      const k = JSON.stringify(o);
      let f = D._fmts.get(k); if(!f){ f = new Intl.DateTimeFormat(undefined, o); D._fmts.set(k, f); }
      return f.format(D.parse(key));
    }catch(e){ return key; }
  },
  long(key){ return D.fmt(key, {weekday:'long', month:'long', day:'numeric'}); },
  full(key){ return D.fmt(key, {weekday:'short', month:'short', day:'numeric', year:'numeric'}); },
  short(key){ return D.fmt(key, {month:'short', day:'numeric'}); },
  monthName(key, long){ return D.fmt(key, {month: long ? 'long' : 'short', year:'numeric'}); },
  dayName(dow, len){ const base = new Date(2023, 0, 1 + dow); return base.toLocaleDateString(undefined, {weekday: len || 'short'}); },
  /* "Today", "Yesterday", "Mon", "Mar 3", "Mar 3, 2024" */
  rel(key){
    const t = D.today(), dd = D.diff(t, key);
    if(dd === 0) return 'Today';
    if(dd === 1) return 'Yesterday';
    if(dd === -1) return 'Tomorrow';
    if(dd > 1 && dd < 7) return D.fmt(key, {weekday:'long'});
    if(key.slice(0, 4) === t.slice(0, 4)) return D.short(key);
    return D.fmt(key, {month:'short', day:'numeric', year:'numeric'});
  },
  time(ts){ try{ return new Date(ts).toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'}); }catch(e){ return ''; } },
  ago(ts){
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if(s < 60) return 'just now';
    if(s < 3600) return Math.floor(s / 60) + ' min ago';
    if(s < 86400) return Math.floor(s / 3600) + ' h ago';
    const d = Math.floor(s / 86400);
    return d === 1 ? 'yesterday' : d + ' days ago';
  },
  greeting(){ const h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; },
  localeWeekStart(){
    try{
      const loc = new Intl.Locale(navigator.language || 'en-US');
      const wi = loc.getWeekInfo ? loc.getWeekInfo() : loc.weekInfo;
      if(wi && wi.firstDay) return wi.firstDay % 7;
    }catch(e){}
    const lang = (navigator.language || '').toLowerCase();
    if(/^(he|ar|en-us|en-ca|ja|pt-br|zh-tw|ko)/.test(lang) || lang === 'en') return 0;
    return 1;
  },
  localeUnits(){ const lang = (navigator.language || '').toLowerCase(); return /^en-(us|lr)$|^my\b/.test(lang) ? 'lb' : 'kg'; },
};

/* =====================================================================
   ICONS — 24×24 line icons (stroke = currentColor)
   ===================================================================== */
const ICON_PATHS = {
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  history:'<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3 4.5v4h4"/><path d="M12 7.5V12l3 2"/>',
  dumbbell:'<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  chart:'<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  'chev-r':'<path d="M9 6l6 6-6 6"/>',
  'chev-l':'<path d="M15 6l-6 6 6 6"/>',
  'chev-d':'<path d="M6 9l6 6 6-6"/>',
  'chev-u':'<path d="M6 15l6-6 6 6"/>',
  back:'<path d="M15 5l-7 7 7 7"/>',
  more:'<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  'more-v':'<circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none"/>',
  trash:'<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  play:'<path d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.5-7.2a.8.8 0 0 0 0-1.4L8.2 4.1A.8.8 0 0 0 7 4.8z" fill="currentColor" stroke="none"/>',
  pause:'<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/>',
  stop:'<rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="currentColor" stroke="none"/>',
  skip:'<path d="M5 5.5v13l9.5-6.5z"/><path d="M18.5 5.5v13"/>',
  timer:'<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 1.5"/><path d="M9.5 2.5h5M12 2.5V6"/>',
  flame:'<path d="M12 2c1 3-2.5 4-2.5 7.5A4.5 4.5 0 0 0 14 14c1.8 0 2.7-1 2.9-1.8.7 1 1.1 2.2 1.1 3.3 0 3.6-2.9 6.5-6.5 6.5S5 19.1 5 15.5C5 10 9 8 9 5c0-1 .5-2 1-2.5C10.5 3.5 11 3 12 2z" fill="currentColor" stroke="none"/>',
  trophy:'<path d="M7 4h10v6a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7 11"/><path d="M17 6h3v1.5A3.5 3.5 0 0 1 17 11"/><path d="M12 15v3"/><path d="M8.5 21h7l-1-3h-5l-1 3z"/>',
  star:'<path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="currentColor" stroke="none"/>',
  'star-o':'<path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/>',
  calendar:'<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  'calendar-check':'<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/>',
  settings:'<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
  download:'<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 20h16"/>',
  upload:'<path d="M12 16V5M7 10l5-5 5 5"/><path d="M4 20h16"/>',
  share:'<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  filter:'<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z"/>',
  scale:'<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M7.5 10a6 6 0 0 1 9 0"/><path d="M12 10.5l1.6-2.2"/>',
  ruler:'<path d="M3 16.5 16.5 3 21 7.5 7.5 21z"/><path d="M7 12.5l2 2M10 9.5l2 2M13 6.5l2 2"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  medal:'<path d="M8 3h8l-3 7h-2z"/><circle cx="12" cy="14.5" r="6.5"/><path d="M12 11.8l1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3z"/>',
  bolt:'<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
  heart:'<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/>',
  pulse:'<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  note:'<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8.5 12h7M8.5 16h5"/>',
  swap:'<path d="M7 4 3 8l4 4"/><path d="M3 8h13"/><path d="M17 12l4 4-4 4"/><path d="M21 16H8"/>',
  grip:'<circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.7" r="1.1" fill="currentColor" stroke="none"/>',
  warn:'<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.3" r="1.1" fill="currentColor" stroke="none"/>',
  sun:'<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.3M12 19.2v2.3M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.3M19.2 12h2.3M19.4 4.6l-1.6 1.6M6.2 17.8l-1.6 1.6"/>',
  moon:'<path d="M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.8 6.8 0 0 0 10 10z"/>',
  plate:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
  calc:'<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" stroke-width="2.6"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="2.8"/>',
  layers:'<path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z"/><path d="M3.5 12.5l8.5 4.5 8.5-4.5"/><path d="M3.5 16.5l8.5 4.5 8.5-4.5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3.2 2"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20v-4h-4"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  body:'<circle cx="12" cy="4.5" r="2"/><path d="M5 8.5h14M12 8.5V14M8.5 21l3.5-7 3.5 7"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  sparkle:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
  book:'<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  repeat:'<path d="M17 2.5l3 3-3 3"/><path d="M4 11.5v-2a4 4 0 0 1 4-4h12"/><path d="M7 21.5l-3-3 3-3"/><path d="M20 12.5v2a4 4 0 0 1-4 4H4"/>',
  'arrow-up':'<path d="M12 19V5M6 11l6-6 6 6"/>',
  'arrow-down':'<path d="M12 5v14M6 13l6 6 6-6"/>',
  'arrow-r':'<path d="M5 12h14M13 6l6 6-6 6"/>',
  'trend-up':'<path d="M4 17l6-6 4 4 6-8"/><path d="M14 7h6v6"/>',
  'trend-down':'<path d="M4 7l6 6 4-4 6 8"/><path d="M14 17h6v-6"/>',
  'trend-flat':'<path d="M4 12h16"/>',
  sound:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  phone:'<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  database:'<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  palette:'<path d="M12 3a9 9 0 0 0 0 18c1.2 0 1.8-.9 1.5-1.9-.4-1.2.4-2.1 1.6-2.1H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="10.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>',
  shield:'<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2 2 4-4"/>',
  kettlebell:'<path d="M8.5 9a3.5 3.5 0 1 1 7 0"/><path d="M6.5 9h11l1.8 11.2a.8.8 0 0 1-.8.8h-13a.8.8 0 0 1-.8-.8z"/>',
  grid:'<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  external:'<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  clipboard:'<rect x="5" y="4.5" width="14" height="17" rx="2.5"/><path d="M9 4.5V3h6v1.5"/><path d="M8.5 11h7M8.5 15h5"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  pin:'<path d="M9 3h6l-1 5 3 3v2H7v-2l3-3z"/><path d="M12 13v8"/>',
  rocket:'<path d="M5 15c-1 1-1.5 3.5-1.5 5.5 2 0 4.5-.5 5.5-1.5"/><path d="M9 15l-1.5-1.5c1-4.5 4.5-9.5 12-10-.5 7.5-5.5 11-10 12z"/><circle cx="14.5" cy="9.5" r="1.6"/>',
  smile:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.6"/>',
  folder:'<path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  logo:'<path d="M7.6 14.5a4 4 0 0 1-1.300-7.500 5.800 5.800 0 0 1 11.400 0 4 4 0 0 1-1.300 7.500z"/><path d="M12 21v-9.500M12 16.500l3-2.800"/>',   /* the oak of the app icon */
  crown:'<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
  zzz:'<path d="M4 9h6l-6 7h6M14 4h6l-6 7h6"/>',
  weight:'<path d="M6 8h12l2.5 12h-17z"/><circle cx="12" cy="5" r="2"/>',
  /* forest set */
  trees:'<path d="M8 3 4.6 8.8h2L3.4 14.5h9.2L9.4 8.800h2z"/><path d="M8 14.5V20.5"/><circle cx="17" cy="10.5" r="4"/><path d="M17 14.500v6"/>',
  tree:'<path d="M7.6 14.5a4 4 0 0 1-1.300-7.500 5.800 5.800 0 0 1 11.400 0 4 4 0 0 1-1.300 7.500z"/><path d="M12 21v-9.500M12 16.500l3-2.800"/>',
  pine:'<path d="M12 2.5 7.2 9.300h2.300L5.5 15.500h13l-4-6.200h2.300z"/><path d="M12 15.500V21"/>',
  leaf:'<path d="M5 19C4.600 10.300 10.300 4.500 20 4c.5 9.700-5.300 15.400-15 15z"/><path d="M5 19l8.500-8.500"/>',
  sprout:'<path d="M12 21v-9"/><path d="M12 13.500c0-3.600-2.600-6.200-6.800-6.200 0 3.900 2.600 6.200 6.800 6.200z"/><path d="M12 11.200c0-3.600 2.600-6.200 6.800-6.200 0 3.900-2.600 6.200-6.800 6.200z"/>',
  acorn:'<path d="M5.500 10.500a6.500 4.600 0 0 1 13 0z"/><path d="M7 10.500c.2 4.800 2.200 8.500 5 9.500 2.800-1 4.800-4.700 5-9.500"/><path d="M12 5.900V3.500"/>',
  mountain:'<path d="M2.500 19.500 9 7.500l4.200 7.200 2.300-3.700 6 8.500z"/>',
  sunrise:'<path d="M3 18.500h18M6.500 18.500a5.500 5.500 0 0 1 11 0M12 9V4M10 6l2-2 2 2M4.300 10.700l1.600 1.600M19.700 10.700l-1.600 1.600"/>',
  sunset:'<path d="M3 18.500h18M6.500 18.500a5.500 5.500 0 0 1 11 0M12 4v5M10 7l2 2 2-2M4.300 10.700l1.600 1.600M19.700 10.700l-1.600 1.600"/>',
  paw:'<circle cx="6.800" cy="10.500" r="1.500"/><circle cx="10.200" cy="6.800" r="1.500"/><circle cx="13.800" cy="6.800" r="1.500"/><circle cx="17.200" cy="10.500" r="1.500"/><path d="M8.200 17.200c0-2.400 1.700-4.400 3.800-4.400s3.800 2 3.800 4.400c0 1.400-1.100 2.300-2.300 2.300-.6 0-1-.3-1.500-.3s-.9.300-1.500.300c-1.200 0-2.300-.900-2.300-2.300z"/>',
  wand:'<path d="M4 20 14.500 9.500M12.500 7.500l4 4M17.500 3v3M16 4.500h3M20 10v2M19 11h2M8.500 3.500v2M7.500 4.500h2"/>',
};
function ic(name, size, cls){
  const p = ICON_PATHS[name] || ICON_PATHS.info;
  const s = size ? ` width="${size}" height="${size}"` : '';
  return `<svg viewBox="0 0 24 24"${s} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${p}</svg>`;
}

/* =====================================================================
   STORE — state, persistence, migration, import/export
   ===================================================================== */
let S = null; /* the live state object (alias of Store.s) */

function defaultState(){
  const now = Date.now();
  return {
    v: 2,
    profile: { name:'', goal:'muscle', level:'intermediate', where:'gym', weeklyTarget:3, onboarded:false, createdAt:now, heightCm:null, sex:null, birthYear:null,
      homeKit: { pullup:true, db:[8, 12, 16], bench:false, bands:false, kb:[] } },   /* what is available for training at home (kg) */
    settings: {
      units: D.localeUnits(), theme:'sun', accent:'evergreen',   /* theme: 'sun' | 'system' | 'day' | 'golden' | 'twilight' | 'night' ; accent = season */
      restSec:90, autoRest:true, sound:true, vibrate:true, keepAwake:true,
      barKg:20, platesKg:[25,20,15,10,5,2.5,1.25], platesLb:[45,35,25,10,5,2.5],
      weekStart: D.localeWeekStart(), showRPE:false, bonusCounts:false,
      progression:'top', /* 'top' = top set hits top of range; 'all' = every working set */
      prevSource:'last', /* reserved */
    },
    customEx: {},        /* id → exercise def (same shape as library) */
    exPrefs: {},         /* exId → {note, rest, inc} */
    templates: [],       /* routines */
    plan: { mode:'week', week:{}, order:[], name:'' },
    sessions: [],
    body: [],            /* [{date, w(kg), bf, m:{...cm}}] */
    goals: [],           /* [{id, type:'lift'|'bw'|'freq', exId, target, created, doneAt}] */
    pinned: [],          /* pinned exercise ids on Progress */
    achievements: {},    /* id → unlocked ts */
    active: null,        /* the in-progress workout (persisted under ACTIVE_KEY) */
    meta: { schema:3, created:now, lastBackup:0, backupNudgedAt:0, migrated:null, dismissed:{}, tips:{}, errors:[], lastOpen:now, installDismissed:0,
            forestSeed:0,      /* fixes the shape of this user's forest (0 = derive from created) */
            preview:null },    /* {copiedAt, sessions} when this data started as a copy of the live app (preview channel) */
  };
}
/* Fill missing keys, coerce types and enums so old/partial/hand-edited data never crashes the UI. */
function normalizeState(raw){
  const def = defaultState();
  const s = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const out = Object.assign({}, def, s);
  for(const k of ['profile', 'settings', 'meta', 'plan']) out[k] = Object.assign({}, def[k], (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) ? s[k] : {});
  for(const k of ['templates', 'sessions', 'body', 'goals', 'pinned']) if(!Array.isArray(out[k])) out[k] = [];
  for(const k of ['customEx', 'exPrefs', 'achievements']) if(!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = {};
  const num = (v, d, lo, hi) => { const n = parseNum(v); return n == null ? d : clamp(n, lo, hi); };
  const optNum = (v) => { if(v == null || v === '') return null; const n = parseNum(v); return n == null ? null : n; };
  /* plan */
  if(!out.plan.week || typeof out.plan.week !== 'object' || Array.isArray(out.plan.week)) out.plan.week = {};
  if(!Array.isArray(out.plan.order)) out.plan.order = [];
  if(out.plan.mode !== 'rotation') out.plan.mode = 'week';
  if(typeof out.plan.name !== 'string') out.plan.name = '';
  /* settings */
  const st = out.settings, ds = def.settings;
  st.units = st.units === 'lb' ? 'lb' : 'kg';
  /* schema 3 (forest redesign): the look follows the sun unless the owner locks it; accents became seasons */
  const fromOld = !(s.meta && typeof s.meta === 'object' && Number(s.meta.schema) >= 3);   /* look at the raw data: the defaults above already say 3 */
  if(st.theme === 'light') st.theme = 'day'; else if(st.theme === 'dark') st.theme = 'night';
  if(fromOld || !THEME_MODES.includes(st.theme)) st.theme = 'sun';
  if(!SEASONS.some(a => a.id === st.accent)) st.accent = 'evergreen';
  out.meta.schema = 3;
  if(!(Number(out.meta.forestSeed) > 0)) out.meta.forestSeed = ((Number(out.meta.created) || Date.now()) % 2147483000) + 1;
  if(!out.meta.preview || typeof out.meta.preview !== 'object') out.meta.preview = null;
  st.restSec = Math.round(num(st.restSec, ds.restSec, 0, 900));
  st.barKg = num(st.barKg, ds.barKg, 0, 60);
  st.weekStart = Number(st.weekStart) === 1 ? 1 : (Number(st.weekStart) === 0 && st.weekStart !== '' && st.weekStart != null ? 0 : ds.weekStart);
  for(const k of ['autoRest', 'sound', 'vibrate', 'keepAwake', 'showRPE', 'bonusCounts']) if(typeof st[k] !== 'boolean') st[k] = ds[k];
  if(!['top', 'all'].includes(st.progression)) st.progression = 'top';
  st.platesKg = Array.isArray(st.platesKg) ? st.platesKg.map(parseNum).filter(n => n > 0) : ds.platesKg.slice();
  st.platesLb = Array.isArray(st.platesLb) ? st.platesLb.map(parseNum).filter(n => n > 0) : ds.platesLb.slice();
  /* profile */
  const pr = out.profile;
  pr.weeklyTarget = Math.round(num(pr.weeklyTarget, 3, 1, 7));
  pr.name = typeof pr.name === 'string' ? pr.name.slice(0, 60) : '';
  pr.onboarded = !!pr.onboarded;
  { const hk = (pr.homeKit && typeof pr.homeKit === 'object' && !Array.isArray(pr.homeKit)) ? pr.homeKit : {};
    const kgList = (a) => Array.isArray(a) ? Array.from(new Set(a.map(parseNum).filter(n => n > 0 && n <= 200))).sort((x, y) => x - y) : null;
    pr.homeKit = { pullup: hk.pullup !== false, db: kgList(hk.db) || [8, 12, 16], bench: !!hk.bench, bands: !!hk.bands, kb: kgList(hk.kb) || [] }; }
  /* routines */
  out.templates = out.templates.filter(t => t && typeof t === 'object' && t.id && Array.isArray(t.ex));
  out.templates.forEach(t => {
    t.name = String(t.name == null ? '' : t.name).slice(0, 80) || 'Routine';
    t.ex = t.ex.filter(e => e && typeof e === 'object' && e.exId);
    t.ex.forEach(e => {
      e.sets = Math.round(num(e.sets, 3, 1, 20));
      for(const f of ['lo', 'hi', 'rest', 'w']) e[f] = optNum(e[f]);
      if(e.lo != null && e.hi != null && e.lo > e.hi){ const x = e.lo; e.lo = e.hi; e.hi = x; }
    });
  });
  /* sessions */
  out.sessions = out.sessions.filter(x => x && typeof x === 'object' && x.id && Array.isArray(x.ex));
  out.sessions.forEach(x => {
    x.ex = x.ex.filter(e => e && typeof e === 'object' && e.exId);
    x.ex.forEach(e => {
      if(!Array.isArray(e.sets)) e.sets = [];
      e.sets = e.sets.filter(st2 => st2 && typeof st2 === 'object');
      e.sets.forEach(st2 => { for(const f of ['w', 'r', 't', 'd', 'rpe']){ if(st2[f] != null && typeof st2[f] !== 'number'){ const n = parseNum(st2[f]); if(n == null) delete st2[f]; else st2[f] = n; } } });
    });
    if(typeof x.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) x.date = isNum(x.start) ? D.fromTs(x.start) : null;
    if(!isNum(x.start) && x.date) x.start = D.parse(x.date).getTime() + 12 * 3600e3;
    x.name = String(x.name == null ? 'Workout' : x.name).slice(0, 80) || 'Workout';
    if(!Array.isArray(x.improved)) x.improved = x.improved ? [String(x.improved)] : [];
    for(const f of ['dur', 'end', 'rating']) if(x[f] != null && !isNum(x[f])){ const n = parseNum(x[f]); x[f] = n == null ? null : n; }
  });
  out.sessions = out.sessions.filter(x => x.date);
  /* body */
  out.body = out.body.filter(b => b && typeof b === 'object' && typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date));
  out.body.forEach(b => { for(const f of ['w', 'bf']) if(b[f] != null && !isNum(b[f])){ const n = parseNum(b[f]); if(n == null) delete b[f]; else b[f] = n; } });
  out.goals = out.goals.filter(g => g && typeof g === 'object' && g.id);
  out.pinned = out.pinned.filter(x => typeof x === 'string');
  out.v = 2;
  return out;
}
/* Clean an in-progress workout draft; returns null when unusable. */
function sanitizeActive(a){
  if(!a || typeof a !== 'object' || !Array.isArray(a.ex)) return null;
  a.ex = a.ex.filter(e => e && typeof e === 'object' && e.exId);
  a.ex.forEach(e => {
    if(!e.key) e.key = uid('e');
    if(!Array.isArray(e.sets)) e.sets = [];
    e.sets = e.sets.filter(s => s && typeof s === 'object');
    e.sets.forEach(s => { if(!s.id) s.id = uid('s'); for(const f of ['w', 'r', 't', 'd', 'rpe']){ if(s[f] != null && typeof s[f] !== 'number'){ const n = parseNum(s[f]); s[f] = n == null ? null : n; } } });
  });
  if(!isNum(a.start)) a.start = Date.now();
  if(typeof a.date !== 'string') a.date = D.fromTs(a.start);
  if(!a.id) a.id = uid('w_');
  if(typeof a.name !== 'string' || !a.name) a.name = 'Workout';
  return a;
}

const Store = {
  s: null,
  rev: 1,
  _listeners: [],
  quotaHit: false,
  storageOk: true,
  loadFailed: null,     /* {key, size} when saved data could not be read — main-key writes are blocked until resolved */
  lastWriteOk: true,
  _savedRev: 0,
  _hadActive: false,

  load(){
    let raw = null, activeRaw = null;
    try{ raw = localStorage.getItem(STORE_KEY); activeRaw = localStorage.getItem(ACTIVE_KEY); }
    catch(e){ this.storageOk = false; }
    /* preview channel, first launch: start from a copy of the live app's data (its keys are only ever read) */
    let copied = null, live = null;
    if(!raw && CHANNEL === 'preview' && this.storageOk){
      try{
        live = localStorage.getItem(LIVE_KEY);
        const obj = live ? JSON.parse(live) : null;
        if(obj && typeof obj === 'object' && !Array.isArray(obj)){ copied = obj; activeRaw = null; }
      }catch(e){ copied = null; }
    }
    let state = copied;
    if(raw){
      try{ state = JSON.parse(raw); if(!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('saved data is not an object'); }
      catch(e){
        logError(e, 'store.parse');
        state = null;
        /* keep the unreadable data aside — never overwrite it silently (one copy: a relaunch does not store it again) */
        let key = null, kept = false;
        try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.indexOf(STORE_KEY + '.unreadable.') === 0 && localStorage.getItem(k) === raw){ key = k; kept = true; break; } } }catch(_){}
        if(!kept){ key = STORE_KEY + '.unreadable.' + Date.now(); try{ localStorage.setItem(key, raw); kept = true; }catch(_){} }
        this.loadFailed = {key: kept ? key : null, size: raw.length};
      }
    }
    let migrated = null;
    if(!state){
      state = defaultState();
      /* the preview converts first-version data only when today's log is not on this phone at all, and then without
         writing anything outside its own keys. A log that is there but cannot be read is never papered over with
         older data: the first screen says so instead (Store.liveState) */
      if(!this.loadFailed && (CHANNEL !== 'preview' || live === null)){ try{ migrated = Legacy.migrateLocal(state); }catch(e){ logError(e, 'legacy.migrate'); } }
    }
    S = this.s = normalizeState(state);
    if(this.loadFailed) S.profile.onboarded = true; /* go to Home + recovery sheet, not onboarding */
    S.meta.lastOpen = Date.now();
    if(copied){ S.meta.preview = {copiedAt: Date.now(), sessions: S.sessions.length}; S.meta.lastBackup = S.meta.lastBackup || 0; }
    S.active = null;
    if(activeRaw){ try{ S.active = sanitizeActive(JSON.parse(activeRaw)); }catch(e){ logError(e, 'store.active.parse'); } }
    else if(state.active && !copied) S.active = sanitizeActive(state.active);
    if(S.active) this._hadActive = true;
    /* probe that writes work (private mode / disabled storage) */
    try{ localStorage.setItem(STORE_KEY + '.probe', '1'); localStorage.removeItem(STORE_KEY + '.probe'); }catch(e){ this.storageOk = false; }
    this._savedRev = this.rev;
    /* baseline = what this instance considers saved (so a fresh instance is never 'dirty' and never overwrites another tab) */
    if(raw && !this.loadFailed){ try{ const c = Object.assign({}, S); delete c.active; this._lastJson = JSON.stringify(c); }catch(e){} }
    /* started without a stored log: remember it, so that the first write looks before it writes (see flush) */
    this._unread = !raw && !this.loadFailed;
    if(!raw && !this.loadFailed){
      if(copied || migrated){ this.flush(true); if(S.active) this.flushActive(); }
      else {
        /* a brand-new, empty state is not written until something is done with it. If the phone only failed to hand
           over the stored log for a moment, closing and opening the app again finds everything where it was. */
        try{ const c = Object.assign({}, S); delete c.active; this._lastJson = JSON.stringify(c); }catch(e){}
      }
    }
    /* preview: note what this log and the app's log have in common right now (see _baseSync) */
    if(CHANNEL === 'preview' && !this.loadFailed) this._baseSync();
    return migrated;
  },
  /* Preview channel only: throw the preview data away and copy the live app's data again. */
  recopyLive(){
    this.recopyWhy = 'nolog';
    if(CHANNEL !== 'preview') return false;
    let obj = null;
    try{ const live = localStorage.getItem(LIVE_KEY); obj = live ? JSON.parse(live) : null; }catch(e){ obj = null; }
    if(!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    /* all or nothing: the safety copy of the preview's log, the fresh copy, the workout in progress, half-written
       forms and the record of what both logs have in common either all change or are all put back (see _hold) */
    this.recopyWhy = 'nocopy';
    /* a stored workout in progress that this instance has not taken in and that has no safety copy yet must not go
       with the old log: with a workout on screen it gets its safety copy now (or nothing is copied); with none on
       screen it is taken in, so that the safety copy made below holds it */
    if(this._draftHeld){
      if(S.active){ if(this._keepStoredDraft() === 'held') return false; }
      else{ this._adoptDraft(); this._draftHeld = false; }
    }
    let back = null;
    try{ back = this._hold(this._snapKeys().concat([STORE_KEY, ACTIVE_KEY, BASE_KEY], this._draftKeys())); }catch(e){ return false; }
    const hadActive = this._hadActive;
    if(!this.snapshot('before copying again')){ back(); return false; }
    const keepTheme = S.settings.theme, keepSeason = S.settings.accent;
    this.replace(obj, true);
    S.settings.theme = keepTheme; S.settings.accent = keepSeason;
    S.meta.preview = {copiedAt: Date.now(), sessions: S.sessions.length};
    S.active = null; this.rev++;
    if(!this.flush(true, true)){ back(); this._hadActive = hadActive; this.emit('change'); this.recopyWhy = 'noroom'; return false; }
    this._hadActive = true; this.flushActive();
    /* both logs are the same now: the record starts again. It is part of the copy: an old one would describe the
       log that has just been replaced, so when the new one cannot be stored everything is put back */
    try{ localStorage.removeItem(BASE_KEY); }catch(e){}
    this._baseSync();
    if(this._baseErr){ back(); this._hadActive = hadActive; this.emit('change'); this.recopyWhy = 'noroom'; return false; }
    this.emit('change');
    this.recopyWhy = '';
    return true;
  },
  /* Preview channel: for every workout, routine, body entry and goal, a fingerprint of the content this log and the
     app's log last had in common. With it the app can tell, at the switch, that something was edited on ITS side
     (the preview's copy is still that common content) and does not have to ask about it. Looked at every time the
     preview starts (in load, so that it is done before anything else happens) and after "Copy my log again". An entry is only ever set while both logs hold the same content, and only
     the preview's own key is written. */
  _baseSync(){
    this._baseErr = false;        /* true = the record should have been written and could not be */
    if(CHANNEL !== 'preview' || !S) return false;
    /* only a log that is stored counts: one that is in memory but could not be written is not what a relaunch finds */
    if(this.loadFailed || this._unread || !this.lastWriteOk) return false;
    try{
      const raw = localStorage.getItem(LIVE_KEY); if(!raw) return false;
      let o = null; try{ o = JSON.parse(raw); }catch(e){ return false; }        /* the app's log cannot be read: nothing to compare with, and not this build's error to note */
      if(!o || typeof o !== 'object' || Array.isArray(o)) return false;
      const live = normalizeState(o);
      /* the bring-over the app's log carries: an entry says "in common while the app's log carried this one" */
      const cur = (o.meta && isNum(o.meta.previewAdopted) && o.meta.previewAdopted > 0) ? o.meta.previewAdopted : 0;
      let base = null; try{ base = JSON.parse(localStorage.getItem(BASE_KEY) || 'null'); }catch(e){ base = null; }
      if(!base || typeof base !== 'object' || Array.isArray(base)) base = {};
      let dirty = false;
      for(const [list, key] of this._PV_LISTS){
        if(!base[list] || typeof base[list] !== 'object' || Array.isArray(base[list])) base[list] = {};
        const theirs = new Map(live[list].filter(x => x && x[key] != null).map(x => [x[key], x]));
        for(const x of S[list]){
          if(!x || x[key] == null || !theirs.has(x[key])) continue;
          const k = x[key], had = Object.prototype.hasOwnProperty.call(base[list], k) && typeof base[list][k] === 'string';
          const old = had ? base[list][k] : '', cut = old.indexOf('@'), oldAt = cut < 0 ? 0 : (+old.slice(cut + 1) || 0);
          const t = this._content(x);
          if(t !== this._content(theirs.get(k))){        /* the content itself, not its fingerprint */
            /* recorded under a bring-over that the app's log no longer carries (it was undone there): what was in
               common then says nothing about the log the app has now */
            if(had && oldAt > cur){ delete base[list][k]; dirty = true; }
            continue;
          }
          const fp = t.length + ':' + this._hash(t);
          if(had && (cut < 0 ? old : old.slice(0, cut)) === fp && oldAt <= cur) continue;
          base[list][k] = cur ? fp + '@' + cur : fp; dirty = true;
        }
      }
      if(dirty) localStorage.setItem(BASE_KEY, JSON.stringify(base));
      return dirty;
    }catch(e){ this._baseErr = true; logError(e, 'store.base'); return false; }
  },
  /* How the live app's data compares with this copy (preview channel): {sessions, newer} or null. */
  liveInfo(){
    if(CHANNEL !== 'preview') return null;
    try{ const o = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null'); if(!o || !Array.isArray(o.sessions)) return null;
      const have = new Set(S.sessions.map(x => x.id)); return {sessions: o.sessions.length, newer: o.sessions.filter(x => x && !have.has(x.id)).length}; }
    catch(e){ return null; }
  },
  /* Preview channel: can the live app's log be read from here? 'ok' | 'missing' (no log in this browser's storage,
     e.g. iPhone: the app lives in a Home Screen icon and the preview is open in Safari) | 'unreadable'. */
  liveState(){
    if(CHANNEL !== 'preview') return 'ok';
    let raw = null; try{ raw = localStorage.getItem(LIVE_KEY); }catch(e){ return 'missing'; }
    if(raw === null) return 'missing';
    try{ const o = JSON.parse(raw); return (o && typeof o === 'object' && !Array.isArray(o)) ? 'ok' : 'unreadable'; }catch(e){ return 'unreadable'; }
  },
  /* a workout, routine, body entry or goal as text, without the bookkeeping that changes by itself (a routine's
     lastUsed, the moment a goal was reached), and a short fingerprint of that text */
  _content(x){ return JSON.stringify(x, (k, v) => (k === 'lastUsed' || k === 'doneAt') ? undefined : v); },
  _hash(t){ let h = 2166136261; for(let i = 0; i < t.length; i++){ h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); },
  _fp(x){ const t = this._content(x); return t.length + ':' + this._hash(t); },
  _PV_LISTS: [['sessions', 'id'], ['templates', 'id'], ['body', 'date'], ['goals', 'id']],
  _PV_MAPS: ['customEx', 'exPrefs'],
  /* Live channel: what of the preview's data was already decided on (brought over, or left as it is here), as
     {list: {key: fingerprint}} of the preview's side at that moment. It keeps a later edit made HERE from being
     taken for a change in the preview, and a workout deleted here from being offered again. Kept beside the log,
     not in it, and tied to it by a stamp ('@' here, meta.previewAdopted in the log): once the log is taken back to
     an earlier state (a safety copy restored, an older backup put in its place) the decisions made after that
     state no longer count, and what the preview holds is offered again. */
  /* the decisions that belong to the bring-over this log carries: those of the last one or, once the last one has
     been undone, those of the one before it (kept beside them as `prev`) */
  _pvSeen(){
    try{
      const o = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null'), at = S.meta.previewAdopted;
      const fits = (x) => !!(x && typeof x === 'object' && !Array.isArray(x) && isNum(x['@']) && x['@'] === at);
      return fits(o) ? o : ((o && typeof o === 'object' && fits(o.prev)) ? o.prev : {});
    }catch(e){ return {}; }
  },
  /* the content both logs last had in common, as the preview recorded it (see _baseSync); {} when it never did */
  _pvBase(raw){ try{ const o = JSON.parse(raw || 'null'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; }catch(e){ return {}; } },
  /* Live channel, once it replaces the preview: what the preview's own data holds that this log lacks or has in
     another form. null when there is nothing to read, else
       {sessions, extra (workouts logged there, missing here), last (date of the newest of them),
        more (routines, body entries, goals, own exercises and exercise settings made there, missing here),
        fresh: {list: n}, changed, diff: {list: [key]}, both, unsure,
         changedSessions, changedTemplates, changedBody, changedGoals}
     'changed' = in both logs but not with the same content, not decided on before in that form, and not an edit
     that was made here (the preview's record of what both logs had in common tells: see _baseSync).
     Of those: 'both' = edited there AND here, 'unsure' = no record, so it is not known on which side.
     The preview's keys are only ever read. */
  previewInfo(){
    if(CHANNEL !== 'live') return null;
    let raw = null, seenRaw = null, baseRaw = null; try{ raw = localStorage.getItem(PREVIEW_KEY); seenRaw = localStorage.getItem(SEEN_KEY); baseRaw = localStorage.getItem(BASE_KEY); }catch(e){ return null; }
    if(!raw) return null;
    const c = this._pvCache;
    if(c && c.rev === this.rev && c.raw === raw && c.seen === seenRaw && c.base === baseRaw) return c.info;
    let info = null;
    try{
      const o = JSON.parse(raw);
      if(o && typeof o === 'object' && !Array.isArray(o) && Array.isArray(o.sessions)){
        const p = normalizeState(o), seen = this._pvSeen(), base = this._pvBase(baseRaw);
        const open = (was, k, x) => was[k] === undefined || was[k] !== this._fp(x);      /* not decided on in this form */
        /* what the preview recorded as in common, as far as it holds for THIS log: an entry made under a bring-over
           that this log does not carry (it was undone here) says nothing about it */
        const cur = (isNum(S.meta.previewAdopted) && S.meta.previewAdopted > 0) ? S.meta.previewAdopted : 0;
        const rec = (v) => { if(typeof v !== 'string') return undefined; const i = v.indexOf('@'), at = i < 0 ? 0 : +v.slice(i + 1); return (i >= 0 && !(at > 0)) || at !== cur ? undefined : (i < 0 ? v : v.slice(0, i)); };
        info = {sessions: p.sessions.length, extra: 0, last: '', more: 0, changed: 0, both: 0, unsure: 0, fresh: {}, diff: {}};
        for(const [list, key] of this._PV_LISTS){
          const mine = new Map(S[list].map(x => [x[key], x])), was = seen[list] || {};
          const common = (base[list] && typeof base[list] === 'object') ? base[list] : {};
          let fresh = 0; const diff = [];
          for(const x of p[list]){
            if(!x || x[key] == null) continue;
            if(!mine.has(x[key])){
              if(!open(was, x[key], x)) continue;
              fresh++;
              if(list === 'sessions' && x.date && x.date > info.last) info.last = x.date;
            } else if(this._content(mine.get(x[key])) !== this._content(x) && open(was, x[key], x)){
              const was0 = Object.prototype.hasOwnProperty.call(common, x[key]) ? rec(common[x[key]]) : undefined;
              /* decided on before in another form: the preview has changed it since then, whatever the record says
                 (the record is only brought up to date when the preview starts) */
              const again = Object.prototype.hasOwnProperty.call(was, x[key]) && typeof was[x[key]] === 'string';
              /* the preview still holds what both logs last had in common: the edit was made here, nothing to ask */
              if(!again && typeof was0 === 'string' && was0 === this._fp(x)) continue;
              diff.push(x[key]);
              if(again){ if(was[x[key]] !== this._fp(mine.get(x[key]))) info.both++; }
              else if(typeof was0 !== 'string') info.unsure++;
              else if(was0 !== this._fp(mine.get(x[key]))) info.both++;
            }
          }
          info.fresh[list] = fresh; info.diff[list] = diff; info.changed += diff.length;
          if(list === 'sessions') info.extra = fresh; else info.more += fresh;
        }
        for(const m of this._PV_MAPS){
          const was = seen[m] || {}, theirs = p[m] || {}, mine = S[m] || {};
          info.fresh[m] = Object.keys(theirs).filter(k => !mine[k] && open(was, k, theirs[k])).length;
          info.more += info.fresh[m];
        }
        info.changedSessions = info.diff.sessions; info.changedTemplates = info.diff.templates; info.changedBody = info.diff.body; info.changedGoals = info.diff.goals;
      }
    }catch(e){ info = null; }
    this._pvCache = {raw, seen: seenRaw, base: baseRaw, rev: this.rev, info};
    return info;
  },
  /* Live channel: bring over what was made in the preview and is missing here (workouts, routines, body entries,
     goals, own exercises, exercise settings). Nothing is removed and the settings stay as they are. What is in
     both logs with different content stays as it is here unless opts.takeChanged is set. Either way the decision
     is remembered (see _pvSeen), so the same things are not offered again. A safety copy is made first whenever
     something is added or replaced; taking the preview's versions is refused when that copy cannot be made
     (throws, nothing changed). Returns {added, routines, body, goals, own, prefs, taken, left, stored}, or null
     when there is nothing to read; stored = false means the log could not be saved (storage full) and the same
     things will be offered again. */
  adoptPreview(opts){
    if(CHANNEL !== 'live') return null;
    let o = null;
    try{ o = JSON.parse(localStorage.getItem(PREVIEW_KEY) || 'null'); }catch(e){ o = null; }
    if(!o || typeof o !== 'object' || Array.isArray(o) || !Array.isArray(o.sessions)) return null;
    const info = this.previewInfo();
    const p = normalizeState(o), take = !!(opts && opts.takeChanged), seen = this._pvSeen();
    const adds = !!(info && (info.extra || info.more)), swaps = !!(take && info && info.changed);
    const snapOk = (adds || swaps) ? this.snapshot('before bringing over from the preview') : true;
    if(swaps && !snapOk) throw new Error('Couldn’t make a safety copy first (storage may be full), so nothing was changed. Export a backup, free some space and try again.');
    const open = (was, k, x) => was[k] === undefined || was[k] !== this._fp(x);
    let res = {added: 0, routines: 0, body: 0, goals: 0, own: 0, prefs: 0};
    if(adds){
      /* what was decided on before and has since been deleted here stays deleted */
      const inc = Object.assign({}, p);
      for(const [list, key] of this._PV_LISTS){ const mine = new Set(S[list].map(x => x[key])), was = seen[list] || {}; inc[list] = p[list].filter(x => x && (mine.has(x[key]) || open(was, x[key], x))); }
      for(const m of this._PV_MAPS){ const was = seen[m] || {}, mine = S[m] || {}; inc[m] = {}; Object.keys(p[m] || {}).forEach(k => { if(mine[k] || open(was, k, p[m][k])) inc[m][k] = p[m][k]; }); }
      res = this.applyImport({kind:'v2', state: inc}, 'merge', {snapOk});
    }
    let taken = 0, left = 0;
    if(info && info.changed){
      for(const [list, key] of this._PV_LISTS){
        const ids = new Set(info.diff[list]);
        p[list].forEach(x => {
          if(!x || !ids.has(x[key])) return;
          const i = S[list].findIndex(y => y[key] === x[key]); if(i < 0) return;
          if(take){ const m = S[list][i]; if(isNum(m.lastUsed) && !(x.lastUsed >= m.lastUsed)) x.lastUsed = m.lastUsed; S[list][i] = x; taken++; }
          else left++;
        });
      }
    }
    /* everything the preview holds right now counts as decided on */
    /* later than the one this log carries, whatever the phone's clock says: the record of what both logs have in
       common is read by it (see _baseSync) */
    const stamp = Math.max(Date.now(), (Number.isSafeInteger(S.meta.previewAdopted) ? S.meta.previewAdopted : 0) + 1), now = {'@': stamp};
    for(const [list, key] of this._PV_LISTS){ now[list] = {}; p[list].forEach(x => { if(x && x[key] != null) now[list][x[key]] = this._fp(x); }); }
    for(const m of this._PV_MAPS){ now[m] = {}; Object.keys(p[m] || {}).forEach(k => { now[m][k] = this._fp(p[m][k]); }); }
    this._pvCache = null;
    S.meta.previewAdopted = stamp;
    this.commit();
    /* the decisions are remembered only once the log that carries them out is stored: after a failed write a
       relaunch finds the old log, and must be offered everything again */
    const stored = this.flush(true);
    /* remembered:false = the log is stored but the decisions are not (no room): nothing is lost, the owner is asked
       again about what differs, and the caller says so */
    let remembered = false;
    if(stored){
      /* beside them, the decisions of the bring-over this log carried until now: should this one be undone, the
         log carries that one again and they count again. Without room for both, the new ones alone */
      if(isNum(seen['@'])){ const keep = Object.assign({}, seen); delete keep.prev; now.prev = keep; }
      try{ localStorage.setItem(SEEN_KEY, JSON.stringify(now)); remembered = true; }
      catch(e){
        try{ if(!now.prev) throw e; delete now.prev; localStorage.setItem(SEEN_KEY, JSON.stringify(now)); remembered = true; }
        catch(e2){ logError(e2, 'store.pvseen'); }
      }
    }
    this._pvCache = null;
    return Object.assign({taken, left, stored, remembered}, res);
  },
  /* Live channel: the room the preview's own data takes on this phone, and removing it (its log, its safety copies,
     a workout in progress there). Only ever on the owner's request. */
  _pvKeys(){ const out = []; try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && (k === PREVIEW_KEY || k.indexOf(PREVIEW_KEY + '.') === 0)) out.push(k); } }catch(e){} return out; },
  /* live channel: the preview's own safety copies, and how many workouts are in them and in neither log (they go
     when the preview's data is deleted). null when there is nothing to tell. */
  previewCopiesInfo(){
    if(CHANNEL !== 'live') return null;
    try{
      const sk = PREVIEW_KEY + '.snapshot', c = this._copiesRead(sk + 's', sk);
      if(c.blocked) return null;
      const here = new Set(S.sessions.map(x => String(x.id))), there = new Set();
      try{ const o = JSON.parse(localStorage.getItem(PREVIEW_KEY) || 'null'); if(o && Array.isArray(o.sessions)) o.sessions.forEach(x => { if(x && x.id != null) there.add(String(x.id)); }); }catch(e){}
      const only = new Set();
      for(const g of c.gens) for(const r of g.lists.sessions){
        const x = Object.prototype.hasOwnProperty.call(c.pool, r) ? c.pool[r] : null;
        if(x && typeof x === 'object' && x.id != null && !here.has(String(x.id)) && !there.has(String(x.id))) only.add(String(x.id));
      }
      let aside = false; try{ aside = this._asideKeys(sk + 's').some(k => localStorage.getItem(k) != null); }catch(e){}
      let damaged = 0; try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.indexOf(PREVIEW_KEY + '.unreadable.') === 0) damaged++; } }catch(e){}
      return {copies: c.gens.length, only: only.size, unreadable: !!c.bad || aside, damaged};
    }catch(e){ logError(e, 'preview.copies'); return null; }
  },
  previewBytes(){ if(CHANNEL !== 'live') return 0; let n = 0; for(const k of this._pvKeys()){ try{ n += (k.length + (localStorage.getItem(k) || '').length) * 2; }catch(e){} } return n; },
  dropPreview(){
    if(CHANNEL !== 'live') return 0;
    const keys = this._pvKeys();
    keys.forEach(k => { try{ localStorage.removeItem(k); }catch(e){} });
    try{ localStorage.removeItem(SEEN_KEY); }catch(e){}
    this._pvCache = null;
    return keys.length;
  },
  /* Call after any change that affects history/stats/templates/settings. */
  commit(){ this.rev++; this.saveSoon(); this.emit('change'); },
  dirty(){ if(this.rev !== this._savedRev) return true; try{ const c = Object.assign({}, S); delete c.active; return JSON.stringify(c) !== this._lastJson; }catch(e){ return true; } },
  /* for modules that mutate S without commit (e.g. while typing): schedule a save */
  markDirty(){ this.saveSoon(); },
  saveSoon: null, /* assigned below (debounced) */
  /* soft: a write the owner's data does not depend on (a safety copy): a failure is told by whoever asked for it
     and does not turn on the "storage is full, new data isn't being saved" state */
  _write(key, value, quiet, soft){
    try{ localStorage.setItem(key, value); if(key === STORE_KEY){ this.quotaHit = false; this.storageOk = true; } return true; }
    catch(e){
      if(soft) return false;
      if(!quiet) logError(e, 'store.write');
      const quota = !!(e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014 || /quota/i.test(e.message || '')));
      if(quota) this.quotaHit = true; else this.storageOk = false;
      if(!quiet && (!this._warnedAt || Date.now() - this._warnedAt > 60000)){
        this._warnedAt = Date.now();
        try{ UI.toast(quota ? 'Storage is full — your latest changes may not be saved. Export a backup under Backup and data.' : 'This browser is blocking storage — nothing can be saved here.', {type:'err', ms:7000}); }catch(_){}
      }
      try{ App.updateChrome(); }catch(_){}
      return false;
    }
  },
  /* nothing logged or built here yet (settings and setup answers do not count) */
  _bare(){ return !S.sessions.length && !S.templates.length && !S.body.length && !S.goals.length && !Object.keys(S.customEx).length; },
  /* a log that turned up late (see flush): the workout in progress that is stored with it was not read either.
     One that has sets ticked here stays; otherwise the stored one is taken. When both have sets ticked, the stored
     one is not written over unseen: it goes into a safety copy (the log as it is now, with that workout in
     progress), from where it can be brought back once the one on screen is finished.
     Returns true (the workout in memory is another one now), 'kept' (the stored one went into a safety copy) or false. */
  /* A workout in progress with ticked sets is in storage, unseen by this instance, and another one is on screen: the
     stored one goes into a safety copy ('kept') before the one on screen may be written in its place. With no room
     for that copy it stays where it is ('held'), and flushActive does not store the one on screen until there is.
     false: nothing in storage needs keeping. */
  /* a workout is on screen and is not being stored, because another one is in storage without a safety copy.
     (_draftHeld itself stays set after that workout has ended: until the stored one has been taken in, has a
     safety copy or is gone, it also keeps the NEXT workout started here from being written over it.) */
  heldNow(){ return !!(this._draftHeld && S && S.active); },
  _keepStoredDraft(){
    const done = (a) => (a && Array.isArray(a.ex)) ? a.ex.reduce((n, e) => n + (Array.isArray(e.sets) ? e.sets.filter(s => s && s.done).length : 0), 0) : 0;
    try{
      const raw = localStorage.getItem(ACTIVE_KEY), a = raw ? sanitizeActive(JSON.parse(raw)) : null;
      if(!a || !S.active || a.id === S.active.id || !done(a)){ this._draftHeld = false; return false; }
      const c = this._copiesRead();
      if(!c.blocked){
        c.gens.push(this._genOf(c.pool, {at: Date.now(), reason: 'a workout in progress found in storage', state: Object.assign({}, S, {active: a})}));
        this._copiesPrune(c);
        if(this._copiesWrite(c) === true){ this._draftHeld = false; return 'kept'; }
      }
      this._draftHeld = true;
      return 'held';
    }catch(e){ logError(e, 'store.active.kept'); this._draftHeld = false; return false; }
  },
  _adoptDraft(){
    const done = (a) => (a && Array.isArray(a.ex)) ? a.ex.reduce((n, e) => n + (Array.isArray(e.sets) ? e.sets.filter(s => s && s.done).length : 0), 0) : 0;
    if(S.active && done(S.active)) return this._keepStoredDraft();
    try{
      const raw = localStorage.getItem(ACTIVE_KEY); if(!raw) return false;
      const a = sanitizeActive(JSON.parse(raw)); if(!a) return false;
      if(S.active && (S.active.id === a.id || !done(a))) return false;
      S.active = a; this._hadActive = true;
      return true;
    }catch(e){ logError(e, 'store.active.late'); return false; }
  },
  /* show a log that turned up late: leave the first screen, or redraw what is on screen when nobody is typing */
  _foundLog(whole, draft){
    try{
      const cur = Router.cur(), ae = document.activeElement;
      if(cur && cur.name === 'onboarding' && S.profile.onboarded) Router.tab('home');
      /* the workout on screen is no longer the one in memory: it must be drawn again even while someone types */
      else if(cur && cur.name === 'workout' && draft === true){ try{ if(ae && ae.blur) ae.blur(); }catch(e){} Router.refresh(); }
      else if(cur && !Router.overlays().length && !(ae && /INPUT|TEXTAREA/.test(ae.tagName))) Router.refresh();
      if(draft === 'kept') UI.toast('Another workout in progress was found in storage. It is kept as a safety copy under Backup and data.', {ms:7000});
      else if(draft === 'held') UI.toast('Another workout in progress is stored on this phone, and there is no room to keep both. Until some space is freed under Backup and data, the workout on screen is not being saved.', {type:'err', ms:10000});
      else if(whole) UI.toast('Your log was found and loaded', {type:'ok', ms:4000});
      else if(draft) UI.toast('Your workout in progress was found', {type:'ok', ms:4000});
      App.updateChrome();
    }catch(e){}
  },
  /* Write the main state now. Returns true when the data is safely stored. */
  flush(force, quiet){
    if(!S) return false;
    if(this.loadFailed) return false;
    /* This instance started without a stored log (a first launch, or the phone handed over nothing for a moment).
       Until its first write has gone through it looks before it leaps: a log that is in storage now was never read
       here, so it is taken in instead of being written over. When storage cannot even be read, nothing is written.
       And a first screen nobody has used yet is not stored at all: closing and opening the app again then finds
       whatever the phone really holds. */
    if(this._unread){
      let now = null;
      try{ now = localStorage.getItem(STORE_KEY); }
      catch(e){
        this.storageOk = false; this.lastWriteOk = false;
        if(!this._warnedAt || Date.now() - this._warnedAt > 60000){ this._warnedAt = Date.now(); try{ UI.toast('This browser is blocking storage — nothing can be saved here.', {type:'err', ms:7000}); }catch(_){} }
        return false;
      }
      if(now && now !== this._lastJson){
        const bare = this._bare();
        if(absorbStored(now, bare, true)){
          this._foundAt = Date.now();
          const draft = this._adoptDraft();
          this.emit('change');
          this._foundLog(bare, draft);
          return this.flush(force && !bare, quiet);
        }
        /* it is there but cannot be read: keep it aside rather than lose it, and leave it alone when even that fails */
        let kept = false;
        try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.indexOf(STORE_KEY + '.unreadable.') === 0 && localStorage.getItem(k) === now){ kept = true; break; } } }catch(e){}
        if(!kept){ try{ localStorage.setItem(STORE_KEY + '.unreadable.' + Date.now(), now); kept = true; }catch(e){} }
        if(!kept){ this.lastWriteOk = false; return false; }
      } else {
        const untouched = !S.profile.onboarded && this._bare() && !S.active;
        if(untouched && !force) return true;
      }
    }
    const rev = this.rev;
    const copy = Object.assign({}, S); delete copy.active;
    const json = JSON.stringify(copy);
    /* unchanged since our last save → nothing to write (also keeps a stale tab from overwriting another tab's data) */
    if(!force && json === this._lastJson && this.lastWriteOk && !this._unread){ this._savedRev = rev; return true; }
    const ok = this._write(STORE_KEY, json, quiet);
    this.lastWriteOk = ok;
    if(ok){ this._savedRev = rev; this._lastJson = json; this._unread = false; }
    return ok;
  },
  saveActiveSoon: null,
  /* Persist (or clear) the in-progress workout. The draft is only removed once the main data is safely saved. */
  flushActive(quiet){
    if(!S) return false;
    try{
      if(S.active){
        /* an instance that has not seen the stored log yet looks first (flush), so that a workout in progress which
           is in storage unseen is found before another one is written over it */
        if(this._unread){ const ok = this.flush(false, quiet); if(!ok && this._unread && !this.storageOk) return false; if(!S.active) return true; }
        /* another workout in progress is in storage and could not be kept as a safety copy yet: try again; until
           that works it stays where it is and this one is not stored (the warning at the top says so) */
        if(this._draftHeld){
          const r = this._keepStoredDraft();
          if(r === 'held'){ try{ App.updateChrome(); }catch(e){} return false; }
          if(r === 'kept'){ try{ App.updateChrome(); UI.toast('The other workout in progress is now kept as a safety copy under Backup and data. This one is being saved again.', {ms:7000}); }catch(e){} }
        }
        const ok = this._write(ACTIVE_KEY, JSON.stringify(S.active), quiet); if(ok) this._hadActive = true; return ok;
      }
      if(!this._hadActive) return true;          /* never delete another tab's draft */
      if(!this.flush(false, quiet)) return false;            /* finished workout not stored yet → keep the draft */
      localStorage.removeItem(ACTIVE_KEY); this._hadActive = false; return true;
    }catch(e){ logError(e, 'store.active'); return false; }
  },
  on(fn){ this._listeners.push(fn); },
  emit(evt){ for(const fn of this._listeners){ try{ fn(evt); }catch(e){ logError(e, 'store.listener'); } } },
  /* ---- safety copies ----
     One is written before anything that replaces or deletes data (import, reset, copy again, restoring a copy,
     bringing over from the preview). Each copy is the log exactly as it was at that moment and is put back as
     such. They live together in one key: every distinct workout, routine, body entry, goal and settings block is
     stored once (the pool) and a copy is a list of references into it, so ten copies of a log take little more
     room than one. Nothing is ever merged and no copy is written over. A copy goes only when a newer one stands
     for exactly the same log (never one of the newest five), or when the owner deletes the copies. So every log
     that was once protected can be put back, and no version of anything in it can fall out. Copies written by
     earlier versions (one key per copy) are read as they are and move into the shared key with the next copy
     that is written. */
  _SNAP_KEEP: 5,
  _SNAP_LISTS: [['sessions', 'id', 's'], ['templates', 'id', 't'], ['body', 'date', 'b'], ['goals', 'id', 'g']],
  _snapLegacyKeys(){ return [SNAP_KEY, SNAP_KEY + '.reset', SNAP_KEY + '.prev', SNAP_KEY + '.reset.prev']; },
  /* every key that holds safety copies (for the room they take, and for deleting them) */
  /* where text from the shared key that cannot be read is put aside: three places, so that a second and a third
     different text do not write over the first */
  _asideKeys(ck){ const a = (ck || COPIES_KEY) + '.unreadable'; return [a, a + '.2', a + '.3']; },
  _snapKeys(){ return [COPIES_KEY].concat(this._asideKeys(), this._snapLegacyKeys()); },
  _snapRead(key){ try{ const r = localStorage.getItem(key); const o = r ? JSON.parse(r) : null; return (o && o.state && typeof o.state === 'object' && !Array.isArray(o.state)) ? o : null; }catch(e){ return null; } },
  /* put one value into the pool and return its reference; the same content always gets the same reference */
  _poolPut(pool, tag, key, val){
    const v = val === undefined ? null : val, text = JSON.stringify(v), has = (r) => Object.prototype.hasOwnProperty.call(pool, r);
    const base = tag + ':' + key + ':' + text.length + ':' + this._hash(text);
    let ref = base;
    for(let i = 2; has(ref) && JSON.stringify(pool[ref]) !== text; i++) ref = base + '~' + i;
    if(!has(ref)) pool[ref] = v;
    return ref;
  },
  /* a copy {at, reason, state} as references into the pool. The bookkeeping (meta) stays with the copy itself. */
  _genOf(pool, copy, id){
    const st = copy.state || {};
    const at = (typeof copy.at === 'number' && isFinite(copy.at) && copy.at > 0 && copy.at < 1e14) ? copy.at : 0;
    const g = {id: id || uid('c'), at, reason: typeof copy.reason === 'string' ? copy.reason.slice(0, 80) : '', lists: {}, one: {}, meta: (st.meta && typeof st.meta === 'object') ? Object.assign({}, st.meta, {errors: []}) : null};
    if(copy.absorbed) g.absorbed = copy.absorbed;
    for(const [list, key, tag] of this._SNAP_LISTS){
      g.lists[list] = (Array.isArray(st[list]) ? st[list] : []).filter(x => x && typeof x === 'object').map((x, i) => this._poolPut(pool, tag, x[key] != null ? x[key] : '#' + i, x));
    }
    for(const k of Object.keys(st)){ if(k !== 'meta' && !g.lists[k]) g.one[k] = this._poolPut(pool, '1', k, st[k]); }
    return g;
  },
  /* what a copy holds, as one text: two copies with the same text stand for the same log */
  _genSig(g){ return JSON.stringify([g.lists, g.one]); },
  /* the state a copy stands for, as objects of its own */
  _genState(pool, g){
    const st = {};
    const get = (r) => Object.prototype.hasOwnProperty.call(pool, r) ? pool[r] : undefined;
    for(const k of Object.keys(g.one)){ const v = get(g.one[k]); if(v !== undefined) st[k] = v; }
    for(const [list] of this._SNAP_LISTS) st[list] = g.lists[list].map(get).filter(x => x !== undefined && x !== null);
    if(g.meta) st.meta = g.meta;
    return JSON.parse(JSON.stringify(st));
  },
  /* everything that is kept: {pool, gens (oldest first), legacy (old keys that were read and can go once this is
     stored), bad (text in the shared key that cannot be read), blocked (storage cannot be read at all)} */
  _copiesRead(ck, sk){
    ck = ck || COPIES_KEY; sk = sk || SNAP_KEY;
    const c = {pool: {}, gens: [], legacy: [], bad: null, blocked: false, raw: null};
    let raw = null;
    try{ raw = localStorage.getItem(ck); }catch(e){ c.blocked = true; return c; }
    c.raw = raw;
    if(raw){
      let o = null; try{ o = JSON.parse(raw); }catch(e){ o = null; }
      if(o && typeof o === 'object' && o.pool && typeof o.pool === 'object' && !Array.isArray(o.pool) && Array.isArray(o.gens)){
        c.pool = o.pool;
        c.gens = o.gens.filter(g => g && typeof g === 'object' && g.lists && typeof g.lists === 'object' && g.one && typeof g.one === 'object' && !Array.isArray(g.one));
        c.gens.forEach((g, i) => {
          g.at = (typeof g.at === 'number' && isFinite(g.at) && g.at > 0 && g.at < 1e14) ? g.at : 0;
          g.reason = typeof g.reason === 'string' ? g.reason.slice(0, 80) : '';
          if(g.meta !== null && (typeof g.meta !== 'object' || Array.isArray(g.meta))) g.meta = null;
          if(typeof g.id !== 'string' || !g.id) g.id = 'c' + i + '_' + g.at;
          for(const [list] of this._SNAP_LISTS) g.lists[list] = Array.isArray(g.lists[list]) ? g.lists[list].filter(r => typeof r === 'string') : [];
          for(const k of Object.keys(g.one)) if(typeof g.one[k] !== 'string') delete g.one[k];
        });
      } else c.bad = raw;
    }
    /* copies from earlier versions (one key per copy) */
    const old = [];
    for(const key of [sk, sk + '.reset', sk + '.prev', sk + '.reset.prev']){
      const o = this._snapRead(key); if(!o) continue;
      old.push(this._genOf(c.pool, o, 'old' + key.slice(sk.length) + '@' + (o.at || 0)));
      c.legacy.push(key);
    }
    old.sort((a, b) => (a.at || 0) - (b.at || 0));
    /* an old key can hold the copy that was already taken in (same id, same content: skip it), or another copy
       that happens to carry the same date (keep it, under an id of its own) */
    const sig = this._genSig, byId = new Map(c.gens.map(g => [g.id, g]));
    const fresh = [];
    for(const g of old){
      const twin = byId.get(g.id);
      if(twin){ if(sig(twin) === sig(g)) continue; g.id = g.id + '~' + this._hash(sig(g)); if(byId.has(g.id)) continue; }
      byId.set(g.id, g); fresh.push(g);
    }
    /* each goes where its date puts it among the others: an earlier build that ran once more may have written it
       after this one's copies, and "the last copy" must then be that one. Without a believable date: in front. */
    const limit = Date.now() + 86400000;
    let front = 0;
    for(const g of fresh){
      let i = front;
      if(g.at > 0 && g.at <= limit){ i = c.gens.length; while(i > front && c.gens[i - 1].at > g.at) i--; }
      else front++;
      c.gens.splice(i, 0, g);
    }
    return c;
  },
  /* The newest five always stay. An older copy goes only when a newer one stands for exactly the same log, so
     every log that was once protected can still be put back until the owner deletes the copies. What no copy
     refers to any more leaves the pool. */
  _copiesPrune(c){
    const n = c.gens.length;
    if(n > this._SNAP_KEEP){
      const sigs = c.gens.map(g => this._genSig(g)), newest = new Map();
      sigs.forEach((t, i) => newest.set(t, i));
      c.gens = c.gens.filter((g, i) => i >= n - this._SNAP_KEEP || newest.get(sigs[i]) === i);
    }
    const used = new Set();
    for(const g of c.gens){ for(const [list] of this._SNAP_LISTS) g.lists[list].forEach(r => used.add(r)); Object.keys(g.one).forEach(k => used.add(g.one[k])); }
    const pool = {};
    used.forEach(r => { if(Object.prototype.hasOwnProperty.call(c.pool, r)) pool[r] = c.pool[r]; });
    c.pool = pool;
  },
  _copiesWrite(c){
    /* text in the shared key that cannot be read is put aside, never thrown away. A failure is told by whoever
       asked for the copy (a Replace or a reset is refused with its own words), not by a general warning; and a
       write that fails leaves every key as it was. */
    const json = JSON.stringify({v: 1, pool: c.pool, gens: c.gens});
    /* another tab of the app wrote the key since it was read here: 'stale', and whoever asked builds again on
       what is there now (this narrows the moment in which two tabs can write over each other; it cannot close it) */
    let cur = null; try{ cur = localStorage.getItem(COPIES_KEY); }catch(e){ return false; }
    if(cur !== c.raw) return 'stale';
    /* the text goes to the first free place aside, unless it is there already; an older text stays where it is
       (with all three places taken it goes behind the last one) */
    let AK = null, had = null, keep = null, aside = false;
    if(c.bad){
      const slots = this._asideKeys(); let vals = null;
      try{ vals = slots.map(k => localStorage.getItem(k)); }catch(e){ return false; }
      if(!vals.some(v => v === c.bad)){
        let i = vals.indexOf(null);
        if(i < 0 && vals[slots.length - 1].indexOf(c.bad) < 0) i = slots.length - 1;
        if(i >= 0){ AK = slots[i]; had = vals[i]; keep = had === null ? c.bad : had + '\n' + c.bad; aside = this._write(AK, keep, true, true) ? 'first' : 'after'; }
      }
    }
    if(!this._write(COPIES_KEY, json, true, true)){
      if(aside === 'first'){ try{ if(had === null) localStorage.removeItem(AK); else localStorage.setItem(AK, had); }catch(e){} }
      return false;
    }
    /* there was no room to hold that text twice: now that the copies have taken its place it goes aside; and when it
       does not fit even so, it goes back where it was and no copy is made */
    if(aside === 'after' && !this._write(AK, keep, true, true)){
      if(!this._write(COPIES_KEY, c.bad, true, true)) logError(new Error('text that could not be read was not put back'), 'copies.aside');
      return false;
    }
    c.bad = null;
    c.legacy.forEach(k => { try{ localStorage.removeItem(k); }catch(e){} });
    c.legacy = [];
    return true;
  },
  /* Keep the log as it is right now. Returns true when it is protected (or holds nothing worth protecting).
     opts.without = a copy to leave out of what is stored (see restoreSnapshot). */
  snapshot(reason, opts){
    if(!S) return false;
    if(this._bare() && !S.active){
      if(!(opts && opts.without)) return true;
      /* nothing here is worth a copy, but the copy that is about to be put back gives up its place all the same:
         after a reset on a full phone that is the room its log needs */
      try{
        for(let tries = 0; tries < 4; tries++){
          const c = this._copiesRead(); if(c.blocked) return false;
          const n = c.gens.length; c.gens = c.gens.filter(g => g.id !== opts.without);
          if(c.gens.length === n) return true;
          this._copiesPrune(c);
          const r = this._copiesWrite(c);
          if(r !== 'stale') return r;
        }
        return false;
      }catch(e){ logError(e, 'snapshot'); return false; }
    }
    try{
      const at = Date.now();
      for(let tries = 0; tries < 4; tries++){
        const c = this._copiesRead(); if(c.blocked) return false;
        if(opts && opts.without) c.gens = c.gens.filter(g => g.id !== opts.without);
        const g = this._genOf(c.pool, {at, reason: reason || '', state: Object.assign({}, S)});
        /* the same log as the newest copy: that copy takes the new date and reason instead of a twin being added
           (trying something twice must not push real undo points out of the newest five) */
        const last = c.gens.length ? c.gens[c.gens.length - 1] : null;
        if(last && this._genSig(last) === this._genSig(g)) c.gens[c.gens.length - 1] = g; else c.gens.push(g);
        this._copiesPrune(c);
        const r = this._copiesWrite(c);
        if(r !== 'stale') return r;
      }
      return false;
    }catch(e){ logError(e, 'snapshot'); return false; }
  },
  /* all safety copies, newest first: [{key, at, reason, sessions, older (not the newest one), state}]; state is
     put together when it is first asked for */
  getSnapshots(){
    let c = null; try{ c = this._copiesRead(); }catch(e){ logError(e, 'copies.read'); return []; }
    const self = this, out = [];
    c.gens.forEach((g, i) => {
      const e = {key: g.id, at: g.at, reason: g.reason, sessions: g.lists.sessions.filter(r => Object.prototype.hasOwnProperty.call(c.pool, r)).length, older: true, order: i};
      if(g.absorbed) e.absorbed = g.absorbed;
      let st;
      Object.defineProperty(e, 'state', {enumerable: true, get(){ if(st === undefined){ try{ st = self._genState(c.pool, g); }catch(err){ logError(err, 'copies.state'); st = null; } } return st; }});
      out.push(e);
    });
    out.reverse();                 /* kept in the order they were made: the last one is the newest, whatever its clock said */
    if(out.length) out[0].older = false;
    return out;
  },
  /* the room the safety copies take, and removing them: only ever on the owner's own request (a phone that is getting full) */
  snapshotBytes(){ let n = 0; for(const k of this._snapKeys()){ try{ const v = localStorage.getItem(k); if(v) n += (k.length + v.length) * 2; }catch(e){} } return n; },
  dropSnapshots(){ let n = 0; for(const k of this._snapKeys()){ try{ if(localStorage.getItem(k) != null){ localStorage.removeItem(k); n++; } }catch(e){} } return n; },
  /* safety copies are in storage that this version cannot read (the owner may delete them on the Data screen) */
  copiesUnreadable(){ try{ if(this._asideKeys().some(k => localStorage.getItem(k) != null)) return true; const c = this._copiesRead(); return !!c.bad; }catch(e){ return false; } },
  getSnapshot(key){ const all = this.getSnapshots(); return (key ? all.find(x => x.key === key) : all[0]) || null; },
  /* What is in memory and in the given storage keys right now. Returns a function that puts all of it back exactly:
     for something that replaces the log and then cannot be completed. Only for operations that put a NEW object
     in place of S (the old one must still be what it was). Throws when storage cannot be read. */
  _hold(list){
    const was = {S, json: this._lastJson, clean: this._savedRev === this.rev, failed: this.loadFailed, unread: this._unread,
      ok: this.lastWriteOk, quota: this.quotaHit, found: this._foundAt, held: this._draftHeld};
    const keys = {};
    for(const k of list) keys[k] = localStorage.getItem(k);
    return () => {
      S = this.s = was.S; this._lastJson = was.json; this.loadFailed = was.failed; this._unread = was.unread;
      this.lastWriteOk = was.ok; this.quotaHit = was.quota; this._foundAt = was.found; this._draftHeld = was.held;
      this.rev++; if(was.clean) this._savedRev = this.rev;
      const ch = [];
      for(const k of Object.keys(keys)){
        let cur = null; try{ cur = localStorage.getItem(k); }catch(e){ continue; }
        if(cur !== keys[k]) ch.push({k, old: keys[k], grows: (keys[k] || '').length - (cur || '').length});
      }
      ch.sort((x, y) => x.grows - y.grows);        /* first what gets smaller: that makes the room for the rest */
      for(const x of ch){ try{ if(x.old === null) localStorage.removeItem(x.k); else localStorage.setItem(x.k, x.old); }catch(e){ logError(e, 'store.back'); } }
      try{ App.updateChrome(); }catch(e){}
    };
  },
  /* the keys of half-written forms (a routine being edited, a workout being typed in by hand) */
  _draftKeys(){ const out = []; try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && (k.indexOf(STORE_KEY + '.trdraft') === 0 || k.indexOf(STORE_KEY + '.draft.') === 0)) out.push(k); } }catch(e){} return out; },
  /* Bring a safety copy back. What is in the log right now is itself kept as a safety copy first, so a restore can
     be undone. A workout in progress stays as it is. On a phone with no room left for both, the copy that is put
     back gives up its place: it needs no second home once its content is safely the log (not when it holds a
     workout in progress: that would have no other home until it is stored).
     Returns false when it cannot be done, and then NOTHING has changed: the log in memory, the stored log and every
     copy are exactly what they were. */
  restoreSnapshot(key){
    const snap = this.getSnapshot(key); if(!snap) return false;
    const state = snap.state; if(!state) return false;
    let back = null;
    try{ back = this._hold(this._snapKeys().concat([STORE_KEY])); }catch(e){ return false; }
    const put = () => {
      const active = S.active || sanitizeActive(JSON.parse(JSON.stringify(state.active || null))) || null;
      this.loadFailed = null;
      S = this.s = normalizeState(JSON.parse(JSON.stringify(state))); S.active = active;
      this.rev++;
      return this.flush(true, true);
    };
    const done = () => { this.flushActive(); this.emit('change'); return true; };
    if(this.snapshot('before restoring a safety copy') && put()) return done();
    back();
    if(state.active) return false;
    if(this.snapshot('before restoring a safety copy', {without: snap.key}) && put()) return done();
    back();
    return false;
  },
  replace(newState, quiet){
    for(const k of this._draftKeys()){ try{ localStorage.removeItem(k); }catch(e){} }
    const st = normalizeState(newState);
    const active = sanitizeActive(st.active);
    this.loadFailed = null;
    S = this.s = st; S.active = active;
    this.rev++;
    /* the workout in progress in storage belongs to the stored log: it is only touched once the new log is stored */
    const ok = this.flush(true, quiet); if(ok) this.flushActive(quiet); this.emit('change');
    return ok;                    /* false: the log is in memory but could not be stored */
  },
  /* Drop the unreadable-data block and start using the (fresh) in-memory state. */
  resolveLoadFailure(){ this.loadFailed = null; this.rev++; this.flush(true); },
  usageBytes(){
    let total = 0;
    try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); total += (k.length + (localStorage.getItem(k) || '').length) * 2; } }catch(e){}
    return total;
  },
  async persist(){
    try{ if(navigator.storage && navigator.storage.persist){ const p = await navigator.storage.persisted(); if(!p) return await navigator.storage.persist(); return true; } }catch(e){}
    return false;
  },
  /* ---- backup / import ---- */
  exportObject(){
    const copy = deepClone(S);
    /* the envelope goes first and always wins (a log that was once imported whole may still carry an old one) */
    const env = {app:'gymlog', format:2, exportedAt: new Date().toISOString(), version: APP_VERSION};
    return Object.assign({}, env, copy, env);
  },
  /* Accepts: a v2 backup, a v1 (original Gym Log) backup {sessions:[{day, exercises}]}, or raw JSON text. */
  parseImport(text){
    let obj;
    try{ obj = typeof text === 'string' ? JSON.parse(String(text).trim().replace(/^﻿/, '')) : text; }
    catch(e){ throw new Error('Couldn’t read this backup. Make sure it’s a Gym Log backup and that nothing was cut off.'); }
    if(!obj || typeof obj !== 'object') throw new Error('This doesn’t look like a Gym Log backup.');
    const future = (list) => list.filter(s => s.date > D.today()).length;
    if(Array.isArray(obj.sessions) && obj.sessions.length && obj.sessions[0] && Array.isArray(obj.sessions[0].exercises) && !obj.format){
      const sessions = Legacy.convertSessions(obj.sessions, [], defaultState());
      const dates = sessions.map(s => s.date).sort();
      return { kind:'legacy', raw: obj, sessions, summary: { sessions: sessions.length, from: dates[0] || null, to: dates[dates.length - 1] || null, templates: 0, future: future(sessions) } };
    }
    if(Array.isArray(obj.sessions) && (obj.format === 2 || obj.v === 2 || obj.app === 'gymlog')){
      const st = normalizeState(obj);
      for(const k of ['app', 'format', 'exportedAt', 'version']) delete st[k];     /* the file's envelope is not part of the log */
      const dates = st.sessions.map(s => s.date).sort();
      return { kind:'v2', state: st, summary: { sessions: st.sessions.length, from: dates[0] || null, to: dates[dates.length - 1] || null, templates: st.templates.length, future: future(st.sessions) } };
    }
    if(Array.isArray(obj.sessions) && obj.sessions.length === 0) return { kind:'legacy', raw: obj, sessions: [], summary:{sessions:0, from:null, to:null, templates:0, future:0} };
    throw new Error('This doesn’t look like a Gym Log backup.');
  },
  /* mode: 'merge' (add what's missing, keep current settings) or 'replace'. Returns counts ({added} = workouts; a merge
     also says how many routines, body entries, goals, own exercises and exercise settings it added). Throws if a safety
     copy can't be made before Replace. opts.snapOk = the caller has already made the safety copy (or failed to). */
  applyImport(parsed, mode, opts){
    /* an instance that has not seen the stored log yet looks first: what is on this phone (a workout in progress
       too) comes before anything in a file */
    if(this._unread){
      const before = this._foundAt;
      try{ this.flush(); }catch(e){ logError(e, 'import.look'); }
      /* Replace was chosen on a screen that showed an empty app. A log that turns up now changes what "replace"
         means: stop, say so, and let the owner choose again with the log in front of them. (A Merge only adds.) */
      if(mode === 'replace' && this._foundAt !== before) throw new Error('Your log was just found on this phone (' + plural(S.sessions.length, 'workout') + '), so nothing was replaced. Have a look at it first; import again if you still want the backup instead.');
    }
    /* a backup that takes the place of the log: when the phone has no room to store it, everything is put back as it
       was (see _hold) and the owner is told, instead of a log that is on screen but not on the phone */
    const pristine = parsed.kind === 'v2' && !S.profile.onboarded && !S.sessions.length && !S.templates.length && !S.body.length;
    let back = null;
    if(mode === 'replace' || pristine){ try{ back = this._hold(this._snapKeys().concat([STORE_KEY, ACTIVE_KEY], this._draftKeys())); }catch(e){ back = null; } }
    const NOROOM = 'There is not enough room on this phone for this backup, so nothing was changed. Free some space under Backup and data (safety copies you no longer need, the preview’s data), then try again.';
    /* storage blocked altogether: the app works in memory, as everywhere else in that state; say so once */
    const blocked = () => { if(!this._warnedAt || Date.now() - this._warnedAt > 60000){ this._warnedAt = Date.now(); try{ UI.toast('This browser is blocking storage — nothing can be saved here.', {type:'err', ms:7000}); }catch(e){} } };
    const snapOk = (opts && typeof opts.snapOk === 'boolean') ? opts.snapOk : this.snapshot('before import');
    if(mode === 'replace' && !snapOk) throw new Error('Couldn’t make a safety copy first (storage may be full). Export a backup, free some space and try again.');
    this.loadFailed = null;
    if(parsed.kind === 'v2'){
      /* nothing on this phone yet (first screen, a new phone): take the backup whole, so pinned lifts and the shape
         of the forest come back as well. A workout in progress on this phone always stays. */
      if(mode === 'replace' || pristine){
        const act = S.active;
        const stored = this.replace(parsed.state, true);
        if(!stored && this.quotaHit && back){ back(); this.emit('change'); throw new Error(NOROOM); }
        if(!stored && !this.quotaHit) blocked();
        if(act){ S.active = act; this.flushActive(); }
        return {added: parsed.state.sessions.length, stored};
      }
      const inc = parsed.state; let added = 0, routines = 0, body = 0, goals = 0, own = 0, prefs = 0;
      const have = new Set(S.sessions.map(s => s.id));
      inc.sessions.forEach(s => { if(!have.has(s.id)){ S.sessions.push(s); added++; } });
      const tplIds = new Set(S.templates.map(t => t.id));
      inc.templates.forEach(t => {
        if(!tplIds.has(t.id)){ S.templates.push(t); routines++; return; }
        /* same routine on both sides: only "last used" moves forward, the routine itself stays as it is here */
        if(isNum(t.lastUsed)){ const m = S.templates.find(x => x.id === t.id); if(m && !(m.lastUsed >= t.lastUsed)) m.lastUsed = t.lastUsed; }
      });
      Object.keys(inc.customEx || {}).forEach(k => { if(!S.customEx[k]){ S.customEx[k] = inc.customEx[k]; own++; } });
      Object.keys(inc.exPrefs || {}).forEach(k => { if(!S.exPrefs[k]){ S.exPrefs[k] = inc.exPrefs[k]; prefs++; } });
      const bodyDates = new Set(S.body.map(b => b.date));
      (inc.body || []).forEach(b => { if(!bodyDates.has(b.date)){ S.body.push(b); body++; } });
      S.body.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
      const goalIds = new Set(S.goals.map(g => g.id));
      (inc.goals || []).forEach(g => { if(!goalIds.has(g.id)){ S.goals.push(g); goals++; } });
      Object.keys(inc.achievements || {}).forEach(k => { if(!S.achievements[k]) S.achievements[k] = inc.achievements[k]; });
      if(!S.pinned.length && Array.isArray(inc.pinned) && inc.pinned.length) S.pinned = inc.pinned.slice();
      if(!Object.keys(S.plan.week).length && !S.plan.order.length && inc.templates.length) S.plan = inc.plan;
      if(!S.profile.onboarded && inc.profile && inc.profile.onboarded){ S.profile = inc.profile; S.settings = inc.settings; }
      this.commit();
      return {added, routines, body, goals, own, prefs, stored: this.flush()};
    }
    /* legacy (a backup in the first version's format) */
    if(mode === 'replace'){
      /* built from copies of the profile, the settings and the notes of the log, so that the log of before stays
         exactly what it was: it is put back when the new one cannot be stored */
      const fresh = defaultState(), dup = (x) => JSON.parse(JSON.stringify(x)), act = S.active;
      fresh.profile = dup(S.profile); fresh.settings = dup(S.settings); fresh.meta = dup(S.meta);
      S = this.s = normalizeState(fresh); S.active = act;
      const res = Legacy.mergeInto(S, parsed.raw.sessions || []);
      this.rev++;
      const stored = this.flush(true, true);
      if(!stored && this.quotaHit && back){ back(); this.emit('change'); throw new Error(NOROOM); }
      if(!stored && !this.quotaHit) blocked();
      this.commit();
      return Object.assign({}, res, {stored});
    }
    const res = Legacy.mergeInto(S, parsed.raw.sessions || []);
    this.commit();
    return Object.assign({}, res, {stored: this.flush()});
  },
};
Store.saveSoon = debounce(() => Store.flush(), 250);
Store.saveActiveSoon = debounce(() => Store.flushActive(), 250);
/* never lose data when the app is backgrounded or closed (iOS ignores beforeunload) */
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden'){ Store.saveSoon.cancel(); Store.saveActiveSoon.cancel(); Store.flush(); if(S && S.active) Store.flushActive(); } });
window.addEventListener('pagehide', () => { Store.flush(); if(S && S.active) Store.flushActive(); });
/* another tab / the installed app saved data: adopt it (or merge it when we have unsaved changes) */
/* 3-way merge of keyed lists: base = what this tab last saved/loaded, local = memory, inc = the other instance's save.
   Deletions and edits from either side survive; an item changed on both sides keeps this tab's version. */
function merge3List(base, local, inc, keyOf){
  const J = (x) => JSON.stringify(x);
  const bm = new Map((base || []).map(x => [keyOf(x), J(x)]));
  const lm = new Map((local || []).map(x => [keyOf(x), x]));
  const im = new Map((inc || []).map(x => [keyOf(x), x]));
  const out = [];
  const keys = new Set([...lm.keys(), ...im.keys()]);
  for(const k of keys){
    const l = lm.get(k), i = im.get(k), bj = bm.get(k);
    if(l && i){ out.push(bj !== undefined && J(l) === bj ? i : l); continue; }
    if(l && !i){ if(bj === undefined || J(l) !== bj) out.push(l); continue; }   /* removed elsewhere unless edited here */
    if(i && !l){ if(bj === undefined || J(i) !== bj) out.push(i); continue; }   /* removed here unless edited elsewhere */
  }
  return out;
}
function merge3Obj(base, local, inc){
  const J = (x) => JSON.stringify(x);
  const out = {};
  const keys = new Set([...Object.keys(local || {}), ...Object.keys(inc || {})]);
  for(const k of keys){
    const l = local ? local[k] : undefined, i = inc ? inc[k] : undefined, b = base ? base[k] : undefined;
    if(l !== undefined && i !== undefined){ out[k] = J(l) === J(b) ? i : l; continue; }
    if(l !== undefined){ if(b === undefined || J(l) !== J(b)) out[k] = l; continue; }
    if(i !== undefined){ if(b === undefined || J(i) !== J(b)) out[k] = i; }
  }
  return out;
}
/* Take in a log that was saved by another instance, or that sat in storage unseen: adopt it when nothing here is
   unsaved (or when `adopt` says so), otherwise merge it with what is in memory. false = not a usable log.
   unread = this instance has never seen a stored log (it started on an empty first screen): then the stored log
   wins wherever both have something and what was logged here is added to it; answers given on a first screen that
   should not have been there change nothing, and a starter program picked there is only kept when it was trained
   with. Otherwise it is a 3-way merge against what this instance last saved or loaded. */
function absorbStored(text, adopt, unread){
  let incoming; try{ incoming = JSON.parse(text); }catch(err){ return false; }
  if(!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return false;
  const inc = normalizeState(incoming);
  const active = S.active;
  Store._unread = false;
  if(adopt || !Store.dirty()){
    S = Store.s = inc; S.active = active;
    Store.rev++; Store._savedRev = Store.rev;
    try{ const c = Object.assign({}, S); delete c.active; Store._lastJson = JSON.stringify(c); }catch(_){}
  } else if(unread){
    const local = S, out = Object.assign({}, inc);
    const used = new Set(local.sessions.map(x => x && x.tplId).concat(active ? [active.tplId, active.forTpl] : []).filter(Boolean));
    const add = (k, keyOf, keep) => { const have = new Set(inc[k].map(keyOf)); out[k] = inc[k].concat(local[k].filter(x => x && !have.has(keyOf(x)) && (!keep || keep(x)))); };
    add('sessions', x => x.id); add('goals', x => x.id); add('body', x => x.date);
    add('templates', x => x.id, x => !x.prog || used.has(x.id));
    out.body.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
    for(const k of ['customEx', 'exPrefs', 'achievements']) out[k] = Object.assign({}, local[k], inc[k]);
    delete out.active;
    S = Store.s = normalizeState(out); S.active = active;
    try{ const c = Object.assign({}, inc); delete c.active; Store._lastJson = JSON.stringify(c); }catch(_){}
    Store.rev++; Store.flush();
  } else {
    let base = {}; try{ base = Store._lastJson ? JSON.parse(Store._lastJson) : {}; }catch(_){ base = {}; }
    const local = S, out = {};
    const keys = new Set([...Object.keys(local), ...Object.keys(inc)]);
    keys.delete('active');
    for(const k of keys){
      if(k === 'sessions' || k === 'templates' || k === 'goals') out[k] = merge3List(base[k], local[k], inc[k], x => x.id);
      else if(k === 'body') out[k] = merge3List(base[k], local[k], inc[k], x => x.date).sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
      else if(k === 'customEx' || k === 'exPrefs' || k === 'achievements') out[k] = merge3Obj(base[k], local[k], inc[k]);
      else out[k] = JSON.stringify(local[k]) === JSON.stringify(base[k]) ? inc[k] : local[k];
    }
    S = Store.s = normalizeState(out); S.active = active;
    try{ const c = Object.assign({}, inc); delete c.active; Store._lastJson = JSON.stringify(c); }catch(_){}
    Store.rev++; Store.flush();
  }
  return true;
}
window.addEventListener('storage', (e) => {
  if(!S || Store.loadFailed) return;
  /* the in-progress workout changed in another instance */
  if(e.key === ACTIVE_KEY){
    /* the workout on screen here is not the stored one (it is held back until the stored one has a safety copy):
       what another instance does with the stored one neither ends nor replaces it. Once the stored one is gone,
       nothing is in the way any more */
    if(Store._draftHeld){
      if(S.active){
        if(!e.newValue){ Store._draftHeld = false; try{ Store.saveActiveSoon(); App.updateChrome(); }catch(_){} }
        return;
      }
      Store._draftHeld = false;        /* no workout on screen here: the stored one is taken in below like any other, or it is gone */
    }
    const ae = document.activeElement;
    const typing = !!(ae && ae.classList && ae.classList.contains('wk-in'));
    if(!e.newValue){
      if(S.active){
        S.active = null; Store._hadActive = false;
        try{ Wake.off(); }catch(_){}
        try{ if(Router.cur() && Router.cur().name === 'workout') Router.tab('home'); else App.updateChrome(); UI.toast('Workout finished on another screen'); }catch(_){}
      }
      return;
    }
    if(typing) return;
    let a = null; try{ a = sanitizeActive(JSON.parse(e.newValue)); }catch(err){ return; }
    if(!a) return;
    S.active = a; Store._hadActive = true;
    try{ if(Router.cur() && Router.cur().name === 'workout' && !Router.overlays().length) Router.refresh(); else App.updateChrome(); }catch(_){}
    return;
  }
  if(e.key !== STORE_KEY || !e.newValue) return;
  /* an instance that still sits on an empty first screen takes the log that another one has just stored as it is */
  const unread = !!Store._unread, bare = unread && Store._bare();
  if(!absorbStored(e.newValue, bare, unread)) return;
  const draft = unread ? Store._adoptDraft() : false;
  Store.emit('change');
  if(unread){ Store._foundLog(bare, draft); return; }
  try{
    const ae = document.activeElement;
    if(!Router.overlays().length && !(ae && /INPUT|TEXTAREA/.test(ae.tagName)) && Router.cur() && Router.cur().name !== 'workout') Router.refresh();
  }catch(_){}
});

/* =====================================================================
   LEGACY — migration from the original single-file Gym Log (v1)
   v1 keys: gymlog {sessions:[{id(ISO), date, day, improved, exercises:[{name, sets:[{weight,reps}]}], notes}]},
            gymlog_draft, gymlog_bonus [{date, exercises}], gymlog_variants {"DAY|Base":"Chosen"},
            gymlog_named_v1, gymlog_theme
   v1 keys are never modified or deleted — they stay as a rollback.
   ===================================================================== */
const Legacy = {
  NAME_MIGRATION: {'Bicep Curls':'Machine Bicep Curls','Bench Press':'Free Bar Bench Press','Chest Fly':'Machine Chest Fly','Seated Row':'Cable Row','Shoulder Press':'DB Shoulder Press','Lateral Raise':'DB Lateral Raise','Rear Delt Fly':'Machine Rear Delt Fly','Tricep Pushdown':'Rope Pushdown','Hammer Curls':'DB Hammer Curls','Overhead Tricep Ext':'DB Overhead Ext'},
  ALIAS: {
    'free bar bench press':'bench_bb','bench press':'bench_bb','smith machine bench press':'bench_smith',
    'rope pushdown':'pushdown_rope','tricep pushdown':'pushdown_rope','bar pushdown':'pushdown_bar','single-arm pushdown':'pushdown_single',
    'incline db press':'incline_db','free bar incline press':'incline_bb','smith machine incline press':'incline_smith',
    'db overhead ext':'oh_ext_db','overhead tricep ext':'oh_ext_db','cable overhead ext':'oh_ext_cable',
    'machine chest press':'chest_press_machine','machine chest fly':'fly_machine','chest fly':'fly_machine','cable chest fly':'fly_cable','db chest fly':'fly_db',
    'lat pulldown':'lat_pulldown','machine bicep curls':'curl_machine','bicep curls':'curl_machine','db bicep curls':'curl_db','cable bicep curls':'curl_cable',
    'cable row':'row_cable','seated row':'row_cable','machine row (chest-supported)':'row_chest_supported','machine row':'row_machine',
    'db hammer curls':'hammer_db','hammer curls':'hammer_db','cable hammer curls':'hammer_cable','face pulls':'face_pull',
    'squats':'squat_bb','seated leg curl':'leg_curl_seated','leg press':'leg_press','back extensions':'back_ext','calf raises':'calf_raise_machine','hanging leg raises':'hanging_leg_raise',
    'db shoulder press':'ohp_db','shoulder press':'ohp_db','machine shoulder press':'ohp_machine',
    'db lateral raise':'lateral_db','lateral raise':'lateral_db','cable lateral raise':'lateral_cable','machine lateral raise':'lateral_machine',
    'machine rear delt fly':'rear_delt_machine','rear delt fly':'rear_delt_machine','cable rear delt fly':'rear_delt_cable','db rear delt fly':'rear_delt_db',
    'pull-ups':'pullup','bodyweight squats':'squat_bw','push-ups':'pushup','pike push-ups':'pike_pushup','plank':'plank',
  },
  /* The original fixed split, with its targets and variant slots. */
  DAYS: {
    MONDAY:   {dow:1, name:'Chest + Triceps', color:'ember', ex:[['Free Bar Bench Press','3-4 sets x 6-8 reps',['Smith Machine Bench Press']],['Rope Pushdown','3 sets x 10-15 reps',['Bar Pushdown','Single-Arm Pushdown']],['Incline DB Press','3 sets x 8-12 reps',['Free Bar Incline Press','Smith Machine Incline Press']],['DB Overhead Ext','2-3 sets x 10-15 reps',['Cable Overhead Ext']],['Machine Chest Press','2-3 sets x 8-12 reps'],['Machine Chest Fly','3 sets x 10-15 reps',['Cable Chest Fly','DB Chest Fly']]]},
    TUESDAY:  {dow:2, name:'Back + Biceps', color:'blue', ex:[['Lat Pulldown','3 sets x 8-12 reps'],['Machine Bicep Curls','3 sets x 8-12 reps',['DB Bicep Curls','Cable Bicep Curls']],['Cable Row','3 sets x 8-12 reps',['Machine Row (chest-supported)']],['DB Hammer Curls','2-3 sets x 10-12 reps',['Cable Hammer Curls']],['Machine Row','3 sets x 8-12 reps'],['Face Pulls','3 sets x 12-15 reps']]},
    THURSDAY: {dow:4, name:'Legs + Abs', color:'lime', ex:[['Squats','3-4 sets x 6-10 reps'],['Seated Leg Curl','3 sets x 10-15 reps'],['Leg Press','3 sets x 10-12 reps'],['Back Extensions','2-3 sets x 10 reps'],['Calf Raises','3 sets x 12-20 reps'],['Hanging Leg Raises','3 sets']]},
    FRIDAY:   {dow:5, name:'Shoulders + Arms', color:'violet', ex:[['DB Shoulder Press','3 sets x 6-10 reps',['Machine Shoulder Press']],['Machine Bicep Curls','3 sets x 8-12 reps',['DB Bicep Curls','Cable Bicep Curls']],['DB Lateral Raise','3 sets x 12-15 reps',['Cable Lateral Raise','Machine Lateral Raise']],['Rope Pushdown','3 sets x 10-15 reps',['Bar Pushdown','Single-Arm Pushdown']],['Machine Rear Delt Fly','3 sets x 12-15 reps',['Cable Rear Delt Fly','DB Rear Delt Fly']],['DB Hammer Curls','2 sets x 10-12 reps',['Cable Hammer Curls']]]},
  },
  BONUS: { 0: {name:'Rest day · Pull-ups & Squats', ex:[['Pull-ups',3],['Bodyweight Squats',3]]}, 3: {name:'Rest day · Push-ups & Core', ex:[['Push-ups',3],['Pike Push-ups',2],['Plank',1]]} },
  read(key, fallback){ try{ const r = localStorage.getItem(key); return r ? JSON.parse(r) : fallback; }catch(e){ return fallback; } },
  rename(name){ return this.NAME_MIGRATION[name] || name; },
  /* old exercise name → exercise id (library alias, exact library name, or a new custom exercise) */
  resolve(name, state, typeHint){
    const n = this.rename(String(name || '').trim());
    const key = n.toLowerCase();
    if(this.ALIAS[key] && Ex.lib[this.ALIAS[key]]) return this.ALIAS[key];
    const byName = Ex.findByName(n, state);
    if(byName) return byName;
    const id = 'c_' + slug(n);
    const st = state || S;
    if(!st.customEx[id]) st.customEx[id] = {id, name: n || 'Exercise', m:'other', m2:[], eq:'other', t: typeHint || 'wr', custom:true};
    return id;
  },
  parseTarget(t){
    const out = {sets:3, lo:null, hi:null};
    let m = String(t || '').match(/(\d+)\s*-\s*(\d+)\s*sets/); if(m) out.sets = +m[2]; else { m = String(t || '').match(/(\d+)\s*sets/); if(m) out.sets = +m[1]; }
    m = String(t || '').match(/(\d+)\s*-\s*(\d+)\s*reps/); if(m){ out.lo = +m[1]; out.hi = +m[2]; }
    else { m = String(t || '').match(/x\s*(\d+)\s*reps/); if(m){ out.lo = out.hi = +m[1]; } }
    return out;
  },
  sessionFrom(old, state){
    const dayDef = this.DAYS[old.day];
    let start = Date.parse(old.id);
    if(!isFinite(start)) start = D.parse(old.date || D.today()).getTime() + 18 * 3600e3;
    const ex = (old.exercises || []).map(e => {
      const exId = this.resolve(e.name, state);
      const type = Ex.type(exId, state);
      const sets = (e.sets || []).map(s => {
        const w = parseNum(s.weight), r = parseNum(s.reps);
        if(type === 't') return {t: r || 0, k:'n'};
        return {w: w || 0, r: r || 0, k:'n'};
      }).filter(s => (s.r > 0) || (s.t > 0));
      return {exId, sets};
    }).filter(e => e.sets.length);
    return {
      id: 'l_' + (old.id || uid()), tplId: null, legacyDay: old.day || null,
      name: dayDef ? dayDef.name : (old.day ? String(old.day).charAt(0) + String(old.day).slice(1).toLowerCase() : 'Workout'),
      date: old.date || D.fromTs(start), start, end: null, dur: null,
      ex, notes: old.notes || '', rating: 0, improved: old.improved ? [String(old.improved)] : [],
    };
  },
  bonusFrom(b, state){
    const start = D.parse(b.date).getTime() + 12 * 3600e3;
    const ex = (b.exercises || []).map(e => {
      const exId = this.resolve(e.name, state, e.name === 'Plank' ? 't' : 'bw');
      const type = Ex.type(exId, state);
      return {exId, sets: (e.sets || []).map(s => type === 't' ? {t: parseNum(s.reps) || 0, k:'n'} : {w: 0, r: parseNum(s.reps) || 0, k:'n'}).filter(s => s.r > 0 || s.t > 0)};
    }).filter(e => e.sets.length);
    const dow = D.dow(b.date), bdef = this.BONUS[dow];
    return {id: 'lb_' + b.date, tplId: bdef ? 'tpl_bonus_' + dow : null, bonus: true, name: bdef ? bdef.name : 'Rest-day bonus', date: b.date, start, end: null, dur: null, ex, notes:'', rating:0, improved:[]};
  },
  convertSessions(oldSessions, bonus, state){
    const st = state || S;
    const out = [];
    (oldSessions || []).forEach(o => { try{ if(o && Array.isArray(o.exercises)) out.push(this.sessionFrom(o, st)); }catch(e){ logError(e, 'legacy.session'); } });
    (bonus || []).forEach(b => { try{ if(b && b.date) out.push(this.bonusFrom(b, st)); }catch(e){ logError(e, 'legacy.bonus'); } });
    return out.filter(s => s.ex.length);
  },
  /* Build the original 4-day split as routines (with variant choices applied) + rest-day routines. */
  buildSplit(state, variants, sessions){
    const tplByDay = {};
    const now = Date.now();
    Object.keys(this.DAYS).forEach(dayKey => {
      const d = this.DAYS[dayKey];
      const tpl = {id: 'tpl_' + dayKey.toLowerCase(), name: d.name, color: d.color, note:'', created: now, prog:'classic4', legacyDay: dayKey, ex: []};
      d.ex.forEach(([base, target, alts]) => {
        let exId = null;
        const vName = variants && variants[dayKey + '|' + this.rename(base)];
        if(vName) exId = this.resolve(vName, state);
        else if(alts && sessions){
          /* infer the variant from the most recent session of this day that used one of the options */
          const opts = [base].concat(alts).map(n => this.resolve(n, state));
          const recent = sessions.filter(s => s.legacyDay === dayKey).sort((a, b) => b.start - a.start);
          for(const s of recent){ const hit = s.ex.find(e => opts.includes(e.exId)); if(hit){ exId = hit.exId; break; } }
        }
        if(!exId) exId = this.resolve(base, state);
        const tg = this.parseTarget(target);
        tpl.ex.push({exId, sets: tg.sets, lo: tg.lo, hi: tg.hi, rest: null, note:'', link:false});
      });
      tplByDay[dayKey] = tpl;
    });
    const bonusTpls = {};
    Object.keys(this.BONUS).forEach(dow => {
      const b = this.BONUS[dow];
      bonusTpls[dow] = {id: 'tpl_bonus_' + dow, name: b.name, color:'teal', note:'Light bodyweight work on a rest day. Does not count toward your weekly target.', created: now, prog:'classic4', light:true, ex: b.ex.map(([n, sets]) => ({exId: this.resolve(n, state, n === 'Plank' ? 't' : 'bw'), sets, lo: null, hi: null, rest: 60, note:'', link:false}))};
    });
    return {tplByDay, bonusTpls};
  },
  installSplit(state, variants, sessions){
    const {tplByDay, bonusTpls} = this.buildSplit(state, variants, sessions);
    const ids = new Set(state.templates.map(t => t.id));
    Object.values(tplByDay).concat(Object.values(bonusTpls)).forEach(t => { if(!ids.has(t.id)) state.templates.push(t); });
    state.plan = {mode:'week', name:'Gym Log Classic 4-Day', order:[], week:{'0':'tpl_bonus_0', '1':'tpl_monday', '2':'tpl_tuesday', '3':'tpl_bonus_3', '4':'tpl_thursday', '5':'tpl_friday'}};
    /* link legacy sessions to their routines */
    state.sessions.forEach(s => { if(s.legacyDay && !s.tplId) s.tplId = 'tpl_' + s.legacyDay.toLowerCase(); });
  },
  /* Runs once, when no v2 data exists yet. Returns a summary or null. */
  migrateLocal(state){
    const legacy = this.read('gymlog', null);
    const bonus = this.read('gymlog_bonus', []);
    const variants = this.read('gymlog_variants', {});
    const draft = this.read('gymlog_draft', null);
    const oldSessions = (legacy && Array.isArray(legacy.sessions)) ? legacy.sessions : [];
    if(!oldSessions.length && !(Array.isArray(bonus) && bonus.length) && !(draft && draft.dayKey)) return null;
    const sessions = this.convertSessions(oldSessions, Array.isArray(bonus) ? bonus : [], state);
    state.sessions = sessions;
    this.installSplit(state, variants || {}, sessions);
    /* the original's light/dark choice is not carried over: the look follows the sun until the owner locks it in Settings */
    state.settings.weekStart = 0;          /* the original anchored weeks on Sunday */
    state.settings.units = 'kg';
    state.profile.weeklyTarget = 4;
    state.profile.onboarded = true;
    state.profile.level = 'intermediate';
    /* an unfinished v1 workout becomes the active workout */
    if(draft && draft.dayKey && Array.isArray(draft.exercises)){
      try{
        const tplId = 'tpl_' + String(draft.dayKey).toLowerCase();
        const tpl = state.templates.find(t => t.id === tplId);
        const now = Date.now();
        state.active = {
          id: uid('w_'), tplId, name: tpl ? tpl.name : 'Workout', start: now, date: draft.date || D.today(),
          editingId: draft.editSessionId ? 'l_' + draft.editSessionId : null, notes: draft.notes || '', touched: now, restEnd: null, restTotal: 0, restKey: null,
          ex: draft.exercises.map(e => {
            const exId = this.resolve(e.name, state);
            const tex = tpl ? (tpl.ex.find(x => x.exId === exId) || (tpl.ex.length === draft.exercises.length ? tpl.ex[draft.exercises.indexOf(e)] : null)) : null;
            return {key: uid('e'), exId, note:'', rest: null, lo: tex ? tex.lo : null, hi: tex ? tex.hi : null, link:false,
              sets: (e.sets || []).map(s => ({id: uid('s'), w: parseNum(s.weight), r: parseNum(s.reps), t:null, d:null, k:'n', rpe:null, done: !!s.done, at: s.done ? now : null}))};
          }),
        };
      }catch(e){ logError(e, 'legacy.draft'); }
    }
    state.meta.migrated = {from:'gymlog-v1', at: Date.now(), sessions: sessions.length};
    /* the preview only reads: it leaves no key outside its own */
    if(CHANNEL !== 'preview'){ try{ localStorage.setItem('gymlog_v1_snapshot', JSON.stringify({at: Date.now(), gymlog: legacy, bonus, variants, draft})); }catch(e){} }
    return state.meta.migrated;
  },
  /* Merge an old backup file's sessions into the given state (dedupe by id). */
  mergeInto(state, oldSessions){
    const conv = this.convertSessions(oldSessions, [], state);
    const have = new Set(state.sessions.map(s => s.id));
    let added = 0;
    conv.forEach(s => { if(!have.has(s.id)){ state.sessions.push(s); added++; } });
    if(!state.templates.some(t => t.prog === 'classic4')){
      const fresh = !state.profile.onboarded || !state.templates.length;
      this.installSplit(state, {}, state.sessions);
      state.profile.weeklyTarget = 4;
      if(fresh) state.settings.weekStart = 0;
    }
    else state.sessions.forEach(s => { if(s.legacyDay && !s.tplId) s.tplId = 'tpl_' + s.legacyDay.toLowerCase(); });
    state.profile.onboarded = true;
    return {added};
  },
};

/* =====================================================================
   EXERCISES — registry over the built-in library (EXERCISES in the data
   section) + user custom exercises (S.customEx)
   Exercise shape: {id, name, m (primary muscle), m2 [secondary], eq, t, g (movement group), cue, steps[], tips[], custom}
   Types t: 'wr' weight×reps · 'bw' bodyweight reps (+/- added kg) · 't' timed hold · 'cd' cardio distance+time
   ===================================================================== */
const Ex = {
  lib: {},
  _byName: null,
  init(){
    this.lib = {};
    (typeof EXERCISES !== 'undefined' ? EXERCISES : []).forEach(e => { if(e && e.id) this.lib[e.id] = e; });
    this._byName = null;
  },
  get(id, state){
    const st = state || S;
    return this.lib[id] || (st && st.customEx && st.customEx[id]) || {id, name: 'Unknown exercise', m:'other', m2:[], eq:'other', t:'wr', missing:true};
  },
  exists(id){ return !!(this.lib[id] || (S && S.customEx[id])); },
  name(id){ return this.get(id).name; },
  type(id, state){ return this.get(id, state).t || 'wr'; },
  all(){ return Object.values(this.lib).concat(Object.values((S && S.customEx) || {}).filter(e => !e.archived)); },
  findByName(name, state){
    const n = String(name || '').trim().toLowerCase();
    if(!n) return null;
    for(const e of Object.values(this.lib)) if(e.name.toLowerCase() === n) return e.id;
    const st = state || S;
    if(st) for(const e of Object.values(st.customEx || {})) if(e.name.toLowerCase() === n) return e.id;
    return null;
  },
  muscleName(m){ return (typeof MUSCLES !== 'undefined' && MUSCLES[m]) ? MUSCLES[m].name : (m ? m.charAt(0).toUpperCase() + m.slice(1) : 'Other'); },
  equipName(eq){ return (typeof EQUIP !== 'undefined' && EQUIP[eq]) ? EQUIP[eq].name : (eq ? eq.charAt(0).toUpperCase() + eq.slice(1) : 'Other'); },
  muscles(id){ const e = this.get(id); return [e.m].concat(e.m2 || []); },
  /* text search with simple ranking; filters: {m, eq} */
  search(q, f){
    f = f || {};
    const TYPO = {dumbell:'dumbbell', dumbel:'dumbbell', dumbells:'dumbbell', dumbbells:'dumbbell', barbel:'barbell', barbells:'barbell', db:'dumbbell', bb:'barbell', kb:'kettlebell', ohp:'overhead press', rdl:'romanian deadlift', pullup:'pull up', pullups:'pull up', pushup:'push up', pushups:'push up', chinup:'chin up', chinups:'chin up', situp:'sit up', situps:'sit up', tricep:'triceps', bicep:'biceps', delts:'delt', abs:'abs', lats:'lat', squats:'squat', lunges:'lunge', curls:'curl', rows:'row', raises:'raise', presses:'press', flys:'fly', flyes:'fly', deadlifts:'deadlift', legpress:'leg press', benchpress:'bench press'};
    const norm = (str) => String(str || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const qn = norm(q);
    const terms = qn.split(' ').filter(Boolean).flatMap(t => (TYPO[t] || t).split(' '));
    const used = Calc.useCounts();
    const words = (str) => { const w = norm(str).split(' ').filter(Boolean); const out = w.slice(); for(let i = 0; i < w.length - 1; i++) out.push(w[i] + w[i + 1]); return out; };
    const hit = (ws, t) => ws.some(w => w.startsWith(t));
    const scored = [];
    for(const e of this.all()){
      if(f.m && e.m !== f.m && !(f.secondary && (e.m2 || []).includes(f.m))) continue;
      if(f.eq && e.eq !== f.eq) continue;
      if(!terms.length){ scored.push({e, r: 0}); continue; }
      const nameW = words(e.name);
      const restW = words(this.muscleName(e.m) + ' ' + this.equipName(e.eq) + ' ' + (e.aka || ''));
      const allW = nameW.concat(restW);
      let r = null;
      if(norm(e.name).startsWith(qn) || norm(e.name).startsWith(terms.join(' '))) r = 0;
      else if(terms.every(t => hit(nameW, t))) r = 1;
      else if(String(e.aka || '').toLowerCase().split(',').map(norm).some(ph => ph === terms.join(' ') || ph.startsWith(terms.join(' ') + ' '))) r = 2;
      else if(terms.every(t => hit(allW, t))) r = 3;
      else if(terms.every(t => (norm(e.name) + ' ' + norm(e.aka)).includes(t))) r = 4;
      if(r != null) scored.push({e, r});
    }
    const strong = scored.some(x => x.r <= 3);
    return scored.filter(x => !strong || x.r <= 3).sort((a, b) => {
      if(a.r !== b.r) return a.r - b.r;
      const ua = used[a.e.id] || 0, ub = used[b.e.id] || 0;
      if(ua !== ub) return ub - ua;
      return a.e.name.localeCompare(b.e.name);
    }).map(x => x.e);
  },
  /* alternatives for "swap": same movement group first, then same primary muscle */
  similar(id){
    const e = this.get(id);
    const all = this.all().filter(x => x.id !== id);
    const same = all.filter(x => e.g && x.g === e.g);
    const mus = all.filter(x => x.m === e.m && !(e.g && x.g === e.g));
    const used = Calc.useCounts();
    const byUse = (a, b) => (used[b.id] || 0) - (used[a.id] || 0) || a.name.localeCompare(b.name);
    const kin = (x) => (x.t === e.t ? 0 : 2) + (x.eq === e.eq ? 0 : 1);
    return same.sort(byUse).concat(mus.sort((a, b) => kin(a) - kin(b) || byUse(a, b)));
  },
  addCustom(def){
    const id = def.id || ('c_' + slug(def.name) + '_' + Math.random().toString(36).slice(2, 5));
    S.customEx[id] = Object.assign({id, name:'New exercise', m:'other', m2:[], eq:'other', t:'wr', custom:true}, def, {id, custom:true});
    Store.commit();
    return id;
  },
  /* default load increment in kg for this exercise (user pref → equipment default) */
  inc(id, w){
    const pref = S.exPrefs[id];
    if(pref && isNum(pref.inc) && pref.inc > 0) return pref.inc;
    return this.incDefault(id, w);
  },
  /* equipment default increment (kg), ignoring the user's per-exercise setting.
     lb: 2.5 lb steps for light dumbbells/cables/machines (under ~20 lb = 9 kg), else 5 lb */
  incDefault(id, w){
    const eq = this.get(id).eq;
    if(S.settings.units === 'lb'){
      if(isNum(w) && w > 0 && w < 9 && (eq === 'dumbbell' || eq === 'cable' || eq === 'machine')) return 2.5 * LB;
      return (eq === 'kettlebell' ? 5 : 5) * LB;
    }
    if(eq === 'kettlebell') return 4;
    if(eq === 'band') return 0;
    if(isNum(w) && w > 0 && w <= 10 && (eq === 'dumbbell' || eq === 'cable' || eq === 'machine' || eq === 'other')) return 1;
    return 2.5;
  },
  /* what the weight number means for this equipment */
  loadHint(id){
    const e = this.get(id);
    if(e.eq === 'band') return '';
    if(e.t === 'bw') return 'added weight (− = assisted)';
    return ({barbell:'total incl. bar', ezbar:'total incl. bar', trapbar:'total incl. bar', smith:'plates loaded', dumbbell:'per dumbbell', kettlebell:'per kettlebell', machine:'stack / plates', cable:'stack weight'})[e.eq] || '';
  },
  firstTimeHint(id, lo, hi){
    const e = this.get(id);
    if(e.t === 'bw') return 'First time: do clean reps and stop 1–2 reps before failure.';
    if(e.t === 't') return 'First time: hold with good form, stop when it breaks.';
    if(e.t === 'cd') return 'First time: go at a pace you can keep talking.';
    return ({
      barbell: 'First time: start with the empty bar (' + U.fmt(S.settings.barKg || 20) + ') and add a little at a time.',
      smith: 'First time: start with just the bar and learn the path.',
      dumbbell: hi ? 'First time: pick a weight you could lift about ' + (hi + 3) + ' times, then do ' + (lo && lo !== hi ? lo + '–' + hi : hi) + '.' : 'First time: start light — every set should feel controlled.',
      machine: 'First time: start around the 2nd–3rd plate of the stack.',
      cable: 'First time: start light on the stack and feel the target muscle.',
      kettlebell: 'First time: start light and own the movement.',
    })[e.eq] || 'First time: start light and focus on form.';
  },
  prefs(id){ return S.exPrefs[id] || {}; },
  setPref(id, patch){ S.exPrefs[id] = Object.assign({}, S.exPrefs[id] || {}, patch); Store.commit(); },
  restFor(id){ const p = S.exPrefs[id]; return (p && isNum(p.rest)) ? p.rest : S.settings.restSec; },
};

/* =====================================================================
   UNITS & FORMAT — weights are always stored in kg
   ===================================================================== */
const U = {
  get u(){ return (S && S.settings.units) || 'kg'; },
  isLb(){ return this.u === 'lb'; },
  /* kg → display number (kg or lb), lightly rounded */
  toDisp(kg){ if(!isNum(kg)) return null; return this.isLb() ? round2(kg / LB) : round2(kg); },
  /* display number → kg */
  toKg(v){ const n = parseNum(v); if(n == null) return null; return this.isLb() ? n * LB : n; },
  /* "62.5" (no unit) */
  /* display rounding: lb → 1 decimal; kg → keep quarter-kg values (62.25, 1.25), otherwise 1 decimal */
  _dec(v){ if(this.isLb()) return 1; return Math.abs(v * 4 - Math.round(v * 4)) < 1e-6 ? 2 : 1; },
  num(kg){ const v = this.toDisp(kg); return v == null ? '' : F.n(v, this._dec(v)); },
  /* plain value for <input value> — no grouping separators, '.' decimal: "1000", "62.5" */
  input(kg){ const v = this.toDisp(kg); return v == null ? '' : String(v); },
  /* "62.5 kg" */
  fmt(kg, dec){ const v = this.toDisp(kg); return v == null ? '—' : F.n(v, dec == null ? this._dec(v) : dec) + ' ' + this.u; },
  label(){ return this.u; },
  distLabel(){ return this.isLb() ? 'mi' : 'km'; },
  distDisp(km){ return isNum(km) ? round2(this.isLb() ? km / 1.609344 : km) : null; },
  distToKm(v){ const n = parseNum(v); return n == null ? null : (this.isLb() ? n * 1.609344 : n); },
  lenLabel(){ return this.isLb() ? 'in' : 'cm'; },
  lenDisp(cm){ return isNum(cm) ? round2(this.isLb() ? cm / 2.54 : cm) : null; },
  lenToCm(v){ const n = parseNum(v); return n == null ? null : (this.isLb() ? n * 2.54 : n); },
  plates(){ return this.isLb() ? S.settings.platesLb : S.settings.platesKg; },
  barDisp(){ return this.toDisp(S.settings.barKg || 20); },
};
const F = {
  /* number with up to `dec` decimals, trailing zeros trimmed, locale grouping */
  /* 'en-US' on purpose: the app is in English, and a fixed locale keeps 7,544.5 the same on every phone */
  n(x, dec){ if(!isNum(x)) return '—'; const d = dec == null ? 1 : dec; return Number(x.toFixed(d)).toLocaleString('en-US', {maximumFractionDigits: d}); },
  int(x){ return isNum(x) ? Math.round(x).toLocaleString('en-US') : '—'; },
  /* compact: 12,345 → 12.3k */
  compact(x){
    if(!isNum(x)) return '—';
    const a = Math.abs(x);
    if(a >= 1e12) return F.n(x / 1e12, 1) + 'T';
    if(a >= 1e9) return F.n(x / 1e9, a >= 1e10 ? 1 : 2) + 'B';
    if(a >= 1e6) return F.n(x / 1e6, a >= 1e7 ? 1 : 2) + 'M';
    if(a >= 1e4) return F.n(x / 1e3, a >= 1e5 ? 0 : 1) + 'k';
    return F.int(x);
  },
  /* volume in display units, compact */
  vol(kg){
    if(!isNum(kg)) return '—';
    const v = U.isLb() ? kg / LB : kg;
    if(Math.abs(v) < 100000) return F.int(v) + ' ' + U.u;
    if(U.isLb()) return F.n(v / 1000, v >= 1e6 ? 0 : 0) + 'k lb';
    return F.n(v / 1000, v >= 1e6 ? 0 : 1) + ' t';
  },
  /* 3725 → "1h 2m"; 300 → "5 min"; 42 → "42 s" */
  dur(sec){
    if(!isNum(sec) || sec <= 0) return '—';
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if(h) return h + 'h ' + String(m).padStart(2, '0') + 'm';
    if(m) return m + ' min';
    return Math.round(sec) + ' s';
  },
  /* 65 → "1:05", 3725 → "1:02:05" */
  clock(sec){
    sec = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0');
  },
  /* rest durations are always m:ss ("1:30", "0:45"); 0 → 'Off' */
  rest(sec){ return !isNum(sec) || sec <= 0 ? 'Off' : F.clock(sec); },
  pct(x, dec){ return isNum(x) ? F.n(x * 100, dec == null ? 0 : dec) + '%' : '—'; },
  signed(x, dec){ if(!isNum(x)) return '—'; const s = F.n(Math.abs(x), dec == null ? 1 : dec); return (x > 0 ? '+' : x < 0 ? '−' : '±') + s; },
  /* one set as text, by exercise type: "60 kg × 8", "12 reps", "+10 kg × 8", "1:30", "5 km · 25:00" */
  set(s, type){
    if(!s) return '—';
    type = type || 'wr';
    if(type === 't') return F.clock(s.t || 0);
    if(type === 'cd'){ const parts = []; if(isNum(s.d) && s.d > 0) parts.push(F.n(U.distDisp(s.d), 2) + ' ' + U.distLabel()); if(isNum(s.t) && s.t > 0) parts.push(F.clock(s.t)); return parts.join(' · ') || '—'; }
    if(type === 'bw'){ const w = s.w || 0; return (w ? (w > 0 ? '+' : '−') + U.num(Math.abs(w)) + ' ' + U.u + ' × ' : '') + (s.r || 0) + (w ? '' : ' reps'); }
    return U.num(s.w || 0) + ' ' + U.u + ' × ' + (s.r || 0);
  },
  sets(sets, type){ return (sets || []).map(s => F.set(s, type)).join(', '); },
  /* compact list: "60×8, 60×8, 57.5×9" */
  setsShort(sets, type){
    type = type || 'wr';
    return (sets || []).map(s => {
      if(type === 't') return F.clock(s.t || 0);
      if(type === 'cd') return F.set(s, type);
      if(type === 'bw') return (s.w ? (s.w > 0 ? '+' : '−') + U.num(Math.abs(s.w)) + '×' : '') + (s.r || 0);
      return U.num(s.w || 0) + '×' + (s.r || 0);
    }).join(', ');
  },
};

/* =====================================================================
   CALC — training math. Weights in kg. Warm-up sets (k:'w') never count
   toward PRs, e1RM, progression or muscle volume.
   ===================================================================== */
const Calc = {
  e1rm(w, r){ if(!isNum(w) || !isNum(r) || r <= 0 || w <= 0) return 0; if(r === 1) return w; return w * (1 + Math.min(r, 30) / 30); },
  /* weight for a target rep count from an e1RM (inverse Epley) */
  weightFor(e1rm, reps){ if(!e1rm || !reps) return 0; return reps === 1 ? e1rm : e1rm / (1 + reps / 30); },
  isWork(s){ return s && s.k !== 'w'; },
  valid(s, type){
    if(!s) return false;
    if(type === 't') return isNum(s.t) && s.t > 0;
    if(type === 'cd') return (isNum(s.d) && s.d > 0) || (isNum(s.t) && s.t > 0);
    return isNum(s.r) && s.r > 0;
  },
  /* comparable score of one set for "best set" decisions */
  score(s, type){
    if(!s) return 0;
    if(type === 't') return s.t || 0;
    if(type === 'cd') return (s.d || 0) * 1000 + (s.t || 0) / 1000;
    if(type === 'bw') return (s.r || 0) * (1 + Math.max(-0.9, (s.w || 0) / 100));
    return Calc.e1rm(s.w, s.r) || (s.r || 0) / 1000;
  },
  best(sets, type){ let b = null, bs = -Infinity; for(const s of (sets || [])){ if(!Calc.isWork(s) || !Calc.valid(s, type)) continue; const sc = Calc.score(s, type); if(sc > bs){ bs = sc; b = s; } } return b; },
  setVol(s, type){ if(type === 'wr' || (type === 'bw' && s.w > 0)) return Math.max(0, (s.w || 0) * (s.r || 0)); return 0; },
  exVol(e){ const t = Ex.type(e.exId); return sum(e.sets, s => Calc.setVol(s, t)); },
  sessionDur(s){ if(isNum(s.dur) && s.dur > 0) return s.dur; if(isNum(s.end) && isNum(s.start) && s.end > s.start) return Math.round((s.end - s.start) / 1000); return null; },
  _ssCache: new Map(), _ssRev: -1,
  sstats(s){
    if(this._ssRev !== Store.rev){ this._ssCache = new Map(); this._ssRev = Store.rev; }
    const hit = this._ssCache.get(s);
    if(hit) return hit;
    const r = this._sstats(s);
    this._ssCache.set(s, r);
    return r;
  },
  _sstats(s){
    let vol = 0, sets = 0, reps = 0;
    for(const e of s.ex){ const t = Ex.type(e.exId); for(const st of e.sets){ if(!Calc.isWork(st)) continue; sets++; reps += st.r || 0; vol += Calc.setVol(st, t); } }
    return {vol, sets, reps, exCount: s.ex.length, dur: Calc.sessionDur(s), prs: new Set((Calc.prMap().bySession[s.id] || []).map(r => r.exId)).size};
  },
  /* -------- cached index over sessions (rebuilt when Store.rev changes) -------- */
  _rev: -1, _sorted: [], _byEx: new Map(), _use: {}, _pr: null,
  _build(){
    if(this._rev === Store.rev) return;
    this._rev = Store.rev;
    this._sorted = S.sessions.slice().sort((a, b) => (a.start || 0) - (b.start || 0));
    this._byEx = new Map(); this._use = {}; this._pr = null;
    for(const s of this._sorted){
      for(const e of s.ex){
        if(!this._byEx.has(e.exId)) this._byEx.set(e.exId, []);
        this._byEx.get(e.exId).push({s, e});
        this._use[e.exId] = (this._use[e.exId] || 0) + 1;
      }
    }
  },
  sessions(){ this._build(); return this._sorted; },              /* oldest → newest */
  sessionsDesc(){ return this.sessions().slice().reverse(); },
  exHistory(exId){ this._build(); return this._byEx.get(exId) || []; },  /* [{s, e}] oldest → newest */
  useCounts(){ this._build(); return this._use; },
  usedExIds(){ this._build(); return Array.from(this._byEx.keys()); },
  getSession(id){ return S.sessions.find(s => s.id === id) || null; },
  /* most recent performance strictly before `before` (ms), skipping session `exclude` */
  last(exId, before, exclude){
    const h = this.exHistory(exId);
    for(let i = h.length - 1; i >= 0; i--){
      const {s, e} = h[i];
      if(exclude && s.id === exclude) continue;
      if(isNum(before) && s.start >= before) continue;
      if(e.sets.some(x => Calc.isWork(x))) return {s, e, sets: e.sets, date: s.date};
    }
    return null;
  },
  /* the last two performances (for trend + stall detection) */
  lastN(exId, n, before, exclude){
    const out = [], h = this.exHistory(exId);
    for(let i = h.length - 1; i >= 0 && out.length < n; i--){
      const {s, e} = h[i];
      if(exclude && s.id === exclude) continue;
      if(isNum(before) && s.start >= before) continue;
      if(e.sets.some(x => Calc.isWork(x))) out.push({s, e, sets: e.sets, date: s.date});
    }
    return out;
  },
  /* all-time bests before a moment (for live PR detection while logging) */
  bests(exId, before, exclude){
    const t = Ex.type(exId);
    const b = {has:false, e1rm:0, w:null, r:0, t:0, d:0, vol:0};
    for(const {s, e} of this.exHistory(exId)){
      if(exclude && s.id === exclude) continue;
      if(isNum(before) && s.start >= before) continue;
      for(const x of e.sets){
        if(!Calc.isWork(x) || !Calc.valid(x, t)) continue;
        b.has = true;
        if(t === 'wr' || t === 'bw'){ b.e1rm = Math.max(b.e1rm, Calc.e1rm(x.w, x.r)); if(x.w != null && (b.w == null || x.w > b.w)) b.w = x.w; b.r = Math.max(b.r, x.r || 0); b.vol = Math.max(b.vol, Calc.setVol(x, t)); }
        if(t === 't') b.t = Math.max(b.t, x.t || 0);
        if(t === 'cd'){ b.d = Math.max(b.d, x.d || 0); b.t = Math.max(b.t, x.t || 0); }
      }
    }
    return b;
  },
  /* Which PR kinds a set would set versus `b` (from Calc.bests). Never on first-ever data. */
  setPRs(set, type, b){
    if(!b || !b.has || !set || !Calc.isWork(set) || !Calc.valid(set, type)) return [];
    const out = [];
    if(type === 'wr'){
      if(Calc.e1rm(set.w, set.r) > b.e1rm + 1e-6) out.push('e1rm');
      if(isNum(set.w) && b.w != null && set.w > b.w + 1e-6) out.push('weight');
    } else if(type === 'bw'){
      if(set.r > b.r) out.push('reps');
      if(set.w > 0 && (b.w == null || set.w > b.w + 1e-6)) out.push('weight');
    } else if(type === 't'){ if(set.t > b.t) out.push('time'); }
    else if(type === 'cd'){ if(set.d > b.d + 1e-6) out.push('distance'); }
    return out;
  },
  /* PRs for every session, computed chronologically. Cached per Store.rev. */
  prMap(){
    this._build();
    if(this._pr) return this._pr;
    const running = {}, bySession = {}, byEx = {}, feed = [];
    for(const s of this._sorted){
      const seen = new Set();
      for(const e of s.ex){
        const t = Ex.type(e.exId);
        const b = running[e.exId] || {has:false, e1rm:0, w:null, r:0, t:0, d:0, vol:0};
        const kinds = new Set();
        let bestVal = {};
        for(const x of e.sets){
          if(!Calc.isWork(x) || !Calc.valid(x, t)) continue;
          Calc.setPRs(x, t, b).forEach(k => { kinds.add(k); });
          if(t === 'wr' || t === 'bw'){ const v = Calc.e1rm(x.w, x.r); if(!bestVal.e1rm || v > bestVal.e1rm.v) bestVal.e1rm = {v, set:x}; if(x.w != null && (!bestVal.weight || x.w > bestVal.weight.v)) bestVal.weight = {v:x.w, set:x}; if(!bestVal.reps || x.r > bestVal.reps.v) bestVal.reps = {v:x.r, set:x}; }
          if(t === 't' && (!bestVal.time || x.t > bestVal.time.v)) bestVal.time = {v:x.t, set:x};
          if(t === 'cd' && (!bestVal.distance || x.d > bestVal.distance.v)) bestVal.distance = {v:x.d, set:x};
        }
        /* update running bests after the whole exercise (sets within one session do not PR each other) */
        for(const x of e.sets){
          if(!Calc.isWork(x) || !Calc.valid(x, t)) continue;
          b.has = true;
          if(t === 'wr' || t === 'bw'){ b.e1rm = Math.max(b.e1rm, Calc.e1rm(x.w, x.r)); if(x.w != null && (b.w == null || x.w > b.w)) b.w = x.w; b.r = Math.max(b.r, x.r || 0); }
          if(t === 't') b.t = Math.max(b.t, x.t || 0);
          if(t === 'cd'){ b.d = Math.max(b.d, x.d || 0); b.t = Math.max(b.t, x.t || 0); }
        }
        running[e.exId] = b;
        kinds.forEach(k => {
          const key = e.exId + '|' + k;
          if(seen.has(key)) return; seen.add(key);
          const bv = bestVal[k] || bestVal.e1rm;
          const rec = {sid: s.id, exId: e.exId, kind: k, v: bv ? bv.v : 0, set: bv ? bv.set : null, date: s.date, start: s.start};
          (bySession[s.id] = bySession[s.id] || []).push(rec);
          (byEx[e.exId] = byEx[e.exId] || []).push(rec);
          feed.push(rec);
        });
      }
    }
    feed.reverse();
    const count = new Set(feed.map(r => r.sid + '|' + r.exId)).size;
    this._pr = {bySession, byEx, feed, running, count};
    return this._pr;
  },
  /* all-time records for one exercise */
  records(exId){
    const t = Ex.type(exId);
    const r = {type: t, sessions: 0, sets: 0, reps: 0, vol: 0, first: null, last: null, e1rm: null, weight: null, reps1: null, setVol: null, time: null, distance: null, repMax: {}};
    for(const {s, e} of this.exHistory(exId)){
      let counted = false;
      for(const x of e.sets){
        if(!Calc.isWork(x) || !Calc.valid(x, t)) continue;
        counted = true; r.sets++; r.reps += x.r || 0; r.vol += Calc.setVol(x, t);
        const at = {date: s.date, sid: s.id, set: x};
        if(t === 'wr' || t === 'bw'){
          const v = Calc.e1rm(x.w, x.r);
          if(v > 0 && (!r.e1rm || v > r.e1rm.v)) r.e1rm = Object.assign({v}, at);
          if(isNum(x.w) && (!r.weight || x.w > r.weight.v)) r.weight = Object.assign({v: x.w}, at);
          if(!r.reps1 || x.r > r.reps1.v) r.reps1 = Object.assign({v: x.r}, at);
          const sv = Calc.setVol(x, t);
          if(sv > 0 && (!r.setVol || sv > r.setVol.v)) r.setVol = Object.assign({v: sv}, at);
          if(x.r >= 1 && x.r <= 15 && isNum(x.w)){ const cur = r.repMax[x.r]; if(!cur || x.w > cur.v) r.repMax[x.r] = Object.assign({v: x.w}, at); }
        }
        if(t === 't' && (!r.time || x.t > r.time.v)) r.time = Object.assign({v: x.t}, at);
        if(t === 'cd' && (!r.distance || x.d > r.distance.v)) r.distance = Object.assign({v: x.d}, at);
      }
      if(counted){ r.sessions++; if(!r.first) r.first = s.date; r.last = s.date; }
    }
    return r;
  },
  /* per-session series for charts: [{x: start, date, sid, e1rm, maxW, vol, reps, best, t, d}] */
  series(exId){
    const t = Ex.type(exId);
    return this.exHistory(exId).map(({s, e}) => {
      const work = e.sets.filter(x => Calc.isWork(x) && Calc.valid(x, t));
      if(!work.length) return null;
      const best = Calc.best(work, t);
      return {
        x: s.start, date: s.date, sid: s.id,
        e1rm: Math.max(0, ...work.map(x => Calc.e1rm(x.w, x.r))),
        maxW: Math.max(...work.map(x => x.w || 0)),
        vol: sum(work, x => Calc.setVol(x, t)),
        reps: Math.max(...work.map(x => x.r || 0)),
        totalReps: sum(work, x => x.r || 0),
        t: Math.max(...work.map(x => x.t || 0)),
        d: Math.max(...work.map(x => x.d || 0)),
        best, sets: work.length,
      };
    }).filter(Boolean);
  },
  /* -------- progression (double progression, port of the original + guardrails) --------
     Returns null (no history) or {w, r, t, d, kind, msg}
     kinds: 'up' add weight · 'reps' add a rep · 'hold' repeat · 'deload' −10% · 'back' welcome back −10% */
  suggest(exId, lo, hi, before, exclude){
    const t = Ex.type(exId);
    const hist = this.lastN(exId, 2, before, exclude);
    if(!hist.length) return null;
    const last = hist[0];
    const work = last.sets.filter(x => Calc.isWork(x) && Calc.valid(x, t));
    if(!work.length) return null;
    const top = Calc.best(work, t);
    const daysOff = D.diff(D.today(), last.date);
    if(t === 't') return {t: (top.t || 0) + 5, kind:'reps', msg:'Hold 5 s longer'};
    if(t === 'cd') return {d: top.d, t: top.t, kind:'hold', msg:'Match last time'};
    if(t === 'bw'){
      if(daysOff >= 14) return {w: top.w || 0, r: Math.max(1, Math.round((top.r || 1) * 0.85)), kind:'back', msg:'Welcome back — ease in'};
      if(hi && top.r >= hi && top.w >= 0) return {w: top.w || 0, r: (top.r || 0) + 1, kind:'reps', msg:'Top of the range — add a rep or add weight'};
      return {w: top.w || 0, r: (top.r || 0) + 1, kind:'reps', msg:'Beat last time by a rep'};
    }
    const inc = Ex.inc(exId, top.w);
    /* round a kg value to a loadable step in the user's unit */
    const step = (kg) => { const incU = U.isLb() ? inc / LB : inc; const v = U.isLb() ? kg / LB : kg; const g = incU > 0 ? incU : 1; let r = Math.floor(v / g + 1e-9) * g; const topU = U.isLb() ? top.w / LB : top.w; if(r >= topU - 1e-9) r = topU - g; r = Math.max(0, r); return U.isLb() ? r * LB : r; };
    if(daysOff >= 14 && top.w > 0) return {w: step(top.w * 0.9), r: lo || top.r, kind:'back', msg:'Welcome back — eased off ~10%'};
    const reachedTop = S.settings.progression === 'all' ? (hi && work.every(x => x.r >= hi)) : (hi && top.r >= hi);
    /* round to the finest practical step (0.25 kg / 0.5 lb) — never snap to the increment grid */
    const fine = (kg) => U.isLb() ? roundTo(kg / LB, 0.5) * LB : roundTo(kg, 0.25);
    if(hi && reachedTop) return {w: fine(top.w + inc), r: lo || top.r, kind:'up', msg:'You hit the top of the range — add weight'};
    if(lo && top.r < lo){
      const prev = hist[1];
      const prevTop = prev ? Calc.best(prev.sets.filter(x => Calc.isWork(x)), t) : null;
      if(prevTop && prevTop.r < lo && Math.abs((prevTop.w || 0) - (top.w || 0)) < 0.01) return {w: step(top.w * 0.9), r: lo, kind:'deload', msg:'Missed the range twice — deload ~10% and rebuild'};
      return {w: top.w, r: lo, kind:'hold', msg:'Stay at this weight and reach ' + lo + ' reps'};
    }
    if(S.settings.progression === 'all' && hi){
      const weakest = work.reduce((m, x) => (x.r < m.r ? x : m), work[0]);
      return {w: top.w, r: Math.min((weakest.r || 0) + 1, hi), kind:'reps', msg:'Same weight — build every set up to ' + hi + ' reps'};
    }
    return {w: top.w, r: hi ? Math.min((top.r || 0) + 1, hi) : (top.r || 0) + 1, kind:'reps', msg:'Same weight, one more rep'};
  },
  /* trend of best e1RM/score between the last two performances: {dir:'up'|'down'|'flat', pct} */
  trend(exId, before, exclude){
    const t = Ex.type(exId);
    const h = this.lastN(exId, 2, before, exclude);
    if(h.length < 2) return null;
    const a = Calc.score(Calc.best(h[0].sets, t), t), b = Calc.score(Calc.best(h[1].sets, t), t);
    if(!b) return null;
    const pct = (a - b) / b;
    return {dir: pct > 0.004 ? 'up' : pct < -0.004 ? 'down' : 'flat', pct};
  },
  /* -------- weeks, streaks, frequency -------- */
  counts(s){ return !s.bonus || S.settings.bonusCounts; },
  weekCounts(){
    const ck = Store.rev + '|' + S.settings.weekStart + '|' + S.settings.bonusCounts;
    if(this._wcKey === ck) return this._wc;
    const m = {};
    for(const s of this.sessions()){ if(!this.counts(s)) continue; const k = D.weekStart(s.date); m[k] = (m[k] || 0) + 1; }
    this._wcKey = ck; this._wc = m;
    return m;
  },
  /* the day the user started (earliest of first workout / profile creation), never after today */
  startKey(){
    const t = D.today();
    if(this._skRev === Store.rev && this._skDay === t) return this._sk;
    const ss = this.sessions();
    let k = ss.length ? ss[0].date : null;
    const c = [S.profile && S.profile.createdAt, S.meta && S.meta.created].find(x => isNum(x) && x > 0);
    if(c){ const ck = D.fromTs(c); if(!k || ck < k) k = ck; }
    this._sk = (!k || k > t) ? t : k; this._skRev = Store.rev; this._skDay = t;
    return this._sk;
  },
  /* this week's goal: the weekly target, pro-rated for the week the user started → {target, goal, n, left, hit, first, start} */
  weekGoal(){
    const st = this.streak();
    const ws = D.weekStart(D.today()), we = D.add(ws, 6);
    const sk = this.startKey();
    const first = sk > ws;
    const goal = this.goalFor(ws, st.target);
    const n = st.thisWeek;
    return {target: st.target, goal, n, left: Math.max(0, goal - n), hit: n >= goal, first, start: sk, streak: st};
  },
  /* streak = consecutive weeks that hit the weekly target. The current week never breaks it. */
  /* goal for a given week: the weekly target, pro-rated for the week the user started */
  goalFor(weekKey, target){
    const sk = this.startKey();
    if(D.weekStart(sk) !== weekKey || sk <= weekKey) return target;
    const we = D.add(weekKey, 6);
    const planned = Plan.mode() === 'week' ? Plan.week(weekKey).filter(d => d.key >= sk && d.tpl && !d.tpl.light).length : 0;
    const prorated = Math.max(1, Math.round(target * (D.diff(we, sk) + 1) / 7));
    return clamp(planned || prorated, 1, target);
  },
  streak(){
    const target = Math.max(1, Math.round(Number(S.profile.weeklyTarget)) || 1);
    const wc = this.weekCounts();
    const hit = (wk) => (wc[wk] || 0) >= this.goalFor(wk, target);
    const thisWeek = D.weekStart(D.today());
    let cur = 0, k = thisWeek;
    if(hit(k)) cur++;
    k = D.add(k, -7);
    while(hit(k)){ cur++; k = D.add(k, -7); }
    let best = 0, run = 0;
    const keys = Object.keys(wc).sort();
    if(keys.length){
      let w = keys[0];
      while(w <= thisWeek){ if(hit(w)){ run++; best = Math.max(best, run); } else if(w !== thisWeek) run = 0; w = D.add(w, 7); }
    }
    return {current: cur, best: Math.max(best, cur), thisWeek: wc[thisWeek] || 0, target};
  },
  /* last n weeks (oldest → newest): [{start, end, count, vol, sets, dur, label}] */
  weekSeries(n){
    const out = [];
    const ws0 = D.weekStart(D.today());
    const map = {};
    for(let i = n - 1; i >= 0; i--){ const st = D.add(ws0, -7 * i); map[st] = {start: st, end: D.add(st, 6), count:0, vol:0, sets:0, dur:0, label: D.short(st)}; out.push(map[st]); }
    for(const s of this.sessions()){
      const w = map[D.weekStart(s.date)]; if(!w) continue;
      const st = this.sstats(s);
      if(this.counts(s)) w.count++;
      w.vol += st.vol; w.sets += st.sets; w.dur += st.dur || 0;
    }
    return out;
  },
  /* working sets per muscle between two date keys (inclusive). primary = 1, secondary = 0.5 */
  muscleSets(fromKey, toKey){
    const m = {};
    for(const s of this.sessions()){
      if(s.date < fromKey || s.date > toKey) continue;
      for(const e of s.ex){
        const ex = Ex.get(e.exId), t = ex.t || 'wr';
        const n = e.sets.filter(x => Calc.isWork(x) && Calc.valid(x, t)).length;
        if(!n) continue;
        m[ex.m] = (m[ex.m] || 0) + n;
        (ex.m2 || []).forEach(mm => { m[mm] = (m[mm] || 0) + n * 0.5; });
      }
    }
    return m;
  },
  totals(){
    if(this._totRev === Store.rev && this._tot) return this._tot;
    this._totRev = Store.rev; this._tot = this._totals();
    return this._tot;
  },
  _totals(){
    let vol = 0, sets = 0, reps = 0, dur = 0, durN = 0;
    const ss = this.sessions();
    for(const s of ss){ const st = this.sstats(s); vol += st.vol; sets += st.sets; reps += st.reps; if(st.dur){ dur += st.dur; durN++; } }
    return {sessions: ss.length, vol, sets, reps, dur, avgDur: durN ? dur / durN : null, first: ss.length ? ss[0].date : null, prs: this.prCount()};
  },
  /* THE number of PRs shown anywhere: exercises that set at least one record in a session (all-time, or since a date key) */
  prCount(sinceKey){ const f = this.prMap().feed; return new Set(f.filter(r => !sinceKey || r.date >= sinceKey).map(r => r.sid + '|' + r.exId)).size; },
  /* bodyweight change over the last `days`: latest entry vs the entry closest to (latest − days) → {from, to, delta, fromDate, toDate} | null */
  bodyChange(days){
    const b = (S.body || []).filter(x => x && isNum(x.w) && x.w > 0 && typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date)).slice().sort((a, c) => a.date < c.date ? -1 : 1);
    if(b.length < 2) return null;
    const last = b[b.length - 1], target = D.add(last.date, -days);
    let best = null, bd = Infinity;
    for(const x of b){ if(x === last) continue; const d = Math.abs(D.diff(x.date, target)); if(d < bd){ bd = d; best = x; } }
    if(!best || D.diff(last.date, best.date) < Math.max(3, days * 0.4)) return null;
    return {from: best.w, to: last.w, delta: last.w - best.w, fromDate: best.date, toDate: last.date};
  },
  /* sessions on a date */
  onDate(key){ return this.sessions().filter(s => s.date === key); },
};

/* =====================================================================
   ROUTINES (templates) & PLAN
   Template: {id, name, color, note, ex:[{exId, sets, lo, hi, rest, note, link, w}], light, prog, created, lastUsed}
   Plan: {mode:'week'|'rotation', week:{'0'..'6': tplId}, order:[tplId], name}
   ===================================================================== */
/* keys are stored in routines (do not rename); the values are forest-toned: maple, stream, spruce, heather, rosehip, fern, sun, stone, lake, blossom */
const TPL_COLORS = {ember:'#d9743a', blue:'#4a86b8', teal:'#2f9a88', violet:'#8c78c8', rose:'#cf5a6c', lime:'#7fae3c', gold:'#d9a53a', slate:'#7b877f', cyan:'#3fa3b8', pink:'#d680a8'};
const Tpl = {
  get(id){ return S.templates.find(t => t.id === id) || null; },
  all(){ return S.templates.filter(t => !t.archived); },
  color(t){ return TPL_COLORS[(t && t.color) || 'slate'] || TPL_COLORS.slate; },
  create(name, ex, extra){
    const t = Object.assign({id: uid('tpl_'), name: name || 'New routine', color: Object.keys(TPL_COLORS)[S.templates.length % 8], note:'', ex: ex || [], created: Date.now()}, extra || {});
    S.templates.push(t); Store.commit(); return t;
  },
  remove(id){
    S.templates = S.templates.filter(t => t.id !== id);
    Object.keys(S.plan.week).forEach(d => { if(S.plan.week[d] === id) delete S.plan.week[d]; });
    S.plan.order = S.plan.order.filter(x => x !== id);
    Store.commit();
  },
  duplicate(id){
    const t = this.get(id); if(!t) return null;
    const c = deepClone(t); c.id = uid('tpl_'); c.name = t.name + ' (copy)'; c.created = Date.now(); delete c.legacyDay; delete c.lastUsed;
    S.templates.splice(S.templates.indexOf(t) + 1, 0, c); Store.commit(); return c;
  },
  setCount(t){ return sum(t.ex, e => e.sets || 0); },
  /* rough duration estimate in minutes: 40 s per set + rest between sets */
  /* Seconds a list of routine rows takes: getting set up for each exercise, the sets, the rests between them; the first
     two heavy bar lifts of a gym session also get a warm-up. The one formula for routines and for the workout builder. */
  HEAVY_G: ['press_h', 'press_incline', 'press_decline', 'press_v', 'squat'], HEAVY_EQ: ['barbell', 'smith', 'trapbar'],
  estSec(rows, place){
    let sec = 0, mains = 0;
    (rows || []).forEach(r => {
      const e = r && Ex.get(r.exId); if(!e) return;
      const n = r.sets || 3, rest = isNum(r.rest) ? r.rest : Ex.restFor(r.exId);
      const main = place !== 'home' && e.t !== 't' && this.HEAVY_EQ.includes(e.eq) && (this.HEAVY_G.includes(e.g) || /^deadlift/.test(e.id || '')) && ++mains <= 2;
      sec += (place === 'home' ? 75 : 120) + (main ? 120 : 0) + n * (e.t === 't' ? 55 : 45) + Math.max(0, n - 1) * rest;
    });
    return sec;
  },
  estMin(t){ return Math.max(5, Math.round(this.estSec(t.ex, t.place) / 300) * 5); },
  muscles(t, n){
    const m = {};
    t.ex.forEach(e => { const x = Ex.get(e.exId); if(x.missing) return; m[x.m] = (m[x.m] || 0) + (e.sets || 3); });
    return Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, n || 3).map(k => Ex.muscleName(k));
  },
  summary(t){ return plural(t.ex.length, 'exercise') + ' · ~' + this.estMin(t) + ' min'; },
  lastDone(id){ const ss = Calc.sessions(); for(let i = ss.length - 1; i >= 0; i--) if(ss[i].tplId === id) return ss[i]; return null; },
  /* Add a preset program (from PROGRAMS): creates its routines and (optionally) makes it the plan. */
  addProgram(progId, makePlan){
    const p = (typeof PROGRAMS !== 'undefined' ? PROGRAMS : []).find(x => x.id === progId);
    if(!p) return [];
    if(progId === 'classic4'){
      const prevPlan = S.plan;
      Legacy.installSplit(S, {}, S.sessions);
      if(!makePlan) S.plan = prevPlan; else S.profile.weeklyTarget = p.perWeek || 4;
      Store.commit();
      return S.templates.filter(t => t.prog === 'classic4').map(t => t.id);
    }
    const ids = [];
    const now = Date.now();
    p.days.forEach((d, i) => {
      const t = {id: uid('tpl_'), name: d.name, color: d.color || Object.keys(TPL_COLORS)[i % 8], note: d.note || '', created: now + i, prog: p.id,
        ex: d.ex.map(row => ({exId: row[0], sets: row[1] || 3, lo: row[2] == null ? null : row[2], hi: row[3] == null ? (row[2] == null ? null : row[2]) : row[3], rest: row[4] == null ? null : row[4], note: row[5] || '', link: false}))
          .filter(x => Ex.exists(x.exId))};
      S.templates.push(t); ids.push(t.id);
    });
    if(makePlan){
      S.plan = {mode: p.mode || 'week', name: p.name, week: {}, order: []};
      if((p.mode || 'week') === 'week' && Array.isArray(p.schedule)) p.schedule.forEach((dow, i) => { if(ids[i]) S.plan.week[String(dow)] = ids[i]; });
      else S.plan.order = ids.slice();
      if(p.perWeek) S.profile.weeklyTarget = p.perWeek;
    }
    Store.commit();
    return ids;
  },
};
const Plan = {
  mode(){ return S.plan.mode === 'rotation' ? 'rotation' : 'week'; },
  tplForDow(dow){ const id = S.plan.week[String(dow)]; const t = id ? Tpl.get(id) : null; return t; },
  /* This week, day by day: [{key, dow, tpl, sessions, isToday, isPast}] */
  week(refKey){
    const start = D.weekStart(refKey || D.today());
    const today = D.today();
    const out = [];
    for(let i = 0; i < 7; i++){
      const key = D.add(start, i), dow = D.dow(key);
      out.push({key, dow, tpl: this.mode() === 'week' ? this.tplForDow(dow) : null, sessions: Calc.onDate(key), isToday: key === today, isPast: key < today});
    }
    return out;
  },
  doneThisWeek(){
    const start = D.weekStart(D.today()), end = D.add(start, 6);
    const ids = new Set();
    Calc.sessions().forEach(s => { if(s.date >= start && s.date <= end && s.tplId) ids.add(s.tplId); });
    return ids;
  },
  /* What should the user do next?
     → {tpl, reason:'today'|'next'|'rotation'|'weekDone'|'none'|'light', light: tpl|null, doneToday: bool} */
  upNext(){
    const today = D.today();
    const doneToday = Calc.onDate(today).filter(s => !s.bonus).length > 0;
    const todayDow = D.dow(today);
    const lightToday = (() => { const t = this.tplForDow(todayDow); return t && t.light ? t : null; })();
    if(this.mode() === 'rotation'){
      const order = S.plan.order.map(id => Tpl.get(id)).filter(Boolean);
      if(!order.length) return {tpl: null, reason:'none', light: lightToday, doneToday};
      const ids = order.map(t => t.id);
      const ss = Calc.sessions();
      let lastIdx = -1;
      for(let i = ss.length - 1; i >= 0; i--){ const k = ids.indexOf(ss[i].tplId); if(k >= 0){ lastIdx = k; break; } }
      return {tpl: order[(lastIdx + 1) % order.length], reason:'rotation', light: lightToday, doneToday};
    }
    const week = this.week();
    const done = this.doneThisWeek();
    const scheduled = week.filter(d => d.tpl && !d.tpl.light);
    if(!scheduled.length) return {tpl: null, reason:'none', light: lightToday, doneToday};
    const planIds = new Set(scheduled.map(d => d.tpl.id));
    if(!Calc.sessions().some(s => planIds.has(s.tplId))){
      /* brand-new plan: start with day 1 of the program, whatever weekday it is */
      const first = scheduled.slice().sort((a, b) => (a.tpl.created || 0) - (b.tpl.created || 0))[0];
      return {tpl: first.tpl, reason:'start', light: null, doneToday, day: first};
    }
    const pending = scheduled.filter(d => !done.has(d.tpl.id));
    const todayEntry = pending.find(d => d.isToday);
    if(todayEntry) return {tpl: todayEntry.tpl, reason:'today', light: null, doneToday, day: todayEntry};
    if(!pending.length) return {tpl: null, reason:'weekDone', light: lightToday, doneToday};
    const sk = Calc.startKey();
    const firstPending = pending.find(d => d.key >= sk) || null;
    if(!firstPending) return {tpl: null, reason:'weekDone', light: lightToday, doneToday};
    return {tpl: firstPending.tpl, reason: firstPending.isPast ? 'missed' : 'next', light: lightToday, doneToday, day: firstPending};
  },
};

/* =====================================================================
   NAVIGATION — routes + overlays share ONE history stack so the Android
   back button / iOS swipe-back close sheets and pop screens correctly.
   Router.register(name, {tab, full, render(params) → html, mount(root, params), unmount()})
   ===================================================================== */
const TAB_ROOTS = {home:'home', history:'history', train:'train', progress:'progress', profile:'profile'};
const TAB_SHOWN = {home:'home', train:'train', progress:'progress', history:'progress', profile:'home'};   /* which of the 3 tab buttons lights up */
/* faces of a tab, shown as one strip under the large title (UI.hub). Every tab must be a key of TAB_ROOTS. */
const HUBS = { progress: [
  {k:'overview', l:'Overview', tab:'progress', seg:'overview'},
  {k:'records', l:'Lifts', tab:'progress', seg:'records'},
  {k:'body', l:'Body', tab:'progress', seg:'body'},
  {k:'history', l:'Log', tab:'history'},
] };
/* A face that is its own tab root (Progress › Log) is remembered here, so the tab button brings the owner back
   to it, the way the screen itself remembers Lifts and Body. In memory only, like those. */
const hubLast = {};
const Router = {
  defs: {},
  entries: [],      /* [{k:'r', name, params, scroll} | {k:'o', ov}] — source of truth */
  bdepth: 0,        /* browser history depth we believe we're at */
  _skip: 0,         /* programmatic history moves whose popstate should be ignored */
  _waiting: false,
  _queue: [],
  mounted: null,
  register(name, def){ this.defs[name] = def; },
  init(rootName){
    this.entries = [{k:'r', name: rootName, params:{}, scroll:0}];
    this.bdepth = 0;
    /* we restore scroll ourselves; the browser's restoration would fire after our render on history.go() */
    try{ if('scrollRestoration' in history) history.scrollRestoration = 'manual'; }catch(e){}
    window.addEventListener('popstate', (e) => this._onPop(e));
    const st = history.state;
    if(st && st.gl && st.d > 0){
      /* reloaded deep in our own history: step back to the base entry first */
      this._waiting = true; this._skip++;
      try{ history.go(-st.d); }catch(e){ this._waiting = false; this._skip = 0; }
      this._wt = setTimeout(() => { if(this._waiting){ this._waiting = false; this._skip = 0; this._flush(); } }, 600);
    } else {
      try{ history.replaceState({gl: 1, d: 0}, ''); }catch(e){}
    }
  },
  routes(){ return this.entries.filter(x => x.k === 'r'); },
  cur(){ const r = this.routes(); return r[r.length - 1]; },
  overlays(){ return this.entries.filter(x => x.k === 'o').map(x => x.ov); },
  /* serialized browser-history operations */
  _hist(fn){ if(this._waiting) this._queue.push(fn); else fn(); },
  _flush(){ while(!this._waiting && this._queue.length){ const fn = this._queue.shift(); try{ fn(); }catch(e){ logError(e, 'hist'); } } },
  _push(){ this._hist(() => { this.bdepth++; try{ history.pushState({gl: 1, d: this.bdepth}, ''); }catch(e){} }); },
  _go(n){ /* n < 0 */
    if(!n) return;
    this._hist(() => {
      this._waiting = true; this._skip++; this.bdepth += n;
      try{ history.go(n); }catch(e){ this._waiting = false; this._skip--; }
      clearTimeout(this._wt); this._wt = setTimeout(() => { if(this._waiting){ this._waiting = false; this._skip = 0; this._flush(); } }, 600);
    });
  },
  _onPop(e){
    if(this._skip > 0){ this._skip--; this._waiting = false; clearTimeout(this._wt); this._flush(); return; }
    const d = (e.state && typeof e.state.d === 'number') ? e.state.d : 0;
    let n = this.bdepth - d;
    this.bdepth = d;
    if(n < 0) return; /* forward navigation or stale entries from a previous page load: ignore */
    let routeChanged = false;
    while(n-- > 0 && this.entries.length > 1){
      const top = this.entries.pop();
      if(top.k === 'o'){ try{ top.ov._teardown(); }catch(err){ logError(err, 'ov.teardown'); } }
      else routeChanged = true;
    }
    if(routeChanged) this.render('back');
  },
  /* navigate to a route (closes any open overlays first) */
  go(name, params, opts){
    opts = opts || {};
    if(!this.defs[name]){ UI.toast('Coming soon'); return; }
    this._closeOverlaysSilently();
    const cur = this.cur(); if(cur) cur.scroll = window.scrollY;
    if(opts.replace && this.entries.length > 1){ this.entries[this.entries.length - 1] = {k:'r', name, params: params || {}, scroll: 0}; this.render('fade'); return; }
    this.entries.push({k:'r', name, params: params || {}, scroll: 0});
    this._push();
    this.render(opts.anim || 'forward');
  },
  /* replace the current route without adding history */
  replace(name, params){
    this._closeOverlaysSilently();
    this.entries[this.entries.length - 1] = {k:'r', name, params: params || {}, scroll: 0};
    this.render('fade');
  },
  back(){
    if(this.entries.length > 1){ this._go(-1); this._popLocal(1); }
    else if(this.cur().name !== 'home') this.tab('home');
  },
  /* pop n entries locally (the matching browser history.go(-n) is issued by the caller) */
  _popLocal(n){
    let routeChanged = false;
    while(n-- > 0 && this.entries.length > 1){
      const top = this.entries.pop();
      if(top.k === 'o'){ try{ top.ov._teardown(); }catch(e){} }
      else routeChanged = true;
    }
    if(routeChanged) this.render('back');
  },
  _closeOverlaysSilently(){
    let n = 0;
    while(this.entries.length > 1 && this.entries[this.entries.length - 1].k === 'o'){
      const top = this.entries.pop(); n++;
      try{ top.ov._teardown(); }catch(e){}
    }
    if(n) this._go(-n);
  },
  /* switch tab: resets the stack to the tab root */
  tab(t, params){
    const root = TAB_ROOTS[t] || 'home';
    for(const a in HUBS){ if(HUBS[a].some(f => f.tab === t)) hubLast[a] = t !== a ? t : null; }
    this.entries.slice(1).forEach(x => { if(x.k === 'o'){ try{ x.ov._teardown(); }catch(e){} } });
    const curDepth = this.entries.length - 1;
    const cur = this.cur();
    const sameRoot = !params && cur && cur.name === root && curDepth === (root === 'home' ? 0 : 1) && this.routes().length === curDepth + 1;
    const home = (this.entries[0] && this.entries[0].name === 'home') ? this.entries[0] : {k:'r', name:'home', params:{}, scroll:0};
    if(root === 'home') home.scroll = 0;
    this.entries = root === 'home' ? [home] : [home, {k:'r', name: root, params: params || {}, scroll: 0}];
    const newDepth = this.entries.length - 1;
    if(curDepth > newDepth) this._go(newDepth - curDepth);
    else if(curDepth < newDepth) this._push();
    if(sameRoot){ window.scrollTo({top: 0, behavior: 'smooth'}); return; }
    this.render('fade');
  },
  /* open an overlay entry (used by UI.sheet / dialogs) */
  _pushOverlay(ov){ this.entries.push({k:'o', ov}); this._push(); },
  /* overlay closed from the UI: remove it (and anything above it) and step history back */
  _closeOverlay(ov){
    const idx = this.entries.findIndex(x => x.k === 'o' && x.ov === ov);
    if(idx < 0){ ov._teardown(); return; }
    const n = this.entries.length - idx;
    for(let i = this.entries.length - 1; i >= idx; i--){ const x = this.entries[i]; if(x.k === 'o'){ try{ x.ov._teardown(); }catch(e){} } }
    this.entries.length = idx;
    this._go(-n);
  },
  refresh(){ this.render('none'); },
  render(dir){
    const r = this.cur();
    const def = this.defs[r.name] || this.defs.home || {tab:'home', render: () => UI.largeTitle(APP_NAME) + UI.empty({icon:'dumbbell', title:'Loading…', text:'This screen is not available.'})};
    const view = document.getElementById('view');
    if(this.mounted && this.mounted.def.unmount){ try{ this.mounted.def.unmount(); }catch(e){ logError(e, 'unmount'); } }
    const keepScroll = dir === 'none' ? window.scrollY : (dir === 'back' ? (r.scroll || 0) : 0);
    let html;
    try{ html = def.render(r.params || {}); }
    catch(e){
      logError(e, 'render:' + r.name);
      html = UI.hdr({title:'Something went wrong', back: true}) + UI.empty({icon:'warn', title:'This screen failed to load', text:'Your data is safe. Try again, or go back to the Forest.', cta:{label:'Back to the Forest', act:'nav:tab', data:{tab:'home'}}});
    }
    view.innerHTML = html;
    view.classList.remove('screen-enter', 'screen-back', 'screen-fade');
    if(dir === 'forward' || dir === 'back' || dir === 'fade'){ void view.offsetWidth; view.classList.add(dir === 'forward' ? 'screen-enter' : dir === 'back' ? 'screen-back' : 'screen-fade'); }
    document.body.classList.toggle('no-tabbar', !!def.full);
    document.body.dataset.route = r.name;
    const tab = TAB_SHOWN[def.tab] || null;
    $$('#tabbar .tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    this.mounted = {name: r.name, def};
    if(dir !== 'none') this._navAt = performance.now();
    if(def.mount){ try{ def.mount(view, r.params || {}); }catch(e){ logError(e, 'mount:' + r.name); } }
    window.scrollTo(0, keepScroll);
    App.updateChrome();
  },
};

/* =====================================================================
   ACTIONS — event delegation. Modules register handlers:
   Act.on({'wk:addSet': (el, ev) => …}); markup: <button data-act="wk:addSet" data-i="2">
   data-input="…" fires on input events, data-change="…" on change events.
   ===================================================================== */
const Act = {
  h: {},
  on(map){ Object.assign(this.h, map); },
  run(name, el, ev){
    const fn = this.h[name];
    if(!fn){ console.warn('No action handler:', name); return; }
    try{ const r = fn(el, ev); if(r && typeof r.catch === 'function') r.catch(e => { logError(e, 'act:' + name); UI.toast('Something went wrong', {type:'err'}); }); }
    catch(e){ logError(e, 'act:' + name); UI.toast('Something went wrong', {type:'err'}); }
  },
};
document.addEventListener('click', (ev) => {
  let el = ev.target.closest('[data-act]');
  if(!el && ev.target.closest && ev.target.closest('.hm-grid')){
    /* heatmap cells are small: snap a tap to the nearest tappable cell within 14px */
    let best = null, bd = 14;
    ev.target.closest('.hm-grid').querySelectorAll('.hm-c[data-act]').forEach(c => { const r = c.getBoundingClientRect(); const d = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2)); if(d < bd){ bd = d; best = c; } });
    el = best;
  }
  if(!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  const ovEl = el.closest('[data-ov]');
  const since = ovEl ? (performance.now() - (+ovEl.dataset.openedAt || 0)) : (performance.now() - (Router._navAt || 0));
  if(since < 280 && !el.closest('.tabbar')){ ev.preventDefault(); return; }
  if(el.tagName === 'A' && !el.getAttribute('href')) ev.preventDefault();
  Act.run(el.dataset.act, el, ev);
});
document.addEventListener('input', (ev) => { const el = ev.target.closest('[data-input]'); if(el) Act.run(el.dataset.input, el, ev); });
document.addEventListener('change', (ev) => { const el = ev.target.closest('[data-change]'); if(el) Act.run(el.dataset.change, el, ev); });
/* Enter key on inputs with data-enter */
document.addEventListener('keydown', (ev) => {
  if(ev.key !== 'Enter') return;
  const el = ev.target.closest('[data-enter]');
  if(el){ ev.preventDefault(); Act.run(el.dataset.enter, el, ev); }
});
Act.on({
  'nav:back': () => Router.back(),
  'nav:tab': (el) => { const t = el.dataset.tab; Router.tab((el.closest('#tabbar') && hubLast[t]) || t); },
  'nav:hub': (el) => { const f = (HUBS[el.dataset.area] || []).find(x => x.k === el.dataset.k); if(f){ haptic(6); Router.tab(f.tab, f.seg ? {seg: f.seg} : null); } },
  'nav:go': (el) => { let p = {}; if(el.dataset.p){ try{ p = JSON.parse(el.dataset.p); }catch(e){} } if(el.dataset.id) p.id = el.dataset.id; Router.go(el.dataset.to, p); },
  'ui:close': (el) => { const ov = UI._ovFor(el); if(ov) ov.close(); },
  'ui:noop': () => {},
  'ex:open': (el) => ExUI.open(el.dataset.id),
});

/* =====================================================================
   UI — overlays (sheet, dialog, choose, prompt), toast, celebrate, and
   HTML component builders (all return strings).
   ===================================================================== */
const UI = {
  _ovs: new Set(),
  _ovFor(el){ const host = el.closest('[data-ov]'); if(!host) return null; for(const ov of this._ovs) if(ov.id === host.dataset.ov) return ov; return null; },
  _backdrop(onTap){
    const b = document.createElement('div'); b.className = 'ov-backdrop';
    const t0 = performance.now();
    b.addEventListener('click', (e) => { if(performance.now() - t0 < 320) return; onTap(e); });
    document.getElementById('overlay-root').appendChild(b);
    requestAnimationFrame(() => b.classList.add('show'));
    return b;
  },
  /* Bottom sheet.
     opts: {title, body (html), footer (html), full, cls, onOpen(el, sheet), onClose(), dismissible=true, hideClose}
     returns {id, el, body, set(html), setTitle(t), setFooter(html), close()} */
  sheet(opts){
    opts = opts || {};
    const id = uid('ov');
    const ov = {id, closed:false, kind:'sheet'};
    const dismiss = () => { if(opts.dismissible === false) return; ov.close(); };
    const backdrop = this._backdrop(dismiss);
    const el = document.createElement('div');
    el.className = 'sheet' + (opts.full ? ' full' : '') + (opts.cls ? ' ' + opts.cls : '');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.dataset.ov = id; el.dataset.openedAt = performance.now();
    el.innerHTML = `<div class="sheet-grab"></div>
      ${opts.title != null ? `<div class="sheet-hd"><h3>${esc(opts.title)}</h3>${opts.headerRight || ''}${opts.hideClose ? '' : `<button class="icon-btn sm filled" data-act="ui:close" aria-label="Close">${ic('x')}</button>`}</div>` : ''}
      <div class="sheet-body">${opts.body || ''}</div>
      ${opts.footer ? `<div class="sheet-ft">${opts.footer}</div>` : ''}`;
    document.getElementById('overlay-root').appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
    ov.el = el; ov.body = el.querySelector('.sheet-body');
    ov.set = (html) => { ov.body.innerHTML = html; };
    ov.setTitle = (t) => { const h = el.querySelector('.sheet-hd h3'); if(h) h.textContent = t; };
    ov.setFooter = (html) => { let f = el.querySelector('.sheet-ft'); if(!f){ f = document.createElement('div'); f.className = 'sheet-ft'; el.appendChild(f); } f.innerHTML = html; f.style.display = html ? '' : 'none'; };
    ov._teardown = () => {
      if(ov.closed) return; ov.closed = true; this._ovs.delete(ov);
      el.classList.remove('show'); backdrop.classList.remove('show');
      setTimeout(() => { el.remove(); backdrop.remove(); }, 360);
      if(opts.onClose){ try{ opts.onClose(); }catch(e){ logError(e, 'sheet.onClose'); } }
    };
    ov.close = () => { if(!ov.closed) Router._closeOverlay(ov); };
    this._ovs.add(ov);
    Router._pushOverlay(ov);
    this._dragToClose(el, dismiss);
    if(opts.onOpen){ try{ opts.onOpen(el, ov); }catch(e){ logError(e, 'sheet.onOpen'); } }
    return ov;
  },
  _dragToClose(el, dismiss){
    let y0 = null, dy = 0;
    const handles = el.querySelectorAll('.sheet-grab, .sheet-hd');
    handles.forEach(h => {
      h.addEventListener('touchstart', (e) => { if(e.target.closest('button')) return; y0 = e.touches[0].clientY; dy = 0; el.style.transition = 'none'; }, {passive:true});
      h.addEventListener('touchmove', (e) => { if(y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); el.style.transform = `translateY(${dy}px)`; }, {passive:true});
      h.addEventListener('touchend', () => { if(y0 == null) return; el.style.transition = ''; el.style.transform = ''; if(dy > 110) dismiss(); y0 = null; });
    });
  },
  /* Centered dialog. resolve(value) closes it. Returns a Promise. */
  _dialog(build){
    return new Promise((resolve) => {
      const id = uid('ov');
      const ov = {id, closed:false, kind:'dialog'};
      let result;
      const backdrop = this._backdrop(() => { result = undefined; ov.close(); });
      const el = document.createElement('div');
      el.className = 'dialog'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.dataset.ov = id; el.dataset.openedAt = performance.now();
      const done = (v) => { result = v; ov.close(); };
      el.innerHTML = build.html;
      document.getElementById('overlay-root').appendChild(el);
      requestAnimationFrame(() => el.classList.add('show'));
      ov.el = el;
      ov._teardown = () => {
        if(ov.closed) return; ov.closed = true; this._ovs.delete(ov);
        el.classList.remove('show'); backdrop.classList.remove('show');
        setTimeout(() => { el.remove(); backdrop.remove(); }, 260);
        resolve(result);
      };
      ov.close = () => { if(!ov.closed) Router._closeOverlay(ov); };
      this._ovs.add(ov);
      Router._pushOverlay(ov);
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-dv]'); if(b && performance.now() - (+el.dataset.openedAt) < 280) return; if(b){ e.stopPropagation(); done(build.value ? build.value(b.dataset.dv, el) : b.dataset.dv); } });
      if(build.onOpen) build.onOpen(el, done);
    });
  },
  /* await UI.confirm({title, msg, ok:'Delete', cancel:'Cancel', danger:true, icon}) → true/false */
  confirm(o){
    o = o || {};
    const icon = o.icon || (o.danger ? 'trash' : 'info');
    return this._dialog({html: `
      <div class="d-icon${o.danger ? ' danger' : ''}">${ic(icon)}</div>
      <h3>${esc(o.title || 'Are you sure?')}</h3>
      ${o.msg ? `<p>${esc(o.msg)}</p>` : '<div style="height:12px"></div>'}
      <div class="btn-col">
        <button class="btn block ${o.danger ? 'danger' : 'primary'}" data-dv="1">${esc(o.ok || 'OK')}</button>
        <button class="btn block ghost" data-dv="0">${esc(o.cancel || 'Cancel')}</button>
      </div>`}).then(v => v === '1');
  },
  alert(o){
    o = o || {};
    return this._dialog({html: `
      <div class="d-icon">${ic(o.icon || 'info')}</div>
      <h3>${esc(o.title || '')}</h3>${o.msg ? `<p>${esc(o.msg)}</p>` : ''}
      <button class="btn block primary" data-dv="1">${esc(o.ok || 'OK')}</button>`}).then(() => true);
  },
  /* await UI.prompt({title, msg, value, placeholder, ok, inputmode, type, maxlength}) → string | null */
  prompt(o){
    o = o || {};
    return this._dialog({
      html: `<h3>${esc(o.title || '')}</h3>${o.msg ? `<p>${esc(o.msg)}</p>` : '<div style="height:10px"></div>'}
        <input class="input" id="dlg-input" type="${esc(o.type || 'text')}" ${o.inputmode ? `inputmode="${esc(o.inputmode)}"` : ''} value="${esc(o.value == null ? '' : o.value)}" placeholder="${esc(o.placeholder || '')}" ${o.maxlength ? `maxlength="${o.maxlength}"` : ''} autocomplete="off" enterkeyhint="done">
        <div class="btn-col"><button class="btn block ${o.danger ? 'danger' : 'primary'}" data-dv="ok">${esc(o.ok || 'Save')}</button><button class="btn block ghost" data-dv="cancel">Cancel</button></div>`,
      value: (v, el) => v === 'ok' ? el.querySelector('#dlg-input').value : null,
      onOpen: (el, done) => {
        const inp = el.querySelector('#dlg-input');
        setTimeout(() => { inp.focus(); try{ inp.select(); }catch(e){} }, 60);
        inp.addEventListener('keydown', (e) => { if(e.key === 'Enter'){ e.preventDefault(); done(inp.value); } });
      },
    }).then(v => (v === undefined ? null : v));
  },
  /* Action sheet: await UI.choose({title, options:[{value, label, sub, icon, danger}], value}) → value | undefined */
  choose(o){
    o = o || {};
    return new Promise((resolve) => {
      let picked;
      const body = `<div class="choice-list">${(o.options || []).map((op, i) => `
        <button class="choice${op.value === o.value ? ' on' : ''}${op.danger ? ' danger' : ''}" data-ci="${i}">
          ${op.iconHtml ? `<span class="c-icon">${op.iconHtml}</span>` : op.icon ? `<span class="c-icon">${ic(op.icon)}</span>` : ''}
          <span class="grow"><span class="c-title" style="display:block">${esc(op.label)}</span>${op.sub ? `<span class="c-sub" style="display:block">${esc(op.sub)}</span>` : ''}</span>
          ${op.value === o.value ? `<span class="c-check">${ic('check', 20)}</span>` : ''}
        </button>`).join('')}</div>${o.footnote ? `<p class="xsmall faint mt-3">${esc(o.footnote)}</p>` : ''}`;
      const sh = this.sheet({title: o.title || 'Choose', body, onClose: () => resolve(picked),
        onOpen: (el) => el.addEventListener('click', (e) => { const b = e.target.closest('[data-ci]'); if(!b || performance.now() - (+el.dataset.openedAt) < 280) return; picked = o.options[+b.dataset.ci].value; sh.close(); })});
    });
  },
  /* Toast. UI.toast('Saved', {type:'ok'|'err', action:{label, fn}, ms}) */
  toast(msg, o){
    o = o || {};
    const wrap = document.getElementById('toast-wrap'); if(!wrap) return;
    while(wrap.children.length > 2) wrap.firstChild.remove();
    const t = document.createElement('div');
    t.className = 'toast' + (o.type ? ' ' + o.type : '');
    t.innerHTML = `${o.type === 'ok' ? ic('check') : o.type === 'err' ? ic('warn') : ''}<span>${esc(msg)}</span>${o.action ? `<button class="t-act">${esc(o.action.label)}</button>` : ''}`;
    const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 260); };
    if(o.action) t.querySelector('.t-act').addEventListener('click', () => { kill(); try{ o.action.fn(); }catch(e){ logError(e, 'toast.action'); } });
    wrap.appendChild(t);
    setTimeout(kill, o.ms || (o.action ? 5000 : 2200));
  },
  /* Celebration card (+ confetti). await UI.celebrate({title, msg, icon:'trophy', btn:'Nice!'}) */
  celebrate(o){
    o = o || {};
    return new Promise((resolve) => {
      if(o.confetti !== false) this.confetti();
      Fx.beep('success');
      haptic([20, 40, 30]);
      const id = uid('ov');
      const ov = {id, closed:false, kind:'celebrate'};
      const backdrop = this._backdrop(() => ov.close());
      const wrap = document.createElement('div');
      wrap.className = 'celebrate'; wrap.dataset.ov = id; wrap.dataset.openedAt = performance.now();
      wrap.innerHTML = `<div class="cb-card" role="alertdialog" aria-modal="true"><div class="cb-icon">${ic(o.icon || 'trophy')}</div><h3>${esc(o.title || 'Nice work!')}</h3>${o.msg ? `<p>${esc(o.msg)}</p>` : ''}<button class="btn primary block">${esc(o.btn || 'Awesome')}</button></div>`;
      document.getElementById('overlay-root').appendChild(wrap);
      ov.el = wrap;
      ov._teardown = () => { if(ov.closed) return; ov.closed = true; this._ovs.delete(ov); wrap.remove(); backdrop.classList.remove('show'); setTimeout(() => backdrop.remove(), 300); resolve(); };
      ov.close = () => { if(!ov.closed) Router._closeOverlay(ov); };
      this._ovs.add(ov);
      Router._pushOverlay(ov);
      wrap.querySelector('button').addEventListener('click', () => { if(performance.now() - (+wrap.dataset.openedAt) < 280) return; ov.close(); });
    });
  },
  confetti(){
    if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = document.createElement('canvas'); c.className = 'confetti';
    document.body.appendChild(c);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    const ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
    const cs = getComputedStyle(document.documentElement);
    const colors = [cs.getPropertyValue('--accent').trim() || '#ff5a36', '#f5c451', '#34d399', '#60a5fa', '#f472b6', '#ffffff'];
    const parts = Array.from({length: 140}, () => ({x: innerWidth / 2 + (Math.random() - .5) * 80, y: innerHeight * .35, vx: (Math.random() - .5) * 13, vy: -Math.random() * 13 - 4, s: 4 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: colors[(Math.random() * colors.length) | 0], life: 0}));
    let f = 0;
    const tick = () => {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach(p => { p.vy += .32; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - f / 140); ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
      if(++f < 150) requestAnimationFrame(tick); else c.remove();
    };
    requestAnimationFrame(tick);
  },

  /* ---------------- component builders (return HTML strings) ---------------- */
  /* sticky top bar. {title, sub, back:true | 'act-name', actions: html, center} */
  hdr(o){
    o = o || {};
    const back = o.back ? `<button class="icon-btn" data-act="${typeof o.back === 'string' ? esc(o.back) : 'nav:back'}" aria-label="Back">${ic('back')}</button>` : '';
    return `<header class="hdr">${back}<div class="grow" style="min-width:0${o.center ? ';text-align:center' : ''}"><div class="hdr-title">${esc(o.title || '')}</div>${o.sub ? `<div class="hdr-sub ellipsis">${esc(o.sub)}</div>` : ''}</div><div class="hdr-actions">${o.actions || ''}</div></header>`;
  },
  /* large title for tab roots */
  largeTitle(title, sub, right){
    return `<div class="hdr" style="min-height:calc(var(--safe-top) + 10px);padding-top:calc(var(--safe-top) + 4px);padding-bottom:0"></div>
      <div class="large-title"><div style="min-width:0">${sub ? `<div class="lt-sub">${esc(sub)}</div>` : ''}<h1>${esc(title)}</h1></div>${right ? `<div class="row-flex">${right}</div>` : ''}</div>`;
  },
  /* Faces of one tab ("Progress": Overview | Lifts | Body | Log), listed in HUBS. One strip, shown by every
     face right under its large title. A face is a tab root (+ optional seg), so switching never grows the
     back stack. localAct: the action a screen uses to swap its own faces in place (gets data-v = seg). */
  hub(area, cur, localAct){
    const faces = HUBS[area] || [];
    if(faces.length < 2) return '';
    const here = (Router.cur() || {}).name;
    return `<div class="seg hub" role="tablist">${faces.map(f => {
      const on = f.k === cur;
      const how = (localAct && f.seg && f.tab === here) ? `data-act="${esc(localAct)}" data-v="${esc(f.seg)}"` : `data-act="nav:hub" data-area="${esc(area)}" data-k="${esc(f.k)}"`;
      return `<button role="tab" aria-selected="${on}" class="${on ? 'on' : ''}" ${how}>${esc(f.l)}</button>`;
    }).join('')}</div>`;
  },
  /* list row. {icon, iconCls, iconStyle, title, sub, right, chev, act, data, cls, html} */
  row(o){
    const tag = o.act ? 'button' : 'div';
    return `<${tag} class="lrow${o.cls ? ' ' + o.cls : ''}"${o.act ? ` data-act="${esc(o.act)}"` : ''}${attrs(o.data)}>
      ${o.icon ? `<span class="lr-icon${o.iconCls ? ' ' + o.iconCls : ''}"${o.iconStyle ? ` style="${o.iconStyle}"` : ''}>${o.icon.startsWith('<') ? o.icon : ic(o.icon)}</span>` : ''}
      <span class="lr-main"><span class="lr-title" style="display:block">${o.titleHtml || esc(o.title || '')}</span>${o.sub || o.subHtml ? `<span class="lr-sub" style="display:block">${o.subHtml || esc(o.sub)}</span>` : ''}</span>
      ${o.right != null || o.chev ? `<span class="lr-right">${o.right || ''}${o.chev ? ic('chev-r', 18, 'lr-chev') : ''}</span>` : ''}
    </${tag}>`;
  },
  empty(o){
    o = o || {};
    const cta = o.cta ? `<button class="btn ${o.cta.cls || 'primary'}" data-act="${esc(o.cta.act)}"${attrs(o.cta.data)}>${o.cta.icon ? ic(o.cta.icon) : ''}${esc(o.cta.label)}</button>` : '';
    return `<div class="empty"><div class="e-icon">${ic(o.icon || 'sparkle')}</div><h3>${esc(o.title || '')}</h3>${o.text ? `<p>${esc(o.text)}</p>` : ''}${cta}</div>`;
  },
  /* segmented control: buttons carry data-act=act data-v=value (+extra data) */
  seg(act, options, value, data){
    return `<div class="seg" role="tablist">${options.map(o => `<button role="tab" class="${String(o.v) === String(value) ? 'on' : ''}" data-act="${esc(act)}" data-v="${esc(o.v)}"${attrs(data)}>${esc(o.l)}</button>`).join('')}</div>`;
  },
  /* iOS-style switch; fires data-change=act with el.checked */
  switch(act, checked, data){
    return `<label class="switch"><input type="checkbox" data-change="${esc(act)}"${attrs(data)} ${checked ? 'checked' : ''}><span class="knob"></span></label>`;
  },
  chips(act, options, value, data){
    return `<div class="chips">${options.map(o => `<button class="chip${String(o.v) === String(value) ? ' on' : ''}" data-act="${esc(act)}" data-v="${esc(o.v)}"${attrs(data)}>${o.icon ? ic(o.icon) : ''}${esc(o.l)}</button>`).join('')}</div>`;
  },
  /* progress ring: value 0..1 */
  ring(value, o){
    o = o || {};
    const size = o.size || 64, sw = o.stroke || 7, r = (size - sw) / 2, c = 2 * Math.PI * r;
    const v = clamp(isNum(value) ? value : 0, 0, 1);
    return `<span class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${sw}"/><circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - v)).toFixed(2)}"${o.color ? ` style="stroke:${o.color}"` : ''}/></svg><span class="ring-label">${o.label || ''}</span></span>`;
  },
  bar(value, cls){ return `<div class="bar${cls ? ' ' + cls : ''}"><i style="width:${(clamp(value || 0, 0, 1) * 100).toFixed(1)}%"></i></div>`; },
  stat(o){ return `<div class="stat"><div class="s-label">${o.icon ? ic(o.icon) : ''}${esc(o.label)}</div><div class="s-value">${o.valueHtml || esc(o.value)}${o.unit ? `<small>${esc(o.unit)}</small>` : ''}</div>${o.sub || o.subHtml ? `<div class="s-sub">${o.subHtml || esc(o.sub)}</div>` : ''}</div>`; },
  tag(text, cls, icon){ return `<span class="tag${cls ? ' ' + cls : ''}">${icon ? ic(icon) : ''}${esc(text)}</span>`; },
  prBadge(label, stamp){ return `<span class="pr-badge${stamp ? ' stamp' : ''}">${ic('star')}${esc(label || 'PR')}</span>`; },
  /* trend chip from Calc.trend */
  trend(tr){
    if(!tr) return '';
    if(Math.round(Math.abs(tr.pct) * 100) === 0) tr = {dir:'flat', pct:0};
    if(tr.dir === 'up') return `<span class="delta-up nowrap">${ic('trend-up', 13)} +${F.n(tr.pct * 100, 0)}%</span>`.replace('<svg', '<svg style="display:inline;vertical-align:-2px"');
    if(tr.dir === 'down') return `<span class="delta-down nowrap">${ic('trend-down', 13)} ${F.n(tr.pct * 100, 0)}%</span>`.replace('<svg', '<svg style="display:inline;vertical-align:-2px"');
    return `<span class="delta-flat nowrap">${ic('trend-flat', 13)} flat</span>`.replace('<svg', '<svg style="display:inline;vertical-align:-2px"');
  },
  field(label, inner, hint){ return `<div class="field">${label ? `<label>${esc(label)}</label>` : ''}${inner}${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>`; },
  sectionHd(title, linkLabel, act, data){ return `<div class="section-hd"><h2>${esc(title)}</h2>${linkLabel && act ? `<button class="link-btn" data-act="${esc(act)}"${attrs(data)}>${esc(linkLabel)}</button>` : ''}</div>`; },
};

/* =====================================================================
   CHARTS — dependency-free SVG. Tooltips are automatic for any element
   with class "chart" and a data-pts attribute.
   ===================================================================== */
const Chart = {
  _ticks(min, max, n){
    if(min === max){ const d = Math.abs(min) * 0.1 || 1; min -= d; max += d; }
    const span = max - min, raw = span / Math.max(1, n);
    const mag = Math.pow(10, Math.floor(Math.log10(raw))), norm = raw / mag;
    const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const ticks = []; for(let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(+v.toFixed(10));
    return {lo, hi, ticks};
  },
  /* pts: [{x, y, tip}] sorted by x. opts: {h, yFmt, xFmt, goal:{y,label}, color, area, dots, zero, w} */
  line(pts, o){
    o = o || {};
    pts = (pts || []).filter(p => isNum(p.x) && isNum(p.y));
    if(!pts.length) return `<div class="chart-empty">${esc(o.empty || 'No data yet')}</div>`;
    const W = o.w || 340, H = o.h || 170, L = 38, R = 10, T = 12, B = 22;
    const ys = pts.map(p => p.y).concat(o.goal && isNum(o.goal.y) ? [o.goal.y] : []);
    let ymin = Math.min(...ys), ymax = Math.max(...ys);
    if(o.zero) ymin = Math.min(0, ymin);
    const pad = (ymax - ymin) * 0.12 || Math.abs(ymax) * 0.1 || 1;
    const tk = this._ticks(o.zero ? ymin : ymin - pad, ymax + pad * 0.6, 3);
    const xmin = pts[0].x, xmax = pts[pts.length - 1].x;
    const sx = (x) => xmax === xmin ? L + (W - L - R) / 2 : L + (x - xmin) / (xmax - xmin) * (W - L - R);
    const sy = (y) => T + (1 - (y - tk.lo) / (tk.hi - tk.lo || 1)) * (H - T - B);
    const yFmt = o.yFmt || (v => F.compact(v));
    const gid = uid('g');
    const color = o.color || 'var(--accent)';
    let path = '';
    pts.forEach((p, i) => { path += (i ? 'L' : 'M') + sx(p.x).toFixed(1) + ' ' + sy(p.y).toFixed(1); });
    const area = (o.area !== false && pts.length > 1) ? `<path d="${path}L${sx(xmax).toFixed(1)} ${(H - B)}L${sx(xmin).toFixed(1)} ${(H - B)}Z" fill="url(#${gid})"/>` : '';
    const grid = tk.ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}"/>`).join('');
    const ylab = tk.ticks.map(v => `<text x="${L - 6}" y="${(sy(v) + 3).toFixed(1)}" text-anchor="end">${esc(yFmt(v))}</text>`).join('');
    /* x labels: first, middle, last */
    const xFmt = o.xFmt || (x => D.short(D.fromTs(x)));
    const xl = pts.length === 1 ? [pts[0]] : [pts[0], pts[Math.floor((pts.length - 1) / 2)], pts[pts.length - 1]].filter((p, i, a) => a.indexOf(p) === i);
    const xlab = xl.map((p, i) => `<text x="${sx(p.x).toFixed(1)}" y="${H - 5}" text-anchor="${xl.length > 1 && i === 0 ? 'start' : (xl.length > 1 && i === xl.length - 1 ? 'end' : 'middle')}">${esc(xFmt(p.x))}</text>`).join('');
    const showDots = o.dots != null ? o.dots : pts.length <= 24;
    const dots = pts.map((p, i) => (showDots || i === pts.length - 1) ? `<circle class="dot${i === pts.length - 1 ? ' last' : ''}" cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${i === pts.length - 1 ? 4 : 3}"${o.color ? ` style="stroke:${color}${i === pts.length - 1 ? ';fill:' + color : ''}"` : ''}/>` : '').join('');
    const goal = (o.goal && isNum(o.goal.y)) ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${sy(o.goal.y).toFixed(1)}" y2="${sy(o.goal.y).toFixed(1)}"/><text class="goal-label" x="${W - R}" y="${(sy(o.goal.y) - 4).toFixed(1)}" text-anchor="end">${esc(o.goal.label || 'Goal')}</text>` : '';
    const extra = o.extraPath ? `<path class="avg" d="${o.extraPath(sx, sy)}"/>` : '';
    const ptsAttr = esc(JSON.stringify(pts.map(p => [+(sx(p.x) / W * 100).toFixed(2), +(sy(p.y) / H * 100).toFixed(2), p.tip || yFmt(p.y)])));
    return `<div class="chart" data-pts="${ptsAttr}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="aspect-ratio:${W}/${H}">
      <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${color};stop-opacity:.28"/><stop offset="1" style="stop-color:${color};stop-opacity:0"/></linearGradient></defs>
      <g class="grid">${grid}</g>${area}${goal}${extra}<path class="line" d="${path}"${o.color ? ` style="stroke:${color}"` : ''}/>${dots}
      <g class="axis">${ylab}${xlab}</g>
      <line class="cursor-line" x1="0" x2="0" y1="${T}" y2="${H - B}" style="stroke:var(--text-3);stroke-width:1;opacity:0"/>
    </svg><div class="chart-tip"></div></div>`;
  },
  /* items: [{l, v, on, tip}] opts: {h, fmt, color, avg, valueLabels} */
  bars(items, o){
    o = o || {};
    if(!items || !items.length) return `<div class="chart-empty">${esc(o.empty || 'No data yet')}</div>`;
    const W = o.w || 340, H = o.h || 150, L = 4, R = 4, T = 16, B = 20;
    const max = Math.max(...items.map(i => i.v || 0), o.min || 0) || 1;
    const n = items.length, slot = (W - L - R) / n, bw = Math.max(4, Math.min(28, slot * 0.62));
    const sy = (v) => T + (1 - v / max) * (H - T - B);
    const fmt = o.fmt || (v => F.compact(v));
    const color = o.color || 'var(--accent)';
    let bars = '', labels = '', vals = '';
    const every = Math.ceil(n / (o.maxLabels || 8));
    items.forEach((it, i) => {
      const x = L + slot * i + (slot - bw) / 2, y = sy(it.v || 0), h = Math.max(it.v ? 2 : 0, H - B - y);
      bars += `<rect class="bar-rect${it.on ? ' on' : ''}" x="${x.toFixed(1)}" y="${(H - B - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(5, bw / 2).toFixed(1)}"${it.on || o.allOn ? ` style="fill:${it.color || color}"` : (it.color ? ` style="fill:${it.color}"` : '')}/>`;
      if((n - 1 - i) % every === 0) labels += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">${esc(it.l)}</text>`;
      if(o.valueLabels !== false && it.v && (it.on || n <= 8)) vals += `<text class="bar-val" x="${(x + bw / 2).toFixed(1)}" y="${(H - B - h - 4).toFixed(1)}" text-anchor="middle">${esc(fmt(it.v))}</text>`;
    });
    let avg = '';
    if(o.avg){ const a = sum(items, i => i.v) / n; if(a > 0) avg = `<line class="avg" x1="${L}" x2="${W - R}" y1="${sy(a).toFixed(1)}" y2="${sy(a).toFixed(1)}"/>`; }
    const target = (o.target && o.target <= max * 1.2) ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${sy(o.target).toFixed(1)}" y2="${sy(o.target).toFixed(1)}"/>` : '';
    const ptsAttr = esc(JSON.stringify(items.map((it, i) => [+((L + slot * i + slot / 2) / W * 100).toFixed(2), +(sy(it.v || 0) / H * 100).toFixed(2), it.tip || (it.l + ': ' + fmt(it.v || 0))])));
    return `<div class="chart" data-pts="${ptsAttr}" data-snap="1"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="aspect-ratio:${W}/${H}">${avg}${target}${bars}<g class="axis">${labels}</g>${vals}</svg><div class="chart-tip"></div></div>`;
  },
  /* horizontal bars list (html) — rows: [{l, v, max, sub, color}] */
  hbars(rows, o){
    o = o || {};
    if(!rows.length) return `<div class="chart-empty">${esc(o.empty || 'No data yet')}</div>`;
    const max = o.max || Math.max(...rows.map(r => r.v), 1);
    return `<div class="stack-sm">${rows.map(r => `<div><div class="between small" style="margin-bottom:5px"><span class="semibold">${esc(r.l)}</span><span class="muted num">${r.rightHtml || esc(r.right != null ? r.right : F.n(r.v, 1))}</span></div>${UI.bar(r.v / max, r.cls)}</div>`).join('')}</div>`;
  },
  /* segs: [{v, color, l}] */
  donut(segs, o){
    o = o || {};
    const size = o.size || 120, sw = o.stroke || 16, r = (size - sw) / 2, c = 2 * Math.PI * r;
    const total = sum(segs, s => s.v) || 1;
    let off = 0;
    const arcs = segs.filter(s => s.v > 0).map(s => { const len = c * s.v / total; const a = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${s.color}" stroke-width="${sw}" stroke-dasharray="${Math.max(0, len - 2).toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`; off += len; return a; }).join('');
    return `<span class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${sw}"/>${arcs}</svg><span class="ring-label">${o.center || ''}</span></span>`;
  },
  spark(values, o){
    o = o || {};
    const v = (values || []).filter(isNum);
    const W = o.w || 72, H = o.h || 24;
    if(v.length < 2) return `<svg width="${W}" height="${H}"></svg>`;
    const mn = Math.min(...v), mx = Math.max(...v);
    const pts = v.map((y, i) => [(i / (v.length - 1)) * (W - 4) + 2, H - 3 - ((y - mn) / ((mx - mn) || 1)) * (H - 6)]);
    const color = o.color || 'var(--accent)';
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><polyline points="${pts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="2.6" fill="${color}"/></svg>`;
  },
  /* GitHub-style heatmap. counts: {dateKey: n}. opts: {weeks, act, bonus:Set} → html */
  heat(counts, o){
    o = o || {};
    const weeks = o.weeks || 26;
    const end = D.add(D.weekStart(D.today()), 6);
    const start = D.add(D.weekStart(D.today()), -7 * (weeks - 1));
    const today = D.today();
    const lvl = (n) => !n ? 0 : n === 1 ? 2 : n === 2 ? 3 : 4;
    let cols = '', k = start, monthLabels = '', lastMonth = '';
    for(let w = 0; w < weeks; w++){
      let cells = '';
      const mk = k.slice(0, 7);
      monthLabels += `<span class="hm-m">${mk !== lastMonth ? esc(D.fmt(k, {month:'short'})) : ''}</span>`;
      lastMonth = mk;
      for(let d = 0; d < 7; d++){
        const n = counts[k] || 0, fut = k > today;
        const bonusOnly = !n && o.bonus && o.bonus.has(k);
        cells += `<i class="hm-c l${lvl(n)}${fut ? ' fut' : ''}${bonusOnly ? ' bonus' : ''}${k === today ? ' today' : ''}"${(n || bonusOnly) && o.act ? ` data-act="${esc(o.act)}" data-date="${k}"` : ''} title="${esc(D.full(k))}${n ? ' · ' + plural(n, 'workout') : ''}"></i>`;
        k = D.add(k, 1);
      }
      cols += `<span class="hm-w">${cells}</span>`;
    }
    return `<div class="hm-scroll"><div class="hm"><div class="hm-months">${monthLabels}</div><div class="hm-grid">${cols}</div></div></div>`;
  },
};
/* chart tooltips (delegated) */
(function chartTips(){
  let active = null;
  const show = (ev) => {
    const ch = ev.target.closest && ev.target.closest('.chart[data-pts]');
    if(!ch){ if(active){ active.querySelector('.chart-tip').classList.remove('show'); const cl = active.querySelector('.cursor-line'); if(cl) cl.style.opacity = 0; active = null; } return; }
    let pts; try{ pts = JSON.parse(ch.dataset.pts); }catch(e){ return; }
    if(!pts.length) return;
    const rect = ch.getBoundingClientRect();
    const x = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - rect.left) / rect.width * 100;
    let best = pts[0], bd = Infinity;
    pts.forEach(p => { const d = Math.abs(p[0] - x); if(d < bd){ bd = d; best = p; } });
    const tip = ch.querySelector('.chart-tip');
    tip.textContent = best[2];
    tip.style.left = clamp(best[0], 12, 88) + '%';
    tip.style.top = best[1] + '%';
    tip.classList.add('show');
    const svg = ch.querySelector('svg'), cl = ch.querySelector('.cursor-line');
    if(cl && svg){ const vb = svg.viewBox.baseVal; const cx = best[0] / 100 * vb.width; cl.setAttribute('x1', cx); cl.setAttribute('x2', cx); cl.style.opacity = .6; }
    active = ch;
  };
  document.addEventListener('pointerdown', show, {passive:true});
  document.addEventListener('pointermove', (e) => { if(e.pointerType === 'mouse' || e.buttons) show(e); }, {passive:true});
  document.addEventListener('pointerup', (e) => { if(e.pointerType !== 'mouse') setTimeout(() => { if(active){ active.querySelector('.chart-tip').classList.remove('show'); const cl = active.querySelector('.cursor-line'); if(cl) cl.style.opacity = 0; active = null; } }, 1600); }, {passive:true});
})();

/* =====================================================================
   FX — sound (Web Audio, unlocked on first tap) & haptics
   iOS has no vibration API; the visual flash covers it.
   ===================================================================== */
const Fx = {
  ctx: null,
  _unlocked: false,
  unlock(){
    if(this._unlocked && this.ctx && this.ctx.state === 'running') return;
    try{
      if(!this.ctx){ const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return; this.ctx = new AC(); }
      if(this.ctx.state === 'suspended') this.wake();
      /* play a silent buffer to fully unlock on iOS */
      const b = this.ctx.createBuffer(1, 1, 22050), src = this.ctx.createBufferSource(); src.buffer = b; src.connect(this.ctx.destination); src.start(0);
      this._unlocked = true;
    }catch(e){}
  },
  tone(freq, start, dur, vol, type){
    const ctx = this.ctx; if(!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    const t0 = ctx.currentTime + start;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.25, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  },
  /* resume() answers with a promise that is refused when the browser wants a tap first: that is not an error */
  wake(){ try{ const p = this.ctx.resume(); if(p && p.catch) p.catch(() => {}); }catch(e){} },
  /* a struck wooden bar instead of a beep: the note plus a quieter overtone two octaves up that dies away first */
  wood(freq, start, dur, vol){
    const ctx = this.ctx; if(!ctx) return;
    const t0 = ctx.currentTime + start, v = vol || 0.25;
    const part = (f, peak, len) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + len + 0.05);
    };
    part(freq, v, dur);
    part(freq * 4, v * 0.22, Math.max(0.03, dur * 0.3));
  },
  beep(kind){
    if(!S || !S.settings.sound) return;
    try{
      if(!this.ctx) this.unlock();
      if(!this.ctx) return;
      if(this.ctx.state === 'suspended') this.wake();
      /* struck-wood notes in a register small phone speakers carry across a gym */
      if(kind === 'tick') this.wood(1046.5, 0, 0.10, 0.14);
      else if(kind === 'done'){ this.wood(1046.5, 0, 0.30, 0.30); this.wood(1318.5, 0.17, 0.30, 0.30); this.wood(1568, 0.34, 0.50, 0.32); }
      else if(kind === 'success'){ this.wood(784, 0, 0.22, 0.20); this.wood(1046.5, 0.09, 0.22, 0.20); this.wood(1318.5, 0.18, 0.24, 0.20); this.wood(1568, 0.27, 0.45, 0.22); }
      else if(kind === 'tap') this.wood(1568, 0, 0.05, 0.05);
      else this.wood(1046.5, 0, 0.20, 0.25);
    }catch(e){}
  },
  vibe(p){ try{ if(S && S.settings.vibrate && navigator.vibrate) navigator.vibrate(p); }catch(e){} },
  canVibrate(){ return !!navigator.vibrate && !IS_IOS; },
  flash(){ const f = document.createElement('div'); f.style.cssText = 'position:fixed;inset:0;z-index:95;pointer-events:none;background:var(--accent);opacity:.35;transition:opacity .6s ease'; document.body.appendChild(f); requestAnimationFrame(() => requestAnimationFrame(() => { f.style.opacity = 0; })); setTimeout(() => f.remove(), 700); },
};
document.addEventListener('pointerdown', function unlockAudio(){ Fx.unlock(); }, {passive:true, capture:true});

/* =====================================================================
   TICK — one shared 1 s clock (timers, resume bar)
   ===================================================================== */
const Tick = {
  subs: new Set(), h: null,
  on(fn){ this.subs.add(fn); if(!this.h) this.h = setInterval(() => this.subs.forEach(f => { try{ f(); }catch(e){ logError(e, 'tick'); } }), 1000); },
  off(fn){ this.subs.delete(fn); if(!this.subs.size && this.h){ clearInterval(this.h); this.h = null; } },
};

/* =====================================================================
   WAKE LOCK (keep the screen on while training)
   ===================================================================== */
const Wake = {
  lock: null, want: false,
  supported(){ return 'wakeLock' in navigator; },
  async on(){ this.want = true; if(!S.settings.keepAwake || !this.supported()) return; try{ if(!this.lock){ this.lock = await navigator.wakeLock.request('screen'); this.lock.addEventListener('release', () => { this.lock = null; }); } }catch(e){} },
  async off(){ this.want = false; try{ if(this.lock){ await this.lock.release(); } }catch(e){} this.lock = null; },
};
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible' && Wake.want) Wake.on(); });

/* =====================================================================
   THEME
   ===================================================================== */
/* The look follows the real sun. Four phases, each used twice a day:
     night → twilight (first light) → golden (after sunrise) → day → golden (before sunset) → twilight (afterglow) → night
   day and golden are light, twilight and night are dark, so the light/dark flip happens exactly at sunrise and sunset.
   The place comes from the phone's time zone (no location permission). settings.theme: 'sun' follows the sun,
   'system' follows the phone's light/dark setting, or one phase name to lock it. */
const PHASES = ['night', 'twilight', 'golden', 'day'];
const THEME_MODES = ['sun', 'system', 'day', 'golden', 'twilight', 'night'];
const PHASE_BAR = {night:'#081613', twilight:'#0f181f', golden:'#faefda', day:'#f5f3e7'};   /* browser bar colour: fallback when --bg cannot be read */
const Theme = {
  mq: window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null,
  phase: null,          /* phase currently applied to the page */
  _auto: null,          /* last sun phase (hysteresis memory) */
  _place: null,
  _subs: [],
  on(fn){ this._subs.push(fn); },
  /* {lat, lng, source:'zone'|'offset'|'default', label} */
  place(){
    if(!this._place){
      try{ const o = Sun.zoneOffsets(new Date().getFullYear()); this._place = Sun.locate(Sun.detectZone(), o[0], o[1]); }
      catch(e){ this._place = {lat:32, lng:35, source:'default', label:''}; }
    }
    return this._place;
  },
  scheme(phase){ return (phase === 'day' || phase === 'golden') ? 'light' : 'dark'; },
  /* phase from the sun's altitude; the previous phase gives 0.3° of hysteresis so it never flickers at a boundary */
  sunPhase(now){
    let alt = 30;
    try{ const p = this.place(); alt = Sun.sunAltitude(now || new Date(), p.lat, p.lng); }catch(e){ const h = (now || new Date()).getHours(); alt = (h >= 7 && h < 17) ? 30 : -30; }
    const rank = PHASES.indexOf(this._auto), band = 0.3;
    const above = (limit, n) => alt > (rank >= n ? limit - band : limit + band);
    const ph = !above(-7, 1) ? 'night' : !above(-0.833, 2) ? 'twilight' : !above(7, 3) ? 'golden' : 'day';
    this._auto = ph;
    return ph;
  },
  resolved(){
    const t = S.settings.theme;
    if(PHASES.includes(t)) return t;
    if(t === 'system') return this.mq && this.mq.matches ? 'day' : 'night';
    return this.sunPhase();
  },
  /* The instant the forest should show: now, or a typical moment of the phase when the look is locked to one. */
  skyDate(now){
    const d = now || new Date(), t = S.settings.theme;
    if(!PHASES.includes(t)) return d;
    try{
      const p = this.place(), st = Sun.sunTimes(d, p.lat, p.lng);
      if(t === 'day' && st.solarNoon) return st.solarNoon;
      if(t === 'golden' && st.sunset) return new Date(+st.sunset - 28 * 60000);
      if(t === 'twilight' && st.sunset) return new Date(+st.sunset + 16 * 60000);
      if(t === 'night' && st.nextNadir) return st.nextNadir;
    }catch(e){}
    return d;
  },
  /* Sky for the forest scene (Forest.mount opts.sky) plus a few facts for copy. */
  sky(now){
    const d = this.skyDate(now), p = this.place();
    try{
      const k = Sun.skyState(d, p.lat, p.lng);
      return { alt: k.altitude, night: k.night, warm: k.warm, stars: k.stars, rising: k.rising,
               sunX: k.sun.x, sunY: k.sun.y, moonX: k.moon.x, moonY: k.moon.y, moonLit: k.moon.fraction, moonWaxing: k.moon.waxing,
               moonUp: k.moon.up, moonName: k.moon.name, moonRotation: k.moon.rotation, at: +d };
    }catch(e){ const h = d.getHours() + d.getMinutes() / 60; return {hour: h, at: +d}; }
  },
  /* next sunrise or sunset for a line of copy: {name:'sunrise'|'sunset', at:Date} | null */
  nextSun(now){
    try{
      const d = now || new Date(), p = this.place();
      for(let i = 0; i < 2; i++){
        const st = Sun.sunTimes(new Date(+d + i * 864e5), p.lat, p.lng);
        const c = [['sunrise', st.sunrise], ['sunset', st.sunset]].filter(x => x[1] && x[1] > d).sort((a, b) => a[1] - b[1]);
        if(c.length) return {name: c[0][0], at: c[0][1]};
      }
    }catch(e){}
    return null;
  },
  apply(opts){
    const ph = this.resolved(), root = document.documentElement;
    const changed = ph !== this.phase, first = this.phase === null;
    const set = () => {
      root.setAttribute('data-phase', ph);
      root.setAttribute('data-theme', this.scheme(ph));
      root.setAttribute('data-accent', S.settings.accent || 'evergreen');
      const meta = document.querySelector('meta[name="theme-color"]');
      if(meta){ let bg = ''; try{ bg = getComputedStyle(root).getPropertyValue('--bg').trim(); }catch(e){} meta.setAttribute('content', /^#[0-9a-f]{6}$/i.test(bg) ? bg : PHASE_BAR[ph]); }
    };
    /* a phase change while the app is open cross-fades instead of snapping */
    if(changed && !first && opts && opts.fade && document.startViewTransition && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)){
      try{ root.classList.add('phase-fade'); const vt = document.startViewTransition(set); vt.finished.finally(() => root.classList.remove('phase-fade')); }
      catch(e){ root.classList.remove('phase-fade'); set(); }
    } else set();
    this.phase = ph;
    try{ localStorage.setItem(UI_KEY, JSON.stringify({phase: ph, accent: S.settings.accent || 'evergreen', auto: S.settings.theme === 'sun', at: Date.now()})); }catch(e){}
    if(changed || (opts && opts.force)) for(const fn of this._subs){ try{ fn(ph); }catch(e){ logError(e, 'theme.listener'); } }
  },
  /* called once a minute and when the app comes back to the foreground; never changes the look while the owner is typing */
  tick(){
    if(S.settings.theme !== 'sun') return;
    const ae = document.activeElement;
    if(ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file|color)$/i.test(ae.type)))) return;
    const before = this._auto, ph = this.sunPhase();
    if(ph !== this.phase) this.apply({fade: true}); else this._auto = ph || before;
  },
  init(){
    this.apply();
    if(this.mq){ const fn = () => { if(S.settings.theme === 'system') this.apply({fade: true}); }; if(this.mq.addEventListener) this.mq.addEventListener('change', fn); else if(this.mq.addListener) this.mq.addListener(fn); }
    setInterval(() => { if(document.visibilityState === 'visible') this.tick(); }, 60000);
    document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible'){ this._place = null; this.tick(); } });
  },
};
/* Seasons replace the old accent colours: each shifts the accent of the interface and the foliage of the forest. */
const SEASONS = [{id:'evergreen', name:'Evergreen', c:'#1f6b47'}, {id:'spring', name:'Spring', c:'#5f9f3a'}, {id:'autumn', name:'Autumn', c:'#b8642a'}, {id:'winter', name:'Winter', c:'#3f7f95'}];
const ACCENTS = SEASONS;   /* old name, still used by settings */

/* =====================================================================
   KEYBOARD — hide bottom chrome while typing; keep focused field visible
   ===================================================================== */
const Kbd = {
  open: false,
  init(){
    const vv = window.visualViewport;
    const update = () => {
      const ae = document.activeElement;
      const typing = !!(ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file|color)$/i.test(ae.type))));
      const isOpen = typing && (!!(vv && (window.innerHeight - vv.height) > 140) || IS_IOS);
      if(isOpen !== this.open){ this.open = isOpen; document.body.classList.toggle('kbd-open', isOpen); }
    };
    if(vv){ vv.addEventListener('resize', update); }
    document.addEventListener('focusin', (e) => {
      update();
      const el = e.target;
      if(el && /INPUT|TEXTAREA/.test(el.tagName) && !el.closest('.sheet') && !el.closest('.dialog')){
        setTimeout(() => { try{ const r = el.getBoundingClientRect(); const vh = vv ? vv.height : innerHeight; if(r.bottom > vh - 80 || r.top < 70) el.scrollIntoView({block:'center', behavior:'smooth'}); }catch(err){} }, 320);
      }
    });
    document.addEventListener('focusout', () => setTimeout(update, 120));
  },
};

/* =====================================================================
   FILES — download / share / backup / clipboard
   ===================================================================== */
const Files = {
  /* Try the native share sheet with a file (best on iOS standalone), else download. */
  async save(filename, mime, content){
    const blob = content instanceof Blob ? content : new Blob([content], {type: mime});
    try{
      if(navigator.canShare && typeof File !== 'undefined'){
        const file = new File([blob], filename, {type: mime});
        if(navigator.canShare({files: [file]})){ await navigator.share({files: [file], title: filename}); return 'shared'; }
      }
    }catch(e){ if(e && e.name === 'AbortError') return 'cancelled'; }
    return this.download(filename, blob);
  },
  download(filename, blob){
    try{
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return 'downloaded';
    }catch(e){ logError(e, 'download'); return 'failed'; }
  },
  async copy(text){
    try{ await navigator.clipboard.writeText(text); return true; }
    catch(e){
      try{ const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; }catch(_){ return false; }
    }
  },
  async shareText(text, title){
    try{ if(navigator.share){ await navigator.share({text, title: title || APP_NAME}); return 'shared'; } }catch(e){ if(e && e.name === 'AbortError') return 'cancelled'; }
    const ok = await this.copy(text);
    UI.toast(ok ? 'Copied to clipboard' : 'Could not share', {type: ok ? 'ok' : 'err'});
    return ok ? 'copied' : 'failed';
  },
  /* open a file picker; resolves with the file's text (or null) */
  pickText(accept){
    return new Promise((resolve) => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept || '.json,application/json,text/plain,.txt';
      inp.style.display = 'none';
      inp.addEventListener('change', () => {
        const f = inp.files && inp.files[0]; inp.remove();
        if(!f){ resolve(null); return; }
        const r = new FileReader(); r.onload = () => resolve(String(r.result || '')); r.onerror = () => resolve(null); r.readAsText(f);
      });
      document.body.appendChild(inp); inp.click();
    });
  },
};
const Backup = {
  filename(){ return 'gymlog-backup-' + D.today() + '.json'; },
  json(){ return JSON.stringify(Store.exportObject()); },
  async run(){
    const res = await Files.save(this.filename(), 'application/json', this.json());
    if(res === 'shared' || res === 'downloaded'){ S.meta.lastBackup = Date.now(); Store.commit(); UI.toast('Backup saved', {type:'ok'}); }
    return res;
  },
  async copy(){ const ok = await Files.copy(this.json()); if(ok){ S.meta.lastBackup = Date.now(); Store.commit(); } UI.toast(ok ? 'Backup copied — paste it somewhere safe' : 'Could not copy', {type: ok ? 'ok' : 'err'}); return ok; },
  daysSince(){ return S.meta.lastBackup ? Math.floor((Date.now() - S.meta.lastBackup) / 86400000) : null; },
  /* should Home nudge the user to back up? */
  due(){ if(S.sessions.length < 3) return false; const d = this.daysSince(); return d == null || d >= 14; },
};

/* =====================================================================
   INSTALL — Add-to-Home-Screen guidance + Android prompt
   ===================================================================== */
const Install = {
  deferred: null,
  standalone(){ return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; },
  isFile(){ return location.protocol === 'file:'; },
  canPrompt(){ return !!this.deferred; },
  async prompt(){ if(!this.deferred) return false; this.deferred.prompt(); try{ const r = await this.deferred.userChoice; this.deferred = null; return r && r.outcome === 'accepted'; }catch(e){ return false; } },
  /* explain how to install on this device */
  guide(){
    if(this.canPrompt()){ this.prompt(); return; }
    const ios = IS_IOS;
    const steps = ios
      ? [['share', 'Tap the <b>Share</b> button in Safari’s toolbar'], ['plus', 'Scroll and choose <b>Add to Home Screen</b>'], ['check', 'Tap <b>Add</b> — open Gym Log from your Home Screen from now on']]
      : [['more-v', 'Open your browser menu <b>⋮</b>'], ['phone', 'Choose <b>Install app</b> or <b>Add to Home screen</b>'], ['check', 'Open Gym Log from your Home Screen from now on']];
    UI.sheet({title:'Install Gym Log', body: `
      <p class="muted mb-4">Installing makes Gym Log open full-screen like a real app${ios ? ' and keeps your log safe — on iPhone, Safari can clear data from websites you haven’t visited for a while' : ''}.</p>
      <div class="list">${steps.map((s, i) => `<div class="lrow"><span class="lr-icon accent">${ic(s[0])}</span><span class="lr-main"><span class="lr-title" style="white-space:normal;font-weight:500">${i + 1}. ${s[1]}</span></span></div>`).join('')}</div>
      ${ios ? '<p class="xsmall faint mt-3">Note: data logged in a Safari tab and in the Home Screen app is stored separately. Install first, then log — or move data with Backup › Export / Import.</p>' : ''}
      <button class="btn primary block mt-4" data-act="ui:close">Got it</button>`});
  },
};
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); Install.deferred = e; });

/* =====================================================================
   KIT — what can be loaded where. At the gym anything goes (normal increments).
   At home only what the owner has (S.profile.homeKit: pull-up bar, a few
   dumbbells, …). A workout carries its place in S.active.place / session.place
   ('gym' is the default and is not stored).
   ===================================================================== */
const Kit = {
  /* exercises that need more than their equipment type says: 'pullup' = a pull-up bar, 'bench' = a bench,
     'rig' = gym furniture nobody has at home (dip bars, a low bar, a back-extension bench, a jump box) */
  NEED: {pullup:'pullup', chinup:'pullup', dead_hang:'pullup', hanging_leg_raise:'pullup', hanging_knee_raise:'pullup', pullup_band:'pullup',
         bench_db:'bench', incline_db:'bench', curl_incline_db:'bench', row_db_chest:'bench',
         dip:'rig', row_inverted:'rig', back_ext:'rig', box_jump:'rig', nordic_curl:'rig'},
  HEAVY: ['squat', 'lunge', 'hinge', 'hip_thrust', 'calf', 'row', 'shrug', 'carry', 'press_h', 'fullbody'],
  LIGHT: ['lateral', 'front_raise', 'rear_delt', 'kickback', 'wrist', 'fly'],
  home(){
    const k = (S.profile && S.profile.homeKit) || {};
    return {pullup: k.pullup !== false, bench: !!k.bench, bands: !!k.bands, db: Array.isArray(k.db) ? k.db.slice() : [], kb: Array.isArray(k.kb) ? k.kb.slice() : []};
  },
  /* "Pull-up bar · dumbbells 8, 12, 16 kg" */
  label(){
    const k = this.home(), out = [];
    const list = (a) => a.map(x => U.num(x)).join(', ') + ' ' + U.label();
    if(k.pullup) out.push('Pull-up bar');
    if(k.db.length) out.push((out.length ? 'dumbbells ' : 'Dumbbells ') + list(k.db));
    if(k.kb.length) out.push((out.length ? 'kettlebells ' : 'Kettlebells ') + list(k.kb));
    if(k.bench) out.push(out.length ? 'bench' : 'Bench');
    if(k.bands) out.push(out.length ? 'bands' : 'Bands');
    return out.length ? out.join(' · ') : 'Bodyweight only';
  },
  /* can this exercise be done at that place? (gym: always) */
  canDo(exId, place){
    if(place !== 'home') return true;
    const e = Ex.get(exId);
    if(!e || e.missing) return false;
    const k = this.home(), need = this.NEED[exId];
    if(need === 'rig') return false;
    if(need === 'pullup' && !k.pullup) return false;
    if(need === 'bench' && !k.bench) return false;
    switch(e.eq){
      case 'bodyweight': return true;
      case 'dumbbell': return k.db.length > 0;
      case 'kettlebell': return k.kb.length > 0;
      case 'band': return k.bands;
      case 'cardio': return exId === 'run' || exId === 'walk';
      default: return false;   /* barbell, machine, cable, smith, EZ bar, trap bar, other */
    }
  },
  /* the weights that exist for this exercise at that place (kg, ascending) — null when any weight can be loaded */
  weights(exId, place){
    if(place !== 'home') return null;
    const eq = Ex.get(exId).eq, k = this.home();
    const list = eq === 'dumbbell' ? k.db : eq === 'kettlebell' ? k.kb : null;
    return list && list.length ? list.slice().sort((a, b) => a - b) : null;
  },
  /* one step up (dir +1) or down (−1) from w. Home: the next dumbbell that exists. Gym: the usual increment. */
  step(exId, w, dir, place){
    const cur = isNum(w) ? w : 0;
    const list = this.weights(exId, place);
    if(!list){
      /* step in the units on screen and land on a multiple of the step, so pounds stay round numbers (143.3 lb -> 145, not 148.3) */
      const f = U.isLb() ? LB : 1, inc = (Ex.inc(exId, cur) || (U.isLb() ? 5 * LB : 2.5)) / f, v = cur / f;
      const n = dir < 0 ? Math.ceil(v / inc - 1e-6) - 1 : Math.floor(v / inc + 1e-6) + 1;
      const next = round2(n * inc * f);
      return Ex.type(exId) === 'bw' ? next : Math.max(0, next);      /* a minus load on a bodyweight move is help (a band, a machine) */
    }
    if(dir > 0){ const up = list.find(x => x > cur + 1e-6); return up == null ? list[list.length - 1] : up; }
    let down = null; for(const x of list) if(x < cur - 1e-6) down = x;
    return down == null ? list[0] : down;
  },
  /* the closest weight that exists, never heavier than w unless everything is */
  fit(exId, w, place){
    const list = this.weights(exId, place);
    if(!list || !isNum(w)) return w;
    let best = list[0];
    for(const x of list) if(x <= w + 1e-6) best = x;
    return best;
  },
  /* reps that match an estimated 1RM at a given weight (inverse Epley), 1..30 */
  repsFor(e1rm, w){ if(!(e1rm > 0) || !(w > 0)) return 0; return clamp(Math.round(30 * (e1rm / w - 1)), 1, 30); },
  /* Calc.suggest for a place. With a few fixed dumbbells the next one up is a big jump, so reps climb well past
     the range first; and a gym weight that does not exist at home becomes "lighter, more reps".
     → same shape as Calc.suggest: {w, r, t, d, kind, msg} | null */
  suggest(exId, lo, hi, place, before, exclude){
    if(place === 'home' && !this.canDo(exId, 'home')) return null;     /* "Not at home" and a target for it would contradict each other */
    const base = Calc.suggest(exId, lo, hi, before, exclude);
    const list = this.weights(exId, place);
    if(!list) return base;
    const t = Ex.type(exId);
    const last = Calc.last(exId, before, exclude);
    const work = last ? last.sets.filter(x => Calc.isWork(x) && Calc.valid(x, t)) : [];
    const lowR = lo || 8, highR = hi || Math.max(lowR + 4, 12);
    if(t !== 'wr' || !work.length){
      /* never done: start in the middle, the owner corrects it on the first set */
      if(t !== 'wr') return base;
      /* big movements start on the heaviest pair, small ones on the lightest, the rest in the middle */
      const g = Ex.get(exId).g;
      const i = this.HEAVY.includes(g) ? list.length - 1 : this.LIGHT.includes(g) ? 0 : Math.floor((list.length - 1) / 2);
      return {w: list[i], r: highR, kind:'hold', msg:'First time at home — stop about 2 reps before you would fail'};
    }
    const top = Calc.best(work, t);
    const e1 = Calc.e1rm(top.w, top.r);
    const onList = list.some(x => Math.abs(x - top.w) < 0.01);
    if(onList){
      const next = list.find(x => x > top.w + 1e-6);
      /* ready for the next pair when the matching reps would still land inside the range */
      if(next != null && this.repsFor(e1, next) >= lowR) return {w: next, r: clamp(this.repsFor(e1, next), lowR, highR), kind:'up', msg:'Ready for the ' + U.fmt(next) + ' — fewer reps is fine'};
      if(next == null && top.r >= 20) return {w: top.w, r: top.r, kind:'hold', msg:'Heaviest pair — lower it for 3 seconds each rep'};
      return {w: top.w, r: (top.r || 0) + 1, kind:'reps', msg:'Same weight, one more rep'};
    }
    const w = this.fit(exId, top.w, place);
    const r = this.repsFor(e1, w);
    if(w < top.w) return {w, r: clamp(r, lowR, 20), kind:'hold', msg: r > 20 ? 'Light for you — lower it for 3 seconds each rep' : 'Lighter than usual — more reps, same effort'};
    return {w, r: clamp(r, 3, highR), kind:'hold', msg:'Heavier than usual — fewer reps is fine'};
  },
};

/* =====================================================================
   CROSS-MODULE INTERFACES — feature modules fill these in with
   Object.assign(Workout, {...}) etc. Stubs keep the app usable if a
   module fails to load.
   ===================================================================== */
const Workout = {
  isActive(){ return !!(S && S.active); },
  /* opts: {tplId} | {empty:true} | {fromSession:id} | {custom:{name, ex:[{exId, sets, lo, hi, rest, note}], light}} (a one-off
     workout, nothing is saved as a routine); plus optional {date:'YYYY-MM-DD'} (log a past day) and {place:'home'|'gym'} */
  start(opts){ UI.toast('Workout module unavailable', {type:'err'}); },
  resume(){ Router.go('workout'); },
  discard(){},
  edit(sessionId){ UI.toast('Workout module unavailable', {type:'err'}); },
  elapsed(){ return S.active ? Math.max(0, Math.floor((Date.now() - S.active.start) / 1000)) : 0; },
};
const ExUI = {
  /* await ExUI.pick({title, multi:true, exclude:[ids], muscle}) → [exIds] */
  pick(o){ return Promise.resolve([]); },
  /* open exercise detail */
  open(exId){ if(Router.defs.exercise) Router.go('exercise', {id: exId}); },
  /* create/edit a custom exercise; resolves with id */
  editCustom(id, preset){ return Promise.resolve(null); },
};
const Tools = {
  plates(kg){ UI.toast('Plate calculator unavailable'); },   /* opens plate calculator sheet for a weight (kg) */
  warmup(exId, kg){ return []; },                           /* → [{w, r, k:'w'}] warm-up sets for a working weight */
  oneRM(){},
};
const Ach = {
  defs: [],
  /* evaluate; returns newly unlocked [{id, title, desc, icon}] and records them */
  check(){ return []; },
  list(){ return []; },
};
const BodyUI = { logWeight(){ UI.toast('Body module unavailable'); } };
/* open the sessions of one calendar day (history module provides a day sheet); recap(key) opens the monthly
   recap sheet for the month that holds that date key (history module) */
const HistoryUI = { day(dateKey){ Router.go('history', {date: dateKey}); }, recap(monthKey){ Router.tab('history'); } };
const ShareCard = { session(sessionId){ return Promise.resolve(false); } };
/* workout builder (owner: builder module, parts/47-builder.js)
   open(preset?)   shows the builder. preset {place:'home'|'gym', minutes:20|30|45|60,
                   focus:'auto'|'push'|'pull'|'legs'|'upper'|'lower'|'full'|[muscleIds], days:1..4, fromTpl:tplId};
                   {fromTpl, place:'home'} opens straight on the preview of that routine's home version
   build(opts)     pure → {name, place:'home'|'gym', minutes, est(min), focus, ex:[{exId, sets, lo, hi, rest, w, r, note}],
                   muscles:{muscleId: 0..1}} | null   (same opts as the preset, plus seed)
   homeVersion(id) pure → the same shape for a saved routine rebuilt for the home kit, plus {from: tplId, dropped:[exId]} | null */
const Builder = {
  open(preset){ UI.toast('The workout builder is not available'); },
  build(opts){ return null; },
  homeVersion(tplId){ return null; },
};
Builder.open.isStub = true;      /* lets a screen hide its "Build a workout" entry in a build without the builder module */
/* plain-language findings about the log (owner: insights module, parts/48-insights.js). Safe on an empty log.
   plateau(exId) → {weeks, sessions, kind:'low'|'top'|'kit'|'flat', msg, tip, target:{w, r}|null} | null
   list(n)       → up to n cards, most useful first: [{id, kind, icon, tone:'accent'|'sun'|'warn'|'info', title, text, act, data}]
   month(key)    → recap of the month that holds the date key | null when nothing was logged in it */
const Insights = {
  plateau(exId){ return null; },
  list(n){ return []; },
  month(monthKey){ return null; },
};

/* =====================================================================
   APP — chrome (resume bar), tab icons, boot helpers
   ===================================================================== */
const App = {
  /* modules push functions here to run once after the first render (e.g. stale-draft check) */
  _afterBoot: [],
  tabIcons(){
    const map = {home:['trees', 'Forest'], train:['dumbbell', 'Train'], progress:['chart', 'Progress']};
    $$('#tabbar .tab').forEach(b => {
      const [icn, label] = map[b.dataset.tab] || ['info', ''];
      b.innerHTML = b.classList.contains('fab') ? `<span class="tab-fab">${ic(icn)}</span><span>${label}</span>` : `${ic(icn)}<span>${label}</span>`;
    });
  },
  /* resume bar + tab dot; called after every render and every tick */
  updateChrome(){
    this._sysBanner();
    const slot = document.getElementById('resume-slot');
    const cdef = (Router.cur() && Router.defs[Router.cur().name]) || {};
    const showResume = !!(S.active) && !(Router.cur() && Router.cur().name === 'workout') && !cdef.full && !cdef.hideResume;
    document.body.classList.toggle('has-resume', showResume);
    if(!showResume){ if(slot.firstChild) slot.innerHTML = ''; return; }
    const a = S.active;
    const done = sum(a.ex, e => e.sets.filter(s => s.done).length), total = sum(a.ex, e => e.sets.length);
    const restLeft = a.restEnd ? Math.round((a.restEnd - Date.now()) / 1000) : null;
    const timeTxt = (a.past || a.editingId) ? D.rel(a.date || D.today()) : F.clock(Workout.elapsed());
    const sub = restLeft != null && restLeft > -600 ? (restLeft > 0 ? 'Rest ' + F.clock(restLeft) : 'Rest over · +' + F.clock(-restLeft)) : (done + '/' + total + ' sets · ' + timeTxt);
    const title = a.editingId ? 'Editing: ' + a.name : a.name;
    let bar = slot.querySelector('.resume-bar');
    if(!bar){
      slot.innerHTML = `<div class="resume-bar"><span class="resume-dot"></span><div class="grow" style="min-width:0"><div class="rb-title ellipsis"></div><div class="rb-sub num"></div></div><button class="btn primary sm" data-act="app:resume">${ic('play')}Resume</button></div>`;
      bar = slot.querySelector('.resume-bar');
    }
    const t = bar.querySelector('.rb-title'), sb = bar.querySelector('.rb-sub');
    if(t.textContent !== title) t.textContent = title;
    if(sb.textContent !== sub) sb.textContent = sub;
    bar.classList.toggle('rest-over', restLeft != null && restLeft <= 0 && restLeft > -600);
  },
  /* persistent warning when nothing can be saved */
  _sysBanner(){
    let el = document.getElementById('sys-banner');
    const msg = !Store.storageOk ? 'Storage is blocked here (private browsing?) — workouts won’t be saved.' : ((Store.quotaHit || Store.heldNow()) ? 'Storage is full — new data isn’t being saved.' : (Store.loadFailed ? 'Your saved data couldn’t be read — nothing is being saved until you choose what to do.' : ''));
    if(!msg){ if(el) el.remove(); return; }
    if(!el){ el = document.createElement('div'); el.id = 'sys-banner'; el.className = 'sys-banner'; document.getElementById('app').prepend(el); }
    const html = `${ic('warn')}<span>${esc(msg)}</span>${Store.loadFailed ? '<button data-act="app:recover">Fix</button>' : ((Store.quotaHit || Store.heldNow()) ? '<button data-act="app:backup">Back up</button>' : '')}`;
    if(el.innerHTML !== html) el.innerHTML = html;
  },
  /* shown when saved data could not be parsed at launch */
  recover(){
    const snap = Store.getSnapshot();
    UI.sheet({title:'We couldn’t read your saved data', dismissible:false, body: `
      <p class="muted mb-3">Something damaged the data stored on this device. ${Store.loadFailed && Store.loadFailed.key ? 'A copy of it was kept aside, untouched.' : ''} Nothing is saved until you pick an option.</p>
      <div class="stack-sm">
        ${snap && snap.state ? `<button class="btn primary block" data-act="app:recoverSnap">${ic('refresh')}Restore safety copy (${esc(D.rel(D.fromTs(snap.at)))})</button>` : ''}
        <button class="btn ${snap && snap.state ? 'outline' : 'primary'} block" data-act="app:recoverImport">${ic('upload')}Import a backup file</button>
        <button class="btn outline block" data-act="app:recoverCopy">${ic('clipboard')}Copy the damaged data (for support)</button>
        <button class="btn ghost block" data-act="app:recoverFresh">Start fresh</button>
      </div>`});
  },
  scrollHeader(){
    const h = document.querySelector('#view .hdr');
    if(h) h.classList.toggle('scrolled', window.scrollY > 4);
    /* the strip of Progress and the Log (UI.hub in .pg-segbar) sticks under the title: mark it when it is stuck */
    const bar = document.querySelector('#view .pg-segbar');
    if(bar){ const top = parseFloat(getComputedStyle(bar).top) || 0; bar.classList.toggle('pg-stuck', window.scrollY > 4 && bar.getBoundingClientRect().top <= top + 0.5); }
  },
};
Act.on({
  'app:resume': () => Workout.resume(),
  'app:backup': () => Backup.run(),
  'app:recover': () => App.recover(),
  'app:recoverSnap': async (el) => {
    const ov = UI._ovFor(el);
    if(!Store.getSnapshot()){ UI.toast('No safety copy found', {type:'err'}); return; }
    if(!(Store.loadFailed && Store.loadFailed.key) && !(await UI.confirm({title:'Restore over the unreadable data?', msg:'There wasn’t room to keep a copy of the unreadable data — restoring the safety copy will erase it. Use “Copy the damaged data” first if you want to keep it.', ok:'Restore', danger:true}))) return;
    if(Store.restoreSnapshot()){ if(ov) ov.close(); UI.toast('Safety copy restored', {type:'ok'}); Router.tab('home'); }
    else UI.alert({title:'Nothing was changed', msg: Store.storageOk ? 'There is not enough room on this phone to bring the safety copy back. Copy the damaged data first if you want to keep it, free some space, then try again.' : 'This browser is blocking storage, so the safety copy cannot be brought back here.', icon:'warn'});
  },
  'app:recoverImport': async (el) => {
    const text = await Files.pickText(); if(!text) return;
    let parsed; try{ parsed = Store.parseImport(text); }catch(e){ UI.alert({title:'Can’t import this', msg: e.message, icon:'warn'}); return; }
    if(!(Store.loadFailed && Store.loadFailed.key) && !(await UI.confirm({title:'Import over the unreadable data?', msg:'There wasn’t room to keep a copy of the unreadable data — importing the backup will erase it. Use “Copy the damaged data” first if you want to keep it.', ok:'Import', danger:true}))) return;
    /* a backup that cannot be stored changes nothing (applyImport puts everything back): say why and stay here */
    try{ Store.applyImport(parsed, 'replace'); }
    catch(e){ UI.alert({title:'Nothing was imported', msg: (e && e.message) || 'The backup could not be imported.', icon:'warn'}); return; }
    const ov = UI._ovFor(el); if(ov) ov.close();
    UI.toast('Backup imported — ' + plural(S.sessions.length, 'workout'), {type:'ok'}); Router.tab('home');
  },
  'app:recoverCopy': async () => {
    let raw = null; try{ raw = (Store.loadFailed && Store.loadFailed.key) ? localStorage.getItem(Store.loadFailed.key) : localStorage.getItem(STORE_KEY); }catch(e){}
    const ok = raw ? await Files.copy(raw) : false;
    UI.toast(ok ? 'Copied — paste it into a note or email to keep it' : 'Couldn’t copy the data', {type: ok ? 'ok' : 'err'});
  },
  'app:recoverFresh': async (el) => {
    const kept = !!(Store.loadFailed && Store.loadFailed.key);
    if(!(await UI.confirm({title:'Start fresh?', msg: kept ? 'Your unreadable data stays stored aside on this device, but the app will start empty.' : 'There wasn’t room to keep a copy of the unreadable data — starting fresh will erase it. Use “Copy the damaged data” first if you want to keep it.', ok:'Start fresh', danger:true}))) return;
    const ov = UI._ovFor(el); if(ov) ov.close();
    Store.resolveLoadFailure(); S.profile.onboarded = false; Store.commit(); Router.replace(Router.defs.onboarding ? 'onboarding' : 'home');
  },
});
App._afterBoot.push(() => { if(Store.loadFailed) App.recover(); });

/* ============ text direction ============
   The app is left-to-right, but the owner's own words (routine and exercise names, notes) may be Hebrew or Arabic.
   Every element that can cut its text short gets dir="auto", so a name that starts right-to-left is cut at its END,
   like an English one. Without it the beginning is what disappears. (unicode-bidi:plaintext in CSS is not enough:
   Safari then draws the "…" on top of the first letters; measured in WebKitGTK.) Fields for words get it too, so
   punctuation lands on the correct side while typing. The places are read from the style sheet itself: every rule
   with text-overflow:ellipsis or a line clamp. body{text-align:left} keeps such a name on the left, like the rest. */
const Bidi = {
  sel: '',
  init(){
    const out = [];
    const walk = (list) => { for(const r of list){
      if(r.selectorText){ const st = r.style; if(st && (st.textOverflow === 'ellipsis' || st.getPropertyValue('-webkit-line-clamp'))) out.push(r.selectorText); }
      else if(r.cssRules) walk(r.cssRules);
    } };
    try{ for(const sh of document.styleSheets){ let rules = null; try{ rules = sh.cssRules; }catch(e){} if(rules) walk(rules); } }catch(e){}
    out.push('input[type="text"]', 'input:not([type])', 'textarea');
    const ok = [...new Set(out)].filter(x => { try{ document.querySelector(x); return true; }catch(e){ return false; } });
    this.sel = ok.join(',');
    if(!this.sel || typeof MutationObserver === 'undefined') return;
    this.mark(document.body);
    new MutationObserver(recs => { for(const r of recs) for(const n of r.addedNodes) if(n.nodeType === 1) this.mark(n); })
      .observe(document.body, {childList: true, subtree: true});
  },
  mark(root){
    try{
      if(root.matches(this.sel) && !root.hasAttribute('dir')) root.setAttribute('dir', 'auto');
      const all = root.querySelectorAll(this.sel);
      for(let i = 0; i < all.length; i++) if(!all[i].hasAttribute('dir')) all[i].setAttribute('dir', 'auto');
    }catch(e){}
  },
};
try{ Bidi.init(); }catch(e){ logError(e, 'bidi'); }
window.addEventListener('scroll', () => App.scrollHeader(), {passive:true});
window.addEventListener('error', (e) => logError(e.error || e.message, 'window'));
window.addEventListener('unhandledrejection', (e) => logError(e.reason, 'promise'));
