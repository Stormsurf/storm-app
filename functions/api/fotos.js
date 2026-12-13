/**
 * STORM · Fotos de los avisos a las familias (Isidora 13-12-2026).
 *
 * El Panel (Verano > "Avisar a las familias") achica cada foto en el celular y la sube aquí; el aviso guarda solo su id.
 * Las familias la ven en Mi clase y en la notificación: https://app.stormsurf.cl/api/fotos?id=<id>
 *
 * Subir (POST): { email, ts, firma, foto: 'data:image/jpeg;base64,...' }  misma sesión del Panel (firma CLAVE_WEB).
 *   Solo el equipo de Storm (pestaña Equipo de la Anual, copia rápida "espejo") o los administradores.
 * Ver (GET ?id=): la imagen, guardada en el navegador un año (nunca cambia).
 */
const SESION_DIAS = 365;
const ADMINS = ['isidoravergara@gmail.com', 'contacto@stormsurf.cl'];
const MAX_B64 = 1500000; // ~1,1 MB por foto (el Panel las deja en ~300 KB)
const norm = s => String(s == null ? '' : s).trim().toLowerCase();
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function hmac(clave, texto) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const tabla = db => db.prepare('CREATE TABLE IF NOT EXISTS fotos (id TEXT PRIMARY KEY, ms INTEGER NOT NULL, por TEXT NOT NULL, tipo TEXT NOT NULL, datos TEXT NOT NULL)').run();

/** ¿Es del equipo? Administradores, la pestaña Equipo (copia rápida de la planilla Anual) o la Escuela (instructores y recepción). */
async function delEquipo(db, email) {
  if (ADMINS.includes(email)) return true;
  try {
    const f = await db.prepare('SELECT datos FROM espejo WHERE clave = ?').bind('anual').first();
    if (f && (JSON.parse(f.datos).roles || {})[email]) return true;
  } catch (_) {}
  try {
    const i = await db.prepare('SELECT 1 AS x FROM instructores WHERE lower(correo) = ?').bind(email).first();
    if (i) return true;
  } catch (_) {}
  return false;
}

export async function onRequestPost({ request, env }) {
  let d = {};
  try { d = await request.json(); } catch (_) { return json({ ok: false, error: 'Datos inválidos' }, 400); }
  if (!env.CLAVE_WEB || !env.DB) return json({ ok: false, error: 'Fotos sin configurar' }, 503);
  try {
    const email = norm(d.email), edad = Date.now() / 1000 - Number(d.ts);
    if (!email || !(edad < SESION_DIAS * 86400 && edad > -600) || await hmac(env.CLAVE_WEB, email + '|' + d.ts) !== String(d.firma || '').toLowerCase())
      return json({ ok: false, error: 'Tu sesión expiró. Vuelve a entrar.' });
    if (!await delEquipo(env.DB, email)) return json({ ok: false, error: 'Solo el equipo de Storm puede subir fotos.' });
    const m = String(d.foto || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return json({ ok: false, error: 'La foto no se pudo leer. Prueba con otra.' });
    if (m[2].length > MAX_B64) return json({ ok: false, error: 'La foto es muy pesada. Prueba con otra.' });
    await tabla(env.DB);
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
    await env.DB.prepare('INSERT INTO fotos (id, ms, por, tipo, datos) VALUES (?, ?, ?, ?, ?)').bind(id, Date.now(), email, m[1], m[2]).run();
    return json({ ok: true, id, url: new URL('/api/fotos?id=' + id, request.url).href });
  } catch (x) {
    return json({ ok: false, error: x.message }, 500);
  }
}

export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[a-z0-9]{8,40}$/.test(id) || !env.DB) return new Response('No encontrada', { status: 404 });
  let f = null;
  try { f = await env.DB.prepare('SELECT tipo, datos FROM fotos WHERE id = ?').bind(id).first(); } catch (_) {}
  if (!f) return new Response('No encontrada', { status: 404 });
  const bin = atob(f.datos), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new Response(b, { headers: { 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' } });
}
