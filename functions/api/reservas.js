/**
 * STORM · Escuela — reservas de clases particulares
 * Corre en Cloudflare (Pages Functions) con la base de datos D1 "storm-reservas" (binding DB).
 *
 * Público (sin cuenta):  disponibilidad · reservar · estado
 * Agenda Storm (misma sesión del Panel Storm, misma firma CLAVE_WEB): escuela · editar · cancelar · disponible · semana · manual · instructor · ajustes
 * Tarea (cada 5 min, con TAREA_CLAVE): revisa pagos pendientes, libera horarios no pagados y manda recordatorios.
 *
 * Variables/secretos en Cloudflare (Pages > storm-app > Configuración > Variables y secretos):
 *   MP_TOKEN      Access token de Mercado Pago (el mismo de la Academia Anual)
 *   CLAVE_WEB     La misma clave del Panel (CLAVE_WEB de los programas de las academias)
 *   CLAVE_CORREO  Clave del programa de correos de contacto@stormsurf.cl
 *   TAREA_CLAVE   Clave para la revisión automática
 *   ANTHROPIC_API_KEY  Clave de Claude para el chat Dudas de la recepción
 */
import { reintentarBoletas, boletasMes, foliosExentos, revisarPagosMP } from './pagar.js';
import { responder, NO_ESTA } from '../lib/dudas.js';
import { conSello } from '../lib/sello.js';
import { anotarTerminos, LINK_TERMINOS } from '../lib/terminos.js';
import { VENTAS_2026 } from '../lib/ventas-2026.js';

const TZ = 'America/Santiago';
const MP_API = 'https://api.mercadopago.com';
let PAGINA = 'https://app.stormsurf.cl/reservar/';
let PANEL = 'https://app.stormsurf.cl/agenda/';
const CORREO_URL = 'https://script.google.com/macros/s/AKfycbzmzD794KtxFxndjERPQ8kneEvRMyBmd7tmcgD7Rvdl6eJv2ZsHDsFBnAvluCQYDOZ7/exec';
const CORREO_STORM = 'isidoravergara@gmail.com';
const MAPA = 'https://maps.app.goo.gl/xcFSTmgfwwKACqfb7';
const TRAER = ['Traje de baño (para usar debajo del wetsuit)', 'Toalla', 'Bloqueador solar', 'Botella con agua', 'Ropa cómoda para después de la clase'];
const WHATSAPP = '56966392504';
// Reseñas (Isidora 16-11): reemplaza el correo de AgendaPro. Sin link de Google no se manda nada.
const GOOGLE_RESENA = 'https://g.page/r/CVXN28sfJWmyEAE/review';
const RESENA_DESDE = '2026-11-17'; // solo clases desde este día (no se le escribe a clientes antiguos)
const RESENA_HORAS = 2; // horas después de que termina la clase
const SESION_DIAS = 365;
const BLOQUE = 30; // minutos

const AJUSTES_BASE = {
  precios: { 1: 35000, 2: 60000, 3: 75000, 4: 100000, 5: 100000 },
  pagos: { 1: 15000, 2: 20000, 3: 25000, 4: 25000, 5: 30000, grupo: 25000 }, // pago al instructor por clase
  horarios: ['09:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30'], // bloques seguidos de 1:30 (Isidora 7-12: todos los días desde las 9:30)
  duracion: 90,          // minutos
  minHoras: 3,           // anticipación mínima
  horaTarde: '23:59',    // clases antes de esta hora se reservan hasta cierreNoche del día anterior (hoy: todas; en verano se puede bajar a 13:00)
  cierreNoche: '20:00',  // las de la mañana se reservan hasta esta hora del día anterior
  // Temporada alta (Isidora 5-12: desde el 28 de diciembre siempre hay gente en la escuela, hasta fin del Verano): todos los días se reserva hasta
  // minHoras antes, sin el cierre de la noche. Sin fechas = sin temporada alta. (dias: días de la semana con la misma regla; hoy ninguno, el resto del año va el botón "En la escuela")
  // Isidora (28-12): en temporada alta las clases que parten antes de manana (hoy 11:00: 8:00 y 9:30) se reservan hasta cierreNoche del día
  // anterior (muy encima para el instructor); de las 12:30 en adelante, hasta minHoras antes. "Por ahora", hasta tener claro qué día trabaja cada instructor.
  mismoDia: { dias: [], desde: '2026-12-28', hasta: '2027-02-26', manana: '11:00' }, // Isidora 1-1: la de 11:00 también hasta minHoras antes
  // Isidora (5-12): cuando un instructor está en la escuela (lo prende él o la recepción en la Agenda), la web deja reservar con él hasta
  // escuela.minHoras antes, solo ese día y solo clases que terminan antes de que se vaya. Lo prendido se guarda en 'enEscuela' { fecha, lista: { nombre: 'se va a las' } }.
  escuela: { minHoras: 1, seVa: '16:30', minPegada: 2 }, // minPegada: la hora después de una clase pagada se abre sola hasta 2 h antes (Isidora 7-12: en el agua no sabe que tendrá otra)
  diasAdelante: 60,
  retencionMin: 30,      // minutos que se guarda el horario mientras pagan
  maxWeb: 8,             // más personas = por WhatsApp. Armada (24-11): 1 instructor cada 4 alumnos → de 5 a 8 van 2 instructores
  porPersona: 25000,     // desde 5 personas se cobra por persona (Isidora 25-11)
  maxSeguidas: 2,         // una 3ª seguida solo si no queda otro instructor (Isidora 13-12)
  prioridad: { orden: ['Emerson', 'Francisco', 'Cristopher'] }, // Isidora 19-12: siempre en este orden: 1ª clase del día Emerson, 2ª Francisco, 3ª Cristopher, y se repite (antes Cristopher se llevaba las de 1-2 personas)
  // Academia de Verano 2027 (Isidora 27-11): del lunes 4 de enero al último viernes de febrero; lun, mar, jue y vie hay academia en la mañana
  // → de 9:00 a 12:00 solo Cristopher da particulares y el resto del equipo queda bloqueado (a las 12:00 ya están libres; los niños se van 12:30).
  // Además Diego está ocupado los miércoles hasta las 14:00, y en enero también lunes y viernes (extra). Esos días las clases de la mañana se corren: 9:00 → 9:30, 10:30 → 11:00 y 12:00 → 12:30 (Isidora 7-12).
  verano: { meses: [1, 2], inicio: '2027-01-04', fin: '2027-02-28', dias: [1, 2, 4, 5], desde: '09:00', hasta: '12:00', solo: ['Cristopher'], cambios: {}, // 7-12: ya no hace falta correr horas, todos los días parten 9:30, 11:00, 12:30
    // fines de semana del Verano (Isidora 7-12): clase a las 8:00 solo para 2 personas o más (disponible = el que tiene las 9:30 en su semana tipo)
    finde: { dias: [0, 6], hora: '08:00', minPersonas: 2, base: '09:30' },
    extra: [{ instructor: 'Diego', dia: 3, desde: '08:00', hasta: '14:00' }, // y en enero también lunes y viernes hasta las 14:00
      { instructor: 'Diego', dia: 1, meses: [1], desde: '08:00', hasta: '14:00' }, { instructor: 'Diego', dia: 5, meses: [1], desde: '08:00', hasta: '14:00' }],
    // Horario de instructores del Verano (Isidora 30-12, planilla "Horario"): del 4-ene al 28-feb reemplaza la semana tipo de la Agenda.
    // M = mañana (9:30 y 11:00), T = tarde (12:30 a 18:30; están hasta las 18:00, pero si sale la de las 18:30 la dan), D = día completo.
    // Días: 0 dom, 1 lun, 2 mar, 3 mié, 4 jue, 5 vie, 6 sáb. Los cambios de un día puntual se siguen haciendo en la Agenda (Calendario).
    // Emerson (Isidora 30-12): Adultos mié y sáb 9 a 11 → esos días particulares desde las 11:00; libre el domingo. Francisco libre el miércoles.
    semana: { Cristopher: { 1: 'M', 2: 'M', 3: 'D', 4: 'M', 5: 'M', 0: 'D' },
      Emerson: { 1: 'T', 3: ['11:00', 'T'], 4: 'T', 6: ['11:00', 'T'] }, Francisco: { 2: 'T', 5: 'T', 6: 'D', 0: 'D' }, 'Jean Marie': { 4: 'T', 5: 'T', 6: 'D' }, // Jean Marie: 2 días libres (mié y dom)
      Artemio: { 1: 'T', 5: 'T', 0: 'D' }, Celeste: { 2: 'T', 3: 'D' }, Diego: { 1: 'D', 2: 'D', 3: 'D', 4: 'D', 5: 'D', 6: 'D', 0: 'D' } }, // Diego trabaja todos los días (Isidora 30-12); la academia lo sigue bloqueando
    // Al llamado (Isidora 30-12): respaldo. La web lo usa solo cuando el día está lleno con los que tienen turno (primero él, después Diego); a mano en la Agenda, siempre.
    // En la semana va en la tarde; el fin de semana, todo el día. 'A|B' = una semana cada uno (la 1ª semana del Verano, A).
    llamado: { 1: ['Celeste'], 2: ['Jean Marie'], 4: ['Celeste'] },
    soloNinos: [], // (Isidora 30-12: Celeste ya NO es solo niños; hace cualquier clase)
    ninosPrimero: ['Celeste'], // clase donde todos son niños: primero Celeste si tiene turno (Isidora 30-12)
    ultimo: ['Diego'], // Isidora 30-12: lun a vie Diego no trabaja: por la web se abren sus horas (después del de llamado) solo si ese día ya no queda NINGUNA hora con los que tienen turno. Intermedio y a mano, normal
    primero: { Diego: { dias: [0, 6], personas: [3, 4] } } }, // sáb y dom, las clases de 3 o 4 personas son para Diego; si está ocupado rotan los demás. Las otras, solo si no queda nadie
  cerrados: [], // días que Storm no abre: los clientes no pueden reservar por la app ni la web; ella sí puede anotar a mano
  abreDesde: { '2026-12-25': '10:30', '2027-01-01': '10:30' }, // días que la primera clase para reservar parte más tarde (Isidora 3-12: el 1 de enero desde las 10:30); a mano sí se puede antes
  soloCon: { '2026-12-25': ['Emerson'] }, // días que por la app y la web solo se reserva con estos instructores (Isidora 3-12: el 25 de diciembre solo Emerson, desde las 10:30); a mano sigue libre
  horasLink: 24,         // reservas anotadas a mano con link de pago: horas que se guarda el horario        // se juntan las clases en el mismo instructor hasta 2 seguidas
  lugar: 'Playa de Matanzas',
  pack: { clases: 5, descuento: 10, meses: 1 }, // pack (meses: se usa dentro de 1 mes desde que se paga, Isidora 21-11) de clases particulares (Isidora 16-11): 5 clases con 10% de descuento, sin vencimiento por ahora
  intermedio: { precios: { 1: 50000, 2: 85000, 3: 100000 }, pagos: { 1: 20000, 2: 30000, 3: 35000 }, max: 3, instructores: ['Diego', 'Francisco'] }, // clase para alumnos intermedios (Isidora 25-11): tabla propia, máximo 3 personas, solo con estos instructores
  admins: ['isidoravergara@gmail.com', 'contacto@stormsurf.cl']
};
const INSTRUCTORES_BASE = ['Diego', 'Iñaki', 'Francisco', 'Emerson'];
const FIJOS_BASE = [['Francisco', 6, '09:00', '11:00', 'Taller municipal'], ['Francisco', 0, '12:00', '14:00', 'Taller municipal']];
// Instructores que dan el Surfskate de la Academia Anual (solo a ellos se les bloquea la agenda en ese horario)
const INST_SKATE = ['Emerson', 'Diego'];
// Instructores que solo dan clases particulares (no son de la Academia Anual): la clase de Surf de la Anual no les bloquea la agenda
const SOLO_PARTICULARES = ['Cristopher'];
/** ¿Esta ocupación le toca a este instructor? */
const leToca = (o, inst) => o.instructor === inst || (o.instructor === '*' && !(o.origen === 'anual' && SOLO_PARTICULARES.includes(inst)));
const ANUAL_API = 'https://script.google.com/macros/s/AKfycbyFZiJBhEoWR3-mekjXfea3O0BbDItazLHQRUkCpWOUZOwJ4612kgiGsg4ocWpGBgO3/exec';

// ---------- utilidades ----------
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const norm = s => String(s == null ? '' : s).trim().toLowerCase();
const clp = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
const MINUS = ['de', 'del', 'la', 'las', 'los', 'y', 'e'];
const nombrePropio = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase().split(' ')
  .map((p, i) => (i > 0 && MINUS.includes(p)) ? p : p.replace(/^./, c => c.toUpperCase())).join(' ');
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function err(msg) { const e = new Error(msg); e.publico = true; return e; }

/** Hora de Chile ahora: { fecha:'AAAA-MM-DD', hora:'HH:MM' } */
function ahoraChile(ms = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
const aMin = h => { const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); };
const deMin = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function normHora(h) {
  const m = String(h || '').trim().match(/^(\d{1,2})(?:[:.h](\d{2}))?$/);
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return '';
  return m[1].padStart(2, '0') + ':' + (m[2] || '00');
}
const esFecha = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f || ''));
const diaUTC = f => { const [y, m, d] = f.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const diaSemana = f => new Date(diaUTC(f)).getUTCDay();
// Semana tipo de un instructor nuevo: todos los horarios; los antes de las 9:00 solo el domingo
const horasBase = (a, dia) => a.horarios.filter(h => dia === 0 || h >= '09:00');
/** Mismo día n meses después (si no existe, el último día de ese mes): 21-11 + 1 mes = 21-12. */
const sumarMeses = (f, n) => { const [y, m, d] = f.split('-').map(Number), u = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); const x = new Date(Date.UTC(y, m - 1 + n, Math.min(d, u))); return x.toISOString().slice(0, 10); };
const sumarDias = (f, n) => new Date(diaUTC(f) + n * 86400000).toISOString().slice(0, 10);
/** minutos "de reloj de Chile" desde 1970: sirven para comparar fechas y horas locales */
const minLocal = (f, h) => diaUTC(f) / 60000 + aMin(h);
const fechaLarga = f => { const d = new Date(diaUTC(f)); return DIAS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()]; };
// Clientes que reservaron en inglés: quedan marcados en la nota de la reserva (la ven Isidora y el instructor en Agenda Storm)
const NOTA_EN = 'Cliente en inglés';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dateLong = f => { const d = new Date(diaUTC(f)); return DAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
const enIngles = r => !!r && /en ingl[eé]s/i.test(r.nota || '');
const BRING = ['Swimsuit (to wear under the wetsuit)', 'Towel', 'Sunscreen', 'Water bottle', 'Comfortable clothes for after the lesson'];
/** Duración de una reserva: la propia (anotadas a mano, ej. 1 hora) o la general */
const durDe = (a, r) => Number(r && r.duracion) || a.duracion;
/** Instructores que Isidora eligió "igual" aunque estén ocupados (Isidora 26-12: decisión interna, ej. llega al final de su otra clase).
 *  Para ellos el bloque se inserta con OR IGNORE: si ya está tomado por otra clase, esa lo sigue teniendo y estadoAgenda igual lo ve ocupado. */
const forzados = d => new Set(Array.isArray(d && d.forzar) ? d.forzar.map(String) : []);
const insBloque = (db, igual) => db.prepare('INSERT' + (igual ? ' OR IGNORE' : '') + ' INTO bloques (instructor, fecha, hora, ref, hasta) VALUES (?, ?, ?, ?, ?)');
const bloquesDe = (hora, duracion) => { const ini = Math.floor(aMin(hora) / BLOQUE) * BLOQUE, n = Math.ceil(duracion / BLOQUE); return Array.from({ length: n }, (_, k) => deMin(ini + k * BLOQUE)); };

// ---------- lectura ----------
async function ajustes(db) {
  const { results } = await db.prepare('SELECT clave, valor FROM ajustes').all();
  const a = JSON.parse(JSON.stringify(AJUSTES_BASE));
  results.forEach(r => { try { a[r.clave] = JSON.parse(r.valor); } catch (_) {} });
  a.intermedio = Object.assign({}, AJUSTES_BASE.intermedio, a.intermedio, { precios: Object.assign({}, AJUSTES_BASE.intermedio.precios, (a.intermedio || {}).precios), pagos: Object.assign({}, AJUSTES_BASE.intermedio.pagos, (a.intermedio || {}).pagos) });
  a.maxWeb = Math.min(Number(a.maxWeb) || MAX_WEB, MAX_WEB); // hasta 8 por la web (2 instructores), aunque Ajustes diga otra cosa
  a.horarios = [...new Set((a.horarios || []).map(normHora).filter(Boolean))].sort();
  return a;
}
async function instructores(db) {
  let { results } = await db.prepare('SELECT * FROM instructores ORDER BY orden, nombre').all();
  if (!results.length) { // primera vez: carga el equipo de la Escuela con todos los horarios disponibles
    const a = await ajustes(db);
    const st = [];
    INSTRUCTORES_BASE.forEach((n, i) => {
      st.push(db.prepare('INSERT OR IGNORE INTO instructores (nombre, orden) VALUES (?, ?)').bind(n, i));
      for (let d = 0; d < 7; d++) st.push(db.prepare('INSERT OR IGNORE INTO semana (instructor, dia, horas) VALUES (?, ?, ?)').bind(n, d, JSON.stringify(horasBase(a, d))));
    });
    FIJOS_BASE.forEach(f => st.push(db.prepare("INSERT INTO ocupaciones (origen, instructor, dia, desde, hasta, motivo) VALUES ('fijo', ?, ?, ?, ?, ?)").bind(...f)));
    await db.batch(st);
    results = (await db.prepare('SELECT * FROM instructores ORDER BY orden, nombre').all()).results;
  }
  // Instructores del horario de Verano que todavía no están en Ajustes (ej. Artemio, Celeste): aparecen igual, sin correo
  Object.keys(AJUSTES_BASE.verano.semana || {}).filter(n => !results.some(r => r.nombre === n))
    .forEach((n, k) => results.push({ nombre: n, correo: '', telefono: '', rut: '', activo: 1, orden: 90 + k, tarifas: null }));
  return results;
}
/** Anotada a mano en la agenda: nunca se borra sola aunque no paguen (queda como 'sin pagar' para cobrarla). */
const aMano = r => /^Agregada a mano/.test(String((r && r.nota) || ''));
/** Diferencias por cobrar (p. ej. sumaron una persona a una clase ya pagada): [{ monto, medio ('' = falta cobrar), fecha }] */
const saldosDe = r => { try { const v = JSON.parse((r && r.saldos) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
/** Las partes pagadas de una clase: el pago original y cada diferencia ya cobrada, cada una con su forma de pago. */
const partesPago = r => { const sl = saldosDe(r), base = (r.total || 0) - sl.reduce((t, x) => t + (x.monto || 0), 0);
  return [{ monto: base, medio: r.medio, k: '' }].concat(sl.map((x, i) => ({ monto: x.monto || 0, medio: x.medio, k: '#' + i })).filter(x => x.medio && x.medio !== 'favor')); };
const parseLista = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };

/** Grupos por instructor (cada grupo se cobra como una clase de su tamaño):
 *  - (ninos: reservado por si se vuelve a separar por edades; hoy siempre 0)
 *  - desde 12 años cuenta como adulto; máximo 4 por instructor (Armada 24-11-2026): 5 = 3+2, 8 = 4+4.
 *  - de 5 a 8 se cobra por persona (porPersona) y, si por los niños hace falta un instructor más, se suma porPersona por cada uno (Isidora 25-11).
 *  Ej.: 4 niños = 2+2; 3 niños = 3; 3 niños + 1 adulto = 2+2. */
const edades = r => { const t = []; if (r.menores) t.push(r.menores + ' menor' + (r.menores === 1 ? '' : 'es') + ' de 8'); if (r.ninos) t.push(r.ninos + ' de 7 a 11'); return (t.length ? ' (' + t.join(', ') + ')' : '') + (r.nivel === 'intermedio' ? ' · clase intermedia' : ''); };
const MAX_MENORES = 2, MAX_NINOS = 3, MAX_GRUPO = 4, MAX_WEB = 8; // Armada (24-11-2026): máximo 4 alumnos por instructor
// Formas de pago de las clases anotadas a mano ('Mercado Pago' = reserva online)
const MEDIOS = ['POS', 'Transferencia', 'Efectivo', 'Factura', 'Por pagar', 'Mercado Pago', 'Flow', 'Webpay', 'Webpay crédito', 'Webpay débito'];
/** Reparte la clase entre instructores (Isidora 25-11): máximo 4 personas y máximo 2 menores de 8 por instructor;
 *  un grupo de solo 3 niños puede ir con 1 instructor. Los niños se reparten entre todos los instructores.
 *  Ej.: 3 niños = 1; 2 niños + 2 adultos = 1 (4); 4 niños = 2+2; 6 con 4 niños = 3+3; 8 con 6 niños = 3+3+2. */
function armarGrupos(p, k, c, nMin) {
  c = c || 0;
  for (let n = Math.max(1, Math.ceil(p / MAX_GRUPO), Math.floor(k / MAX_MENORES), Math.ceil(c / MAX_NINOS), Math.min(p, Math.floor(Number(nMin) || 0))); ; n++) {
    const g = Array.from({ length: n }, (_, i) => ({ personas: Math.floor(p / n) + (i < p % n ? 1 : 0), k: Math.floor(k / n) + (i < k % n ? 1 : 0) }));
    if (g.every(x => x.personas <= MAX_GRUPO && (x.k <= MAX_MENORES || (x.k === 3 && x.personas === 3)))) return g;
  }
}
/** Cuántos instructores se pueden elegir (Isidora 28-12): de 1 a 4 personas, los mismos que da la reserva online
 *  (1, o 2 si los niños menores de 8 lo piden: máximo 2 por instructor); de 5 o más van 2 o más. */
function topeInstructores(a, personas, menores, ninos, nivel) {
  const min = cotizar(a, personas, menores, ninos, nivel).instructores;
  return { min, max: personas <= MAX_GRUPO ? min : Infinity };
}
function revisarInstructores(a, n, personas, menores, ninos, nivel) {
  const t = topeInstructores(a, personas, menores, ninos, nivel);
  if (n > t.max) throw err('Para ' + personas + ' persona' + (personas === 1 ? '' : 's') + (menores ? ' con ' + menores + ' niño' + (menores === 1 ? '' : 's') : '') + ' va' + (t.max === 1 ? ' 1 instructor' : 'n ' + t.max + ' instructores') + ', igual que en la reserva online.');
  return t;
}
/** nIns: instructores elegidos a mano. Si son más que los de la tabla, la clase se divide en más grupos y cada grupo se cobra
 *  como una clase de su tamaño (igual que cuando los niños piden otro instructor); de 5 a 8, se suma porPersona por cada uno de más. */
function cotizar(a, personas, menores, ninos, nivel, nIns) {
  personas = Math.floor(Number(personas)); menores = Math.floor(Number(menores) || 0); ninos = Math.floor(Number(ninos) || 0);
  const inter = nivel === 'intermedio'; if (inter) { menores = 0; ninos = 0; personas = Math.min(personas, maxInter(a)); }
  if (!(personas >= 1)) throw err('Elige cuántas personas son.');
  if (menores < 0 || ninos < 0 || menores + ninos > personas) throw err('Revisa cuántos son niños.');
  const grupos = personas > a.maxWeb && !menores && !ninos ? [{ personas, k: 0 }] : armarGrupos(personas, menores, ninos, nIns); // grupo grande anotado a mano: un solo grupo (total a mano)
  let precio = 0, pago = 0;
  const pp = !inter && personas >= 5 && personas <= a.maxWeb ? Number(a.porPersona) || AJUSTES_BASE.porPersona : 0; // 5 a 8: precio por persona
  const extra = pp ? Math.max(0, grupos.length - Math.ceil(personas / MAX_GRUPO)) : 0; // instructores de más que piden los niños: se cobra porPersona por cada uno
  grupos.forEach(g => {
    g.precio = inter ? Number(a.intermedio.precios[g.personas]) || 0 : pp ? g.personas * pp : Number(a.precios[g.personas]) || 0; // intermedio: tabla propia (1 = $50.000; Isidora 25-11)
    g.pago = (inter && Number(a.intermedio.pagos[g.personas])) || Number(g.personas <= 5 ? a.pagos[g.personas] : a.pagos.grupo) || Number(a.pagos.grupo) || 0; // intermedio: pago propio (Isidora 17-12)
    precio += g.precio; pago += g.pago;
  });
  if (extra) { grupos[grupos.length - 1].precio += extra * pp; precio += extra * pp; }
  return { extra, personas, menores, ninos, nivel: inter ? 'intermedio' : '', instructores: grupos.length, grupos, precio, pagoInstructor: pago };
}
/** Máximo de personas en una clase intermedia (Isidora 25-11: 3). */
const maxInter = a => Math.max(1, Number((a.intermedio || {}).max) || AJUSTES_BASE.intermedio.max);
/** Instructores que pueden dar ese tipo de clase (null = todos). */
function soloNivel(a, nivel) {
  return nivel === 'intermedio' ? ((a.intermedio || {}).instructores || []) : null;
}

/** Academia Anual (todos los instructores) y horas fijas de cada uno (talleres, etc.). */
async function leerOcupaciones(db, desde, hasta, a, ins) {
  const [{ results }, ad] = await Promise.all([
    db.prepare("SELECT * FROM ocupaciones WHERE fecha = '' OR fecha BETWEEN ? AND ?").bind(desde, hasta).all(),
    clasesAdultos(db)
  ]);
  return conAdultos(results, ad, desde, hasta).concat(ocupacionesVerano(a, ins, desde, hasta));
}
/** Clases de la Academia de Adultos tal como están en la planilla (copia rápida "espejo"): fecha, hora, movidas y canceladas. */
async function clasesAdultos(db) {
  try {
    const f = await db.prepare("SELECT json_extract(datos, '$.adultos.admin.clases') c FROM espejo WHERE clave = 'anual'").first();
    const l = f && f.c ? JSON.parse(f.c) : null;
    return Array.isArray(l) && l.length ? l.filter(c => esFecha(c.fecha)) : null;
  } catch (_) { return null; }
}
const esAdultos = o => o.origen === 'fijo' && /adultos/i.test(o.motivo || '');
/** Isidora 13-12: la clase de Adultos ocupa el horario del instructor donde realmente está (si se movió, en el día y hora nuevos;
 *  si se canceló, deja libre). La hora fija semanal (lun y sáb 9-11, en Ajustes; del 4-ene al 28-feb-2027 la planilla las pone mié y sáb) sigue valiendo solo después de la última clase
 *  que ya tiene la planilla (unas 5 semanas), para que lo de más adelante igual quede bloqueado. */
function conAdultos(rows, ad, desde, hasta) {
  const fijos = rows.filter(esAdultos);
  if (!ad || !fijos.length) return rows;
  const ultima = ad.reduce((m, c) => c.fecha > m ? c.fecha : m, ''), out = [];
  rows.forEach(o => out.push(esAdultos(o) ? Object.assign({}, o, { despues: ultima }) : o));
  const insts = [...new Set(fijos.map(o => o.instructor))];
  ad.filter(c => !c.cancelada && c.fecha >= desde && c.fecha <= hasta).forEach(c => {
    const h = String(c.horario || '').match(/\d{1,2}[:.]\d{2}/g) || [], ini = normHora(h[0] || c.hora);
    if (!ini) return;
    const fin = normHora(h[1] || '') || deMinR(aMin(ini) + 120);
    insts.forEach(i => out.push({ origen: 'adultos', instructor: i, fecha: c.fecha, dia: -1, desde: ini, hasta: fin, motivo: 'Academia de Adultos' + (c.cambio && !/^Cancel/.test(c.cambio) ? ' (movida)' : '') }));
  });
  return out;
}
const deMinR = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/** ¿Esta ocupación cae ese día? (las semanales con "despues" valen solo pasada esa fecha) */
const caeEl = (o, fecha, dia) => o.fecha ? o.fecha === fecha : o.dia === dia && !(o.despues && fecha <= o.despues);
/** Días cerrados (ajustes.cerrados): los clientes no pueden reservar por la app ni la web; desde la Agenda sí se puede anotar y mover. */
const soloConDia = (a, fecha, inst) => { const l = (a.soloCon || {})[fecha]; return !l || l.includes(inst); };
const noCerrado = (a, fecha) => { if (((a && a.cerrados) || []).includes(fecha)) throw err('El ' + fechaLarga(fecha) + ' Storm está cerrado. Elige otro día.'); };
/** Academia de Verano: cada día de academia bloquea a todos los instructores, menos a los que dan particulares en ese rato (verano.solo). */
function ocupacionesVerano(a, ins, desde, hasta) {
  const v = a && a.verano, out = [];
  if (!v) return out;
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    if (!enVerano(a, f)) continue;
    if (esVerano(a, f) && (v.solo || []).length)
      ins.filter(i => !v.solo.includes(i.nombre)).forEach(i => out.push({ origen: 'verano', instructor: i.nombre, fecha: f, dia: -1, desde: v.desde, hasta: v.hasta, motivo: 'Academia de Verano' }));
    (v.extra || []).filter(x => x.dia === diaSemana(f) && (!x.meses || x.meses.includes(+f.slice(5, 7)))).forEach(x => out.push({ origen: 'verano', instructor: x.instructor, fecha: f, dia: -1, desde: x.desde, hasta: x.hasta, motivo: x.motivo || 'Academia de Verano' }));
  }
  return out;
}
/** ¿La clase cae en el rato de la Academia de Verano y este instructor es de los que dan particulares ahí? (le abre esas horas aunque su semana tipo no las tenga) */
const veranoSolo = (a, inst, fecha, hora) => { const v = a.verano; if (!esVerano(a, fecha) || !(v.solo || []).includes(inst)) return false;
  const ini = aMin(hora); return ini >= aMin(v.desde) && ini < aMin(v.hasta); };
/** Horario de Verano (verano.semana): null si ese día no corre para este instructor (fuera del Verano o no está en la lista); si no, las horas que trabaja. */
const TRAMOS_VERANO = { M: ['08:00', '09:30', '11:00'], T: ['12:30', '14:00', '15:30', '17:00', '18:30'] };
// cada día: 'M', 'T', 'D' o una lista que mezcla horas y tramos (ej. ['11:00', 'T'])
const horasTramo = t => [].concat(t || []).flatMap(x => x === 'D' ? TRAMOS_VERANO.M.concat(TRAMOS_VERANO.T) : TRAMOS_VERANO[x] || [x]);
function semanaVerano(a, inst, fecha) {
  const v = a.verano, s = v && v.semana; if (!s || !enVerano(a, fecha) || !(inst in s)) return null;
  return horasTramo((s[inst] || {})[diaSemana(fecha)]);
}
/** ¿Está al llamado ese día? (solo en la tarde) */
function alLlamado(a, inst, fecha, hora) {
  const v = a.verano, fds = [0, 6].includes(diaSemana(fecha)); if (!v || !v.llamado || !enVerano(a, fecha) || !(fds ? horasTramo('D') : TRAMOS_VERANO.T).includes(hora)) return false;
  const sem = Math.floor((diaUTC(fecha) - diaUTC(v.inicio)) / (7 * 86400000));
  return ((v.llamado[diaSemana(fecha)] || [])).some(x => { const l = String(x).split('|'); return l[((sem % l.length) + l.length) % l.length] === inst; });
}
/** Celeste (verano.soloNinos): solo clases donde todos son niños */
const sirveNinos = (a, inst, personas, menores, ninos) => !(((a.verano || {}).soloNinos || []).includes(inst)) || (Number(menores) || 0) + (Number(ninos) || 0) >= (Number(personas) || 1);
/** Verano (verano.ultimo): Diego es la última opción, salvo Intermedio */
const esPrimero = (a, inst, fecha, personas, nivel) => { const r = ((a.verano || {}).primero || {})[inst], n = Number(personas) || 0;
  return !!r && nivel !== 'intermedio' && enVerano(a, fecha) && (r.dias || []).includes(diaSemana(fecha)) && n >= r.personas[0] && n <= r.personas[1]; };
const esUltimo = (a, inst, fecha, personas, nivel, hora) => nivel !== 'intermedio' && enVerano(a, fecha) && (((a.verano || {}).ultimo || []).includes(inst)) && !esPrimero(a, inst, fecha, personas, nivel) && !(hora && activado(a, inst, fecha, hora));
/** "Estoy disponible" (Isidora 31-12): el instructor se activa él mismo desde su app esas horas (ajustes.activados { fecha: { nombre: [horas] } }).
 *  Cuenta como uno más de turno; la academia, los bloqueos, las vacaciones y sus clases igual mandan. */
const activado = (a, inst, fecha, hora) => { const l = ((a.activados || {})[fecha] || {})[inst]; return !!l && (hora ? l.includes(hora) : l.length > 0); };
/** Isidora 31-12: si a todos los de turno que quedan libres a esa hora les tocaría una 3ª clase seguida, entra el del llamado (y después Diego) para que descansen. */
/** ¿Está esa hora solo porque se activó él mismo? (no le tocaba por turno; Diego de lunes a viernes cuenta como activado) */
const soloActivado = (a, ag, n, fecha, hora, personas, nivel) => activado(a, n, fecha, hora) && !(ag.deTurno && ag.deTurno(n, fecha, hora) && !esUltimo(a, n, fecha, personas, nivel));
const turnoCansado = (a, ag, act, fecha, hora, personas, nivel) => { if (!enVerano(a, fecha)) return false;
  const turno = act.filter(i => ag.libre(i.nombre, fecha, hora) && !esUltimo(a, i.nombre, fecha, personas, nivel, hora) && !soloActivado(a, ag, i.nombre, fecha, hora, personas, nivel));
  return turno.length > 0 && turno.every(i => pasaTope(ag, a, i.nombre, fecha, hora)); };
/** Verano (verano.ninosPrimero): en una clase de puros niños, Celeste primero */
const ninosPrimero = (a, inst, fecha, personas, menores, ninos) => enVerano(a, fecha) && (((a.verano || {}).ninosPrimero || []).includes(inst)) && personas != null && (Number(menores) || 0) + (Number(ninos) || 0) >= (Number(personas) || 1);
/** ¿La clase (hora + duración) se cruza con algo que el instructor ya tiene ese día? Devuelve el motivo. */
function cruce(ocu, inst, fecha, hora, duracion) {
  const ini = aMin(hora), fin = ini + duracion, dia = diaSemana(fecha);
  const o = ocu.find(o => leToca(o, inst) && caeEl(o, fecha, dia) && aMin(o.desde) < fin && aMin(o.hasta) > ini);
  return o ? o.motivo || 'Ocupado' : '';
}
/** Copia las clases de la Academia Anual desde el calendario Storm (planilla Anual). Si Google no responde, quedan las de la última vez. */
async function sincronizarAnual(env, forzar) {
  const db = env.DB, ultimo = await db.prepare("SELECT valor FROM ajustes WHERE clave = 'anualSync'").first();
  const ult = ultimo ? JSON.parse(ultimo.valor) : {};
  if (!forzar && ult.ms && Date.now() - ult.ms < 3600000) return ult;
  const hoy = ahoraChile().fecha, [y, m] = hoy.split('-').map(Number), filas = [];
  for (let k = 0; k < 3; k++) {
    const mm = (m - 1 + k) % 12, yy = y + Math.floor((m - 1 + k) / 12);
    const r = await fetch(env.ANUAL_API || ANUAL_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', body: JSON.stringify({ accion: 'calendario', mes: MESES[mm] + ' ' + yy }) });
    const d = await r.json();
    if (!d.ok) throw new Error('Calendario Anual: ' + (d.error || r.status));
    (d.clases || []).forEach(c => {
      const h = String(c.horario || '').match(/\d{1,2}[:.]\d{2}/g) || [];
      // Se guardan también los días ya pasados del mes, para que la agenda de días anteriores siga mostrando la clase.
      // Surfskate bloquea solo a los instructores que la dan; Surf bloquea a todos.
      if (esFecha(c.fecha) && h.length >= 2) (/skate/i.test(c.clase || '') ? INST_SKATE : ['*']).forEach(i => filas.push([i, c.fecha, normHora(h[0]), normHora(h[1]), 'Academia Anual · ' + (c.clase || '')]));
    });
  }
  const st = [db.prepare("DELETE FROM ocupaciones WHERE origen = 'anual'")];
  filas.forEach(f => st.push(db.prepare("INSERT INTO ocupaciones (origen, instructor, fecha, desde, hasta, motivo) VALUES ('anual', ?, ?, ?, ?, ?)").bind(...f)));
  const info = { ms: Date.now(), cuando: hoy + ' ' + ahoraChile().hora, clases: new Set(filas.map(f => f[1] + f[2])).size };
  st.push(db.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('anualSync', ?)").bind(JSON.stringify(info)));
  await db.batch(st);
  return info;
}

/** Ocupación y disponibilidad de los próximos días. */
async function estadoAgenda(db, a, desde, hasta, nivel) {
  const ahoraMs = Date.now();
  const ins = await instructores(db);
  const [sem, exc, blo, ocu] = await Promise.all([
    db.prepare('SELECT * FROM semana').all(),
    db.prepare('SELECT * FROM excepciones WHERE fecha BETWEEN ? AND ?').bind(desde, hasta).all(),
    db.prepare('SELECT instructor, fecha, hora, ref, hasta FROM bloques WHERE fecha BETWEEN ? AND ? AND (hasta = 0 OR hasta > ?)').bind(desde, hasta, ahoraMs).all(),
    leerOcupaciones(db, desde, hasta, a, ins)
  ]);
  const semana = {}; sem.results.forEach(r => { (semana[r.instructor] = semana[r.instructor] || {})[r.dia] = parseLista(r.horas); });
  const excep = {}; exc.results.forEach(r => { excep[r.instructor + '|' + r.fecha + '|' + r.hora] = !!r.libre; });
  const ocupado = new Set(blo.results.map(r => r.instructor + '|' + r.fecha + '|' + r.hora));
  // Una clase puesta "igual" encima de otra no tiene todos sus bloques (la llave única): se suman desde las clases mismas,
  // así si se cancela la otra, ese rato sigue tomado para la web.
  const vivas = await db.prepare("SELECT fecha, hora, duracion, instructores, pagos, nota, estado FROM reservas WHERE fecha BETWEEN ? AND ? AND estado IN ('pagada', 'revisar', 'pendiente')").bind(desde, hasta).all();
  vivas.results.filter(r => r.estado !== 'pendiente' || aMano(r)).forEach(r => enClase(r).forEach(i => bloquesDe(r.hora, durDe(a, r)).forEach(b => ocupado.add(i + '|' + r.fecha + '|' + b))));
  // Isidora 30-12: en Verano la clase Intermedio se puede reservar cualquier día con Francisco o Diego (no se dan muchas), aunque ese día no tengan
  // turno de particulares; igual respetan la academia y sus otros bloqueos. Solo para Intermedio: no se suman a las clases normales.
  const inter = nivel === 'intermedio' && (a.verano || {}).intermedioSiempre !== false;
  const disponible = (inst, fecha, hora) => activado(a, inst, fecha, hora) || deTurno(inst, fecha, hora);
  // su horario de siempre, sin lo que se activó él mismo
  const deTurno = (inst, fecha, hora) => {
    const k = inst + '|' + fecha + '|';
    if ((k + hora) in excep) return excep[k + hora];
    if (k in excep) return excep[k];
    if (veranoSolo(a, inst, fecha, hora)) return true;
    const sv = semanaVerano(a, inst, fecha); if (sv) return sv.includes(hora) || (inter && horasTramo('D').includes(hora));
    return ((semana[inst] || {})[diaSemana(fecha)] || []).includes(horaBase(a, fecha, hora));
  };
  const enOtraCosa = (inst, fecha, hora, dur) => cruce(ocu, inst, fecha, hora, dur || a.duracion);
  const sinChoque = (inst, fecha, hora, dur) => !enOtraCosa(inst, fecha, hora, dur) && bloquesDe(hora, dur || a.duracion).every(b => !ocupado.has(inst + '|' + fecha + '|' + b));
  const libre = (inst, fecha, hora) => disponible(inst, fecha, hora) && sinChoque(inst, fecha, hora);
  return { ins, semana, excep, ocupado, disponible, deTurno, libre, sinChoque, bloques: blo.results };
}

/** ¿Se puede reservar ese horario ahora? (anticipación y nunca de noche para la mañana) */
function permitido(a, fecha, hora, ahora = ahoraChile()) {
  const ya = minLocal(ahora.fecha, ahora.hora), clase = minLocal(fecha, hora);
  if ((a.cerrados || []).includes(fecha)) return false;
  if ((a.abreDesde || {})[fecha] && aMin(hora) < aMin(a.abreDesde[fecha])) return false;
  if (clase - ya < a.minHoras * 60) return false;
  if (clase > minLocal(sumarDias(ahora.fecha, a.diasAdelante), '23:59')) return false;
  if (!mismoDiaLibre(a, fecha) && aMin(hora) < aMin(a.horaTarde) && ya > minLocal(sumarDias(fecha, -1), a.cierreNoche)) return false;
  // temporada alta: la mañana (antes de mismoDia.manana) se reserva hasta cierreNoche del día anterior (Isidora 28-12); el resto, hasta minHoras antes
  if (mismoDiaLibre(a, fecha) && aMin(hora) < aMin((a.mismoDia || {}).manana || AJUSTES_BASE.mismoDia.manana) && ya > minLocal(sumarDias(fecha, -1), a.cierreNoche)) return false;
  return true;
}
/** ¿Con quiénes se puede reservar ese horario ahora? null = con todos (regla normal); lista = solo con los que están en la escuela; [] = con nadie.
 *  Están en la escuela: los que se prendieron hoy en la Agenda, y (Isidora 5-12) los que terminan una clase pagada justo antes de esta (Isidora 7-12: solo la hora de después). */
function quienesPuede(a, fecha, hora, ahora = ahoraChile(), ag = null) {
  if (permitido(a, fecha, hora, ahora)) return null;
  const es = Object.assign({}, AJUSTES_BASE.escuela, a.escuela), ee = a.enEscuela || {}, num = (v, d) => isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d;
  const falta = aMin(hora) - aMin(ahora.hora), okEsc = falta >= num(es.minHoras, 1) * 60, okPeg = falta >= num(es.minPegada, 2) * 60;
  if (fecha !== ahora.fecha || (a.cerrados || []).includes(fecha)) return [];
  if ((a.abreDesde || {})[fecha] && aMin(hora) < aMin(a.abreDesde[fecha])) return [];
  if (!okEsc && !okPeg) return [];
  const ini = aMin(hora), fin = ini + a.duracion;
  const out = new Set(okEsc && ee.fecha === fecha ? Object.keys(ee.lista || {}).filter(n => fin <= aMin(ee.lista[n])) : []);
  // clase pagada que termina justo cuando parte esta (solo la de después, Isidora 7-12)
  const clases = {}; ((ag && ag.bloques) || []).filter(b => b.fecha === fecha && !Number(b.hasta)).forEach(b => {
    const k = b.instructor + '|' + b.ref, m = aMin(b.hora); const c = clases[k] || (clases[k] = { n: b.instructor, d: m, h: m + BLOQUE });
    c.d = Math.min(c.d, m); c.h = Math.max(c.h, m + BLOQUE); });
  if (okPeg) Object.values(clases).forEach(c => { if (c.h === ini) out.add(c.n); });
  return [...out];
}
/** ¿Ese día se puede reservar hasta minHoras antes, sin el cierre de la noche? (fines de semana y temporada de Verano) */
const mismoDiaLibre = (a, fecha) => { const m = a.mismoDia || {}; return (m.dias || []).includes(diaSemana(fecha)) || (!!m.desde && !!m.hasta && fecha >= m.desde && fecha <= m.hasta); };

/** Tope de la Academia de Verano: si la clase cae en ese rato, solo pueden darla los instructores que ya tienen particulares ahí,
 *  más los que falten para llegar al tope (1). lista = nombres ya ordenados; devuelve la lista recortada. */
/** enVerano = la fecha cae en la temporada; esVerano = además es día de academia (lun, mar, jue, vie) */
const enVerano = (a, fecha) => { const v = a.verano; return !!v && (v.inicio && v.fin ? fecha >= v.inicio && fecha <= v.fin : (v.meses || []).includes(+fecha.slice(5, 7))); };
const esVerano = (a, fecha) => enVerano(a, fecha) && (a.verano.dias || []).includes(diaSemana(fecha));
/** Horarios de ese día (en días de Academia de Verano, corridos según verano.cambios) */
const temprano = (a, fecha) => { const t = a.verano && a.verano.finde; return t && enVerano(a, fecha) && (t.dias || []).includes(diaSemana(fecha)) ? t : null; };
const horasDia = (a, fecha) => { const t = temprano(a, fecha), l = esVerano(a, fecha) ? a.horarios.map(h => (a.verano.cambios || {})[h] || h) : a.horarios.slice();
  if (t) l.push(t.hora); return [...new Set(l)].sort(); };
/** ¿Esa hora pide un mínimo de personas? (8:00 de los fines de semana del Verano: 2 o más) */
const minPersonasHora = (a, fecha, hora) => { const t = temprano(a, fecha); return t && t.hora === hora ? Number(t.minPersonas) || 1 : 1; };
/** Hora de la semana tipo que corresponde (11:00 de verano = 10:30 de la semana tipo) */
const horaBase = (a, fecha, hora) => { const t = temprano(a, fecha); if (t && t.hora === hora) return t.base; if (!esVerano(a, fecha)) return hora; const c = a.verano.cambios || {}; return Object.keys(c).find(k => c[k] === hora) || hora; };
function topeVerano(a, ag, fecha, hora, lista) {
  const v = a.verano;
  if (!esVerano(a, fecha) || !v.instructores) return lista; // con verano.solo el bloqueo va en las ocupaciones
  const ini = aMin(hora), fin = ini + a.duracion, d = aMin(v.desde), h = aMin(v.hasta);
  if (fin <= d || ini >= h) return lista;
  const usados = new Set(ag.bloques.filter(b => b.fecha === fecha && aMin(b.hora) >= d && aMin(b.hora) < h).map(b => b.instructor));
  const cupo = Math.max(0, (Number(v.instructores) || 0) - usados.size);
  return lista.filter(n => usados.has(n)).concat(lista.filter(n => !usados.has(n)).slice(0, cupo));
}

/** El del llamado (o Diego de emergencia) libre a esa hora: solo cuenta con el día lleno (respaldo) */
const respaldoLibre = (a, ag, n, f, h) => alLlamado(a, n, f, h) && ag.sinChoque(n, f, h);
/** Horas que se pueden reservar ese día. El del llamado y Diego de emergencia (verano.ultimo) solo cuentan si con los que tienen turno
 *  ya no queda NINGUNA hora ese día (Isidora 30-12: "si ya está el full day, ahí activa Diego y la persona que está al llamado"). */
function horasReservables(a, ag, f, hoy, activos, personas, c, respaldo) {
  const horas = horasDia(a, f).filter(h => { if (personas < minPersonasHora(a, f, h)) return false; const qp = quienesPuede(a, f, h, hoy, ag); if (qp && !qp.length) return false;
    const lista = respaldo ? activos : activos.filter(i => !esUltimo(a, i.nombre, f, personas, c.nivel, h));
    return topeVerano(a, ag, f, h, lista.filter(i => (qp ? qp.includes(i.nombre) && ag.sinChoque(i.nombre, f, h) : ag.libre(i.nombre, f, h) || (respaldo && respaldoLibre(a, ag, i.nombre, f, h))) && soloConDia(a, f, i.nombre)).map(i => i.nombre)).length >= c.instructores; });
  return horas.length || respaldo ? horas : horasReservables(a, ag, f, hoy, activos, personas, c, true);
}
/** ¿Se abre el respaldo (llamado y Diego de emergencia) ese día? Solo si el día está lleno con los que tienen turno */
const respaldoEntra = (a, ag, f, hoy, activos, personas, c) => !horasReservablesSin(a, ag, f, hoy, activos, personas, c);
/** Con solo los que tienen turno, ¿queda alguna hora? */
const horasReservablesSin = (a, ag, f, hoy, activos, personas, c) => {
  return horasDia(a, f).some(h => { if (personas < minPersonasHora(a, f, h)) return false; const qp = quienesPuede(a, f, h, hoy, ag); if (qp && !qp.length) return false;
    const lista = activos.filter(i => !esUltimo(a, i.nombre, f, personas, c.nivel, h));
    return topeVerano(a, ag, f, h, lista.filter(i => (qp ? qp.includes(i.nombre) && ag.sinChoque(i.nombre, f, h) : ag.libre(i.nombre, f, h)) && soloConDia(a, f, i.nombre)).map(i => i.nombre)).length >= c.instructores; }); };
async function disponibilidad(db, d) {
  const a = await ajustes(db);
  const hoy = ahoraChile();
  const personas = Math.max(1, Math.min(a.maxWeb, Math.floor(Number(d.personas) || 1)));
  const c = cotizar(a, personas, Math.min(personas, Math.floor(Number(d.menores) || 0)), Math.floor(Number(d.ninos) || 0), d.nivel), solo = soloNivel(a, c.nivel);
  const hasta = sumarDias(hoy.fecha, a.diasAdelante);
  const ag = await estadoAgenda(db, a, hoy.fecha, hasta, c.nivel);
  // Otra clase en el mismo carro (Isidora 31-12): las que ya eligió para otros grupos toman sus instructores, y a la misma hora no pasan de maxWeb en total
  const carro = ordenCarro(a, (Array.isArray(d.carro) ? d.carro : []).slice(0, MAX_VARIAS).map(x => Object.assign(grupoDe(a, x || {}), { fecha: String((x || {}).fecha || ''), hora: normHora((x || {}).hora) }))
    .filter(x => esFecha(x.fecha) && x.hora && x.personas >= 1 && x.fecha >= hoy.fecha && x.fecha <= hasta));
  await ocuparCarro(db, a, ag, c.nivel, carro, hoy.fecha, hasta, hoy);
  const enHora = {}; carro.forEach(x => enHora[x.fecha + ' ' + x.hora] = (enHora[x.fecha + ' ' + x.hora] || 0) + x.personas);
  const activos = ag.ins.filter(i => i.activo && (!solo || solo.includes(i.nombre)) && sirveNinos(a, i.nombre, personas, c.menores, c.ninos));
  const dias = {};
  for (let f = hoy.fecha; f <= hasta; f = sumarDias(f, 1)) {
    const horas = horasReservables(a, ag, f, hoy, activos, personas, c).filter(h => (enHora[f + ' ' + h] || 0) + personas <= a.maxWeb);
    if (horas.length) dias[f] = horas;
  }
  return { ok: true, pack: a.pack || AJUSTES_BASE.pack, precios: a.precios, porPersona: a.porPersona, intermedio: a.intermedio.precios, maxInter: maxInter(a), maxWeb: a.maxWeb, duracion: a.duracion, lugar: a.lugar, whatsapp: WHATSAPP, cotizacion: c, dias, hoy: hoy.fecha, hasta };
}

// ---------- reservar y pagar ----------
const nuevaClave = () => [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 14);
const linkFicha = r => PAGINA + 'ficha/?r=' + encodeURIComponent(r.ref) + '&k=' + encodeURIComponent(r.clave || '') + (enIngles(r) ? '&l=en' : '');
const nuevaRef = () => { const t = ahoraChile(); return 'ES-' + t.fecha.slice(2).replace(/-/g, '') + '-' + t.hora.replace(':', '') + '-' + Math.floor(Math.random() * 9000 + 1000); };
const shuffle = arr => { const x = arr.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

/** Cuántas clases seguidas quedaría haciendo el instructor si toma esta (0 = ninguna pegada). */
function seguidasSi(ag, a, n, fecha, hora) {
  const blq = Math.ceil(a.duracion / BLOQUE), ini = Math.floor(aMin(hora) / BLOQUE) * BLOQUE, tiene = m => ag.ocupado.has(n + '|' + fecha + '|' + deMin(m));
  let blo = blq, pegada = false;
  for (let m = ini - BLOQUE; tiene(m); m -= BLOQUE) { blo++; pegada = true; }
  for (let m = ini + blq * BLOQUE; tiene(m); m += BLOQUE) { blo++; pegada = true; }
  return pegada ? Math.ceil(blo / blq) : 0;
}
/** ¿Tomar esta clase lo dejaría con más clases seguidas que el máximo? (va al final de la lista) */
const pasaTope = (ag, a, n, fecha, hora) => seguidasSi(ag, a, n, fecha, hora) > (Number(a.maxSeguidas) || 2);
/** Reparto parejo (Isidora 13-12: "siempre uno, luego otro y luego otro"):
 *  1. a mano: primero los que tienen ese horario en su semana (el horario manda)
 *  2. pasarse de maxSeguidas seguidas solo si no queda otro (Isidora 13-12: se puede si es necesario)
 *  3. el que tiene menos clases ese día (así a cada uno le toca una antes de que alguien tenga dos)
 *  4. orden fijo (Isidora 19-12): Emerson, luego Francisco, luego Cristopher, después el resto
 *  5. entre los demás, el que la puede hacer seguida (sin esperar en el agua)
 *  6. al azar */
function elegir(ag, a, fecha, hora, aMano, dur, enEscuela, personas, menores, ninos, nivel, respaldo, descanso) {
  const pr = Object.assign({}, AJUSTES_BASE.prioridad, a.prioridad), lista = Array.isArray(pr.orden) ? pr.orden : AJUSTES_BASE.prioridad.orden;
  const pref = n => { const i = lista.indexOf(n); return i < 0 ? 99 : i; };
  const nDia = n => new Set(ag.bloques.filter(b => b.instructor === n && b.fecha === fecha).map(b => b.ref)).size;
  const tope = n => pasaTope(ag, a, n, fecha, hora) ? 1 : 0, pegada = n => seguidasSi(ag, a, n, fecha, hora) ? 1 : 0;
  const sirve = aMano ? (n, f, h) => ag.sinChoque(n, f, h, dur) : enEscuela ? (n, f, h) => enEscuela.includes(n) && ag.sinChoque(n, f, h) : respaldo ? (n, f, h) => ag.libre(n, f, h) || respaldoLibre(a, ag, n, f, h) : ag.libre, marco = n => ag.disponible(n, fecha, hora) ? 1 : 0;
  // al llamado (Verano): solo si los de turno están ocupados; Celeste solo con niños (con personas desconocidas no se filtra)
  const llama = n => { const sv = semanaVerano(a, n, fecha); return sv && !sv.includes(hora) && !activado(a, n, fecha, hora) && alLlamado(a, n, fecha, hora) ? 1 : 0; };
  // descanso (Isidora 31-12): los de turno ya llevan 2 seguidas, así que primero el del llamado, después Diego y recién al final ellos
  const cansa = n => descanso && pasaTope(ag, a, n, fecha, hora) ? 1 : 0;
  // Isidora 31-12: el que se activó él mismo va después de los de turno y antes del del llamado (0 turno, 1 se activó, 2 al llamado)
  const extra = n => !aMano && soloActivado(a, ag, n, fecha, hora, personas, nivel) ? 1 : 0, rango = n => llama(n) ? 2 : extra(n);
  const ninosOk = n => personas == null || menores == null || sirveNinos(a, n, personas, menores, ninos);
  // Diego (verano.ultimo, Isidora 30-12): por la web le toca solo si no queda nadie más con turno, para no perder la reserva
  const fuera = n => !aMano && esUltimo(a, n, fecha, personas, nivel, hora) ? 1 : 0, prim = n => !aMano && esPrimero(a, n, fecha, personas, nivel) ? 0 : 1, nino = n => ninosPrimero(a, n, fecha, personas, menores, ninos) ? 0 : 1;
  return shuffle(ag.ins.filter(i => i.activo && sirve(i.nombre, fecha, hora) && ninosOk(i.nombre)).map(i => i.nombre))
    .sort((x, y) => (aMano ? marco(y) - marco(x) : 0) || cansa(x) - cansa(y) || fuera(x) - fuera(y) || rango(x) - rango(y) || prim(x) - prim(y) || tope(x) - tope(y) || nino(x) - nino(y) || nDia(x) - nDia(y) || pref(x) - pref(y) || pegada(y) - pegada(x));
}
/** Tarifas propias por instructor (ej. Diego cobra más). Vacío = tabla general. */
async function tarifas(db) {
  const { results } = await db.prepare('SELECT nombre, tarifas FROM instructores').all();
  const t = {}; results.forEach(r => { try { const x = JSON.parse(r.tarifas || 'null'); if (x) t[r.nombre] = x; } catch (_) {} });
  return t;
}
/** Cuánto gana cada instructor en esta clase. Cada uno toma un grupo (pareja de niños o el resto); los extras se pagan como grupo.
 *  Si Isidora escribió el pago a mano, es el pago de CADA instructor. */
function repartirPago(a, tar, personas, menores, ninos, ins, pagoManual, nivel) {
  const out = {};
  if (pagoManual != null) { ins.forEach(n => out[n] = pagoManual); out._manual = 1; return out; } // escrito a mano: es lo que gana CADA instructor
  const c = cotizar(a, personas, menores, ninos, nivel, menores > 0 && personas <= MAX_GRUPO ? ins.length : 0); // 2º instructor por los niños: cada uno toma su grupo
  ins.forEach((n, k) => {
    const g = c.grupos[k], clave = g && g.personas <= 5 ? g.personas : 'grupo', t = tar[n] || {};
    // Clase Intermedio (Isidora 17-12): se paga con su propia tabla (Ajustes > Precios), igual para Diego y Francisco
    if (c.nivel === 'intermedio' && g && Number(a.intermedio.pagos[g.personas])) { out[n] = Number(a.intermedio.pagos[g.personas]); return; }
    out[n] = Number(t[clave]) || Number(a.pagos[clave]) || Number(t.grupo) || Number(a.pagos.grupo) || 0;
  });
  return out;
}
/** Pago por instructor escrito a mano antes (o null si se calculó con la tabla) */
const manualDe = p => { if (!p || !p._manual) return null; const v = Object.keys(p).filter(k => k[0] !== '_').map(k => Number(p[k]) || 0); return v.length ? v[0] : null; };
const sumaPagos = p => Object.keys(p).filter(k => k[0] !== '_').reduce((t, k) => t + (Number(p[k]) || 0), 0) + Object.values(p._ayudantes || {}).reduce((t, v) => t + (Number(v) || 0), 0);
/** Ayudantes de una clase (Isidora 6-12): { nombre: pago }. Van dentro de "pagos" con la llave _ayudantes, así cuentan en pagos y Finanzas. */
const PAGO_AYUDANTE = 10000;
function ayudantesDe(r) { try { const p = JSON.parse(r.pagos || 'null'); return p && p._ayudantes && typeof p._ayudantes === 'object' ? p._ayudantes : {}; } catch (_) { return {}; } }
/** Quienes ocupan el horario de la clase: instructores y ayudantes. */
const enClase = r => { const l = parseLista(r.instructores); return l.concat(Object.keys(ayudantesDe(r)).filter(n => !l.includes(n))); };
/** Pagos por persona de una reserva guardada, con sus ayudantes (las antiguas sin detalle se reparten igual). conAy = false: solo instructores. */
function pagosDe(r, conAy = true) {
  try { const p = JSON.parse(r.pagos || 'null'); if (p) { const ay = p._ayudantes || {}; delete p._manual; delete p._ayudantes; if (conAy) Object.keys(ay).forEach(n => p[n] = (p[n] || 0) + (Number(ay[n]) || 0)); return p; } } catch (_) {}
  const l = parseLista(r.instructores), o = {}; l.forEach(i => o[i] = Math.round((r.pago_instructor || 0) / Math.max(1, l.length))); return o;
}

/** Guarda la reserva y ocupa los bloques en un solo paso: si alguien tomó el horario un segundo antes, falla entera. */
async function guardarReserva(db, a, r, hastaMs) {
  r.pagos = repartirPago(a, await tarifas(db), r.personas, r.menores, r.ninos || 0, r.instructores, r.pagoManual == null ? null : r.pagoManual, r.nivel);
  r.pago_instructor = sumaPagos(r.pagos);
  const st = [db.prepare(`INSERT INTO reservas (ref, creada, creada_ms, estado, fecha, hora, personas, menores, ninos, instructores, nombre, telefono, correo, comentario, total, pago_instructor, medio, orden_mp, nota, clave, pagos, duracion, nivel)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(r.ref, r.creada, r.creada_ms, r.estado, r.fecha, r.hora, r.personas, r.menores, r.ninos || 0, JSON.stringify(r.instructores),
      r.nombre, r.telefono, r.correo, r.comentario, r.total, r.pago_instructor, r.medio, r.orden_mp || '', r.nota || '', r.clave || (r.clave = nuevaClave()), JSON.stringify(r.pagos), Number(r.duracion) || 0, r.nivel || '')];
  const fz = r.forzar || new Set();
  r.instructores.forEach(i => bloquesDe(r.hora, durDe(a, r)).forEach(b => st.push(insBloque(db, fz.has(i)).bind(i, r.fecha, b, r.ref, hastaMs))));
  if (r.pack) st.push(db.prepare('UPDATE reservas SET pack = ? WHERE ref = ?').bind(r.pack, r.ref));
  await db.batch(st);
}
const limpiarRetenciones = db => db.prepare('DELETE FROM bloques WHERE hasta > 0 AND hasta < ?').bind(Date.now()).run();

/** Instructores que pueden tomar esta clase por la web, en el orden en que se eligen (el mismo para reservar y para simular el carro). */
function libresPara(a, ag, fecha, hora, qp, personas, c) {
  const solo = soloNivel(a, c.nivel);
  const act = ag.ins.filter(i => i.activo && (!solo || solo.includes(i.nombre)) && sirveNinos(a, i.nombre, personas, c.menores, c.ninos)), descanso = !qp && turnoCansado(a, ag, act, fecha, hora, personas, c.nivel), entra = descanso || respaldoEntra(a, ag, fecha, ahoraChile(), act, personas, c);
  return topeVerano(a, ag, fecha, hora, elegir(ag, a, fecha, hora, false, 0, qp, personas, c.menores, c.ninos, c.nivel, entra, descanso).filter(n => (!qp || qp.includes(n)) && (!solo || solo.includes(n)) && soloConDia(a, fecha, n) && (entra || !esUltimo(a, n, fecha, personas, c.nivel, hora))));
}
/** Otra clase el mismo día (Isidora 31-12: amigos o familia de distinto nivel o en otra hora, pagado junto).
 *  Cada clase del carro trae su grupo: { fecha, hora, g, nivel, personas, menores, ninos }. Se ordenan como se reservan:
 *  por día y hora, y a la misma hora primero la intermedia y la que pide más instructores (así la más difícil toma primero a los suyos). */
const MAX_VARIAS = 10;
function grupoDe(a, x) {
  const nivel = x.nivel === 'intermedio' ? 'intermedio' : '', personas = Math.floor(Number(x.personas)), menores = Math.max(0, Math.floor(Number(x.menores) || 0)), ninos = Math.max(0, Math.floor(Number(x.ninos) || 0));
  return { nivel, personas, menores: Math.min(menores, personas || 0), ninos };
}
function ordenCarro(a, l) {
  const ins = x => { try { return cotizar(a, x.personas, x.menores, x.ninos, x.nivel).instructores; } catch (_) { return 1; } };
  return l.sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora) || (y.nivel === 'intermedio') - (x.nivel === 'intermedio') || ins(y) - ins(x));
}
/** Reglas del carro (las de siempre no se saltan partiendo el grupo):
 *  - a la misma hora, en total, no más que las que se reservan por la web (9 o más: WhatsApp)
 *  - si a la misma hora y mismo nivel salen más baratas partidas que juntas, no se puede (con la tabla de hoy nunca pasa). */
function revisarCarro(a, l) {
  const hora = {}; l.forEach(x => (hora[x.fecha + ' ' + x.hora] = hora[x.fecha + ' ' + x.hora] || []).push(x));
  Object.values(hora).forEach(xs => {
    if (xs.length < 2) return;
    const n = xs.reduce((s, x) => s + x.personas, 0), f = xs[0];
    if (n > a.maxWeb) throw err(fechaLarga(f.fecha).replace(/^./, c => c.toUpperCase()) + ', ' + f.hora + ': a la misma hora se reservan hasta ' + a.maxWeb + ' personas por la web. Para más, escríbenos por WhatsApp.');
    ['', 'intermedio'].forEach(nv => {
      const m = xs.filter(x => x.nivel === nv); if (m.length < 2) return;
      const p = m.reduce((s, x) => s + x.personas, 0), k = m.reduce((s, x) => s + x.menores, 0), c = m.reduce((s, x) => s + x.ninos, 0);
      if (nv === 'intermedio' && p > maxInter(a)) return; // juntas no caben en una clase intermedia: son dos clases de verdad
      let junta; try { junta = cotizar(a, p, k, c, nv).precio; } catch (_) { return; }
      const partidas = m.reduce((s, x) => s + cotizar(a, x.personas, x.menores, x.ninos, x.nivel).precio, 0);
      if (partidas < junta) throw err(fechaLarga(f.fecha).replace(/^./, c => c.toUpperCase()) + ', ' + f.hora + ': si van juntos al mismo nivel, reserva una sola clase para ' + p + ' personas.');
    });
  });
}
/** Disponibilidad con el carro: las clases que ya eligió (de otros grupos) toman sus instructores, como si ya estuvieran reservadas. */
async function ocuparCarro(db, a, ag, nivel, carro, desde, hasta, hoy) {
  if (!carro.length) return;
  const ags = { [nivel]: ag };
  for (const nv of new Set(carro.map(x => x.nivel))) if (!ags[nv]) ags[nv] = await estadoAgenda(db, a, desde, hasta, nv);
  carro.forEach((x, i) => {
    let c; try { c = cotizar(a, x.personas, x.menores, x.ninos, x.nivel); } catch (_) { return; }
    const g = ags[x.nivel], qp = quienesPuede(a, x.fecha, x.hora, hoy, g);
    if (qp && !qp.length) return;
    const quienes = libresPara(a, g, x.fecha, x.hora, qp, x.personas, c).slice(0, c.instructores);
    Object.values(ags).forEach(ag2 => quienes.forEach(n => bloquesDe(x.hora, a.duracion).forEach(b => { ag2.ocupado.add(n + '|' + x.fecha + '|' + b); ag2.bloques.push({ instructor: n, fecha: x.fecha, hora: b, ref: 'carro-' + i, hasta: 1 }); })));
  });
}

async function reservar(env, d, ctx, varias) {
  const db = env.DB, a = await ajustes(db);
  const fecha = String(d.fecha || ''), hora = normHora(d.hora);
  if (!esFecha(fecha) || !hora || !horasDia(a, fecha).includes(hora)) throw err('Elige un día y un horario.');
  noCerrado(a, fecha);
  // Agendar con su pack (link personal): mismas personas del pack, sin pagar.
  const conPack = d.pack && d.pack !== 'comprar' ? await packDelLink(db, d.pack, d.k) : null;
  if (conPack) { if (conPack.quedan <= 0) throw err('Ya usaste todas las clases de tu pack.'); if (fecha > conPack.vence) throw err('Tu pack vence el ' + fechaLarga(conPack.vence) + '. Elige un día hasta esa fecha.'); d.personas = conPack.personas; d.menores = conPack.menores || 0; d.ninos = 0; d.nivel = conPack.nivel || ''; }
  const personas = Math.floor(Number(d.personas));
  const tope = d.nivel === 'intermedio' ? maxInter(a) : a.maxWeb;
  if (!(personas >= 1 && personas <= tope)) throw err('Para más de ' + tope + ' personas escríbenos por WhatsApp.');
  if (personas < minPersonasHora(a, fecha, hora)) throw err('La clase de las ' + hora + ' es para ' + minPersonasHora(a, fecha, hora) + ' personas o más. Elige otro horario.');
  const c = cotizar(a, personas, d.menores, d.ninos, d.nivel), solo = soloNivel(a, c.nivel);
  const nombre = nombrePropio(d.nombre), telefono = String(d.telefono || '').trim(), correo = norm(d.correo), comentario = String(d.comentario || '').trim().slice(0, 500);
  if (nombre.length < 2) throw err('Escribe tu nombre.');
  if (telefono.replace(/\D/g, '').length < 8) throw err('Revisa tu teléfono.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw err('Revisa tu correo.');
  if (!d.acepta) throw err('Para reservar, acepta las condiciones.');
  const qp = quienesPuede(a, fecha, hora, ahoraChile(), await estadoAgenda(db, a, fecha, fecha)); // lista = solo con los instructores que están en la escuela
  if (qp && !qp.length) throw err('Ese horario ya no se puede reservar. Elige otro.');
  if (!conPack && !env.MP_TOKEN) throw err('Las reservas en línea no están activas en este momento. Escríbenos por WhatsApp.');
  const comprar = d.pack === 'comprar';
  // pack para cualquier número de personas que se reserve por la web (Isidora 4-12; antes 1 a 3)
  if (comprar && fecha > sumarMeses(ahoraChile().fecha, await packMeses(db))) throw err('El pack se usa dentro de 1 mes: elige un día hasta el ' + fechaLarga(sumarMeses(ahoraChile().fecha, await packMeses(db))) + '.');
  await limpiarRetenciones(db);
  let ref = nuevaRef(); const t = ahoraChile();
  if (varias) { while (varias.refs.has(ref)) ref = nuevaRef(); varias.refs.add(ref); }
  const base = { ref, ...(varias ? { clave: varias.clave } : {}), creada: t.fecha + ' ' + t.hora, creada_ms: Date.now(), estado: conPack ? 'pagada' : 'pendiente', fecha, hora, personas, menores: c.menores, ninos: c.ninos, nombre, telefono, correo, comentario,
    total: conPack ? clasePack(conPack).total : c.precio, pago_instructor: c.pagoInstructor, medio: conPack ? clasePack(conPack).medio : 'Mercado Pago', nivel: c.nivel, ...(d.idioma === 'en' ? { nota: NOTA_EN } : {}) };
  if (conPack) base.pack = conPack.id;
  if (comprar && varias && varias.packNuevo) { // compra el pack y agenda varias de una vez: las otras van con el pack (se confirman al pagar la 1ª)
    base.pack = varias.packNuevo; base.total = 0; base.medio = 'Pack';
  } else if (comprar) { // compra el pack: paga el pack completo y esta es su 1ª clase
    const k = a.pack || AJUSTES_BASE.pack;
    base.total = Math.round(c.precio * k.clases * (100 - k.descuento) / 100 / 100) * 100;
    base.pack = (await crearPack(db, a, null, { web: true, nombre, telefono, correo, personas, menores: c.menores, nivel: c.nivel, total: base.total })).id;
  }
  // Instructor al azar entre los libres; si dos personas reservan a la vez, el segundo intenta con otro.
  // Pack: primero el mismo instructor de sus otras clases (Isidora 6-12); si no puede, otro.
  const delPack = conPack ? await instructorPack(db, conPack.id) : varias && varias.instructor || '';
  let elegido = null;
  for (let intento = 0; intento < 3 && !elegido; intento++) {
    const ag = await estadoAgenda(db, a, fecha, fecha, c.nivel);
    const libres = libresPara(a, ag, fecha, hora, qp, personas, c);
    if (libres.length < c.instructores) break;
    const r = Object.assign({}, base, { instructores: primero(libres, delPack).slice(0, c.instructores) });
    try { await guardarReserva(db, a, r, conPack ? 0 : Date.now() + a.retencionMin * 60000); elegido = r; }
    catch (x) { if (!/UNIQUE|constraint/i.test(String(x.message))) throw x; }
  }
  if (!elegido) throw err('Ese horario se acaba de ocupar. Elige otro.');
  await anotarTerminos(db, elegido.ref, 'Reserva web (casilla)');
  if (varias && (comprar || conPack) && !varias.instructor) varias.instructor = elegido.instructores[0]; // las otras clases del pack, con el mismo
  if (varias) return elegido; // varias clases: los avisos y el pago los arma reservarVarias
  if (conPack) {
    const fin = Object.assign({}, elegido, { instructores: JSON.stringify(elegido.instructores) });
    tarea(ctx, avisarReserva(env, fin, a)); tarea(ctx, pushNueva(env, fin, a, true));
    return { ok: true, ref, pack: true };
  }
  const o = await crearOrden(env, elegido);
  if (!o) {
    await db.batch([db.prepare('DELETE FROM bloques WHERE ref = ?').bind(ref), db.prepare("UPDATE reservas SET estado = 'cancelada', nota = ? WHERE ref = ?").bind('Mercado Pago no respondió', ref)]);
    throw err('No pudimos conectar con Mercado Pago. Intenta de nuevo en un momento.');
  }
  return { ok: true, url: o.url, ref, total: elegido.total };
}

/** Varias clases de una vez (Isidora 3-12: "lunes y martes" sin reservar y pagar cada día por separado).
 *  Cada clase es una reserva normal (mismas reglas, instructores y precio de siempre) y todas comparten la clave: la ficha se llena una vez.
 *  Si una no se puede, no queda ninguna. Con su pack: se agendan sin pagar. Si no: un solo link de pago (LK-, el mismo de "cobrar varias clases juntas"). */
async function reservarVarias(env, d, ctx) {
  const db = env.DB, vistos = new Set(), a0 = await ajustes(db), conGrupos = !d.pack; // con pack: siempre las mismas personas del pack
  // Cada clase con su grupo (g = número de grupo en el carro; sin g, todas son del mismo grupo de d)
  const turnos = ordenCarro(a0, d.turnos.map(x => { x = x || {}; const g = conGrupos && x.g != null ? String(x.g) : '0';
      return Object.assign(conGrupos && x.personas != null ? grupoDe(a0, x) : {}, { fecha: String(x.fecha || ''), hora: normHora(x.hora), g }); })
    .filter(x => !vistos.has(x.fecha + x.hora + '|' + x.g) && vistos.add(x.fecha + x.hora + '|' + x.g)));
  if (turnos.length > MAX_VARIAS) throw err('Puedes reservar hasta ' + MAX_VARIAS + ' clases de una vez.');
  if (conGrupos) revisarCarro(a0, turnos.map(x => x.personas != null ? x : Object.assign(grupoDe(a0, d), x)));
  const comprar = d.pack === 'comprar', kp = a0.pack || AJUSTES_BASE.pack;
  if (comprar && turnos.length > kp.clases) throw err('Tu pack tiene ' + kp.clases + ' clases.');
  // Una clave por grupo: la ficha de cada grupo se llena una vez y sirve para sus clases (no se copia a las de otro grupo)
  const varias = { clave: nuevaClave(), refs: new Set() }, claves = {}, hechas = [];
  try { for (const x of turnos) { varias.clave = claves[x.g] || (claves[x.g] = nuevaClave()); const r = await reservar(env, Object.assign({}, d, x), ctx, varias); hechas.push(r); if (comprar) varias.packNuevo = hechas[0].pack; } }
  catch (x) {
    if (comprar && varias.packNuevo) await db.prepare("UPDATE packs SET estado = 'anulado' WHERE id = ? AND estado = 'pendiente'").bind(varias.packNuevo).run();
    if (hechas.length) await db.batch(hechas.flatMap(r => [db.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref), db.prepare("UPDATE reservas SET estado = 'cancelada', nota = TRIM(COALESCE(nota, '') || ' · Reserva de varias clases que no se completó', ' ·') WHERE ref = ?").bind(r.ref)]));
    const malo = turnos[hechas.length];
    if (x.publico && malo) x.message = fechaLarga(malo.fecha).replace(/^./, c => c.toUpperCase()) + ', ' + malo.hora + ': ' + x.message;
    throw x;
  }
  const fin = hechas.map(r => Object.assign({}, r, { instructores: JSON.stringify(r.instructores) }));
  if (hechas[0].pack && hechas[0].estado === 'pagada') { // con su pack: quedan agendadas al tiro
    const a = await ajustes(db);
    fin.forEach(r => { tarea(ctx, avisarReserva(env, r, a)); tarea(ctx, pushNueva(env, r, a, true)); });
    return { ok: true, ref: hechas[0].ref, pack: true };
  }
  if (comprar) { // compra el pack con varias clases: se paga el pack (en la 1ª clase, como siempre) y al pagarse quedan todas
    const o = await crearOrden(env, hechas[0]);
    if (!o) {
      await db.batch(hechas.flatMap(r => [db.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref), db.prepare("UPDATE reservas SET estado = 'cancelada', nota = ? WHERE ref = ?").bind('Mercado Pago no respondió', r.ref)]));
      throw err('No pudimos conectar con Mercado Pago. Intenta de nuevo en un momento.');
    }
    return { ok: true, url: o.url, ref: hechas[0].ref, total: hechas[0].total };
  }
  // Un solo pago: link LK- con cada clase (al pagarse, cada una queda pagada como si se hubiera pagado sola)
  await linkTabla(db);
  const tt = ahoraChile(), r0 = hechas[0], en = d.idioma === 'en', total = hechas.reduce((s, r) => s + r.total, 0);
  const partes = fin.map(r => { const o = opClase(r, tt.fecha); return { tipo: 'clase', id: o.id, detalle: o.detalle + ' (' + o.sub + ')', cliente: o.cliente, monto: o.monto }; });
  const ref = 'LK-' + tt.fecha.slice(2).replace(/-/g, '') + '-' + nuevaClave().slice(0, 8).toUpperCase(), vuelta = PAGINA + '?ref=' + encodeURIComponent(ref) + '&pago=';
  const igual = hechas.every(r => r.personas === r0.personas);
  const titulo = (en ? hechas.length + ' Storm surf lessons' : hechas.length + ' clases de surf Storm') + (igual ? ' · ' + r0.personas + (en ? (r0.personas === 1 ? ' person' : ' people') : (r0.personas === 1 ? ' persona' : ' personas')) : '');
  const o = await mpOrden(env, ref, total, titulo, [{ detalle: titulo }], { success_url: vuelta + 'ok', pending_url: vuelta + 'pendiente', failure_url: vuelta + 'error', auto_return: 'approved' }, r0.correo);
  if (!o) {
    await db.batch(hechas.flatMap(r => [db.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref), db.prepare("UPDATE reservas SET estado = 'cancelada', nota = ? WHERE ref = ?").bind('Mercado Pago no respondió', r.ref)]));
    throw err('No pudimos conectar con Mercado Pago. Intenta de nuevo en un momento.');
  }
  const link = origenApp() + '/pagar/?o=' + encodeURIComponent(o.id);
  await db.prepare('INSERT INTO links (ref, creada_ms, fecha, hora, por, nombre, telefono, total, partes, orden_mp, link) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(ref, Date.now(), tt.fecha, tt.hora, LINK_WEB, r0.nombre, r0.telefono, total, JSON.stringify(partes), String(o.id), link).run();
  return { ok: true, url: link, ref, total };
}

/** Link de pago de Storm (/pagar/): ahí se elige tarjeta (sin salir a la app de Mercado Pago) o cuenta Mercado Pago. */
const linkStorm = u => { const m = /[?&]order_id=(ORD[A-Z0-9]+)/.exec(u || ''); return m ? PAGINA.replace(/reservar\/$/, '') + 'pagar/?o=' + m[1] : (u || ''); };

/** Crea el cobro en Mercado Pago y lo deja anotado en la reserva. Devuelve { id, url } o null si Mercado Pago no respondió. */
async function crearOrden(env, r) {
  const vuelta = PAGINA + '?ref=' + encodeURIComponent(r.ref) + '&pago=';
  const orden = {
    type: 'online', processing_mode: 'manual', total_amount: String(r.total), external_reference: r.ref,
    description: 'Clase de surf Storm', ...(r.correo ? { payer: { email: r.correo } } : {}),
    items: [{ title: r.pack ? (enIngles(r) ? 'Storm pack of ' + ((r.packClases) || 5) + ' surf lessons · ' : 'Pack de ' + ((r.packClases) || 5) + ' clases de surf Storm · ') + r.personas + (enIngles(r) ? (r.personas === 1 ? ' person' : ' people') : (r.personas === 1 ? ' persona' : ' personas')) : enIngles(r) ? 'Storm surf lesson · ' + r.personas + (r.personas === 1 ? ' person' : ' people') + ' · ' + dateLong(r.fecha) + ' ' + r.hora : 'Clase de surf Storm · ' + r.personas + (r.personas === 1 ? ' persona' : ' personas') + ' · ' + fechaLarga(r.fecha) + ' ' + r.hora, quantity: 1, unit_price: String(r.total) }],
    config: { online: { success_url: vuelta + 'ok', pending_url: vuelta + 'pendiente', failure_url: vuelta + 'error', auto_return: 'approved' } , payment_method: { max_installments: 1 } }
  };
  let res = {}, code = 0;
  try {
    const x = await fetch((env.MP_API || MP_API) + '/v1/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.MP_TOKEN, 'X-Idempotency-Key': r.ref }, body: JSON.stringify(orden) });
    code = x.status; res = await x.json().catch(() => ({}));
  } catch (_) {}
  if (code >= 300 || !res.checkout_url) return null;
  await env.DB.prepare('UPDATE reservas SET orden_mp = ?, link_pago = ? WHERE ref = ?').bind(String(res.id || ''), res.checkout_url, r.ref).run();
  return { id: res.id, url: res.checkout_url };
}

/** Consulta la orden en Mercado Pago y, si está pagada, confirma la reserva. */
// Flow (tarjeta extranjera desde /pagar): el cobro se guarda en orden_mp como "flow:<token>". Estados: 1 pendiente, 2 pagada, 3 rechazada, 4 anulada.
async function flowEstado(env, token) {
  if (!env.FLOW_API_KEY || !env.FLOW_SECRET) return null;
  const p = { apiKey: env.FLOW_API_KEY, token };
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.FLOW_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(Object.keys(p).sort().map(x => x + p[x]).join(''))))].map(b => b.toString(16).padStart(2, '0')).join('');
  try { const x = await fetch((env.FLOW_API || 'https://www.flow.cl/api') + '/payment/getStatus?' + new URLSearchParams(Object.assign({}, p, { s }))); return x.ok ? await x.json() : null; } catch (_) { return null; }
}

// Webpay Plus (Transbank) desde /pagar: orden_mp = "webpay:<token>". Se consulta el estado de la transacción (sirve hasta 7 días).
async function webpayEstado(env, token) {
  if (/\.storm-app\.pages\.dev\//.test(PAGINA) && !env.WEBPAY_CODIGO) env = Object.assign({}, env, { WEBPAY_PRUEBA: '1' }); // vista previa: modo prueba
  const c = env.WEBPAY_CODIGO && env.WEBPAY_LLAVE ? [env.WEBPAY_API || 'https://webpay3g.transbank.cl', env.WEBPAY_CODIGO, env.WEBPAY_LLAVE]
    : env.WEBPAY_PRUEBA ? ['https://webpay3gint.transbank.cl', '597055555532', '579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C'] : null;
  if (!c) return null;
  try { const x = await fetch(c[0] + '/rswebpaytransaction/api/webpay/v1.2/transactions/' + encodeURIComponent(token), { headers: { 'Tbk-Api-Key-Id': c[1], 'Tbk-Api-Key-Secret': c[2] } }); return x.ok ? await x.json() : null; } catch (_) { return null; }
}

async function revisarPago(env, r, ctx) {
  const om = String((r && r.orden_mp) || '');
  if (r && (r.estado === 'pendiente' || r.estado === 'vencida') && om.startsWith('flow:')) {
    const o = await flowEstado(env, om.slice(5));
    return o && Number(o.status) === 2 && String(o.commerceOrder || '').indexOf(r.ref) === 0 ? confirmar(env, r, Number(o.amount), ctx) : r.estado;
  }
  if (r && (r.estado === 'pendiente' || r.estado === 'vencida') && om.startsWith('webpay:')) {
    const o = await webpayEstado(env, om.slice(7));
    if (!(o && o.status === 'AUTHORIZED' && Number(o.response_code) === 0)) return r.estado;
    // Débito o prepago vs crédito: Finanzas cobra distinta comisión
    r.medio = ['VD', 'VP'].includes(o.payment_type_code) ? 'Webpay débito' : 'Webpay crédito';
    await env.DB.prepare('UPDATE reservas SET medio = ? WHERE ref = ?').bind(r.medio, r.ref).run();
    return confirmar(env, r, Number(o.amount), ctx);
  }
  if (!r || r.estado !== 'pendiente' && r.estado !== 'vencida' || !r.orden_mp || !env.MP_TOKEN) return r && r.estado;
  let o = null;
  try {
    const x = await fetch((env.MP_API || MP_API) + '/v1/orders/' + encodeURIComponent(r.orden_mp), { headers: { Authorization: 'Bearer ' + env.MP_TOKEN } });
    if (x.ok) o = await x.json();
  } catch (_) {}
  if (!o) return r.estado;
  if (o.status === 'processed' && o.status_detail === 'accredited') return confirmar(env, r, Number(o.total_paid_amount || o.total_amount), ctx);
  if (['canceled', 'expired', 'failed', 'refunded'].includes(o.status)) {
    if (aMano(r)) return r.estado; // anotada a mano: se queda esperando pago (se cobra después)
    await env.DB.batch([env.DB.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref), env.DB.prepare("UPDATE reservas SET estado = 'vencida' WHERE ref = ? AND estado = 'pendiente'").bind(r.ref)]);
    return 'vencida';
  }
  return r.estado;
}

async function confirmar(env, r, monto, ctx, hermana) {
  const db = env.DB, a = await ajustes(db);
  if (Math.round(monto) < r.total) { await db.prepare("UPDATE reservas SET estado = 'revisar', nota = TRIM(COALESCE(nota, '') || ' · ' || ?, ' ·') WHERE ref = ?").bind('Monto pagado distinto: ' + clp(monto), r.ref).run(); return 'revisar'; }
  const ch = await db.prepare("UPDATE reservas SET estado = 'pagada' WHERE ref = ? AND estado IN ('pendiente', 'vencida')").bind(r.ref).run();
  if (!ch.meta || !ch.meta.changes) return (await db.prepare('SELECT estado FROM reservas WHERE ref = ?').bind(r.ref).first() || {}).estado;
  // Deja fijos los bloques; si se habían liberado (pagó muy tarde), los vuelve a tomar.
  const ins = enClase(r), bl = bloquesDe(r.hora, durDe(a, r));
  const tiene = await db.prepare('SELECT COUNT(*) AS n FROM bloques WHERE ref = ?').bind(r.ref).first();
  if ((tiene && tiene.n) === ins.length * bl.length) await db.prepare('UPDATE bloques SET hasta = 0 WHERE ref = ?').bind(r.ref).run();
  else {
    try {
      await db.batch([db.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref)].concat(ins.flatMap(i => bl.map(b => db.prepare('INSERT INTO bloques (instructor, fecha, hora, ref, hasta) VALUES (?, ?, ?, ?, 0)').bind(i, r.fecha, b, r.ref)))));
    } catch (_) {
      await db.prepare("UPDATE reservas SET estado = 'revisar', nota = TRIM(COALESCE(nota, '') || ' · Pagó tarde y el instructor ya tenía otra clase: asígnale otro instructor', ' ·') WHERE ref = ?").bind(r.ref).run();
      tarea(ctx, correoStorm(env, 'Revisar reserva ' + r.ref, 'Llegó el pago de ' + r.nombre + ' (' + fechaLarga(r.fecha) + ' ' + r.hora + '), pero el instructor ya tenía otra clase. Asígnale otro instructor en Agenda Storm.'));
      return 'revisar';
    }
  }
  if (r.pack && !hermana) {
    await activarPack(db, r);
    // Pack comprado con varias clases agendadas: las otras (misma clave, $0 'Pack') quedan confirmadas con este pago
    const otras = (await db.prepare("SELECT * FROM reservas WHERE pack = ? AND clave = ? AND ref != ? AND estado IN ('pendiente', 'vencida')").bind(r.pack, r.clave || '', r.ref).all()).results;
    for (const o of otras) await confirmar(env, o, 0, ctx, true);
  }
  const final = Object.assign({}, r, { estado: 'pagada' });
  tarea(ctx, avisarReserva(env, final, a));
  tarea(ctx, pushNueva(env, final, a, true));
  return 'pagada';
}
// Avisos de pago (Webpay, Flow, Mercado Pago) llegan como pedido interno desde /pagar: lo que se deja "en el fondo"
// ahí se corta cuando /pagar termina (por eso no salía el correo de confirmación). Se espera antes de responder.
const conEspera = ctx => { const t = []; return { ctx: Object.assign({}, ctx, { waitUntil: p => { t.push(p); } }), listo: () => Promise.allSettled(t) }; };
const tarea = (ctx, p) => { if (ctx && ctx.waitUntil) ctx.waitUntil(p.catch(e => console.error(e))); else return p.catch(e => console.error(e)); };

async function estado(env, d, ctx) {
  if (/^LK-/.test(String(d.ref || ''))) return estadoVarias(env, d, ctx);
  const r = await env.DB.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r) throw err('No encontramos la reserva.');
  const est = await revisarPago(env, r, ctx);
  const juntas = r.clave ? (await env.DB.prepare("SELECT fecha, hora FROM reservas WHERE clave = ? AND estado IN ('pagada', 'pendiente', 'revisar') ORDER BY fecha, hora").bind(r.clave).all()).results : [];
  return { ok: true, estado: est, fecha: r.fecha, fechaLarga: fechaLarga(r.fecha), hora: r.hora, personas: r.personas, total: r.total, nombre: r.nombre.split(' ')[0], correo: r.correo, ...(juntas.length > 1 ? { clases: juntas } : {}),
    ficha: est === 'pagada' || est === 'revisar' ? linkFicha(r) : '', ...(r.pack && (est === 'pagada' || est === 'revisar') ? await (async () => { try { const p = (await packsLista(env.DB)).find(x => x.id === r.pack); return p ? { pack: { gift: esGift(p), link: p.link, quedan: p.quedan, clases: p.clases, vence: p.vence, venceLarga: fechaLarga(p.vence), venceEN: dateLong(p.vence) } } : {}; } catch (_) { return {}; } })() : {}) };
}

/** Vuelta del pago de varias clases (link LK- de una reserva web): el estado del pago y cada clase. */
async function estadoVarias(env, d, ctx) {
  const db = env.DB; await linkTabla(db);
  let L = await db.prepare('SELECT * FROM links WHERE ref = ? AND por = ?').bind(String(d.ref), LINK_WEB).first();
  if (!L) throw err('No encontramos la reserva.');
  if (L.estado === 'pendiente') { await revisarLink(env, L, ctx); L = await db.prepare('SELECT * FROM links WHERE ref = ?').bind(L.ref).first(); }
  const ids = partesDe(L).map(p => p.id).filter(Boolean);
  const rs = ids.length ? (await db.prepare('SELECT * FROM reservas WHERE ref IN (' + ids.map(() => '?').join(',') + ') ORDER BY fecha, hora').bind(...ids).all()).results : [];
  if (!rs.length) throw err('No encontramos la reserva.');
  const est = L.estado === 'pagada' ? (rs.some(r => r.estado === 'revisar') ? 'revisar' : 'pagada') : L.estado === 'pendiente' ? 'pendiente' : 'vencida', r = rs[0];
  return { ok: true, estado: est, fecha: r.fecha, fechaLarga: fechaLarga(r.fecha), hora: r.hora, personas: r.personas, total: L.total, nombre: r.nombre.split(' ')[0], correo: r.correo,
    clases: rs.map(x => ({ fecha: x.fecha, hora: x.hora, personas: x.personas, nivel: x.nivel || '' })), ficha: est === 'pagada' || est === 'revisar' ? linkFicha(r) : '',
    ...(est === 'pagada' || est === 'revisar' ? { fichas: [...new Map(rs.map(x => [x.clave || x.ref, x])).values()].map(x => ({ personas: x.personas, nivel: x.nivel || '', link: linkFicha(x) })) } : {}) };
}

// ---------- notificaciones a la app (Panel Storm / Agenda Storm, OneSignal) ----------
// Llegan a quien tenga la app con notificaciones activadas y haya entrado con ese correo. Requiere ONESIGNAL_KEY (secreto en Cloudflare).
const ONESIGNAL_APP = 'be18352b-5820-4912-aa46-d851890394a3';
async function enviarPush(env, correos, titulo, texto, ref, ir) {
  const a = [...new Set((correos || []).map(norm).filter(Boolean))];
  if (!env.ONESIGNAL_KEY || !a.length) return false;
  const r = await fetch('https://api.onesignal.com/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: (/^os_v2_/.test(env.ONESIGNAL_KEY) ? 'Key ' : 'Basic ') + env.ONESIGNAL_KEY }, // llaves nuevas (os_v2_) o antiguas
    body: JSON.stringify({ app_id: ONESIGNAL_APP, target_channel: 'push', include_aliases: { external_id: a }, headings: { en: titulo, es: titulo }, contents: { en: texto, es: texto }, url: ir || PANEL + (ref ? '?clase=' + encodeURIComponent(ref) : '') }) }); // tocar el aviso abre esa clase (o 'ir': ej. Notas)
  const t = await r.text(); if (!r.ok) console.error('push', r.status, t);
  let j = {}; try { j = JSON.parse(t); } catch (_) {}
  // true = llegó a alguien; si no, el detalle de OneSignal (ej. ese correo no tiene la app con notificaciones)
  return r.ok && !j.errors ? true : (j.errors ? JSON.stringify(j.errors) : 'HTTP ' + r.status);
}
const correosDe = async (db, nombres) => (await db.prepare('SELECT nombre, correo FROM instructores').all()).results.filter(i => nombres.includes(i.nombre) && i.correo).map(i => i.correo);
const diaCorto = f => { const t = fechaLarga(f); return t.charAt(0).toUpperCase() + t.slice(1); };
const quienClase = r => r.nombre + ' · ' + r.personas + ' persona' + (r.personas === 1 ? '' : 's');
/** Clase nueva: a los instructores de la clase y (si reservó el cliente) a las administradoras */
async function pushNueva(env, r, a, aAdmins) {
  const ins = parseLista(r.instructores), dur = durDe(a, r);
  const cuando = diaCorto(r.fecha) + ' · ' + r.hora + ' a ' + deMin(aMin(r.hora) + dur);
  const p = [encolarAviso(env.DB, r).catch(e => console.error(e))]; // al instructor le llega 10 min después (Isidora 17-12)
  if (aAdmins) p.push(enviarPush(env, a.admins, 'Nueva reserva 🏄 ' + clp(r.total), cuando + '\n' + quienClase(r) + ' · ' + ins.join(' y '), r.ref));
  p.push(correoNueva(env, r, a, aAdmins).catch(e => console.error(e)));
  await Promise.all(p);
}
// Isidora (17-12): si cambia el instructor justo después de que agendan, al primero no le debe llegar nada. El aviso al instructor
// (push + correo) espera 10 minutos y sale con el instructor que tenga la clase en ese momento. Si la clase empieza en menos de 1 hora, sale al tiro.
const AVISO_ESPERA_MIN = 10;
async function avisoTabla(db) { await db.prepare('CREATE TABLE IF NOT EXISTS aviso_instructor (ref TEXT PRIMARY KEY, listo_ms INTEGER NOT NULL)').run(); }
async function encolarAviso(db, r) {
  await avisoTabla(db);
  const pronto = msDeClase(r) - Date.now() < 60 * 60000;
  await db.prepare('INSERT OR IGNORE INTO aviso_instructor (ref, listo_ms) VALUES (?, ?)').bind(r.ref, pronto ? 0 : Date.now() + AVISO_ESPERA_MIN * 60000).run();
}
/** true = el aviso al instructor de esa clase todavía no sale (se lo quita de la espera si 'quitar'). */
async function avisoEsperando(db, ref, quitar) {
  await avisoTabla(db);
  const x = await db.prepare('SELECT ref FROM aviso_instructor WHERE ref = ?').bind(ref).first();
  if (x && quitar) await db.prepare('DELETE FROM aviso_instructor WHERE ref = ?').bind(ref).run();
  return !!x;
}
// Hora de la clase en ms (Chile, UTC-3 en verano; un error de 1 h no importa aquí).
const msDeClase = r => Date.parse(r.fecha + 'T' + normHora(r.hora) + ':00-03:00') || 0;
async function avisosPendientes(env, a) {
  const db = env.DB; await avisoTabla(db);
  const { results } = await db.prepare('SELECT ref FROM aviso_instructor WHERE listo_ms <= ?').bind(Date.now()).all();
  let n = 0;
  for (const x of results) {
    // se borra primero: nunca sale dos veces aunque dos revisiones se crucen
    const del = await db.prepare('DELETE FROM aviso_instructor WHERE ref = ?').bind(x.ref).run();
    if (del.meta && del.meta.changes === 0) continue;
    const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(x.ref).first();
    if (!r || ['cancelada', 'vencida'].includes(r.estado)) continue;
    try { await avisarInstructores(env, r, a); n++; } catch (e) { console.error(e); }
  }
  return n;
}
async function avisarInstructores(env, r, a) {
  const ins = parseLista(r.instructores), dur = durDe(a, r);
  const cuando = diaCorto(r.fecha) + ' · ' + r.hora + ' a ' + deMin(aMin(r.hora) + dur), cuandoC = fechaLarga(r.fecha) + ', ' + r.hora + ' hrs';
  const lista = (await env.DB.prepare('SELECT nombre, correo FROM instructores').all()).results.filter(i => ins.includes(i.nombre) && i.correo);
  let imp = ''; try { const l = importantes(await fichasDe(env.DB, r.ref)); if (l.length) imp = '\n⚠️ ' + importanteTxt(l).replace(/\n/g, '\n⚠️ '); } catch (_) {}
  await Promise.all([enviarPush(env, lista.map(i => i.correo), 'Nueva clase particular 🏄', cuando + '\n' + quienClase(r) + (ins.length > 1 ? ' · con ' + ins.join(' y ') : '') + imp, r.ref)].concat(
    lista.map(i => enviarCorreo(env, { to: i.correo, subject: 'Nueva clase particular · ' + cuandoC,
      body: 'Hola ' + i.nombre + ',\n\nTienes una clase particular:\n' + cuandoC + '\n' + r.personas + ' persona(s)' + edades(r) + '\nCliente: ' + r.nombre + ' · ' + r.telefono + (r.comentario ? '\nComentario: ' + r.comentario : '') + (imp ? '\n\nImportante de la ficha:' + imp : '') + '\n\nLa ves en Agenda Storm: ' + PANEL + '\n\nEquipo Storm' }))));
}
/** Correo corto a Isidora por CADA clase nueva (web, pack, varias, a mano), porque la notificación de la app se pasa (Isidora 6-12). */
async function pagoTexto(env, r) {
  if (r.pack) {
    let p = null; try { p = (await packsLista(env.DB)).find(x => x.id === r.pack); } catch (_) {}
    const n = p ? ' · clase ' + Math.max(1, p.refs.indexOf(r.ref) + 1) + ' de ' + p.clases : '';
    if (esGift(r.pack)) return 'Gift card ' + r.pack + n;
    if (r.total > 0 && r.medio !== 'Pack') return 'Compró pack' + (p ? ' de ' + p.clases + ' clases' : '') + ': ' + clp(r.total) + (r.medio === 'Por pagar' ? ' · Falta pagar' : ' · ' + r.medio) + n;
    return 'Pack' + n;
  }
  return r.medio === 'Por pagar' ? 'Falta pagar · ' + clp(r.total) : 'Pagada ' + clp(r.total) + (r.medio ? ' · ' + r.medio : '');
}
function correoNuevaHtml(r, a, web, pago) {
  const ins = parseLista(r.instructores), fin = deMin(aMin(r.hora) + durDe(a, r));
  const porQuien = web ? 'El cliente, en la web' : 'A mano' + ((/^Agregada a mano por (\S+)/.exec(r.nota || '') || [])[1] ? ': ' + /^Agregada a mano por (\S+)/.exec(r.nota)[1] : '');
  const filas = filaC('Cuándo', diaCorto(r.fecha) + ' · ' + r.hora + ' a ' + fin) + filaC('Instructor', ins.join(' y ') || 'Sin asignar') +
    filaC('Personas', r.personas + edades(r)) + filaC('Cliente', r.nombre + (r.telefono ? ' · ' + r.telefono : '') + (r.correo ? ' · ' + r.correo : '')) +
    filaC('Pago', pago) + filaC('Agendó', porQuien) + (r.comentario ? filaC('Comentario', r.comentario) : '') + filaC('Reserva', r.ref);
  const boton = '<a href="' + PANEL + '?clase=' + encodeURIComponent(r.ref) + '" style="display:inline-block;background:#2C2C2B;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">Ver en Agenda Storm</a>';
  return cajaCorreo('Clase agendada', filas, boton, ' ');
}
async function correoNueva(env, r, a, web) {
  const ins = parseLista(r.instructores), pago = await pagoTexto(env, r);
  return enviarCorreo(env, { to: 'contacto@stormsurf.cl', subject: 'Clase agendada · ' + diaCorto(r.fecha) + ', ' + r.hora + ' · ' + (ins.join(' y ') || 'sin instructor'),
    html: correoNuevaHtml(r, a, web, pago),
    body: 'Clase agendada\n\n' + diaCorto(r.fecha) + ', ' + r.hora + '\nInstructor: ' + ins.join(' y ') + '\n' + r.personas + ' persona(s)' + edades(r) + '\nCliente: ' + r.nombre + ' · ' + r.telefono + '\nPago: ' + pago + '\nReserva ' + r.ref + '\n\n' + PANEL + '?clase=' + encodeURIComponent(r.ref) });
}
/** Resumen del día siguiente (una vez, desde las 19:00): a cada instructor sus clases y a las administradoras todas */
async function pushResumen(env, a) {
  const t = ahoraChile();
  if (aMin(t.hora) < aMin('19:00') || aMin(t.hora) > aMin('21:30')) return 0;
  const man = sumarDias(t.fecha, 1);
  const ya = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'resumenPush'").first();
  if (ya && JSON.parse(ya.valor) === man) return 0;
  await env.DB.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('resumenPush', ?)").bind(JSON.stringify(man)).run();
  const { results } = await env.DB.prepare("SELECT * FROM reservas WHERE fecha = ? AND estado IN ('pagada', 'revisar') ORDER BY hora").bind(man).all();
  if (!results.length) return 0;
  const porIns = {};
  results.forEach(r => parseLista(r.instructores).forEach(i => (porIns[i] = porIns[i] || []).push(r)));
  const imp = {};
  for (const r of results) { try { const l = importantes(await fichasDe(env.DB, r.ref)); if (l.length) imp[r.ref] = l; } catch (_) {} }
  const linea = r => r.hora + ' ' + quienClase(r) + (imp[r.ref] ? '\n⚠️ ' + importanteTxt(imp[r.ref]).replace(/\n/g, '\n⚠️ ') : '');
  const lista = (await env.DB.prepare('SELECT nombre, correo FROM instructores').all()).results;
  const p = Object.keys(porIns).map(i => { const l = porIns[i], c = (lista.find(x => x.nombre === i) || {}).correo;
    return c ? enviarPush(env, [c], 'Mañana tienes ' + l.length + ' clase' + (l.length === 1 ? '' : 's') + ' 🌊', l.map(linea).join('\n')) : null; }).filter(Boolean);
  p.push(enviarPush(env, a.admins, 'Mañana: ' + results.length + ' clase' + (results.length === 1 ? '' : 's') + ' particular' + (results.length === 1 ? '' : 'es') + ' 🌊',
    Object.keys(porIns).map(i => i + ': ' + porIns[i].map(r => r.hora).join(', ')).join('\n')));
  await Promise.all(p);
  return results.length;
}

// ---------- correos ----------
async function enviarCorreo(env, o) {
  if (!env.CLAVE_CORREO) return false;
  const cuerpo = JSON.stringify({ clave: env.CLAVE_CORREO, to: o.to, subject: o.subject, body: o.body, htmlBody: o.html || '', bcc: o.bcc || '', name: 'Storm Surf Academy' });
  let ok = false, detalle = '';
  for (let i = 0; i < 2 && !ok; i++) { // si Google falla, un segundo intento
    if (i) await new Promise(res => setTimeout(res, 2000));
    try {
      const r = await fetch(env.CORREO_URL || CORREO_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, redirect: 'follow', body: cuerpo });
      const t = await r.text().catch(() => '');
      ok = r.ok && /"ok"\s*:\s*true/.test(t);
      if (!ok) detalle = 'HTTP ' + r.status + ' ' + t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    } catch (x) { detalle = 'error ' + String(x.message || x).slice(0, 160); }
  }
  if (!ok && env.DB) await env.DB.prepare('INSERT INTO registro (ms, quien, que) VALUES (?, ?, ?)').bind(Date.now(), 'app', 'correo no salió: ' + o.to + ' · ' + String(o.subject).slice(0, 80) + ' · ' + detalle).run().catch(() => {});
  // Isidora 22-12: si un correo a un cliente no sale, aviso al tiro a las administradoras (con WhatsApp listo si lo hay)
  if (!ok && env.DB && !/@stormsurf\.cl$/i.test(String(o.to).trim())) {
    try { const a = await ajustes(env.DB); await enviarPush(env, a.admins, '⚠️ No le llegó el correo a un cliente', String(o.subject).slice(0, 90) + ' · ' + o.to + (o.wa ? ' · Toca para mandárselo por WhatsApp' : ''), '', o.wa || ''); } catch (e) { console.error(e); }
  }
  return ok;
}
// Prueba de envío (una vez por valor de PRUEBA_CORREO, desde la tarea de cada 5 min): deja el resultado en el registro.
const PRUEBA_CORREO = '2026-12-08c';
async function pruebaCorreo(env) {
  const ya = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'pruebaCorreo'").first();
  if (ya && ya.valor === JSON.stringify(PRUEBA_CORREO)) return;
  await env.DB.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('pruebaCorreo', ?)").bind(JSON.stringify(PRUEBA_CORREO)).run();
  const ok = await enviarCorreo(env, { to: 'contacto@stormsurf.cl', subject: 'Prueba de correos de la app Storm', body: 'Si te llegó este correo, los correos de la app funcionan.' });
  // Reenviar el comprobante al cliente de reservas que no lo recibieron (correos caídos 4 al 8-12; Isidora 8-12: solo Ángeles Larraín)
  for (const ref of ['ES-261207-1612-6470']) {
    const r = await env.DB.prepare("SELECT * FROM reservas WHERE ref = ? AND estado = 'pagada' AND correo != ''").bind(ref).first();
    if (r) { await avisarReserva(env, r, await ajustes(env.DB), true); await env.DB.prepare('INSERT INTO registro (ms, quien, que) VALUES (?, ?, ?)').bind(Date.now(), 'app', 'comprobante reenviado ' + ref).run(); }
  }
  await env.DB.prepare('INSERT INTO registro (ms, quien, que) VALUES (?, ?, ?)').bind(Date.now(), 'app', 'prueba correo ' + PRUEBA_CORREO + ': ' + (ok ? 'salió' : 'no salió') + (env.CLAVE_CORREO ? '' : ' (falta CLAVE_CORREO)')).run();
}
const correoStorm = (env, asunto, texto) => enviarCorreo(env, { to: CORREO_STORM, subject: asunto, body: texto });
function cajaCorreo(titulo, filas, pie, despedida) {
  const F = 'font-family:Helvetica,Arial,sans-serif;';
  return ('<div style="background:#EFECE8;padding:28px 12px;' + F + 'color:#2C2C2B"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto">' +
    '<tr><td style="background:#fff;border-radius:18px;padding:28px 26px">' +
    '<h1 style="font-size:26px;line-height:1.15;margin:0 0 14px">' + titulo + '</h1>' + filas +
    '<p style="margin:22px 0 0;font-size:15px;line-height:1.55;color:#5c5b58">' + pie + '</p>' +
    '<p style="margin:18px 0 0;font-size:16px">' + (despedida || 'Nos vemos en el agua 🌊<br><b>Equipo Storm</b>') + '</p></td></tr>' +
    '<tr><td style="text-align:center;padding:18px 8px 0;font-size:12px;color:#8a8986">Storm Surf Academy · Playa de Matanzas · <a href="https://wa.me/' + WHATSAPP + '" style="color:#2d6e94">WhatsApp +56 9 6639 2504</a></td></tr></table></div>')
    .replace(/[^\x00-\x7F]/gu, c => '&#' + c.codePointAt(0) + ';');
}
const botonFicha = r => '<span style="display:block;margin:0 0 18px;padding:16px;border-radius:14px;background:#FFF6DA;color:#3B2610"><b style="font-size:16px">Falta un paso: la ficha de cada participante</b><br>' +
  'Es obligatoria para entrar al mar (Sernatur). Toma 2 minutos por persona y vale 30 días: si ya la llenaste, úsala con un toque.<br><a href="' + linkFicha(r) + '" style="display:inline-block;margin-top:10px;background:#2C2C2B;color:#fff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:999px">Llenar la ficha</a></span>';
const botonFichaEN = r => '<span style="display:block;margin:0 0 18px;padding:16px;border-radius:14px;background:#FFF6DA;color:#3B2610"><b style="font-size:16px">One more step: a form for each participant</b><br>' +
  'It is required to go into the ocean (Sernatur). It takes 2 minutes per person and is valid for 30 days: if you already filled it in, reuse it with one tap.<br><a href="' + linkFicha(r) + '" style="display:inline-block;margin-top:10px;background:#2C2C2B;color:#fff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:999px">Fill in the form</a></span>';
const filaC = (k, v) => '<p style="margin:0 0 8px;font-size:16px;line-height:1.45"><span style="color:#8a8986">' + esc(k) + '</span><br><b>' + esc(v) + '</b></p>';
/** Correo de confirmación para el cliente: todo lo que necesita saber para llegar a su clase. */
function correoReservada(r, a, ins) {
  const F = 'font-family:Helvetica,Arial,sans-serif;', fin = deMin(aMin(r.hora) + durDe(a, r));
  const gcal = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Clase de surf Storm') + '&dates=' + r.fecha.replace(/-/g, '') + 'T' + r.hora.replace(':', '') + '00/' + r.fecha.replace(/-/g, '') + 'T' + fin.replace(':', '') + '00&ctz=America/Santiago&location=' + encodeURIComponent(MAPA) + '&details=' + encodeURIComponent('Ficha: ' + linkFicha(r));
  const boton = (href, txt, fondo, color) => '<a href="' + href + '" style="display:block;text-align:center;text-decoration:none;background:' + fondo + ';color:' + color + ';font-weight:700;font-size:16px;padding:14px 18px;border-radius:999px;margin:10px 0 0">' + txt + '</a>';
  const seccion = (titulo, cuerpo) => '<tr><td style="padding:22px 26px 0"><p style="margin:0 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#8a8986;font-weight:700">' + titulo + '</p>' + cuerpo + '</td></tr>';
  const dato = (k, v) => '<td style="padding:6px 0;font-size:15px;color:#8a8986;width:42%">' + k + '</td><td style="padding:6px 0;font-size:15px;font-weight:700;text-align:right">' + v + '</td>';
  const ficha = r.ref && !r.fichasListas ? '<tr><td style="padding:22px 26px 0"><div style="padding:18px;border-radius:16px;background:#FFF6DA;color:#3B2610"><b style="font-size:17px">Falta un paso: la ficha de cada participante</b><p style="margin:6px 0 0;font-size:15px;line-height:1.5">Es obligatoria para entrar al mar (Sernatur). Toma 2 minutos por persona y se firma con el dedo. Vale 30 días: si ya la llenaste, úsala con un toque.</p>' + boton(linkFicha(r), 'Llenar la ficha', '#2C2C2B', '#ffffff') + '</div></td></tr>' : '';
  const html = '<div style="background:#EFECE8;padding:28px 12px;' + F + 'color:#2C2C2B"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:0 auto;background:#fff;border-radius:22px;overflow:hidden">' +
    '<tr><td style="padding:26px 26px 0;text-align:center"><img src="https://app.stormsurf.cl/img/storm-logo.png" alt="Storm" width="110" style="display:inline-block"></td></tr>' +
    '<tr><td style="padding:18px 26px 0;text-align:center"><p style="margin:0;font-size:40px">🏄</p><h1 style="font-size:27px;line-height:1.15;margin:6px 0 8px">¡Tu clase de surf está reservada!</h1><p style="margin:0;font-size:16px;line-height:1.5;color:#5c5b58">Hola ' + esc(r.nombre.split(' ')[0]) + ', ya tienes tu lugar en el mar. Este correo es tu comprobante.</p></td></tr>' +
    '<tr><td style="padding:22px 26px 0"><div style="background:#E3F1F1;border-radius:18px;padding:20px;text-align:center"><p style="margin:0;font-size:14px;color:#0f6e74;font-weight:700;text-transform:uppercase;letter-spacing:.06em">Tu clase</p><p style="margin:6px 0 2px;font-size:22px;font-weight:700">' + esc(fechaLarga(r.fecha)) + '</p><p style="margin:0;font-size:20px">' + esc(r.hora) + ' a ' + esc(fin) + ' hrs</p></div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">' +
    '<tr>' + dato('Personas', r.personas + edades(r)) + '</tr>' +
    '<tr>' + dato('Dónde', esc(a.lugar)) + '</tr>' +
    '<tr>' + (r.packInfo ? dato('Pack', 'Clase ' + r.packInfo.n + ' de ' + r.packInfo.clases) : dato('Total pagado', clp(r.total))) + '</tr>' +
    '<tr>' + dato('Reserva', esc(r.ref)) + '</tr></table></td></tr>' +
    ficha + (r.packInfo ? seccion('🏄 Tu pack de ' + r.packInfo.clases + ' clases', '<p style="margin:0;font-size:15px;line-height:1.5">' + (r.packInfo.quedan ? 'Te ' + (r.packInfo.quedan === 1 ? 'queda 1 clase' : 'quedan ' + r.packInfo.quedan + ' clases') + ', para usar hasta el <b>' + esc(fechaLarga(r.packInfo.vence)) + '</b>. Agenda las próximas cuando quieras con este link (guárdalo):' : 'Esta es la última clase de tu pack.') + '</p>' + (r.packInfo.quedan ? boton(r.packInfo.link, 'Agendar mi próxima clase', '#0f6e74', '#ffffff') : '')) : '') +
    seccion('📄 Términos y condiciones', '<p style="margin:0;font-size:15px;line-height:1.5">Al pagar aceptaste los términos y condiciones de la escuela y la Declaración de Conocimiento y Aceptación de Riesgos. <a href="' + LINK_TERMINOS + '" style="color:#2d6e94;font-weight:700">Leer los términos</a></p>') +
    seccion('📍 Cómo llegar', '<p style="margin:0;font-size:15px;line-height:1.5">Nos encontramos en Storm, en ' + esc(a.lugar) + '.</p>' + boton(MAPA, 'Ver ubicación en el mapa', '#2C2C2B', '#ffffff')) +
    seccion('🎒 Qué traer', '<p style="margin:0;font-size:15px;line-height:1.9">' + TRAER.map(t => '✅ ' + esc(t)).join('<br>') + '</p>') +
    seccion('💙 Nosotros ponemos', '<p style="margin:0;font-size:15px;line-height:1.9">🏄 Tabla de surf y leash<br>🌊 Traje de agua (wetsuit)<br>🤙 Instructor certificado</p>') +
    seccion('🌊 Si el mar no está apto', '<p style="margin:0;font-size:15px;line-height:1.5">El surf es un deporte en el mar. Si las condiciones no son seguras, te escribimos por WhatsApp para cambiar la hora sin costo.</p>') +
    '<tr><td style="padding:16px 26px 0">' + boton(gcal, 'Agregar a mi calendario', '#EFECE8', '#2C2C2B') + boton('https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent('Hola Storm, reservé una clase (' + r.ref + ')'), '¿Dudas? Escríbenos por WhatsApp', '#25D366', '#ffffff') + '</td></tr>' +
    '<tr><td style="padding:24px 26px 28px;text-align:center"><p style="margin:0;font-size:17px">¡Nos vemos en el agua! 🌊<br><b>Equipo Storm</b></p></td></tr></table>' +
    '<p style="text-align:center;margin:16px 0 0;font-size:12px;color:#8a8986">Storm Surf Academy · Playa de Matanzas, Navidad · <a href="https://www.stormsurf.cl" style="color:#2d6e94">stormsurf.cl</a></p></div>';
  return html.replace(/[^\x00-\x7F]/gu, c => '&#' + c.codePointAt(0) + ';');
}
const edadesEN = r => { const t = []; if (r.menores) t.push(r.menores + ' under 8'); if (r.ninos) t.push(r.ninos + ' aged 7 to 11'); return (t.length ? ' (' + t.join(', ') + ')' : '') + (r.nivel === 'intermedio' ? ' · intermediate lesson' : ''); };
function correoReservadaEN(r, a) {
  const F = 'font-family:Helvetica,Arial,sans-serif;', fin = deMin(aMin(r.hora) + durDe(a, r));
  const gcal = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Storm surf lesson') + '&dates=' + r.fecha.replace(/-/g, '') + 'T' + r.hora.replace(':', '') + '00/' + r.fecha.replace(/-/g, '') + 'T' + fin.replace(':', '') + '00&ctz=America/Santiago&location=' + encodeURIComponent(MAPA) + '&details=' + encodeURIComponent('Form: ' + linkFicha(r));
  const boton = (href, txt, fondo, color) => '<a href="' + href + '" style="display:block;text-align:center;text-decoration:none;background:' + fondo + ';color:' + color + ';font-weight:700;font-size:16px;padding:14px 18px;border-radius:999px;margin:10px 0 0">' + txt + '</a>';
  const seccion = (titulo, cuerpo) => '<tr><td style="padding:22px 26px 0"><p style="margin:0 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#8a8986;font-weight:700">' + titulo + '</p>' + cuerpo + '</td></tr>';
  const dato = (k, v) => '<td style="padding:6px 0;font-size:15px;color:#8a8986;width:42%">' + k + '</td><td style="padding:6px 0;font-size:15px;font-weight:700;text-align:right">' + v + '</td>';
  const ficha = r.ref && !r.fichasListas ? '<tr><td style="padding:22px 26px 0"><div style="padding:18px;border-radius:16px;background:#FFF6DA;color:#3B2610"><b style="font-size:17px">One more step: a form for each participant</b><p style="margin:6px 0 0;font-size:15px;line-height:1.5">It is required to go into the ocean (Sernatur, the Chilean tourism authority). It takes 2 minutes per person and you sign with your finger. It is valid for 30 days: if you already filled it in, reuse it with one tap.</p>' + boton(linkFicha(r), 'Fill in the form', '#2C2C2B', '#ffffff') + '</div></td></tr>' : '';
  const html = '<div style="background:#EFECE8;padding:28px 12px;' + F + 'color:#2C2C2B"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:0 auto;background:#fff;border-radius:22px;overflow:hidden">' +
    '<tr><td style="padding:26px 26px 0;text-align:center"><img src="https://app.stormsurf.cl/img/storm-logo.png" alt="Storm" width="110" style="display:inline-block"></td></tr>' +
    '<tr><td style="padding:18px 26px 0;text-align:center"><p style="margin:0;font-size:40px">🏄</p><h1 style="font-size:27px;line-height:1.15;margin:6px 0 8px">Your surf lesson is booked!</h1><p style="margin:0;font-size:16px;line-height:1.5;color:#5c5b58">Hi ' + esc(r.nombre.split(' ')[0]) + ', your spot in the ocean is saved. This email is your receipt.</p></td></tr>' +
    '<tr><td style="padding:22px 26px 0"><div style="background:#E3F1F1;border-radius:18px;padding:20px;text-align:center"><p style="margin:0;font-size:14px;color:#0f6e74;font-weight:700;text-transform:uppercase;letter-spacing:.06em">Your lesson</p><p style="margin:6px 0 2px;font-size:22px;font-weight:700">' + esc(dateLong(r.fecha)) + '</p><p style="margin:0;font-size:20px">' + esc(r.hora) + ' to ' + esc(fin) + '</p></div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">' +
    '<tr>' + dato('People', r.personas + edadesEN(r)) + '</tr>' +
    '<tr>' + dato('Where', esc(a.lugar)) + '</tr>' +
    '<tr>' + (r.packInfo ? dato('Pack', 'Lesson ' + r.packInfo.n + ' of ' + r.packInfo.clases) : dato('Total paid', clp(r.total) + ' CLP')) + '</tr>' +
    '<tr>' + dato('Booking', esc(r.ref)) + '</tr></table></td></tr>' +
    ficha + (r.packInfo ? seccion('🏄 Your pack of ' + r.packInfo.clases + ' lessons', '<p style="margin:0;font-size:15px;line-height:1.5">' + (r.packInfo.quedan ? 'You have ' + r.packInfo.quedan + ' lesson' + (r.packInfo.quedan === 1 ? '' : 's') + ' left, to use by <b>' + esc(dateLong(r.packInfo.vence)) + '</b>. Book the next ones whenever you want with this link (save it):' : 'This is the last lesson of your pack.') + '</p>' + (r.packInfo.quedan ? boton(r.packInfo.link + '&l=en', 'Book my next lesson', '#0f6e74', '#ffffff') : '')) : '') +
    seccion('📄 Terms and conditions', '<p style="margin:0;font-size:15px;line-height:1.5">By paying, you accepted the school’s terms and conditions and the Risk Awareness and Acceptance Declaration. <a href="' + LINK_TERMINOS + '?l=en" style="color:#2d6e94;font-weight:700">Read the terms</a></p>') +
    seccion('📍 How to get there', '<p style="margin:0;font-size:15px;line-height:1.5">We meet at Storm, ' + esc(a.lugar) + '.</p>' + boton(MAPA, 'See location on the map', '#2C2C2B', '#ffffff')) +
    seccion('🎒 What to bring', '<p style="margin:0;font-size:15px;line-height:1.9">' + BRING.map(t => '✅ ' + esc(t)).join('<br>') + '</p>') +
    seccion('💙 We provide', '<p style="margin:0;font-size:15px;line-height:1.9">🏄 Surfboard and leash<br>🌊 Wetsuit<br>🤙 Certified instructor</p>') +
    seccion('🌊 If the ocean is not safe', '<p style="margin:0;font-size:15px;line-height:1.5">Surfing is an ocean sport. If conditions are not safe, we will message you on WhatsApp to change the time at no cost.</p>') +
    '<tr><td style="padding:16px 26px 0">' + boton(gcal, 'Add to my calendar', '#EFECE8', '#2C2C2B') + boton('https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent('Hi Storm, I booked a lesson (' + r.ref + ')'), 'Questions? Message us on WhatsApp', '#25D366', '#ffffff') + '</td></tr>' +
    '<tr><td style="padding:24px 26px 28px;text-align:center"><p style="margin:0;font-size:17px">See you in the water! 🌊<br><b>The Storm team</b></p></td></tr></table>' +
    '<p style="text-align:center;margin:16px 0 0;font-size:12px;color:#8a8986">Storm Surf Academy · Playa de Matanzas, Navidad · <a href="https://www.stormsurf.cl" style="color:#2d6e94">stormsurf.cl</a></p></div>';
  return html.replace(/[^\x00-\x7F]/gu, c => '&#' + c.codePointAt(0) + ';');
}
async function avisarReserva(env, r, a, soloCliente) {
  const ins = parseLista(r.instructores);
  if (r.pack && !esGift(r.pack)) try { const p = (await packsLista(env.DB)).find(x => x.id === r.pack); if (p) r = Object.assign({}, r, { packInfo: { vence: p.vence, clases: p.clases, quedan: p.quedan, n: Math.max(1, p.refs.indexOf(r.ref) + 1), link: p.link } }); } catch (x) { console.error(x); }
  const cuando = fechaLarga(r.fecha) + ', ' + r.hora + ' hrs';
  try { await autoFichas(env, r); if (!r.fichas_papel && (await fichasDe(env.DB, r.ref)).length >= r.personas) r = Object.assign({}, r, { fichasListas: true }); } catch (_) {}
  const html = enIngles(r) ? correoReservadaEN(r, a) : correoReservada(r, a, ins);
  const p = [enIngles(r) ? enviarCorreo(env, { to: r.correo, subject: 'Your surf lesson is booked! · ' + dateLong(r.fecha) + ', ' + r.hora, html,
    body: 'Lesson booked!\n\n' + dateLong(r.fecha) + ', ' + r.hora + '\n' + r.personas + ' people · ' + a.lugar + (r.packInfo ? '\nPack: lesson ' + r.packInfo.n + ' of ' + r.packInfo.clases + (r.packInfo.quedan ? '. Book the next ones here: ' + r.packInfo.link + '&l=en' : '') : '\nTotal paid: ' + clp(r.total) + ' CLP') + (r.fichasListas ? '' : '\n\nBefore the lesson, fill in the form for each participant: ' + linkFicha(r)) + '\n\nBy paying, you accepted the school’s terms and conditions: ' + LINK_TERMINOS + '?l=en\n\n📍 Location: ' + MAPA + '\n\n🏄 What to bring:\n' + BRING.map(t => '✅ ' + t).join('\n') + '\n\nWe provide all the equipment you need 💙\nBooking ' + r.ref }) : enviarCorreo(env, { to: r.correo, subject: '¡Tu clase de surf está reservada! · ' + cuando, html,
    body: '¡Clase reservada!\n\n' + cuando + '\n' + r.personas + ' persona(s) · ' + a.lugar + (r.packInfo ? '\nPack: clase ' + r.packInfo.n + ' de ' + r.packInfo.clases + (r.packInfo.quedan ? '. Agenda las próximas aquí: ' + r.packInfo.link : '') : '\nTotal pagado: ' + clp(r.total)) + (r.fichasListas ? '' : '\n\nAntes de la clase, llena la ficha de cada participante: ' + linkFicha(r)) + '\n\nAl pagar aceptaste los términos y condiciones de la escuela: ' + LINK_TERMINOS + '\n\n📍 Nuestra ubicación: ' + MAPA + '\n\n🏄 ¿Qué debes traer?\n' + TRAER.map(t => '✅ ' + t).join('\n') + '\n\nNosotros te entregamos todo el equipamiento necesario 💙\nReferencia ' + r.ref })];
  if (!soloCliente) p.push(encolarAviso(env.DB, r)); // el correo al instructor sale 10 min después, junto con el push (avisarInstructores)
  await Promise.all(p);
}
async function recordatorios(env, a) {
  const t = ahoraChile();
  if (aMin(t.hora) < aMin('18:00') || aMin(t.hora) > aMin('21:30')) return 0;
  const man = sumarDias(t.fecha, 1);
  const { results } = await env.DB.prepare("SELECT * FROM reservas WHERE fecha = ? AND estado = 'pagada' AND recordatorio = 0 AND correo != ''").bind(man).all();
  for (const r of results) {
    await autoFichas(env, r).catch(() => 0);
    const cuando = 'mañana ' + fechaLarga(r.fecha) + ' a las ' + r.hora;
    if (enIngles(r)) {
      await enviarCorreo(env, { to: r.correo, subject: 'Your surf lesson is tomorrow · ' + r.hora,
        html: cajaCorreo('Tomorrow we surf!', '<p style="margin:0 0 16px;font-size:16px">Hi ' + esc(r.nombre.split(' ')[0]) + ', a reminder of your lesson:</p>' + filaC('When', 'Tomorrow, ' + dateLong(r.fecha) + ' at ' + r.hora) + filaC('Where', a.lugar) + '<p style="margin:4px 0 0;font-size:16px">📍 <a href="' + MAPA + '" style="color:#2d6e94;font-weight:700">How to get there (map)</a></p>',
          ((await fichasDe(env.DB, r.ref)).length < r.personas ? botonFichaEN(r) : '') + 'Bring a swimsuit, towel and sunscreen. If the ocean is not safe, we will message you on WhatsApp to change the time.', 'See you in the water 🌊<br><b>The Storm team</b>'),
        body: 'Hi ' + r.nombre.split(' ')[0] + ', a reminder of your surf lesson tomorrow, ' + dateLong(r.fecha) + ' at ' + r.hora + ' at ' + a.lugar + '.\nHow to get there: ' + MAPA });
      await env.DB.prepare('UPDATE reservas SET recordatorio = 1 WHERE ref = ?').bind(r.ref).run();
      continue;
    }
    await enviarCorreo(env, { to: r.correo, subject: 'Mañana es tu clase de surf · ' + r.hora + ' hrs',
      html: cajaCorreo('¡Mañana surfeamos!', '<p style="margin:0 0 16px;font-size:16px">Hola ' + esc(r.nombre.split(' ')[0]) + ', te recordamos tu clase:</p>' + filaC('Cuándo', cuando) + filaC('Dónde', a.lugar) + '<p style="margin:4px 0 0;font-size:16px">📍 <a href="' + MAPA + '" style="color:#2d6e94;font-weight:700">Cómo llegar (mapa)</a></p>',
        (!r.fichas_papel && (await fichasDe(env.DB, r.ref)).length < r.personas ? botonFicha(r) : '') + 'Trae traje de baño, toalla y bloqueador. Si el mar no está apto, te escribimos por WhatsApp para cambiar la hora.'),
      body: 'Hola ' + r.nombre.split(' ')[0] + ', te recordamos tu clase de surf ' + cuando + ' en ' + a.lugar + '.\nCómo llegar: ' + MAPA });
    await env.DB.prepare('UPDATE reservas SET recordatorio = 1 WHERE ref = ?').bind(r.ref).run();
  }
  return results.length;
}

// ---------- reseñas ----------
// Un correo por cliente (por correo electrónico), 2 horas después de su primera clase pagada desde RESENA_DESDE.
async function resenaTabla(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS resenas (ref TEXT PRIMARY KEY, correo TEXT NOT NULL, nombre TEXT NOT NULL, fecha TEXT NOT NULL, enviada_ms INTEGER NOT NULL, estrellas INTEGER NOT NULL DEFAULT 0, comentario TEXT NOT NULL DEFAULT '', publicar INTEGER NOT NULL DEFAULT 0, respondida_ms INTEGER NOT NULL DEFAULT 0)").run();
}
const linkResena = (r, n) => PAGINA + 'resena/?r=' + encodeURIComponent(r.ref) + '&k=' + encodeURIComponent(r.clave || '') + (n ? '&e=' + n : '');
function correoResena(r) {
  const F = 'font-family:Helvetica,Arial,sans-serif;';
  const estrella = n => '<a href="' + linkResena(r, n) + '" style="text-decoration:none;color:#F2B300;font-size:42px;padding:0 3px" title="' + n + '">&#9733;</a>';
  const html = '<div style="background:#EFECE8;padding:28px 12px;' + F + 'color:#2C2C2B"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:0 auto;background:#fff;border-radius:22px;overflow:hidden">' +
    '<tr><td style="padding:26px 26px 0;text-align:center"><img src="https://app.stormsurf.cl/img/storm-logo.png" alt="Storm" width="110" style="display:inline-block"></td></tr>' +
    '<tr><td style="padding:18px 26px 0;text-align:center"><p style="margin:0;font-size:40px">🤙</p><h1 style="font-size:27px;line-height:1.15;margin:6px 0 10px">¡Gracias por surfear con Storm!</h1><p style="margin:0;font-size:16px;line-height:1.55;color:#5c5b58">Hola ' + esc(r.nombre.split(' ')[0]) + ', esperamos que lo hayas pasado increíble en el agua.</p></td></tr>' +
    '<tr><td style="padding:22px 26px 0"><div style="background:#E3F1F1;border-radius:18px;padding:22px;text-align:center"><p style="margin:0;font-size:18px;line-height:1.45"><b>¿Cómo estuvo tu clase?</b></p><p style="margin:4px 0 0;font-size:15px;color:#5c5b58">Toca las estrellas</p>' +
    '<p style="margin:6px 0 0">' + [1, 2, 3, 4, 5].map(estrella).join('') + '</p><p style="margin:2px 0 0;font-size:13px;color:#8a8986">1 = no me gustó · 5 = me encantó</p></div></td></tr>' +
    '<tr><td style="padding:18px 26px 0;text-align:center"><p style="margin:0;font-size:15px;line-height:1.5;color:#5c5b58">Tu opinión nos ayuda a mejorar y a que más personas conozcan Storm.</p></td></tr>' +
    '<tr><td style="padding:24px 26px 28px;text-align:center"><p style="margin:0;font-size:17px">¡Te esperamos de vuelta en el agua! 🌊<br><b>Equipo Storm</b></p></td></tr></table>' +
    '<p style="text-align:center;margin:16px 0 0;font-size:12px;color:#8a8986">Storm Surf Academy · Playa de Matanzas, Navidad · <a href="https://www.stormsurf.cl" style="color:#2d6e94">stormsurf.cl</a></p></div>';
  return html.replace(/[^\x00-\x7F]/gu, c => '&#' + c.codePointAt(0) + ';');
}
const googleResena = a => (a && a.linkResena) || GOOGLE_RESENA;
async function pedirResenas(env, a) {
  if (!googleResena(a) || !env.CLAVE_CORREO) return 0;
  const t = ahoraChile();
  if (aMin(t.hora) < aMin('09:00') || aMin(t.hora) > aMin('21:30')) return 0; // de noche espera a la mañana
  const db = env.DB; await resenaTabla(db);
  const inicio = env.RESENA_DESDE || RESENA_DESDE, desde = sumarDias(t.fecha, -3) > inicio ? sumarDias(t.fecha, -3) : inicio;
  const { results } = await db.prepare("SELECT * FROM reservas WHERE fecha BETWEEN ? AND ? AND estado = 'pagada' AND correo != '' AND ref NOT IN (SELECT ref FROM resenas) ORDER BY fecha, hora").bind(desde, t.fecha).all();
  const ahora = minLocal(t.fecha, t.hora);
  let n = 0;
  for (const r of results) {
    if (minLocal(r.fecha, r.hora) + durDe(a, r) + RESENA_HORAS * 60 > ahora) continue;
    const correo = norm(r.correo);
    const ya = await db.prepare('SELECT ref FROM resenas WHERE correo = ? LIMIT 1').bind(correo).first();
    if (ya) continue; // ya se le pidió una vez
    if (!r.clave) { r.clave = nuevaClave(); await db.prepare('UPDATE reservas SET clave = ? WHERE ref = ?').bind(r.clave, r.ref).run(); }
    // Se anota antes de mandar: nunca dos correos a la misma persona.
    const ins = await db.prepare('INSERT OR IGNORE INTO resenas (ref, correo, nombre, fecha, enviada_ms) VALUES (?, ?, ?, ?, ?)').bind(r.ref, correo, r.nombre, r.fecha, Date.now()).run();
    if (!ins.meta || !ins.meta.changes) continue;
    await enviarCorreo(env, { to: r.correo, subject: '¿Cómo estuvo tu clase de surf?', html: correoResena(r),
      body: 'Hola ' + r.nombre.split(' ')[0] + ', ¡gracias por surfear con Storm!\n\n¿Cómo estuvo tu clase? Cuéntanos aquí (1 minuto): ' + linkResena(r) + '\n\n¡Te esperamos de vuelta en el agua!\nEquipo Storm' });
    n++;
  }
  return n;
}
async function resenaDe(env, d) {
  const db = env.DB; await resenaTabla(db);
  if (d.ref === 'PRUEBA' && d.k === 'prueba') return { ref: 'PRUEBA', clave: 'prueba', nombre: 'Camila Prueba', prueba: true };
  const r = await db.prepare('SELECT ref, clave, nombre FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r || !r.clave || r.clave !== String(d.k || '')) throw err('Este link no es válido. Escríbenos por WhatsApp.');
  return r;
}
/** El cliente abre el link (con o sin estrellas) o envía su comentario. */
async function resenaGuardar(env, d, ctx) {
  const db = env.DB, r = await resenaDe(env, d), a = await ajustes(db);
  const e = Math.max(0, Math.min(5, Math.floor(Number(d.estrellas) || 0)));
  const comentario = String(d.comentario || '').trim().slice(0, 1500);
  if (r.prueba) return { ok: true, prueba: true, nombre: 'Camila', google: googleResena(a), whatsapp: WHATSAPP };
  const antes = await db.prepare('SELECT * FROM resenas WHERE ref = ?').bind(r.ref).first();
  if (!antes) await db.prepare('INSERT OR IGNORE INTO resenas (ref, correo, nombre, fecha, enviada_ms) SELECT ref, lower(correo), nombre, fecha, 0 FROM reservas WHERE ref = ?').bind(r.ref).run();
  if (e) await db.prepare('UPDATE resenas SET estrellas = ?, respondida_ms = ? WHERE ref = ?').bind(e, Date.now(), r.ref).run();
  if (d.enviar) {
    await db.prepare('UPDATE resenas SET comentario = ?, publicar = ? WHERE ref = ?').bind(comentario, d.publicar && e >= 4 ? 1 : 0, r.ref).run();
    const est = e || (antes && antes.estrellas) || 0;
    if (comentario) tarea(ctx, correoStorm(env, (est && est <= 3 ? 'Comentario para mejorar' : 'Nuevo comentario') + ' · ' + est + ' estrellas · ' + r.nombre,
      r.nombre + ' (' + r.ref + ') puso ' + est + ' de 5 estrellas y escribió:\n\n' + comentario + '\n\nLo ves en la app Storm, en Clases > Ajustes > Reseñas. Este link lo abre directo: ' + PANEL + '?ver=resenas'));
  }
  return { ok: true, nombre: r.nombre.split(' ')[0], google: googleResena(a), whatsapp: WHATSAPP };
}

/** Cada 5 minutos: pagos pendientes, horarios no pagados y recordatorios. */
async function revisionAutomatica(env, ctx) {
  const db = env.DB, a = await ajustes(db);
  await limpiarRetenciones(db);
  const { results } = await db.prepare("SELECT * FROM reservas WHERE estado = 'pendiente' AND creada_ms > ?").bind(Date.now() - 2 * 86400000).all();
  let pagadas = 0;
  for (const r of results) {
    const e = await revisarPago(env, r, ctx); // con ctx: los avisos (push y correos) terminan de enviarse aunque la revisión acabe
    if (e === 'pagada') pagadas++;
    else if (e === 'pendiente' && !aMano(r)) {
      const guarda = await db.prepare('SELECT COUNT(*) AS n FROM bloques WHERE ref = ?').bind(r.ref).first();
      if (!(guarda && guarda.n)) await db.prepare("UPDATE reservas SET estado = 'vencida' WHERE ref = ? AND estado = 'pendiente'").bind(r.ref).run();
    }
  }
  // Links de pago esperando (por si el aviso del pago no llegó)
  try { await linkTabla(db); for (const L of (await db.prepare("SELECT * FROM links WHERE estado = 'pendiente' AND creada_ms > ?").bind(Date.now() - 7 * 86400000).all()).results) if (await revisarLink(env, L, ctx) === 'pagada') pagadas++; } catch (x) { console.error(x); }
  // Ventas de la máquina Tuu: el mes actual (y el anterior los primeros 3 días, por ventas que llegan tarde).
  if (env.TUU_KEY) try { const hoy = ahoraChile().fecha; await tuuSincronizar(env, hoy.slice(0, 7)); if (+hoy.slice(8) <= 3) await tuuSincronizar(env, sumarDias(hoy.slice(0, 8) + '01', -1).slice(0, 7)); } catch (x) { console.error(x); }
  let anual = null; try { anual = await sincronizarAnual(env); } catch (x) { console.error(x); anual = { error: x.message }; }
  const rec = await recordatorios(env, a);
  let resenas = 0; try { resenas = await pedirResenas(env, a); } catch (x) { console.error(x); }
  let resumen = 0; try { resumen = await pushResumen(env, a); } catch (x) { console.error(x); }
  let avisos = 0; try { avisos = await avisosPendientes(env, a); } catch (x) { console.error(x); }
  return { ok: true, revisadas: results.length, pagadas, recordatorios: rec, resenas, anual, resumen, avisos };
}

// ---------- Panel ----------
async function firmar(clave, email, ts) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(norm(email) + '|' + ts));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function quien(env, d) {
  if (!env.CLAVE_WEB || !d.email || !d.ts || !d.firma) throw err('Tu sesión expiró. Vuelve a entrar.');
  const edad = Date.now() / 1000 - Number(d.ts);
  if (!(edad < SESION_DIAS * 86400 && edad > -600) || await firmar(env.CLAVE_WEB, d.email, d.ts) !== String(d.firma).toLowerCase()) throw err('Tu sesión expiró. Vuelve a entrar.');
  const email = norm(d.email), a = await ajustes(env.DB);
  if ((a.admins || []).map(norm).includes(email)) return { email, rol: 'admin', yo: '', sello: Number(a.sello) || 0 };
  if ((a.recepcion || []).map(norm).includes(email)) return { email, rol: 'recepcion', yo: '', sello: Number(a.sello) || 0 };
  const ins = await instructores(env.DB), yo = ins.find(i => norm(i.correo) === email);
  if (yo) return { email, rol: 'instructor', yo: yo.nombre, sello: Number(a.sello) || 0 };
  throw err('Tu correo no está en la Escuela. Pídele a Isidora que lo agregue en Agenda Storm > Ajustes.');
}
const anotar = (db, q, que) => db.prepare('INSERT INTO registro (ms, quien, que) VALUES (?, ?, ?)').bind(Date.now(), q.email, que).run();
const filaPanel = (r, admin) => ({ ref: r.ref, estado: r.estado, fecha: r.fecha, hora: r.hora, personas: r.personas, menores: r.menores, ninos: r.ninos || 0, duracion: Number(r.duracion) || 0, nivel: r.nivel || '', fichasPapel: !!r.fichas_papel, instructores: parseLista(r.instructores), ayudantes: Object.keys(ayudantesDe(r)),
  nombre: r.nombre, telefono: r.telefono, comentario: r.comentario, nota: r.nota, ...(admin ? { pack: r.pack || '', correo: r.correo, total: r.total, pagoInstructor: r.pago_instructor, pagos: pagosDe(r, false), pagoAyudantes: ayudantesDe(r), medio: r.medio, creada: r.creada, linkPago: r.estado === 'pendiente' ? linkStorm(r.link_pago) : '', saldos: saldosDe(r) } : {}) });

/** Vista previa del bono a favor (?demo=1&vista=bono, Isidora 19-12): clientes de ejemplo, no se guarda nada. */
function demoBono(hoy) {
  const d1 = sumarDias(hoy, 1), d2 = sumarDias(hoy, 2), d0 = sumarDias(hoy, -3), vence = sumarMeses(hoy, BONO_MESES), cr = hoy + ' 10:00';
  const base = { estado: 'pagada', menores: 0, ninos: 0, duracion: 0, nivel: '', fichasPapel: false, ayudantes: [], comentario: '', nota: 'Ejemplo', pack: '', correo: '', pagoAyudantes: {}, creada: cr, linkPago: '', fichas: [], linkFicha: '' };
  const reservas = [
    Object.assign({}, base, { ref: 'DEMO-JAVIERA', fecha: d1, hora: '11:00', personas: 1, instructores: ['Cristopher'], nombre: 'Javiera Ejemplo', telefono: '+56911112222', total: 35000, pagoInstructor: 15000, pagos: { Cristopher: 15000 }, medio: 'Webpay', saldos: [{ monto: -25000, medio: 'favor', fecha: hoy }] }),
    Object.assign({}, base, { ref: 'DEMO-TOMAS', fecha: d2, hora: '12:30', personas: 1, instructores: ['Francisco'], nombre: 'Tomás Ejemplo', telefono: '+56933334444', total: 35000, pagoInstructor: 15000, pagos: { Francisco: 15000 }, medio: 'POS', saldos: [] }),
    Object.assign({}, base, { ref: 'DEMO-CAMILA', estado: 'cancelada', fecha: d0, hora: '09:30', personas: 1, instructores: ['Emerson'], nombre: 'Camila Ejemplo', telefono: '+56955556666', total: 35000, pagoInstructor: 15000, pagos: { Emerson: 15000 }, medio: 'Transferencia', saldos: [] })];
  const bono = (id, nombre, telefono, monto, tipo, origen, fecha) => ({ id, creada: cr, nombre, telefono, correo: '', monto, tipo, origen, origenClase: { fecha, hora: '' }, usos: [], usado: 0, quedan: monto, vence, vencido: false, nota: '' });
  return { reservas, packs: [], bonos: [bono('BN-DEMO-J', 'Javiera Ejemplo', '+56911112222', 25000, 'favor', 'DEMO-JAVIERA', d1), bono('BN-DEMO-C', 'Camila Ejemplo', '+56955556666', 35000, 'cancelada', 'DEMO-CAMILA', d0)],
    clientes: [['Javiera Ejemplo', '+56911112222'], ['Tomás Ejemplo', '+56933334444'], ['Camila Ejemplo', '+56955556666']].map(([nombre, telefono]) => ({ nombre, telefono, correo: '', clases: 1, rut: '' })) };
}
async function agendaDemo(env, d) {
  const p = await panel(env, { rol: 'instructor', yo: '', email: 'vista-previa' });
  const ins = await instructores(env.DB), hoy = ahoraChile().fecha, a = await ajustes(env.DB);
  const ocu = await leerOcupaciones(env.DB, hoy, sumarDias(hoy, a.diasAdelante), a, ins);
  const sem = (await env.DB.prepare('SELECT * FROM semana').all()).results;
  return Object.assign(p, { rol: 'recepcion', demo: true, reservas: [], vacaciones: [],
    semana: sem.map(s => ({ instructor: s.instructor, dia: s.dia, horas: parseLista(s.horas) })),
    ocupaciones: ocu.filter(o => o.origen !== 'adultos' || !o.id).map(o => ({ origen: o.origen, instructor: o.instructor, fecha: o.fecha, dia: o.dia, desde: o.desde, hasta: o.hasta, motivo: o.motivo, despues: o.despues || '' })) },
    d && d.vista === 'bono' ? Object.assign(demoBono(hoy), { ajustes: { precios: a.precios, porPersona: a.porPersona, maxWeb: a.maxWeb, horarios: a.horarios, pack: a.pack } }) : {});
}
async function panel(env, q) {
  const db = env.DB, a = await ajustes(db), hoy = ahoraChile().fecha, admin = q.rol === 'admin', todo = admin || q.rol === 'recepcion';
  await limpiarRetenciones(db);
  const desde = sumarDias(hoy, -45), hasta = sumarDias(hoy, a.diasAdelante);
  const ins = await instructores(db);
  const [sem, exc, res, ocu, sync] = await Promise.all([
    db.prepare('SELECT * FROM semana').all(),
    db.prepare('SELECT * FROM excepciones WHERE fecha >= ?').bind(hoy).all(),
    db.prepare("SELECT * FROM reservas WHERE (fecha BETWEEN ? AND ? OR (fecha < ? AND medio = 'Por pagar' AND estado = 'pagada') OR (fecha < ? AND estado = 'pendiente' AND nota LIKE 'Agregada a mano%') OR (fecha < ? AND saldos LIKE '%\"medio\":\"\"%')) AND estado IN ('pagada', 'pendiente', 'revisar') ORDER BY fecha, hora").bind(desde, hasta, desde, desde, desde).all(), // + las antiguas que nunca se pagaron (para cobrarlas)
    leerOcupaciones(db, hoy, hasta, a, ins),
    db.prepare("SELECT valor FROM ajustes WHERE clave = 'anualSync'").first()
  ]);
  const fic = await db.prepare('SELECT ref, n, nombre, datos FROM fichas WHERE ref IN (SELECT ref FROM reservas WHERE fecha BETWEEN ? AND ?)').bind(desde, hasta).all();
  const fichasPor = {}, impPor = {}; fic.results.forEach(f => { (fichasPor[f.ref] = fichasPor[f.ref] || []).push(f.nombre); const x = importanteDe(f); if (x) (impPor[f.ref] = impPor[f.ref] || []).push(x); });
  const guardadas = new Set((await db.prepare('SELECT DISTINCT ref FROM bloques WHERE hasta > 0').all()).results.map(x => x.ref));
  let reservas = res.results.filter(r => r.estado !== 'pendiente' || guardadas.has(r.ref) || aMano(r));
  if (!todo) reservas = reservas.filter(r => enClase(r).includes(q.yo));
  if (todo) {
    const vigPor = await vigentesPanel(db, reservas, fichasPor, hoy).catch(() => ({}));
    for (const ref of Object.keys(vigPor)) {
      const r = reservas.find(x => x.ref === ref);
      try { if (await autoFichas(env, r)) { const fs = await fichasDe(db, ref); fichasPor[ref] = fs.map(f => f.nombre); impPor[ref] = importantes(fs); } } catch (_) {}
    }
  }
  const out = { ok: true, rol: q.rol, yo: q.yo, hoy, duracion: a.duracion, horarios: a.horarios,
    instructores: ins.map(i => ({ nombre: i.nombre, activo: !!i.activo, ...(admin ? { correo: i.correo, telefono: i.telefono, rut: i.rut, tarifas: (() => { try { return JSON.parse(i.tarifas || 'null'); } catch (_) { return null; } })() } : {}) })),
    semana: sem.results.map(s => ({ instructor: s.instructor, dia: s.dia, horas: parseLista(s.horas) })).filter(s => todo || s.instructor === q.yo),
    soloParticulares: SOLO_PARTICULARES,
    verano: a.verano,
    enEscuela: (a.enEscuela || {}).fecha === hoy ? (a.enEscuela.lista || {}) : {},
    ocupaciones: ocu.filter(o => todo || leToca(o, q.yo)).map(o => ({ id: o.id, origen: o.origen, instructor: o.instructor, fecha: o.fecha, dia: o.dia, desde: o.desde, hasta: o.hasta, motivo: o.motivo, despues: o.despues || '' })),
    anualSync: sync ? JSON.parse(sync.valor) : null,
    excepciones: exc.results.filter(e => todo || e.instructor === q.yo).map(e => ({ instructor: e.instructor, fecha: e.fecha, hora: e.hora, libre: !!e.libre })),
    reservas: reservas.map(r => Object.assign(filaPanel(r, todo), { fichas: fichasPor[r.ref] || [], importante: impPor[r.ref] || [], linkFicha: linkFicha(r) })), link: PAGINA,
    vacaciones: (await vacacionesLista(db, hoy)).filter(v => todo || v.instructor === q.yo),
    activados: activadosDesde(a, hoy, todo ? null : q.yo) };
  if (admin) {
    out.ajustes = { precios: a.precios, pagos: a.pagos, intermedio: a.intermedio, horarios: a.horarios, minHoras: a.minHoras, maxSeguidas: a.maxSeguidas, horaTarde: a.horaTarde, cierreNoche: a.cierreNoche, mismoDia: a.mismoDia, escuela: a.escuela, diasAdelante: a.diasAdelante, maxWeb: a.maxWeb, porPersona: a.porPersona, lugar: a.lugar, admins: a.admins, recepcion: a.recepcion || [], pack: a.pack };
    const mes = hoy.slice(0, 7);
    const m = await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total, COALESCE(SUM(pago_instructor),0) AS pago FROM reservas WHERE substr(fecha,1,7) = ? AND estado = 'pagada'").bind(mes).first();
    m.total += await packsVendidos(db, mes); // los packs cuentan el mes en que se pagan (sus clases van en $0)
    m.total += (await bonosPartes(db)).filter(p => p.fecha.slice(0, 7) === mes).reduce((t, p) => t + p.monto, 0); // clases canceladas que quedaron como bono
    const porIns = await db.prepare("SELECT instructores, pago_instructor, pagos FROM reservas WHERE substr(fecha,1,7) = ? AND estado = 'pagada'").bind(mes).all();
    const pagoPor = {};
    porIns.results.forEach(r => { const p = pagosDe(r); Object.keys(p).forEach(i => { pagoPor[i] = (pagoPor[i] || 0) + p[i]; }); });
    out.mes = { mes, clases: m.n, total: m.total, pagoInstructores: m.pago, pagoPor };
    await resenaTabla(db);
    out.resenas = (await db.prepare('SELECT ref, nombre, fecha, enviada_ms, estrellas, comentario, publicar FROM resenas ORDER BY COALESCE(NULLIF(respondida_ms, 0), enviada_ms) DESC LIMIT 200').all()).results;
    out.linkResena = googleResena(a);
    out.faltaConfigurar = ['MP_TOKEN', 'CLAVE_CORREO', 'TAREA_CLAVE', 'ONESIGNAL_KEY'].filter(k => !env[k]);
  } else {
    const mes = hoy.slice(0, 7);
    const porIns = await db.prepare("SELECT instructores, pago_instructor, pagos FROM reservas WHERE substr(fecha,1,7) = ? AND estado = 'pagada'").bind(mes).all();
    let clases = 0, pago = 0;
    porIns.results.forEach(r => { const p = pagosDe(r); if (q.yo in p) { clases++; pago += p[q.yo]; } });
    out.mes = { mes, clases, pagoYo: pago };
  }
  if (!admin && todo) out.ajustes = { precios: a.precios, porPersona: a.porPersona, maxWeb: a.maxWeb, horarios: a.horarios, pack: a.pack };
  if (todo) out.packs = await packsLista(db);
  if (todo) out.bonos = await bonosLista(db); // bonos a favor (Isidora 19-12)
  if (todo) out.clientes = await clientesLista(env); // para no escribirlos de nuevo en la reserva a mano
  return out;
}
/** Clientes: los que ya reservaron (más recientes primero) y los guardados (AgendaPro y rentas), sin repetir. */
async function clientesLista(env) {
  const cl = await env.DB.prepare("SELECT nombre, telefono, correo, MAX(creada_ms) AS ult, COUNT(*) AS n FROM reservas WHERE estado IN ('pagada', 'pendiente', 'revisar') GROUP BY lower(nombre) ORDER BY ult DESC LIMIT 1000").all();
  const out = cl.results.map(c => ({ nombre: c.nombre, telefono: c.telefono || '', correo: c.correo || '', clases: c.n }));
  try {
    const ruts = await rutsGuardados(env.DB); out.forEach(c => { c.rut = rutDe(ruts, c.nombre, c.telefono); });
    const sol = t => String(t || '').replace(/\D/g, '').slice(-8);
    const ya = new Set(); out.forEach(c => { ya.add('n' + c.nombre.toLowerCase()); if (sol(c.telefono)) ya.add('t' + sol(c.telefono)); if (c.correo) ya.add('m' + c.correo.toLowerCase()); });
    const gu = await env.DB.prepare('SELECT nombre, telefono, correo, origen, rut FROM clientes ORDER BY nombre LIMIT 3000').all();
    gu.results.forEach(c => { if (ya.has('n' + c.nombre.toLowerCase()) || (sol(c.telefono) && ya.has('t' + sol(c.telefono))) || (c.correo && ya.has('m' + c.correo.toLowerCase()))) return; out.push({ nombre: c.nombre, telefono: c.telefono, correo: c.correo, clases: 0, origen: c.origen || '', rut: c.rut || '' }); });
  } catch (x) { console.error('clientes', x); }
  return out;
}
/** Isidora (25-11): quien arrienda queda guardado como cliente (igual que al agendar una clase). Si ya existe, solo completa el teléfono. */
async function guardarCliente(db, nombre, telefono, origen, fecha) {
  try {
    await clientesTabla(db);
    await db.prepare('INSERT INTO clientes (nombre, telefono, origen, creado) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET telefono = excluded.telefono WHERE clientes.telefono = \'\' AND excluded.telefono != \'\'').bind(nombre, telefono, origen, fecha).run();
  } catch (x) { console.error('guardarCliente', x); }
}
let clientesListos = false;
async function clientesTabla(db) {
  if (clientesListos) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS clientes (nombre TEXT NOT NULL, telefono TEXT NOT NULL DEFAULT '', correo TEXT NOT NULL DEFAULT '', origen TEXT NOT NULL DEFAULT '', creado TEXT NOT NULL DEFAULT '')").run();
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS clientes_nombre ON clientes (lower(nombre))').run();
  try { await db.prepare("ALTER TABLE clientes ADD COLUMN rut TEXT NOT NULL DEFAULT ''").run(); } catch (_) {} // Isidora (8-12): RUT de la hoja de renta o de la ficha de la clase
  clientesListos = true;
}
const rutLimpio = v => String(v || '').trim().toUpperCase().replace(/\s+/g, ' ').slice(0, 40);
const rutValido = v => rutLimpio(v).replace(/[^0-9A-Z]/g, '').length >= 5;
/** Isidora (8-12): el RUT o pasaporte que escribe en la hoja de renta o en la ficha de la clase queda guardado en el cliente (siempre el último). */
async function guardarRut(db, nombre, telefono, rut, origen) {
  if (!rutValido(rut) || String(nombre || '').trim().length < 2) return;
  try {
    await clientesTabla(db);
    await db.prepare("INSERT INTO clientes (nombre, telefono, origen, creado, rut) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET rut = excluded.rut, telefono = CASE WHEN clientes.telefono = '' THEN excluded.telefono ELSE clientes.telefono END")
      .bind(nombrePropio(nombre), String(telefono || '').trim().slice(0, 30), origen, ahoraChile().fecha, rutLimpio(rut)).run();
  } catch (x) { console.error('guardarRut', x); }
}
/** RUT guardado de un cliente: por nombre y, si no, por teléfono. */
function rutDe(guardados, nombre, telefono) {
  const sol = t => String(t || '').replace(/\D/g, '').slice(-8), n = norm(nombre), t = sol(telefono);
  const uno = v => norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ')[0];
  const c = guardados.find(c => c.rut && norm(c.nombre) === n) || (t.length === 8 && guardados.find(c => c.rut && sol(c.telefono) === t && uno(c.nombre) === uno(nombre)));
  return c ? c.rut : '';
}
async function rutsGuardados(db) {
  try { await clientesTabla(db); return (await db.prepare("SELECT nombre, telefono, rut FROM clientes WHERE rut != ''").all()).results; } catch (_) { return []; }
}

/** Pago semanal (lunes a domingo): cuánto transferir a cada instructor y qué clases ya se le pagaron.
 *  Cada clase se marca pagada por separado (tabla pagos_clase). d.marcarClase = {instructor, ref, pagado} marca o desmarca una;
 *  d.marcar = {instructor, pagado} paga de una vez todas sus clases por pagar hasta hoy (las de días que vienen no), o desmarca todas las de la semana. */
async function pagosSemana(env, q, d) {
  const db = env.DB, hoy = ahoraChile().fecha, admin = q.rol === 'admin';
  let lunes = esFecha(d.lunes) ? d.lunes : hoy;
  lunes = sumarDias(lunes, -((diaSemana(lunes) + 6) % 7));
  const domingo = sumarDias(lunes, 6);
  await db.prepare("CREATE TABLE IF NOT EXISTS pagos_clase (instructor TEXT NOT NULL, ref TEXT NOT NULL, monto INTEGER NOT NULL DEFAULT 0, pagado_el TEXT NOT NULL, por TEXT NOT NULL DEFAULT '', PRIMARY KEY (instructor, ref))").run();
  const leerClases = () => db.prepare("SELECT ref, fecha, hora, personas, menores, ninos, nombre, instructores, pago_instructor, pagos FROM reservas WHERE fecha BETWEEN ? AND ? AND estado = 'pagada' ORDER BY fecha, hora").bind(lunes, domingo).all();
  let res = await leerClases();
  const clasesDe = inst => res.results.filter(r => inst in pagosDe(r)).map(r => ({ r, monto: pagosDe(r)[inst] }));
  // Pagos de antes (toda la semana marcada de una vez): pasan a pagos por clase, solo las clases hasta el día en que se pagó.
  // (No se borran: se marcan '·migrado' en "por", así la versión anterior de la app las sigue viendo.)
  const viejos = (await db.prepare("SELECT * FROM pagos_semana WHERE lunes = ? AND por NOT LIKE '%·migrado'").bind(lunes).all()).results;
  if (viejos.length) {
    const st = [];
    viejos.forEach(v => { clasesDe(v.instructor).filter(c => c.r.fecha <= v.pagado_el).forEach(c => st.push(db.prepare('INSERT OR IGNORE INTO pagos_clase (instructor, ref, monto, pagado_el, por) VALUES (?, ?, ?, ?, ?)').bind(v.instructor, c.r.ref, c.monto, v.pagado_el, v.por || ''))); st.push(db.prepare("UPDATE pagos_semana SET por = por || '·migrado' WHERE instructor = ? AND lunes = ?").bind(v.instructor, lunes)); });
    await db.batch(st);
  }
  if (admin && d.marcarClase) {
    const inst = String(d.marcarClase.instructor || ''), ref = String(d.marcarClase.ref || '');
    const c = clasesDe(inst).find(x => x.r.ref === ref);
    if (d.marcarClase.pagado) { if (c) await db.prepare('INSERT OR REPLACE INTO pagos_clase (instructor, ref, monto, pagado_el, por) VALUES (?, ?, ?, ?, ?)').bind(inst, ref, c.monto, hoy, q.email).run(); }
    else await db.prepare('DELETE FROM pagos_clase WHERE instructor = ? AND ref = ?').bind(inst, ref).run();
    await anotar(db, q, 'pago clase ' + ref + ' ' + inst + (d.marcarClase.pagado ? ' pagada' : ' desmarcada'));
  }
  if (admin && d.marcar) {
    const inst = String(d.marcar.instructor || ''), mias = clasesDe(inst), st = [];
    if (d.marcar.pagado) mias.filter(c => c.r.fecha <= hoy).forEach(c => st.push(db.prepare('INSERT OR IGNORE INTO pagos_clase (instructor, ref, monto, pagado_el, por) VALUES (?, ?, ?, ?, ?)').bind(inst, c.r.ref, c.monto, hoy, q.email)));
    else mias.forEach(c => st.push(db.prepare('DELETE FROM pagos_clase WHERE instructor = ? AND ref = ?').bind(inst, c.r.ref)));
    if (st.length) await db.batch(st);
    await anotar(db, q, 'pago semana ' + lunes + ' ' + inst + (d.marcar.pagado ? ' pagado hasta hoy' : ' desmarcado'));
  }
  const refs = res.results.map(r => r.ref);
  const pag = refs.length ? (await db.prepare(`SELECT * FROM pagos_clase WHERE ref IN (${refs.map(() => '?').join(',')})`).bind(...refs).all()).results : [];
  const pagada = {}; pag.forEach(x => { pagada[x.instructor + '|' + x.ref] = x; });
  const por = {};
  res.results.forEach(r => { const p = pagosDe(r); Object.keys(p).forEach(i => {
    if (!admin && i !== q.yo) return;
    const x = por[i] = por[i] || { instructor: i, total: 0, pagadoMonto: 0, clases: [] };
    const pg = pagada[i + '|' + r.ref];
    x.total += p[i]; if (pg) x.pagadoMonto += p[i];
    x.clases.push({ ref: r.ref, fecha: r.fecha, hora: r.hora, cliente: r.nombre, personas: r.personas, menores: r.menores, ninos: r.ninos || 0, monto: p[i], pagada: pg ? { el: pg.pagado_el } : null });
  }); });
  const lista = Object.values(por).map(x => Object.assign(x, {
    porPagar: x.total - x.pagadoMonto,
    porPagarHoy: x.clases.filter(c => !c.pagada && c.fecha <= hoy).reduce((t, c) => t + c.monto, 0),
    pagado: x.total && x.pagadoMonto >= x.total ? { monto: x.pagadoMonto, el: x.clases.reduce((m, c) => c.pagada && c.pagada.el > m ? c.pagada.el : m, '') } : null
  })).sort((a, b) => b.total - a.total);
  return { ok: true, lunes, domingo, hoy, instructores: lista, total: lista.reduce((t, x) => t + x.total, 0) };
}

// ---------- Packs de clases (Isidora 16-11) ----------
// Se paga una vez (5 clases con 10% de descuento) y cada clase anotada con el pack descuenta una. Cancelar una clase devuelve la clase al pack.
async function packTabla(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS packs (id TEXT PRIMARY KEY, creada TEXT NOT NULL, creada_ms INTEGER NOT NULL, nombre TEXT NOT NULL, telefono TEXT NOT NULL DEFAULT '', correo TEXT NOT NULL DEFAULT '', personas INTEGER NOT NULL DEFAULT 1, clases INTEGER NOT NULL DEFAULT 5, total INTEGER NOT NULL DEFAULT 0, medio TEXT NOT NULL DEFAULT 'Por pagar', fecha_pago TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'activo', nota TEXT NOT NULL DEFAULT '', clave TEXT NOT NULL DEFAULT '', menores INTEGER NOT NULL DEFAULT 0, nivel TEXT NOT NULL DEFAULT '', vence TEXT NOT NULL DEFAULT '')").run();
}
/** Vence: 1 mes (ajuste pack.meses) desde que se pagó (o desde que se anotó, si aún no paga). Las clases deben ser hasta ese día. */
const venceDe = (p, meses) => p.vence || sumarMeses(p.fecha_pago || String(p.creada || '').slice(0, 10), meses || 1); // p.vence: fecha a mano (ej. alargar un pack, Isidora 27-11)
/** Gift card (Isidora 30-11): un pack de 1 clase cuyo id es el código de la tarjeta (GC-...). Se paga al venderla, pero la venta
 *  entra a Finanzas el día de la clase (clase exenta) o, si vence sin usarse, el mes en que vence. Mientras tanto es "cobrado por adelantado". */
/** Instructor del pack (Isidora 6-12): el que más clases le ha hecho (empate: el de la 1ª clase). Las próximas clases van con él si está libre. */
async function instructorPack(db, id) {
  if (!id) return '';
  const { results } = await db.prepare("SELECT instructores FROM reservas WHERE pack = ? AND estado IN ('pagada', 'pendiente', 'revisar') ORDER BY fecha, hora").bind(id).all();
  const n = {}; results.forEach((r, i) => parseLista(r.instructores).forEach(x => { if (!n[x]) n[x] = { c: 0, i }; n[x].c++; }));
  return Object.keys(n).sort((x, y) => n[y].c - n[x].c || n[x].i - n[y].i)[0] || '';
}
const primero = (lista, quien) => quien && lista.includes(quien) ? [quien].concat(lista.filter(x => x !== quien)) : lista;
const esGift = p => /^GC-/.test(String((p && typeof p === 'object' ? p.id : p) || ''));
/** Clase agendada con un pack: los packs van en $0 (su venta cuenta al pagarse); la gift card lleva su valor (cuenta el día de la clase). */
const clasePack = p => esGift(p) ? { total: Math.round((p.total || 0) / (p.clases || 1)), medio: 'Gift card' } : { total: 0, medio: 'Pack' };
const packMeses = async db => { const v = await db.prepare("SELECT valor FROM ajustes WHERE clave = 'pack'").first(); try { return Math.max(1, Number(JSON.parse(v.valor).meses) || 1); } catch (_) { return 1; } };
/** Link personal del pack: con él, el cliente agenda sus próximas clases en /reservar sin pagar. */
const linkPack = p => PAGINA + '?pack=' + encodeURIComponent(p.id) + '&k=' + encodeURIComponent(p.clave || '');
async function packsLista(db) {
  await packTabla(db);
  let r;
  try { r = await db.prepare("SELECT p.*, (SELECT COUNT(*) FROM reservas x WHERE x.pack = p.id AND x.estado IN ('pagada', 'pendiente', 'revisar')) AS usadas FROM packs p WHERE p.estado = 'activo' ORDER BY p.creada_ms DESC").all(); }
  catch (_) { r = await db.prepare("SELECT p.*, 0 AS usadas FROM packs p WHERE p.estado = 'activo' ORDER BY p.creada_ms DESC").all(); } // antes de agregar la columna reservas.pack
  let orden = []; try { orden = (await db.prepare("SELECT ref, pack FROM reservas WHERE pack != '' AND estado IN ('pagada', 'pendiente', 'revisar') ORDER BY fecha, hora").all()).results; } catch (_) {}
  const sin = r.results.filter(p => !p.clave); // packs antiguos: se les crea su llave para el link
  if (sin.length) { sin.forEach(p => p.clave = nuevaClave()); try { await db.batch(sin.map(p => db.prepare('UPDATE packs SET clave = ? WHERE id = ?').bind(p.clave, p.id))); } catch (_) {} }
  const meses = await packMeses(db), hoy = ahoraChile().fecha;
  return r.results.map(p => ({ nivel: p.nivel || '', vence: venceDe(p, meses), vencido: hoy > venceDe(p, meses), link: linkPack(p), menores: p.menores || 0, refs: orden.filter(x => x.pack === p.id).map(x => x.ref), id: p.id, creada: p.creada, nombre: p.nombre, telefono: p.telefono, correo: p.correo, personas: p.personas, clases: p.clases, total: p.total, medio: p.medio, fechaPago: p.fecha_pago, usadas: p.usadas, quedan: p.clases - p.usadas, nota: p.nota }));
}
async function packsDelMes(db, mes) {
  await packTabla(db);
  // Packs: el mes en que se pagan. Gift cards: solo las que vencieron sin usarse, el mes en que vencen (las usadas cuentan en su clase).
  return (await db.prepare("SELECT p.* FROM packs p WHERE p.estado = 'activo' AND p.medio != 'Por pagar' AND ((p.id NOT LIKE 'GC-%' AND substr(p.fecha_pago,1,7) = ? AND p.fecha_pago >= ?)"
    + " OR (p.id LIKE 'GC-%' AND p.vence != '' AND substr(p.vence,1,7) = ? AND p.vence < ? AND NOT EXISTS (SELECT 1 FROM reservas x WHERE x.pack = p.id AND x.estado IN ('pagada', 'pendiente', 'revisar'))))")
    .bind(mes, TUU_DESDE, mes, ahoraChile().fecha).all()).results;
}
const packsVendidos = async (db, mes) => (await packsDelMes(db, mes)).reduce((t, k) => t + (k.total || 0), 0);
/** Precio de un pack: clases × precio de la tabla para esas personas, menos el descuento (redondeado a $100). */
const precioPack = (a, personas) => { const k = a.pack || AJUSTES_BASE.pack, p = cotizar(a, Math.max(1, Math.min(a.maxWeb, personas)), 0, 0).precio || 0; return Math.round(p * k.clases * (100 - k.descuento) / 100 / 100) * 100; };
async function crearPack(db, a, q, d) {
  await packTabla(db);
  const t = ahoraChile(), k = a.pack || AJUSTES_BASE.pack, medio = d.web ? 'Por pagar' : MEDIOS.includes(d.medio) && d.medio !== 'Mercado Pago' ? d.medio : 'Por pagar';
  const p = { id: d.gift ? d.gift.codigo : 'PK-' + t.fecha.slice(2).replace(/-/g, '') + '-' + Math.floor(Math.random() * 90000 + 10000), nombre: d.nombre, telefono: d.telefono || '', correo: d.correo || '', personas: d.personas || 1, menores: d.menores || 0, clases: d.gift ? 1 : k.clases, total: d.total, medio, clave: nuevaClave() };
  // Comprado en la web: queda 'pendiente' hasta que llegue el pago (ahí pasa a 'activo').
  await db.prepare('INSERT INTO packs (id, creada, creada_ms, nombre, telefono, correo, personas, clases, total, medio, fecha_pago, nota, clave, menores, estado, nivel) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(p.id, t.fecha + ' ' + t.hora, Date.now(), p.nombre, p.telefono, p.correo, p.personas, p.clases, p.total, medio, medio === 'Por pagar' ? '' : t.fecha, d.web ? 'Comprado en la web' : 'Vendido por ' + q.email, p.clave, p.menores, d.web ? 'pendiente' : 'activo', d.nivel === 'intermedio' ? 'intermedio' : '').run();
  if (d.gift) await db.prepare('UPDATE packs SET vence = ?, nota = ? WHERE id = ?').bind(d.gift.vence, 'Gift card' + (d.gift.de ? ' de ' + d.gift.de : '') + (q ? ' · vendida por ' + q.email : ' · comprada en la web' + (d.gift.compra ? ' por ' + d.gift.compra : '')), p.id).run();
  if (q) await anotar(db, q, (d.gift ? 'gift card ' : 'pack ') + p.id + ' ' + p.nombre + ' ' + p.total);
  return p;
}
/** Pack del cliente (link personal): para agendar con su pack en /reservar. */
async function packDelLink(db, id, k) {
  await packTabla(db);
  const p = (await packsLista(db)).find(x => x.id === String(id || ''));
  const row = p && await db.prepare('SELECT clave FROM packs WHERE id = ?').bind(p.id).first();
  if (!p || !row || !k || row.clave !== String(k)) throw err('Este link de pack no es válido. Escríbenos por WhatsApp.');
  return p;
}
async function packVer(env, d) {
  const db = env.DB, p = await packDelLink(db, d.pack, d.k), hoy = ahoraChile().fecha;
  const cl = p.refs.length ? (await db.prepare("SELECT fecha, hora FROM reservas WHERE pack = ? AND estado IN ('pagada', 'revisar') ORDER BY fecha, hora").bind(p.id).all()).results : [];
  return { ok: true, gift: esGift(p), codigo: esGift(p) ? p.id : '', nivel: p.nivel, vence: p.vence, venceLarga: fechaLarga(p.vence), venceEN: dateLong(p.vence), vencido: p.vencido, nombre: p.nombre, telefono: p.telefono, correo: p.correo, personas: p.personas, menores: p.menores || 0, clases: p.clases, quedan: p.quedan, usadas: p.usadas,
    proximas: cl.filter(x => x.fecha >= hoy), pasadas: cl.filter(x => x.fecha < hoy).length };
}
/** Llegó el pago de un pack comprado en la web: el pack queda activo (con la forma de pago real) y la 1ª clase pasa a ser "Pack" en $0. */
async function activarPack(db, r) {
  const t = ahoraChile();
  await db.batch([db.prepare("UPDATE packs SET estado = 'activo', medio = ?, fecha_pago = ? WHERE id = ? AND estado = 'pendiente'").bind(r.medio || 'Mercado Pago', t.fecha, r.pack),
    db.prepare("UPDATE reservas SET total = 0, medio = 'Pack' WHERE ref = ?").bind(r.ref)]);
}

/** Código de la gift card (Isidora 30-11: que se cree solo): GC- + iniciales + mes y día de hoy (GC-JA1128); si ya existe, B, C, … */
async function codigoGift(db, nombre) {
  const hoyF = ahoraChile().fecha, ini = nombre.normalize('NFD').replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).map(x => x[0]).join('').toUpperCase().slice(0, 3) || 'X';
  let codigo = 'GC-' + ini + hoyF.slice(5, 7) + hoyF.slice(8, 10);
  for (let n = 0; await db.prepare('SELECT id FROM packs WHERE id = ?').bind(codigo).first(); n++) { if (n > 24) throw err('No se pudo crear el código.'); codigo = codigo.replace(/[A-Z]?$/, m => /\d$/.test(codigo) ? 'B' : String.fromCharCode(m.charCodeAt(0) + 1)); }
  return codigo;
}
/** Vender un pack solo (sin clase), marcar que se pagó, o anularlo (sus clases quedan como estaban). */
async function packAccion(env, q, d) {
  const db = env.DB, a = await ajustes(db);
  await packTabla(db);
  if (d.vender && d.gift) { // Gift card: para quién, de quién, cuántas personas, precio, cómo pagó, código y hasta cuándo vale
    const nombre = nombrePropio(d.nombre); if (nombre.length < 2) throw err('¿Para quién es la gift card?');
    const personas = Math.floor(Number(d.personas) || 0); if (!(personas >= 1 && personas <= 3)) throw err('La gift card es para 1 a 3 personas.');
    const total = Math.round(Number(String(d.total || '').replace(/\D/g, '')) || 0); if (!(total > 0)) throw err('Escribe el precio de la gift card.');
    const codigo = await codigoGift(db, nombre);
    const vence = String(d.vence || ''); if (!esFecha(vence) || vence <= ahoraChile().fecha) throw err('Elige hasta cuándo vale la gift card.');
    const de = nombrePropio(d.de || '').slice(0, 80), telefono = String(d.telefono || '').trim();
    await crearPack(db, a, q, { nombre, telefono, correo: norm(d.correo), personas, total, medio: d.medio, gift: { codigo, vence, de } });
    await guardarCliente(db, nombre, telefono, 'gift card', ahoraChile().fecha);
    return Object.assign(await panel(env, q), { gift: codigo });
  } else if (d.vender) {
    const nombre = nombrePropio(d.nombre); if (nombre.length < 2) throw err('Elige el cliente.');
    const personas = Math.max(1, Math.min(a.maxWeb, Math.floor(Number(d.personas) || 1))); // pack: hasta 8 personas (Isidora 4-12)
    const total = d.total === '' || d.total == null ? precioPack(a, personas) : Math.round(Number(String(d.total).replace(/\D/g, '')) || 0);
    if (!(total > 0)) throw err('Escribe el precio del pack.');
    await crearPack(db, a, q, { nombre, telefono: String(d.telefono || '').trim(), correo: norm(d.correo), personas, total, medio: d.medio });
  } else {
    const p = await db.prepare('SELECT * FROM packs WHERE id = ?').bind(String(d.id || '')).first();
    if (!p) throw err('No encontramos ese pack.');
    if (d.editar) { // Editar pack o gift card (Isidora 30-11): para quién, de quién, teléfono, personas, precio, cómo pagó y hasta cuándo vale
      const nombre = nombrePropio(d.nombre); if (nombre.length < 2) throw err('Escribe el nombre.');
      const tope = esGift(p) ? 3 : a.maxWeb, personas = Math.floor(Number(d.personas) || 0); if (!(personas >= 1 && personas <= tope)) throw err('Es para 1 a ' + tope + ' personas.');
      const total = Math.round(Number(String(d.total || '').replace(/\D/g, '')) || 0); if (!(total > 0)) throw err('Escribe el precio.');
      const v = String(d.vence || ''); if (!esFecha(v)) throw err('Elige hasta cuándo vale.');
      const medio = MEDIOS.includes(d.medio) && d.medio !== 'Mercado Pago' ? d.medio : p.medio;
      const fp = medio === 'Por pagar' ? '' : p.medio === 'Por pagar' || !p.fecha_pago ? ahoraChile().fecha : p.fecha_pago;
      const nota = esGift(p) ? 'Gift card' + (nombrePropio(d.de || '') ? ' de ' + nombrePropio(d.de).slice(0, 80) : '') + ' · vendida por ' + (/vendida por (\S+)/.exec(p.nota || '') || [, q.email])[1] : p.nota;
      const st = [db.prepare('UPDATE packs SET nombre = ?, telefono = ?, personas = ?, total = ?, medio = ?, fecha_pago = ?, vence = ?, nota = ? WHERE id = ?').bind(nombre, String(d.telefono || '').trim(), personas, total, medio, fp, v, nota, p.id),
        db.prepare("UPDATE reservas SET nombre = ? WHERE pack = ? AND nombre = ?").bind(nombre, p.id, p.nombre)]; // sus clases siguen siendo del mismo cliente
      if (esGift(p)) st.push(db.prepare("UPDATE reservas SET total = ? WHERE pack = ? AND medio = 'Gift card'").bind(Math.round(total / (p.clases || 1)), p.id)); // la clase vale lo que se pagó
      await db.batch(st);
      if (nombre !== p.nombre) await guardarCliente(db, nombre, String(d.telefono || '').trim(), esGift(p) ? 'gift card' : 'pack', ahoraChile().fecha);
      await anotar(db, q, 'pack ' + p.id + ' editado');
      return Object.assign(await panel(env, q), { editado: nombre });
    }
    if (d.vence) { const v = String(d.vence); if (!esFecha(v)) throw err('Elige la fecha.'); await db.prepare('UPDATE packs SET vence = ? WHERE id = ?').bind(v, p.id).run(); } // alargar o corregir hasta cuándo vale
    if (d.pagado) { const medio = MEDIOS.includes(d.pagado) && !['Mercado Pago', 'Por pagar'].includes(d.pagado) ? d.pagado : ''; if (!medio) throw err('¿Cómo pagó?');
      await db.prepare('UPDATE packs SET medio = ?, fecha_pago = ? WHERE id = ?').bind(medio, ahoraChile().fecha, p.id).run(); }
    if (d.anular) await db.prepare("UPDATE packs SET estado = 'anulado', nota = TRIM(nota || ' · anulado por ' || ?) WHERE id = ?").bind(q.email, p.id).run();
    await anotar(db, q, 'pack ' + p.id + (d.anular ? ' anulado' : d.vence ? ' vence ' + d.vence : ' pagado ' + d.pagado));
  }
  return panel(env, q);
}

// ---------- Gift card en la web (Isidora 20-12: "Esta Navidad regala aventura") ----------
// /regalo: cualquiera compra una gift card (1 clase particular para 1 a 3 personas, al precio normal) y paga con Webpay.
// Es la misma gift card del Panel (pack de 1 clase con código GC-…): queda 'pendiente' hasta que llega el pago y ahí pasa a 'activo'
// con su forma de pago y vale 6 meses desde ese día. Se paga con un link LK- propio (por = LINK_GIFT, no aparece en los links de la Tienda).
// Al pagarse: correo a quien la compró con la tarjeta (/regalo/?gc=…&k=…, para descargar o compartir) y el link para agendar la clase,
// y aviso a las administradoras. Finanzas igual que la del Panel: cobrado por adelantado hasta que se usa; cuenta el día de la clase.
const LINK_GIFT = 'Gift card web';
const GIFT_MESES = 6, GIFT_MAX = 3;
const linkRegalo = p => origenApp() + '/regalo/?gc=' + encodeURIComponent(p.id) + '&k=' + encodeURIComponent(p.clave || '');
async function regaloInfo(env) {
  const a = await ajustes(env.DB), hoy = ahoraChile().fecha, precios = {};
  for (let n = 1; n <= GIFT_MAX; n++) precios[n] = cotizar(a, n, 0, 0).precio;
  return { ok: true, precios, meses: GIFT_MESES, vence: sumarMeses(hoy, GIFT_MESES), venceLarga: fechaLarga(sumarMeses(hoy, GIFT_MESES)), online: !!env.MP_TOKEN };
}
async function regaloComprar(env, d) {
  const db = env.DB, a = await ajustes(db);
  if (!env.MP_TOKEN) throw err('El pago en línea no está activo en este momento. Escríbenos por WhatsApp.');
  const personas = Math.floor(Number(d.personas) || 0); if (!(personas >= 1 && personas <= GIFT_MAX)) throw err('Elige para cuántas personas es la clase.');
  const para = nombrePropio(d.para).slice(0, 80), de = nombrePropio(d.de).slice(0, 80), telefono = String(d.telefono || '').trim().slice(0, 30), correo = norm(d.correo);
  if (para.length < 2) throw err('Escribe el nombre de quien recibe la gift card.');
  if (de.length < 2) throw err('Escribe tu nombre.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw err('Revisa tu correo: ahí te llega la gift card.');
  if (telefono.replace(/\D/g, '').length < 8) throw err('Revisa tu teléfono.');
  const total = cotizar(a, personas, 0, 0).precio; if (!(total > 0)) throw err('No pudimos calcular el precio. Escríbenos por WhatsApp.');
  const t = ahoraChile(), codigo = await codigoGift(db, para);
  await crearPack(db, a, null, { web: true, nombre: para, telefono, correo, personas, total, gift: { codigo, vence: sumarMeses(t.fecha, GIFT_MESES), de, compra: de } });
  await linkTabla(db);
  const ref = 'LK-' + t.fecha.slice(2).replace(/-/g, '') + '-' + nuevaClave().slice(0, 8).toUpperCase(), vuelta = origenApp() + '/regalo/?ref=' + encodeURIComponent(ref) + '&pago=';
  const detalle = 'Gift card clase de surf · ' + personas + (personas === 1 ? ' persona' : ' personas');
  const partes = [{ tipo: 'gift', id: codigo, detalle, cliente: detalle + ' · para ' + para, monto: total }];
  const o = await mpOrden(env, ref, total, 'Gift card Storm · ' + detalle.replace(/^Gift card /, ''), [{ detalle }], { success_url: vuelta + 'ok', pending_url: vuelta + 'pendiente', failure_url: vuelta + 'error', auto_return: 'approved' }, correo);
  if (!o) { await db.prepare("UPDATE packs SET estado = 'anulado' WHERE id = ? AND estado = 'pendiente'").bind(codigo).run(); throw err('No pudimos conectar con el pago. Intenta de nuevo en un momento.'); }
  const link = origenApp() + '/pagar/?o=' + encodeURIComponent(o.id);
  await db.prepare('INSERT INTO links (ref, creada_ms, fecha, hora, por, nombre, telefono, total, partes, orden_mp, link) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(ref, Date.now(), t.fecha, t.hora, LINK_GIFT, de, telefono, total, JSON.stringify(partes), String(o.id), link).run();
  return { ok: true, url: link, ref, total };
}
/** La gift card comprada en la web: por la vuelta del pago (?ref=LK-…) o por su link (?gc=…&k=…). */
async function regaloVer(env, d, ctx) {
  const db = env.DB; await packTabla(db); await linkTabla(db);
  let p = null, estado = '';
  if (/^LK-/.test(String(d.ref || ''))) {
    let L = await db.prepare('SELECT * FROM links WHERE ref = ? AND por = ?').bind(String(d.ref), LINK_GIFT).first();
    if (!L) throw err('No encontramos esta gift card.');
    if (L.estado === 'pendiente') { await revisarLink(env, L, ctx); L = await db.prepare('SELECT * FROM links WHERE ref = ?').bind(L.ref).first(); }
    const id = (partesDe(L).find(x => x.tipo === 'gift') || {}).id;
    p = id && await db.prepare('SELECT * FROM packs WHERE id = ?').bind(id).first();
    estado = L.estado === 'pagada' ? 'pagada' : L.estado === 'pendiente' ? 'pendiente' : 'vencida';
  } else {
    p = await db.prepare('SELECT * FROM packs WHERE id = ?').bind(String(d.gc || '')).first();
    if (!p || !d.k || p.clave !== String(d.k)) throw err('Este link de gift card no es válido. Escríbenos por WhatsApp.');
    estado = p.estado === 'activo' ? 'pagada' : p.estado === 'pendiente' ? 'pendiente' : 'vencida';
  }
  if (!p || !esGift(p)) throw err('No encontramos esta gift card.');
  if (estado !== 'pagada') return { ok: true, estado };
  const k = (await packsLista(db)).find(x => x.id === p.id) || { quedan: 1, vencido: false, vence: p.vence };
  const de = (/^Gift card de ([^·]+)/.exec(p.nota || '') || [, ''])[1].trim();
  return { ok: true, estado, codigo: p.id, nombre: p.nombre, de, personas: p.personas, vence: k.vence, venceLarga: fechaLarga(k.vence), usada: k.quedan <= 0, vencida: !!k.vencido, agendar: linkPack(p), ver: linkRegalo(p) };
}
/** Tengo una gift card (Isidora 21-12): con el código impreso en la tarjeta se agenda en /reservar, sin llamar. Devuelve su link de pack. */
async function giftCodigo(env, d) {
  const db = env.DB; await packTabla(db);
  let c = String(d.codigo || '').toUpperCase().replace(/\s+/g, '').replace(/^GC(?=[A-Z])/, 'GC-');
  if (!/^GC-/.test(c)) c = 'GC-' + c;
  const p = /^GC-[A-Z0-9]{2,16}$/.test(c) && await db.prepare("SELECT * FROM packs WHERE id = ? AND estado = 'activo'").bind(c).first();
  if (!p) throw err('No encontramos esa gift card. Revisa el código (empieza con GC-).');
  const k = (await packsLista(db)).find(x => x.id === p.id);
  if (!k) throw err('No encontramos esa gift card. Revisa el código (empieza con GC-).');
  if (k.quedan <= 0) throw err('Esta gift card ya se usó para agendar una clase.');
  if (k.vencido) throw err('Esta gift card venció el ' + fechaLarga(k.vence) + '.');
  return { ok: true, pack: p.id, k: p.clave };
}
/** Correo a quien compró la gift card: la tarjeta para descargar o compartir y el link para agendar. */
async function correoRegalo(env, p, L) {
  const de = String(L.nombre || '').split(' ')[0], vence = fechaLarga(p.vence), boton = (href, txt, fondo) => '<a href="' + href + '" style="display:block;text-align:center;text-decoration:none;background:' + fondo + ';color:#fff;font-weight:700;font-size:16px;padding:14px 18px;border-radius:999px;margin:12px 0 0">' + txt + '</a>';
  const filas = '<p style="margin:0 0 16px;font-size:16px;line-height:1.5">Hola ' + esc(de) + ', gracias por regalar una clase de surf. Esta es la gift card para <b>' + esc(p.nombre) + '</b>.</p>' +
    filaC('Código', p.id) + filaC('Vale por', 'Clase particular para ' + p.personas + (p.personas === 1 ? ' persona' : ' personas')) + filaC('Válida hasta', vence) +
    boton(linkRegalo(p), 'Ver y descargar la gift card', '#2C2C2B') +
    '<p style="margin:22px 0 0;font-size:16px;line-height:1.5"><b>Para agendar la clase</b><br>Comparte este link con ' + esc(p.nombre.split(' ')[0]) + ': ahí elige el día y la hora, sin pagar nada más.</p>' + boton(linkPack(p), 'Agendar la clase', '#0f6e74');
  const tel = String(p.telefono || L.telefono || '').replace(/\D/g, ''), wa = tel.length >= 8 ? 'https://wa.me/' + (tel.length === 9 ? '56' + tel : tel) + '?text=' + encodeURIComponent('¡Hola ' + de + '! Te escribimos de Storm Surf Academy 🌊 Gracias por comprar la gift card para ' + p.nombre + '. Aquí puedes verla y descargarla: ' + linkRegalo(p) + ' · Para agendar la clase: ' + linkPack(p) + ' · Vale hasta el ' + vence + '.') : '';
  // copia oculta a contacto@ (Isidora 22-12: ver que al comprador le llegó su gift card)
  return enviarCorreo(env, { to: p.correo, bcc: 'contacto@stormsurf.cl', wa, subject: 'Tu gift card Storm para ' + p.nombre + ' 🎁', html: cajaCorreo('¡Tu gift card está lista! 🎁', filas, 'La clase dura 1 hora y 30 minutos, con tabla, traje e instructor, en Playa de Matanzas. Se puede usar hasta el ' + esc(vence) + '.'),
    body: 'Tu gift card Storm\n\nPara: ' + p.nombre + '\nCódigo: ' + p.id + '\nClase particular para ' + p.personas + (p.personas === 1 ? ' persona' : ' personas') + '\nVálida hasta: ' + vence + '\n\nVer y descargar la gift card: ' + linkRegalo(p) + '\nAgendar la clase: ' + linkPack(p) + '\n\nEquipo Storm' });
}

// ---------- Bono a favor (Isidora 19-12) ----------
// Cuando un cliente ya pagó y al cambiar la clase sobra plata, esa plata le queda como bono para su próxima clase.
// Nace de dos formas: 'favor' (bajaron personas en una clase pagada: lo que sobra) o 'cancelada' (se canceló una clase pagada
// y lo pagado queda como bono en vez de devolverlo). Se usa al anotar su próxima clase: se descuenta del total.
// Plata: nunca se cuenta dos veces. 'favor' ya está contado en su clase (cuenta = 0). 'cancelada': la clase cancelada sale de
// Finanzas, así que lo pagado se cuenta en el bono (partes = cada pago con su forma y día, como un pack). La clase donde se usa
// el bono guarda solo lo que falta (total − bono), así que tampoco suma dos veces.
const BONO_MESES = 6;
async function bonoTabla(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS bonos (id TEXT PRIMARY KEY, creada TEXT NOT NULL, creada_ms INTEGER NOT NULL, nombre TEXT NOT NULL, telefono TEXT NOT NULL DEFAULT '', correo TEXT NOT NULL DEFAULT '', monto INTEGER NOT NULL DEFAULT 0, tipo TEXT NOT NULL DEFAULT 'favor', origen TEXT NOT NULL DEFAULT '', partes TEXT NOT NULL DEFAULT '[]', usos TEXT NOT NULL DEFAULT '[]', vence TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'activo', nota TEXT NOT NULL DEFAULT '')").run();
}
const jsonLista = v => { try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch (_) { return []; } };
async function bonosLista(db) {
  await bonoTabla(db);
  const bs = (await db.prepare("SELECT * FROM bonos WHERE estado = 'activo' ORDER BY creada_ms DESC").all()).results;
  const refs = [...new Set(bs.flatMap(b => jsonLista(b.usos).map(u => u.ref)).concat(bs.map(b => b.origen)).filter(Boolean))];
  const est = {}, info = {};
  for (let i = 0; i < refs.length; i += 50) {
    const parte = refs.slice(i, i + 50);
    (await db.prepare('SELECT ref, estado, fecha, hora FROM reservas WHERE ref IN (' + parte.map(() => '?').join(',') + ')').bind(...parte).all()).results.forEach(r => { est[r.ref] = r.estado; info[r.ref] = { fecha: r.fecha, hora: r.hora }; });
  }
  // Isidora (25-12): el bono también se usa en rentas (R-…) y en la tienda (V-…). Vale mientras la renta o la venta no se borre.
  const otros = refs.filter(x => /^[RV]-/.test(x));
  if (otros.length) {
    for (let i = 0; i < otros.length; i += 50) {
      const parte = otros.slice(i, i + 50), qs = parte.map(() => '?').join(',');
      (await db.prepare("SELECT id, estado, fecha, hora, 'renta' que FROM rentas WHERE id IN (" + qs + ") UNION ALL SELECT id, estado, fecha, hora, 'tienda' que FROM ventas WHERE id IN (" + qs + ')').bind(...parte, ...parte).all()).results
        .forEach(r => { est[r.id] = r.estado === 'activa' ? 'pagada' : 'borrada'; info[r.id] = { fecha: r.fecha, hora: r.hora, que: r.que }; });
    }
  }
  const hoy = ahoraChile().fecha;
  return bs.map(b => {
    const usos = jsonLista(b.usos).filter(u => ['pagada', 'pendiente', 'revisar'].includes(est[u.ref])).map(u => Object.assign({}, u, info[u.ref] || {}));
    const usado = usos.reduce((t, u) => t + (u.monto || 0), 0);
    return { id: b.id, creada: b.creada, nombre: b.nombre, telefono: b.telefono, correo: b.correo, monto: b.monto, tipo: b.tipo, origen: b.origen, origenClase: info[b.origen] || null,
      usos, usado, quedan: Math.max(0, b.monto - usado), vence: b.vence, vencido: !!b.vence && hoy > b.vence, nota: b.nota };
  });
}
/** Partes de plata de los bonos de clases canceladas (para Finanzas y el cierre de caja): [{ fecha, medio, monto, que }]. */
async function bonosPartes(db) {
  await bonoTabla(db);
  return (await db.prepare("SELECT id, nombre, partes FROM bonos WHERE estado = 'activo' AND tipo = 'cancelada'").all()).results
    .flatMap(b => jsonLista(b.partes).map(p => ({ fecha: p.fecha || '', medio: p.medio || '', monto: p.monto || 0, que: 'Bono a favor ' + (b.nombre || ''), id: b.id })));
}
const bonoId = ref => 'BN-' + String(ref || '').replace(/^ES-/, '');
/** Clase pagada que quedó con plata a favor (bajaron personas): su bono 'favor' se crea o se ajusta solo. */
async function bonoFavor(db, r, nombre, telefono, correo, monto) {
  await bonoTabla(db);
  const id = bonoId(r.ref), b = await db.prepare('SELECT * FROM bonos WHERE id = ?').bind(id).first();
  if (!b && monto > 0) { const t = ahoraChile();
    return db.prepare("INSERT INTO bonos (id, creada, creada_ms, nombre, telefono, correo, monto, tipo, origen, vence) VALUES (?, ?, ?, ?, ?, ?, ?, 'favor', ?, ?)").bind(id, t.fecha + ' ' + t.hora, Date.now(), nombre, telefono || '', correo || '', monto, r.ref, sumarMeses(t.fecha, BONO_MESES)).run(); }
  if (!b || b.tipo !== 'favor') return;
  const usado = (await bonosLista(db)).filter(x => x.id === id).reduce((t, x) => t + x.usado, 0);
  if (monto > 0 || usado > 0) await db.prepare("UPDATE bonos SET monto = ?, estado = 'activo', nombre = ? WHERE id = ?").bind(Math.max(monto, usado), nombre, id).run();
  else await db.prepare("UPDATE bonos SET estado = 'anulado' WHERE id = ?").bind(id).run(); // ya no sobra nada (volvieron a subir las personas)
}
/** Cancelar una clase pagada dejando lo pagado como bono. Devuelve el bono creado (o null si no había nada pagado). */
async function bonoDeCancelada(db, q, r) {
  await bonoTabla(db);
  if (!r || r.estado !== 'pagada' || ['Por pagar', 'Pack', 'Gift card'].includes(r.medio)) return null; // pack y gift card: la clase vuelve a su pack
  const sl = saldosDe(r), partes = partesPago(r).filter(p => p.monto > 0 && p.medio && p.medio !== 'Bono')
    .map(p => ({ monto: p.monto, medio: p.medio, fecha: p.k ? (sl[+p.k.slice(1)] || {}).pagado || diaCobro(r) : diaCobro(r) }));
  const pagado = partes.reduce((t, p) => t + p.monto, 0);
  if (!(pagado > 0)) return null;
  // Si esta clase ya tenía un bono 'favor' (bajaron personas), queda dentro del nuevo: lo pagado es todo uno.
  const fid = bonoId(r.ref), fav = (await bonosLista(db)).find(x => x.id === fid);
  const st = [];
  if (fav) st.push(db.prepare(fav.usado > 0 ? "UPDATE bonos SET monto = ? WHERE id = ?" : "UPDATE bonos SET estado = 'anulado', monto = ? WHERE id = ?").bind(fav.usado, fid));
  const t = ahoraChile(), id = 'BN-C' + String(r.ref || '').replace(/^ES-/, ''), monto = pagado - (fav ? fav.usado : 0);
  st.push(db.prepare("INSERT OR REPLACE INTO bonos (id, creada, creada_ms, nombre, telefono, correo, monto, tipo, origen, partes, vence, nota) VALUES (?, ?, ?, ?, ?, ?, ?, 'cancelada', ?, ?, ?, ?)")
    .bind(id, t.fecha + ' ' + t.hora, Date.now(), r.nombre, r.telefono || '', r.correo || '', monto, r.ref, JSON.stringify(partes), sumarMeses(t.fecha, BONO_MESES), 'Clase cancelada por ' + q.email));
  await db.batch(st);
  return { id, monto };
}
/** Usar un bono en una clase nueva: descuenta del total lo que alcance. Devuelve { total, usado }. */
/** El bono a favor que se quiere usar (activo, con saldo y sin vencer). */
async function bonoUsable(db, id, siQueda) {
  const b = (await bonosLista(db)).find(x => x.id === String(id || ''));
  if (!b) throw err('No encontramos ese bono.');
  if (b.vencido) throw err('Ese bono venció el ' + fechaLarga(b.vence) + '.');
  if (!(b.quedan > 0)) { if (siQueda) return null; throw err('A ese bono ya no le queda saldo.'); }
  return b;
}
async function usarBono(db, id, ref, total) {
  const b = (await bonosLista(db)).find(x => x.id === String(id || ''));
  if (!b) throw err('No encontramos ese bono.');
  if (b.vencido) throw err('Ese bono venció el ' + fechaLarga(b.vence) + '.');
  const usado = Math.min(b.quedan, Math.max(0, total || 0));
  if (!(usado > 0)) return { total, usado: 0 };
  const row = await db.prepare('SELECT usos FROM bonos WHERE id = ?').bind(b.id).first();
  await db.prepare('UPDATE bonos SET usos = ? WHERE id = ?').bind(JSON.stringify(jsonLista(row.usos).concat([{ ref, monto: usado }])), b.id).run();
  return { total: total - usado, usado };
}
/** Cambiar hasta cuándo vale un bono, o anularlo (por ejemplo, si se le devolvió la plata). */
async function bonoAccion(env, q, d) {
  const db = env.DB; await bonoTabla(db);
  const b = await db.prepare('SELECT * FROM bonos WHERE id = ?').bind(String(d.id || '')).first();
  if (!b || b.estado !== 'activo') throw err('No encontramos ese bono.');
  if (d.anular) { await db.prepare("UPDATE bonos SET estado = 'anulado', nota = TRIM(nota || ' · anulado por ' || ?) WHERE id = ?").bind(q.email, b.id).run(); await anotar(db, q, 'bono ' + b.id + ' anulado'); }
  else if (d.vence) { const v = String(d.vence); if (!esFecha(v)) throw err('Elige la fecha.'); await db.prepare('UPDATE bonos SET vence = ? WHERE id = ?').bind(v, b.id).run(); await anotar(db, q, 'bono ' + b.id + ' vence ' + v); }
  return panel(env, q);
}

// ---------- Rentas y Notas (Isidora 22-11): para la recepcionista y los administradores ----------
// Rentas: qué se arrendó (tablas / trajes), medio día o día completo, y si ya volvió. El cobro sigue pasando por Tuu
// (Finanzas ya suma las ventas "Renta …" de Tuu), así que aquí no se suma plata: es el control de lo que está afuera.
// Notas: avisos para el equipo (se marcan como listos) e información fija que hay que saber.
const RENTA_PAGOS = ['POS', 'Efectivo', 'Transferencia', 'Falta pagar', 'Link de pago'];
// Día en que se pagó la renta (las anteriores al 30-11 no lo tienen: cuenta el día que salió).
const RENTA_FP = "COALESCE(NULLIF(pagado, ''), fecha)";
// Isidora (30-11): igual con las clases. reservas.cobrada = día en que se cobró la clase cuando se pagó después de anotarla
// (ej: 'Por pagar' o link de pago que al final pagó en la máquina junto con otra clase). Vacío: cuenta el día en que se anotó.
let COBRADA_OK = false;
async function colCobrada(db) { if (COBRADA_OK) return; try { await db.prepare("ALTER TABLE reservas ADD COLUMN cobrada TEXT NOT NULL DEFAULT ''").run(); } catch (_) {} COBRADA_OK = true; }
const CLASE_FP = "COALESCE(NULLIF(cobrada, ''), substr(creada, 1, 10))";
const diaCobro = r => r.cobrada || String(r.creada || '').slice(0, 10);
async function rnTablas(db) {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS rentas (id TEXT PRIMARY KEY, creada_ms INTEGER NOT NULL, fecha TEXT NOT NULL, hora TEXT NOT NULL, nombre TEXT NOT NULL, telefono TEXT NOT NULL DEFAULT '', tablas INTEGER NOT NULL DEFAULT 0, trajes INTEGER NOT NULL DEFAULT 0, tiempo TEXT NOT NULL DEFAULT 'medio', pago TEXT NOT NULL DEFAULT '', nota TEXT NOT NULL DEFAULT '', por TEXT NOT NULL DEFAULT '', devuelta_ms INTEGER NOT NULL DEFAULT 0, devuelta_hora TEXT NOT NULL DEFAULT '', devuelta_por TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'activa')"),
    db.prepare("CREATE TABLE IF NOT EXISTS ventas (id TEXT PRIMARY KEY, creada_ms INTEGER NOT NULL, fecha TEXT NOT NULL, hora TEXT NOT NULL, detalle TEXT NOT NULL, area TEXT NOT NULL DEFAULT 'tienda', monto INTEGER NOT NULL DEFAULT 0, pago TEXT NOT NULL DEFAULT '', por TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'activa')"),
    db.prepare("CREATE TABLE IF NOT EXISTS productos (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, precio INTEGER NOT NULL DEFAULT 0, orden INTEGER NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1)"),
    db.prepare("CREATE TABLE IF NOT EXISTS notas (id TEXT PRIMARY KEY, creada_ms INTEGER NOT NULL, por TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL DEFAULT 'aviso', texto TEXT NOT NULL, importante INTEGER NOT NULL DEFAULT 0, lista_ms INTEGER NOT NULL DEFAULT 0, lista_por TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'activa')")
  ]);
  // Isidora (23-11): la renta guarda cuánto pagó (Finanzas suma desde el Panel, no desde Tuu).
  try { await db.prepare('ALTER TABLE rentas ADD COLUMN monto INTEGER NOT NULL DEFAULT 0').run(); } catch (_) {}
  try { await db.prepare('ALTER TABLE rentas ADD COLUMN fibras INTEGER NOT NULL DEFAULT 0').run(); } catch (_) {} // Isidora (23-11): tabla soft (tablas) y tabla de fibra (fibras)
  try { await db.prepare('ALTER TABLE rentas ADD COLUMN bodys INTEGER NOT NULL DEFAULT 0').run(); } catch (_) {} // Isidora (1-1-2027): bodyboard
  try { await db.prepare('ALTER TABLE rentas ADD COLUMN dias INTEGER NOT NULL DEFAULT 1').run(); } catch (_) {} // Isidora (25-11): día completo por varios días (1 tabla × 3 días)
  try { await db.prepare('ALTER TABLE rentas ADD COLUMN aparte INTEGER NOT NULL DEFAULT 0').run(); } catch (_) {} // Isidora (30-11): lo ya pagado en ventas propias al editar la renta
  try { await db.prepare("ALTER TABLE rentas ADD COLUMN pagado TEXT NOT NULL DEFAULT ''").run(); } catch (_) {} // Isidora (30-11): día en que se pagó (una renta 'Falta pagar' cuenta el día que paga, no el día que salió)
  // Isidora (6-12): hoja de renta firmada con el dedo en la app (Isidora 7-12; antes casilla "Acepto"), en recepción o con un link en el celular del cliente.
  try { await db.prepare('ALTER TABLE rentas ADD COLUMN firmada_ms INTEGER NOT NULL DEFAULT 0').run(); } catch (_) {}
  await db.prepare("CREATE TABLE IF NOT EXISTS rentas_hojas (id TEXT PRIMARY KEY, firmada_ms INTEGER NOT NULL, documento TEXT NOT NULL DEFAULT '', telefono TEXT NOT NULL DEFAULT '', equipo TEXT NOT NULL DEFAULT '', carnet INTEGER NOT NULL DEFAULT 0, texto TEXT NOT NULL DEFAULT '{}', firma TEXT NOT NULL, por TEXT NOT NULL DEFAULT '')").run();
  // Isidora (3-12): cada aviso va a "recepcionistas" (lo ve todo el equipo) o "isidora" (solo los administradores y quien lo escribió).
  try { await db.prepare("ALTER TABLE notas ADD COLUMN para TEXT NOT NULL DEFAULT 'equipo'").run(); } catch (_) {}
  try { await db.prepare("ALTER TABLE notas ADD COLUMN por_email TEXT NOT NULL DEFAULT ''").run(); } catch (_) {}
  // Isidora (17-12): responder a un aviso sin hacer una nota nueva. Lista de { ms, por, email, texto }.
  try { await db.prepare("ALTER TABLE notas ADD COLUMN respuestas TEXT NOT NULL DEFAULT '[]'").run(); } catch (_) {}
  const n = await db.prepare('SELECT COUNT(*) n FROM productos').first();
  if (!n.n) await db.batch(PRODUCTOS_BASE.map((x, i) => db.prepare('INSERT INTO productos (id, nombre, precio, orden) VALUES (?, ?, ?, ?)').bind('P' + (i + 1), x[0], x[1], i)));
}
// Productos de la tienda (los que se vendían en Tuu). Isidora los cambia en el Panel (Rentas y tienda > Editar productos).
const PRODUCTOS_BASE = [['Cera', 4000], ['Solarez Azul', 17000], ['Surfmud 125gr', 22000]];
/** Clave del link de la hoja de renta (no se puede adivinar ni sirve para otra renta). */
async function hojaClave(env, id) { return (await firmar(env.CLAVE_WEB || 'storm', 'hoja-renta', id)).slice(0, 24); }
/** Guarda la hoja aceptada: RUT o pasaporte, teléfono, equipo, carnet y una copia del texto y precios aceptados. */
async function guardarHoja(env, x, d, por) {
  const db = env.DB, documento = String(d.documento || '').trim().slice(0, 40);
  if (documento.replace(/[^0-9a-z]/gi, '').length < 5) throw err('Escribe tu RUT o pasaporte.');
  const firma = String(d.trazo || ''); // 'firma' es la de la sesión; la del cliente llega como 'trazo' (Isidora 7-12: firma con el dedo)
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(firma) || firma.length < 400) throw err('Falta la firma.');
  if (firma.length > 400000) throw err('La firma quedó muy pesada. Bórrala y firma de nuevo.');
  const equipo = (Array.isArray(d.equipo) ? d.equipo : []).map(e => String(e).trim().slice(0, 60)).filter(Boolean).slice(0, 12).join(' · ');
  if (!equipo) throw err('Falta el equipo que recibe.');
  const telefono = String(d.telefono || x.telefono || '').trim().slice(0, 30), ms = Date.now();
  await db.batch([
    db.prepare("INSERT OR REPLACE INTO rentas_hojas (id, firmada_ms, documento, telefono, equipo, carnet, texto, firma, por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(x.id, ms, documento, telefono, equipo, d.carnet ? 1 : 0, JSON.stringify(HOJA_RENTA), firma, por),
    db.prepare("UPDATE rentas SET firmada_ms = ?, telefono = CASE WHEN telefono = '' THEN ? ELSE telefono END WHERE id = ?").bind(ms, telefono, x.id)
  ]);
  await guardarRut(db, x.nombre, telefono, documento, 'renta');
}
/** Página /renta/ (sin sesión): el cliente ve su hoja y la acepta con el link que le mandó la recepción. */
async function hojaPublica(env, d, aceptar) {
  const db = env.DB; await rnTablas(db);
  const id = String(d.r || ''), x = id && await db.prepare("SELECT * FROM rentas WHERE id = ? AND estado = 'activa'").bind(id).first();
  if (!x || String(d.k || '') !== await hojaClave(env, x.id)) throw err('Este link no es válido. Pídele uno nuevo a la recepción de Storm.');
  if (aceptar && !x.firmada_ms) await guardarHoja(env, x, d, 'Link');
  const y = aceptar ? await db.prepare('SELECT * FROM rentas WHERE id = ?').bind(id).first() : x;
  const h = y.firmada_ms ? await db.prepare('SELECT * FROM rentas_hojas WHERE id = ?').bind(id).first() : null;
  let texto = HOJA_RENTA; if (h) try { texto = JSON.parse(h.texto); } catch (_) {}
  return { ok: true, hoja: HOJA_RENTA, renta: { rut: h ? '' : rutDe(await rutsGuardados(db), y.nombre, y.telefono), nombre: y.nombre, fecha: y.fecha, hora: y.hora, telefono: y.telefono, tablas: y.tablas, fibras: y.fibras || 0, bodys: y.bodys || 0, trajes: y.trajes, tiempo: y.tiempo, dias: y.dias || 1 },
    aceptada: h ? { firmada: ahoraChile(h.firmada_ms), documento: h.documento, telefono: h.telefono, equipo: h.equipo, carnet: !!h.carnet, texto, firma: h.firma || '', por: h.por } : null };
}
// Hoja de renta (Isidora 6-12, igual que "Hoja de renta - Storm.pdf"): lo que el cliente acepta al firmar. Se guarda una copia con cada firma.
const HOJA_RENTA = {
  declaro: ['Ya he surfeado antes.', 'Me explicaron la zona: si viene un bote me muevo hacia el sur, y al norte, en el ex muelle, hay fierros que no se ven.', 'Recibo el equipo en buen estado y lo devuelvo igual, a la hora acordada.', 'Soy responsable del equipo mientras lo tenga. Si se daña o se pierde, pago según esta tabla.'],
  danos: [['Quilla quebrada o perdida (cada una)', 20000], ['Reparación pequeña', 30000], ['Reparación grande', 80000], ['Tapón o riel de quilla', 50000], ['Traje perdido', 150000]],
  nueva: [['Tabla soft', 230000], ['Tabla de fibra 6 pies', 250000], ['Tabla de fibra 7 pies', 300000], ['Longboard', 800000]]
};
const FIBRAS_HOJA = ['Fibra 6 pies', 'Fibra 7 pies', 'Longboard'];
// Precio de renta por tabla o traje (se puede cambiar al anotar).
// Isidora (23-11): tabla soft y traje $10.000 medio día / $20.000 día completo; tabla de fibra $20.000 medio día / $40.000 día completo.
// Isidora (1-1-2027): bodyboard $5.000 la sesión (medio día) / $10.000 el día.
const PRECIO_RENTA = { tablas: { medio: 10000, dia: 20000 }, fibras: { medio: 20000, dia: 40000 }, bodys: { medio: 5000, dia: 10000 }, trajes: { medio: 10000, dia: 20000 } };
// Stock de equipo (Isidora 1-1-2027): lo que tiene Storm, por medida o talla. Se cuenta cada semana en Tienda > Tablas > Revisar inventario.
// Las tablas afuera salen solas: rentas que no han vuelto + una por persona en las clases que están en el agua + niños del Verano con tabla.
const INVENTARIO_BASE = {
  tablas: [["9'", 8], ["8'", 10], ["7'", 4], ["6'", 3]],
  fibras: [["7'", 2], ["6'", 2], ['Extra', 3]],
  trajes: [['3XL', 1], ['2XL', 2], ['XL', 6], ['L', 4], ['M', 10], ['S', 8], ['XS', 2], ['16', 1], ['14', 5], ['12', 6], ['10', 4], ['8', 4], ['4', 1]],
  body: 2, leash: 16, revisado: '2027-01-01', revisadoPor: 'Isidora'
};
const EQUIPOS = ['tablas', 'fibras', 'trajes'];
/** Isidora (1-1-2027): no se renta más de lo que Storm tiene. Revisa contra el inventario menos las otras rentas que no han vuelto
 *  (la app además descuenta las clases en el agua). sinId: la renta que se está editando. */
async function hayEquipo(db, c, sinId) {
  const inv = await inventario(db), tot = { tablas: 0, fibras: 0, trajes: 0, bodys: Number(inv.body) || 0 };
  EQUIPOS.forEach(k => { tot[k] = inv[k].reduce((t, x) => t + (Number(x[1]) || 0), 0); });
  const af = await db.prepare("SELECT COALESCE(SUM(tablas),0) tablas, COALESCE(SUM(fibras),0) fibras, COALESCE(SUM(bodys),0) bodys, COALESCE(SUM(trajes),0) trajes FROM rentas WHERE estado = 'activa' AND devuelta_ms = 0 AND id != ?").bind(sinId || '').first();
  const nom = { tablas: ['tabla soft', 'tablas soft'], fibras: ['tabla de fibra', 'tablas de fibra'], bodys: ['bodyboard', 'bodyboards'], trajes: ['traje', 'trajes'] };
  for (const k of ['tablas', 'fibras', 'bodys', 'trajes']) { const q = Math.max(0, tot[k] - (Number(af[k]) || 0));
    if ((c[k] || 0) > q) throw err(q ? 'Solo queda' + (q === 1 ? ' 1 ' + nom[k][0] : 'n ' + q + ' ' + nom[k][1]) + ' adentro.' : 'No quedan ' + nom[k][1] + ' adentro.'); }
}
async function inventario(db) {
  const v = await db.prepare("SELECT valor FROM ajustes WHERE clave = 'inventario'").first();
  try { const x = JSON.parse(v.valor); if (x && EQUIPOS.every(k => Array.isArray(x[k]))) return x; } catch (_) {}
  return JSON.parse(JSON.stringify(INVENTARIO_BASE));
}
function limpiarInventario(d) {
  const n = v => Math.max(0, Math.min(500, Math.floor(Number(v) || 0)));
  const o = { body: n(d && d.body), leash: n(d && d.leash) };
  EQUIPOS.forEach(k => { const vistos = new Set(); o[k] = (Array.isArray(d && d[k]) ? d[k] : []).slice(0, 30).filter(Array.isArray)
    .map(([m, c]) => [String(m || '').trim().slice(0, 12), n(c)]).filter(([m]) => m && !vistos.has(m.toLowerCase()) && vistos.add(m.toLowerCase())); });
  if (!EQUIPOS.some(k => o[k].length)) throw err('El inventario quedó vacío.');
  return o;
}
const VENTA_PAGOS = ['POS', 'Efectivo', 'Transferencia'];
// Día suelto de la Academia Anual (Isidora 7-12), mismos valores que la clase extra.
const ANUAL_DIA = { surf: 25000, skate: 17000 };
/** Anota un Ingreso de la Academia Anual en Finanzas (hoja Movimientos de la planilla Anual), firmado como el primer administrador.
 *  Si la planilla no responde, la venta igual queda en la caja y la app avisa que se anote a mano. */
async function anualIngreso(env, detalle, monto, idem) { return finMovimiento(env, 'ingreso', 'Anual', detalle, monto, 'anual-' + idem); }
/** Anota un movimiento (ingreso o gasto) en Plata (hoja Movimientos de la planilla Anual), firmado como el primer administrador. */
async function finMovimiento(env, tipo, area, detalle, monto, idem) {
  try {
    const a = await ajustes(env.DB), email = norm((a.admins || [])[0] || ''); if (!email || !env.CLAVE_WEB) return false;
    const ts = String(Math.floor(Date.now() / 1000)), firma = await firmar(env.CLAVE_WEB, email, ts);
    const ac = new AbortController(), tt = setTimeout(() => ac.abort(), 25000);
    try {
      const r = await fetch(env.ANUAL_API || ANUAL_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ac.signal,
        body: JSON.stringify({ accion: 'movimiento', email, ts, firma, tipo, area, detalle, monto, idem }) });
      const j = await r.json().catch(() => null); return !!(j && j.ok !== false);
    } finally { clearTimeout(tt); }
  } catch (x) { console.error('finMovimiento', x); return false; }
}
// Isidora (23-11): desde este día cada renta y venta de tienda se anota en el Panel al cobrar. Tuu ya no se clasifica: solo control del día y comisión.
const PANEL_DESDE = '2026-11-24';
/** Nombre corto para mostrar quién anotó algo. */
async function quienNombre(env, email) {
  const e = norm(email), a = await ajustes(env.DB);
  const ins = (await instructores(env.DB)).find(i => norm(i.correo) === e);
  if (ins) return ins.nombre;
  if ((a.recepcion || []).map(norm).includes(e)) return 'Recepción';
  if (/isidora|contacto@stormsurf/.test(e)) return 'Isidora';
  const l = e.split('@')[0].replace(/[._\d-]+/g, ' ').trim();
  return l ? l[0].toUpperCase() + l.slice(1) : 'Storm';
}
const nuevoId = (p, t) => p + '-' + t.fecha.slice(2).replace(/-/g, '') + '-' + Math.floor(Math.random() * 900000 + 100000);
async function rentasLista(env) {
  const db = env.DB, desde = Date.now() - 35 * 86400000;
  const r = (await db.prepare("SELECT * FROM rentas WHERE estado = 'activa' AND (devuelta_ms = 0 OR devuelta_ms > ?) ORDER BY creada_ms DESC LIMIT 300").bind(desde).all()).results;
  const ruts = r.some(x => !x.firmada_ms) ? await rutsGuardados(db) : [];
  return r.map(x => ({ ...(x.firmada_ms ? {} : { rut: rutDe(ruts, x.nombre, x.telefono) }), id: x.id, fecha: x.fecha, hora: x.hora, nombre: x.nombre, telefono: x.telefono, tablas: x.tablas, fibras: x.fibras || 0, bodys: x.bodys || 0, trajes: x.trajes, tiempo: x.tiempo, dias: x.tiempo === 'dia' ? x.dias || 1 : 1, pago: x.pago, monto: x.monto || 0, aparte: x.aparte || 0, nota: x.nota, por: x.por,
    devuelta: !!x.devuelta_ms, devueltaHora: x.devuelta_hora, devueltaPor: x.devuelta_por, firmada: !!x.firmada_ms }));
}
/** Anota una renta nueva (desde Nueva renta o desde el carro de Cobrar). Devuelve su id. */
async function crearRenta(env, q, d, yo) {
  const db = env.DB, t = ahoraChile();
  const nombre = nombrePropio(d.nombre); if (nombre.length < 2) throw err('Escribe el nombre de quien arrienda.');
  const n20 = v => Math.max(0, Math.min(20, Math.floor(Number(v) || 0))), tablas = n20(d.tablas), fibras = n20(d.fibras), bodys = n20(d.bodys), trajes = n20(d.trajes);
  if (!tablas && !fibras && !bodys && !trajes) throw err('Elige tabla soft, tabla de fibra, bodyboard o traje.');
  await hayEquipo(db, { tablas, fibras, bodys, trajes }, '');
  const tiempo = d.tiempo === 'dia' ? 'dia' : d.tiempo === 'medio' ? 'medio' : ''; if (!tiempo) throw err('Elige medio día o día completo.');
  const dias = tiempo === 'dia' ? Math.max(1, Math.min(14, Math.floor(Number(d.dias) || 1))) : 1;
  const hora = normHora(d.hora) || t.hora;
  let monto = d.monto != null && d.monto !== '' ? Math.max(0, Math.round(Number(String(d.monto).replace(/\D/g, '')) || 0)) : dias * (tablas * PRECIO_RENTA.tablas[tiempo] + fibras * PRECIO_RENTA.fibras[tiempo] + bodys * PRECIO_RENTA.bodys[tiempo] + trajes * PRECIO_RENTA.trajes[tiempo]);
  // Isidora (25-12): el bono a favor del cliente también paga rentas. La renta guarda solo lo que se cobra (el bono ya se contó cuando se pagó).
  const bono = d.bono ? await bonoUsable(db, d.bono, true) : null, conBono = bono ? Math.min(bono.quedan, monto) : 0;
  monto -= conBono;
  const pago = bono && conBono && !monto ? 'Bono' : RENTA_PAGOS.includes(d.pago) || (bono && d.pago === 'Bono') ? d.pago : ''; if (!pago) throw err(bono ? 'Elige cómo paga lo que falta.' : 'Elige cómo pagó.');
  if (pago === 'Link de pago' && !monto) throw err('Escribe cuánto se cobra.');
  const id = nuevoId('R', t);
  const telefono = String(d.telefono || '').trim().slice(0, 30), nota = [String(d.nota || '').trim(), conBono ? 'Bono a favor ' + clp(conBono) : ''].filter(Boolean).join(' · ').slice(0, 300);
  await db.prepare('INSERT INTO rentas (id, creada_ms, fecha, hora, nombre, telefono, tablas, fibras, bodys, trajes, tiempo, dias, pago, nota, por, monto, pagado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, Date.now(), t.fecha, hora, nombre, telefono, tablas, fibras, bodys, trajes, tiempo, dias, pago, nota, yo, monto, VENTA_PAGOS.includes(pago) || pago === 'Bono' ? t.fecha : '').run();
  if (conBono) await usarBono(db, bono.id, id, conBono);
  await guardarCliente(db, nombre, telefono, 'renta', t.fecha);
  await anotar(db, q, 'renta ' + nombre + ' ' + tablas + 'S ' + fibras + 'F ' + bodys + 'B ' + trajes + 'J ' + tiempo + (dias > 1 ? ' ' + dias + 'd' : ''));
  return id;
}
/** Rentas armadas en el carro (todavía sin guardar): se revisan todas antes de guardar ninguna. */
const rentasCarro = d => (Array.isArray(d.nuevasRentas) ? d.nuevasRentas : []).slice(0, 10);
async function guardarRentasCarro(env, q, d, pago, yo, bono) {
  const L = rentasCarro(d); if (!L.length) return [];
  for (const r of L) { if (nombrePropio(r.nombre).length < 2) throw err('Falta el nombre en la renta nueva.'); if (!(Number(r.tablas) || Number(r.fibras) || Number(r.bodys) || Number(r.trajes)) || !['medio', 'dia'].includes(r.tiempo)) throw err('Revisa la renta nueva: qué se lleva y cuánto tiempo.'); }
  const n20 = v => Math.max(0, Math.min(20, Math.floor(Number(v) || 0))), suma = k => L.reduce((t, r) => t + n20(r[k]), 0);
  await hayEquipo(env.DB, { tablas: suma('tablas'), fibras: suma('fibras'), bodys: suma('bodys'), trajes: suma('trajes') }, ''); // todas juntas caben
  const ids = []; for (const r of L) ids.push(await crearRenta(env, q, Object.assign({}, r, { pago, bono: bono ? bono.id : '' }), yo));
  return ids;
}
/** Isidora (30-11): editar una renta que está afuera: qué se lleva, tiempo y días, nombre, WhatsApp, nota, total y cómo paga.
 *  rentas.monto es lo que se cobra (o cobró) con la renta; rentas.aparte es lo ya pagado en ventas propias (id R-…-V…) cuando el total
 *  subió después de pagar. Total de la renta = monto + aparte. Si ya pagó y el total sube, la diferencia se paga ahora (POS, efectivo,
 *  transferencia: queda como venta de renta de hoy) o al volver (lo ya pagado queda como venta del día en que se pagó y la renta debe solo la diferencia). */
async function editarRenta(env, x, d, t, yo) {
  const db = env.DB;
  if (x.devuelta_ms) throw err('Esta renta ya volvió.');
  if (x.pago === 'Link de pago') throw err('Esta renta está en un link de pago. Anula el link primero.');
  const nombre = nombrePropio(d.nombre); if (nombre.length < 2) throw err('Escribe el nombre de quien arrienda.');
  const n20 = v => Math.max(0, Math.min(20, Math.floor(Number(v) || 0))), tablas = n20(d.tablas), fibras = n20(d.fibras), bodys = n20(d.bodys), trajes = n20(d.trajes);
  if (!tablas && !fibras && !bodys && !trajes) throw err('Elige tabla soft, tabla de fibra, bodyboard o traje.');
  if (tablas > x.tablas || fibras > (x.fibras || 0) || bodys > (x.bodys || 0) || trajes > x.trajes) await hayEquipo(db, { tablas, fibras, bodys, trajes }, x.id);
  const tiempo = d.tiempo === 'dia' ? 'dia' : d.tiempo === 'medio' ? 'medio' : ''; if (!tiempo) throw err('Elige medio día o día completo.');
  const dias = tiempo === 'dia' ? Math.max(1, Math.min(14, Math.floor(Number(d.dias) || 1))) : 1;
  const total = d.monto != null && d.monto !== '' ? Math.max(0, Math.round(Number(String(d.monto).replace(/\D/g, '')) || 0)) : dias * (tablas * PRECIO_RENTA.tablas[tiempo] + fibras * PRECIO_RENTA.fibras[tiempo] + bodys * PRECIO_RENTA.bodys[tiempo] + trajes * PRECIO_RENTA.trajes[tiempo]);
  const telefono = String(d.telefono || '').trim().slice(0, 30), nota = String(d.nota || '').trim().slice(0, 300);
  let aparte = x.aparte || 0, monto = Math.max(0, total - aparte), pago = x.pago;
  const st = [], venta = (fecha, hora, detalle, m, p, por) => st.push(db.prepare("INSERT INTO ventas (id, creada_ms, fecha, hora, detalle, area, monto, pago, por) VALUES (?, ?, ?, ?, ?, 'renta', ?, ?, ?)")
    .bind(x.id + '-V' + Math.floor(Math.random() * 900000 + 100000), Date.now(), fecha, hora, detalle, m, p, por));
  if (pago === 'Falta pagar') pago = VENTA_PAGOS.includes(d.pago) ? d.pago : 'Falta pagar';
  else if (total > x.monto + aparte) { // ya pagó y ahora es más
    const dif = total - x.monto - aparte;
    if (VENTA_PAGOS.includes(d.pago)) { venta(t.fecha, t.hora, 'Renta · ' + nombre + ' · diferencia', dif, d.pago, yo); aparte += dif; monto = x.monto; }
    else if (d.pago === 'Falta pagar') { if (x.monto > 0) venta(x.pagado || x.fecha, x.hora, 'Renta · ' + nombre + ' · lo ya pagado', x.monto, x.pago, x.por || yo); aparte += x.monto; monto = dif; pago = 'Falta pagar'; }
    else throw err('¿Cómo paga la diferencia?');
  }
  // Día de pago: si debía y ahora paga, es hoy; si vuelve a deber, ninguno; si no, el que tenía.
  const pagado = pago === 'Falta pagar' ? '' : x.pago === 'Falta pagar' ? t.fecha : (x.pagado || x.fecha);
  st.unshift(db.prepare('UPDATE rentas SET nombre = ?, telefono = ?, tablas = ?, fibras = ?, bodys = ?, trajes = ?, tiempo = ?, dias = ?, nota = ?, monto = ?, aparte = ?, pago = ?, pagado = ? WHERE id = ?')
    .bind(nombre, telefono, tablas, fibras, bodys, trajes, tiempo, dias, nota, monto, aparte, pago, pagado, x.id));
  await db.batch(st);
  if (x.pago === 'Falta pagar' && pago !== 'Falta pagar') { // pagó al editar: el link que la tenía ya no se cobra
    await linkTabla(db); for (const L of (await db.prepare("SELECT * FROM links WHERE estado = 'pendiente'").all()).results) if (partesDe(L).some(y => y.id === x.id)) await db.prepare("UPDATE links SET estado = 'anulada' WHERE ref = ?").bind(L.ref).run();
  }
  if (nombre !== x.nombre || telefono !== x.telefono) await guardarCliente(db, nombre, telefono, 'renta', x.fecha);
}
async function rentasAccion(env, q, d) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción y los administradores ven las rentas.');
  const db = env.DB; await rnTablas(db);
  const t = ahoraChile(), op = d.op || 'ver', yo = op === 'ver' ? '' : await quienNombre(env, q.email);
  let nuevo = '';
  if (op === 'hoja') { // ver la hoja firmada de una renta
    const h = await db.prepare('SELECT * FROM rentas_hojas WHERE id = ?').bind(String(d.id || '')).first();
    if (!h) throw err('Esta renta no tiene la hoja firmada.');
    let texto = {}; try { texto = JSON.parse(h.texto); } catch (_) {}
    return { ok: true, hoja: { id: h.id, firmada: ahoraChile(h.firmada_ms), documento: h.documento, telefono: h.telefono, equipo: h.equipo, carnet: !!h.carnet, texto, firma: h.firma || '', por: h.por } };
  }
  if (op === 'linkhoja') { // link para que el cliente acepte la hoja en su propio celular
    const x = await db.prepare("SELECT id FROM rentas WHERE id = ? AND estado = 'activa'").bind(String(d.id || '')).first();
    if (!x) throw err('No encontramos esa renta.');
    return { ok: true, link: PAGINA.replace(/reservar\/$/, '') + 'renta/?r=' + encodeURIComponent(x.id) + '&k=' + await hojaClave(env, x.id) };
  }
  if (op === 'inventario') { // Isidora (1-1): cada semana la recepción o Isidora cuentan el equipo y lo dejan al día
    const inv = Object.assign(limpiarInventario(d.inventario), { revisado: t.fecha, revisadoPor: yo });
    await db.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('inventario', ?)").bind(JSON.stringify(inv)).run();
    await anotar(db, q, 'inventario');
  } else if (op === 'nueva') {
    if (d.pago === 'Link de pago') throw err('Las rentas se cobran con POS, efectivo o transferencia.');
    nuevo = await crearRenta(env, q, d, yo);
  } else if (op !== 'ver') {
    const x = await db.prepare('SELECT * FROM rentas WHERE id = ?').bind(String(d.id || '')).first();
    if (!x) throw err('No encontramos esa renta.');
    if (op === 'devuelta') await db.prepare('UPDATE rentas SET devuelta_ms = ?, devuelta_hora = ?, devuelta_por = ? WHERE id = ?').bind(Date.now(), t.fecha === x.fecha ? t.hora : t.fecha.slice(8) + '/' + t.fecha.slice(5, 7) + ' ' + t.hora, yo, x.id).run();
    else if (op === 'deshacer') await db.prepare("UPDATE rentas SET devuelta_ms = 0, devuelta_hora = '', devuelta_por = '' WHERE id = ?").bind(x.id).run();
    else if (op === 'pago') { const p = RENTA_PAGOS.includes(d.pago) && !['Falta pagar', 'Link de pago'].includes(d.pago) ? d.pago : ''; if (!p) throw err('¿Cómo pagó?'); await db.prepare('UPDATE rentas SET pago = ?, pagado = ? WHERE id = ?').bind(p, ['Falta pagar', 'Link de pago'].includes(x.pago) ? t.fecha : (x.pagado || x.fecha), x.id).run();
      // pagó de otra forma: el link que la tenía ya no se cobra
      await linkTabla(db); for (const L of (await db.prepare("SELECT * FROM links WHERE estado = 'pendiente'").all()).results) if (partesDe(L).some(y => y.id === x.id)) await db.prepare("UPDATE links SET estado = 'anulada' WHERE ref = ?").bind(L.ref).run(); }
    else if (op === 'borrar') await db.batch([db.prepare("UPDATE rentas SET estado = 'borrada' WHERE id = ?").bind(x.id), db.prepare("UPDATE ventas SET estado = 'borrada' WHERE id LIKE ?").bind(x.id + '-V%')]);
    else if (op === 'editar') await editarRenta(env, x, d, t, yo);
    else if (op === 'firmar') await guardarHoja(env, x, d, yo);
    else if (op === 'papel') { // Isidora (6-12): si no hay internet o prefiere papel, la hoja se firma impresa y aquí solo se marca
      const ms = Date.now();
      await db.batch([
        db.prepare("INSERT OR REPLACE INTO rentas_hojas (id, firmada_ms, documento, telefono, equipo, carnet, texto, firma, por) VALUES (?, ?, '', ?, '', 0, ?, '', ?)").bind(x.id, ms, x.telefono || '', JSON.stringify({ papel: true }), yo),
        db.prepare('UPDATE rentas SET firmada_ms = ? WHERE id = ?').bind(ms, x.id)
      ]);
    }
    else throw err('Acción desconocida');
    await anotar(db, q, 'renta ' + x.id + ' ' + op);
  }
  const o = Object.assign({ ok: true, hoy: t.fecha, rentas: await rentasLista(env), nuevo, hoja: HOJA_RENTA }, await tiendaLista(env, q));
  if (op === 'ver' || op === 'nueva') o.clientes = await clientesLista(env); // para buscar a quien arrienda
  return o;
}
async function tiendaLista(env, q) {
  const db = env.DB, desde = ahoraChile(Date.now() - 30 * 86400000).fecha;
  const ventas = (await db.prepare("SELECT * FROM ventas WHERE estado = 'activa' AND fecha >= ? ORDER BY creada_ms DESC LIMIT 500").bind(desde).all()).results
    .map(x => ({ id: x.id, fecha: x.fecha, hora: x.hora, detalle: x.detalle, area: x.area, monto: x.monto, pago: x.pago, por: x.por }));
  const productos = (await db.prepare('SELECT * FROM productos WHERE activo = 1 ORDER BY orden, nombre').all()).results.map(x => ({ id: x.id, nombre: x.nombre, precio: x.precio }));
  // Bonos a favor con saldo (Isidora 25-12): se usan también en rentas y tienda
  const bonos = (await bonosLista(db)).filter(b => b.quedan > 0 && !b.vencido).map(b => ({ id: b.id, nombre: b.nombre, telefono: b.telefono, quedan: b.quedan, vence: b.vence }));
  return { ventas, productos, precios: PRECIO_RENTA, inventario: await inventario(db), admin: q.rol === 'admin', isidora: q.rol === 'admin' && await esIsidora(env, q), links: await linksLista(db), verano: await veranoLista(db), bonos };
}
/** Venta de tienda o cobro por daño, anotada al cobrar. Productos: solo administradores los cambian. */
async function tiendaAccion(env, q, d) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción y los administradores anotan ventas.');
  const db = env.DB; await rnTablas(db);
  const t = ahoraChile(), op = d.op || 'ver', num = v => Math.max(0, Math.round(Number(String(v == null ? '' : v).replace(/\D/g, '')) || 0));
  let nuevas = [], finanzas = null;
  if (op === 'venta') {
    const bono = d.bono ? await bonoUsable(db, d.bono) : null; // Isidora (25-12): el bono a favor del cliente también paga la tienda y las rentas
    let pago = VENTA_PAGOS.includes(d.pago) || (bono && d.pago === 'Bono') ? d.pago : ''; if (!pago) throw err('Elige cómo pagó.');
    const prods = (await db.prepare('SELECT * FROM productos').all()).results, lineas = [];
    (Array.isArray(d.items) ? d.items : []).forEach(i => { const p = prods.find(x => x.id === String(i.id)), n = Math.min(50, Math.floor(Number(i.cant) || 0)); if (p && n > 0) lineas.push({ detalle: (n > 1 ? n + ' × ' : '') + p.nombre, monto: p.precio * n, area: 'tienda' }); });
    const otro = num(d.otroMonto); if (otro) lineas.push({ detalle: String(d.otroDetalle || '').trim().slice(0, 80) || 'Otro producto', monto: otro, area: 'tienda' });
    const dano = num(d.danoMonto); if (dano) lineas.push({ detalle: 'Cobro por daño' + (String(d.danoDetalle || '').trim() ? ': ' + String(d.danoDetalle).trim().slice(0, 80) : ''), monto: dano, area: 'renta' });
    // Rentas sin pagar sumadas al carro (el monto se lee aquí). Isidora (25-11): las clases no van en este carro (son exentas de IVA,
    // otra máquina): se cobran desde la clase misma, nunca junto con rentas y tienda.
    const ids = new Set([].concat(d.rentas || [], d.clases || []).map(String)), otras = ids.size ? (await linkOpciones(env)).filter(o => ids.has(o.id)) : [];
    if (otras.some(o => o.tipo !== 'renta')) throw err('Las clases se cobran aparte, desde la clase (no junto con rentas y tienda).');
    const partes = lineas.map(l => Object.assign({ tipo: 'tienda' }, l)).concat(otras.map(o => ({ tipo: o.tipo, id: o.id, detalle: o.detalle, monto: o.monto })));
    if (!partes.length && !rentasCarro(d).length) throw err('Elige qué se cobra.');
    if (bono) { // lo que paga el bono y lo que falta (si no falta nada, todo queda pagado con el bono)
      const total = partes.reduce((t, p) => t + p.monto, 0) + rentasCarro(d).reduce((t, r) => t + num(r.monto), 0), falta = total - Math.min(bono.quedan, total);
      if (!falta) pago = 'Bono'; else if (pago === 'Bono') throw err('El bono no alcanza: elige cómo paga lo que falta (' + clp(falta) + ').');
    }
    const yo = await quienNombre(env, q.email);
    nuevas = await guardarRentasCarro(env, q, d, pago, yo, bono); // las rentas armadas en el carro se guardan ya pagadas con esta forma de pago
    if (bono) { // lo que queda del bono paga lo demás del carro, en orden; cada cosa guarda solo lo que se cobró
      let resto = ((await bonosLista(db)).find(x => x.id === bono.id) || { quedan: 0 }).quedan;
      for (const p of partes) {
        const usa = Math.min(resto, p.monto); if (!usa) continue;
        if (p.tipo === 'tienda') { p.vid = nuevoId('V', t); p.detalle += ' · bono a favor ' + clp(usa); }
        p.monto -= usa; resto -= usa; if (!p.monto) p.medio = 'Bono';
        await usarBono(db, bono.id, p.vid || p.id, usa);
      }
    }
    if (otras.length) { // si estaban en un link esperando pago, ese link se anula (ya se pagó aquí)
      await linkTabla(db);
      const viejos = (await db.prepare("SELECT * FROM links WHERE estado = 'pendiente'").all()).results.filter(L => partesDe(L).some(p => p.id && ids.has(p.id)));
      if (viejos.length) await db.batch(viejos.map(L => db.prepare("UPDATE links SET estado = 'anulada' WHERE ref = ? AND estado = 'pendiente'").bind(L.ref)));
    }
    if (partes.length) { await anotarPartes(env, partes, pago, yo, null, false); await anotar(db, q, 'venta ' + partes.map(l => l.detalle).join(', ')); }
    if (nuevas.length && !partes.length) await anotar(db, q, 'cobro rentas ' + nuevas.join(', '));
  } else if (op === 'anual') {
    // Isidora (7-12): día suelto de la Academia Anual cobrado en la recepción. Cuenta en el cierre de caja (ventas, área 'anual',
    // que no suma en las ventas de Storm) y se anota solo como Ingreso de la Academia Anual en Finanzas (planilla Anual).
    const pago = VENTA_PAGOS.includes(d.pago) ? d.pago : ''; if (!pago) throw err('Elige cómo pagó.');
    const tipo = ANUAL_DIA[d.tipo] ? d.tipo : ''; if (!tipo) throw err('Elige surf o skate.');
    const alumno = String(d.alumno || '').replace(/\s+/g, ' ').trim().slice(0, 60); if (alumno.length < 2) throw err('Escribe el nombre del alumno.');
    const monto = ANUAL_DIA[tipo], detalle = 'Día Academia Anual (' + tipo + '): ' + alumno, id = nuevoId('V', t), yo = await quienNombre(env, q.email);
    await db.prepare('INSERT INTO ventas (id, creada_ms, fecha, hora, detalle, area, monto, pago, por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, Date.now(), t.fecha, t.hora, detalle, 'anual', monto, pago, yo).run();
    await anotar(db, q, 'venta ' + detalle);
    nuevas = [id];
    finanzas = await anualIngreso(env, detalle + ' · ' + pago + ' (recepción)', monto, id);
  } else if (op === 'borrar') {
    const v = await db.prepare("SELECT * FROM ventas WHERE id = ? AND estado = 'activa'").bind(String(d.id || '')).first();
    if (v) { await db.prepare("UPDATE ventas SET estado = 'borrada' WHERE id = ?").bind(v.id).run(); const m = /^(R.*)-V\d+$/.exec(v.id); if (m) await db.prepare('UPDATE rentas SET aparte = MAX(0, aparte - ?) WHERE id = ?').bind(v.monto, m[1]).run(); } // venta de una renta editada: la renta ya no la cuenta
    await anotar(db, q, 'venta borrada ' + d.id);
  } else if (op === 'producto' || op === 'quitar') {
    if (q.rol !== 'admin') throw err('Solo un administrador cambia los productos.');
    if (op === 'quitar') await db.prepare('UPDATE productos SET activo = 0 WHERE id = ?').bind(String(d.id || '')).run();
    else {
      const nombre = String(d.nombre || '').trim().slice(0, 60), precio = num(d.precio);
      if (nombre.length < 2) throw err('Escribe el nombre del producto.'); if (!precio) throw err('Escribe el precio.');
      if (d.id) await db.prepare('UPDATE productos SET nombre = ?, precio = ? WHERE id = ?').bind(nombre, precio, String(d.id)).run();
      else await db.prepare('INSERT INTO productos (id, nombre, precio, orden) VALUES (?, ?, ?, 0)').bind('P' + Date.now().toString(36), nombre, precio).run();
    }
    await anotar(db, q, 'producto ' + op + ' ' + (d.nombre || d.id));
  } else if (op !== 'ver') throw err('Acción desconocida');
  return Object.assign({ ok: true, hoy: t.fecha, rentas: await rentasLista(env), nuevas, hoja: HOJA_RENTA, finanzas }, await tiendaLista(env, q));
}
// Un aviso "para Isidora" lo ven solo los administradores y la persona que lo escribió (no la otra recepcionista).
const notaVisible = (x, q) => x.para === 'mio' ? q.rol === 'admin' : (x.para !== 'isidora' || q.rol === 'admin' || (!!x.por_email && x.por_email === q.email));
// Isidora (17-12): "Pendientes míos" = notas de ella para ella (tipo y para 'mio'). Solo las ven los administradores; sin avisos push.
// mia: la escribió esta persona (no sale como nota nueva). La recepción comparte correo: lo que escribe una, la otra lo ve como nuevo.
const respuestasDe = x => { try { const v = JSON.parse(x.respuestas || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
async function notasLista(env, q) {
  const desde = Date.now() - 30 * 86400000;
  const r = (await env.DB.prepare("SELECT * FROM notas WHERE estado = 'activa' AND (lista_ms = 0 OR lista_ms > ?) ORDER BY importante DESC, creada_ms DESC LIMIT 300").bind(desde).all()).results;
  const admins = q.rol === 'admin' ? ((await ajustes(env.DB)).admins || []).map(norm) : []; // Isidora 14-12: lo que escribe ella (con cualquiera de sus correos) no le sale como nota nueva
  const esMio = e => q.rol !== 'recepcion' && !!e && (e === q.email || (q.rol === 'admin' && admins.includes(e)));
  return r.filter(x => notaVisible(x, q)).map(x => ({ id: x.id, ms: x.creada_ms, mia: esMio(x.por_email), respuestas: respuestasDe(x).map(y => ({ ms: y.ms, fecha: ahoraChile(y.ms).fecha, hora: ahoraChile(y.ms).hora, por: y.por, texto: y.texto, mia: esMio(y.email) })), fecha: ahoraChile(x.creada_ms).fecha, hora: ahoraChile(x.creada_ms).hora, por: x.por, tipo: x.tipo, texto: x.texto, importante: !!x.importante, lista: !!x.lista_ms, listaPor: x.lista_por, listaFecha: x.lista_ms ? ahoraChile(x.lista_ms).fecha : '', paraIsidora: x.para === 'isidora' }));
}
async function notasAccion(env, q, d, ctx) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción y los administradores ven las notas.');
  const db = env.DB; await rnTablas(db);
  const t = ahoraChile(), op = d.op || 'ver', yo = op === 'ver' ? '' : await quienNombre(env, q.email);
  if (op === 'nueva') {
    const texto = String(d.texto || '').trim().slice(0, 2000); if (texto.length < 2) throw err('Escribe la nota.');
    if (d.tipo === 'mio') {
      if (q.rol !== 'admin') throw err('Solo Isidora tiene pendientes propios.');
      await db.prepare("INSERT INTO notas (id, creada_ms, por, tipo, texto, importante, para, por_email) VALUES (?, ?, ?, 'mio', ?, 0, 'mio', ?)").bind(nuevoId('N', t), Date.now(), yo, texto, q.email).run();
      return { ok: true, hoy: t.fecha, admin: true, notas: await notasLista(env, q) };
    }
    const tipo = d.tipo === 'info' ? 'info' : 'aviso';
    // La recepción elige a quién avisa (obligatorio); lo que escribe Isidora va a las recepcionistas. "Para saber" es para todos.
    const para = tipo === 'aviso' && q.rol !== 'admin' ? (d.para === 'isidora' ? 'isidora' : d.para === 'equipo' ? 'equipo' : '') : 'equipo';
    if (!para) throw err('Elige a quién avisar.');
    await db.prepare('INSERT INTO notas (id, creada_ms, por, tipo, texto, importante, para, por_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(nuevoId('N', t), Date.now(), yo, tipo, texto, tipo === 'aviso' && d.importante ? 1 : 0, para, q.email).run();
    await anotar(db, q, 'nota nueva' + (para === 'isidora' ? ' para Isidora' : ''));
    // Isidora (13-12): la nota le llega al tiro como notificación. "Avisar a Isidora" a los administradores; lo demás a la recepción. Nunca a quien la escribió.
    const a = await ajustes(db), aQuien = (para === 'isidora' ? a.admins : a.recepcion || []).map(norm).filter(e => e !== q.email);
    const imp = tipo === 'aviso' && d.importante, tit = (imp ? 'Nota importante ⚠️' : tipo === 'info' ? 'Nota para saber 📌' : 'Nota nueva 📌') + (yo ? ' · ' + yo : '');
    const p = enviarPush(env, aQuien, tit, texto.length > 160 ? texto.slice(0, 157) + '…' : texto, '', PANEL.replace(/agenda\/$/, 'storm/') + '?area=notas').catch(e => console.error(e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
  } else if (op !== 'ver') {
    const x = await db.prepare('SELECT * FROM notas WHERE id = ?').bind(String(d.id || '')).first();
    if (!x || !notaVisible(x, q)) throw err('No encontramos esa nota.');
    if (op === 'lista') await db.prepare('UPDATE notas SET lista_ms = ?, lista_por = ? WHERE id = ?').bind(Date.now(), yo, x.id).run();
    else if (op === 'reabrir') await db.prepare("UPDATE notas SET lista_ms = 0, lista_por = '' WHERE id = ?").bind(x.id).run();
    else if (op === 'importante') await db.prepare('UPDATE notas SET importante = ? WHERE id = ?').bind(d.importante ? 1 : 0, x.id).run();
    else if (op === 'editar') { const texto = String(d.texto || '').trim().slice(0, 2000); if (texto.length < 2) throw err('Escribe la nota.'); await db.prepare('UPDATE notas SET texto = ? WHERE id = ?').bind(texto, x.id).run(); }
    else if (op === 'borrar') await db.prepare("UPDATE notas SET estado = 'borrada' WHERE id = ?").bind(x.id).run();
    else if (op === 'responder') {
      // Isidora (17-12): la respuesta queda dentro del aviso. Si estaba listo, vuelve a abrirse para que se vea.
      if (x.tipo !== 'aviso') throw err('Solo se responden los avisos.');
      const texto = String(d.texto || '').trim().slice(0, 2000); if (texto.length < 1) throw err('Escribe la respuesta.');
      const rs = respuestasDe(x).concat([{ ms: Date.now(), por: yo, email: q.email, texto }]).slice(-50);
      await db.prepare("UPDATE notas SET respuestas = ?, lista_ms = 0, lista_por = '' WHERE id = ?").bind(JSON.stringify(rs), x.id).run();
      // Aviso al tiro a la otra parte: si responde Isidora, a la recepción (o a quien la escribió si era "Solo Isidora"); si responde la recepción, a los administradores.
      const a = await ajustes(db), aQuien = (q.rol === 'admin' ? (x.para === 'isidora' ? [x.por_email] : a.recepcion || []) : a.admins || []).map(norm).filter(e => e && e !== q.email);
      const tit = 'Respuesta a tu nota 💬' + (yo ? ' · ' + yo : ''), cuerpo = texto.length > 160 ? texto.slice(0, 157) + '…' : texto;
      const p = enviarPush(env, aQuien, tit, cuerpo, '', PANEL.replace(/agenda\/$/, 'storm/') + '?area=notas').catch(e => console.error(e));
      if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
    }
    else throw err('Acción desconocida');
    await anotar(db, q, 'nota ' + x.id + ' ' + op);
  }
  return { ok: true, hoy: t.fecha, admin: q.rol === 'admin', notas: await notasLista(env, q) };
}

// ---------- Checklist del día de la recepción (Isidora 13-12): lo marcado en el computador aparece en el celular y al revés ----------
// Uno por día para la recepción. Cada tarea se guarda por su texto. 'marcar' cambia solo las tareas que llegan (dos equipos a la vez no se pisan).
async function checklistAccion(env, q, d) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción usa el checklist.');
  const db = env.DB, dia = ahoraChile().fecha;
  await db.prepare("CREATE TABLE IF NOT EXISTS checklist (dia TEXT PRIMARY KEY, marcadas TEXT NOT NULL DEFAULT '[]', ms INTEGER NOT NULL DEFAULT 0)").run();
  const leer = async () => { const x = await db.prepare('SELECT marcadas FROM checklist WHERE dia = ?').bind(dia).first(); try { return x ? JSON.parse(x.marcadas) : []; } catch (_) { return []; } };
  let on = await leer();
  const cambios = (Array.isArray(d.cambios) ? d.cambios : []).filter(c => c && (!c.dia || c.dia === dia)).slice(0, 80);
  if (cambios.length) {
    cambios.forEach(c => { const k = String(c.k || '').trim().slice(0, 200); if (!k) return; on = on.filter(x => x !== k); if (c.on) on.push(k); });
    on = on.slice(-120);
    await db.prepare('INSERT INTO checklist (dia, marcadas, ms) VALUES (?, ?, ?) ON CONFLICT(dia) DO UPDATE SET marcadas = excluded.marcadas, ms = excluded.ms').bind(dia, JSON.stringify(on), Date.now()).run();
  }
  return { ok: true, dia, on };
}

// ---------- Responder (Isidora 6-12 y 11-12): IA que arma respuestas para clientes y responde dudas, solo con la web y los manuales ----------
/** Lo que Responder puede revisar para armar la respuesta (Isidora 11-12): horas libres y clases reservadas. Solo lectura. */
function herramientasResponder(env) {
  return {
    async disponibilidad(i) {
      const personas = Math.max(1, Math.floor(Number(i.personas) || 1)), menores = Math.min(personas, Math.max(0, Math.floor(Number(i.menores_de_8) || 0)));
      const r = await disponibilidad(env.DB, { personas, menores, ninos: menores, nivel: i.intermedio ? 'intermedio' : '' });
      const dias = {}; Object.keys(r.dias).filter(f => (!i.desde || f >= i.desde) && (!i.hasta || f <= i.hasta)).slice(0, 21).forEach(f => dias[f + ' (' + diaSemanaNombre(f) + ')'] = r.dias[f]);
      return { personas, valor_clase: r.cotizacion && r.cotizacion.precio, horas_libres: dias, nota: Object.keys(dias).length ? 'Días que no aparecen: no quedan horas libres para reservar online (el equipo igual puede revisar a mano).' : 'No hay horas libres online en esas fechas; el equipo puede revisar a mano.' };
    },
    async buscar_reserva(i) {
      const t = String(i.texto || '').trim().toLowerCase(); if (t.length < 3) return { reservas: [], nota: 'Escribe al menos 3 letras.' };
      const dig = t.replace(/\D/g, ''), desde = sumarDias(ahoraChile().fecha, -7);
      const { results } = await env.DB.prepare("SELECT fecha, hora, personas, estado, medio, instructores, nombre, telefono FROM reservas WHERE fecha >= ? AND estado IN ('pagada', 'pendiente', 'revisar') AND (lower(nombre) LIKE ? " + (dig.length >= 6 ? 'OR replace(replace(telefono, \' \', \'\'), \'+\', \'\') LIKE ?' : '') + ") ORDER BY fecha, hora LIMIT 10")
        .bind(...[desde, '%' + t + '%'].concat(dig.length >= 6 ? ['%' + dig + '%'] : [])).all();
      return { reservas: results.map(r => ({ dia: r.fecha + ' (' + diaSemanaNombre(r.fecha) + ')', hora: r.hora, personas: r.personas, pagada: r.estado === 'pagada' && r.medio !== 'Por pagar', instructores: parseLista(r.instructores), nombre: r.nombre, telefono: r.telefono })) };
    }
  };
}
const diaSemanaNombre = f => ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][new Date(f + 'T12:00:00Z').getUTCDay()];
async function dudasAccion(env, q, d) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción y los administradores usan Responder.');
  if (!env.ANTHROPIC_API_KEY) throw err('Responder aún no está activo. Pídele a Isidora que lo active.');
  const ms = (Array.isArray(d.mensajes) ? d.mensajes : []).slice(-12)
    .map(x => ({ role: x.role === 'assistant' ? 'assistant' : 'user', content: String(x.content || '').trim().slice(0, 3000) }))
    .filter(x => x.content);
  while (ms.length && ms[0].role !== 'user') ms.shift();
  if (!ms.length || ms[ms.length - 1].role !== 'user') throw err('Escribe tu duda.');
  const t = ahoraChile(), modo = d.modo === 'cliente' ? 'cliente' : 'duda';
  if (ms.length && modo === 'cliente') ms[0].content = 'Mensaje del cliente:\n' + ms[0].content.replace(/^Mensaje del cliente:\n/, '');
  let respuesta;
  try { respuesta = await responder(env.ANTHROPIC_API_KEY, modo, ms, t, modo === 'cliente' ? herramientasResponder(env) : null); }
  catch (x) { console.error(x);
    // Isidora 14-12: tope de ~$25.000 al mes en la consola de Anthropic; al llegar, avisa claro en vez de un error raro
    if (/limit|credit|balance|billing/i.test(String(x && x.message))) throw err('Responder llegó al límite de este mes. Vuelve a funcionar el próximo mes, o Isidora puede subir el límite.');
    throw err('No pude responder ahora. Intenta de nuevo en un momento.'); }
  // Queda guardado lo que se pregunta: así Isidora sabe qué falta en el manual
  try {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS dudas (ms INTEGER NOT NULL, email TEXT NOT NULL DEFAULT '', pregunta TEXT NOT NULL, respuesta TEXT NOT NULL, sin_respuesta INTEGER NOT NULL DEFAULT 0, modo TEXT NOT NULL DEFAULT 'duda')").run();
    await env.DB.prepare('INSERT INTO dudas (ms, email, pregunta, respuesta, sin_respuesta, modo) VALUES (?, ?, ?, ?, ?, ?)').bind(Date.now(), q.email, ms[ms.length - 1].content, respuesta, respuesta.includes(NO_ESTA) || /\n---\s*\n\s*Ojo:/.test(respuesta) ? 1 : 0, modo).run();
  } catch (x) { console.error(x); }
  return { ok: true, respuesta, noEsta: modo === 'duda' && respuesta.includes(NO_ESTA) };
}

// ---------- Link de pago (Isidora 24-11): un solo carro con productos de la tienda, rentas y clases sin pagar ----------
// Se cobra con la pantalla Storm /pagar (solo Webpay). Desde 24-11 solo clases: tienda y rentas van por POS. Referencia LK-. Al pagarse, cada parte queda anotada en su área:
// la tienda como venta, la renta con su forma de pago y la clase pagada en la Agenda. Así Finanzas suma cada cosa donde va.
const LINK_COMISION = { 'Webpay crédito': 0.0229 * 1.19, 'Webpay débito': 0.0149 * 1.19, 'Webpay': 0.0229 * 1.19, 'Mercado Pago': 0.0229 * 1.19 };
async function linkTabla(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS links (ref TEXT PRIMARY KEY, creada_ms INTEGER NOT NULL, fecha TEXT NOT NULL, hora TEXT NOT NULL, por TEXT NOT NULL DEFAULT '', nombre TEXT NOT NULL DEFAULT '', telefono TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL DEFAULT 0, partes TEXT NOT NULL DEFAULT '[]', estado TEXT NOT NULL DEFAULT 'pendiente', orden_mp TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', medio TEXT NOT NULL DEFAULT '', pagado_ms INTEGER NOT NULL DEFAULT 0)").run();
}
const LINK_WEB = 'Reserva web'; // link de varias clases reservadas por el cliente en /reservar (no lo hizo la recepción)
const partesDe = L => { try { const v = JSON.parse(L.partes || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
const origenApp = () => PAGINA.replace(/\/reservar\/$/, '');
/** Lo que falta cobrar de una clase: la clase entera (pendiente o 'Por pagar') o las diferencias sin cobrar. */
const debeClase = r => r.estado === 'pagada' && r.medio !== 'Por pagar' ? saldosDe(r).filter(x => !x.medio).reduce((t, x) => t + (x.monto || 0), 0) : (Number(r.total) || 0);
const rentaTiempo = x => x.tiempo !== 'dia' ? 'medio día' : (x.dias || 1) > 1 ? x.dias + ' días completos' : 'día completo';
/** Cómo ve el cliente una renta en la página de pago (Isidora 24-11: el carro del cliente tiene que ser explícito). */
const rentaCliente = x => 'Arriendo · ' + [x.tablas ? x.tablas + (x.tablas === 1 ? ' tabla soft' : ' tablas soft') : '', x.fibras ? x.fibras + (x.fibras === 1 ? ' tabla de fibra' : ' tablas de fibra') : '', x.bodys ? x.bodys + (x.bodys === 1 ? ' bodyboard' : ' bodyboards') : '', x.trajes ? x.trajes + (x.trajes === 1 ? ' traje' : ' trajes') : ''].filter(Boolean).join(', ') + ' · ' + rentaTiempo(x);
const CLASE_DEBE = "(estado = 'pendiente' OR (estado = 'pagada' AND (medio = 'Por pagar' OR saldos LIKE '%\"medio\":\"\"%')))";
const opClase = (r, hoy) => ({ tipo: 'clase', id: r.ref, detalle: 'Clase · ' + r.nombre, cliente: 'Clase de surf · ' + DIAS[new Date(diaUTC(r.fecha)).getUTCDay()].replace(/^./, c => c.toUpperCase()) + ' ' + (+r.fecha.slice(8)) + '/' + (+r.fecha.slice(5, 7)) + ' · ' + r.hora + ' · ' + r.personas + (r.personas === 1 ? ' persona' : ' personas') + (debeClase(r) < (Number(r.total) || 0) ? ' (diferencia)' : ''), sub: (r.fecha === hoy ? 'Hoy' : r.fecha.slice(8) + '/' + r.fecha.slice(5, 7)) + ' ' + r.hora + ' · ' + r.personas + (r.personas === 1 ? ' persona' : ' personas'), monto: debeClase(r), telefono: r.telefono || '', nombre: r.nombre });
/** Clases sin pagar elegidas por ref (Isidora 27-11: cobrar varias clases de un cliente juntas, aunque sean de hace más de 2 semanas). */
async function clasesDebe(db, refs) {
  const l = [...new Set((refs || []).map(String))].slice(0, 30); if (!l.length) return [];
  const hoy = ahoraChile().fecha;
  return (await db.prepare('SELECT * FROM reservas WHERE ref IN (' + l.map(() => '?').join(',') + ') AND ' + CLASE_DEBE + ' ORDER BY fecha, hora').bind(...l).all()).results
    .filter(r => !r.pack && (r.estado !== 'pendiente' || aMano(r))).map(r => opClase(r, hoy)).filter(x => x.monto > 0);
}
/** Rentas y clases que se pueden sumar a un link (sin pagar). */
async function linkOpciones(env) {
  const db = env.DB, hoy = ahoraChile().fecha;
  const rentas = (await db.prepare("SELECT * FROM rentas WHERE estado = 'activa' AND pago IN ('Falta pagar', 'Link de pago') AND creada_ms > ? ORDER BY creada_ms DESC").bind(Date.now() - 14 * 86400000).all()).results
    .filter(x => x.monto > 0).map(x => ({ tipo: 'renta', id: x.id, detalle: 'Renta · ' + x.nombre, cliente: rentaCliente(x), sub: [x.tablas ? x.tablas + ' soft' : '', x.fibras ? x.fibras + ' fibra' : '', x.bodys ? x.bodys + ' body' : '', x.trajes ? x.trajes + (x.trajes === 1 ? ' traje' : ' trajes') : ''].filter(Boolean).join(' · ') + ' · ' + rentaTiempo(x), monto: x.monto, telefono: x.telefono || '', nombre: x.nombre }));
  const clases = (await db.prepare("SELECT * FROM reservas WHERE fecha BETWEEN ? AND ? AND " + CLASE_DEBE + " ORDER BY fecha, hora").bind(sumarDias(hoy, -14), sumarDias(hoy, 14)).all()).results
    .filter(r => r.estado !== 'pendiente' || aMano(r)).map(r => opClase(r, hoy))
    .filter(x => x.monto > 0);
  return rentas.concat(clases);
}
async function linksLista(db) {
  await linkTabla(db);
  return (await db.prepare("SELECT * FROM links WHERE por NOT IN (?, ?) AND (estado = 'pendiente' OR (estado = 'pagada' AND pagado_ms > ?)) ORDER BY creada_ms DESC LIMIT 50").bind(LINK_WEB, LINK_GIFT, Date.now() - 2 * 86400000).all()).results
    .map(L => ({ ref: L.ref, fecha: L.fecha, hora: L.hora, nombre: L.nombre, telefono: L.telefono, total: L.total, estado: L.estado, medio: L.medio, link: L.link, por: L.por, partes: partesDe(L).map(p => p.detalle) }));
}
async function mpOrden(env, ref, total, titulo, items, vuelta, correo) {
  const o = origenApp();
  const orden = { type: 'online', processing_mode: 'manual', total_amount: String(total), external_reference: ref, description: titulo, ...(correo ? { payer: { email: correo } } : {}),
    items: [{ title: items.map(i => i.tipo === 'renta' ? 'Renta' : i.tipo === 'clase' ? 'Clase de surf' : i.detalle).join(' + ').slice(0, 120), quantity: 1, unit_price: String(total) }],
    config: { online: vuelta || { success_url: o + '/pagar/?listo=link', pending_url: o + '/pagar/?listo=proceso', failure_url: o + '/pagar/?listo=error', auto_return: 'approved' }, payment_method: { max_installments: 1 } } };
  try {
    const x = await fetch((env.MP_API || MP_API) + '/v1/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.MP_TOKEN, 'X-Idempotency-Key': ref }, body: JSON.stringify(orden) });
    const res = await x.json().catch(() => ({}));
    return x.status < 300 && res.id ? res : null;
  } catch (_) { return null; }
}
async function linkAccion(env, q, d, ctx) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción y los administradores hacen links de pago.');
  const db = env.DB; await rnTablas(db); await linkTabla(db);
  const t = ahoraChile(), op = d.op || 'lista', num = v => Math.max(0, Math.round(Number(String(v == null ? '' : v).replace(/\D/g, '')) || 0));
  if (op === 'opciones') return { ok: true, opciones: await linkOpciones(env), links: await linksLista(db) };
  if (op === 'crear') {
    if (!env.MP_TOKEN) throw err('El pago en línea no está activo en este momento.');
    // Solo clases (Isidora 24-11): lo online entra por Webpay y se declara exento de IVA. Tienda y rentas llevan IVA: se cobran con POS.
    const ops0 = await linkOpciones(env), ids0 = new Set([].concat(d.rentas || [], d.clases || []).map(String));
    if ((Array.isArray(d.items) && d.items.some(i => Number(i.cant) > 0)) || num(d.otroMonto) || num(d.danoMonto) || rentasCarro(d).length || ops0.some(o => ids0.has(o.id) && o.tipo !== 'clase'))
      throw err('El link de pago es solo para clases. La tienda y las rentas se cobran con POS.');
    const partes = [];
    // Tienda: los mismos productos y precios que Venta tienda
    const prods = (await db.prepare('SELECT * FROM productos').all()).results, lineas = [];
    (Array.isArray(d.items) ? d.items : []).forEach(i => { const p = prods.find(x => x.id === String(i.id)), n = Math.min(50, Math.floor(Number(i.cant) || 0)); if (p && n > 0) lineas.push({ detalle: (n > 1 ? n + ' × ' : '') + p.nombre, monto: p.precio * n, area: 'tienda' }); });
    const otro = num(d.otroMonto); if (otro) lineas.push({ detalle: String(d.otroDetalle || '').trim().slice(0, 80) || 'Otro producto', monto: otro, area: 'tienda' });
    const dano = num(d.danoMonto); if (dano) lineas.push({ detalle: 'Cobro por daño' + (String(d.danoDetalle || '').trim() ? ': ' + String(d.danoDetalle).trim().slice(0, 80) : ''), monto: dano, area: 'renta' });
    lineas.forEach(l => partes.push(Object.assign({ tipo: 'tienda' }, l)));
    // Rentas armadas en el carro: se guardan ahora esperando el link (si el link falla, quedan como renta 'Esperando pago' y se cobran igual)
    const yo0 = await quienNombre(env, q.email), nuevas = await guardarRentasCarro(env, q, d, 'Link de pago', yo0);
    // Rentas y clases sin pagar elegidas (el monto se lee aquí, no se confía en lo que manda el celular)
    const ops0b = await linkOpciones(env), extra = (await clasesDebe(db, d.clases)).filter(c => !ops0b.some(o => o.id === c.id)), ops = ops0b.concat(extra), ids = new Set([].concat(d.rentas || [], d.clases || [], nuevas).map(String));
    ops.filter(o => ids.has(o.id)).forEach(o => partes.push({ tipo: o.tipo, id: o.id, detalle: o.detalle + (o.sub ? ' (' + o.sub + ')' : ''), cliente: o.cliente, monto: o.monto }));
    // Si el link no se puede crear, las rentas armadas en el carro se deshacen (así al reintentar no quedan repetidas)
    const deshacer = async m => { if (nuevas.length) await db.batch(nuevas.map(id => db.prepare("UPDATE rentas SET estado = 'borrada' WHERE id = ?").bind(id))); throw err(m); };
    if (!partes.length) await deshacer('Elige qué se cobra en el link.');
    const total = partes.reduce((s, p) => s + p.monto, 0);
    if (total < 50) await deshacer('El total es muy bajo para un link de pago.');
    const prim = ops.find(o => ids.has(o.id)) || {};
    const nombre = nombrePropio(d.nombre || prim.nombre || ''), telefono = String(d.telefono || prim.telefono || '').trim().slice(0, 30), yo = await quienNombre(env, q.email);
    const ref = 'LK-' + t.fecha.slice(2).replace(/-/g, '') + '-' + nuevaClave().slice(0, 8).toUpperCase();
    const o = await mpOrden(env, ref, total, 'Storm' + (nombre ? ' · ' + nombre : ''), partes);
    if (!o) await deshacer('No pudimos crear el link. Intenta de nuevo en un momento.');
    const link = origenApp() + '/pagar/?o=' + encodeURIComponent(o.id);
    // Una renta o clase va en un solo link pendiente: los anteriores que la tenían se anulan (así no se cobra dos veces)
    const viejos = (await db.prepare("SELECT * FROM links WHERE estado = 'pendiente'").all()).results.filter(L => partesDe(L).some(p => p.id && ids.has(p.id)));
    const st = viejos.map(L => db.prepare("UPDATE links SET estado = 'anulada' WHERE ref = ? AND estado = 'pendiente'").bind(L.ref));
    st.push(db.prepare('INSERT INTO links (ref, creada_ms, fecha, hora, por, nombre, telefono, total, partes, orden_mp, link) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(ref, Date.now(), t.fecha, t.hora, yo, nombre, telefono, total, JSON.stringify(partes), String(o.id), link));
    partes.filter(p => p.tipo === 'renta').forEach(p => st.push(db.prepare("UPDATE rentas SET pago = 'Link de pago' WHERE id = ? AND pago = 'Falta pagar'").bind(p.id)));
    await db.batch(st);
    await anotar(db, q, 'link ' + ref + ' ' + total);
    return { ok: true, nuevo: { ref, link, total, nombre, telefono, partes: partes.map(p => p.detalle) }, links: await linksLista(db) };
  }
  const L = await db.prepare('SELECT * FROM links WHERE ref = ?').bind(String(d.ref || '')).first();
  if (op !== 'lista' && !L) throw err('No encontramos ese link.');
  if (op === 'anular') {
    if (L.estado !== 'pendiente') throw err('Ese link ya no está esperando pago.');
    const st = [db.prepare("UPDATE links SET estado = 'anulada' WHERE ref = ? AND estado = 'pendiente'").bind(L.ref)];
    partesDe(L).filter(p => p.tipo === 'renta').forEach(p => st.push(db.prepare("UPDATE rentas SET pago = 'Falta pagar' WHERE id = ? AND pago = 'Link de pago'").bind(p.id)));
    await db.batch(st); await anotar(db, q, 'link anulado ' + L.ref);
  } else if (op === 'revisar') await revisarLink(env, L, ctx);
  return { ok: true, links: await linksLista(db) };
}
/** Cobrar varias clases del mismo cliente de una vez (Isidora 27-11): POS, transferencia, efectivo o factura. Quedan todas pagadas
 *  igual que al tocar "¿Ya pagó?" en cada clase, y los links de pago que las tenían esperando se anulan (así no se cobran dos veces). */
/** Formas de pago en la escuela (sin link): ahí no hay casilla, la recepción le dice al cliente que al pagar acepta los términos. */
const EN_ESCUELA = ['POS', 'Efectivo', 'Transferencia', 'Factura'];
/** Clase pagada en la escuela: anota que aceptó los términos al pagar y le manda el comprobante (con el link a los términos) si tiene correo. */
async function pagoEnEscuela(env, q, ref, medio, ctx, sinCorreo) {
  const db = env.DB;
  await anotarTerminos(db, ref, 'En la escuela (' + medio + '): se le dijo al pagar', q && q.email);
  if (sinCorreo) return;
  const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(ref).first();
  if (r && r.correo && r.estado === 'pagada' && !r.pack) tarea(ctx, avisarReserva(env, r, await ajustes(db), true));
}
async function cobrarClases(env, q, d, ctx) {
  const db = env.DB, medio = String(d.medio || '');
  if (!['POS', 'Transferencia', 'Efectivo', 'Factura'].includes(medio)) throw err('¿Cómo pagó?');
  const ops = await clasesDebe(db, d.refs);
  if (!ops.length) throw err('Esas clases ya están pagadas.');
  await linkTabla(db);
  const ids = new Set(ops.map(o => o.id));
  const viejos = (await db.prepare("SELECT * FROM links WHERE estado = 'pendiente'").all()).results.filter(L => partesDe(L).some(p => p.id && ids.has(p.id)));
  if (viejos.length) await db.batch(viejos.map(L => db.prepare("UPDATE links SET estado = 'anulada' WHERE ref = ? AND estado = 'pendiente'").bind(L.ref)));
  const antes = new Set(); for (const id of ids) { const r = await db.prepare('SELECT estado, medio FROM reservas WHERE ref = ?').bind(id).first(); if (r && (r.estado === 'pendiente' || r.medio === 'Por pagar')) antes.add(id); } // las que no estaban pagadas (no una diferencia)
  await anotarPartes(env, ops.map(o => ({ tipo: 'clase', id: o.id, monto: o.monto })), medio, await quienNombre(env, q.email), ctx, false);
  await anotar(db, q, 'cobrar clases ' + [...ids].join(' ') + ' ' + medio);
  for (const id of ids) await pagoEnEscuela(env, q, id, medio, ctx, !antes.has(id));
  return panel(env, q);
}
/** Revisa si el link se pagó (Webpay, Flow o Mercado Pago) y, si se pagó, anota cada parte. */
async function revisarLink(env, L, ctx) {
  if (!L || L.estado !== 'pendiente') return L && L.estado;
  const om = String(L.orden_mp || '');
  if (om.startsWith('webpay:')) {
    const o = await webpayEstado(env, om.slice(7));
    if (!(o && o.status === 'AUTHORIZED' && Number(o.response_code) === 0)) return L.estado;
    return confirmarLink(env, L, ['VD', 'VP'].includes(o.payment_type_code) ? 'Webpay débito' : 'Webpay crédito', Number(o.amount), ctx);
  }
  if (om.startsWith('flow:')) {
    const o = await flowEstado(env, om.slice(5));
    return o && Number(o.status) === 2 && String(o.commerceOrder || '').indexOf(L.ref) === 0 ? confirmarLink(env, L, 'Flow', Number(o.amount), ctx) : L.estado;
  }
  if (!om || !env.MP_TOKEN) return L.estado;
  let o = null;
  try { const x = await fetch((env.MP_API || MP_API) + '/v1/orders/' + encodeURIComponent(om), { headers: { Authorization: 'Bearer ' + env.MP_TOKEN } }); if (x.ok) o = await x.json(); } catch (_) {}
  if (o && o.external_reference === L.ref && o.status === 'processed' && o.status_detail === 'accredited') return confirmarLink(env, L, 'Mercado Pago', Number(o.total_paid_amount || o.total_amount), ctx);
  return L.estado;
}
/** Anota cada parte cobrada en su área: tienda como venta, renta con su forma de pago, clase pagada en la Agenda.
 *  Lo usan el link de pago (al pagarse) y el carro de la recepción (al cobrar con la máquina, efectivo o transferencia). */
async function anotarPartes(env, partes, medio, por, ctx, enLinea) {
  const db = env.DB, t = ahoraChile(), st = [], packs = []; await colCobrada(db);
  for (const p of partes) {
    if (p.tipo === 'tienda') st.push(db.prepare('INSERT INTO ventas (id, creada_ms, fecha, hora, detalle, area, monto, pago, por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(p.vid || nuevoId('V', t), Date.now(), t.fecha, t.hora, p.detalle, p.area || 'tienda', p.monto, p.medio || medio, por));
    else if (p.tipo === 'renta') st.push(db.prepare("UPDATE rentas SET pago = ?, monto = ?, pagado = ? WHERE id = ? AND pago IN ('Falta pagar', 'Link de pago')").bind(p.medio || medio, p.monto, t.fecha, p.id));
    else if (p.tipo === 'gift') st.push(db.prepare("UPDATE packs SET estado = 'activo', medio = ?, fecha_pago = ?, vence = ? WHERE id = ? AND estado = 'pendiente'").bind(medio, t.fecha, sumarMeses(t.fecha, GIFT_MESES), p.id)); // gift card de la web: vale 6 meses desde que se paga
    else if (p.tipo === 'clase') {
      const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(p.id).first(); if (!r) continue;
      if (r.estado === 'pagada' && r.medio !== 'Por pagar') { const sl = saldosDe(r); sl.forEach(x => { if (!x.medio) { x.medio = medio; x.pagado = t.fecha; } }); st.push(db.prepare('UPDATE reservas SET saldos = ? WHERE ref = ?').bind(JSON.stringify(sl), r.ref)); }
      else if (r.estado === 'pagada') st.push(db.prepare("UPDATE reservas SET medio = ?, cobrada = ? WHERE ref = ? AND medio = 'Por pagar'").bind(medio, t.fecha, r.ref));
      else if (['pendiente', 'vencida'].includes(r.estado) && enLinea) { await db.prepare('UPDATE reservas SET medio = ?, cobrada = ? WHERE ref = ?').bind(medio, t.fecha, r.ref).run(); await confirmar(env, Object.assign({}, r, { medio }), r.total, ctx); }
      else if (r.estado === 'pendiente') { // en la recepción: igual que marcar en el Panel cómo pagó (queda pagada y con el horario fijo)
        st.push(db.prepare("UPDATE reservas SET estado = 'pagada', medio = ?, link_pago = '', cobrada = ? WHERE ref = ? AND estado = 'pendiente'").bind(medio, t.fecha, r.ref), db.prepare('UPDATE bloques SET hasta = 0 WHERE ref = ?').bind(r.ref));
        if (r.pack) packs.push(Object.assign({}, r, { medio }));
      }
    }
  }
  if (st.length) await db.batch(st);
  for (const r of packs) await activarPack(db, r);
}
async function confirmarLink(env, L, medio, monto, ctx) {
  const db = env.DB, t = ahoraChile();
  if (Math.round(monto) < L.total) { console.error('Link monto distinto', L.ref, monto, L.total); return L.estado; }
  const ch = await db.prepare("UPDATE links SET estado = 'pagada', medio = ?, pagado_ms = ? WHERE ref = ? AND estado = 'pendiente'").bind(medio, Date.now(), L.ref).run();
  if (!ch.meta || !ch.meta.changes) return 'pagada'; // ya estaba anotado
  const partes = partesDe(L);
  await anotarPartes(env, partes, medio, 'Link de pago', ctx, true);
  if (L.por === LINK_WEB) return 'pagada'; // cada clase ya avisó como reserva nueva
  const a = await ajustes(db);
  if (L.por === LINK_GIFT) { // gift card de la web: correo con la tarjeta a quien la compró y aviso a las administradoras
    const id = (partes.find(x => x.tipo === 'gift') || {}).id, p = id && await db.prepare('SELECT * FROM packs WHERE id = ?').bind(id).first();
    if (p) { await guardarCliente(db, p.nombre, '', 'gift card', t.fecha).catch(e => console.error(e)); tarea(ctx, correoRegalo(env, p, L)); }
    tarea(ctx, enviarPush(env, a.admins, 'Compraron una gift card 🎁 ' + clp(L.total), (p ? 'Para ' + p.nombre + ' · ' : '') + 'de ' + L.nombre + ' · ' + medio, '', PANEL));
    return 'pagada';
  }
  tarea(ctx, enviarPush(env, a.admins, 'Pagaron un link 💳 ' + clp(L.total), (L.nombre ? L.nombre + ' · ' : '') + partes.map(p => p.detalle).join(', ').slice(0, 160)));
  return 'pagada';
}

/** Para Finanzas (programa de la planilla Anual): ventas del mes, por medio de pago, y lo que se paga a instructores. mes = 'AAAA-MM'. */
async function finanzasMes(env, d) {
  const mes = /^\d{4}-\d{2}$/.test(String(d.mes || '')) ? d.mes : ahoraChile().fecha.slice(0, 7);
  const { results } = await env.DB.prepare("SELECT total, medio, saldos, pago_instructor, instructores, pagos FROM reservas WHERE substr(fecha,1,7) = ? AND fecha >= ? AND estado = 'pagada'").bind(mes, TUU_DESDE).all();
  const porMedio = {}, porInstructor = {};
  // Cada parte con su forma de pago (el pago original y las diferencias ya cobradas); lo que falta cobrar todavía no cuenta.
  results.forEach(r => { const partes = partesPago(r); r.total = partes.reduce((t, x) => t + x.monto, 0); partes.forEach(x => { porMedio[x.medio] = (porMedio[x.medio] || 0) + x.monto; }); const p = pagosDe(r); Object.keys(p).forEach(i => porInstructor[i] = (porInstructor[i] || 0) + p[i]); });
  // Packs: el ingreso entra el mes en que se pagan, con su forma de pago (así la comisión sale bien); sus clases van en $0 con medio 'Pack'.
  const packs = await packsDelMes(env.DB, mes);
  packs.forEach(k => { porMedio[k.medio] = (porMedio[k.medio] || 0) + (k.total || 0); });
  const totalPacks = packs.reduce((t, k) => t + (k.total || 0), 0);
  // Bono a favor de una clase cancelada (Isidora 19-12): la clase salió, pero la plata se quedó: cuenta el día en que se pagó, con su forma de pago.
  const bonosMes = (await bonosPartes(env.DB)).filter(p => p.fecha.slice(0, 7) === mes && p.fecha >= TUU_DESDE);
  bonosMes.forEach(p => { porMedio[p.medio] = (porMedio[p.medio] || 0) + p.monto; });
  const totalBonos = bonosMes.reduce((t, p) => t + p.monto, 0);
  let tuu = null; try { tuu = await tuuResumen(env, mes); if (tuu) { delete tuu.detalle; tuu.porRevisar = tuu.porRevisar.length; } } catch (x) { console.error(x); tuu = { ok: false, error: x.message }; }
  let panelV = null; try { panelV = await ventasPanel(env, mes); } catch (x) { console.error(x); }
  // Rentas, tienda y comisión de clases con tarjeta anotadas en el Panel (desde PANEL_DESDE) van dentro de los mismos totales que el programa
  // de la planilla ya suma (tuu.rentas, tuu.productos, tuu.comAgenda): así Finanzas funciona igual aunque no se haya pegado una versión nueva.
  if (panelV && tuu && tuu.ok !== false) { tuu.rentas += panelV.rentas; tuu.comRentas += panelV.comRentas; tuu.productos += panelV.tienda; tuu.comProductos += panelV.comTienda; tuu.comAgenda += panelV.comClasesPOS; tuu.comision += panelV.comRentas + panelV.comTienda + panelV.comClasesPOS; }
  return { ok: true, mes, panel: panelV, clases: results.length, total: results.reduce((t, r) => t + (r.total || 0), 0) + totalPacks + totalBonos, packs: packs.length, totalPacks, totalBonos, mercadoPago: porMedio['Mercado Pago'] || 0, porMedio,
    instructores: results.reduce((t, r) => t + (r.pago_instructor || 0), 0), porInstructor, tuu };
}

/** Isidora (23-11): desde PANEL_DESDE las rentas y la tienda se anotan en el Panel al cobrar. Aquí se suman para Finanzas,
 *  con la comisión real de Tuu de ese mes (lo que cobró ÷ lo vendido con tarjeta) sobre lo pagado con tarjeta (POS). */
async function tasaTuu(db, mes) {
  const r = await db.prepare("SELECT SUM(monto) m, SUM(comision) c FROM tuu_ventas WHERE substr(fecha,1,7) = ? AND categoria != 'anulada' AND tipo NOT LIKE '%CASH%' AND monto > 1000").bind(mes).first().catch(() => null);
  return r && r.m > 0 ? r.c / r.m : 0.0177; // sin datos: 1,49% + IVA
}
async function ventasPanel(env, mes) {
  const db = env.DB; await rnTablas(db);
  const tasa = await tasaTuu(db, mes), desde = PANEL_DESDE;
  const rentas = (await db.prepare("SELECT monto, pago FROM rentas WHERE estado = 'activa' AND substr(" + RENTA_FP + ",1,7) = ? AND " + RENTA_FP + " >= ? AND pago NOT IN ('Falta pagar', 'Link de pago')").bind(mes, desde).all()).results;
  const ventas = (await db.prepare("SELECT monto, pago, area FROM ventas WHERE estado = 'activa' AND substr(fecha,1,7) = ? AND fecha >= ?").bind(mes, desde).all()).results;
  const o = { desde, tasa, rentas: 0, comRentas: 0, tienda: 0, comTienda: 0, comClasesPOS: 0 };
  const com = x => x.pago === 'POS' ? tasa : (LINK_COMISION[x.pago] || 0); // tarjeta en la máquina: tasa real de Tuu; link de pago: Webpay o Mercado Pago
  rentas.concat(ventas.filter(v => v.area === 'renta')).forEach(x => { o.rentas += x.monto; o.comRentas += x.monto * com(x); });
  ventas.filter(v => v.area === 'tienda').forEach(x => { o.tienda += x.monto; o.comTienda += x.monto * com(x); });
  // Clases con tarjeta anotadas desde PANEL_DESDE: su comisión con la misma tasa (las anteriores ya la sacan del cruce con Tuu).
  await colCobrada(db);
  const cl = (await db.prepare("SELECT * FROM reservas WHERE substr(fecha,1,7) = ? AND estado = 'pagada' AND " + CLASE_FP + " >= ?").bind(mes, desde).all()).results;
  cl.forEach(r => partesPago(r).forEach(x => { if (x.medio === 'POS') o.comClasesPOS += x.monto * tasa; }));
  (await bonosPartes(db)).forEach(p => { if (p.medio === 'POS' && p.fecha.slice(0, 7) === mes && p.fecha >= desde) o.comClasesPOS += p.monto * tasa; }); // clase cancelada que quedó como bono
  ['comRentas', 'comTienda', 'comClasesPOS'].forEach(k => o[k] = Math.round(o[k]));
  return o;
}
/** Lo cobrado según el Panel (desde PANEL_DESDE), por día de cobro y forma de pago: clases (día en que se anotaron), diferencias, packs, rentas y tienda.
 *  Cada día trae también "pos": qué se anotó con POS (para que Isidora vea el detalle cuando no cuadra). */
let COBROS_TABLAS_OK = false; // las tablas se revisan una vez por instancia (cada revisión es un viaje a la base de datos)
async function cobrosPanel(db, desde, hasta) {
  if (!COBROS_TABLAS_OK) { await Promise.all([rnTablas(db), packTabla(db), colCobrada(db), veranoTabla(db), bonoTabla(db)]); COBROS_TABLAS_OK = true; }
  const dias = {}, en = f => f && f >= desde && f <= hasta && f >= PANEL_DESDE;
  // mover = {tipo, id, i}: con eso Isidora dice "esto se pagó otro día" (tuu-mover). Clase: cuenta el día en que se cobró (cobrada) o, si no, el día en que se anotó.
  const sum = (f, medio, m, que, mover) => { if (!en(f) || !m) return; const k = medio === 'POS' ? 'tarjeta' : medio === 'Efectivo' ? 'efectivo' : medio === 'Transferencia' ? 'transferencia' : ''; if (!k) return; const x = dias[f] = dias[f] || { tarjeta: 0, efectivo: 0, transferencia: 0, pos: [] }; x[k] += m; if (k === 'tarjeta') x.pos.push(Object.assign({ que, monto: m }, mover || {})); };
  // Isidora (7-12): Cerrar el día demoraba. Las 5 consultas van juntas (antes una tras otra).
  const [res, pks, ren, ven, ver] = (await Promise.all([
    db.prepare("SELECT * FROM reservas WHERE estado = 'pagada' AND " + CLASE_FP + " >= ?").bind(PANEL_DESDE).all(),
    db.prepare("SELECT id, fecha_pago, total, medio, nombre FROM packs WHERE estado = 'activo'").all(),
    db.prepare("SELECT id, " + RENTA_FP + " fp, monto, pago, nombre FROM rentas WHERE estado = 'activa' AND " + RENTA_FP + " >= ?").bind(desde).all(),
    db.prepare("SELECT id, fecha, monto, pago, detalle FROM ventas WHERE estado = 'activa' AND fecha >= ?").bind(desde).all(),
    db.prepare("SELECT ref, fecha, monto, pago, detalle FROM verano_cobros WHERE estado = 'activa' AND fecha >= ?").bind(desde).all()
  ])).map(x => x.results);
  res.forEach(r => {
    const sl = saldosDe(r), cl = 'Clase ' + (r.nombre || '') + ' (' + String(r.fecha || '').slice(8) + '/' + String(r.fecha || '').slice(5, 7) + ')';
    sum(diaCobro(r), r.medio, (r.total || 0) - sl.reduce((t, x) => t + (x.monto || 0), 0), cl, r.pack ? null : { tipo: 'clase', id: r.ref });
    sl.forEach((x, i) => sum(x.pagado, x.medio, x.monto || 0, cl + ' · diferencia', { tipo: 'saldo', id: r.ref, i }));
  });
  pks.forEach(k => sum(k.fecha_pago, k.medio, k.total || 0, 'Pack ' + (k.nombre || ''), { tipo: 'pack', id: k.id }));
  (await bonosPartes(db)).forEach(p => sum(p.fecha, p.medio, p.monto, p.que)); // clase pagada y cancelada: la plata quedó como bono (Isidora 19-12)
  ren.forEach(x => sum(x.fp, x.pago, x.monto || 0, 'Renta ' + (x.nombre || ''), { tipo: 'renta', id: x.id }));
  ven.forEach(x => sum(x.fecha, x.pago, x.monto || 0, x.detalle || 'Tienda', { tipo: 'venta', id: x.id }));
  ver.forEach(x => sum(x.fecha, x.pago, x.monto || 0, x.detalle || 'Academia de Verano', { tipo: 'verano', id: x.ref })); // Verano inscrito en la recepción (Isidora 2-12)
  return dias;
}
/** Lo pasado con tarjeta en la máquina Tuu, por día (det: además la lista de cada venta). */
let TUU_TABLAS_OK = false;
async function tuuTarjetaDias(db, desde, hasta, det) {
  if (!TUU_TABLAS_OK) { await tuuTablas(db); TUU_TABLAS_OK = true; } const dias = {};
  (await db.prepare("SELECT fecha, hora, monto, tipo, estado, categoria, items FROM tuu_ventas WHERE fecha >= ? AND fecha <= ? ORDER BY hora").bind(desde, hasta).all()).results
    .filter(v => v.categoria !== 'anulada' && !tuuEfectivo(v.tipo) && !/cancel|rechaz|reject|fail|anul|revers|refund|devol/i.test(v.estado)).forEach(v => {
      dias[v.fecha] = (dias[v.fecha] || 0) + v.monto;
      if (det) { let it = []; try { it = JSON.parse(v.items || '[]'); } catch (_) {} const nom = it.map(i => String(i.nombre || '').replace(/[\u0000-\u001f]/g, '').trim()).filter(n => n && !/^nombre [ií]tem/i.test(n));
        (det[v.fecha] = det[v.fecha] || []).push({ hora: v.hora, monto: v.monto, que: nom.join(' + ') || (it.length > 1 ? it.map(i => '$' + Number(i.precio || 0).toLocaleString('es-CL')).join(' + ') : 'Sin nombre') }); }
    });
  return dias;
}
/** Control simple del mes (desde PANEL_DESDE): tarjeta en la máquina Tuu vs tarjeta anotada en el Panel, día por día, y los cierres de caja.
 *  Isidora (26-11): cada día que no cuadra lo puede dar por revisado (con nota) o unir con otro día (misma venta anotada otro día).
 *  Queda revisado mientras la diferencia siga igual; si cambia, vuelve a aparecer. */
async function tuuControl(env, mes) {
  const db = env.DB, hoy = ahoraChile().fecha, desde = mes + '-01', hasta = mes + '-31' < hoy ? mes + '-31' : hoy, det = {};
  const [p, t, cierres, rev] = await Promise.all([cobrosPanel(db, desde, hasta), tuuTarjetaDias(db, desde, hasta, det), cierresDe(db, desde, hasta), revisadosDe(db, desde, hasta)]);
  const dias = [...new Set(Object.keys(p).concat(Object.keys(t)))].filter(f => f >= PANEL_DESDE).sort().reverse()
    .map(f => { const x = { fecha: f, tuu: t[f] || 0, panel: (p[f] || {}).tarjeta || 0, cierre: cierres[f] || null }; x.dt = x.tuu - x.panel; x.de = x.cierre ? x.cierre.de : 0; return x; });
  const malos = [], revisados = [];
  dias.filter(x => x.dt || x.de).forEach(x => { const r = rev[x.fecha];
    if (r && r.dt === x.dt && r.de === x.de) revisados.push(Object.assign(x, { revisado: r }));
    else malos.push(Object.assign(x, { maquina: det[x.fecha] || [], anotado: (p[x.fecha] || {}).pos || [] })); });
  return { desde: PANEL_DESDE, dias, malos, revisados };
}
/** Isidora (19-12): "me falta ver qué se vende cada día". Lo vendido cada día del mes, por tipo (clases, packs, rentas, tienda, academias)
 *  y por forma de pago (online, POS, efectivo, transferencia). Lo de la recepción y los links sale de lo anotado en el Panel;
 *  lo pagado online de las academias (Anual, Adultos, Verano) sale de sus boletas Webpay y de los comprobantes de transferencia.
 *  Cuenta el día en que entró la plata (no el día de la clase). No cuenta lo que falta pagar. */
const VD_GRUPO = m => m === 'POS' ? 'pos' : m === 'Efectivo' ? 'efectivo' : m === 'Transferencia' || m === 'Factura' ? 'transferencia' : /^(Webpay|Mercado Pago|Flow)/.test(String(m || '')) ? 'online' : '';
const VD_ACAD = ref => /^AA-/.test(ref) ? 'anual' : /^AD-/.test(ref) ? 'adultos' : /^AV-/.test(ref) ? 'verano' : '';
async function ventasDias(env, mes) {
  const db = env.DB, hoy = ahoraChile().fecha, desde = mes + '-01', hasta = mes + '-31' < hoy ? mes + '-31' : hoy, dias = {};
  if (!COBROS_TABLAS_OK) { await Promise.all([rnTablas(db), packTabla(db), colCobrada(db), veranoTabla(db), bonoTabla(db)]); COBROS_TABLAS_OK = true; }
  const add = (f, tipo, medio, monto, que, hora) => { const g = VD_GRUPO(medio); monto = Math.round(Number(monto) || 0); if (!g || !monto || !f || f < desde || f > hasta || f < PANEL_DESDE) return;
    const x = dias[f] = dias[f] || { fecha: f, total: 0, tipos: {}, medios: {}, lista: [], verano: 0, veranoLista: [] };
    // Isidora (19-12): el Verano es un fondo aparte (como en Mi año): no suma en las ventas del día ni del mes, se muestra al lado.
    if (tipo === 'verano') { x.verano += monto; x.veranoLista.push({ tipo, medio: g, monto, que: String(que || '').trim(), hora: hora || '' }); return; }
    x.total += monto; x.tipos[tipo] = (x.tipos[tipo] || 0) + monto; x.medios[g] = (x.medios[g] || 0) + monto; x.lista.push({ tipo, medio: g, monto, que: String(que || '').trim(), hora: hora || '' }); };
  const lejos = sumarDias(desde, -120); // una diferencia de clase se puede cobrar meses después de anotada la clase
  const vacio = { results: [] }, q1 = (sql, ...b) => db.prepare(sql).bind(...b).all().catch(() => vacio);
  const [res, pks, ren, ven, ver, bol, com] = (await Promise.all([
    q1("SELECT ref, nombre, fecha, creada, cobrada, total, medio, saldos FROM reservas WHERE estado = 'pagada' AND " + CLASE_FP + " >= ?", lejos),
    q1("SELECT id, fecha_pago, total, medio, nombre FROM packs WHERE estado = 'activo' AND fecha_pago >= ? AND fecha_pago <= ?", desde, hasta),
    q1("SELECT " + RENTA_FP + " fp, fecha, hora, monto, pago, nombre FROM rentas WHERE estado = 'activa' AND " + RENTA_FP + " >= ? AND " + RENTA_FP + " <= ?", desde, hasta),
    q1("SELECT fecha, hora, monto, pago, detalle, area FROM ventas WHERE estado = 'activa' AND fecha >= ? AND fecha <= ?", desde, hasta),
    q1("SELECT fecha, hora, monto, pago, detalle FROM verano_cobros WHERE estado = 'activa' AND fecha >= ? AND fecha <= ?", desde, hasta),
    q1("SELECT ref, monto, fecha, info, creada_ms FROM boletas WHERE fecha >= ? AND fecha <= ?", desde, hasta),
    q1("SELECT ref, monto, creada_ms FROM comprobantes WHERE creada_ms >= ?", diaUTC(desde) - 86400000)
  ])).map(x => x.results || []);
  res.forEach(r => { const sl = saldosDe(r), cl = 'Clase ' + (r.nombre || '') + ' (' + String(r.fecha || '').slice(8) + '/' + String(r.fecha || '').slice(5, 7) + ')';
    add(diaCobro(r), 'clases', r.medio, (r.total || 0) - sl.reduce((t, x) => t + (x.monto || 0), 0), cl, diaCobro(r) === String(r.creada || '').slice(0, 10) ? String(r.creada || '').slice(11, 16) : '');
    sl.forEach(x => add(x.pagado, 'clases', x.medio, x.monto, cl + ' · diferencia')); });
  pks.forEach(k => add(k.fecha_pago, 'clases', k.medio, k.total, (esGift(k) ? 'Gift card ' : 'Pack ') + (k.nombre || '')));
  (await bonosPartes(db).catch(() => [])).forEach(p => add(p.fecha, 'clases', p.medio, p.monto, p.que));
  ren.forEach(x => add(x.fp, 'rentas', x.pago, x.monto, 'Renta ' + (x.nombre || ''), x.fp === x.fecha ? x.hora : ''));
  ven.forEach(x => add(x.fecha, x.area === 'renta' ? 'rentas' : x.area === 'anual' ? 'anual' : 'tienda', x.pago, x.monto, x.detalle || 'Tienda', x.hora));
  ver.forEach(x => add(x.fecha, 'verano', x.pago, x.monto, x.detalle || 'Academia de Verano', x.hora));
  bol.forEach(b => { const t = VD_ACAD(b.ref); if (!t) return; let i = {}; try { i = JSON.parse(b.info || '{}') || {}; } catch (_) {}
    add(b.fecha, t, 'Webpay', b.monto, ({ anual: 'Academia Anual', adultos: 'Academia Adultos', verano: 'Academia de Verano' })[t] + (i.nombre ? ' · ' + i.nombre : ''), b.creada_ms ? ahoraChile(b.creada_ms).hora : ''); });
  const visto = new Set(); // un comprobante subido dos veces para el mismo pago cuenta una vez
  com.sort((a, b) => b.creada_ms - a.creada_ms).forEach(c => { const t = VD_ACAD(c.ref); if (!t || visto.has(c.ref)) return; visto.add(c.ref); const a = ahoraChile(c.creada_ms);
    add(a.fecha, t, 'Transferencia', c.monto, ({ anual: 'Academia Anual', adultos: 'Academia Adultos', verano: 'Academia de Verano' })[t] + ' · comprobante', a.hora); });
  const lista = Object.values(dias).sort((a, b) => a.fecha < b.fecha ? 1 : -1);
  const orden = (a, b) => (b.hora || '').localeCompare(a.hora || '') || b.monto - a.monto;
  lista.forEach(x => { x.lista.sort(orden); x.veranoLista.sort(orden); });
  const sumar = k => lista.reduce((o, x) => { Object.keys(x[k]).forEach(t => o[t] = (o[t] || 0) + x[k][t]); return o; }, {});
  return { mes, hoy, desde: PANEL_DESDE, total: lista.reduce((t, x) => t + x.total, 0), verano: lista.reduce((t, x) => t + x.verano, 0), tipos: sumar('tipos'), medios: sumar('medios'), dias: lista };
}
/** Isidora (1-1-2027): "la venta del día corresponde a todo lo ingresado ese día, no solo las clases que se hicieron ese día".
 *  Lo hecho cada día: cada clase particular en el día de la clase (con su valor completo, aunque se haya pagado antes o falte pagar;
 *  la de un pack vale el pack dividido por sus clases), cada renta el día que salió y la tienda el día de la venta.
 *  Las academias (Anual, Adultos, Verano) no tienen "clase del día": van aparte con lo que pagaron ese día.
 *  Ganancia de clases = clases del día − pago a los instructores de esas clases (Isidora: "no solo lo que vendimos, sino lo que ganamos").
 *  Cada día se compara con el mismo día de la semana del año anterior (364 días antes: viernes con viernes) y, al abrirlo, con la misma fecha. */
const HECHO_TIPO = m => m === 'Pack' ? 'Pack' : m === 'Gift card' ? 'Gift card' : m === 'Bono' ? 'Bono a favor' : m === 'Por pagar' || m === 'Falta pagar' || m === 'Link de pago' ? 'Falta pagar' : ({ pos: 'POS', efectivo: 'Efectivo', transferencia: 'Transferencia', online: 'Online' })[VD_GRUPO(m)] || '';
const HECHO_VACIO = f => ({ fecha: f, total: 0, tipos: {}, lista: [], instructores: 0, sinPago: 0, aparte: 0, aparteTipos: {}, aparteLista: [] });
/** Clases, rentas y tienda de cada día del mes (hasta hoy), en el día en que se hicieron. */
async function hechoBase(env, mes) {
  const db = env.DB, hoy = ahoraChile().fecha, desde = mes + '-01', hasta = mes + '-31' < hoy ? mes + '-31' : hoy, dias = {};
  if (!COBROS_TABLAS_OK) { await Promise.all([rnTablas(db), packTabla(db), colCobrada(db), veranoTabla(db), bonoTabla(db)]); COBROS_TABLAS_OK = true; }
  const dia = f => dias[f] = dias[f] || HECHO_VACIO(f);
  const add = (f, tipo, monto, que, como, hora) => { monto = Math.round(Number(monto) || 0); if (!monto || !f || f < desde || f > hasta || f < PANEL_DESDE) return;
    const x = dia(f); x.total += monto; x.tipos[tipo] = (x.tipos[tipo] || 0) + monto; x.lista.push({ tipo, monto, que: String(que || '').trim(), como: como || '', hora: hora || '' }); };
  const vacio = { results: [] }, q1 = (sql, ...b) => db.prepare(sql).bind(...b).all().catch(() => vacio);
  const [res, pks, ren, ven, bns] = (await Promise.all([
    q1("SELECT ref, nombre, fecha, hora, total, medio, pack, pago_instructor, instructores FROM reservas WHERE estado = 'pagada' AND fecha >= ? AND fecha <= ?", desde, hasta),
    q1("SELECT id, total, clases FROM packs"),
    q1("SELECT id, fecha, hora, monto, pago, nombre FROM rentas WHERE estado = 'activa' AND fecha >= ? AND fecha <= ?", desde, hasta),
    q1("SELECT id, fecha, hora, monto, pago, detalle, area FROM ventas WHERE estado = 'activa' AND fecha >= ? AND fecha <= ?", desde, hasta),
    q1("SELECT usos FROM bonos WHERE estado = 'activo'")
  ])).map(x => x.results || []);
  // Lo pagado con un bono a favor no está en el total de la clase / renta / venta: se suma para que cuente su valor completo.
  const bono = {}; bns.forEach(b => jsonLista(b.usos).forEach(u => { if (u && u.ref) bono[u.ref] = (bono[u.ref] || 0) + (Number(u.monto) || 0); }));
  const pack = {}; pks.forEach(p => pack[p.id] = p);
  res.forEach(r => { const p = r.pack && pack[r.pack], dePack = r.medio === 'Pack' && p;
    const monto = dePack ? (p.total || 0) / (p.clases || 1) : (r.total || 0) + (bono[r.ref] || 0);
    add(r.fecha, 'clases', monto, 'Clase ' + (r.nombre || ''), HECHO_TIPO(r.medio) || (bono[r.ref] ? 'Bono a favor' : ''), r.hora);
    const x = dias[r.fecha]; if (!x) return; const pi = Math.round(Number(r.pago_instructor) || 0); x.instructores += pi;
    const it = x.lista[x.lista.length - 1]; if (it && it.tipo === 'clases') it.instructor = pi;
    if (!pi && parseLista(r.instructores).length) x.sinPago++; }); // clase con instructor pero sin pago definido
  ren.forEach(x => add(x.fecha, 'rentas', (x.monto || 0) + (bono[x.id] || 0), 'Renta ' + (x.nombre || ''), HECHO_TIPO(x.pago), x.hora));
  ven.filter(x => x.area !== 'anual').forEach(x => add(x.fecha, x.area === 'renta' ? 'rentas' : 'tienda', (x.monto || 0) + (bono[x.id] || 0), x.detalle || 'Tienda', HECHO_TIPO(x.pago), x.hora));
  return dias;
}
async function hechoDias(env, mes) {
  const hoy = ahoraChile().fecha, desde = mes + '-01', hasta = mes + '-31' < hoy ? mes + '-31' : hoy;
  const [dias, pagos] = await Promise.all([hechoBase(env, mes), ventasDias(env, mes)]);
  const dia = f => dias[f] = dias[f] || HECHO_VACIO(f);
  // Academias: lo que pagaron ese día (mismo cálculo que "por día del pago").
  pagos.dias.forEach(d => d.lista.filter(i => i.tipo === 'anual' || i.tipo === 'adultos').concat(d.veranoLista).forEach(i => { const x = dia(d.fecha);
    x.aparte += i.monto; x.aparteTipos[i.tipo] = (x.aparteTipos[i.tipo] || 0) + i.monto; x.aparteLista.push(i); }));
  // El año anterior: mismo día de la semana (364 días antes) y la misma fecha (un 29 de febrero no tiene). Antes del Panel, de la planilla "Ventas Diarias 2026".
  const sem = f => sumarDias(f, -364), todos = diasEntre(desde, hasta);
  const antes = await totalesHechos(env, [...new Set(todos.map(sem).concat(todos.map(anioAntes).filter(Boolean)))]);
  const ref = f => f && f in antes ? Object.assign({ fecha: f }, antes[f]) : null;
  const lista = diasEntre(desde, hasta).filter(f => f >= PANEL_DESDE).map(f => { const x = dias[f] || HECHO_VACIO(f);
    x.ganancia = (x.tipos.clases || 0) - x.instructores; x.antes = ref(sem(f)); x.mismaFecha = ref(anioAntes(f));
    x.lista.sort((a, b) => (a.hora || '').localeCompare(b.hora || '') || b.monto - a.monto); return x; }).reverse();
  const sumar = k => lista.reduce((o, x) => { Object.keys(x[k]).forEach(t => o[t] = (o[t] || 0) + x[k][t]); return o; }, {});
  const conAntes = lista.every(x => x.antes);
  const suma = (k, l = lista) => l.reduce((t, x) => t + (k(x) || 0), 0);
  return { mes, hoy, desde: PANEL_DESDE, total: suma(x => x.total), ganancia: suma(x => x.ganancia), instructores: suma(x => x.instructores), sinPago: suma(x => x.sinPago), tipos: sumar('tipos'), aparte: sumar('aparteTipos'),
    antes: conAntes && lista.length ? { total: suma(x => x.antes.total), ganancia: suma(x => x.antes.ganancia), instructores: suma(x => x.antes.instructores), rentas: suma(x => x.antes.rentas), tienda: suma(x => x.antes.tienda), desde: lista[lista.length - 1].antes.fecha, hasta: lista[0].antes.fecha } : null, dias: lista };
}
const anioAntes = f => f.slice(5) === '02-29' ? '' : (+f.slice(0, 4) - 1) + f.slice(4);
const diasEntre = (a, b) => { const o = []; for (let f = a; f <= b; f = sumarDias(f, 1)) o.push(f); return o; };
/** De cada día pedido: total hecho (clases + rentas + tienda) y ganancia de clases (clases − instructores), del Panel o de la planilla 2026. Sin dato: el día no aparece. */
async function totalesHechos(env, fechas) {
  const o = {}, meses = new Set();
  fechas.forEach(f => { if (f >= PANEL_DESDE) meses.add(f.slice(0, 7)); else if (f >= '2026-01-01' && f <= '2026-06-30') { const v = VENTAS_2026[f] || [0, 0, 0, 0]; o[f] = { total: v[0] + v[1] + v[2], instructores: v[3], ganancia: v[0] - v[3], rentas: v[1], tienda: v[2] }; } });
  for (const m of meses) { const h = await hechoBase(env, m); fechas.filter(f => f.slice(0, 7) === m && f <= ahoraChile().fecha).forEach(f => { const x = h[f]; o[f] = { total: x ? x.total : 0, instructores: x ? x.instructores : 0, ganancia: x ? (x.tipos.clases || 0) - x.instructores : 0, rentas: x ? x.tipos.rentas || 0 : 0, tienda: x ? x.tipos.tienda || 0 : 0 }; }); }
  return o;
}
async function revisadosTabla(db) { await db.prepare("CREATE TABLE IF NOT EXISTS cuadres (fecha TEXT PRIMARY KEY, dt INTEGER NOT NULL DEFAULT 0, de INTEGER NOT NULL DEFAULT 0, nota TEXT NOT NULL DEFAULT '', por TEXT NOT NULL DEFAULT '', ms INTEGER NOT NULL DEFAULT 0)").run(); }
async function revisadosDe(db, desde, hasta) {
  await revisadosTabla(db); const o = {};
  (await db.prepare('SELECT * FROM cuadres WHERE fecha >= ? AND fecha <= ?').bind(desde, hasta).all()).results.forEach(c => o[c.fecha] = { dt: c.dt, de: c.de, nota: c.nota, por: c.por });
  return o;
}
/** Marca un día como revisado (op 'revisar', con nota y opcionalmente 'con' = el otro día de la misma venta) o lo vuelve a abrir (op 'abrir'). */
/** Plata aparte (Isidora 30-11): la plata del Verano no está en la cuenta de Storm (Mercado Pago de Isidora y efectivo).
 *  Solo se anota para no olvidarla: no es ingreso ni gasto y no se suma en Mi año. */
async function cajaAccion(env, q, d) {
  const db = env.DB;
  await db.prepare("CREATE TABLE IF NOT EXISTS caja (clave TEXT PRIMARY KEY, valor TEXT NOT NULL DEFAULT '{}', ms INTEGER NOT NULL DEFAULT 0, por TEXT NOT NULL DEFAULT '')").run();
  if (d.op === 'guardar') {
    const num = v => Math.max(0, Math.round(Number(String(v == null ? '' : v).replace(/\D/g, '')) || 0));
    const v = { mp: num(d.mp), efectivo: num(d.efectivo), nota: String(d.nota || '').trim().slice(0, 300) };
    await db.prepare('INSERT OR REPLACE INTO caja (clave, valor, ms, por) VALUES (?, ?, ?, ?)').bind('verano', JSON.stringify(v), Date.now(), await quienNombre(env, q.email)).run();
    await anotar(db, q, 'caja verano ' + v.mp + ' + ' + v.efectivo);
  }
  const r = await db.prepare("SELECT * FROM caja WHERE clave = 'verano'").first();
  let v = null; try { v = r ? JSON.parse(r.valor) : null; } catch (_) {}
  // Cobrado por adelantado (Isidora 30-11): clases particulares ya pagadas que son de un mes que viene. La plata ya está en el banco,
  // pero Finanzas la suma el mes de la clase. Packs no: esos se suman el mes en que se pagan.
  const finMes = ahoraChile().fecha.slice(0, 7) + '-31', grupos = {};
  (await db.prepare("SELECT * FROM reservas WHERE estado = 'pagada' AND fecha > ? AND medio NOT IN ('Por pagar', 'Pack')").bind(finMes).all()).results.forEach(x => {
    const m = partesPago(x).filter(p => p.medio && p.medio !== 'Por pagar').reduce((t, p) => t + p.monto, 0); if (!m) return;
    const k = x.nombre + '|' + x.fecha.slice(0, 7), g = grupos[k] = grupos[k] || { nombre: x.nombre, mes: x.fecha.slice(0, 7), desde: x.fecha, hasta: x.fecha, clases: 0, monto: 0 };
    g.clases++; g.monto += m; if (x.fecha < g.desde) g.desde = x.fecha; if (x.fecha > g.hasta) g.hasta = x.fecha;
  });
  const adelantos = Object.values(grupos).sort((a, b) => a.desde < b.desde ? -1 : 1);
  // Gift cards pagadas que aún no se usan (ni vencen): la plata está en el banco y entra a Finanzas el día de la clase.
  (await packsLista(db)).filter(k => esGift(k) && k.medio !== 'Por pagar' && k.quedan > 0 && !k.vencido)
    .forEach(k => adelantos.push({ nombre: k.nombre, gift: k.id, vence: k.vence, clases: k.quedan, monto: Math.round((k.total || 0) * k.quedan / (k.clases || 1)) }));
  return { ok: true, verano: v ? Object.assign(v, { fecha: ahoraChile(r.ms).fecha, por: r.por }) : null, adelantos };
}
async function tuuRevisar(env, q, d) {
  const db = env.DB, fecha = String(d.fecha || ''), con = String(d.con || '');
  if (!esFecha(fecha) || (con && !esFecha(con))) throw err('Falta el día.');
  const mes = fecha.slice(0, 7); await revisadosTabla(db);
  const fechas = [fecha].concat(con ? [con] : []);
  if (d.op === 'abrir') {
    const r = await db.prepare('SELECT nota FROM cuadres WHERE fecha = ?').bind(fecha).first(), m = r && /^Misma venta que el (\d\d)\/(\d\d)/.exec(r.nota);
    if (m) fechas.push(mes.slice(0, 4) + '-' + m[2] + '-' + m[1]); // si estaba unido, se abren los dos
    for (const f of fechas) await db.prepare('DELETE FROM cuadres WHERE fecha = ?').bind(f).run();
    await anotar(db, q, 'cuadre abierto ' + fechas.join(' '));
  } else {
    const ctl = {}; for (const f of fechas) Object.assign(ctl, Object.fromEntries((await tuuControl(env, f.slice(0, 7))).dias.map(x => [x.fecha, x])));
    const yo = await quienNombre(env, q.email), nota = String(d.nota || '').trim().slice(0, 300), dm = f => f.slice(8) + '/' + f.slice(5, 7);
    for (const f of fechas) { const x = ctl[f] || { dt: 0, de: 0 }, otra = fechas.find(g => g !== f);
      const n = (otra ? 'Misma venta que el ' + dm(otra) + (nota ? '. ' : '') : '') + nota;
      await db.prepare('INSERT OR REPLACE INTO cuadres (fecha, dt, de, nota, por, ms) VALUES (?, ?, ?, ?, ?, ?)').bind(f, x.dt || 0, x.de || 0, n, yo, Date.now()).run(); }
    await anotar(db, q, 'cuadre revisado ' + fechas.join(' '));
  }
  return tuuMes(env, mes);
}
/** Isidora (30-11): "esto se pagó otro día". Cambia el día de pago de una clase, renta, venta, pack o diferencia de clase
 *  (ej: renta 'Falta pagar' del 28/11 que se pagó el 30/11 junto con otra en una sola pasada por la máquina). */
async function tuuMover(env, q, d) {
  await moverPago(env, q, d);
  return tuuMes(env, String(d.mes || String(d.fecha || '').slice(0, 7)));
}
/** Cambia el día de pago (tipo = renta, venta, pack, clase, saldo o verano). Devuelve el día que tenía antes. Lo usan Plata y Cerrar el día. */
async function moverPago(env, q, d) {
  if (q.rol !== 'admin') throw err('Solo los administradores.');
  const db = env.DB, fecha = String(d.fecha || ''), id = String(d.id || ''), hoy = ahoraChile().fecha;
  if (!esFecha(fecha) || fecha < PANEL_DESDE || fecha > hoy) throw err('Ese día no sirve.');
  await rnTablas(db); await packTabla(db);
  let antes = '';
  if (d.tipo === 'renta') { const x = await db.prepare('SELECT * FROM rentas WHERE id = ?').bind(id).first(); if (!x || ['Falta pagar', 'Link de pago'].includes(x.pago)) throw err('No encontramos esa renta pagada.'); antes = x.pagado || x.fecha; await db.prepare('UPDATE rentas SET pagado = ? WHERE id = ?').bind(fecha, id).run(); }
  else if (d.tipo === 'venta') { const x = await db.prepare('SELECT * FROM ventas WHERE id = ?').bind(id).first(); if (!x) throw err('No encontramos esa venta.'); antes = x.fecha; await db.prepare('UPDATE ventas SET fecha = ? WHERE id = ?').bind(fecha, id).run(); }
  else if (d.tipo === 'pack') { const x = await db.prepare('SELECT * FROM packs WHERE id = ?').bind(id).first(); if (!x) throw err('No encontramos ese pack.'); antes = x.fecha_pago; await db.prepare('UPDATE packs SET fecha_pago = ? WHERE id = ?').bind(fecha, id).run(); }
  else if (d.tipo === 'clase') { await colCobrada(db); const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(id).first(); if (!r || r.estado !== 'pagada' || r.medio === 'Por pagar') throw err('No encontramos esa clase pagada.'); antes = diaCobro(r); await db.prepare('UPDATE reservas SET cobrada = ? WHERE ref = ?').bind(fecha, id).run(); }
  else if (d.tipo === 'saldo') { const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(id).first(), sl = r ? saldosDe(r) : [], x = sl[Number(d.i)]; if (!x) throw err('No encontramos esa diferencia.'); antes = x.pagado; x.pagado = fecha; await db.prepare('UPDATE reservas SET saldos = ? WHERE ref = ?').bind(JSON.stringify(sl), id).run(); }
  else if (d.tipo === 'verano') { await veranoTabla(db); const x = await db.prepare('SELECT * FROM verano_cobros WHERE ref = ?').bind(id).first(); if (!x) throw err('No encontramos esa inscripción.'); antes = x.fecha; await db.prepare('UPDATE verano_cobros SET fecha = ? WHERE ref = ?').bind(fecha, id).run(); }
  else throw err('Esto no se puede mover.');
  await anotar(db, q, 'pago movido ' + d.tipo + ' ' + id + ' ' + antes + ' → ' + fecha);
  return antes;
}
/** Cierre del día: lo anotado con POS y lo de la máquina que no se juntan (mismo orden que en la app: primero iguales, después dos anotados = una pasada). */
function sobrantesPOS(an, mq) {
  an = an.map(x => Object.assign({}, x)); mq = mq.map(x => Object.assign({}, x));
  mq.forEach(m => { const a = an.find(x => !x.par && x.monto === m.monto); if (a) a.par = m.par = 1; });
  mq.filter(m => !m.par).forEach(m => { const l = an.filter(x => !x.par); for (let i = 0; i < l.length && !m.par; i++) for (let j = i + 1; j < l.length; j++) if (l[i].monto + l[j].monto === m.monto) { l[i].par = l[j].par = m.par = 1; break; } });
  return { an, mq };
}
/** Todo lo de la tarjeta "Ventas de la máquina Tuu" del mes. */
async function tuuMes(env, m, forzar) {
  const r = await tuuResumen(env, m, !!forzar);
  try { r.control = await tuuControl(env, m); } catch (x) { console.error(x); }
  try { r.boletas = await boletasMes(env, m); } catch (x) { console.error(x); }
  return r;
}
// ---------- Cierre del día (Isidora 23-11): la recepción cuenta la caja y confirma que todo está anotado ----------
// Isidora (13-12): la caja en efectivo se arrastra de un día a otro. Al cerrar se cuenta TODO el efectivo de la caja y se compara con
// lo que debería haber: lo que quedó al cerrar el último día + el efectivo anotado desde entonces − lo sacado de la caja chica − los retiros.
// Retiros: solo Isidora. Ella dice cuánto queda en la caja, queda avisado en Notas y la caja sigue desde ese monto.
async function cierreTabla(db) {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS cierres (fecha TEXT PRIMARY KEY, ms INTEGER NOT NULL, por TEXT NOT NULL DEFAULT '', tarjeta INTEGER NOT NULL DEFAULT 0, tuu INTEGER NOT NULL DEFAULT 0, efectivo INTEGER NOT NULL DEFAULT 0, contado INTEGER NOT NULL DEFAULT 0, transferencia INTEGER NOT NULL DEFAULT 0, nota TEXT NOT NULL DEFAULT '')"),
    db.prepare("CREATE TABLE IF NOT EXISTS caja_mov (id TEXT PRIMARY KEY, fecha TEXT NOT NULL, ms INTEGER NOT NULL, tipo TEXT NOT NULL, monto INTEGER NOT NULL DEFAULT 0, queda INTEGER NOT NULL DEFAULT 0, area TEXT NOT NULL DEFAULT '', nota TEXT NOT NULL DEFAULT '', por TEXT NOT NULL DEFAULT '', por_email TEXT NOT NULL DEFAULT '', plata INTEGER NOT NULL DEFAULT 0, estado TEXT NOT NULL DEFAULT 'activa')")
  ]);
  // caja = lo que debería haber en la caja (todo el efectivo) al cerrar; -1 = primera vez (no había con qué comparar). total = 1: se contó toda la caja.
  let nueva = false;
  for (const c of ['caja INTEGER NOT NULL DEFAULT -1', 'total INTEGER NOT NULL DEFAULT 0']) { try { await db.prepare('ALTER TABLE cierres ADD COLUMN ' + c).run(); nueva = true; } catch (_) {} }
  // Isidora (13-12): ese día ya se anotó el total que había en la caja. Ese cierre es el punto de partida (una sola vez, al crear las columnas).
  if (nueva) await db.prepare("UPDATE cierres SET total = 1, caja = -1 WHERE fecha = '2026-12-13' AND total = 0").run();
}
let CIERRE_TABLA_OK = false;
const cierreListo = async db => { if (!CIERRE_TABLA_OK) { await cierreTabla(db); CIERRE_TABLA_OK = true; } };
/** Diferencia de efectivo de un cierre: caja completa contra lo que debería haber; los cierres antiguos (antes del 13-12) solo el efectivo del día. */
const difEfectivo = c => c.total ? (c.caja >= 0 ? c.contado - c.caja : 0) : c.contado - c.efectivo;
async function cierresDe(db, desde, hasta) {
  await cierreListo(db); const o = {};
  (await db.prepare('SELECT * FROM cierres WHERE fecha >= ? AND fecha <= ?').bind(desde, hasta).all()).results.forEach(c => o[c.fecha] = { por: c.por, tarjeta: c.tarjeta, tuu: c.tuu, efectivo: c.efectivo, contado: c.contado, nota: c.nota, total: !!c.total, caja: c.total && c.caja >= 0 ? c.caja : null, de: difEfectivo(c), diferencia: (c.tuu - c.tarjeta) + difEfectivo(c) });
  return o;
}
/** Lo que debería haber en la caja al cerrar el día `fecha` (ahora = en este momento, para un retiro).
 *  Parte del último cierre en que se contó toda la caja (antes de ese día; o ese mismo día si es "ahora"), o del monto inicial que dio Isidora. */
async function cajaEsperada(db, fecha, ahora, recerrar) {
  await cierreListo(db);
  const ult = await db.prepare('SELECT fecha, ms, contado, por FROM cierres WHERE total = 1 AND fecha ' + (ahora ? '<=' : '<') + ' ? ORDER BY fecha DESC LIMIT 1').bind(fecha).first();
  let base = null, desde = '', baseMs = 0, de = null;
  if (ult) { base = ult.contado; desde = sumarDias(ult.fecha, 1); baseMs = ult.ms; de = { tipo: 'cierre', fecha: ult.fecha, por: ult.por, monto: ult.contado }; }
  else {
    const ini = await db.prepare("SELECT * FROM caja_mov WHERE tipo = 'inicio' AND estado = 'activa' AND fecha <= ? ORDER BY ms DESC LIMIT 1").bind(fecha).first();
    if (!ini) return { esperado: null };
    base = ini.monto; desde = ini.fecha; baseMs = ini.ms - 1; de = { tipo: 'inicio', fecha: ini.fecha, por: ini.por, monto: ini.queda };
  }
  // Isidora (29-12): en un día ya cerrado solo cuenta lo anotado antes de cerrar (lo de después pasa al día siguiente).
  const cerro = ahora || recerrar ? null : await db.prepare('SELECT ms FROM cierres WHERE fecha = ?').bind(fecha).first(), hastaMs = cerro ? cerro.ms : 9e15;
  const [cob, movs] = await Promise.all([
    desde <= fecha ? cobrosPanel(db, desde, fecha) : {},
    db.prepare("SELECT * FROM caja_mov WHERE estado = 'activa' AND tipo IN ('gasto', 'retiro') AND ms > ? AND ms <= ? AND fecha <= ? ORDER BY ms").bind(baseMs, hastaMs, fecha).all()
  ]);
  const dias = Object.keys(cob).filter(f => f >= desde && f <= fecha && cob[f].efectivo).sort().map(f => ({ fecha: f, monto: cob[f].efectivo }));
  const efectivo = dias.reduce((t, x) => t + x.monto, 0), lista = movs.results.map(m => ({ id: m.id, tipo: m.tipo, fecha: m.fecha, monto: m.monto, queda: m.queda, area: m.area, nota: m.nota, por: m.por }));
  const gastos = lista.filter(m => m.tipo === 'gasto').reduce((t, m) => t + m.monto, 0), retiros = lista.filter(m => m.tipo === 'retiro').reduce((t, m) => t + m.monto, 0);
  return { esperado: base + efectivo - gastos - retiros, de: Object.assign(de, { base }), efectivo, dias, gastos, retiros, movs: lista };
}
/** Solo Isidora hace retiros de la caja. */
const esIsidora = async (env, q) => q.rol === 'admin' && await quienNombre(env, q.email) === 'Isidora';
const AREAS_CAJA = { Escuela: 'Escuela', Rentas: 'Rentas', Surfshop: 'Surf Shop', Casa: 'Casa Storm', Verano: 'Academia de Verano', Anual: 'Academia Anual' };
async function cajaAvisar(db, t, yo, email, texto, para) {
  await rnTablas(db);
  await db.prepare("INSERT INTO notas (id, creada_ms, por, tipo, texto, importante, para, por_email) VALUES (?, ?, ?, 'aviso', ?, 1, ?, ?)").bind(nuevoId('N', t), Date.now(), yo, texto, para, email).run();
}
async function cierreAccion(env, q, d) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción y los administradores cierran el día.');
  // Isidora (7-12): también se puede cerrar un día anterior (hasta 7 días atrás), por si quedó sin cerrar.
  const db = env.DB, t = ahoraChile(), desdeC = sumarDias(t.fecha, -6), fecha = esFecha(String(d.fecha || '')) ? d.fecha : t.fecha;
  if (fecha > t.fecha || fecha < desdeC) throw err('Solo se puede cerrar hoy o uno de los últimos 7 días.');
  const clp = n => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('es-CL'), pesos = v => Math.round(Number(String(v == null ? '' : v).replace(/\D/g, '')) || 0);
  await cierreListo(db);
  // Sacar plata de la caja chica (recepción o Isidora): se descuenta de la caja y queda como gasto en Plata.
  if (d.op === 'gasto') {
    const monto = pesos(d.monto), nota = String(d.nota || '').trim().slice(0, 200), area = AREAS_CAJA[d.area] ? d.area : '';
    if (!monto) throw err('Escribe cuánto sacaste de la caja.');
    if (nota.length < 2) throw err('Escribe en qué se usó.');
    if (!area) throw err('Elige de qué área es el gasto.');
    const yo = await quienNombre(env, q.email), id = nuevoId('CJ', t);
    await db.prepare("INSERT INTO caja_mov (id, fecha, ms, tipo, monto, area, nota, por, por_email) VALUES (?, ?, ?, 'gasto', ?, ?, ?, ?, ?)").bind(id, t.fecha, Date.now(), monto, area, nota, yo, q.email).run();
    const enPlata = await finMovimiento(env, 'gasto', area, 'Caja chica: ' + nota + ' (' + yo + ')', monto, 'caja-' + id);
    if (enPlata) await db.prepare('UPDATE caja_mov SET plata = 1 WHERE id = ?').bind(id).run();
    else await cajaAvisar(db, t, yo, q.email, 'Gasto de caja chica ' + clp(monto) + ' (' + nota + ', ' + AREAS_CAJA[area] + ') no se pudo anotar solo en Plata. Anótalo a mano.', 'isidora');
    await anotar(db, q, 'caja chica ' + id + ' ' + monto);
  }
  if (d.op === 'borrar-gasto') {
    const m = await db.prepare("SELECT * FROM caja_mov WHERE id = ? AND tipo = 'gasto' AND estado = 'activa'").bind(String(d.id || '')).first();
    if (!m) throw err('Ese gasto ya no está.');
    if (q.rol !== 'admin' && m.fecha !== t.fecha) throw err('Solo se puede borrar un gasto de hoy. Pídele a Isidora que lo borre.');
    const yo = await quienNombre(env, q.email);
    await db.prepare("UPDATE caja_mov SET estado = 'borrada' WHERE id = ?").bind(m.id).run();
    if (m.plata && !(await esIsidora(env, q))) await cajaAvisar(db, t, yo, q.email, yo + ' borró el gasto de caja chica ' + clp(m.monto) + ' (' + m.nota + '). Bórralo también en Plata > Este mes.', 'isidora');
    await anotar(db, q, 'caja chica borrada ' + m.id);
  }
  // Isidora (29-12): borrar un retiro mal anotado (solo ella). También se borra el aviso que salió en Notas.
  if (d.op === 'borrar-retiro') {
    if (!(await esIsidora(env, q))) throw err('Solo Isidora puede borrar un retiro.');
    const m = await db.prepare("SELECT * FROM caja_mov WHERE id = ? AND tipo = 'retiro' AND estado = 'activa'").bind(String(d.id || '')).first();
    if (!m) throw err('Ese retiro ya no está.');
    await db.prepare("UPDATE caja_mov SET estado = 'borrada' WHERE id = ?").bind(m.id).run();
    try { await rnTablas(db); await db.prepare("UPDATE notas SET estado = 'borrada' WHERE tipo = 'aviso' AND para = 'equipo' AND por_email = ? AND creada_ms >= ? AND creada_ms <= ? AND texto LIKE '%En la caja quedan%'").bind(m.por_email, m.ms, m.ms + 15000).run(); } catch (x) { console.error(x); }
    await anotar(db, q, 'caja retiro borrado ' + m.id);
  }
  // Retiro (solo Isidora). Isidora (29-12): dice cuánto saca (o deja) y la app calcula cuánto queda; también se puede anotar en cualquier momento, sin cerrar el día.
  // Se avisa a las recepcionistas. (Antes decía cuánto queda: sigue funcionando con "queda".)
  if (d.op === 'retiro') {
    if (!(await esIsidora(env, q))) throw err('Solo Isidora puede sacar plata de la caja.');
    const e = await cajaEsperada(db, t.fecha, true), porMonto = d.sale != null && String(d.sale).trim() !== '';
    if (porMonto && e.esperado != null) { const s = pesos(d.sale); if (!s) throw err('Escribe cuánta plata ' + (d.deja ? 'dejas en' : 'sacas de') + ' la caja.'); d.queda = e.esperado + (d.deja ? s : -s); }
    if (d.queda == null || String(d.queda).trim() === '') throw err('Escribe cuánto queda en la caja.');
    const queda = typeof d.queda === 'number' ? d.queda : pesos(d.queda), nota = String(d.nota || '').trim().slice(0, 200), yo = await quienNombre(env, q.email), id = nuevoId('CJ', t);
    if (queda < 0) throw err('No puedes sacar más de lo que debería haber en la caja (' + clp(e.esperado) + ').');
    if (e.esperado == null) { // primera vez: este es el monto con que parte la caja (se descuenta el efectivo anotado hoy, que se suma solo)
      const hoyEf = ((await cobrosPanel(db, t.fecha, t.fecha))[t.fecha] || {}).efectivo || 0;
      await db.prepare("INSERT INTO caja_mov (id, fecha, ms, tipo, monto, queda, nota, por, por_email) VALUES (?, ?, ?, 'inicio', ?, ?, ?, ?, ?)").bind(id, t.fecha, Date.now(), queda - hoyEf, queda, nota, yo, q.email).run();
      await cajaAvisar(db, t, yo, q.email, 'Caja en efectivo: desde ahora la caja parte con ' + clp(queda) + '. Al cerrar el día se cuenta todo el efectivo de la caja.' + (nota ? '\n· ' + nota : ''), 'equipo');
    } else {
      const sale = e.esperado - queda;
      await db.prepare("INSERT INTO caja_mov (id, fecha, ms, tipo, monto, queda, nota, por, por_email) VALUES (?, ?, ?, 'retiro', ?, ?, ?, ?, ?)").bind(id, t.fecha, Date.now(), sale, queda, nota, yo, q.email).run();
      await cajaAvisar(db, t, yo, q.email, (sale > 0 ? 'Isidora sacó ' + clp(sale) + ' de la caja.' : sale < 0 ? 'Isidora dejó ' + clp(-sale) + ' en la caja.' : 'Isidora revisó la caja.') + ' En la caja quedan ' + clp(queda) + '.' + (nota ? '\n· ' + nota : ''), 'equipo');
    }
    await anotar(db, q, 'caja retiro ' + id + ' queda ' + queda);
  }
  // Isidora (1-1): un pago anotado otro día que el que pasó por la máquina (ej: renta cobrada ayer y anotada hoy). Solo administradores;
  // el día se elige entre los de Cerrar el día. Si esos días ya se cerraron, su tarjeta anotada se pone al día.
  let movido = null;
  if (d.op === 'mover') {
    if (q.rol !== 'admin') throw err('Solo Isidora puede cambiar el día de un pago. Avísale.');
    const a = String(d.a || '');
    if (!esFecha(a) || a < desdeC || a > t.fecha) throw err('Elige uno de los últimos 7 días.');
    movido = [await moverPago(env, q, { tipo: d.tipo, id: d.id, i: d.i, fecha: a }), a];
  }
  // Una sola vuelta para los 7 días (antes se calculaba el día y después de nuevo los 7 días, una consulta tras otra).
  const det = {}, [ps, ts] = await Promise.all([cobrosPanel(db, desdeC, t.fecha), tuuTarjetaDias(db, desdeC, t.fecha, det)]);
  const p = ps[fecha] || { tarjeta: 0, efectivo: 0, transferencia: 0 }, tuu = ts[fecha] || 0;
  let caja = await cajaEsperada(db, fecha, false);
  if (d.op === 'cerrar') {
    const contado = pesos(d.contado);
    if (d.contado == null || String(d.contado).trim() === '') throw err('Escribe cuánta plata en efectivo hay en la caja (todo lo que hay).');
    if (await db.prepare('SELECT 1 FROM cierres WHERE fecha = ?').bind(fecha).first()) caja = await cajaEsperada(db, fecha, false, true); // cerrar de nuevo: cuenta también lo anotado después del cierre anterior
    const yo = await quienNombre(env, q.email), nota = String(d.nota || '').trim().slice(0, 300), esp = caja.esperado;
    await db.prepare('INSERT OR REPLACE INTO cierres (fecha, ms, por, tarjeta, tuu, efectivo, contado, transferencia, nota, caja, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)').bind(fecha, Date.now(), yo, p.tarjeta, tuu, p.efectivo, contado, p.transferencia, nota, esp == null ? -1 : esp).run();
    const dt = tuu - p.tarjeta, de = esp == null ? 0 : contado - esp;
    if (dt || de) { // no calza: queda un aviso importante en Notas para Isidora
      const txt = 'Cierre del ' + fecha.slice(8) + '/' + fecha.slice(5, 7) + ' no calza (' + yo + '):' + (dt ? '\n· Tarjeta: máquina ' + clp(tuu) + ', anotado ' + clp(p.tarjeta) + ' (' + (dt > 0 ? 'falta anotar ' + clp(dt) : 'anotado de más ' + clp(-dt)) + ')' : '') + (de ? '\n· Efectivo: en la caja hay ' + clp(contado) + ', debería haber ' + clp(esp) + ' (' + (de > 0 ? 'sobran ' + clp(de) : 'faltan ' + clp(-de)) + ')' : '') + (nota ? '\n· Nota: ' + nota : '');
      await cajaAvisar(db, t, yo, q.email, txt, 'isidora');
    }
    await anotar(db, q, 'cierre ' + fecha + (dt || de ? ' no calza' : ' ok'));
  }
  // los últimos 7 días: si se cerraron y si tuvieron cobros (para marcar los que quedaron sin cerrar)
  // si el día ya se cerró, se muestra lo que debía haber cuando se cerró (lo de después cuenta para el día siguiente)
  // Isidora (17-12): si no calza, ver qué se anotó con POS y qué pasó por la máquina, cosa por cosa.
  if (movido) for (const f of new Set(movido)) if (f && f >= desdeC) await db.prepare('UPDATE cierres SET tarjeta = ? WHERE fecha = ?').bind((ps[f] || {}).tarjeta || 0, f).run();
  const cs = await cierresDe(db, desdeC, t.fecha), c = cs[fecha] || null;
  const dias = []; for (let f = t.fecha; f >= desdeC; f = sumarDias(f, -1)) { const x = ps[f] || {}; dias.push({ fecha: f, cerrado: !!cs[f], mov: !!((x.tarjeta || 0) + (x.efectivo || 0) + (x.transferencia || 0) + (ts[f] || 0)) }); }
  // Isidora (1-1): lo que no se junta con la máquina, y si calza con algo suelto de otro día (el más cercano), se propone pasarlo.
  const sob = {}; for (let f = t.fecha; f >= desdeC; f = sumarDias(f, -1)) sob[f] = sobrantesPOS((ps[f] || {}).pos || [], det[f] || []);
  const otros = Object.keys(sob).filter(f => f !== fecha).sort((x, y) => Math.abs(Date.parse(x) - Date.parse(fecha)) - Math.abs(Date.parse(y) - Date.parse(fecha)));
  const yaUsado = new Set(), buscar = (lado, monto) => { for (const f of otros) { const k = sob[f][lado].findIndex((x, i) => !x.par && x.monto === monto && !yaUsado.has(f + lado + i) && (lado === 'mq' || x.tipo)); if (k >= 0) { yaUsado.add(f + lado + k); return Object.assign({ fecha: f }, sob[f][lado][k]); } } return null; };
  const anotado = sob[fecha].an.map(x => { const o = { que: x.que, monto: x.monto }; if (x.tipo) Object.assign(o, { tipo: x.tipo, id: x.id }, x.i != null ? { i: x.i } : {}); const m = !x.par && x.tipo && buscar('mq', x.monto); if (m) o.otro = { fecha: m.fecha, hora: m.hora, que: m.que }; return o; });
  const maquina = sob[fecha].mq.map(x => { const o = { hora: x.hora, monto: x.monto, que: x.que }; const a = !x.par && buscar('an', x.monto); if (a) o.otro = Object.assign({ fecha: a.fecha, que: a.que, tipo: a.tipo, id: a.id }, a.i != null ? { i: a.i } : {}); return o; });
  // Isidora (29-12): lo sacado o dejado después de cerrar hoy se ve aparte (y se puede borrar), con lo que debería haber ahora.
  let ahora = null, despues = [];
  if (fecha === t.fecha) { const a = await cajaEsperada(db, t.fecha, true); ahora = a.esperado; if (c) despues = a.movs || []; } // hoy ya cerrado: parte del cierre de hoy, así que sus movimientos son los de después
  return { ok: true, fecha, hoy: t.fecha, tarjeta: p.tarjeta, efectivo: p.efectivo, transferencia: p.transferencia, tuu, anotado, maquina, cierre: c, dias, caja, ahora, despues, isidora: await esIsidora(env, q), admin: q.rol === 'admin', areas: AREAS_CAJA };
}

// ---------- Inscribir en Verano desde la recepción (Isidora 2-12) ----------
// La recepcionista inscribe desde el PC y cobra con la máquina Tuu (POS), en efectivo o por transferencia. El programa de la planilla Verano calcula el total
// (precios, códigos, hermanos, cupos y derecho de admisión) y anota la inscripción igual que una de la web (Pagos + Inscripciones + correo).
// Aquí queda el cobro (tabla verano_cobros) para que calce el Cierre del día. En Finanzas el Verano se sigue leyendo de su planilla.
const VERANO_API = 'https://script.google.com/macros/s/AKfycbzSHDu8whWWNwq-EFwaWqwKOtyU5pnyPuixutUI8sd5twFaTjDibN11TA3bMH_UddTo/exec';
const VERANO_PAGOS = ['POS', 'Efectivo', 'Transferencia']; // Isidora 3-12: también transferencia
async function veranoTabla(db) { await db.prepare("CREATE TABLE IF NOT EXISTS verano_cobros (ref TEXT PRIMARY KEY, ms INTEGER NOT NULL, fecha TEXT NOT NULL, hora TEXT NOT NULL, monto INTEGER NOT NULL DEFAULT 0, pago TEXT NOT NULL DEFAULT '', detalle TEXT NOT NULL DEFAULT '', por TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'activa')").run(); }
async function veranoLista(db) {
  await veranoTabla(db);
  return (await db.prepare("SELECT * FROM verano_cobros WHERE estado = 'activa' AND fecha >= ? ORDER BY ms DESC LIMIT 200").bind(ahoraChile(Date.now() - 30 * 86400000).fecha).all()).results
    .map(x => ({ ref: x.ref, fecha: x.fecha, hora: x.hora, monto: x.monto, pago: x.pago, detalle: x.detalle, por: x.por }));
}
async function veranoAccion(env, q, d) {
  if (!['admin', 'recepcion'].includes(q.rol)) throw err('Solo la recepción y los administradores inscriben en Verano.');
  if (!env.CLAVE_WEB) throw err('Falta configurar la clave del Panel.');
  // Isidora 30-12: semanas sin cupos (las mismas que ve la web), para marcarlas "Sin cupos" en el formulario de la recepción.
  if (d.op === 'cupos') {
    try { const r = await fetch(env.VERANO_API || VERANO_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'cupos' }), redirect: 'follow' }); const j = await r.json(); return { ok: true, llenas: Array.isArray(j.llenas) ? j.llenas.map(String) : [] }; }
    catch (_) { return { ok: true, llenas: [] }; }
  }
  const db = env.DB, op = d.op === 'inscribir' ? 'inscribir' : 'cotizar', yo = await quienNombre(env, q.email);
  if (op === 'inscribir' && !VERANO_PAGOS.includes(d.pago) && Number(d.total) > 0) throw err('Elige cómo pagó.');
  const t = v => String(v == null ? '' : v).trim().slice(0, 120);
  const ap = d.apoderado || {};
  const datos = { op, por: yo, clave: t(d.clave), pago: t(d.pago), total: Math.round(Number(d.total) || 0), codigo: t(d.codigo), acepta: !!d.acepta, correo: t(d.correo).toLowerCase(),
    apoderado: { nombre: t(ap.nombre), rut: t(ap.rut), telefono: t(ap.telefono), emergenciaNombre: t(ap.emergenciaNombre), emergenciaTel: t(ap.emergenciaTel) },
    alumnos: (Array.isArray(d.alumnos) ? d.alumnos : []).slice(0, 8).map(a => ({ nombre: t(a.nombre), nac: t(a.nac), nivel: t(a.nivel), modo: a.modo === 'mes' ? 'mes' : 'semana',
      semanas: (Array.isArray(a.semanas) ? a.semanas : []).map(String).slice(0, 8), meses: (Array.isArray(a.meses) ? a.meses : []).map(String).slice(0, 2),
      tabla: a.tabla ? 'arriendo' : '', traje: a.traje ? 'arriendo' : '', salud: t(a.salud) })) };
  // JSON solo con caracteres ASCII (tildes y ñ como \uXXXX): así la firma calza igual en Cloudflare y en Apps Script.
  const txt = JSON.stringify(datos).replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const ts = String(Math.floor(Date.now() / 1000));
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.CLAVE_WEB), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('recepcion|' + ts + '|' + txt)))].map(b => b.toString(16).padStart(2, '0')).join('');
  let j = null;
  try { const r = await fetch(env.VERANO_API || VERANO_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'recepcion', ts, firma, datos: txt }), redirect: 'follow' }); j = await r.json(); } catch (_) {}
  if (!j) throw err('La planilla del Verano no respondió. Intenta de nuevo en un momento.');
  if (!j.ok) throw err(j.error === 'Acción desconocida' ? 'Falta pegar el programa nuevo del Verano en la planilla (avísale a Isidora).' : j.error === 'Firma' ? 'No se pudo confirmar. Intenta de nuevo.' : j.error || 'No se pudo inscribir.');
  if (op === 'inscribir' && j.ref) {
    await veranoTabla(db);
    const a = ahoraChile(), nombres = [...new Set((j.lineas || []).map(l => String(l.alumno || '').split(' ')[0]))].join(', ');
    if (j.total > 0) await db.prepare('INSERT OR IGNORE INTO verano_cobros (ref, ms, fecha, hora, monto, pago, detalle, por) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(j.ref, Date.now(), a.fecha, a.hora, j.total, datos.pago, 'Academia de Verano · ' + nombres, yo).run();
    await anotar(db, q, 'verano inscrito ' + j.ref + ' ' + j.total + ' ' + datos.pago);
    j.verano = await veranoLista(db);
  }
  return j;
}

/** Anota cómo pagaron una diferencia pendiente (POS, transferencia, efectivo, factura). */
async function cobrarSaldo(env, q, d) {
  const db = env.DB, r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r) throw err('No encontramos la reserva.');
  const sl = saldosDe(r), i = Number(d.i);
  if (!sl[i]) throw err('Esa diferencia ya no está.');
  if (!['POS', 'Transferencia', 'Efectivo', 'Factura'].includes(d.medio)) throw err('Elige cómo pagó.');
  sl[i].medio = d.medio; sl[i].pagado = ahoraChile().fecha;
  await db.prepare('UPDATE reservas SET saldos = ? WHERE ref = ?').bind(JSON.stringify(sl), r.ref).run();
  await anotar(db, q, 'saldo ' + r.ref + ' ' + d.medio);
  return panel(env, q);
}
async function editar(env, q, d, ctx) {
  const db = env.DB, a = await ajustes(db);
  const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r) throw err('No encontramos la reserva.');
  const fecha = d.fecha ? String(d.fecha) : r.fecha, hora = d.hora ? normHora(d.hora) : r.hora;
  if (!esFecha(fecha) || !hora) throw err('Revisa el día y la hora.');
  const ins = Array.isArray(d.instructores) && d.instructores.length ? [...new Set(d.instructores.map(String))] : parseLista(r.instructores);
  const lista = (await instructores(db)).map(i => i.nombre);
  if (ins.some(i => !lista.includes(i))) throw err('Ese instructor no está en la Escuela.');
  // Isidora 28-12: si cambia cuántos instructores van, se revisa el tope y la diferencia de precio queda por cobrar (o a favor)
  const nAntes = parseLista(r.instructores).length, menores = r.menores || 0;
  let total = r.total, saldos = null;
  if (ins.length !== nAntes) {
    if (ins.length > nAntes) revisarInstructores(a, ins.length, r.personas, menores, r.ninos || 0, r.nivel);
    const dif = esGift(r.pack) ? 0 : cotizar(a, r.personas, menores, r.ninos || 0, r.nivel, ins.length).precio - cotizar(a, r.personas, menores, r.ninos || 0, r.nivel, nAntes).precio;
    if (dif && r.estado === 'pendiente') throw err('Esta clase espera su pago por link. Cancélala y anótala de nuevo con ' + ins.length + ' instructor' + (ins.length === 1 ? '' : 'es') + '.');
    if (dif) { total = Math.max(0, (r.total || 0) + dif); saldos = saldosNuevos(r, total); }
  }
  const fijo = r.estado === 'pagada' || r.estado === 'revisar' ? 0 : Date.now() + a.retencionMin * 60000;
  const st = [db.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref)], fz = forzados(d);
  // quien ya estaba en la clase a esa misma hora la conserva (pudo quedar puesto "igual" encima de otra)
  if (fecha === r.fecha && hora === r.hora) enClase(r).forEach(i => fz.add(i));
  ins.forEach(i => bloquesDe(hora, durDe(a, r)).forEach(b => st.push(insBloque(db, fz.has(i)).bind(i, fecha, b, r.ref, fijo))));
  const estadoNuevo = r.estado === 'revisar' && /instructor/.test(r.nota) ? 'pagada' : r.estado;
  let viejo = null; try { viejo = JSON.parse(r.pagos || 'null'); } catch (_) {}
  const pagos = repartirPago(a, await tarifas(db), r.personas, r.menores, r.ninos || 0, ins, manualDe(viejo), r.nivel);
  const ay = Object.assign({}, (viejo || {})._ayudantes || {}); ins.forEach(i => delete ay[i]); // si el ayudante pasa a instructor, queda solo como instructor
  if (Object.keys(ay).length) pagos._ayudantes = ay;
  Object.keys(ay).forEach(i => bloquesDe(hora, durDe(a, r)).forEach(b => st.push(insBloque(db, fz.has(i)).bind(i, fecha, b, r.ref, fijo))));
  st.push(db.prepare('UPDATE reservas SET fecha = ?, hora = ?, instructores = ?, estado = ?, pagos = ?, pago_instructor = ?, recordatorio = CASE WHEN fecha = ? THEN recordatorio ELSE 0 END WHERE ref = ?').bind(fecha, hora, JSON.stringify(ins), estadoNuevo, JSON.stringify(pagos), sumaPagos(pagos), fecha, r.ref));
  if (total !== r.total) st.push(db.prepare('UPDATE reservas SET total = ?, saldos = ? WHERE ref = ?').bind(total, JSON.stringify(saldos || saldosDe(r)), r.ref));
  try { await db.batch(st); }
  catch (x) { if (/UNIQUE|constraint/i.test(String(x.message))) throw err(Object.keys(ay).length ? 'Ese instructor o el ayudante ya tiene otra clase a esa hora.' : 'Ese instructor ya tiene otra clase a esa hora.'); throw x; }
  if (total !== r.total && r.estado === 'pagada' && r.medio !== 'Por pagar' && !r.pack) { const fav = (saldos || []).find(x => x.medio === 'favor'); await bonoFavor(db, r, r.nombre, r.telefono, r.correo, fav ? -fav.monto : 0); }
  await anotar(db, q, 'editar ' + r.ref + ' → ' + fecha + ' ' + hora + ' ' + ins.join(', ') + (total !== r.total ? ' total ' + total : ''));
  if ((r.estado === 'pagada' || r.estado === 'revisar') && !(await avisoEsperando(db, r.ref))) { // si su aviso aún espera, sale después con los datos nuevos
    const antes = parseLista(r.instructores), nuevos = ins.filter(i => !antes.includes(i)), salen = antes.filter(i => !ins.includes(i));
    const cuando = diaCorto(fecha) + ' · ' + hora, movida = fecha !== r.fecha || hora !== r.hora;
    tarea(ctx, (async () => {
      if (nuevos.length) await enviarPush(env, await correosDe(db, nuevos), 'Te asignaron una clase 🏄', cuando + '\n' + quienClase(r), r.ref);
      if (salen.length) { const cs = await correosDe(db, salen), txt = diaCorto(r.fecha) + ' · ' + r.hora + '\n' + quienClase(r);
        await Promise.all([enviarPush(env, cs, 'Ya no tienes esta clase', txt)].concat(cs.map(c => enviarCorreo(env, { to: c, subject: 'Ya no tienes esta clase · ' + diaCorto(r.fecha) + ', ' + r.hora,
          body: 'Hola,\n\nEsta clase particular ya no es tuya (la tomó otro instructor):\n' + txt + '\n\nEquipo Storm' })))); }
      const siguen = ins.filter(i => antes.includes(i));
      if (movida && siguen.length) await enviarPush(env, await correosDe(db, siguen), 'Clase cambiada de hora', 'Ahora: ' + cuando + '\n' + quienClase(r), r.ref);
    })());
  }
  return panel(env, q);
}
/** Saldos de una clase ya pagada cuando cambia su total: lo ya pagado se compara con el total nuevo; si falta, queda UNA diferencia
 *  por cobrar; si sobra, queda "a favor del cliente" (nunca un cobro). */
function saldosNuevos(r, total) {
  let saldos = saldosDe(r);
  if (r.estado === 'pagada' && r.medio !== 'Por pagar' && (total !== r.total || saldos.length)) {
    const base = (r.total || 0) - saldos.reduce((t, x) => t + (x.monto || 0), 0);
    const cobradas = saldos.filter(x => x.medio && x.medio !== 'favor'), pagado = base + cobradas.reduce((t, x) => t + (x.monto || 0), 0);
    const antes = saldos.find(x => !x.medio);
    saldos = cobradas.slice();
    if (total > pagado) saldos.push({ monto: total - pagado, medio: '', fecha: antes ? antes.fecha : ahoraChile().fecha });
    else if (total < pagado) saldos.push({ monto: total - pagado, medio: 'favor', fecha: ahoraChile().fecha });
  }
  return saldos;
}
/** Editar los datos de una clase ya anotada: cliente, personas, total, medio, pago instructor y duración (día/hora/instructor van por "editar"). */
async function datos(env, q, d, ctx) {
  const db = env.DB, a = await ajustes(db);
  const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r) throw err('No encontramos la reserva.');
  const nombre = d.nombre != null ? nombrePropio(d.nombre) : r.nombre; if (nombre.length < 2) throw err('Escribe el nombre del cliente.');
  const personas = d.personas != null ? Math.floor(Number(d.personas)) : r.personas; if (!(personas >= 1)) throw err('¿Cuántas personas son?');
  const menores = d.menores != null ? Math.max(0, Math.min(personas, Math.floor(Number(d.menores) || 0))) : Math.min(personas, r.menores || 0);
  const num = v => Math.round(Number(String(v).replace(/\D/g, '')) || 0);
  // Clase de un pack: se pagó con el pack (gift card: mantiene su valor). Isidora (7-12): si suman personas, su total = lo extra
  // por las personas sumadas, que queda como diferencia por cobrar (las clases del pack siguen en $0).
  const total = r.pack && esGift(r.pack) ? r.total : d.total != null && d.total !== '' ? num(d.total) : r.total;
  const medio = r.pack ? clasePack({ id: r.pack }).medio : MEDIOS.includes(d.medio) ? d.medio : r.medio;
  const papel = d.fichasPapel != null ? (d.fichasPapel ? 1 : 0) : (r.fichas_papel || 0);
  const dur = d.duracion != null && [60, 90, 120].includes(Number(d.duracion)) ? (Number(d.duracion) === a.duracion ? 0 : Number(d.duracion)) : (Number(r.duracion) || 0);
  const ins = parseLista(r.instructores);
  let viejo = null; try { viejo = JSON.parse(r.pagos || 'null'); } catch (_) {}
  // pago: si lo escribió ahora, ese; si lo había escrito antes, se mantiene; si no, la tabla
  const pagoManual = d.pagoInstructor !== undefined ? (d.pagoInstructor === '' ? null : num(d.pagoInstructor)) : (manualDe(viejo));
  const pagos = repartirPago(a, await tarifas(db), personas, menores, r.ninos || 0, ins, pagoManual, r.nivel);
  if (viejo && viejo._ayudantes && Object.keys(viejo._ayudantes).length) pagos._ayudantes = viejo._ayudantes;
  // Esperando pago y anotan cómo pagó (POS, transferencia, efectivo, factura): queda pagada al tiro y con el horario fijo.
  // Clase ya pagada y sube el total (sumaron personas): la diferencia queda por cobrar aparte, sin tocar el pago original.
  // Se recalcula cada vez: lo ya pagado (pago original + diferencias cobradas) se compara con el total nuevo.
  // Si falta, queda UNA diferencia por cobrar; si sobra, queda "a favor del cliente" (nunca un cobro).
  const saldos = saldosNuevos(r, total);
  const pagaAhora = r.estado === 'pendiente' && MEDIOS.includes(d.medio) && !['Mercado Pago', 'Por pagar'].includes(d.medio) && (d.medio !== r.medio || !!d.pagada);
  // Isidora (30-11): se cobra ahora (estaba 'Por pagar' o esperando pago): cuenta hoy en el cuadre, no el día en que se anotó. Si vuelve a 'Por pagar', sin día.
  await colCobrada(db);
  const cobraHoy = !r.pack && (pagaAhora || (r.estado === 'pagada' && r.medio === 'Por pagar' && medio !== 'Por pagar')) && String(r.creada || '').slice(0, 10) !== ahoraChile().fecha;
  const st = [];
  if (cobraHoy) st.push(db.prepare('UPDATE reservas SET cobrada = ? WHERE ref = ?').bind(ahoraChile().fecha, r.ref));
  else if (medio === 'Por pagar' && r.cobrada) st.push(db.prepare("UPDATE reservas SET cobrada = '' WHERE ref = ?").bind(r.ref));
  if (pagaAhora) st.push(db.prepare("UPDATE reservas SET estado = 'pagada', link_pago = '' WHERE ref = ?").bind(r.ref), db.prepare('UPDATE bloques SET hasta = 0 WHERE ref = ?').bind(r.ref));
  if (dur !== (Number(r.duracion) || 0)) {
    const fijo = pagaAhora || r.estado === 'pagada' || r.estado === 'revisar' || aMano(r) ? 0 : Date.now() + a.retencionMin * 60000;
    st.push(db.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref));
    // el rato que ya era de la clase se mantiene aunque se haya puesto "igual" encima de otra; solo lo nuevo se revisa
    const yaEra = new Set(bloquesDe(r.hora, durDe(a, r)));
    enClase(r).forEach(i => bloquesDe(r.hora, dur || a.duracion).forEach(b => st.push(insBloque(db, yaEra.has(b)).bind(i, r.fecha, b, r.ref, fijo))));
  }
  st.push(db.prepare('UPDATE reservas SET nombre = ?, telefono = ?, correo = ?, comentario = ?, personas = ?, menores = ?, total = ?, medio = ?, duracion = ?, pagos = ?, pago_instructor = ?, fichas_papel = ?, saldos = ? WHERE ref = ?')
    .bind(nombre, d.telefono != null ? String(d.telefono).trim() : r.telefono, d.correo != null ? norm(d.correo) : r.correo, d.comentario != null ? String(d.comentario).trim().slice(0, 500) : r.comentario,
      personas, menores, total, medio, dur, JSON.stringify(pagos), sumaPagos(pagos), papel, JSON.stringify(saldos), r.ref));
  try { await db.batch(st); }
  catch (x) { if (/UNIQUE|constraint/i.test(String(x.message))) throw err('Con esa duración choca con otra clase del instructor.'); throw x; }
  // Bono a favor (Isidora 19-12): lo que sobra de una clase pagada queda como bono para su próxima clase (o se ajusta si cambia).
  if (r.estado === 'pagada' && r.medio !== 'Por pagar' && !r.pack) { const fav = saldos.find(x => x.medio === 'favor'); await bonoFavor(db, r, nombre, d.telefono != null ? String(d.telefono).trim() : r.telefono, d.correo != null ? norm(d.correo) : r.correo, fav ? -fav.monto : 0); }
  if (cobraHoy || pagaAhora) { // pagó de otra forma: el link que la tenía ya no se cobra (igual que con las rentas)
    await linkTabla(db); for (const L of (await db.prepare("SELECT * FROM links WHERE estado = 'pendiente'").all()).results) if (partesDe(L).some(y => y.tipo === 'clase' && y.id === r.ref)) await db.prepare("UPDATE links SET estado = 'anulada' WHERE ref = ?").bind(L.ref).run();
  }
  await anotar(db, q, 'datos ' + r.ref);
  // Pagó en la escuela (Isidora 31-12): la recepción le dijo que al pagar acepta los términos; queda anotado y le llega el comprobante con el link.
  if (!r.pack && EN_ESCUELA.includes(medio) && (pagaAhora || (r.estado === 'pagada' && r.medio === 'Por pagar'))) await pagoEnEscuela(env, q, r.ref, medio, ctx);
  return panel(env, q);
}
/** Sumar o quitar un ayudante en una clase ya reservada (Isidora 6-12): se le pagan $10.000 por la clase (un administrador puede escribir otro monto).
 *  Puede ser alguien del equipo o cualquier persona; ocupa ese horario igual que un instructor y su pago cuenta en Pagos y en Finanzas. */
async function ayudante(env, q, d, ctx) {
  const db = env.DB, a = await ajustes(db);
  const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r || !['pagada', 'pendiente', 'revisar'].includes(r.estado)) throw err('No encontramos la clase.');
  const escrito = nombrePropio(d.nombre); if (escrito.length < 2) throw err('Escribe el nombre del ayudante.');
  const equipo = (await instructores(db)).map(i => i.nombre), nombre = equipo.find(n => n.toLowerCase() === escrito.toLowerCase()) || escrito;
  const ins = parseLista(r.instructores);
  let p = null; try { p = JSON.parse(r.pagos || 'null'); } catch (_) {}
  if (!p) p = pagosDe(r, false);
  const ay = Object.assign({}, p._ayudantes || {}), st = [];
  if (d.quitar) {
    if (!(nombre in ay)) throw err(nombre + ' no está de ayudante en esta clase.');
    delete ay[nombre];
    st.push(db.prepare('DELETE FROM bloques WHERE ref = ? AND instructor = ?').bind(r.ref, nombre));
  } else {
    if (ins.includes(nombre)) throw err(nombre + ' ya es instructor de esta clase.');
    if (nombre in ay) throw err(nombre + ' ya está de ayudante en esta clase.');
    const pago = q.rol === 'admin' && d.pago != null && String(d.pago).trim() !== '' ? Math.round(Number(String(d.pago).replace(/\D/g, '')) || 0) : PAGO_AYUDANTE;
    ay[nombre] = pago;
    const b0 = await db.prepare('SELECT hasta FROM bloques WHERE ref = ? LIMIT 1').bind(r.ref).first();
    bloquesDe(r.hora, durDe(a, r)).forEach(b => st.push(insBloque(db, forzados(d).has(nombre)).bind(nombre, r.fecha, b, r.ref, b0 ? b0.hasta : 0)));
  }
  if (Object.keys(ay).length) p._ayudantes = ay; else delete p._ayudantes;
  st.push(db.prepare('UPDATE reservas SET pagos = ?, pago_instructor = ? WHERE ref = ?').bind(JSON.stringify(p), sumaPagos(p), r.ref));
  try { await db.batch(st); }
  catch (x) { if (/UNIQUE|constraint/i.test(String(x.message))) throw err(nombre + ' ya tiene otra clase a esa hora.'); throw x; }
  await anotar(db, q, (d.quitar ? 'quitar ayudante ' : 'ayudante ') + r.ref + ' ' + nombre + (d.quitar ? '' : ' ' + ay[nombre]));
  if (equipo.includes(nombre) && r.fecha >= ahoraChile().fecha && r.estado !== 'pendiente') {
    const cuando = diaCorto(r.fecha) + ' · ' + r.hora;
    tarea(ctx, (async () => enviarPush(env, await correosDe(db, [nombre]), d.quitar ? 'Ya no eres ayudante en esta clase' : 'Te sumaron de ayudante 🏄', cuando + '\n' + quienClase(r), d.quitar ? undefined : r.ref))());
  }
  return panel(env, q);
}
async function cancelar(env, q, d, ctx) {
  const db = env.DB, ref = String(d.ref || '');
  const r = await db.prepare('SELECT * FROM reservas WHERE ref = ?').bind(ref).first();
  // Bono a favor (Isidora 19-12): si ya pagó, lo pagado puede quedar como bono para su próxima clase en vez de devolverlo.
  const bono = d.bono && r && r.estado === 'pagada' ? await bonoDeCancelada(db, q, r) : null;
  await db.batch([db.prepare('DELETE FROM bloques WHERE ref = ?').bind(ref), db.prepare("UPDATE reservas SET estado = 'cancelada', nota = TRIM(nota || ' ' || ?) WHERE ref = ?").bind(String(d.motivo || 'Cancelada en Agenda Storm') + (bono ? ' · lo pagado quedó como bono ' + bono.id : ''), ref)]);
  await anotar(db, q, 'cancelar ' + ref + (bono ? ' bono ' + bono.id + ' ' + bono.monto : ''));
  if (r && (r.estado === 'pagada' || r.estado === 'revisar') && r.fecha >= ahoraChile().fecha && !(await avisoEsperando(db, ref, true))) tarea(ctx, (async () => enviarPush(env, await correosDe(db, parseLista(r.instructores)), 'Clase cancelada', diaCorto(r.fecha) + ' · ' + r.hora + '\n' + quienClase(r)))());
  return bono ? Object.assign(await panel(env, q), { bono }) : panel(env, q);
}
async function disponible(env, q, d) {
  const db = env.DB, inst = q.rol === 'admin' ? String(d.instructor || '') : q.yo, fecha = String(d.fecha || ''), hora = d.hora ? normHora(d.hora) : '';
  if (!inst || !esFecha(fecha)) throw err('Faltan datos.');
  if (d.libre === null || d.libre === undefined) await db.prepare('DELETE FROM excepciones WHERE instructor = ? AND fecha = ? AND hora = ?').bind(inst, fecha, hora).run();
  else {
    const st = [];
    if (!hora) st.push(db.prepare("DELETE FROM excepciones WHERE instructor = ? AND fecha = ? AND hora != ''").bind(inst, fecha));
    st.push(db.prepare('INSERT OR REPLACE INTO excepciones (instructor, fecha, hora, libre) VALUES (?, ?, ?, ?)').bind(inst, fecha, hora, d.libre ? 1 : 0));
    await db.batch(st);
  }
  return d.ligero ? { ok: true } : panel(env, q);
}
/** Un día puntual de un golpe: horas = las que puede (Todo / Mañana / Tarde / No puedo); volver = vuelve a su semana tipo */
async function diaHoras(env, q, d) {
  const db = env.DB, inst = q.rol === 'admin' ? String(d.instructor || '') : q.yo, fecha = String(d.fecha || '');
  if (!inst || !esFecha(fecha)) throw err('Faltan datos.');
  const st = [db.prepare('DELETE FROM excepciones WHERE instructor = ? AND fecha = ?').bind(inst, fecha)];
  if (!d.volver) {
    st.push(db.prepare("INSERT INTO excepciones (instructor, fecha, hora, libre) VALUES (?, ?, '', 0)").bind(inst, fecha));
    [...new Set((d.horas || []).map(normHora).filter(Boolean))].forEach(h => st.push(db.prepare('INSERT INTO excepciones (instructor, fecha, hora, libre) VALUES (?, ?, ?, 1)').bind(inst, fecha, h)));
  }
  await db.batch(st);
  return d.ligero ? { ok: true } : panel(env, q);
}
/** Lo activado de hoy en adelante (solo lo suyo para un instructor) */
function activadosDesde(a, hoy, yo) {
  const out = {}; Object.keys(a.activados || {}).filter(f => f >= hoy).forEach(f => { Object.keys(a.activados[f] || {}).filter(n => !yo || n === yo).forEach(n => { (out[f] = out[f] || {})[n] = a.activados[f][n]; }); });
  return out;
}
/** "Estoy disponible" (Isidora 31-12): el instructor elige el día y las horas en que puede venir; la web lo ofrece como uno más de turno.
 *  horas = todas las que quedan activadas ese día ([] = desactivarse). Una hora con clase tomada no se puede quitar. */
async function activarme(env, q, d) {
  const db = env.DB, inst = q.rol === 'admin' ? String(d.instructor || '') : q.yo, fecha = String(d.fecha || ''), hoy = ahoraChile().fecha;
  if (!inst || !esFecha(fecha)) throw err('Faltan datos.');
  if (fecha < hoy) throw err('Elige desde hoy en adelante.');
  const a = await ajustes(db), validas = horasDia(a, fecha);
  const horas = [...new Set((d.horas || []).map(normHora).filter(h => validas.includes(h)))];
  const { results } = await db.prepare('SELECT hora FROM bloques WHERE instructor = ? AND fecha = ? AND (hasta = 0 OR hasta > ?)').bind(inst, fecha, Date.now()).all();
  const tomadas = new Set(results.map(r => r.hora)), antes = ((a.activados || {})[fecha] || {})[inst] || [];
  const quedan = antes.filter(h => !horas.includes(h) && bloquesDe(h, a.duracion).some(b => tomadas.has(b)));
  const act = activadosDesde(a, hoy, null), dia = act[fecha] || {}, fin = [...new Set(horas.concat(quedan))].sort();
  if (fin.length) dia[inst] = fin; else delete dia[inst];
  if (Object.keys(dia).length) act[fecha] = dia; else delete act[fecha];
  await db.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('activados', JSON.stringify(act)).run();
  await anotar(db, q, 'disponible ' + inst + ' ' + fecha + ' ' + (fin.join(',') || 'nada'));
  const out = await panel(env, q);
  if (quedan.length) out.aviso = (q.rol === 'admin' ? inst + ' ya tiene' : 'Ya tienes') + ' clase a las ' + quedan.join(' y ') + ': esa hora sigue activa.';
  return out;
}
async function semanaTipo(env, q, d) {
  const inst = q.rol === 'admin' ? String(d.instructor || '') : q.yo, dia = Math.floor(Number(d.dia));
  if (!inst || !(dia >= 0 && dia <= 6)) throw err('Faltan datos.');
  const horas = [...new Set((d.horas || []).map(normHora).filter(Boolean))].sort();
  await env.DB.prepare('INSERT OR REPLACE INTO semana (instructor, dia, horas) VALUES (?, ?, ?)').bind(inst, dia, JSON.stringify(horas)).run();
  return d.ligero ? { ok: true } : panel(env, q);
}
async function manual(env, q, d, ctx) {
  const db = env.DB, a = await ajustes(db);
  const fecha = String(d.fecha || ''), hora = normHora(d.hora), personas = Math.floor(Number(d.personas));
  if (!esFecha(fecha) || !hora) throw err('Elige el día y la hora.');
  if (!(personas >= 1)) throw err('¿Cuántas personas son?');
  const menores = Math.max(0, Math.min(personas, Math.floor(Number(d.menores) || 0)));
  const ninos = Math.max(0, Math.min(personas - menores, Math.floor(Number(d.ninos) || 0)));
  const nombre = nombrePropio(d.nombre); if (nombre.length < 2) throw err('Escribe el nombre del cliente.');
  const elegidos = Array.isArray(d.instructores) ? [...new Set(d.instructores.map(String).filter(Boolean))] : [];
  const nIns = Math.max(cotizar(a, personas, menores, ninos).instructores, Math.floor(Number(d.nInstructores) || 0), elegidos.length);
  revisarInstructores(a, nIns, personas, menores, ninos); // Isidora 28-12: 1 a 4 personas, 1 instructor (2 con niños); 5 o más, 2 o más
  const c = cotizar(a, personas, menores, ninos, '', nIns); // más de 5 adultos: sin precio de tabla (escribe el total), pago instructor = grupo
  let total = d.total === '' || d.total == null ? c.precio : Math.round(Number(String(d.total).replace(/\D/g, '')) || 0);
  // Si van más instructores que los de la tabla (grupo grande), cada uno se paga como grupo
  const pagoManual = d.pagoInstructor === '' || d.pagoInstructor == null ? null : Math.round(Number(String(d.pagoInstructor).replace(/\D/g, '')) || 0);
  // Pack (Isidora 16-11): 'nuevo' = vende un pack ahora y esta es su 1ª clase; o el id de un pack que ya tiene. La clase va en $0 con medio 'Pack'.
  let pack = null;
  if (d.pack === 'nuevo' && personas > a.maxWeb) throw err('El pack de clases es para 1 a ' + a.maxWeb + ' personas.');
  if (d.pack === 'nuevo') { pack = { nuevo: true }; const v = sumarMeses(ahoraChile().fecha, await packMeses(db)); if (fecha > v) throw err('El pack se usa dentro de 1 mes: la clase tiene que ser hasta el ' + fechaLarga(v) + '.'); }
  else if (d.pack) { await packTabla(db); pack = (await packsLista(db)).find(k => k.id === String(d.pack)); if (!pack) throw err('No encontramos ese pack.'); if (pack.quedan <= 0) throw err('Ese pack ya no tiene clases.'); if (fecha > pack.vence) throw err('Ese pack vence el ' + fechaLarga(pack.vence) + ': la clase tiene que ser hasta ese día.'); }
  // Más clases del pack de una vez (Isidora 27-11): d.mas = [{ fecha, hora, personas }]. Se revisan todas antes de guardar nada.
  const mas = [];
  if (pack && Array.isArray(d.mas) && d.mas.length) {
    const tope = (pack.nuevo ? (a.pack || AJUSTES_BASE.pack).clases : pack.quedan) - 1, vence = pack.nuevo ? sumarMeses(ahoraChile().fecha, await packMeses(db)) : pack.vence;
    const filas = d.mas.map(x => ({ fecha: String((x || {}).fecha || ''), hora: normHora((x || {}).hora), personas: Math.floor(Number((x || {}).personas)) || personas }));
    if (filas.length > tope) throw err('Al pack le ' + (tope ? 'quedan ' + (tope + 1) + ' clases' : 'queda 1 clase') + ' y estás agendando ' + (filas.length + 1) + '.');
    const vistas = new Set([fecha + ' ' + hora]);
    for (const x of filas) {
      if (!esFecha(x.fecha) || !x.hora) throw err('Elige el día y la hora de cada clase del pack.');
      if (!(x.personas >= 1 && x.personas <= a.maxWeb)) throw err('Cada clase del pack es para 1 a ' + a.maxWeb + ' personas.');
      if (x.fecha > vence) throw err('El pack se usa hasta el ' + fechaLarga(vence) + ': la clase del ' + fechaLarga(x.fecha) + ' queda fuera.');
      if (vistas.has(x.fecha + ' ' + x.hora)) throw err('Hay dos clases del pack el mismo día y hora (' + fechaLarga(x.fecha) + ' ' + x.hora + ').');
      vistas.add(x.fecha + ' ' + x.hora);
      const cx = cotizar(a, x.personas, Math.min(menores, x.personas), 0), dur = duracionDe(d, a);
      const libres = elegir(await estadoAgenda(db, a, x.fecha, x.fecha), a, x.fecha, x.hora, true, dur || a.duracion, null, x.personas, Math.min(menores, x.personas), 0);
      const ins = elegidos.filter(i => libres.includes(i)).concat(libres.filter(i => !elegidos.includes(i))).slice(0, Math.max(1, cx.instructores));
      if (!ins.length) throw err('No hay instructores libres el ' + fechaLarga(x.fecha) + ' a las ' + x.hora + '. Elige otra hora para esa clase.');
      mas.push(Object.assign(x, { ins, menores: Math.min(menores, x.personas), duracion: dur }));
    }
  }
  // Bono a favor (Isidora 19-12): se descuenta del total; la clase guarda solo lo que falta pagar (así la plata no se cuenta dos veces).
  let bono = null; const totalLista = total;
  if (!pack && d.bono) { bono = (await bonosLista(db)).find(x => x.id === String(d.bono)); if (!bono) throw err('No encontramos ese bono.'); if (bono.vencido) throw err('Ese bono venció el ' + fechaLarga(bono.vence) + '.'); total = totalLista - Math.min(bono.quedan, totalLista); }
  const conLink = !pack && d.medio === 'Link de pago' && !(bono && total === 0);
  const medio = bono && total === 0 ? 'Bono' : conLink ? 'Mercado Pago' : MEDIOS.includes(d.medio) ? d.medio : 'Por pagar';
  if (pack && pack.nuevo && !(total > 0)) throw err('Escribe el precio del pack.');
  if (conLink && !(total > 0)) throw err('Escribe el total a cobrar.');
  if (conLink && !env.MP_TOKEN) throw err('Falta conectar Mercado Pago (MP_TOKEN).');
  const duracion = duracionDe(d, a);
  const ag = await estadoAgenda(db, a, fecha, fecha);
  // Los que eligió Isidora + (si faltan) los que elige la app entre los libres
  const delPack = !elegidos.length && pack && !pack.nuevo ? await instructorPack(db, pack.id) : '';
  const ins = elegidos.concat(primero(elegir(ag, a, fecha, hora, true, duracion || a.duracion, null, personas, menores, ninos), delPack).filter(i => !elegidos.includes(i))).slice(0, nIns);
  if (ins.length < nIns) throw err('Solo hay ' + ins.length + ' instructor' + (ins.length === 1 ? '' : 'es') + ' libre' + (ins.length === 1 ? '' : 's') + ' a esa hora. Elige otra hora o menos instructores.');
  if (!ins.length) throw err('No hay instructores libres a esa hora. Elige uno a mano.');
  const t = ahoraChile();
  const r = { ref: nuevaRef(), creada: t.fecha + ' ' + t.hora, creada_ms: Date.now(), estado: conLink ? 'pendiente' : 'pagada', fecha, hora, personas, menores, ninos, instructores: ins, nombre,
    telefono: String(d.telefono || '').trim(), correo: norm(d.correo), comentario: String(d.comentario || '').trim().slice(0, 500), total, pagoManual, medio, duracion, nota: 'Agregada a mano por ' + q.email };
  r.forzar = new Set([...forzados(d)].filter(i => elegidos.includes(i)));
  if (pack) {
    if (pack.nuevo) pack = await crearPack(db, a, q, { nombre, telefono: r.telefono, correo: r.correo, personas, total, medio });
    r.pack = pack.id; Object.assign(r, clasePack(pack));
  }
  // Anotada a mano (con o sin link): el horario queda tomado aunque no hayan pagado; si no vienen, se cancela a mano.
  const desfase = minLocal(t.fecha, t.hora) - Math.floor(Date.now() / 60000);
  const inicioMs = (minLocal(fecha, hora) - desfase) * 60000;
  if (conLink && inicioMs <= Date.now()) throw err('Esa clase ya empezó.');
  const hasta = 0;
  try { await guardarReserva(db, a, r, hasta); }
  catch (x) { if (/UNIQUE|constraint/i.test(String(x.message))) throw err('Ese instructor ya tiene otra clase a esa hora.'); throw x; }
  if (bono) await usarBono(db, bono.id, r.ref, totalLista);
  await anotar(db, q, 'manual ' + r.ref + (conLink ? ' con link' : '') + (bono ? ' bono ' + bono.id : ''));
  const fallas = [];
  for (const x of mas) {
    // mismo instructor de la clase principal si está libre ese día (Isidora 6-12)
    if (!elegidos.length && x.ins.length === 1 && ins[0] && x.ins[0] !== ins[0]) { const lib = elegir(await estadoAgenda(db, a, x.fecha, x.fecha), a, x.fecha, x.hora, true, x.duracion || a.duracion, null, x.personas); if (lib.includes(ins[0])) x.ins = [ins[0]]; }
    const t2 = ahoraChile(), r2 = Object.assign({}, r, { ref: nuevaRef(), creada: t2.fecha + ' ' + t2.hora, creada_ms: Date.now(), fecha: x.fecha, hora: x.hora, personas: x.personas, menores: x.menores, ninos: 0, instructores: x.ins, pagoManual: null, duracion: x.duracion, clave: '' });
    try { await guardarReserva(db, a, r2, 0); await anotar(db, q, 'manual ' + r2.ref + ' pack ' + r.pack); tarea(ctx, pushNueva(env, Object.assign({}, r2, { instructores: JSON.stringify(x.ins) }), a, false)); }
    catch (x2) { fallas.push(fechaLarga(x.fecha) + ' ' + x.hora); }
  }
  if (conLink) {
    const o = await crearOrden(env, r);
    if (!o) { await db.batch([db.prepare('DELETE FROM bloques WHERE ref = ?').bind(r.ref), db.prepare("UPDATE reservas SET estado = 'cancelada', nota = 'Mercado Pago no respondió' WHERE ref = ?").bind(r.ref)]); throw err('Mercado Pago no respondió. Intenta de nuevo.'); }
    const out = await panel(env, q);
    out.nuevoLink = { ref: r.ref, url: linkStorm(o.url), nombre: r.nombre, telefono: r.telefono, fecha, hora, personas, total, instructores: ins.length };
    return out;
  }
  if (!pack && EN_ESCUELA.includes(medio)) await pagoEnEscuela(env, q, r.ref, medio, ctx, true); // el comprobante sale abajo si marcaron "mandarle el comprobante"
  if (d.avisar && r.correo) tarea(ctx, avisarReserva(env, Object.assign({}, r, { instructores: JSON.stringify(ins) }), a));
  tarea(ctx, pushNueva(env, Object.assign({}, r, { instructores: JSON.stringify(ins) }), a, false));
  const out = await panel(env, q);
  if (mas.length) out.packMas = { ok: mas.length - fallas.length, fallas };
  return out;
}
const duracionDe = (d, a) => [60, 90, 120].includes(Number(d.duracion)) && Number(d.duracion) !== a.duracion ? Number(d.duracion) : 0;
async function guardarInstructor(env, q, d) {
  const db = env.DB, nombre = nombrePropio(d.nombre);
  if (!nombre) throw err('Escribe el nombre.');
  const a = await ajustes(db);
  if (d.borrar) {
    const fut = await db.prepare("SELECT COUNT(*) AS n FROM bloques WHERE instructor = ? AND fecha >= ?").bind(nombre, ahoraChile().fecha).first();
    if (fut && fut.n) throw err(nombre + ' tiene clases reservadas. Primero cámbialas a otro instructor, o déjalo inactivo.');
    await db.batch([db.prepare('DELETE FROM instructores WHERE nombre = ?').bind(nombre), db.prepare('DELETE FROM semana WHERE instructor = ?').bind(nombre), db.prepare('DELETE FROM excepciones WHERE instructor = ?').bind(nombre)]);
  } else {
    const existe = await db.prepare('SELECT nombre FROM instructores WHERE nombre = ?').bind(nombre).first();
    let tar = null;
    if (d.tarifas && typeof d.tarifas === 'object') { const t = {}; ['1', '2', '3', '4', '5', 'grupo'].forEach(k => { const v = Math.round(Number(String(d.tarifas[k] == null ? '' : d.tarifas[k]).replace(/\D/g, '')) || 0); if (v) t[k] = v; }); tar = Object.keys(t).length ? JSON.stringify(t) : null; }
    const st = [db.prepare('INSERT INTO instructores (nombre, correo, telefono, rut, activo, tarifas, orden) VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(orden),0)+1 FROM instructores)) ON CONFLICT(nombre) DO UPDATE SET correo = excluded.correo, telefono = excluded.telefono, rut = excluded.rut, activo = excluded.activo' + (d.tarifas ? ', tarifas = excluded.tarifas' : ''))
      .bind(nombre, norm(d.correo), String(d.telefono || '').trim(), String(d.rut || '').trim(), d.activo === false ? 0 : 1, tar)];
    if (!existe) for (let i = 0; i < 7; i++) st.push(db.prepare('INSERT OR IGNORE INTO semana (instructor, dia, horas) VALUES (?, ?, ?)').bind(nombre, i, JSON.stringify(horasBase(a, i))));
    await db.batch(st);
  }
  await anotar(db, q, 'instructor ' + nombre + (d.borrar ? ' borrado' : ''));
  return panel(env, q);
}
async function guardarAjustes(env, q, d) {
  const db = env.DB, a = await ajustes(db), st = [], n = v => Math.round(Number(String(v).replace(/\D/g, '')) || 0);
  if (d.precios) { const p = {}; for (let i = 1; i <= 5; i++) p[i] = n(d.precios[i]) || a.precios[i]; st.push(['precios', p]); }
  if (d.pagos) { const p = {}; for (let i = 1; i <= 5; i++) p[i] = n(d.pagos[i]) || 0; p.grupo = n(d.pagos.grupo) || 0; st.push(['pagos', p]); }
  if (d.intermedio && typeof d.intermedio === 'object') { const pr = {}, pa = {}; for (let i = 1; i <= maxInter(a); i++) { pr[i] = n((d.intermedio.precios || {})[i]) || a.intermedio.precios[i]; pa[i] = n((d.intermedio.pagos || {})[i]) || a.intermedio.pagos[i]; } st.push(['intermedio', Object.assign({}, a.intermedio, { precios: pr, pagos: pa })]); }
  if (d.porPersona != null && n(d.porPersona)) st.push(['porPersona', n(d.porPersona)]);
  if (d.horarios) { const h = [...new Set(d.horarios.map(normHora).filter(Boolean))].sort(); if (!h.length) throw err('Deja al menos un horario.'); st.push(['horarios', h]); }
  ['minHoras', 'diasAdelante', 'maxWeb', 'maxSeguidas'].forEach(k => { if (d[k] != null && d[k] !== '') st.push([k, Math.max(0, Number(d[k]) || 0)]); });
  ['horaTarde', 'cierreNoche'].forEach(k => { if (d[k]) { const h = normHora(d[k]); if (h) st.push([k, h]); } });
  if (d.mismoDia && typeof d.mismoDia === 'object') st.push(['mismoDia', { dias: [...new Set((d.mismoDia.dias || []).map(Number).filter(x => x >= 0 && x <= 6))].sort(), manana: normHora(d.mismoDia.manana) || (a.mismoDia || {}).manana || AJUSTES_BASE.mismoDia.manana, ...(esFecha(d.mismoDia.desde) && esFecha(d.mismoDia.hasta) && d.mismoDia.desde <= d.mismoDia.hasta ? { desde: d.mismoDia.desde, hasta: d.mismoDia.hasta } : {}) }]);
  if (d.escuela && typeof d.escuela === 'object') { const m = Number(d.escuela.minHoras); st.push(['escuela', { minPegada: (a.escuela || AJUSTES_BASE.escuela).minPegada || 2, minHoras: m >= 0 && m <= 6 ? m : 1, seVa: normHora(d.escuela.seVa) || (a.escuela || AJUSTES_BASE.escuela).seVa }]); }
  if (d.lugar) st.push(['lugar', String(d.lugar).trim()]);
  if (d.admins) { const l = d.admins.map(norm).filter(x => /@/.test(x)); if (!l.includes(q.email)) l.push(q.email); st.push(['admins', l]); }
  if (d.linkResena != null) { const l = String(d.linkResena).trim(); if (l && !/^https:\/\/\S+$/.test(l)) throw err('El link de Google debe empezar con https://'); st.push(['linkResena', l]); }
  if (d.pack) { const c = Math.max(2, Math.min(20, n(d.pack.clases) || 5)), ds = Math.max(0, Math.min(50, n(d.pack.descuento))); const ms = Math.max(1, Math.min(12, n(d.pack.meses) || 1)); st.push(['pack', { clases: c, descuento: ds, meses: ms }]); }
  if (d.recepcion) st.push(['recepcion', d.recepcion.map(norm).filter(x => /@/.test(x))]);
  if (st.length) await db.batch(st.map(([k, v]) => db.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind(k, JSON.stringify(v))));
  await anotar(db, q, 'ajustes ' + st.map(x => x[0]).join(','));
  return panel(env, q);
}

/** Instructor en la escuela (Isidora 5-12): lo prende él mismo, la recepción o Isidora. Vale solo para hoy; apagado = se fue. */
async function enEscuelaAccion(env, q, d) {
  const db = env.DB, a = await ajustes(db), hoy = ahoraChile().fecha, nombre = String(d.instructor || '').trim();
  if (q.rol === 'instructor' && nombre !== q.yo) throw err('Solo puedes marcarte a ti.');
  if (!(await instructores(db)).some(i => i.nombre === nombre && i.activo)) throw err('No encontramos a ese instructor.');
  const ee = (a.enEscuela || {}).fecha === hoy ? a.enEscuela : { fecha: hoy, lista: {} };
  ee.lista = ee.lista || {};
  if (d.on) ee.lista[nombre] = normHora(d.seVa) || ee.lista[nombre] || (a.escuela || AJUSTES_BASE.escuela).seVa; else delete ee.lista[nombre];
  await db.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('enEscuela', JSON.stringify(ee)).run();
  await anotar(db, q, 'en la escuela ' + nombre + (d.on ? ' hasta ' + ee.lista[nombre] : ' se fue'));
  return panel(env, q);
}

/** Vacaciones (o días que no va a estar): el instructor las anota él mismo (o Isidora por él).
 *  Se guardan como ocupaciones 'vacaciones' de todo el día, una por fecha, así la página para reservar ya no se las asigna. */
async function vacaciones(env, q, d, ctx) {
  const db = env.DB, inst = q.rol === 'admin' ? String(d.instructor || '') : q.yo;
  const de = String(d.desde || ''), ha = String(d.hasta || d.desde || ''), hoy = ahoraChile().fecha;
  if (!inst) throw err('Falta el instructor.');
  if (!esFecha(de) || !esFecha(ha)) throw err('Elige desde y hasta qué día.');
  if (ha < de) throw err('El día "hasta" tiene que ser después del "desde".');
  if (d.borrar) {
    await db.prepare("DELETE FROM ocupaciones WHERE origen = 'vacaciones' AND instructor = ? AND fecha BETWEEN ? AND ?").bind(inst, de, ha).run();
    await anotar(db, q, 'vacaciones quitadas ' + inst + ' ' + de + ' a ' + ha);
    return panel(env, q);
  }
  if (de < hoy) throw err('Elige desde hoy en adelante.');
  const dias = []; for (let f = de; f <= ha && dias.length < 120; f = sumarDias(f, 1)) dias.push(f);
  if (dias[dias.length - 1] !== ha) throw err('Anota máximo 120 días seguidos.');
  // si ya tiene clases esos días, primero hay que cambiarlas a otro instructor
  const { results } = await db.prepare("SELECT DISTINCT b.fecha, r.hora, r.nombre FROM bloques b JOIN reservas r ON r.ref = b.ref WHERE b.instructor = ? AND b.fecha BETWEEN ? AND ? AND (b.hasta = 0 OR b.hasta > ?) AND r.estado IN ('pagada', 'pendiente', 'revisar') ORDER BY b.fecha, r.hora").bind(inst, de, ha, Date.now()).all();
  if (results.length) throw err((q.rol === 'admin' ? inst + ' tiene' : 'Tienes') + ' clase esos días (' + results.slice(0, 3).map(r => r.fecha.slice(8) + '/' + r.fecha.slice(5, 7) + ' ' + r.hora + ' ' + String(r.nombre || '').split(' ')[0]).join(', ') + (results.length > 3 ? '…' : '') + '). ' + (q.rol === 'admin' ? 'Primero cámbiala a otro instructor.' : 'Avísale a Isidora para que la cambie a otro instructor.'));
  const st = [db.prepare("DELETE FROM ocupaciones WHERE origen = 'vacaciones' AND instructor = ? AND fecha BETWEEN ? AND ?").bind(inst, de, ha)];
  dias.forEach(f => st.push(db.prepare("INSERT INTO ocupaciones (origen, instructor, fecha, desde, hasta, motivo) VALUES ('vacaciones', ?, ?, '00:00', '23:59', 'Vacaciones')").bind(inst, f)));
  await db.batch(st);
  await anotar(db, q, 'vacaciones ' + inst + ' ' + de + ' a ' + ha);
  // aviso a los administradores cuando las anota el instructor
  if (q.rol !== 'admin' && env.ONESIGNAL_KEY) {
    const a = await ajustes(db), txt = inst + ' anotó vacaciones ' + (de === ha ? 'el ' + fechaLarga(de) : 'del ' + fechaLarga(de) + ' al ' + fechaLarga(ha)) + '.';
    const p = enviarPush(env, a.admins || [], 'Vacaciones de ' + inst, txt).catch(() => {});
    if (ctx && ctx.waitUntil) ctx.waitUntil(p);
  }
  return panel(env, q);
}
/** Vacaciones guardadas de hoy en adelante, juntadas en rangos de días seguidos. */
async function vacacionesLista(db, hoy) {
  const { results } = await db.prepare("SELECT instructor, fecha FROM ocupaciones WHERE origen = 'vacaciones' AND fecha >= ? ORDER BY instructor, fecha").bind(hoy).all();
  const out = [];
  results.forEach(r => { const u = out[out.length - 1];
    if (u && u.instructor === r.instructor && sumarDias(u.hasta, 1) === r.fecha) u.hasta = r.fecha;
    else out.push({ instructor: r.instructor, desde: r.fecha, hasta: r.fecha }); });
  return out;
}
async function guardarFijo(env, q, d) {
  const db = env.DB;
  if (d.borrar) await db.prepare("DELETE FROM ocupaciones WHERE id = ? AND origen = 'fijo'").bind(Number(d.borrar)).run();
  else {
    const inst = String(d.instructor || ''), dia = Math.floor(Number(d.dia)), desde = normHora(d.desde), hasta = normHora(d.hasta);
    if (!inst || !(dia >= 0 && dia <= 6) || !desde || !hasta || aMin(hasta) <= aMin(desde)) throw err('Revisa el instructor, el día y las horas.');
    await db.prepare("INSERT INTO ocupaciones (origen, instructor, dia, desde, hasta, motivo) VALUES ('fijo', ?, ?, ?, ?, ?)").bind(inst, dia, desde, hasta, String(d.motivo || 'Ocupado').trim().slice(0, 60)).run();
  }
  await anotar(db, q, 'fijo ' + JSON.stringify(d));
  return panel(env, q);
}

// ---------- Ficha de inscripción y aceptación del riesgo (Sernatur) ----------
const fichasDe = async (db, ref) => (await db.prepare('SELECT n, nombre, datos, firma, creada FROM fichas WHERE ref = ? ORDER BY n').bind(ref).all()).results;
// Isidora (31-12): lo importante de la ficha (salud) lo debe saber el instructor sin abrirla. Experiencia, seguro y régimen de comida no cuentan.
const IMPORTA = { alergias: 'Alergia', medicamentos: 'Medicamentos contraindicados', operaciones: 'Operación reciente', embarazada: 'Embarazada', otros: 'Otro' };
function importanteDe(f) {
  let d = {}; try { d = typeof f.datos === 'string' ? JSON.parse(f.datos) : (f.datos || {}); } catch (_) {}
  const dec = d.declaracion || {}, items = Object.keys(IMPORTA).filter(k => dec[k] && dec[k].si).map(k => ({ t: IMPORTA[k], d: String(dec[k].detalle || '') }));
  return items.length ? { nombre: f.nombre || d.nombre || '', items } : null;
}
const importantes = fs => fs.map(importanteDe).filter(Boolean);
const importanteTxt = l => l.map(x => x.nombre.split(' ')[0] + ': ' + x.items.map(i => i.t + (i.d ? ' (' + i.d + ')' : '')).join(', ')).join('\n');
async function reservaConClave(env, d) {
  const r = await env.DB.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.r || d.ref || '')).first();
  if (!r || !r.clave || String(d.k || '') !== r.clave || r.estado === 'cancelada') throw err('Este link de la ficha no es válido. Escríbenos por WhatsApp.');
  return r;
}
async function actividad(env, r) {
  const a = await ajustes(env.DB), ins = parseLista(r.instructores);
  const lista = (await env.DB.prepare('SELECT nombre, rut FROM instructores').all()).results;
  return { fecha: r.fecha, fechaLarga: fechaLarga(r.fecha), inicio: r.hora, termino: deMin(aMin(r.hora) + durDe(a, r)), lugar: a.lugar,
    guia: ins.join(' y '), rutGuia: ins.map(n => (lista.find(i => i.nombre === n) || {}).rut || '').filter(Boolean).join(' / ') };
}
async function fichaVer(env, d) {
  const r = await reservaConClave(env, d);
  await autoFichas(env, r).catch(() => 0);
  const hechas = await fichasDe(env.DB, r.ref);
  // Fichas vigentes (últimos 30 días) del mismo cliente (mismo correo o teléfono), para usarlas con un toque
  const deEl = hechas.length >= r.personas ? [] : (await fichasVigentes(env.DB, r)).filter(f => mismoCliente(f, r));
  return { ok: true, ref: r.ref, personas: r.personas, menores: r.menores, cliente: r.nombre, telefono: r.telefono, correo: r.correo, actividad: await actividad(env, r),
    hechas: hechas.map(f => ({ n: f.n, nombre: f.nombre })), vigentes: deEl.map(f => ({ id: f.ref + ':' + f.n, nombre: f.nombre, hasta: f.hasta, hastaLarga: fechaLarga(f.hasta), hastaEN: dateLong(f.hasta) })) };
}
// ---------- Ficha vigente 30 días (Isidora 7-12) ----------
// La ficha vale para todas las clases de los 30 días siguientes a la firma (lo dice su texto). Si la persona vuelve en ese plazo,
// se reconoce por su RUT o pasaporte y se copia a la nueva clase tal cual (misma firma y misma fecha de firma: no se alarga).
const DIAS_FICHA = 30;
const docNorm = s => String(s == null ? '' : s).toUpperCase().replace(/[^0-9A-Z]/g, '');
const telNorm = s => String(s == null ? '' : s).replace(/\D/g, '').slice(-8);
const mismoCliente = (f, r) => (norm(r.correo) && norm(f.correo) === norm(r.correo)) || (telNorm(r.telefono).length === 8 && telNorm(f.telefono) === telNorm(r.telefono));
// Fichas firmadas hace 30 días o menos respecto del día de la clase, una por persona (la más nueva), sin las que ya están en la clase
async function fichasVigentes(db, r) {
  const desde = sumarDias(r.fecha, -DIAS_FICHA);
  const rs = (await db.prepare('SELECT f.ref, f.n, f.nombre, f.datos, f.firma, f.creada, f.ip, x.correo, x.telefono FROM fichas f JOIN reservas x ON x.ref = f.ref WHERE substr(f.creada, 1, 10) >= ? AND substr(f.creada, 1, 10) <= ? AND f.ref != ? ORDER BY f.creada DESC')
    .bind(desde, r.fecha, r.ref).all()).results;
  const ya = new Set((await db.prepare('SELECT datos FROM fichas WHERE ref = ?').bind(r.ref).all()).results.map(f => { try { return docNorm(JSON.parse(f.datos).documento); } catch (_) { return ''; } }));
  const vistos = new Set(), out = [];
  for (const f of rs) {
    let doc = ''; try { doc = docNorm(JSON.parse(f.datos).documento); } catch (_) {}
    if (!doc || vistos.has(doc) || ya.has(doc)) continue;
    vistos.add(doc); out.push(Object.assign(f, { doc, hasta: sumarDias(f.creada.slice(0, 10), DIAS_FICHA) }));
  }
  out.ya = ya;
  return out;
}
// Copia una ficha vigente a la clase (primer número libre) y a las clases reservadas juntas
async function usarFicha(env, r, f) {
  const hechas = await fichasDe(env.DB, r.ref), usados = new Set(hechas.map(x => x.n));
  if (hechas.length >= r.personas) throw err('Esta clase ya tiene todas sus fichas.');
  let n = 1; while (usados.has(n)) n++;
  await env.DB.prepare('INSERT OR REPLACE INTO fichas (ref, n, nombre, datos, firma, creada, ip) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(r.ref, n, f.nombre, f.datos, f.firma, f.creada, f.ip).run();
  await fichasAJuntas(env, r);
  try { if (!(await avisoEsperando(env.DB, r.ref))) await avisarImportante(env, r, [f]); } catch (e) { console.error(e); } // si el aviso de clase nueva aún no sale, ese aviso ya lo lleva
  return f.nombre;
}
async function buscarFicha(env, r, d) {
  const vig = await fichasVigentes(env.DB, r);
  if (d.id) { const f = vig.find(x => x.ref + ':' + x.n === String(d.id) && mismoCliente(x, r)); if (!f) throw err('Esa ficha ya no está vigente. Llénala de nuevo.'); return f; }
  const doc = docNorm(d.documento);
  if (doc.length < 5) throw err('Escribe el RUT o pasaporte.');
  const f = vig.find(x => x.doc === doc);
  if (!f && vig.ya.has(doc)) throw err('Esa persona ya tiene su ficha en esta clase.');
  if (!f) throw err('No encontramos una ficha de los últimos ' + DIAS_FICHA + ' días con ese RUT o pasaporte. Hay que llenarla.');
  return f;
}
// Isidora 7-12: si el cliente (mismo correo o teléfono) tiene fichas vigentes, se usan solas y la clase queda con su ficha hecha.
// Se usan las más nuevas primero, hasta completar las personas de la clase. Devuelve cuántas agregó.
async function autoFichas(env, r) {
  if (!r || r.estado === 'cancelada' || r.fichas_papel) return 0;
  const hechas = (await fichasDe(env.DB, r.ref)).length;
  if (hechas >= r.personas) return 0;
  const vig = (await fichasVigentes(env.DB, r)).filter(f => mismoCliente(f, r)).slice(0, r.personas - hechas);
  for (const f of vig) await usarFicha(env, r, f);
  return vig.length;
}
// Desde el link de la ficha (cliente)
async function fichaUsar(env, d) {
  const r = await reservaConClave(env, d);
  const nombre = await usarFicha(env, r, await buscarFicha(env, r, d));
  return Object.assign(await fichaVer(env, d), { usada: nombre });
}
// Panel: clases que vienen y a las que les falta ficha, con fichas vigentes del mismo cliente (mismo correo o teléfono); el Panel las usa solas
async function vigentesPanel(db, reservas, fichasPor, hoy) {
  const faltan = reservas.filter(r => r.fecha >= hoy && r.estado !== 'cancelada' && r.estado !== 'pendiente' && !r.fichas_papel && (fichasPor[r.ref] || []).length < r.personas);
  if (!faltan.length) return {};
  const fs = (await db.prepare('SELECT f.ref, f.n, f.nombre, f.datos, f.creada, x.correo, x.telefono FROM fichas f JOIN reservas x ON x.ref = f.ref WHERE substr(f.creada, 1, 10) >= ? ORDER BY f.creada DESC')
    .bind(sumarDias(hoy, -DIAS_FICHA)).all()).results.map(f => { let doc = ''; try { doc = docNorm(JSON.parse(f.datos).documento); } catch (_) {} return Object.assign(f, { doc, dia: f.creada.slice(0, 10) }); });
  const mismo = s => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''), out = {};
  for (const r of faltan) {
    const ya = new Set((fichasPor[r.ref] || []).map(mismo)), docsYa = new Set(fs.filter(f => f.ref === r.ref).map(f => f.doc)), vistos = new Set(), l = [];
    for (const f of fs) {
      if (f.ref === r.ref || !f.doc || vistos.has(f.doc) || docsYa.has(f.doc) || ya.has(mismo(f.nombre))) continue;
      if (f.dia < sumarDias(r.fecha, -DIAS_FICHA) || f.dia > r.fecha || !mismoCliente(f, r)) continue;
      vistos.add(f.doc); l.push({ id: f.ref + ':' + f.n, nombre: f.nombre, hasta: sumarDias(f.dia, DIAS_FICHA) });
    }
    if (l.length) out[r.ref] = l.slice(0, 10);
  }
  return out;
}
// Desde el Panel (recepción o admin): ficha reconocida sola (id) o la persona dice su RUT en el mesón
async function fichaVigentePanel(env, q, d) {
  if (q.rol !== 'admin' && q.rol !== 'recepcion') throw err('Solo recepción o administradores.');
  const r = await env.DB.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r || r.estado === 'cancelada') throw err('No encontramos la reserva.');
  const nombre = await usarFicha(env, r, await buscarFicha(env, r, d.id ? { id: d.id } : { documento: d.documento }));
  return Object.assign(await panel(env, q), { aviso: 'Ficha de ' + nombre + ' agregada.' });
}
const PREGUNTAS = ['experiencia', 'seguro', 'alergias', 'medicamentos', 'regimen', 'operaciones', 'embarazada', 'otros'];
// Revisa y limpia una ficha (la misma regla para una sola o para varias juntas)
function fichaLimpia(f, firma, acepta) {
  f = f || {};
  const t = v => String(v == null ? '' : v).trim().slice(0, 200);
  const datos = { nombre: nombrePropio(f.nombre), nacionalidad: t(f.nacionalidad), documento: t(f.documento), edad: Math.floor(Number(f.edad)) || 0, peso: t(f.peso),
    urgencia: (Array.isArray(f.urgencia) ? f.urgencia : []).slice(0, 2).map(u => ({ nombre: nombrePropio(u && u.nombre), telefono: t(u && u.telefono), correo: norm(u && u.correo) })).filter(u => u.nombre || u.telefono),
    declaracion: {}, firmante: nombrePropio(f.firmante), rutFirmante: t(f.rutFirmante), tutor: !!f.tutor, idioma: f.idioma === 'en' ? 'en' : 'es' };
  PREGUNTAS.forEach(k => { const x = (f.declaracion || {})[k] || {}; datos.declaracion[k] = { si: x.si === true, detalle: t(x.detalle) }; });
  const de = datos.nombre.length >= 2 ? ' (' + datos.nombre + ')' : '';
  if (datos.nombre.length < 2) throw err('Falta el nombre del participante.');
  if (!datos.documento) throw err('Falta el RUT o pasaporte' + de + '.');
  if (!(datos.edad > 0 && datos.edad < 110)) throw err('Revisa la edad' + de + '.');
  if (!datos.urgencia.length || !datos.urgencia[0].telefono) throw err('Falta un contacto en caso de urgencia.');
  if (PREGUNTAS.some(k => (f.declaracion || {})[k] == null || typeof (f.declaracion || {})[k].si !== 'boolean')) throw err('Responde sí o no en todas las preguntas' + de + '.');
  if (datos.edad < 18 && !datos.tutor) throw err('Para menores de edad, la ficha la firma su madre, padre o tutor.');
  if (datos.firmante.length < 2 || !datos.rutFirmante) throw err('Falta el nombre y RUT de quien firma' + de + '.');
  if (!acepta) throw err('Para seguir, acepta la declaración.');
  firma = String(firma || '');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(firma) || firma.length < 800 || firma.length > 400000) throw err('Falta la firma' + de + '.');
  return { datos, firma };
}
// Guarda una o varias fichas de la misma reserva. Primero revisa todas; si una está mal no se guarda ninguna.
async function fichasGuardar(env, d, request, lista) {
  const r = await reservaConClave(env, d);
  if (!Array.isArray(lista) || !lista.length || lista.length > 30) throw err('No hay fichas para guardar.');
  const limpias = lista.map(x => {
    const n = Math.floor(Number(x && x.n));
    if (!(n >= 1 && n <= Math.max(r.personas, 30))) throw err('Participante no válido.');
    return Object.assign({ n }, fichaLimpia(x.datos, x.firma, d.acepta));
  });
  // El número de participante lo elige la página al abrirse. Si se abre en dos celulares o pestañas, ambas eligen el mismo número
  // y la segunda borraba la ficha de la primera. Ahora solo se reemplaza si es la misma persona (corrige su ficha);
  // si ese número ya es de otra persona, la ficha se guarda en el primer número libre (o uno nuevo).
  const yaEstan = (await fichasDe(env.DB, r.ref)).map(x => ({ n: x.n, nombre: x.nombre })), mismo = s => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const tt = ahoraChile(), ip = (request && request.headers.get('CF-Connecting-IP')) || '', st = [];
  for (const f of limpias) {
    let slot = f.n;
    const ocupada = yaEstan.find(x => x.n === slot);
    if (ocupada && mismo(ocupada.nombre) !== mismo(f.datos.nombre)) {
      const igual = yaEstan.find(x => mismo(x.nombre) === mismo(f.datos.nombre));
      if (igual) slot = igual.n;
      else { const usados = new Set(yaEstan.map(x => x.n)); slot = 1; while (usados.has(slot)) slot++; }
    }
    const i = yaEstan.findIndex(x => x.n === slot);
    if (i >= 0) yaEstan[i].nombre = f.datos.nombre; else yaEstan.push({ n: slot, nombre: f.datos.nombre });
    st.push(env.DB.prepare('INSERT OR REPLACE INTO fichas (ref, n, nombre, datos, firma, creada, ip) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(r.ref, slot, f.datos.nombre, JSON.stringify(f.datos), f.firma, tt.fecha + ' ' + tt.hora, ip));
  }
  await env.DB.batch(st);
  // Isidora (8-12): el RUT de cada adulto (y el de quien firma por un menor) queda guardado en el cliente
  const mismaP = (a, b) => mismo(a) === mismo(b);
  for (const f of limpias) {
    const x = f.datos;
    if (x.edad >= 18) await guardarRut(env.DB, x.nombre, mismaP(x.nombre, r.nombre) ? r.telefono : '', x.documento, 'ficha');
    if (x.firmante && !mismaP(x.firmante, x.nombre)) await guardarRut(env.DB, x.firmante, mismaP(x.firmante, r.nombre) ? r.telefono : '', x.rutFirmante, 'ficha');
  }
  await fichasAJuntas(env, r);
  try { await avisarImportante(env, r, limpias.map(f => ({ nombre: f.datos.nombre, datos: f.datos }))); } catch (e) { console.error(e); }
  return fichaVer(env, d);
}
// Isidora (31-12): si una ficha recién llenada trae algo importante, aviso al tiro a los instructores de esa clase (y de las reservadas juntas que vienen)
async function avisarImportante(env, r, fs) {
  const imp = importantes(fs);
  if (!imp.length) return;
  const hoy = ahoraChile().fecha;
  const clases = r.clave ? (await env.DB.prepare("SELECT * FROM reservas WHERE clave = ? AND estado IN ('pagada', 'revisar', 'pendiente') AND fecha >= ? ORDER BY fecha, hora").bind(r.clave, hoy).all()).results : (r.fecha >= hoy ? [r] : []);
  if (!clases.length) return;
  const lista = (await env.DB.prepare('SELECT nombre, correo FROM instructores').all()).results;
  const porCorreo = {};
  clases.forEach(c => parseLista(c.instructores).concat(Object.keys(ayudantesDe(c))).forEach(n => { const i = lista.find(x => x.nombre === n); if (i && i.correo) (porCorreo[i.correo] = porCorreo[i.correo] || []).push(c); }));
  await Promise.all(Object.keys(porCorreo).map(c => { const l = porCorreo[c];
    return enviarPush(env, [c], '⚠️ Importante en la ficha · ' + r.nombre.split(' ')[0], importanteTxt(imp) + '\nClase ' + l.map(x => diaCorto(x.fecha) + ' ' + x.hora).join(', '), l[0].ref); }));
}
// Varias clases reservadas juntas (misma clave, mismas personas): la ficha se llena una vez y queda en cada clase
async function fichasAJuntas(env, r) {
  if (!r.clave) return;
  const juntas = (await env.DB.prepare("SELECT ref FROM reservas WHERE clave = ? AND ref != ? AND estado IN ('pendiente', 'pagada', 'revisar')").bind(r.clave, r.ref).all()).results;
  if (!juntas.length) return;
  const mias = (await env.DB.prepare('SELECT n, nombre, datos, firma, creada, ip FROM fichas WHERE ref = ?').bind(r.ref).all()).results;
  await env.DB.batch(juntas.flatMap(j => mias.map(f => env.DB.prepare('INSERT OR REPLACE INTO fichas (ref, n, nombre, datos, firma, creada, ip) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(j.ref, f.n, f.nombre, f.datos, f.firma, f.creada, f.ip))));
}
async function fichasLeer(env, q, d) {
  const r = await env.DB.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(d.ref || '')).first();
  if (!r) throw err('No encontramos la reserva.');
  if (q.rol !== 'admin' && q.rol !== 'recepcion' && !parseLista(r.instructores).includes(q.yo)) throw err('Esta clase no es tuya.');
  const fs = await fichasDe(env.DB, r.ref);
  return { ok: true, ref: r.ref, personas: r.personas, cliente: r.nombre, actividad: await actividad(env, r), link: linkFicha(r),
    fichas: fs.map(f => Object.assign(JSON.parse(f.datos), { n: f.n, firma: f.firma, creada: f.creada })) };
}

// ---------- Tuu (máquina de pago de la recepción) ----------
// Lee las ventas de la máquina Tuu con su API de reportes (clave TUU_KEY en Cloudflare) y las guarda en D1 (tabla tuu_ventas).
// Cada venta se separa sola por el nombre del producto: Renta/Arriendo → rentas; Clase/Grupal → clases; lo demás → productos.
// Venta sin producto (solo el monto): si calza con una clase de la Agenda pagada con POS ese día y por ese monto, es esa clase
// (ya está contada en la Agenda, no se suma de nuevo; solo se descuenta su comisión). Si no calza, queda "Por revisar" en Finanzas.
const TUU_API = 'https://integrations.payment.haulmer.com/Report/get-report';
const TUU_CADA_MIN = 15;
const TUU_DESDE = '2026-11-16'; // Isidora (15-11): Finanzas cuenta Tuu y Panel Storm desde el lunes 16 de noviembre; lo anterior está en la planilla 2026.
const TUU_CATS = ['producto', 'renta', 'clase', 'academia', 'anulada']; // Isidora (21-11): 'anulada' = venta anulada en la máquina (Tuu la sigue mostrando como pagada): no cuenta en nada
const TUU_DIAS_ANTES = 14; // una venta Tuu calza con una clase POS hasta 14 días después del pago
async function tuuTablas(db) {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS tuu_ventas (id TEXT PRIMARY KEY, fecha TEXT NOT NULL, hora TEXT NOT NULL, monto INTEGER NOT NULL, comision INTEGER NOT NULL DEFAULT 0, tipo TEXT NOT NULL DEFAULT '', items TEXT NOT NULL DEFAULT '[]', estado TEXT NOT NULL DEFAULT '', categoria TEXT NOT NULL DEFAULT '', quien TEXT NOT NULL DEFAULT '')"),
    db.prepare('CREATE INDEX IF NOT EXISTS tuu_fecha ON tuu_ventas(fecha)'),
    db.prepare("CREATE TABLE IF NOT EXISTS tuu_sync (mes TEXT PRIMARY KEY, ms INTEGER NOT NULL, error TEXT NOT NULL DEFAULT '')")
  ]);
}
// Isidora (23-11): en verano habrá miles de ventas → catálogo Tuu cerrado; el nombre del producto dice a qué área va.
// 'academia' = pago en persona de Verano, Anual o Adultos: ya está anotado en su planilla, así que no suma de nuevo (solo su comisión).
const tuuCatItem = n => /\b(verano|anual|adultos|academia|mensualidad|inscripci[oó]n)\b/i.test(n) ? 'academia' : /\b(renta|rentas|arriendo|arriendos|arrienda|alquiler|da[ñn]o|da[ñn]os|reposici[oó]n|rotura)\b/i.test(n) ? 'renta' : /\b(clase|clases|grupal|curso|lecci[oó]n)\b/i.test(n) ? 'clase' : 'producto';
// Venta por monto libre: Tuu manda un producto genérico "Nombre ítem 1" (con un carácter invisible). Se trata como sin nombre.
const tuuNombre = n => { const t = String(n || '').replace(/[\u0000-\u001f\u007f]/g, '').trim(); return /^(nombre\s+)?[ií]tem\s*\d*$/i.test(t) ? '' : t; };
// Id de la venta: algunas llegan con saleId "N/A"; ahí se arma uno con la máquina, la hora y el monto.
const tuuId = v => { const ok = x => x != null && String(x).trim() && !/^n\/?a$/i.test(String(x).trim()); return ok(v.saleId) ? String(v.saleId) : ok(v.sequenceNumber) ? 'seq-' + v.sequenceNumber : 'x-' + (v.posSerialNumber || '') + '-' + (v.paymentDataTime || '') + '-' + (v.amount || 0); };
const tuuEfectivo = t => /cash|efectivo/i.test(String(t || ''));
async function tuuPedir(env, desde, hasta) {
  const out = [];
  for (let page = 1; page <= 100; page++) {
    const r = await fetch(env.TUU_API || TUU_API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': env.TUU_KEY },
      body: JSON.stringify({ Filters: { StartDate: desde, EndDate: hasta }, page, pageSize: 20 }) });
    const txt = await r.text();
    let j = null; try { j = JSON.parse(txt.replace(/,\s*([\]}])/g, '$1')); } catch (_) {}
    if (r.status === 404 || (j && String(j.code) === '404')) break; // sin ventas en esas fechas
    if (!r.ok || !j || !j.content) throw new Error('Tuu ' + r.status + ': ' + String((j && j.message) || txt).slice(0, 160));
    const c = j.content, lista = Array.isArray(c.reports) ? c.reports : [];
    out.push(...lista);
    if (!lista.length || page >= (Number(c.totalPages) || 1)) break;
  }
  return out;
}
/** Trae de Tuu las ventas del mes (AAAA-MM) si la copia tiene más de 15 minutos. */
async function tuuSincronizar(env, mes, forzar) {
  if (!env.TUU_KEY) return { ok: false, error: 'Falta la clave de Tuu' };
  const db = env.DB; await tuuTablas(db);
  const hoy = ahoraChile().fecha;
  if (mes > hoy.slice(0, 7) || mes < TUU_DESDE.slice(0, 7)) return { ok: true };
  const antes = await db.prepare('SELECT ms FROM tuu_sync WHERE mes = ?').bind(mes).first();
  // Meses ya cerrados (más de 3 días después) no se vuelven a pedir si ya se trajeron una vez después de cerrar.
  const fin = mes + '-' + String(new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate()).padStart(2, '0');
  const cerrado = sumarDias(fin, 3) < hoy;
  if (antes && !forzar && (cerrado ? antes.ms > Date.parse(sumarDias(fin, 3) + 'T12:00:00Z') : Date.now() - antes.ms < TUU_CADA_MIN * 60000)) return { ok: true, ms: antes.ms };
  const hasta = fin < hoy ? fin : hoy;
  try {
    const tramos = [[mes + '-01', hasta < mes + '-15' ? hasta : mes + '-15']];
    if (hasta >= mes + '-16') tramos.push([mes + '-16', hasta]);
    const ventas = [];
    for (const [a, b] of tramos) ventas.push(...await tuuPedir(env, a, b));
    const st = ventas.filter(v => v && v.paymentDataTime).map(v => {
      const t = String(v.paymentDataTime || ''), x = v.extraData || {};
      const items = (Array.isArray(x.items) ? x.items : []).map(i => ({ nombre: tuuNombre(i.name), cantidad: Number(i.quantity) || 1, precio: Math.round(Number(i.price) || 0) }));
      const com = tuuEfectivo(v.typeTransaction) ? 0 : Math.round(Number(x.amountCommission) || 0);
      return db.prepare('INSERT INTO tuu_ventas (id, fecha, hora, monto, comision, tipo, items, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET fecha = excluded.fecha, hora = excluded.hora, monto = excluded.monto, comision = excluded.comision, tipo = excluded.tipo, items = excluded.items, estado = excluded.estado')
        .bind(tuuId(v), t.slice(0, 10), t.slice(11, 16), Math.round(Number(v.amount) || 0), com, String(v.typeTransaction || ''), JSON.stringify(items), String(v.status || ''));
    });
    for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    await db.prepare("INSERT OR REPLACE INTO tuu_sync (mes, ms, error) VALUES (?, ?, '')").bind(mes, Date.now()).run();
    return { ok: true, ms: Date.now(), ventas: ventas.length };
  } catch (x) {
    console.error(x);
    await db.prepare('INSERT OR REPLACE INTO tuu_sync (mes, ms, error) VALUES (?, ?, ?)').bind(mes, antes ? antes.ms : 0, String(x.message).slice(0, 300)).run();
    return { ok: false, error: x.message };
  }
}
/** Suma del mes por categoría, con la lista de ventas por revisar. */
async function tuuResumen(env, mes, forzar, soloCalces) {
  if (!env.TUU_KEY) return { ok: false, error: 'Falta la clave de Tuu' };
  const sync = soloCalces ? { ok: true } : await tuuSincronizar(env, mes, forzar);
  const db = env.DB;
  const [{ results: ventas }, { results: agenda }, est] = await Promise.all([
    db.prepare("SELECT * FROM tuu_ventas WHERE substr(fecha,1,7) = ? AND fecha >= ? AND fecha < ? ORDER BY fecha, hora").bind(mes, TUU_DESDE, PANEL_DESDE).all(),
    colCobrada(db).then(() => db.prepare("SELECT ref, fecha, hora, total, nombre, medio, saldos, creada, cobrada FROM reservas WHERE fecha >= ? AND fecha <= ? AND estado = 'pagada'").bind(mes + '-01', sumarDias(mes + '-' + String(new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate()).padStart(2, '0'), TUU_DIAS_ANTES)).all().then(x => ({ results: x.results.flatMap(r => partesPago(r).filter(p => ['POS', 'Efectivo'].includes(p.medio)).map(p => ({ ref: r.ref + p.k, fecha: r.fecha, hora: r.hora, nombre: r.nombre + (p.k ? ' (diferencia)' : ''), total: p.monto, medio: p.medio, creada: p.k ? '' : String(r.creada || ''), cobrada: p.k ? '' : (r.cobrada || '') }))) }))
      .then(async x => { const k = (await packsDelMes(db, mes)).filter(p => !esGift(p) && (p.medio === 'POS' || p.medio === 'Efectivo')); x.results = x.results.concat(k.map(p => ({ ref: p.id, fecha: p.fecha_pago, hora: '', total: p.total, nombre: 'Pack ' + p.nombre, medio: p.medio }))); return x; })),
    db.prepare('SELECT ms, error FROM tuu_sync WHERE mes = ?').bind(mes).first()
  ]);
  const r = { ok: true, mes, desde: TUU_DESDE, ventas: 0, total: 0, productos: 0, rentas: 0, clases: 0, sinNombre: 0, agenda: 0, academia: 0,
    comProductos: 0, comRentas: 0, comClases: 0, comSinNombre: 0, comAgenda: 0, comAcademia: 0, efectivo: 0, tarjeta: 0, porRevisar: [], detalle: [],
    actualizado: est ? est.ms : 0, error: sync.ok ? '' : (est && est.error) || sync.error || '' };
  // Tarjeta en Tuu calza con clase anotada POS; efectivo en Tuu calza con clase anotada Efectivo (o POS).
  // Isidora (20-11): el pago en Tuu siempre es antes de la clase o el mismo día. Calza con una clase del mismo monto
  // ese día o hasta TUU_DIAS_ANTES días después. Primero se juntan las del mismo día; después las demás, por la clase más cercana. Cada clase se usa una vez.
  const usadas = new Set(), calces = new Map();
  const vivas = ventas.filter(v => v.categoria !== 'anulada' && !/cancel|rechaz|reject|fail|anul|revers|refund|devol/i.test(v.estado));
  const buscaClase = v => {
    let items = []; try { items = JSON.parse(v.items || '[]'); } catch (_) {}
    const conNombre = items.filter(i => i.nombre && i.precio);
    return !conNombre.length || conNombre.every(i => tuuCatItem(i.nombre) === 'clase');
  };
  const sirve = (v, x) => { const ef = tuuEfectivo(v.tipo); return !usadas.has(x.ref) && x.total === v.monto && (x.medio === 'POS' || (ef && x.medio === 'Efectivo')); };
  const tope = v => sumarDias(v.fecha, TUU_DIAS_ANTES);
  const minutos = t => { const m = String(t || '').match(/(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/); return m ? diaUTC(m[1]) / 60000 + +m[2] * 60 + +m[3] : NaN; };
  // Isidora (22-11): "que todo se cuadre solo". Orden del cruce (cada clase y cada venta se usan una vez):
  //  1) Venta Tuu hecha justo al anotar la clase en el Panel (desde 5 min antes hasta 3 h después), mismo monto: es esa clase.
  //  2) Misma fecha y mismo monto.
  //  3) Clase grupal: varias ventas sin producto del mismo día que suman justo el total de una clase (ej. 9 personas: 6 con tarjeta + 3 en efectivo).
  //  4) Mismo monto, clase hasta 14 días después (la más cercana).
  //  5) Clase grupal con pagos de varios días antes de la clase.
  const libre = v => !calces.has(v.id);
  vivas.filter(buscaClase).forEach(v => {
    const t = minutos(v.fecha + ' ' + v.hora);
    const a = agenda.filter(x => x.creada && sirve(v, x) && x.fecha >= v.fecha && x.fecha <= tope(v) && t - minutos(x.creada) >= -5 && t - minutos(x.creada) <= 180)
      .sort((p, q) => Math.abs(t - minutos(p.creada)) - Math.abs(t - minutos(q.creada)))[0];
    if (a) { usadas.add(a.ref); calces.set(v.id, a); }
  });
  vivas.filter(v => buscaClase(v) && libre(v)).forEach(v => { const a = agenda.find(x => x.fecha === v.fecha && sirve(v, x)); if (a) { usadas.add(a.ref); calces.set(v.id, a); } });
  const libres = vivas.filter(v => buscaClase(v) && !['producto', 'renta'].includes(v.categoria)); // no se toman las que marcaste Producto o Renta
  const grupo = (cands, meta) => { // busca ventas que sumen justo 'meta' (2 o más); corta si es demasiado largo
    let pasos = 0; const sel = [];
    const ir = (i, falta) => { if (falta === 0) return sel.length >= 2; if (falta < 0 || i >= cands.length || ++pasos > 20000) return false;
      sel.push(cands[i]); if (ir(i + 1, falta - cands[i].monto)) return true; sel.pop(); return ir(i + 1, falta); };
    return ir(0, meta) ? sel.slice() : null;
  };
  const grupos = mismoDia => agenda.filter(x => !usadas.has(x.ref)).sort((p, q) => (p.fecha + p.hora).localeCompare(q.fecha + q.hora)).forEach(a => {
    const okV = v => libre(v) && v.monto < a.total && (a.medio === 'POS' || tuuEfectivo(v.tipo));
    let g = null;
    if (mismoDia) { const cands = libres.filter(v => okV(v) && v.fecha === a.fecha).slice(0, 30); g = cands.length >= 2 && grupo(cands, a.total); }
    else {
      const dias = [...new Set(libres.filter(v => okV(v) && v.fecha < a.fecha && tope(v) >= a.fecha).map(v => v.fecha))].sort((p, q) => q.localeCompare(p));
      for (const dia of dias) { const cands = libres.filter(v => okV(v) && v.fecha === dia).slice(0, 30); g = cands.length >= 2 && grupo(cands, a.total); if (g) break; }
      if (!g) { const cands = libres.filter(v => okV(v) && v.fecha <= a.fecha && tope(v) >= a.fecha).sort((p, q) => (q.fecha + q.hora).localeCompare(p.fecha + p.hora)).slice(0, 25); g = cands.length >= 2 && grupo(cands, a.total); }
    }
    if (g) { usadas.add(a.ref); g.forEach(v => calces.set(v.id, Object.assign({}, a, { grupo: g.length }))); }
  });
  grupos(true);
  vivas.filter(v => buscaClase(v) && libre(v)).forEach(v => {
    const a = agenda.filter(x => x.fecha > v.fecha && x.fecha <= tope(v) && sirve(v, x)).sort((p, q) => (p.fecha + p.hora).localeCompare(q.fecha + q.hora))[0];
    if (a) { usadas.add(a.ref); calces.set(v.id, a); }
  });
  grupos(false);
  if (soloCalces) return usadas;
  // Isidora (22-11): "que todo se cuadre solo". Una venta sin producto que no es clase se ordena sola si su monto es el precio
  // de algo que ya se vendió con nombre en Tuu (ej. "Renta Softboard" $15.000) o de una venta que ya marcaste antes,
  // siempre que ese monto sea de una sola cosa (solo renta o solo producto). Si el monto calza con las dos, o con ninguna, queda por revisar.
  const precios = new Map(); // monto → Set(categoría)
  const anota = (m, cat) => { if (m > 0 && (cat === 'renta' || cat === 'producto')) (precios.get(m) || precios.set(m, new Set()).get(m)).add(cat); };
  (await db.prepare("SELECT monto, items, categoria FROM tuu_ventas WHERE fecha >= ?").bind(sumarDias(mes + '-01', -120)).all()).results.forEach(v => {
    if (v.categoria) return anota(v.monto, v.categoria);
    let it = []; try { it = JSON.parse(v.items || '[]'); } catch (_) {}
    it.filter(i => i.nombre && i.precio).forEach(i => anota(i.precio, tuuCatItem(i.nombre)));
  });
  const porPrecio = m => { const c = precios.get(m); return c && c.size === 1 ? [...c][0] : ''; };
  const calzaAgenda = v => calces.get(v.id);
  const nomClase = (v, a) => (a.fecha === v.fecha ? '' : a.fecha.slice(8, 10) + '-' + a.fecha.slice(5, 7) + ' ') + a.hora + ' · ' + a.nombre + (a.grupo ? ' (' + a.grupo + ' pagos)' : '');
  const suma = (cat, monto, com) => {
    const k = { producto: 'productos', renta: 'rentas', clase: 'clases', revisar: 'sinNombre', agenda: 'agenda', academia: 'academia' }[cat];
    const c = { producto: 'comProductos', renta: 'comRentas', clase: 'comClases', revisar: 'comSinNombre', agenda: 'comAgenda', academia: 'comAcademia' }[cat];
    r[k] += monto; r[c] += com;
  };
  vivas.forEach(v => {
    r.ventas++; r.total += v.monto; if (tuuEfectivo(v.tipo)) r.efectivo += v.monto; else r.tarjeta += v.monto;
    let items = []; try { items = JSON.parse(v.items || '[]'); } catch (_) {}
    const base = { id: v.id, fecha: v.fecha, hora: v.hora, monto: v.monto, comision: v.comision, pago: tuuEfectivo(v.tipo) ? 'Efectivo' : 'Tarjeta', productos: items.map(i => (i.cantidad > 1 ? i.cantidad + ' × ' : '') + i.nombre).join(', ') };
    // Isidora (14-11): las clases siempre quedan anotadas en otro lado (Agenda, planilla). Las que pasan por Tuu no suman de nuevo: solo su comisión.
    // Isidora (15-11): la clase a veces se anota en el Panel después de cobrar en Tuu. El cruce se rehace cada vez que se lee,
    // así que una venta sin producto pasa sola a "clase ya anotada" cuando aparece la clase POS de ese día y monto (aunque antes se haya marcado renta o producto).
    if (!items.some(i => i.nombre && i.precio)) { const a0 = calzaAgenda(v); if (a0) { suma('agenda', v.monto, v.comision); r.detalle.push(Object.assign(base, { categoria: 'agenda', clase: nomClase(v, a0) })); return; } }
    if (v.categoria === 'clase') { suma('agenda', v.monto, v.comision); r.detalle.push(Object.assign(base, { categoria: 'agenda', aMano: true })); return; }
    if (TUU_CATS.includes(v.categoria)) { suma(v.categoria, v.monto, v.comision); r.detalle.push(Object.assign(base, { categoria: v.categoria, aMano: true })); return; }
    const conNombre = items.filter(i => i.nombre && i.precio);
    const cats = [...new Set(conNombre.map(i => tuuCatItem(i.nombre)))];
    // Sin producto, o solo "clase": ¿es una clase de la Agenda pagada con POS?
    if (!conNombre.length || (cats.length === 1 && cats[0] === 'clase')) {
      const a = calzaAgenda(v);
      if (a) { suma('agenda', v.monto, v.comision); r.detalle.push(Object.assign(base, { categoria: 'agenda', clase: nomClase(v, a) })); return; }
    }
    // Isidora (15-11): una venta sin producto es clase SOLO si calza con una clase POS del Panel (arriba). Si no calza, es renta o producto: queda "Por revisar".
    if (!conNombre.length && porPrecio(v.monto)) { const cat = porPrecio(v.monto); suma(cat, v.monto, v.comision); r.detalle.push(Object.assign(base, { categoria: cat, solo: true })); r.ordenadasSolas = (r.ordenadasSolas || 0) + 1; return; }
    if (!conNombre.length) { suma('revisar', v.monto, v.comision); r.porRevisar.push(base); r.detalle.push(Object.assign(base, { categoria: 'revisar' })); return; }
    // Con nombre de clase ("Clase 2 Personas"): es una clase ya anotada. No se suma de nuevo; solo su comisión.
    // Isidora (23-11): si no calza con ninguna clase POS del Panel, no suma en ninguna parte: sale en el cuadre como "falta anotar la clase".
    if (cats.length === 1 && cats[0] === 'clase') { suma('agenda', v.monto, v.comision); r.detalle.push(Object.assign(base, { categoria: 'agenda', catalogo: true })); return; }
    // Una venta puede traer productos y rentas juntos: se reparte según el precio de cada uno.
    const bruto = conNombre.reduce((t, i) => t + i.precio * i.cantidad, 0) || 1;
    let restoM = v.monto, restoC = v.comision;
    cats.forEach((cat, n) => {
      const parte = conNombre.filter(i => tuuCatItem(i.nombre) === cat).reduce((t, i) => t + i.precio * i.cantidad, 0) / bruto;
      const m = n === cats.length - 1 ? restoM : Math.round(v.monto * parte), c = n === cats.length - 1 ? restoC : Math.round(v.comision * parte);
      restoM -= m; restoC -= c; suma(cat, m, c);
    });
    r.detalle.push(Object.assign(base, { categoria: cats.length === 1 ? cats[0] : 'mixta' }));
  });
  r.comision = r.comProductos + r.comRentas + r.comClases + r.comSinNombre + r.comAgenda + r.comAcademia;
  // Isidora (22-11): "¿cómo sé que nada está duplicado?". Cuadre entre las clases POS del Panel y las ventas Tuu.
  // Una clase POS del Panel suma en Escuela; su venta en Tuu NO suma (solo la comisión). Lo que puede fallar:
  //  - Por revisar: suman como "Sin nombre"; si eran clases ya anotadas, están contadas dos veces hasta que las marques.
  //  - Marcadas "Clase" sin clase POS en el Panel: no suman en ninguna parte (falta anotar la clase).
  //  - Clase POS del Panel sin venta en Tuu: suma, pero no se ve el pago en la máquina (¿se cobró?).
  const hoy = ahoraChile().fecha;
  // Clases de los primeros días del mes que se pagaron en Tuu el mes anterior: ya calzaron allá.
  const mesAntes = sumarDias(mes + '-01', -1).slice(0, 7);
  let antes = new Set(); if (mesAntes >= TUU_DESDE.slice(0, 7)) try { antes = await tuuResumen(env, mesAntes, false, true); } catch (_) {}
  // Clases antes del 16-11, o anotadas antes del 16-11 (se cobraron antes de que la app leyera Tuu): no se revisan.
  const posMes = agenda.filter(x => x.medio === 'POS' && x.fecha.slice(0, 7) === mes && x.fecha >= TUU_DESDE && x.fecha <= hoy && x.fecha < PANEL_DESDE && !(x.creada && x.creada.slice(0, 10) >= PANEL_DESDE) && !(x.cobrada && x.cobrada >= PANEL_DESDE) && !antes.has(x.ref) && !(x.creada && x.creada.slice(0, 10) < TUU_DESDE));
  const claseAMano = r.detalle.filter(x => x.categoria === 'agenda' && (x.aMano || x.catalogo));
  r.cuadre = {
    posPanel: posMes.reduce((t, x) => t + x.total, 0), posPanelN: posMes.length,
    calzadas: posMes.filter(x => usadas.has(x.ref)).reduce((t, x) => t + x.total, 0),
    sinTuu: posMes.filter(x => !usadas.has(x.ref)).map(x => ({ fecha: x.fecha, hora: x.hora, nombre: x.nombre, monto: x.total })),
    claseSinPanel: claseAMano.map(x => ({ id: x.id, fecha: x.fecha, hora: x.hora, monto: x.monto, pago: x.pago, producto: x.catalogo ? x.productos : '' })),
    porRevisar: r.porRevisar.reduce((t, x) => t + x.monto, 0),
    grupos: r.detalle.filter(x => / pagos\)$/.test(x.clase || '')).length, solas: r.ordenadasSolas || 0
  };
  return r;
}
async function tuuAsignar(env, q, d) {
  const cat = TUU_CATS.includes(d.categoria) ? d.categoria : '';
  await tuuTablas(env.DB);
  const v = await env.DB.prepare('SELECT id, fecha FROM tuu_ventas WHERE id = ?').bind(String(d.id || '')).first();
  if (!v) throw err('No encontramos esa venta.');
  await env.DB.prepare('UPDATE tuu_ventas SET categoria = ?, quien = ? WHERE id = ?').bind(cat, q.email, v.id).run();
  await anotar(env.DB, q, 'tuu ' + v.id + ' → ' + (cat || 'automático'));
  return tuuMes(env, v.fecha.slice(0, 7));
}

// ---------- entrada ----------
// Isidora (27-12): todo lo que se guarda deja el sello de cambios al día (functions/lib/sello.js).
export async function onRequest(context) {
  const s = conSello(context);
  try { return await atender(s.context); } finally { s.cerrar(); }
}
async function atender(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  // En la vista previa (*.storm-app.pages.dev) los links de pago, ficha y Agenda apuntan a la misma vista previa
  const base = /(^|\.)storm-app\.pages\.dev$/.test(url.hostname) ? url.origin : 'https://app.stormsurf.cl';
  PAGINA = base + '/reservar/'; PANEL = base + '/agenda/';
  try {
    if (!env.DB) throw err('Las reservas en línea no están activas en este momento. Escríbenos por WhatsApp.');
    // Aviso de Mercado Pago (webhook de órdenes), si se configura con esta URL + ?mp=1
    if (url.searchParams.get('mp')) {
      let id = url.searchParams.get('data.id') || url.searchParams.get('id');
      try { const b = await request.clone().json(); if (b && b.data && b.data.id) id = b.data.id; } catch (_) {}
      const e = conEspera(context);
      if (id) { const r = await env.DB.prepare('SELECT * FROM reservas WHERE orden_mp = ?').bind(String(id)).first(); if (r) await revisarPago(env, r, e.ctx);
        else { await linkTabla(env.DB); const L = await env.DB.prepare('SELECT * FROM links WHERE orden_mp = ?').bind(String(id)).first(); if (L) await revisarLink(env, L, e.ctx); } }
      await e.listo();
      return json({ ok: true });
    }
    // Pago con Flow o Webpay desde /pagar: se vuelve a revisar allá (no se confía en lo que llega)
    if (url.searchParams.get('externo')) {
      const b = await request.json().catch(() => ({})), e = conEspera(context);
      if (/^LK-/.test(String(b.ref || ''))) { await linkTabla(env.DB); const L = await env.DB.prepare('SELECT * FROM links WHERE ref = ?').bind(String(b.ref)).first(); if (L && b.token && (L.orden_mp === 'flow:' + b.token || L.orden_mp === 'webpay:' + b.token)) await revisarLink(env, L, e.ctx); await e.listo(); return json({ ok: true }); }
      const r = b.ref ? await env.DB.prepare('SELECT * FROM reservas WHERE ref = ?').bind(String(b.ref)).first() : null;
      if (r && b.token && (r.orden_mp === 'flow:' + b.token || r.orden_mp === 'webpay:' + b.token)) await revisarPago(env, r, e.ctx);
      await e.listo();
      return json({ ok: true });
    }
    if (url.searchParams.get('tarea')) {
      if (!env.TAREA_CLAVE || url.searchParams.get('tarea') !== env.TAREA_CLAVE) return json({ ok: false }, 403);
      await pruebaCorreo(env).catch(e => console.error(e));
      const rv = await revisionAutomatica(env, context);
      rv.mp = await revisarPagosMP(env).catch(() => 0); // Mercado Pago (Apple Pay) pagado sin volver a Storm
      rv.boletas = await reintentarBoletas(env).catch(() => 0);
      // Isidora 15-12: cuando quedan 20 folios de boleta exenta o menos, le llega un aviso (una vez al día) para pedir más en Haulmer.
      const fx = await foliosExentos(env).catch(() => null);
      if (fx != null && fx <= 20) {
        const hoy = ahoraChile().fecha, ya = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'aviso_folios'").first().catch(() => null);
        if (!ya || ya.valor !== hoy) {
          await env.DB.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('aviso_folios', ?)").bind(hoy).run();
          const texto = 'Quedan ' + fx + ' folios de boleta exenta. Pide más en Haulmer: Documentos Electrónicos > Timbrar Folios.';
          await rnTablas(env.DB);
          await env.DB.prepare("INSERT INTO notas (id, creada_ms, por, tipo, texto, importante, para, por_email) VALUES (?, ?, 'Storm', 'aviso', ?, 1, 'isidora', '')").bind(nuevoId('N', ahoraChile()), Date.now(), texto).run();
          await enviarPush(env, ((await ajustes(env.DB)).admins || []).map(norm), 'Quedan pocos folios ⚠️', texto, '', PANEL.replace(/agenda\/$/, 'storm/') + '?area=notas').catch(e => console.error(e));
        }
        rv.folios = fx;
      }
      return json(rv);
    }
    if (request.method === 'GET') return json({ ok: true, servicio: 'Storm Escuela · reservas' });
    if (request.method !== 'POST') return json({ ok: false, error: 'Método no permitido' }, 405);
    const d = await request.json().catch(() => ({}));
    const acc = d.accion;
    if (acc === 'disponibilidad') return json(await disponibilidad(env.DB, d));
    if (acc === 'reservar') return json(Array.isArray(d.turnos) && d.turnos.length > 1 ? await reservarVarias(env, d, context) : await reservar(env, d, context));
    if (acc === 'pack-ver') return json(await packVer(env, d));
    if (acc === 'regalo-info') return json(await regaloInfo(env));
    if (acc === 'regalo') return json(await regaloComprar(env, d));
    if (acc === 'gift-codigo') return json(await giftCodigo(env, d));
    if (acc === 'regalo-ver') return json(await regaloVer(env, d, context));
    if (acc === 'estado') return json(await estado(env, d, context));
    if (acc === 'ficha') return json(await fichaVer(env, d));
    if (acc === 'ficha-guardar') return json(await fichasGuardar(env, d, request, [{ n: d.n, datos: d.datos, firma: d.firma }]));
    if (acc === 'fichas-guardar') return json(await fichasGuardar(env, d, request, d.fichas));
    if (acc === 'ficha-usar') return json(await fichaUsar(env, d));
    if (acc === 'resena') return json(await resenaGuardar(env, d, context));
    if (acc === 'renta-hoja') return json(await hojaPublica(env, d, false));
    if (acc === 'renta-aceptar') return json(await hojaPublica(env, d, true));
    // Vista previa sin código (Isidora 11-12): solo Responder, solo donde está la variable RESPONDER_DEMO (nunca en producción).
    if (acc === 'dudas' && d.demo === '1' && env.RESPONDER_DEMO === '1' && /\.storm-app\.pages\.dev$/.test(url.hostname)) return json(await dudasAccion(env, { email: 'vista-previa', rol: 'recepcion' }, d));
    // Vista previa sin código de la Agenda (Isidora 13-12): solo mirar, en *.storm-app.pages.dev. Sin clientes ni plata: solo horarios del equipo.
    if (acc === 'escuela' && d.demo === '1' && /\.storm-app\.pages\.dev$/.test(url.hostname)) return json(await agendaDemo(env, d));
    const q = await quien(env, d);
    // Isidora (27-12): la recepción pregunta cada 30 s solo si algo cambió (sale de la misma lectura de la sesión).
    if (acc === 'sello') return json({ ok: true, sello: q.sello });
    if (acc === 'fichas') return json(await fichasLeer(env, q, d));
    if (acc === 'ficha-vigente') return json(await fichaVigentePanel(env, q, d));
    if (acc === 'escuela') return json(await panel(env, q));
    if (acc === 'en-escuela') return json(await enEscuelaAccion(env, q, d));
    if (acc === 'pagos-semana') return json(await pagosSemana(env, q, d));
    if (acc === 'disponible') return json(await disponible(env, q, d));
    if (acc === 'semana') return json(await semanaTipo(env, q, d));
    if (acc === 'dia-horas') return json(await diaHoras(env, q, d));
    if (acc === 'activarme') return json(await activarme(env, q, d));
    if (acc === 'vacaciones') return json(await vacaciones(env, q, d, context));
    if (acc === 'rentas') return json(await rentasAccion(env, q, d));
    if (acc === 'tienda') return json(await tiendaAccion(env, q, d));
    if (acc === 'link') return json(await linkAccion(env, q, d, context));
    if (acc === 'cierre') return json(await cierreAccion(env, q, d));
    if (acc === 'verano') return json(await veranoAccion(env, q, d));
    if (acc === 'ventas-hechas') { if (q.rol !== 'admin') throw err('Solo administradores.'); return json(Object.assign({ ok: true }, await hechoDias(env, /^\d{4}-\d{2}$/.test(String(d.mes || '')) ? d.mes : ahoraChile().fecha.slice(0, 7)))); }
    if (acc === 'ventas-dias') { if (q.rol !== 'admin') throw err('Solo administradores.'); return json(Object.assign({ ok: true }, await ventasDias(env, /^\d{4}-\d{2}$/.test(String(d.mes || '')) ? d.mes : ahoraChile().fecha.slice(0, 7)))); }
    if (acc === 'tuu-control') { if (q.rol !== 'admin') throw err('Solo administradores.'); return json(Object.assign({ ok: true }, await tuuControl(env, /^\d{4}-\d{2}$/.test(String(d.mes || '')) ? d.mes : ahoraChile().fecha.slice(0, 7)))); }
    if (acc === 'notas') return json(await notasAccion(env, q, d, context));
    if (acc === 'checklist') return json(await checklistAccion(env, q, d));
    if (acc === 'dudas') return json(await dudasAccion(env, q, d));
    if (q.rol !== 'admin' && !(q.rol === 'recepcion' && ['editar', 'cancelar', 'datos', 'manual', 'saldo', 'pack', 'bono', 'cobrar-clases', 'ayudante'].includes(acc))) throw err('Solo un administrador puede hacer esto.');
    if (acc === 'finanzas-mes') return json(await finanzasMes(env, d));
    if (acc === 'tuu-mes') return json(await tuuMes(env, /^\d{4}-\d{2}$/.test(String(d.mes || '')) ? d.mes : ahoraChile().fecha.slice(0, 7), d.forzar));
    if (acc === 'caja') return json(await cajaAccion(env, q, d));
    if (acc === 'tuu-revisar') return json(await tuuRevisar(env, q, d));
    if (acc === 'tuu-mover') return json(await tuuMover(env, q, d));
    if (acc === 'tuu-asignar') return json(await tuuAsignar(env, q, d));
    if (acc === 'resena-prueba') { const a = await ajustes(env.DB); if (!googleResena(a)) throw err('Primero pega el link de Google.'); await enviarCorreo(env, { to: q.email, subject: '¿Cómo estuvo tu clase de surf?', html: correoResena({ ref: 'PRUEBA', clave: 'prueba', nombre: 'Camila Prueba' }), body: 'Prueba' }); return json({ ok: true }); }
    if (acc === 'probar-push') { if (!env.ONESIGNAL_KEY) throw err('Falta ONESIGNAL_KEY en Cloudflare.'); const r = await enviarPush(env, [q.email], 'Prueba de Agenda Storm 🌊', 'Si ves esto, las notificaciones funcionan.'); return json({ ok: true, enviado: r === true, detalle: r === true ? '' : String(r) }); }
    if (acc === 'editar') return json(await editar(env, q, d, context));
    if (acc === 'cancelar') return json(await cancelar(env, q, d, context));
    if (acc === 'bono') return json(await bonoAccion(env, q, d));
    if (acc === 'ayudante') return json(await ayudante(env, q, d, context));
    if (acc === 'datos') return json(await datos(env, q, d, context));
    if (acc === 'saldo') return json(await cobrarSaldo(env, q, d));
    if (acc === 'cobrar-clases') return json(await cobrarClases(env, q, d, context));
    if (acc === 'manual') return json(await manual(env, q, d, context));
    if (acc === 'pack') return json(await packAccion(env, q, d));
    if (acc === 'instructor') return json(await guardarInstructor(env, q, d));
    if (acc === 'ajustes') return json(await guardarAjustes(env, q, d));
    if (acc === 'fijo') return json(await guardarFijo(env, q, d));
    if (acc === 'sincronizar') { await sincronizarAnual(env, true); return json(await panel(env, q)); }
    if (acc === 'revisar') return json(await revisionAutomatica(env, context));
    throw err('Acción desconocida');
  } catch (x) {
    console.error(x);
    return json({ ok: false, error: x.publico ? x.message : 'Algo falló. Intenta de nuevo en un momento.' });
  }
}

