/**
 * Términos y condiciones de las clases (Isidora 31-12-2026): toda clase que se paga queda con los términos aceptados.
 * - En línea (link de pago /pagar): casilla obligatoria antes de pagar.
 * - En la escuela (POS, efectivo…): la recepción le dice "Al pagar estás aceptando los términos y condiciones de la escuela.
 *   Te llegan en el comprobante." y el comprobante por correo los trae con el link.
 * Cada aceptación queda anotada en la tabla terminos (ref de la reserva, del link o de Adultos), con cómo y cuándo.
 * El texto está en /terminos/textos.js (página pública /terminos/).
 */
export const LINK_TERMINOS = 'https://app.stormsurf.cl/terminos/';

export const terminosTabla = db => db.prepare("CREATE TABLE IF NOT EXISTS terminos (ref TEXT PRIMARY KEY, ms INTEGER NOT NULL, como TEXT NOT NULL DEFAULT '', por TEXT NOT NULL DEFAULT '')").run();

/** Anota que se aceptaron los términos de esa clase (si ya estaba, queda la primera). */
export async function anotarTerminos(db, ref, como, por) {
  if (!db || !ref) return;
  try { await terminosTabla(db); await db.prepare('INSERT OR IGNORE INTO terminos (ref, ms, como, por) VALUES (?, ?, ?, ?)').bind(String(ref), Date.now(), String(como || ''), String(por || '')).run(); }
  catch (x) { console.error('terminos', ref, x); }
}

export async function terminosDe(db, ref) {
  if (!db || !ref) return null;
  try { await terminosTabla(db); return await db.prepare('SELECT * FROM terminos WHERE ref = ?').bind(String(ref)).first(); } catch (_) { return null; }
}
