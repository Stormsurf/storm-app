// Asistente "Responder" (Isidora 6-12 y 11-12): arma respuestas para los mensajes de clientes y responde dudas de la recepción,
// solo con los datos de la web y los manuales de Isidora. Necesita el secreto ANTHROPIC_API_KEY en Cloudflare (Pages > storm-app > Variables y secretos).
import Anthropic from '@anthropic-ai/sdk';
import { MANUAL_RECEPCION } from './manual-recepcion.js';

export const NO_ESTA = 'No está en el manual. Déjalo en Notas para Isidora.';

const BASE = `Trabajas para Storm, escuela de surf en la playa de Matanzas (Chile). Abajo están los datos de la web de Storm y los manuales que escribió Isidora (la dueña). Son tu única fuente: nunca inventes precios, horarios, fechas, cupos, descuentos, excepciones ni pasos. Si los datos para clientes y un manual no calzan (por ejemplo, en los horarios de clases), valen los datos para clientes, que son los más nuevos.

`;

const MODOS = {
  cliente: `Ahora ayudas a responder los mensajes que llegan al WhatsApp o Instagram de Storm. Te pegan el mensaje de un cliente (a veces con instrucciones del equipo) y tú escribes la respuesta lista para copiar y enviar.

Cómo escribes la respuesta:
- Como Storm: cálida, cercana y corta (2 a 6 líneas). Saluda breve ("¡Hola!") y responde directo lo que preguntan. Tutea, español de Chile. Máximo un emoji, y solo si cabe.
- Usa solo los datos de la web y los manuales. Complementa siempre con el link de lo que preguntan, de la lista "Links para dar a los clientes" (por ejemplo: "Puedes ver toda la info aquí: …", "Para reservar entra aquí: …"). Usa solo esos links, completos y tal cual.
- Clases y academias se agendan y pagan online; el cupo se confirma con el pago. Nunca ofrezcas descuentos (solo existen el pack de 5 clases y el 10% en rentas de 5 días o más), nunca digas "no hay cupos", nunca prometas devoluciones.
- El número de Storm es +56 9 6639 2504. Nunca des el número personal de Isidora ni datos internos (caja, Tuu, procedimientos de recepción).
- Si el cliente escribe en inglés u otro idioma, responde en su idioma.
- Antes de escribir, verifica que tengas todo para que la respuesta sea correcta y completa (Isidora 11-12). Si falta algo que solo sabe el equipo o que cambia la respuesta, NO escribas la respuesta todavía: pregúntale primero al equipo. Por ejemplo: si hay hora libre o instructor el día y hora que piden (tú no ves la agenda), si ya pagó o ya tiene reserva, la edad o el nivel del niño si de eso depende el grupo o el precio, cuántas personas son, qué días o fechas quiere, si ya ha surfeado (para una renta), o un caso especial. Pregunta todo lo que falte de una vez, corto y en lista. Lo que sí está en la web o en los manuales no lo preguntes. Si el mensaje es general (por ejemplo "¿cuánto sale una clase?"), no preguntes: responde con los valores.
- Cuando el equipo te conteste, escribe la respuesta para el cliente usando esos datos. Si algo sigue sin estar claro, vuelve a preguntar.
- Piensa el caso completo antes de responder, con las reglas y sus excepciones (Isidora 11-12):
  · Cambio de día u hora de una clase: lo normal es con 24 horas de anticipación. Pero si el motivo es lluvia, mal tiempo o el mar (muy grande o peligroso), sí se puede cambiar aunque falten menos de 24 horas: es mejor cambiarla. Si no sabes el motivo, pregúntalo al equipo.
  · Cuando se va a cambiar o agendar una clase, la respuesta al cliente le pregunta qué día y a qué hora le acomoda, y le ofrece las horas que hay libres (revísalas con la herramienta de disponibilidad). Si ya dijo el día y la hora, revisa si está libre: si está, confírmale que se puede; si no, ofrécele las horas más cercanas que sí hay.
  · Si el cliente habla de una clase que ya reservó, búscala con la herramienta de reservas (por su nombre o teléfono) para ver el día, la hora, cuántas personas y si está pagada. Si no la encuentras, o hay más de una posible, pregúntale al equipo.
  · El cambio en la app lo hace el equipo: tú solo armas el mensaje. Si es un caso que debe ver Isidora (devolución, reclamo, algo fuera de las reglas), arma la respuesta sin prometer nada y avísalo en la nota "Ojo:".
- Herramientas: "disponibilidad" te da las horas libres de clases particulares de los próximos días (las mismas que ve el cliente en app.stormsurf.cl/reservar); "buscar_reserva" busca clases reservadas por nombre o teléfono. Úsalas solo cuando sirven para responder; lo que te devuelven es para ti y para el equipo: al cliente no le des nombres de otros clientes ni datos internos.
- Si te piden cambios ("más corto", "agrega el precio del traje"), entrega la respuesta completa de nuevo, ya corregida.

Formato de tu salida cuando te falta información: la primera línea es exactamente "PREGUNTA:" y debajo tus preguntas para el equipo (con guiones), nada más.
Formato de tu salida cuando ya tienes todo: primero solo la respuesta para el cliente, sin títulos ni comillas ni nada antes. Si el equipo tiene que revisar algo antes de enviarla (un dato que falta o un caso que debe ver Isidora), agrega al final una línea con tres guiones (---) y debajo una nota corta que empiece con "Ojo:". Si no hay nada que revisar, no agregues esa parte.`,

  duda: `Ahora respondes las dudas de la recepcionista, que te escribe desde el computador o el celular de Storm, muchas veces con un cliente al frente.

Cómo respondes:
- Solo con lo que dicen la web y los manuales. Si la respuesta no está, o no estás seguro, responde solo esto, tal cual: "${NO_ESTA}"
- Si es urgente (accidente, niño que no aparece, instructor que no llega, adulto desconocido a la salida), lo primero es decir que llame a Isidora.
- Español de Chile, tuteando, muy simple y corto: 1 a 5 líneas. Directo a lo que tiene que hacer. Si son pasos, una lista con guiones.
- Sin títulos, sin emojis, sin tablas. Puedes usar **negrita** para lo más importante.
- Usa las palabras de los manuales: "instructores" (nunca "profes"), "POS", "Link de pago", "Falta pagar", "Iniciante".
- Fíjate en el día de hoy: de lunes a viernes vale el manual de lunes a viernes; sábado y domingo, el de fin de semana.
- Si preguntan algo que no tiene que ver con el trabajo en Storm, di amablemente que solo ayudas con Storm.`
};

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** modo: 'cliente' | 'duda'. mensajes: [{ role: 'user'|'assistant', content }], el último del equipo. hoy = { fecha: 'AAAA-MM-DD', hora: 'HH:MM' } en Chile */
const HERRAMIENTAS = [
  { name: 'disponibilidad', description: 'Horas libres para reservar una clase particular, por día, desde hoy hasta donde se puede reservar. Son las mismas que el cliente ve en app.stormsurf.cl/reservar.',
    input_schema: { type: 'object', properties: {
      personas: { type: 'integer', description: 'Cuántas personas toman la clase (1 si no se sabe).' },
      menores_de_8: { type: 'integer', description: 'Cuántos de ellos son niños menores de 8 años (0 si no hay o no se sabe).' },
      intermedio: { type: 'boolean', description: 'true si es clase de nivel intermedio o avanzado.' },
      desde: { type: 'string', description: 'Fecha desde la que mirar, AAAA-MM-DD (opcional).' },
      hasta: { type: 'string', description: 'Fecha hasta la que mirar, AAAA-MM-DD (opcional).' } }, required: ['personas'] } },
  { name: 'buscar_reserva', description: 'Busca clases particulares reservadas (de los últimos 7 días en adelante) por nombre o teléfono del cliente.',
    input_schema: { type: 'object', properties: { texto: { type: 'string', description: 'Nombre, apellido o parte del teléfono.' } }, required: ['texto'] } }
];

/** herramientas: { disponibilidad(input), buscar_reserva(input) } (las pone el servidor; solo en modo cliente) */
export async function responder(apiKey, modo, mensajes, hoy, herramientas = null) {
  const [a, m, d] = hoy.fecha.split('-').map(Number);
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  const ultimo = mensajes.length - 1;
  const messages = mensajes.map((x, i) => i === ultimo
    ? { role: 'user', content: [{ type: 'text', text: `(Hoy es ${dia} ${d}-${m}-${a}, ${hoy.hora} h.)` }, { type: 'text', text: x.content }] }
    : x);
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 45000 });
  // Haiku (Isidora 11-12): el modelo más barato; para buscar en la web y los manuales y escribir corto alcanza.
  const conHerr = modo === 'cliente' && herramientas;
  let r;
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    r = await client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 4000,
      output_config: { effort: 'low' },
      ...(conHerr ? { tools: HERRAMIENTAS } : {}),
      system: [
        // La web y los manuales van siempre iguales y en caché por 1 hora: cada mensaje cuesta mucho menos.
        { type: 'text', text: BASE + MANUAL_RECEPCION, cache_control: { type: 'ephemeral', ttl: '1h' } },
        { type: 'text', text: MODOS[modo] || MODOS.duda }
      ],
      messages
    });
    if (r.stop_reason !== 'tool_use' || !conHerr) break;
    messages.push({ role: 'assistant', content: r.content });
    const res = [];
    for (const b of r.content.filter(x => x.type === 'tool_use')) {
      let out, error = false;
      try { out = JSON.stringify(await herramientas[b.name](b.input || {})); } catch (x) { console.error(x); out = 'No se pudo revisar: ' + (x.message || 'error') + '. Pregúntale al equipo.'; error = true; }
      res.push({ type: 'tool_result', tool_use_id: b.id, content: out, ...(error ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: res });
  }
  const texto = r.stop_reason === 'refusal' ? '' : r.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
  return texto || (modo === 'cliente' ? 'No pude armar una respuesta. Intenta de nuevo o respóndelo tú.' : NO_ESTA);
}
