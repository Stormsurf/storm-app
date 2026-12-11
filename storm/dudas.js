/* Storm · Responder (6-12 y 11-12-2026)
   Asistente con IA para la recepción y los administradores, con los datos de la web y los manuales de Isidora:
   - "Responder a un cliente": se pega el mensaje del cliente y sale la respuesta lista para copiar (se puede pedir un cambio).
   - "Tengo una duda": responde dudas de la recepción; si no está en el manual, ofrece dejarla en Notas para Isidora. */
(() => {
  const API = '/api/reservas';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sv = d => `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${d}</svg>`;
  const ENVIAR = sv("<path d='M5 12h13M13 6l6 6-6 6'/>");
  const COPIAR = sv("<rect x='8' y='8' width='12' height='12' rx='2.5'/><path d='M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8'/>");
  const EJEMPLOS = ['¿Qué boleta uso si cobro una clase y una renta?', '¿Puedo rentar a alguien que nunca ha surfeado?', 'Un niño de Verano está llorando, ¿qué hago?'];
  const MODOS = { cliente: 'Responder a un cliente', duda: 'Tengo una duda' };
  const CSS = `
  .du{max-width:760px}
  .du-modo{display:inline-flex;gap:4px;background:#fff;border:1px solid var(--line);border-radius:999px;padding:4px;margin-bottom:14px;max-width:100%}
  .du-modo button{border:0;background:none;border-radius:999px;padding:8px 14px;font:inherit;font-size:1.35rem;font-weight:600;color:#55544f;cursor:pointer;white-space:nowrap}
  .du-modo button.on{background:#0f6e74;color:#fff}
  .du-hola{background:#fff;border:1px solid var(--line);border-radius:18px;padding:18px}
  .du-hola p{margin:0;font-size:1.45rem;line-height:1.5;color:#55544f}
  .du-ej{display:flex;flex-direction:column;gap:8px;margin-top:14px}
  .du-ej button{border:1.5px solid var(--line);background:#fff;border-radius:14px;padding:11px 14px;font:inherit;font-size:1.4rem;color:var(--ink);text-align:left;cursor:pointer}
  .du-ej button:hover{border-color:#0f6e74}
  .du-msgs{display:flex;flex-direction:column;gap:10px}
  .du-yo{align-self:flex-end;max-width:85%;background:#0f6e74;color:#fff;border-radius:18px 18px 4px 18px;padding:10px 14px;font-size:1.45rem;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}
  .du-yo small{display:block;font-size:1.1rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;opacity:.75;margin-bottom:4px}
  .du-yo.cli{background:#E3F1F1;color:var(--ink)}.du-yo.cli small{color:#0f6e74;opacity:1}
  .du-ia{align-self:flex-start;max-width:92%;background:#fff;border:1px solid var(--line);border-radius:18px 18px 18px 4px;padding:12px 16px;font-size:1.45rem;line-height:1.55;color:var(--ink);word-wrap:break-word}
  .du-ia p{margin:0}.du-ia p+p,.du-ia ul+p,.du-ia p+ul{margin-top:8px}
  .du-ia ul{margin:0;padding-left:20px}.du-ia li+li{margin-top:3px}
  .du-ia.err{border-color:#e7b9ad;background:#fffaf8;color:#a6402c}
  .du-txt{white-space:pre-wrap}
  .du-ojo{margin-top:10px;background:#fbeee2;color:#8a4a1c;border-radius:12px;padding:8px 12px;font-size:1.3rem;line-height:1.45}
  .du-acc{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
  .du-copiar{display:inline-flex;align-items:center;gap:6px;border:0;background:#0f6e74;color:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-size:1.3rem;font-weight:700;cursor:pointer}
  .du-copiar svg{width:16px;height:16px}.du-copiar.ok{background:#2f7a4d}
  .du-pensando{color:#8a8986}
  .du-pensando i{display:inline-block;animation:du-p 1.2s infinite;font-style:normal}.du-pensando i:nth-child(2){animation-delay:.2s}.du-pensando i:nth-child(3){animation-delay:.4s}
  @keyframes du-p{0%,60%,100%{opacity:.2}30%{opacity:1}}
  .du-nota{display:inline-flex;margin-top:10px;border:0;background:#fbe3dd;color:#a6402c;border-radius:999px;padding:8px 14px;font:inherit;font-size:1.3rem;font-weight:700;cursor:pointer}
  .du-nota[disabled]{background:#e5f2ea;color:#2f7a4d;cursor:default}
  .du-preg{background:#eef6f6;border:1.5px solid #cfe5e5}.du-preg small{display:block;font-size:1.05rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#0f6e74;margin-bottom:6px}
  .du-caja{display:flex;align-items:flex-end;gap:8px;margin-top:14px;background:#fff;border:1.5px solid var(--line);border-radius:18px;padding:6px 6px 6px 14px}
  .du-caja:focus-within{border-color:#0f6e74}
  .du-caja textarea{flex:1;min-width:0;border:0;outline:0;resize:none;font:inherit;font-size:1.5rem;line-height:1.4;padding:8px 0;max-height:220px;background:none;color:var(--ink)}
  .du-caja button{flex:none;width:42px;height:42px;border:0;border-radius:14px;background:#0f6e74;color:#fff;display:grid;place-items:center;cursor:pointer}
  .du-caja button[disabled]{opacity:.4;cursor:default}.du-caja button svg{width:22px;height:22px}
  .du-pie{display:flex;justify-content:space-between;gap:10px;margin-top:8px;font-size:1.15rem;color:#a9a6a0}
  .du-pie button{border:0;background:none;padding:0;font:inherit;color:#0f6e74;text-decoration:underline;cursor:pointer}
  `;
  let auth = null, el = null, modo = 'cliente', C = { cliente: [], duda: [] }, ocupado = false;
  const KEY = () => 'storm-responder-' + (auth && auth.email);
  const guardar = () => { try { sessionStorage.setItem(KEY(), JSON.stringify({ modo, cliente: C.cliente.slice(-20), duda: C.duda.slice(-30) })); } catch (_) {} };
  const leer = () => { try { const g = JSON.parse(sessionStorage.getItem(KEY()) || 'null'); if (g) { modo = g.modo === 'duda' ? 'duda' : 'cliente'; C = { cliente: g.cliente || [], duda: g.duda || [] }; } } catch (_) {} };

  async function post(body) {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, auth, body)) });
    let d; try { d = await r.json(); } catch (_) { throw new Error('No se pudo conectar. Intenta de nuevo.'); }
    if (!d.ok) throw new Error(d.error || 'Error');
    return d;
  }
  // Dudas: texto simple con **negrita** y listas con guion
  function formato(t) {
    const out = []; let lista = null;
    for (const l of String(t).split('\n')) {
      const s = l.trim(); if (!s) { lista = null; continue; }
      const h = esc(s.replace(/^[-•*]\s+/, '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      if (/^[-•*]\s+/.test(s)) { if (!lista) { lista = []; out.push(lista); } lista.push(h); }
      else { lista = null; out.push('<p>' + h + '</p>'); }
    }
    return out.map(x => Array.isArray(x) ? '<ul>' + x.map(i => '<li>' + i + '</li>').join('') + '</ul>' : x).join('');
  }
  // Cliente: la respuesta para copiar y, si hace falta, una nota "Ojo:" para el equipo (después de ---)
  const partes = t => { const [r, ...n] = String(t).split(/\n\s*-{3,}\s*\n/); return { resp: r.trim(), ojo: n.join('\n').trim() }; };
  // Isidora 11-12: si falta un dato, la IA primero pregunta al equipo (sale "PREGUNTA:" al comienzo) y no hay nada que copiar
  const pregunta = t => { const x = /^\s*\**PREGUNTA:?\**\s*/i.exec(String(t)); return x ? String(t).slice(x[0].length).trim() : ''; };
  function burbuja(m, i) {
    if (m.role === 'user') return modo === 'cliente' && i === 0 ? `<div class='du-yo cli'><small>Mensaje del cliente</small>${esc(m.content)}</div>` : `<div class='du-yo'>${esc(m.content)}</div>`;
    if (m.err) return `<div class='du-ia err'>${esc(m.content)}</div>`;
    if (modo === 'cliente' && pregunta(m.content)) return `<div class='du-ia du-preg'><small>Antes de armar la respuesta, necesito saber:</small>${formato(pregunta(m.content))}</div>`;
    if (modo === 'cliente') {
      const p = partes(m.content);
      return `<div class='du-ia'><div class='du-txt'>${esc(p.resp)}</div>${p.ojo ? `<div class='du-ojo'>${esc(p.ojo)}</div>` : ''}<div class='du-acc'><button class='du-copiar' data-copiar='${i}'>${COPIAR}<span>Copiar respuesta</span></button></div></div>`;
    }
    return `<div class='du-ia'>${formato(m.content)}${m.noEsta ? `<div><button class='du-nota' data-nota='${i}'${m.anotada ? ' disabled' : ''}>${m.anotada ? 'Quedó en Notas para Isidora' : 'Dejar en Notas para Isidora'}</button></div>` : ''}</div>`;
  }
  function pintar() {
    if (!el) return;
    const M = C[modo], caja = el.querySelector('.du-caja textarea'), borrador = caja && el.dataset.modo === modo ? caja.value : '';
    el.dataset.modo = modo;
    const hola = modo === 'cliente'
      ? `<div class='du-hola'><p>Pega el mensaje que llegó al WhatsApp o Instagram de Storm y te armo la respuesta con los precios, horarios y datos de la web. Revísala y cópiala.</p></div>`
      : `<div class='du-hola'><p>Pregúntame lo que necesites de la recepción. Respondo con lo que Storm tiene definido y con sentido común.</p><div class='du-ej'>${EJEMPLOS.map(x => `<button data-ej>${esc(x)}</button>`).join('')}</div></div>`;
    const ult = M[M.length - 1], ph = modo === 'cliente' ? (ult && ult.role === 'assistant' && pregunta(ult.content) ? 'Responde aquí' : M.length ? 'Pide un cambio (ej: más corta, agrega el valor del traje)' : 'Pega aquí el mensaje del cliente') : 'Escribe tu duda';
    el.innerHTML = `<div class='du'>
      <div class='du-modo'>${Object.entries(MODOS).map(([k, t]) => `<button class='${k === modo ? 'on' : ''}' data-modo='${k}'>${t}</button>`).join('')}</div>
      ${M.length ? '' : hola}
      <div class='du-msgs'>${M.map(burbuja).join('')}${ocupado ? `<div class='du-ia du-pensando'>${modo === 'cliente' ? 'Revisando' : 'Buscando en el manual'} <i>•</i><i>•</i><i>•</i></div>` : ''}</div>
      <div class='du-caja'><textarea rows='${modo === 'cliente' && !M.length ? 3 : 1}' placeholder='${esc(ph)}' maxlength='3000'></textarea><button data-enviar aria-label='Enviar' disabled>${ENVIAR}</button></div>
      ${M.length ? `<div class='du-pie'><span>${modo === 'cliente' ? 'Revisa la respuesta antes de enviarla.' : 'Revisa que tenga sentido antes de hacerlo.'}</span><button data-nueva>${modo === 'cliente' ? 'Nuevo mensaje' : 'Nueva conversación'}</button></div>` : ''}
    </div>`;
    const t = el.querySelector('.du-caja textarea'), b = el.querySelector('[data-enviar]');
    t.value = borrador;
    const ajustar = () => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 220) + 'px'; b.disabled = ocupado || !t.value.trim(); };
    t.oninput = ajustar; ajustar();
    // En el computador, Enter envía (Shift+Enter, nueva línea). En el celular, Enter es nueva línea: se envía con la flecha.
    t.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(min-width:1000px)').matches) { e.preventDefault(); if (!b.disabled) enviar(t.value); } };
    b.onclick = () => enviar(t.value);
    el.querySelectorAll('[data-modo]').forEach(x => x.onclick = () => { if (x.dataset.modo === modo) return; modo = x.dataset.modo; guardar(); pintar(); });
    el.querySelectorAll('[data-ej]').forEach(x => x.onclick = () => enviar(x.textContent));
    const n = el.querySelector('[data-nueva]'); if (n) n.onclick = () => { C[modo] = []; guardar(); pintar(); el.querySelector('.du-caja textarea').focus(); };
    el.querySelectorAll('[data-nota]').forEach(x => x.onclick = () => aNotas(Number(x.dataset.nota), x));
    el.querySelectorAll('[data-copiar]').forEach(x => x.onclick = () => copiar(Number(x.dataset.copiar), x));
  }
  const alFinal = () => { const c = el && el.querySelector('.du-caja'); if (c) c.scrollIntoView({ block: 'end', behavior: 'smooth' }); };
  async function enviar(texto) {
    texto = String(texto || '').trim(); if (!texto || ocupado) return;
    const m = modo, t = el.querySelector('.du-caja textarea'); if (t) t.value = '';
    C[m] = C[m].filter(x => !x.err); C[m].push({ role: 'user', content: texto }); ocupado = true; guardar(); pintar(); alFinal();
    try {
      const d = await post({ accion: 'dudas', modo: m, mensajes: C[m].map(x => ({ role: x.role, content: x.content })) });
      C[m].push({ role: 'assistant', content: d.respuesta, noEsta: !!d.noEsta, pregunta: texto });
    } catch (x) { C[m].push({ role: 'assistant', content: x.message, err: true }); }
    ocupado = false; guardar(); if (m === modo) { pintar(); alFinal(); }
    const nt = el.querySelector('.du-caja textarea'); if (nt && window.matchMedia('(min-width:1000px)').matches) nt.focus();
  }
  async function copiar(i, btn) {
    const m = C.cliente[i]; if (!m) return;
    const txt = partes(m.content).resp;
    try { await navigator.clipboard.writeText(txt); }
    catch (_) { const a = document.createElement('textarea'); a.value = txt; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (__) {} a.remove(); }
    btn.classList.add('ok'); btn.querySelector('span').textContent = 'Copiada';
    setTimeout(() => { btn.classList.remove('ok'); btn.querySelector('span').textContent = 'Copiar respuesta'; }, 2000);
  }
  async function aNotas(i, btn) {
    const m = C.duda[i]; if (!m || m.anotada) return;
    btn.disabled = true; btn.textContent = 'Anotando…';
    try {
      await post({ accion: 'notas', op: 'nueva', tipo: 'aviso', para: 'isidora', texto: 'Duda (no está en el manual): ' + m.pregunta });
      m.anotada = true; guardar(); pintar();
      if (window.StormRN) window.StormRN.cargar();
    } catch (x) { btn.disabled = false; btn.textContent = 'No se pudo anotar. Toca para intentar de nuevo'; }
  }
  window.StormDudas = {
    montar(e, a) {
      el = e; auth = a;
      if (!document.getElementById('du-css')) { const s = document.createElement('style'); s.id = 'du-css'; s.textContent = CSS; document.head.appendChild(s); }
      leer(); pintar();
    },
    abrir() { pintar(); if (C[modo].length) alFinal(); }
  };
})();
