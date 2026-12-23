/* =====================================================================
   SUN — "follow the sun" maths (sun and moon position, sun times, sky state,
   time zone -> approximate place). No clock reads, no network, no permission.
   =====================================================================
 *
 *
 * Every function is pure: it takes the instant as a Date (or a number of
 * milliseconds) and never reads the clock. The only functions that touch the environment are
 * detectZone() and zoneOffsets(year) at the bottom, and they read the time zone, not the time.
 *
 * Sources of the maths (formulas only, no code was copied):
 *  - Sun: the NOAA Solar Calculator equations (U.S. Government work, public domain), which are the
 *    low-accuracy solar theory of Jean Meeus, "Astronomical Algorithms" 2nd ed., chapter 25.
 *  - Sidereal time, horizontal coordinates, refraction: Meeus chapters 12, 13 and 16.
 *  - Moon: the largest periodic terms of Meeus chapter 47 (14 in longitude, 8 in latitude, 5 in
 *    distance) and the illuminated-fraction formulas of chapter 48.
 *  - Time zone table: zone.tab of the IANA tz database (public domain), see tools/build-tz.mjs.
 * Checked numerically against suncalc 2.1.4 (BSD-2-Clause, V. Agafonkin): dev/tools/test-sun.mjs.
 *
 * Conventions: latitude north-positive, longitude east-positive, all angles in degrees.
 * "altitude" is the geometric (airless) altitude of the centre of the disc; the standard thresholds
 * (-0.833 sunrise/sunset, -6 civil twilight) are defined for it. "apparentAltitude" adds refraction.
 */
const Sun = (() => {
'use strict';
const {PI, sin, cos, tan, asin, acos, atan2, floor, round, min, max} = Math;
const RAD = PI / 180;
const DAY = 864e5;                 // milliseconds per day
const J2000 = 946728e6;            // 2000-01-01T12:00:00Z as Unix milliseconds
const DELTA_T = 69 / 86400;        // TT - UT in days (69 s; within 5 s for 2010-2040, effect < 0.01 deg on the moon)
const SUN_KM = 149598000;          // mean Earth-Sun distance
const EARTH_KM = 6378.14;          // equatorial radius, for the moon's parallax

const mod = (x, m) => ((x % m) + m) % m;
const wrap180 = x => mod(x + 180, 360) - 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** Hermite step from 0 at x=a to 1 at x=b (a may be larger than b). */
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Days since J2000.0 (UT) of a Date or a millisecond timestamp. */
const toDays = date => (+date - J2000) / DAY;
const fromDays = d => new Date(d * DAY + J2000);

// ---------------------------------------------------------------------------------------------
// Sun and moon coordinates
// ---------------------------------------------------------------------------------------------

/** Apparent geocentric coordinates of the sun. d = UT days since J2000. Angles in radians. */
function sunCoords(d) {
    const T = (d + DELTA_T) / 36525;
    const L0 = 280.46646 + T * (36000.76983 + T * 0.0003032);            // mean longitude, deg
    const M = (357.52911 + T * (35999.05029 - T * 0.0001537)) * RAD;      // mean anomaly
    const C = (1.914602 - T * (0.004817 + T * 0.000014)) * sin(M) +       // equation of the centre, deg
        (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
    const om = (125.04 - 1934.136 * T) * RAD;                             // moon's ascending node
    const dpsi = -0.00478 * sin(om);                                      // nutation in longitude, deg
    const lon = (L0 + C - 0.00569 + dpsi) * RAD;                          // apparent longitude
    const eps = (23.439291 - T * (0.0130042 + T * (1.6e-7 - T * 5.04e-7)) + 0.00256 * cos(om)) * RAD;
    return {
        lon, eps, dpsi,
        ra: atan2(cos(eps) * sin(lon), cos(lon)),
        dec: asin(sin(eps) * sin(lon))
    };
}

/** Apparent geocentric coordinates of the moon (truncated Meeus ch. 47). Angles in radians, dist in km. */
function moonCoords(d, sun) {
    const T = (d + DELTA_T) / 36525;
    const D = (297.8501921 + 445267.1114034 * T) * RAD;   // mean elongation
    const M = (357.5291092 + 35999.0502909 * T) * RAD;    // sun's mean anomaly
    const N = (134.9633964 + 477198.8675055 * T) * RAD;   // moon's mean anomaly (M')
    const F = (93.272095 + 483202.0175233 * T) * RAD;     // argument of latitude
    const lon = (218.3164477 + 481267.88123421 * T + sun.dpsi +
        6.288774 * sin(N) + 1.274027 * sin(2 * D - N) + 0.658314 * sin(2 * D) + 0.213618 * sin(2 * N) -
        0.185116 * sin(M) - 0.114332 * sin(2 * F) + 0.058793 * sin(2 * D - 2 * N) +
        0.057066 * sin(2 * D - M - N) + 0.053322 * sin(2 * D + N) + 0.045758 * sin(2 * D - M) -
        0.040923 * sin(M - N) - 0.03472 * sin(D) - 0.030383 * sin(M + N) + 0.015327 * sin(2 * D - 2 * F)) * RAD;
    const lat = (5.128122 * sin(F) + 0.280602 * sin(N + F) + 0.277693 * sin(N - F) + 0.173237 * sin(2 * D - F) +
        0.055413 * sin(2 * D - N + F) + 0.046271 * sin(2 * D - N - F) + 0.032573 * sin(2 * D + F) +
        0.017198 * sin(2 * N + F)) * RAD;
    const dist = 385000.56 - 20905.355 * cos(N) - 3699.111 * cos(2 * D - N) - 2955.968 * cos(2 * D) -
        569.925 * cos(2 * N) + 246.158 * cos(2 * D - 2 * N);
    const e = sun.eps;
    return {
        lon, lat, dist,
        ra: atan2(sin(lon) * cos(e) - tan(lat) * sin(e), cos(lon)),
        dec: asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon))
    };
}

/** Local apparent hour angle in radians (not wrapped) of an object with right ascension ra. */
function hourAngle(d, lng, sun, ra) {
    const T = d / 36525;
    const gast = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T + sun.dpsi * cos(sun.eps);
    return (gast + lng) * RAD - ra;
}

const altOf = (H, phi, dec) => asin(sin(phi) * sin(dec) + cos(phi) * cos(dec) * cos(H));
/** Azimuth in degrees clockwise from north (0 N, 90 E, 180 S, 270 W). */
const azOf = (H, phi, dec) => mod(atan2(sin(H), cos(H) * sin(phi) - tan(dec) * cos(phi)) / RAD + 180, 360);

/** Atmospheric refraction in degrees for a geometric altitude in degrees (Saemundsson, Meeus 16.4). */
function refraction(alt) {
    const h = max(alt, -1); // the formula is meant for objects near or above the horizon
    return 1.02 / tan((h + 10.3 / (h + 5.11)) * RAD) / 60;
}

/** Geometric altitude of the sun's centre in degrees, from UT days since J2000 (inner loop of the solvers). */
function sunAltDays(d, lat, lng) {
    const s = sunCoords(d);
    return altOf(hourAngle(d, lng, s, s.ra), lat * RAD, s.dec) / RAD;
}

/** Geometric altitude of the sun's centre in degrees: negative below the horizon. */
function sunAltitude(date, lat, lng) {
    return sunAltDays(toDays(date), lat, lng);
}

/**
 * Position of the sun.
 * @returns {{altitude:number, apparentAltitude:number, azimuth:number, declination:number,
 *            hourAngle:number, rising:boolean}} degrees; hourAngle is in (-180, 180], negative before
 *            solar noon; rising is true from solar midnight to solar noon.
 */
function sunPosition(date, lat, lng) {
    const d = toDays(date), s = sunCoords(d), phi = lat * RAD;
    const H = hourAngle(d, lng, s, s.ra);
    const altitude = altOf(H, phi, s.dec) / RAD;
    const ha = wrap180(H / RAD);
    return {
        altitude,
        apparentAltitude: altitude + refraction(altitude),
        azimuth: azOf(H, phi, s.dec),
        declination: s.dec / RAD,
        hourAngle: ha,
        rising: ha < 0
    };
}

// ---------------------------------------------------------------------------------------------
// Sun times
// ---------------------------------------------------------------------------------------------

/** Standard altitudes in degrees. */
const ALT = {horizon: -0.833, civil: -6, nautical: -12, golden: 6};

const sunHourAngleDeg = (d, lng) => { const s = sunCoords(d); return wrap180(hourAngle(d, lng, s, s.ra) / RAD); };

/** Bisection for the instant in [a, b] (days) where the sun's altitude equals h0; NaN when it does not cross. */
function crossing(lat, lng, h0, a, b, fa, fb) {
    fa -= h0; fb -= h0;
    if (!(fa * fb < 0)) return NaN;
    for (let i = 0; i < 28; i++) {            // 12 h / 2^28 = 0.16 ms
        const m = (a + b) / 2, fm = sunAltDays(m, lat, lng) - h0;
        if (fa * fm <= 0) b = m; else { a = m; fa = fm; }
    }
    return (a + b) / 2;
}

/**
 * Sun events of the solar day that contains `date` (from one solar midnight to the next).
 * To get the events of a calendar day, pass local noon of that day.
 *
 * Every event is a Date, or null when the sun does not reach that altitude in this solar day.
 *   nadir          solar midnight that starts the day        nextNadir   the one that ends it
 *   nauticalDawn   -12 rising      nauticalDusk  -12 setting
 *   dawn           -6 rising (civil dawn)        dusk  -6 setting (civil dusk)
 *   sunrise        -0.833 rising   sunset        -0.833 setting
 *   goldenHourEnd  +6 rising       goldenHour    +6 setting
 *   solarNoon      upper transit
 * Extras: noonAltitude and nadirAltitude in degrees, dayLength in ms (sunrise to sunset),
 *   polar: 'day' (sun never sets), 'night' (sun never rises) or null,
 *   noDarkness: true when the sun never goes below -6 (white nights or polar day).
 */
function sunTimes(date, lat, lng) {
    const d0 = toDays(date);
    let tr = d0 - sunHourAngleDeg(d0, lng) / 360;                       // transit of this solar day
    for (let i = 0; i < 3; i++) tr -= sunHourAngleDeg(tr, lng) / 360;
    const lower = t => { for (let i = 0; i < 3; i++) t -= wrap180(sunHourAngleDeg(t, lng) - 180) / 360; return t; };
    const n1 = lower(tr - 0.5), n2 = lower(tr + 0.5);
    const a1 = sunAltDays(n1, lat, lng), aT = sunAltDays(tr, lat, lng), a2 = sunAltDays(n2, lat, lng);
    const up = h => { const t = crossing(lat, lng, h, n1, tr, a1, aT); return t === t ? fromDays(t) : null; };
    const down = h => { const t = crossing(lat, lng, h, tr, n2, aT, a2); return t === t ? fromDays(t) : null; };
    const sunrise = up(ALT.horizon), sunset = down(ALT.horizon);
    const lowest = min(a1, a2);
    return {
        nadir: fromDays(n1),
        nauticalDawn: up(ALT.nautical),
        dawn: up(ALT.civil),
        sunrise,
        goldenHourEnd: up(ALT.golden),
        solarNoon: fromDays(tr),
        goldenHour: down(ALT.golden),
        sunset,
        dusk: down(ALT.civil),
        nauticalDusk: down(ALT.nautical),
        nextNadir: fromDays(n2),
        noonAltitude: aT,
        nadirAltitude: lowest,
        dayLength: sunrise && sunset ? sunset - sunrise : aT > ALT.horizon && lowest > ALT.horizon ? DAY : aT <= ALT.horizon ? 0 : null,
        polar: sunrise || sunset ? null : aT > ALT.horizon ? 'day' : 'night',
        noDarkness: lowest >= ALT.civil
    };
}

/**
 * The next sun event after `date`: {name, at} with name one of dawn, sunrise, goldenHourEnd,
 * solarNoon, goldenHour, sunset, dusk. Looks up to two solar days ahead, so it also answers
 * "when does the sun come back" in most places; returns null in the middle of a polar season.
 */
function nextSunEvent(date, lat, lng) {
    const names = ['dawn', 'sunrise', 'goldenHourEnd', 'solarNoon', 'goldenHour', 'sunset', 'dusk'];
    let t = sunTimes(date, lat, lng);
    for (let k = 0; k < 3; k++) {
        let best = null;
        for (const name of names) if (t[name] && t[name] > date && (!best || t[name] < best.at)) best = {name, at: t[name]};
        if (best) return best;
        t = sunTimes(new Date(+t.nextNadir + DAY / 2), lat, lng);
    }
    return null;
}

// ---------------------------------------------------------------------------------------------
// Moon
// ---------------------------------------------------------------------------------------------

const MOON_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous',
    'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];

/**
 * Phase of the moon from the instant alone (no location needed).
 * @returns {{fraction:number, phase:number, waxing:boolean, age:number, name:string, limbAngle:number}}
 *   fraction  illuminated fraction of the disc, 0..1
 *   phase     position in the cycle, 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter
 *   waxing    true from new to full
 *   age       days since new moon (mean cycle 29.53 days)
 *   limbAngle position angle of the middle of the bright limb, degrees eastward from celestial north
 */
function moonPhase(date) {
    const d = toDays(date), s = sunCoords(d), m = moonCoords(d, s);
    const elong = acos(clamp(cos(m.lat) * cos(m.lon - s.lon), -1, 1));
    const inc = atan2(SUN_KM * sin(elong), m.dist - SUN_KM * cos(elong));
    const phase = mod((m.lon - s.lon) / (2 * PI), 1);
    return {
        fraction: (1 + cos(inc)) / 2,
        phase,
        waxing: phase < 0.5,
        age: phase * 29.530588853,
        name: MOON_NAMES[round(phase * 8) % 8],
        limbAngle: mod(atan2(cos(s.dec) * sin(s.ra - m.ra),
            sin(s.dec) * cos(m.dec) - cos(s.dec) * sin(m.dec) * cos(s.ra - m.ra)) / RAD, 360)
    };
}

/**
 * Position of the moon for an observer (parallax included; accuracy about 0.1 degree).
 * @returns {{altitude:number, apparentAltitude:number, azimuth:number, distance:number,
 *            declination:number, hourAngle:number, parallacticAngle:number}} degrees and km
 */
function moonPosition(date, lat, lng) {
    const d = toDays(date), s = sunCoords(d), m = moonCoords(d, s), phi = lat * RAD;
    const H = hourAngle(d, lng, s, m.ra);
    const geo = altOf(H, phi, m.dec);
    const altitude = (geo - asin(EARTH_KM / m.dist * cos(geo))) / RAD;
    return {
        altitude,
        apparentAltitude: altitude + refraction(altitude),
        azimuth: azOf(H, phi, m.dec),
        distance: m.dist,
        declination: m.dec / RAD,
        hourAngle: wrap180(H / RAD),
        parallacticAngle: atan2(sin(H), tan(phi) * cos(m.dec) - sin(m.dec) * cos(H)) / RAD
    };
}

// ---------------------------------------------------------------------------------------------
// Phases, colour scheme and the continuous sky state
// ---------------------------------------------------------------------------------------------

/** Named phase from the sun's geometric altitude: night below -6, day from +6, dawn/dusk between. */
function phaseAt(altitude, rising) {
    return altitude < ALT.civil ? 'night' : altitude >= ALT.golden ? 'day' : rising ? 'dawn' : 'dusk';
}

/** Light while the upper edge of the sun is above the horizon (altitude >= -0.833), dark otherwise. */
function schemeAt(altitude) {
    return altitude >= ALT.horizon ? 'light' : 'dark';
}

/** Finer label for copy and illustration: night, first-light, sunrise, day, golden-hour, afterglow. */
function subPhaseAt(altitude, rising) {
    const p = phaseAt(altitude, rising);
    if (p === 'dawn') return altitude < ALT.horizon ? 'first-light' : 'sunrise';
    if (p === 'dusk') return altitude < ALT.horizon ? 'afterglow' : 'golden-hour';
    return p;
}

/**
 * Theme decision with hysteresis. Pure reducer: feed it the previous result and the current sun.
 *   prev     the object this function returned last time, or null on the first call / after a resume
 *   altitude geometric sun altitude in degrees, rising: boolean (sunPosition gives both)
 *   nowMs    the instant as a millisecond timestamp
 *   opts     {band: degrees of dead band on each side of a boundary (default 0.3),
 *             dwellMs: minimum time between two automatic light/dark flips (default 20 min)}
 * @returns {{scheme:'light'|'dark', phase:'night'|'dawn'|'day'|'dusk', schemeSince:number,
 *            changed:boolean, schemeChanged:boolean}}
 */
function nextTheme(prev, altitude, rising, nowMs, opts) {
    const band = opts && opts.band != null ? opts.band : 0.3;
    const dwell = opts && opts.dwellMs != null ? opts.dwellMs : 12e5;
    if (!prev) {
        return {scheme: schemeAt(altitude), phase: phaseAt(altitude, rising), schemeSince: nowMs, changed: true, schemeChanged: true};
    }
    const over = (wasOver, limit) => altitude > (wasOver ? limit - band : limit + band); // Schmitt trigger
    let scheme = over(prev.scheme === 'light', ALT.horizon) ? 'light' : 'dark';
    if (scheme !== prev.scheme && nowMs - prev.schemeSince < dwell) scheme = prev.scheme;
    const phase = !over(prev.phase !== 'night', ALT.civil) ? 'night' : over(prev.phase === 'day', ALT.golden) ? 'day' : rising ? 'dawn' : 'dusk';
    const schemeChanged = scheme !== prev.scheme;
    return {scheme, phase, schemeSince: schemeChanged ? nowMs : prev.schemeSince, changed: schemeChanged || phase !== prev.phase, schemeChanged};
}

/** Semi-diurnal arc in degrees (hour angle at which an object of declination dec crosses altitude h0). */
function semiArc(lat, dec, h0) {
    const c = (sin(h0 * RAD) - sin(lat * RAD) * sin(dec * RAD)) / (cos(lat * RAD) * cos(dec * RAD));
    return c >= 1 ? 0 : c <= -1 ? 180 : acos(c) / RAD;
}

/**
 * Continuous description of the sky for a landscape renderer. Everything is a smooth function of
 * the instant, so it can be called every minute (or for every frame of a time-lapse preview).
 *
 * Numbers between 0 and 1:
 *   night     night-ness: 0 in daylight (sun above +4), about 0.16 at sunset, 0.68 at civil dusk, 1 from -12 down
 *   daylight  1 - night
 *   warm      warm-ness: sunrise/sunset glow, 1 between -1.5 and +0.5, fades to 0 at -8 and at +10
 *   stars     0 until the sun is 4 below the horizon, 1 from -12 down
 *   moonlight illuminated fraction of the moon scaled by how high it is (0 when it is down)
 * Scene positions (sun and moon):
 *   x   0 where the body rises, 0.5 at its highest, 1 where it sets; linear in time. The body moves
 *       left to right in the northern hemisphere (the viewer faces south) and right to left in the
 *       southern. Outside 0..1 the body is below the horizon (clamp it for the glow).
 *   y   altitude as a share of the highest the sun ever gets at this latitude (summer-solstice noon);
 *       0 on the horizon, negative below it.
 *   up  true while the upper edge is above the horizon
 * Moon extras: fraction, phase, waxing, name, and rotation: clockwise degrees, on screen, from
 *   straight up to the middle of the bright limb (0 lit side up, 90 right, 180 down, 270 left).
 */
function skyState(date, lat, lng) {
    const s = sunPosition(date, lat, lng), m = moonPosition(date, lat, lng), p = moonPhase(date);
    const alt = s.altitude, dir = lat < 0 ? -1 : 1;
    const top = min(90, 90 - Math.abs(lat) + 23.44);
    const place = (ha, arc) => 0.5 + 0.5 * dir * ha / (arc > 1 ? arc : 90);
    const night = smoothstep(4, -12, alt);
    return {
        altitude: alt,
        azimuth: s.azimuth,
        rising: s.rising,
        phase: phaseAt(alt, s.rising),
        subPhase: subPhaseAt(alt, s.rising),
        scheme: schemeAt(alt),
        night,
        daylight: 1 - night,
        warm: smoothstep(-8, -1.5, alt) * (1 - smoothstep(0.5, 10, alt)),
        stars: smoothstep(-4, -12, alt),
        moonlight: p.fraction * smoothstep(-1, 20, m.altitude),
        sun: {
            x: place(s.hourAngle, semiArc(lat, s.declination, ALT.horizon)),
            y: s.apparentAltitude / top,
            altitude: alt,
            up: alt >= ALT.horizon
        },
        moon: {
            x: place(m.hourAngle, semiArc(lat, m.declination, 0.125)),
            y: m.apparentAltitude / top,
            altitude: m.altitude,
            up: m.altitude >= ALT.horizon,
            fraction: p.fraction,
            phase: p.phase,
            waxing: p.waxing,
            name: p.name,
            rotation: mod(m.parallacticAngle - p.limbAngle, 360)
        }
    };
}

// ---------------------------------------------------------------------------------------------
// Where is the user? IANA time zone -> approximate coordinates (no permission, no network)
// ---------------------------------------------------------------------------------------------

/* Packed table built by tools/build-tz.mjs from zone.tab of the tz database (public domain).
 * "Region:Name#####,Name#####|Region:..." where ##### is 5 base-36 digits:
 *   n = round((lat + 90) * 10) * 3601 + round((lng + 180) * 10)        (0.1 degree resolution)
 */
const TZ_PACKED = 'Africa:Abidjan21lbd,Accra21toi,Addis_Ababa24gg9,Algiers2pwm3,Asmara29bi2,Asmera29bi2,Bamako27awb,Bangui20whe,Banjul27x25,Bissau26olz,Blantyre1lbcc,Brazzaville1u6q2,Bujumbura1uvu8,Cairo2kqo2,Casablanca2nie9,Ceuta2p7ji,Conakry24txu,Dakar28ue9,Dar_es_Salaam1s9g1,Djibouti26gq8,Douala20o2u,El_Aaiun2ihqw,Freetown2425p,Gaborone1eird,Harare1jrqp,Johannesburg1dabi,Juba21ah5,Kampala1xqo3,Khartoum29jsd,Kigali1w1iu,Kinshasa1u6q2,Lagos22ipr,Libreville1xt9r,Lome227l1,Luanda1qpo8,Lubumbashi1oh7e,Lusaka1lmel,Malabo20fqi,Maputo1dfwu,Maseru1aqmg,Mbabane1d7kc,Mogadishu1z4s7,Monrovia22d1r,Nairobi1wi8v,Ndjamena26uek,Niamey27x7c,Nouakchott2bgvm,Ouagadougou272m1,Porto-Novo22ipj,Sao_Tome1xqgy,Tripoli2mwbt,Tunis2pwo2,Windhoek1g29h|America:Adak31isc,Anchorage38ped,Anguilla2bjaj,Antigua2aoql,Araguaina1rxnm,Argentina/Buenos_Aires16s96,Argentina/Catamarca1bhot,Argentina/Cordoba1994g,Argentina/Jujuy1et65,Argentina/La_Rioja1asoa,Argentina/Mendoza183er,Argentina/Rio_Gallegos0tntg,Argentina/Salta1echy,Argentina/San_Juan196b8,Argentina/San_Luis17sbc,Argentina/Tucuman1csxg,Argentina/Ushuaia0r6wt,Aruba274v1,Asuncion1dyny,Atikokan2z5b4,Bahia1ngkp,Bahia_Banderas2dj7k,Barbados27lm3,Belem1wet5,Belize2aznd,Blanc-Sablon315tf,Boa_Vista1znex,Bogota211bp,Boise2v4mu,Buenos_Aires16s96,Cambridge_Bay3et90,Campo_Grande1hqu6,Cancun2dror,Caracas25lbc,Catamarca1bhot,Cayenne219tu,Cayman2cdpr,Chicago2ttmb,Chihuahua2jjxh,Ciudad_Juarez2ly28,Coral_Harbour2z5b4,Cordoba1994g,Costa_Rica254ie,Coyhaique0yaib,Creston2zdga,Cuiaba1lg73,Curacao26wj8,Danmarkshavn3krv5,Dawson3ay23,Dawson_Creek34jl4,Denver2s4cv,Detroit2u4rp,Dominica29aq7,Edmonton32uid,Eirunepe1sbdq,El_Salvador28221,Fort_Nelson36ux9,Fortaleza1umza,Glace_Bay2x5b7,Godthab3b1ih,Goose_Bay32ml1,Grand_Turk2e2x8,Grenada26tt8,Guadeloupe29zqf,Guatemala28r1x,Guayaquil1vsc8,Guyana22qkq,Halifax2vzlr,Havana2fbaj,Hermosillo2jxs9,Indiana/Indianapolis2s7a4,Indiana/Knox2tcyf,Indiana/Marengo2r4dp,Indiana/Petersburg2r75g,Indiana/Tell_City2qt9g,Indiana/Vevay2rcq4,Indiana/Vincennes2rcpg,Indiana/Winamac2t7ed,Indianapolis2s7a4,Inuvik3e6su,Iqaluit3anho,Jamaica2bdmo,Jujuy1et65,Juneau36gxv,Kentucky/Louisville2r1lt,Kentucky/Monticello2pvxo,Kralendijk26wjf,La_Paz1kr3i,Lima1o82a,Los_Angeles2nsnn,Louisville2r1lt,Lower_Princes2bgij,Maceio1q0ae,Managua26wef,Manaus1v3hh,Marigot2bgii,Martinique28ra3,Matamoros2he73,Mazatlan2fdvw,Mendoza183er,Menominee2waj7,Merida2dovy,Metlakatla3401r,Mexico_City2cgcv,Miquelon2xucg,Moncton2x2ht,Monterrey2hbea,Montevideo16jxp,Montreal2wlr7,Montserrat2admd,Nassau2guwi,New_York2swdr,Nipigon2zaw3,Nome3b8yz,Noronha1uk8y,North_Dakota/Beulah2xzjv,North_Dakota/Center2xtzy,North_Dakota/New_Salem2xlnu,Nuuk3b1ih,Ojinaga2kbq8,Panama24fjf,Pangnirtung3ci74,Paramaribo21yta,Phoenix2n995,Port-au-Prince2brk2,Port_of_Spain25qww,Porto_Velho1qp2t,Puerto_Rico2brls,Punta_Arenas0si4k,Rainy_River2z2i9,Rankin_Inlet39yav,Recife1rbj3,Regina30dny,Resolute3j4xf,Rio_Branco1prpe,Santa_Isabel2kv3i,Santarem1vmz3,Santiago17pi3,Santo_Domingo2brkq,Sao_Paulo1fcrj,Scoresbysund3fwsh,Shiprock2pvr1,Sitka35mdb,St_Barthelemy2bayj,St_Johns2y89l,St_Kitts2auae,St_Lucia28aly,St_Thomas2bou3,St_Vincent27odo,Swift_Current30av1,Tegucigalpa28d6p,Thule3klx6,Thunder_Bay2yu7o,Tijuana2mk7j,Toronto2v7p3,Tortola2brm7,Vancouver2ziyi,Whitehorse38bmc,Winnipeg2zztw,Yakutat37e8q,Yellowknife39psm|Antarctica:Casey0icra,Davis0gklm,DumontDUrville0i1vd,Macquarie0rh01,Mawson0hc9p,McMurdo09hno,Palmer0jh37,Rothera0hb9b,South_Pole001e0,Syowa0g96u,Troll0dxjp,Vostok090ix|Arctic:Longyearbyen3lph4|Asia:Aden27e34,Almaty2uxsf,Amman2m7hv,Anadyr3bjyb,Aqtau2vuxc,Aqtobe30c4v,Ashgabat2quds,Atyrau2xv6i,Baghdad2nagm,Bahrain2hw0e,Baku2sp03,Bangkok286ar,Barnaul32qh4,Beirut2noaa,Bishkek2umnn,Brunei21b4a,Calcutta2evxt,Chita31ql0,Choibalsan2yng6,Chongqing2kdcu,Colombo22uf4,Damascus2nd6e,Dhaka2ftap,Dili1qyvj,Dubai2h1he,Dushanbe2rb4u,Famagusta2olm7,Gaza2ltlc,Harbin2wvmx,Hebron2ltli,Ho_Chi_Minh25uzn,Hong_Kong2eqkx,Hovd2ykht,Irkutsk31w2i,Jakarta1sqmy,Jayapura1vlpe,Jerusalem2m1xm,Kabul2o57t,Kamchatka32fxt,Karachi2gqgk,Kashgar2s073,Kathmandu2iwee,Katmandu2iwee,Khandyga39xa3,Kolkata2evxt,Krasnoyarsk34qsc,Kuala_Lumpur1zzs5,Kuching1yre3,Kuwait2k4kh,Macau2ensp,Magadan37j9g,Makassar1tlar,Manila28soo,Muscat2fq9u,Nicosia2ooe2,Novokuznetsk331m5,Novosibirsk33yxb,Omsk33yuo,Oral3113i,Phnom_Penh26h7d,Pontianak1xixd,Pyongyang2rmos,Qatar2h1gc,Qostanay32krg,Qyzylorda2w3dn,Rangoon2ahme,Riyadh2ghyt,Saigon25uzn,Sakhalin2xt3p,Samarkand2s5ol,Seoul2qjsq,Shanghai2llxf,Singapore1yj08,Srednekolymsk3dmsg,Taipei2gwfq,Tashkent2te5q,Tbilisi2tp31,Tehran2p2f7,Tel_Aviv2m1xm,Thimphu2iqvk,Tokyo2p33q,Tomsk354mb,Ulaanbaatar2yhu0,Urumqi2vbri,Ust-Nera3be4q,Vientiane2bf0i,Vladivostok2uvfn,Yakutsk39ds9,Yangon2ahme,Yekaterinburg35fjn,Yerevan2sjej|Atlantic:Azores2qlec,Bermuda2mf1z,Canary2j6qj,Cape_Verde28zwm,Faeroe39cqc,Faroe39cqc,Madeira2mnrd,Reykjavik3b1qs,South_Georgia0rl1s,St_Helena1l890,Stanley0tl4l|Australia:Adelaide16lft,Brisbane1cb5v,Broken_Hill18wtg,Currie12qjw,Darwin1nvrv,Eucla192a0,Hobart10f80,Lindeman1hv6r,Lord_Howe1982g,Melbourne14cws,Perth18wmc,Sydney17dbl|Europe:Amsterdam31y2x,Andorra2uaz8,Astrakhan2xbp9,Athens2qu45,Belgrade2w315,Berlin320xb,Bratislava2yph5,Brussels30pmb,Bucharest2vryl,Budapest2y61i,Busingen2ybio,Chisinau2xs82,Copenhagen34htz,Dublin32n03,Gibraltar2pd3k,Guernsey2zpg2,Helsinki37yyo,Isle_of_Man33c0t,Istanbul2t5ig,Jersey2zh43,Kaliningrad33q3w,Kiev30eph,Kirov36qp3,Kyiv30eph,Lisbon2rdb8,Ljubljana2x33u,London3191a,Luxembourg2zsai,Madrid2sol7,Malta2p7p0,Mariehamn37w59,Minsk333xn,Monaco2v8d7,Moscow34ksy,Oslo37qin,Paris2z8t8,Podgorica2u8c5,Prague3068x,Riga35i1j,Rome2tue4,Samara32knq,San_Marino2vdyo,Sarajevo2ve0b,Saratov31c64,Simferopol2w8oz,Skopje2tx8m,Sofia2ugpc,Stockholm379wi,Tallinn37cqe,Tirane2tdrz,Ulyanovsk33f7j,Uzhgorod2z0mp,Vaduz2xxmr,Vatican2tue4,Vienna2ypgx,Vilnius33q58,Volgograd2z3kv,Warsaw31vfd,Zagreb2wus6,Zaporozhye2yei2,Zurich2y36j|Indian:Antananarivo1ixay,Chagos1rvt3,Christmas1phxh,Cocos1o3uj,Comoro1ohbs,Kerguelen0ve0s,Mahe1tvx4,Maldives20rcl,Mauritius1hx9d,Mayotte1nms0,Reunion1hdsm|:Israel2m1xm|Pacific:Apia1mtbh,Auckland1525b,Bougainville1sr0i,Chatham0zkxr,Chuuk238v8,Easter1ck93,Efate1jvkv,Enderbury1v2mm,Fakaofo1q7ku,Fiji1jkjj,Funafuti1qzaf,Galapagos1wsdv,Gambier1fn74,Guadalcanal1q7cv,Guam27yaz,Honolulu2dwp2,Johnston2afkl,Kanton1vayj,Kiritimati1yxnu,Kosrae21mlr,Kwajalein24k80,Majuro233gk,Marquesas1qixr,Midway2j89k,Nauru1x5h8,Niue1isuj,Norfolk1b5lm,Noumea1gbr2,Pago_Pago1mffm,Palau235ye,Pitcairn1e3nw,Pohnpei22xsw,Ponape22xsw,Port_Moresby1q799,Rarotonga1h3sq,Saipan299jq,Tahiti1jyol,Tarawa1ymbg,Tongatapu1h6gh,Truk238v8,Wake2cfmn,Wallis1n76d';

let zoneCache = null;

/** Decodes TZ_PACKED into {zoneName: [lat, lng]} (456 names, about 0.2 ms, cached). */
function zoneTable() {
    if (zoneCache) return zoneCache;
    const out = {};
    for (const part of TZ_PACKED.split('|')) {
        const k = part.indexOf(':'), region = part.slice(0, k);
        for (const item of part.slice(k + 1).split(',')) {
            const n = parseInt(item.slice(-5), 36);
            out[(region ? region + '/' : '') + item.slice(0, -5)] = [(floor(n / 3601) - 900) / 10, (n % 3601 - 1800) / 10];
        }
    }
    return (zoneCache = out);
}

/** "America/Argentina/Buenos_Aires" -> "Buenos Aires". */
const zoneCity = tz => String(tz).split('/').pop().replace(/_/g, ' ');

/**
 * Approximate location from a time zone name and the zone's UTC offsets.
 *   timeZone  an IANA name such as "Asia/Jerusalem" (anything else falls through to the offsets)
 *   janOffset, julOffset  Date#getTimezoneOffset() on 1 January and on 1 July (minutes, west-positive)
 * @returns {{lat:number, lng:number, source:'zone'|'offset'|'default', label:string}}
 *   zone     coordinates of the zone's reference city (0.1 degree)
 *   offset   unknown zone: longitude = standard UTC offset x 15 degrees per hour; latitude 44 N when
 *            daylight saving time falls in July, 36 S when it falls in January, 32 N without it
 *   default  nothing usable: 32 N, 0 E (treat the result as "unknown" in the UI)
 */
function locate(timeZone, janOffset, julOffset) {
    const c = timeZone && Object.prototype.hasOwnProperty.call(zoneTable(), timeZone) ? zoneTable()[timeZone] : null;
    if (c) return {lat: c[0], lng: c[1], source: 'zone', label: zoneCity(timeZone)};
    if (!Number.isFinite(janOffset) || !Number.isFinite(julOffset)) return {lat: 32, lng: 0, source: 'default', label: ''};
    const std = -max(janOffset, julOffset);                 // minutes east of UTC in standard time
    const lat = janOffset === julOffset ? 32 : julOffset < janOffset ? 44 : -36;
    const h = std / 60;
    return {lat, lng: clamp(std / 4, -180, 180), source: 'offset', label: 'UTC' + (h < 0 ? '-' : '+') + Math.abs(h)};
}

/** The system time zone name, or '' when the engine cannot tell. Reads the environment (not the clock). */
function detectZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
}

/** [January offset, July offset] of the system zone for a given year. Reads the environment (not the clock). */
function zoneOffsets(year) {
    return [new Date(year, 0, 1).getTimezoneOffset(), new Date(year, 6, 1).getTimezoneOffset()];
}

return {smoothstep, refraction, sunAltitude, sunPosition, ALT, sunTimes, nextSunEvent, moonPhase, moonPosition, phaseAt, schemeAt, subPhaseAt, nextTheme, skyState, TZ_PACKED, zoneTable, zoneCity, locate, detectZone, zoneOffsets};
})();
