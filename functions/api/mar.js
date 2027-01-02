/**
 * STORM · El mar en Matanzas (Isidora 2-1-2027, inspirado en curanipesurf.cl).
 *
 * GET /api/mar → mareas y olas (swell) de hoy y los próximos días, ya calculadas para la web (stormsurf.cl),
 * la página /mar/ y el Panel. Todo GRATIS y permitido para un negocio:
 *  - Mareas: tabla calculada por adelantado en functions/lib/mareas.js (no llama a nadie; vale hasta 31-12-2028).
 *  - Olas: NOAA WaveWatch III (dominio público) por el ERDDAP de PacIOOS, grilla de 0,5° frente a Matanzas.
 *  - Viento (Isidora 2-1-2027, solo el dato, sin calificarlo): NOAA GFS (dominio público), mismo ERDDAP, cada 3 h,
 *    grilla de 0,5° mar adentro: es una referencia aproximada, suele marcar menos que el viento de la tarde en la playa.
 * Se guarda 1 h en la caché de Cloudflare. Si las olas fallan, igual salen las mareas.
 */
import { mareasEntre, alturaEn } from '../lib/mareas.js';

const ZONA = 'America/Santiago';
const DIAS = 4;
const CACHE_MIN = 60;
// Punto de la grilla de olas (0,5°) frente a Matanzas: 34,0° S, 72,0° O
const WW3 = 'https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ww3_global.json';
const LAT = -34.0, LON = 288.0;
const GFS = 'https://pae-paha.pacioos.hawaii.edu/erddap/griddap/ncep_global.json';

const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: {
  'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=600', ...extra } });

const PUNTOS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const punto = g => g == null ? '' : PUNTOS[Math.round(((g % 360) + 360) % 360 / 22.5) % 16];
const r1 = x => x == null ? null : Math.round(x * 10) / 10;
const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');

// Energía del swell en kJ (misma fórmula que usan las webs de surf: 2 × altura² × periodo²)
const energia = (h, t) => h == null || t == null ? null : Math.round(2 * h * h * t * t / 10) * 10;

/** Fecha (AAAA-MM-DD) y minuto del día en Chile de un instante */
function enChile(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
/** Instante (ms) de una fecha y minuto en Chile */
function desdeChile(fecha, m) {
  const [y, mo, d] = fecha.split('-').map(Number);
  let ms = Date.UTC(y, mo - 1, d) + m * 60000 + 3 * 3600000; // Chile verano = UTC-3
  for (let k = 0; k < 2; k++) { const c = enChile(ms); const dif = (Date.UTC(...c.fecha.split('-').map((x, i) => i === 1 ? x - 1 : +x)) + c.min * 60000) - (Date.UTC(y, mo - 1, d) + m * 60000); ms -= dif; }
  return ms;
}
const sumaDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Olas de WaveWatch III por hora: { 'AAAA-MM-DDTHH' (hora Chile): { h, t, dir } } */
async function olas(desde, hasta) {
  const iso = ms => new Date(ms).toISOString().slice(0, 13) + ':00:00Z';
  const rango = `[(${iso(desde)}):1:(${iso(hasta)})][0][(${LAT})][(${LON})]`;
  const url = `${WW3}?shgt${encodeURIComponent(rango)},sper${encodeURIComponent(rango)},sdir${encodeURIComponent(rango)}`;
  const r = await fetch(url, { cf: { cacheTtl: CACHE_MIN * 60 } });
  if (!r.ok) throw new Error('WW3 ' + r.status);
  const d = await r.json();
  const c = d.table.columnNames, I = n => c.indexOf(n), out = {};
  for (const f of d.table.rows) {
    const ms = Date.parse(f[I('time')]), h = f[I('shgt')];
    if (h == null || isNaN(h)) continue;
    const k = enChile(ms);
    out[k.fecha + 'T' + String(Math.floor(k.min / 60)).padStart(2, '0')] = { h, t: f[I('sper')], dir: f[I('sdir')] };
  }
  return out;
}

/** Viento de GFS cada 3 h (nudos calculados desde m/s, no desde km/h): [{ ms, kmh, nudos, dir (de dónde viene, grados) }] */
async function vientos(desde, hasta) {
  const iso = ms => new Date(ms).toISOString().slice(0, 13) + ':00:00Z';
  const rango = `[(${iso(desde)}):1:(${iso(hasta)})][(${LAT})][(${LON})]`;
  const r = await fetch(`${GFS}?ugrd10m${encodeURIComponent(rango)},vgrd10m${encodeURIComponent(rango)}`, { cf: { cacheTtl: CACHE_MIN * 60 } });
  if (!r.ok) throw new Error('GFS ' + r.status);
  const d = await r.json();
  const c = d.table.columnNames, I = n => c.indexOf(n);
  return d.table.rows.map(f => { const u = f[I('ugrd10m')], v = f[I('vgrd10m')];
    return u == null || v == null || isNaN(u) || isNaN(v) ? null : { ms: Date.parse(f[I('time')]), kmh: Math.round(Math.hypot(u, v) * 3.6), nudos: Math.round(Math.hypot(u, v) * 1.943844), dir: (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360 }; }).filter(Boolean);
}

async function armar() {
  const ahoraMs = Date.now(), ahora = enChile(ahoraMs);
  const fechas = Array.from({ length: DIAS }, (_, i) => sumaDias(ahora.fecha, i));
  const ini = desdeChile(fechas[0], 0), fin = desdeChile(sumaDias(ahora.fecha, DIAS), 0);
  // Mareas (con margen para la curva y la próxima marea)
  const lista = mareasEntre(ini - 86400000, fin + 86400000);
  const hm = x => hhmm(enChile(x.ms).min);
  const proxima = tipo => { const m = lista.find(x => x.tipo === tipo && x.ms > ahoraMs); return m ? { hora: hm(m), fecha: enChile(m.ms).fecha, faltan: Math.round((m.ms - ahoraMs) / 60000) } : null; };
  const a1 = alturaEn(ahoraMs, lista), a2 = alturaEn(ahoraMs + 600000, lista);

  // Olas y viento en paralelo; si uno falla, igual sale lo demás
  const [W, V] = await Promise.all([
    olas(Math.max(ini, ahoraMs - 3 * 3600000), fin).catch(() => null),
    vientos(Math.max(ini, ahoraMs - 3 * 3600000), fin).catch(() => null),
  ]);
  const vientoDe = x => x ? { kmh: x.kmh, nudos: x.nudos, direccion: punto(x.dir), grados: Math.round(x.dir) } : null;
  const vAhora = V && V.length ? V.reduce((a, b) => Math.abs(b.ms - ahoraMs) < Math.abs(a.ms - ahoraMs) ? b : a) : null;
  const swellDe = o => { if (!o) return null; const e = energia(o.h, o.t); return { altura: r1(o.h), periodo: o.t == null ? null : Math.round(o.t), direccion: punto(o.dir), grados: o.dir == null ? null : Math.round(o.dir), energia: e }; };
  // Olas de ahora: la hora más cercana que haya (WW3 viene cada 1 h o cada 3 h)
  const olaCerca = () => { if (!W) return null; for (let k = 0; k < 6; k++) for (const s of [-1, 1]) { const c = enChile(ahoraMs + s * k * 3600000); const x = W[c.fecha + 'T' + String(Math.floor(c.min / 60)).padStart(2, '0')]; if (x) return x; } return null; };

  const dias = fechas.map(f => {
    const d0 = desdeChile(f, 0);
    const mDia = lista.filter(x => enChile(x.ms).fecha === f).map(x => ({ tipo: x.tipo, hora: hm(x), altura: r1(x.cm / 100) }));
    const curva = Array.from({ length: 24 }, (_, h) => { const v = alturaEn(d0 + h * 3600000, lista); return v == null ? null : Math.round(v) / 100; });
    // Olas del día: el momento de más energía entre 8:00 y 20:00
    let mejor = null;
    if (W) for (let h = 8; h <= 20; h++) { const o = W[f + 'T' + String(h).padStart(2, '0')]; if (o && (!mejor || energia(o.h, o.t) > energia(mejor.h, mejor.t))) mejor = o; }
    // Viento del día: el más fuerte entre 9:00 y 19:00, con su hora
    const vd = (V || []).filter(x => { const c = enChile(x.ms); return c.fecha === f && c.min >= 9 * 60 && c.min <= 19 * 60; });
    const vMax = vd.length ? vd.reduce((a, b) => b.kmh > a.kmh ? b : a) : null;
    return { fecha: f, mareas: mDia, curva, swell: swellDe(mejor), viento: vMax ? { ...vientoDe(vMax), hora: hhmm(enChile(vMax.ms).min) } : null };
  });

  return {
    ok: true, lugar: 'Matanzas', actualizado: new Date(ahoraMs).toISOString(), hoy: ahora.fecha,
    ahora: { swell: swellDe(olaCerca()), viento: vAhora && Math.abs(vAhora.ms - ahoraMs) <= 3 * 3600000 ? vientoDe(vAhora) : null, marea: a1 == null || a2 == null ? null : a2 > a1 ? 'subiendo' : 'bajando', altura: a1 == null ? null : r1(a1 / 100) },
    proxima: { baja: proxima('baja'), alta: proxima('alta') },
    dias,
    fuentes: { mareas: 'Cálculo propio con el mareógrafo de Valparaíso (UHSLC)', olas: W ? 'NOAA WaveWatch III' : null, viento: V ? 'NOAA GFS' : null },
  };
}

export async function onRequestGet({ request, waitUntil }) {
  const cache = caches.default;
  const clave = new Request(new URL('/api/mar?v=3&h=' + Math.floor(Date.now() / 600000), request.url).href);
  try { const g = await cache.match(clave); if (g) return g; } catch (_) {}
  try {
    const d = await armar();
    const r = json(d, 200, { 'Cache-Control': 'public, max-age=600' });
    try { (waitUntil || (p => p))(cache.put(clave, r.clone())); } catch (_) {}
    return r;
  } catch (x) {
    return json({ ok: false, error: 'No pudimos leer el mar ahora. Prueba en un rato.' }, 502, { 'Cache-Control': 'no-store' });
  }
}

export function onRequestOptions() {
  return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
}

export { armar as _armar };
