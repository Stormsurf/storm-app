/**
 * STORM · El mar en Matanzas (Isidora 2-1-2027, inspirado en curanipesurf.cl).
 *
 * GET /api/mar → olas (swell), viento, mareas y temperatura del agua de los próximos días, ya calculados
 * para mostrarlos en la web (stormsurf.cl) y en la app. Lo usa /mar/ y la sección del inicio de la web.
 *
 * Datos: Open-Meteo (modelos del mar y del tiempo). Son estimaciones: la marea sale de un modelo de ~8 km,
 * sirve para saber a qué hora sube o baja, no para navegar.
 * Uso comercial: Open-Meteo gratis es solo para uso no comercial. Con la llave del plan pagado en el
 * secreto OPEN_METEO_KEY (Cloudflare Pages) se usa el servidor de clientes; sin llave, el gratis.
 * Se guarda 30 min en la caché de Cloudflare: todas las visitas juntas piden ~50 veces al día.
 */
const LAT = -33.96, LON = -71.89;           // frente a la playa de Matanzas (Navidad)
const ZONA = 'America/Santiago';
const DIAS = 4;
const CACHE_MIN = 30;
// Horarios de clase de Storm (reservas web, todos los días) y duración
const HORARIOS = ['09:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30'];
const DURACION = 90;

const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: {
  'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=600', ...extra } });

const PUNTOS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const punto = g => g == null ? '' : PUNTOS[Math.round(((g % 360) + 360) % 360 / 22.5) % 16];
const r1 = x => x == null ? null : Math.round(x * 10) / 10;
const min = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');

// Energía del swell en kJ (misma fórmula que usan las webs de surf: 2 × altura² × periodo²)
const energia = (h, t) => h == null || t == null ? null : Math.round(2 * h * h * t * t / 10) * 10;
const nivelEnergia = e => e == null ? '' : e < 200 ? 'Suave' : e < 500 ? 'Moderada' : e < 1000 ? 'Fuerte' : 'Muy fuerte';
const nivelViento = k => k == null ? '' : k < 12 ? 'Calma' : k < 20 ? 'Suave' : k < 30 ? 'Moderado' : k < 40 ? 'Fuerte' : 'Muy fuerte';

/** Fecha y minuto de ahora en Chile */
function ahoraChile() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

/** Mareas altas y bajas desde el nivel del mar por hora (máximos y mínimos, afinados al minuto con una parábola) */
function mareas(horas, nivel) {
  const out = [];
  for (let i = 1; i < nivel.length - 1; i++) {
    const a = nivel[i - 1], b = nivel[i], c = nivel[i + 1];
    if (a == null || b == null || c == null) continue;
    const alta = b > a && b >= c, baja = b < a && b <= c;
    if (!alta && !baja) continue;
    const den = a - 2 * b + c;
    const d = den === 0 ? 0 : Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)); // desplazamiento en horas
    const alto = b - 0.25 * (a - c) * d;
    const [f, h] = horas[i].split('T');
    let m = min(h) + d * 60, fecha = f;
    if (m < 0) { m += 1440; fecha = horas[i - 1].split('T')[0]; }
    if (m >= 1440) { m -= 1440; fecha = horas[i + 1].split('T')[0]; }
    out.push({ tipo: alta ? 'alta' : 'baja', fecha, hora: hhmm(m), min: Math.round(m), altura: r1(alto) });
  }
  return out;
}

async function pedir(url) {
  const r = await fetch(url, { cf: { cacheTtl: CACHE_MIN * 60 } });
  if (!r.ok) throw new Error('Open-Meteo ' + r.status);
  const d = await r.json();
  if (!d || d.error || !d.hourly) throw new Error('Open-Meteo ' + (d && d.reason));
  return d;
}

async function armar(env) {
  const key = env && env.OPEN_METEO_KEY ? '&apikey=' + encodeURIComponent(env.OPEN_METEO_KEY) : '';
  const pre = key ? 'customer-' : '';
  const base = `latitude=${LAT}&longitude=${LON}&timezone=${encodeURIComponent(ZONA)}&forecast_days=${DIAS}${key}`;
  const [mar, aire] = await Promise.all([
    pedir(`https://${pre}marine-api.open-meteo.com/v1/marine?${base}&hourly=wave_height,swell_wave_height,swell_wave_direction,swell_wave_peak_period,swell_wave_period,sea_level_height_msl,sea_surface_temperature`),
    // Si el viento falla, igual se muestran olas y mareas
    pedir(`https://${pre}api.open-meteo.com/v1/forecast?${base}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kmh`).catch(() => null),
  ]);
  const H = mar.hourly, W = (aire && aire.hourly) || { time: [], wind_speed_10m: [], wind_direction_10m: [], wind_gusts_10m: [] };
  const ahora = ahoraChile();
  const iAhora = Math.max(0, H.time.findIndex(t => t === `${ahora.fecha}T${String(Math.floor(ahora.min / 60)).padStart(2, '0')}:00`));
  const per = i => H.swell_wave_peak_period?.[i] ?? H.swell_wave_period?.[i];
  const alt = i => H.swell_wave_height?.[i] ?? H.wave_height?.[i];
  const swellDe = i => {
    const h = r1(alt(i)), t = per(i) == null ? null : Math.round(per(i)), e = energia(alt(i), per(i));
    return { altura: h, periodo: t, direccion: punto(H.swell_wave_direction?.[i]), grados: H.swell_wave_direction?.[i] == null ? null : Math.round(H.swell_wave_direction[i]), energia: e, nivel: nivelEnergia(e) };
  };
  const wi = t => W.time.indexOf(t);
  const vientoDe = t => {
    const j = wi(t); if (j < 0) return null;
    const k = W.wind_speed_10m[j] == null ? null : Math.round(W.wind_speed_10m[j]);
    return { kmh: k, rachas: W.wind_gusts_10m?.[j] == null ? null : Math.round(W.wind_gusts_10m[j]), direccion: punto(W.wind_direction_10m[j]), grados: W.wind_direction_10m[j] == null ? null : Math.round(W.wind_direction_10m[j]), nivel: nivelViento(k) };
  };

  const fechas = [...new Set(H.time.map(t => t.split('T')[0]))].filter(f => f >= ahora.fecha).slice(0, DIAS);
  const nv = H.sea_level_height_msl || [];
  const todas = mareas(H.time, nv);

  const dias = fechas.map(f => {
    const idx = H.time.map((t, i) => [t, i]).filter(([t]) => t.startsWith(f));
    // Swell del día: el momento de más energía entre 8:00 y 20:00
    const luz = idx.filter(([t]) => { const h = Number(t.slice(11, 13)); return h >= 8 && h <= 20; });
    let mejor = luz[0] || idx[0];
    for (const x of luz) if ((energia(alt(x[1]), per(x[1])) || 0) > (energia(alt(mejor[1]), per(mejor[1])) || 0)) mejor = x;
    // Viento del día: promedio de 9:00 a 19:00 y la hora con más viento
    const vs = idx.filter(([t]) => { const h = Number(t.slice(11, 13)); return h >= 9 && h <= 19; }).map(([t]) => vientoDe(t)).filter(Boolean);
    const maxV = vs.reduce((a, b) => (b.kmh || 0) > (a?.kmh || 0) ? b : a, null);
    const prom = vs.length ? Math.round(vs.reduce((s, v) => s + (v.kmh || 0), 0) / vs.length) : null;
    const mDia = todas.filter(m => m.fecha === f);
    // Horarios de clase con la marea: cuál queda más cerca de la marea baja del día (entre 9:30 y 18:30)
    const bajas = mDia.filter(m => m.tipo === 'baja');
    const clases = HORARIOS.filter(h => f > ahora.fecha || min(h) > ahora.min + 30).map(h => {
      const centro = min(h) + DURACION / 2;
      const b = bajas.reduce((a, x) => !a || Math.abs(x.min - centro) < Math.abs(a.min - centro) ? x : a, null);
      return { hora: h, fin: hhmm(min(h) + DURACION), baja: b ? b.hora : null, distancia: b ? Math.abs(b.min - centro) : null };
    });
    const ideal = clases.filter(c => c.distancia != null && c.distancia <= 90).sort((a, b) => a.distancia - b.distancia)[0] || null;
    const curva = idx.map(([, i]) => nv[i] == null ? null : Math.round(nv[i] * 100) / 100);
    return { fecha: f, curva, swell: swellDe(mejor[1]), viento: maxV ? { ...maxV, promedio: prom, nivel: nivelViento(prom) } : null, mareas: mDia.map(({ tipo, hora, altura }) => ({ tipo, hora, altura })), ideal };
  });

  const horaAhora = H.time[iAhora];
  const proximas = todas.filter(m => m.fecha > ahora.fecha || (m.fecha === ahora.fecha && m.min > ahora.min));
  const prox = tipo => { const m = proximas.find(x => x.tipo === tipo); if (!m) return null; const faltan = (m.fecha === ahora.fecha ? 0 : (Date.parse(m.fecha) - Date.parse(ahora.fecha)) / 60000) + m.min - ahora.min; return { hora: m.hora, fecha: m.fecha, faltan: Math.round(faltan) }; };
  // ¿La marea está subiendo o bajando ahora?
  const subiendo = nv[iAhora + 1] != null && nv[iAhora] != null ? nv[iAhora + 1] > nv[iAhora] : null;
  return {
    ok: true, lugar: 'Matanzas', actualizado: new Date().toISOString(), hoy: ahora.fecha,
    ahora: { swell: swellDe(iAhora), viento: vientoDe(horaAhora), agua: H.sea_surface_temperature?.[iAhora] == null ? null : Math.round(H.sea_surface_temperature[iAhora]), marea: subiendo == null ? null : subiendo ? 'subiendo' : 'bajando' },
    proxima: { baja: prox('baja'), alta: prox('alta') },
    dias,
    fuente: 'Open-Meteo',
  };
}

export async function onRequestGet({ request, env, waitUntil }) {
  const cache = caches.default;
  const clave = new Request(new URL('/api/mar?v=1', request.url).href);
  try {
    const guardado = await cache.match(clave);
    if (guardado) return guardado;
  } catch (_) {}
  try {
    const d = await armar(env);
    const r = json(d, 200, { 'Cache-Control': `public, max-age=${CACHE_MIN * 60}` });
    try { (waitUntil || (p => p))(cache.put(clave, r.clone())); } catch (_) {}
    return r;
  } catch (x) {
    return json({ ok: false, error: 'No pudimos leer el mar ahora. Prueba en un rato.' }, 502, { 'Cache-Control': 'no-store' });
  }
}

export function onRequestOptions() {
  return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
}

export { armar as _armar, mareas as _mareas };
