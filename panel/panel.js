(()=>{
  const API = "https://script.google.com/macros/s/AKfycbyFZiJBhEoWR3-mekjXfea3O0BbDItazLHQRUkCpWOUZOwJ4612kgiGsg4ocWpGBgO3/exec";
  // Academia de Verano: URL /exec del programa de la planilla de Verano (vacío = no se muestra la pestaña).
  const API_VERANO = "https://script.google.com/macros/s/AKfycbzSHDu8whWWNwq-EFwaWqwKOtyU5pnyPuixutUI8sd5twFaTjDibN11TA3bMH_UddTo/exec";
  const LOGO = "/img/academia-anual-logo.png";
  const KEY = 'storm-panel';
  let app = document.getElementById('pn-app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const clp = n => '$' + Math.round(n || 0).toLocaleString('es-CL');
  const guardar = s => { try{ localStorage.setItem(KEY, JSON.stringify(s)); }catch(_){} };
  const leer = () => { try{ return JSON.parse(localStorage.getItem(KEY) || 'null'); }catch(_){ return null; } };
  const borrar = () => { try{ localStorage.removeItem(KEY); localStorage.removeItem(KEY+'-datos'); }catch(_){} };
  // Datos de la última visita: se muestran al tiro mientras llega lo nuevo de la planilla.
  const cacheLeer = k => { try{ const c = JSON.parse(localStorage.getItem(KEY+'-datos') || 'null'); return c && auth && c.email === auth.email ? c[k] || null : null; }catch(_){ return null; } };
  const cacheGuardar = (k, v) => { try{ const c = JSON.parse(localStorage.getItem(KEY+'-datos') || 'null'); const n = c && auth && c.email === auth.email ? c : {email: auth.email}; n[k] = v; n[k+'_ms'] = Date.now(); localStorage.setItem(KEY+'-datos', JSON.stringify(n)); }catch(_){} };
  const cacheMs = k => { try{ const c = JSON.parse(localStorage.getItem(KEY+'-datos') || 'null'); return c && auth && c.email === auth.email ? +c[k+'_ms'] || 0 : 0; }catch(_){ return 0; } };
  // Copia rápida en Cloudflare: si llega antes que Google y es más nueva que lo guardado, se muestra al tiro.
  const espejo = accion => fetch('/api/espejo', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(Object.assign({accion}, auth))}).then(r => r.json()).then(e => e && e.ok && e.datos ? e : null).catch(() => null);
  // vacio(): la pantalla todavía no muestra nada (entonces la copia rápida se muestra aunque sea más antigua que la guardada en el teléfono)
  function rapidaPrimero(accion, clave, listo, pintar, vacio){ espejo(accion).then(e => { if(!e || listo() || (e.ms <= cacheMs(clave) && !(vacio && vacio()))) return; try{ pintar(e.datos); }catch(x){ console.warn('copia rápida', accion, x); } }); }
  const guardarAnual = d => { cacheGuardar('anual', d); try{ localStorage.setItem(KEY+'-anual-ms', String(Date.now())); }catch(_){} };
  const escribiendo = el => { const a = document.activeElement; return !!(a && el && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  const wa = t => { let n = String(t || '').replace(/\D/g, ''); if(n.length === 9 && n[0] === '9') n = '56' + n; if(n.length === 8) n = '569' + n; return n.length >= 10 ? n : ''; };
  const dm = f => { const m = String(f||'').match(/(\d{4})-(\d{2})-(\d{2})/) || String(f||'').match(/(\d{2})-(\d{2})-(\d{4})/); if(!m) return f; return m[1].length===4 ? 'pagó el ' + (+m[3]) + '/' + (+m[2]) : 'pagó el ' + (+m[1]) + '/' + (+m[2]); };
  const q0 = new URLSearchParams(location.search);
  let auth = (q0.get('e') && q0.get('ts') && q0.get('f')) ? {email:q0.get('e'), ts:q0.get('ts'), firma:q0.get('f')} : leer(), tab = 'clases';
  if(q0.get('e')){ guardar(auth); history.replaceState(null, '', location.pathname); }
  try{ tab = sessionStorage.getItem(KEY + '-tab') || 'clases'; }catch(_){}

  async function post(body, ms){
    if(!API) throw new Error('El panel aún no está conectado.');
    // ms: tope de espera para lecturas (la planilla a veces no responde y la pantalla quedaba cargando para siempre)
    const ac = ms && typeof AbortController !== 'undefined' ? new AbortController() : null, tt = ac ? setTimeout(() => ac.abort(), ms) : 0;
    let r; try{ r = await fetch(API, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(body), signal: ac ? ac.signal : undefined}); }
    catch(x){ if(ac && ac.signal.aborted) throw new Error('La planilla de Google no respondió a tiempo.'); throw x; }
    finally{ if(tt) clearTimeout(tt); }
    const d = await r.json();
    if(!d.ok) throw new Error(d.error || 'Error');
    return d;
  }

  // ---------- Guardar al instante: la pantalla se actualiza altiro y la planilla se escribe por detrás ----------
  // Lo pendiente queda guardado en el teléfono: si se corta internet o se cierra la app, se manda al volver.
  // Cada envío lleva un "idem" para que la planilla no lo anote dos veces si se reintenta.
  const COLA = KEY + '-cola', alListo = {};
  const colaLeer = () => { try{ const c = JSON.parse(localStorage.getItem(COLA) || '[]'); return Array.isArray(c) ? c : []; }catch(_){ return []; } };
  const colaGuardar = c => { try{ localStorage.setItem(COLA, JSON.stringify(c)); }catch(_){} };
  let enviando = false, despertar = null, pill = null, pillT = 0;
  // Lo anotado queda guardado en el teléfono al instante (cola) y la planilla se escribe por detrás, sin aviso.
  // Solo se avisa si no hay internet o hay que reintentar; al anotar sale "Guardado ✓" un momento.
  let listoHasta = 0;
  function estado(t, mal, listo){
    clearTimeout(pillT);
    if(!t){ if(pill){ const q = listoHasta - Date.now(); if(q > 0) pillT = setTimeout(() => pill.classList.remove('on'), q); else pill.classList.remove('on'); } return; }
    const pon = () => {
      if(!pill){ pill = document.createElement('div'); pill.className = 'pn-pill'; pill.setAttribute('role', 'status'); document.body.appendChild(pill); }
      pill.className = 'pn-pill on' + (mal ? ' mal' : ''); pill.innerHTML = (mal || listo ? '' : `<i class='pn-spin'></i>`) + esc(t);
    };
    if(!mal && !listo){ pillT = setTimeout(pon, 900); return; } // si guarda rápido, no se muestra nada
    pon();
    if(listo){ listoHasta = Date.now() + 1200; pillT = setTimeout(() => pill.classList.remove('on'), 1200); }
  }
  function toastError(t, reintentar){
    const a = document.createElement('div'); a.className = 'pn-toast';
    a.innerHTML = `<span>${esc(t)}</span>${reintentar ? `<button>Reintentar</button>` : ''}<button class='pn-toast__x' aria-label='Cerrar'>✕</button>`;
    document.body.appendChild(a);
    a.onclick = e => { const b = e.target.closest('button'); if(!b) return; a.remove(); if(!b.classList.contains('pn-toast__x') && reintentar) reintentar(); };
    setTimeout(() => a.remove(), 15000);
  }
  // Esqueleto con forma de tarjeta (título + líneas) mientras llega lo primero.
  const SK = (n = 2) => Array.from({length: n}, (_, i) => `<div class='pn-skc'><i style='width:${[46,38,52][i%3]}%'></i><i></i><i style='width:${[82,70,76][i%3]}%'></i></div>`).join('');
  const sinRed = () => navigator.onLine === false;
  // Si no se pudo cargar: con datos en pantalla, se dejan y sale un aviso; sin datos, tarjeta clara con Reintentar.
  function falloCarga(pane, que, reintentar, x){
    const hay = pane && pane.children.length && !pane.querySelector('.pn-skc, .pn-skel, .pn-err');
    if(hay) return toastError(sinRed() ? 'Sin internet. Te muestro lo último guardado.' : `No se pudo actualizar ${que}. Te muestro lo último guardado.`, reintentar);
    if(!pane) return;
    const sesion = x && /sesión|expir/i.test(x.message || '');
    pane.innerHTML = `<div class='pn-card pn-err'><b>${sinRed() ? 'Sin internet' : 'No se pudo cargar ' + esc(que)}</b>
      <p>${sinRed() ? 'Revisa la conexión. Apenas vuelva, toca Reintentar.' : sesion ? 'Por seguridad, vuelve a entrar.' : 'La planilla de Google no respondió a tiempo. Suele pasar a veces; vuelve a intentar.'}</p>
      ${sesion ? '' : `<button class='pn-go' data-retry>Reintentar</button>`}${x && x.message && !sinRed() && !sesion ? `<small>${esc(x.message)}</small>` : ''}</div>`;
    const b = pane.querySelector('[data-retry]'); if(b) b.onclick = () => { pane.innerHTML = SK(2); reintentar(); };
  }
  addEventListener('offline', () => estado('Sin internet · lo que anotes se guarda al volver', true));
  addEventListener('online', () => { if(!colaLeer().length) estado(''); else procesar(); });
  const pendientes = () => colaLeer().length;
  function enFondo(body, que, ok, mal){
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    // Un pago de Adultos que se vuelve a mandar con "Reintentar" lleva el mismo código, así la planilla no lo anota dos veces (31-12).
    const mismo = body.idem && body.accion === 'adultos-pago-manual';
    const c = colaLeer(); c.push({ id, que, body: Object.assign({}, body, { idem: mismo ? body.idem : id }) }); colaGuardar(c);
    alListo[id] = { ok, mal };
    if(navigator.onLine !== false) estado('Guardado ✓', false, true);
    procesar(); return id;
  }
  const pausa = ms => new Promise(r => { const t = setTimeout(r, ms); despertar = () => { clearTimeout(t); r(); }; });
  async function procesar(){
    if(enviando || !auth) return; enviando = true;
    let fallos = 0;
    try{
      for(;;){
        const c = colaLeer(), it = c[0]; if(!it) break;
        if(it.body.email !== auth.email){ colaGuardar(c.slice(1)); continue; } // de otra persona que usó este teléfono
        if(navigator.onLine === false) estado('Sin internet · se guarda al volver', true);
        let d = null;
        try{ const r = await fetch(API, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({}, it.body, { ts: auth.ts, firma: auth.firma }))}); d = await r.json(); }
        catch(_){ fallos++; estado(navigator.onLine === false ? 'Sin internet · se guarda al volver' : 'Reintentando…', navigator.onLine === false); await pausa(Math.min(30000, 1500 * Math.pow(2, fallos))); continue; }
        fallos = 0;
        colaGuardar(colaLeer().filter(x => x.id !== it.id));
        const cb = alListo[it.id] || {}; delete alListo[it.id];
        if(d && d.ok){ try{ cb.ok && cb.ok(d); }catch(x){ console.warn(x); } }
        else {
          const err = (d && d.error) || 'Error';
          try{ cb.mal && cb.mal(err); }catch(_){}
          toastError(`No se pudo guardar ${it.que || ''}: ${err}`, /sesión/i.test(err) ? null : () => enFondo(it.body, it.que, cb.ok, cb.mal));
        }
      }
    } finally { enviando = false; estado(''); }
  }
  addEventListener('online', () => despertar && despertar());
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible'){ if(despertar) despertar(); procesar(); } });
  addEventListener('beforeunload', e => { if(colaLeer().length){ e.preventDefault(); e.returnValue = ''; } });

  function login(email, err, paso){
    app.innerHTML = `<div class='pn-login'>
      <img src='${esc(LOGO)}' alt='Storm' style='width:200px;height:auto;display:block;margin:0 auto 10px'>
      <h1 style='margin:0 0 14px;font-family:var(--font-heading-family);font-weight:500;font-size:2.6rem'>Panel Storm</h1>
      ${paso==='codigo'
        ? `<p>Te enviamos un código a <b>${esc(email)}</b>.</p>
           <input class='pn-in pn-in--code' id='pn-code' inputmode='numeric' autocomplete='one-time-code' maxlength='6' placeholder='······'>
           <button class='pn-go' id='pn-ok'>Entrar</button>
           <p class='pn-note'><button class='pn-link' id='pn-back'>Usar otro correo</button></p>`
        : `<p>Solo para el equipo Storm. Entra con tu correo y te mandamos un código.</p>
           <input class='pn-in' id='pn-email' type='email' autocomplete='email' placeholder='tu@correo.cl' value='${esc(email||'')}'>
           <button class='pn-go' id='pn-ok'>Recibir código</button>`}
      ${err ? `<div class='pn-msg'>${esc(err)}</div>` : ''}
    </div>`;
    const ok = document.getElementById('pn-ok');
    const input = document.getElementById(paso==='codigo' ? 'pn-code' : 'pn-email');
    input.focus();
    input.addEventListener('keydown', e => { if(e.key==='Enter') ok.click(); });
    if(paso==='codigo'){
      document.getElementById('pn-back').onclick = () => login(email);
      input.addEventListener('input', () => { input.value = input.value.replace(/\D/g,''); if(input.value.length===6) ok.click(); });
      ok.onclick = async () => {
        ok.disabled = true; ok.textContent = 'Entrando…';
        try{ const s = await post({accion:'entrar', email, codigo:input.value}); auth = {email:s.email, ts:s.ts, firma:s.firma}; guardar(auth); load(); }
        catch(x){ login(email, x.message, 'codigo'); }
      };
    } else {
      ok.onclick = async () => {
        const e = input.value.trim().toLowerCase();
        if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return login(e, 'Revisa el correo.');
        ok.disabled = true; ok.textContent = 'Enviando…';
        try{ await post({accion:'pedir-codigo', email:e}); login(e, '', 'codigo'); }
        catch(x){ login(e, x.message); }
      };
    }
  }

  function mensajeGrupo(c){
    const cuando = c.cuando === 'Hoy' ? 'hoy ' : c.cuando === 'Mañana' ? 'mañana ' : 'el ';
    const dia = (c.texto || '').replace(/^./, x => x.toLowerCase());
    const tipo = /skate/i.test(c.clase) ? 'surfskate' : 'surf';
    if(c.cancelada) return `¡Hola familias Storm! 🌊 Les avisamos que la clase de ${tipo} de ${cuando}${dia} se suspende${c.nota ? ' (' + c.nota + ')' : ''}. ¡Gracias por su comprensión!`;
    return `¡Hola familias Storm! 🌊 Les recordamos que ${cuando}${dia} hay clase de ${tipo} de ${String(c.horario).replace(/\s*hrs?\.?$/i,'')} hrs. ¡Nos vemos en el agua! 🏄`;
  }
  function msgBtns(c, i){
    const t = mensajeGrupo(c);
    return `<div class='pn-msgs'><a class='pn-autwa' target='_blank' rel='noopener' href='https://wa.me/?text=${encodeURIComponent(t)}'>Mensaje para el grupo</a><button class='pn-link' data-copy='${i}'>Copiar</button></div>`;
  }

  const claveClase = c => [c.fecha || c.texto || '', c.clase || '', c.horario || ''].join('|'); // para que Hoy lleve a esta clase
  function claseCard(c){
    const i = esc(claveClase(c));
    if(c.cancelada) return `<div class='pn-card pn-cancel' data-cli='${i}'><span class='pn-when'>${esc(c.cuando)}</span><h3>${esc(c.clase)} · ${esc(c.horario)}<span class='pn-count'>Cancelada</span></h3><p class='pn-sub'>${esc(c.texto)}${c.nota?' · '+esc(c.nota):''}</p></div>`;
    const grupos = {};
    c.alumnos.forEach(a => (grupos[a.grupo || 'Sin grupo'] = grupos[a.grupo || 'Sin grupo'] || []).push(a));
    const pct = c.cupos ? Math.min(100, Math.round(c.van / c.cupos * 100)) : 0;
    return `<div class='pn-card' data-cli='${i}'><span class='pn-when'>${esc(c.cuando)}</span>
      <h3>${esc(c.clase)} · ${esc(c.horario)}<span class='pn-count'>${c.van} de ${c.cupos}</span></h3>
      <p class='pn-sub'>${esc(c.texto)}${c.nota?' · '+esc(c.nota):''}</p>
      <div class='pn-bar'><span style='width:${pct}%'></span></div>
      ${c.alumnos.length ? Object.keys(grupos).sort(primeroMio()).map(g => `<div class='pn-grp'>${grpHead(g, grupos[g].length, ACARGO)}<div class='pn-chips'>${grupos[g].map(a => `<button class='pn-chip${a.movido?' pn-chip--in':''}' data-chn='${esc(a.nombre)}' title='Notas de ${esc(a.nombre)}'>${a.movido?'↪ ':''}${esc(a.nombre)}</button>`).join('')}</div></div>`).join('')
        : `<p class='pn-empty'>Todavía no hay alumnos en esta clase.</p>`}
      ${c.salen.length ? `<p class='pn-sub' style='margin-top:10px'>Se cambiaron a otro día: ${c.salen.map(x => esc(typeof x === 'string' ? x : (x && x.nombre) || '')).join(', ')}</p>` : ''}
    </div>`;
  }

  let CL = [];
  // Orden de los grupos en todo el Panel.
  const ORDEN = ['Kids','Iniciante','Progress','Intermedio','Avanzado','Federados'];
  const rango = g => { const t = String(g||'').toLowerCase().replace('principiante','iniciante'); const i = ORDEN.findIndex(x => x.toLowerCase() === t); return i < 0 ? 99 : i; };
  const porOrden = (a, b) => rango(a) - rango(b);
  // Quién está a cargo de cada grupo (pestaña Equipo) y cuál es el grupo de quien entra: va primero.
  let ACARGO = {}, MIOS = [];
  const mio = (g, mios) => (mios || MIOS).includes(g);
  const primeroMio = mios => (a, b) => (mio(b, mios) - mio(a, mios)) || porOrden(a, b);
  const grpHead = (g, n, cargo, mios) => `<small>${esc(g)} · ${n}${mio(g, mios) ? `<span class='pn-tu'>Tu grupo</span>` : ''}</small>${cargo && cargo[g] ? `<span class='pn-cargo'>A cargo: ${esc(cargo[g])}</span>` : ''}`;

  // ---------- Lista: asistencia ----------
  let LISTA = [], LISTA_TODOS = [], EXTRAS_PEND = [], diaSel = 0, marcas = {}, agregando = false;
  // Isidora (25-11): ya no se pasa lista en la Anual. Solo se anota quién vino de extra (otro día que no es el suyo):
  // esa clase se suma sola a su próximo pago. Se guarda al tiro, sin botón Guardar.
  function listaPane(){
    if(!LISTA.length) return `<div class='pn-card'><p class='pn-empty'>No hay clases de los últimos días.</p></div>`;
    if(diaSel >= LISTA.length) diaSel = 0;
    const c = LISTA[diaSel], ex = c.alumnos.filter(a => a.extra);
    return `<div class='pn-days'>${LISTA.map((x,i) => { const n = x.alumnos.filter(a => a.extra).length; return `<button class='pn-day${i===diaSel?' on':''}' data-dia='${i}'><b>${esc(x.cuando)}</b>${esc(x.clase)}${n ? ` <i>+${n}</i>` : ''}</button>`; }).join('')}</div>
      <div class='pn-card'><span class='pn-when'>${esc(c.cuando === c.texto ? c.clase : c.cuando)}</span>
        <h3>¿Vino alguien extra?${ex.length ? `<span class='pn-count'>${ex.length}</span>` : ''}</h3>
        <p class='pn-sub'>${esc(c.texto)} · ${esc(c.clase)} · ${esc(c.horario)}. Anota al alumno que vino un día que no es el suyo: esa clase se suma sola a su próximo pago.</p>
        ${ex.map(a => `<div class='pn-row'><div><b>${esc(a.nombre)} <em class='pn-extra'>Extra</em></b><small>${esc(a.grupo || 'Sin grupo')} · ${a.cobrado ? 'ya cobrada' : 'se suma a su próximo pago'}</small></div>${a.cobrado ? '' : `<div class='pn-acts'><button class='pn-link' data-xq='${esc(a.nombre)}'>Quitar</button></div>`}</div>`).join('')}
        <div class='pn-addx'><label for='pn-x-in'>Nombre del alumno</label><input id='pn-x-in' list='pn-x-dl' placeholder='Escribe el nombre' autocomplete='off'><datalist id='pn-x-dl'>${LISTA_TODOS.filter(t => !ex.some(a => a.nombre === t.nombre)).map(t => `<option value='${esc(t.nombre)}'>${esc(t.grupo)}</option>`).join('')}</datalist>
          <div class='pn-addx__b'><button class='pn-go' id='pn-x-ok'>Anotar extra</button></div></div>
      </div>`;
  }
  function extrasCard(){
    return `<h3>Clases extra por cobrar${EXTRAS_PEND.length ? `<span class='pn-count'>${EXTRAS_PEND.length}</span>` : ''}</h3>
      ${EXTRAS_PEND.length ? EXTRAS_PEND.map((e,i) => `<div class='pn-row pn-row--wrap'><div><b>${esc(e.alumno)}</b><small>${esc(e.clase)} · ${esc(e.texto)} · ${clp(e.monto)}</small></div><div class='pn-acts'><button class='pn-paid' data-xc='${i}'>Ya lo cobré</button></div></div>`).join('')
        + `<p class='pn-sub' style='margin-top:10px'>Se suman solas al próximo pago en línea. Si la familia paga por transferencia, cóbralas junto con la mensualidad y aprieta "Ya lo cobré".</p>`
        : `<p class='pn-empty'>No hay clases extra pendientes. Se anotan al pasar lista.</p>`}`;
  }
  function bindExtras(){
    const box = document.getElementById('pn-xp'); if(!box) return;
    box.querySelectorAll('[data-xc]').forEach(b => b.onclick = async () => {
      // Al tiro en pantalla; la planilla se anota por detrás.
      const i = +b.dataset.xc, e = EXTRAS_PEND[i]; EXTRAS_PEND.splice(i, 1);
      const pinta = () => { const bx = document.getElementById('pn-xp'); if(bx){ bx.innerHTML = extrasCard(); bindExtras(); } };
      pinta(); if(ULT){ ULT.extrasPend = EXTRAS_PEND; guardarAnual(ULT); }
      enFondo(Object.assign({}, auth, {accion:'extra-cobrado', fecha:e.fecha, alumno:e.alumno}), 'la clase extra de ' + e.alumno,
        d => { if(!pendientes()){ EXTRAS_PEND = d.extrasPend || []; if(ULT){ ULT.extrasPend = EXTRAS_PEND; guardarAnual(ULT); } pinta(); } },
        () => { if(!EXTRAS_PEND.some(x => x.fecha === e.fecha && x.alumno === e.alumno)) EXTRAS_PEND.splice(Math.min(i, EXTRAS_PEND.length), 0, e); pinta(); });
    });
  }
  function bindLista(){
    const pane = app.querySelector('[data-pane=lista]'); if(!pane) return;
    const redo = () => { pane.innerHTML = listaPane(); bindLista(); };
    pane.querySelectorAll('[data-dia]').forEach(b => b.onclick = () => { diaSel = +b.dataset.dia; redo(); });
    const c = LISTA[diaSel]; if(!c) return;
    // La planilla reescribe el día completo: se mandan solo los que ya tenían marca guardada + los extra, tal como están.
    const guardar = que => {
      const quedan = c.alumnos.filter(a => a.vino !== null && a.vino !== undefined);
      const body = Object.assign({}, auth, {accion:'asistencia', fecha:c.fecha, lista:quedan.map(a => a.nombre), presentes:quedan.filter(a => a.vino).map(a => a.nombre), extras:quedan.filter(a => a.extra).map(a => a.nombre)});
      if(ULT) guardarAnual(ULT); redo();
      enFondo(body, que, d => {
        if(pendientes()) return;
        LISTA = d.lista || LISTA; if(ULT){ ULT.lista = LISTA; if(d.extrasPend) ULT.extrasPend = d.extrasPend; guardarAnual(ULT); }
        if(d.extrasPend){ EXTRAS_PEND = d.extrasPend; const xp = document.getElementById('pn-xp'); if(xp){ xp.innerHTML = extrasCard(); bindExtras(); } }
        const p = app.querySelector('[data-pane=lista]'); if(p && !escribiendo(p)){ p.innerHTML = listaPane(); bindLista(); }
      });
    };
    const xk = document.getElementById('pn-x-ok'), xi = document.getElementById('pn-x-in');
    const anotar = () => {
      const v = xi.value.trim().replace(/\s+/g, ' '); if(!v) return xi.focus();
      const t = LISTA_TODOS.find(x => x.nombre.toLowerCase() === v.toLowerCase());
      const nombre = t ? t.nombre : v.replace(/(^|\s)\S/g, x => x.toUpperCase());
      const ya = c.alumnos.find(a => a.nombre.toLowerCase() === nombre.toLowerCase());
      if(ya && !ya.extra) return xi.insertAdjacentHTML('afterend', `<p class='pn-msg'>${esc(nombre)} ya tiene clase este día.</p>`);
      if(!ya){
        c.alumnos.push({nombre, grupo: t ? t.grupo : '', vino: true, extra: true});
        const precio = /skate/i.test(c.clase) ? 17000 : 25000;
        EXTRAS_PEND.push({fecha: c.fecha, texto: c.texto, clase: c.clase, alumno: nombre, monto: precio});
        const xp = document.getElementById('pn-xp'); if(xp){ xp.innerHTML = extrasCard(); bindExtras(); }
      }
      guardar('el extra de ' + nombre);
    };
    if(xk) xk.onclick = anotar;
    if(xi) xi.onkeydown = e => { if(e.key === 'Enter') anotar(); };
    pane.querySelectorAll('[data-xq]').forEach(b => b.onclick = () => {
      if(!b.dataset.ok){ b.dataset.ok = 1; b.textContent = '¿Quitar?'; return; }
      const n = b.dataset.xq;
      c.alumnos = c.alumnos.filter(a => !(a.extra && a.nombre === n));
      EXTRAS_PEND = EXTRAS_PEND.filter(x => !(x.fecha === c.fecha && x.alumno === n));
      const xp = document.getElementById('pn-xp'); if(xp){ xp.innerHTML = extrasCard(); bindExtras(); }
      guardar('el cambio de ' + n);
    });
  }
  function copiar(){ app.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    const t = mensajeGrupo(CL[+b.dataset.copy]);
    try{ await navigator.clipboard.writeText(t); b.textContent = 'Copiado ✓'; }
    catch(_){ const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); b.textContent = 'Copiado ✓'; }
    setTimeout(() => b.textContent = 'Copiar', 2000);
  }); }
  // ---------- Mensajes por grupo (v17) ----------
  let gSel = [], borrador = '', diasSel = 0;
  function mensajesPane(d){
    const gs = (d.grupos || []).slice().sort((a,b) => porOrden(a.grupo, b.grupo)), total = gs.reduce((t,g)=>t+g.alumnos,0);
    return `<div class='pn-card'><h3>Mensaje para un grupo</h3>
      <p class='pn-sub'>Las familias lo ven arriba en Mi clase y también les llega por correo.</p>
      <div class='pn-gsel'>${gs.map(g=>`<button class='pn-gbtn${gSel.includes(g.grupo)?' on':''}' data-g='${esc(g.grupo)}'>${esc(g.grupo)}<small>${g.alumnos}</small></button>`).join('')}<button class='pn-gbtn${gSel.includes('Todos')?' on':''}' data-g='Todos'>Todos<small>${total}</small></button></div>
      <textarea class='pn-ta' maxlength='600' placeholder='Ej: Hola familias del grupo Avanzado. Mañana nos juntamos 15:45 en la escuela.' data-msg-t>${esc(borrador)}</textarea>
      <div class='pn-grp'><small>¿Hasta cuándo se ve en Mi clase?</small><div class='pn-gsel' style='margin-top:0'>${[[0,'Solo hoy'],[1,'Hoy y mañana'],[7,'Una semana']].map(([n,t])=>`<button class='pn-gbtn${diasSel===n?' on':''}' data-dias='${n}'>${t}</button>`).join('')}</div></div>
      <label class='pn-chk'><input type='checkbox' data-msg-c checked> Mandar también por correo</label>
      <button class='pn-go pn-save' data-msg-go>Enviar mensaje</button><div data-msg-r></div></div>
      <div class='pn-card'><h3>Últimos mensajes</h3>${(d.mensajes||[]).length ? d.mensajes.map(m=>`<div class='pn-row pn-sent'><div><small>${esc(m.fecha)} · ${esc(m.de)} · Grupo ${esc(m.grupo)} · ${m.familias} familia${m.familias===1?'':'s'}${m.hasta?' · se ve '+(m.hasta==='solo ese día'?'solo ese día':'hasta el '+esc(m.hasta.toLowerCase())):''}</small><p>${esc(m.mensaje)}</p></div></div>`).join('') : `<p class='pn-empty'>Todavía no se han mandado mensajes.</p>`}</div>`;
  }
  function bindMensajes(d){
    const pane = app.querySelector('[data-pane=mensajes]'); if(!pane) return;
    const ta = pane.querySelector('[data-msg-t]'), go = pane.querySelector('[data-msg-go]'), res = pane.querySelector('[data-msg-r]');
    ta.oninput = () => { borrador = ta.value; };
    pane.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
      const g = b.dataset.g;
      if(g === 'Todos') gSel = gSel.includes('Todos') ? [] : ['Todos'];
      else { gSel = gSel.filter(x => x !== 'Todos'); gSel = gSel.includes(g) ? gSel.filter(x => x !== g) : gSel.concat(g); }
      pane.querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', gSel.includes(x.dataset.g)));
    });
    pane.querySelectorAll('[data-dias]').forEach(b => b.onclick = () => { diasSel = +b.dataset.dias; pane.querySelectorAll('[data-dias]').forEach(x => x.classList.toggle('on', +x.dataset.dias === diasSel)); });
    go.onclick = async () => {
      const t = ta.value.trim();
      if(!gSel.length){ res.innerHTML = `<div class='pn-msg'>Elige el grupo.</div>`; return; }
      if(t.length < 3){ res.innerHTML = `<div class='pn-msg'>Escribe el mensaje.</div>`; return; }
      if(!go.dataset.ok){ go.dataset.ok = 1; go.textContent = '¿Enviar a ' + gSel.join(', ') + '?'; return; }
      const body = Object.assign({}, auth, {accion:'mensaje', grupos:gSel, dias:diasSel, mensaje:t, correo: pane.querySelector('[data-msg-c]').checked});
      const grupos = gSel.join(', ');
      borrador = ''; gSel = []; diasSel = 0;
      d.mensajes = [{fecha:'Ahora', de:'Tú', grupo:grupos, familias:'…', mensaje:t, enviando:true}].concat(d.mensajes || []);
      pane.innerHTML = mensajesPane(d); bindMensajes(d);
      pane.querySelector('[data-msg-r]').innerHTML = `<div class='pn-ok'>Enviando a ${esc(grupos)}…</div>`;
      enFondo(body, 'el mensaje', r => {
        if(r.mensajes) d.mensajes = r.mensajes; if(r.grupos) d.grupos = r.grupos;
        const p = app.querySelector('[data-pane=mensajes]'); if(!p) return;
        const ta2 = p.querySelector('[data-msg-t]'), txt = ta2 ? ta2.value : '';
        p.innerHTML = mensajesPane(d); bindMensajes(d);
        const ta3 = p.querySelector('[data-msg-t]'); if(ta3 && txt) ta3.value = txt;
        if(r.repetido) return;
        p.querySelector('[data-msg-r]').innerHTML = `<div class='pn-ok'>Enviado a ${r.familias} familia${r.familias===1?'':'s'}${r.correos?' (también por correo)':''} ✓</div>`;
      }, () => { d.mensajes = (d.mensajes || []).filter(x => !x.enviando); const p = app.querySelector('[data-pane=mensajes]'); if(p){ borrador = t; p.innerHTML = mensajesPane(d); bindMensajes(d); } });
    };
  }

  // La copia guardada (o la copia rápida) puede ser de ayer: "Hoy", "Mañana" y "Ayer" se recalculan con la fecha de Chile,
  // y las clases que ya pasaron se sacan de las próximas.
  const hoyChile = () => new Intl.DateTimeFormat('en-CA', {timeZone:'America/Santiago', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
  const difDias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  function alDia(d){
    if(!d || typeof d !== 'object') return d;
    const hoy = hoyChile(), ok = f => /^\d{4}-\d{2}-\d{2}$/.test(String(f || ''));
    if(Array.isArray(d.clases)) d.clases = d.clases.filter(c => !ok(c.fecha) || c.fecha >= hoy).map(c => {
      if(!ok(c.fecha)) return c; const x = difDias(hoy, c.fecha);
      return Object.assign({}, c, {cuando: x === 0 ? 'Hoy' : x === 1 ? 'Mañana' : cap(String(c.texto || c.cuando || '').split(' ')[0])});
    });
    if(Array.isArray(d.lista)) d.lista = d.lista.filter(c => !ok(c.fecha) || c.fecha <= hoy).map(c => {
      if(!ok(c.fecha)) return c; const x = difDias(c.fecha, hoy);
      return Object.assign({}, c, {cuando: x === 0 ? 'Hoy' : x === 1 ? 'Ayer' : (c.texto || c.cuando)});
    });
    return d;
  }
  let ULT = null;
  function render(d){
    d = alDia(d); ULT = d;
    CL = []; ES_ADMIN = d.rol !== 'instructor';
    if(d.aCargo) ACARGO = d.aCargo;
    if(d.miGrupo) MIOS = d.miGrupo;
    LISTA = d.lista || []; LISTA_TODOS = d.listaTodos || []; EXTRAS_PEND = d.extrasPend || [];
    const tabs = d => `<div class='pn-tabs'><button class='pn-tab' data-tab='clases'>Clases</button>${d.rol === 'instructor' ? '' : `<button class='pn-tab' data-tab='lista'>Extras</button>`}<button class='pn-tab' data-tab='alumnos'>Alumnos</button>${d.rol === 'instructor' ? '' : `<button class='pn-tab' data-tab='mensajes'>Mensajes</button>`}${d.rol === 'instructor' ? '' : `<button class='pn-tab' data-tab='pagos'>Pagos${d.actual.faltan.length?`<i>${d.actual.faltan.length}</i>`:''}</button><button class='pn-tab' data-tab='avisos'>Avisos${(d.sinGrupo.length + d.revisar.length)?`<i>${d.sinGrupo.length + d.revisar.length}</i>`:''}</button>`}</div>`;
    const tabsOn = () => {
      const show = t => { tab = t; try{ sessionStorage.setItem(KEY + '-tab', t); }catch(_){}
        app.querySelectorAll('.pn-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
        app.querySelectorAll('.pn-pane').forEach(p => { const v = p.dataset.pane === t; if(v && p.hidden){ p.classList.remove('pn-in-anim'); void p.offsetWidth; p.classList.add('pn-in-anim'); } p.hidden = !v; });
        if(t === 'alumnos'){ cargarNotas().then(pintarAlumnos); if(ES_ADMIN) cargarInformes().then(pintarAlumnos); }
         };
      app.querySelectorAll('.pn-tab').forEach(b => b.onclick = () => show(b.dataset.tab));
      app.querySelectorAll('.pn-uso-link').forEach(b => b.onclick = () => { show('avisos'); const c = document.getElementById('pn-uso'); if(c) c.scrollIntoView({behavior:'smooth', block:'start'}); });
      show(app.querySelector(`.pn-tab[data-tab='${tab}']`) ? tab : 'clases');
      ponerSelector();
      bindLista(); bindExtras(); copiar(); bindMensajes(d);
      // Tocar un alumno en una clase abre sus notas (para anotar cómo le fue).
      app.querySelectorAll('[data-chn]').forEach(b => b.onclick = () => { show('alumnos'); abrirAlumno(b.dataset.chn, 'notas'); });
    };
    if(d.rol === 'instructor'){
      app.innerHTML = `<div class='pn-head'><div><h1>Clases Storm</h1><p>${esc(d.hoy)}</p></div><button class='pn-link' id='pn-out'>Salir</button></div>` + tabs(d) +
        `<div class='pn-pane' data-pane='clases'>` + (d.clases.length ? d.clases.map(claseCard).join('') : `<div class='pn-card'><p class='pn-empty'>No hay clases cargadas.</p></div>`) +
        `<p class='pn-note'>↪ = alumno que se cambió a esta clase.</p></div><div class='pn-pane' data-pane='lista'>${listaPane()}</div><div class='pn-pane' data-pane='alumnos'>${SK(1)}</div><div class='pn-pane' data-pane='mensajes'>${mensajesPane(d)}</div><div class='pn-verano' hidden>${SK(1)}</div>`;
      document.getElementById('pn-out').onclick = () => { borrar(); auth = null; login(); };
      tabsOn();
      return;
    }
    const A = d.actual, M = cap(A.mes.split(' ')[0]);
        const dif = d.pasado.recaudado ? A.recaudado - d.pasado.recaudado : null;
    let h = `<div class='pn-head'><div><h1>Panel Storm</h1><p>${esc(d.hoy)}</p></div><button class='pn-link' id='pn-out'>Salir</button></div>
      <div class='pn-stats'>
        <div class='pn-stat pn-stat--main'><small>Recaudado en ${esc(M)}</small><b>${clp(A.recaudado)}</b><em>${A.alumnos} alumno${A.alumnos===1?'':'s'}${dif!==null?' · '+(dif>=0?'+':'−')+clp(Math.abs(dif))+' vs '+esc(d.pasado.mes.split(' ')[0]):''}</em></div>
        <div class='pn-stat${A.faltan.length?' pn-stat--warn':''}'><small>Faltan por pagar</small><b>${A.faltan.reduce((t,f)=>t+f.alumnos.length,0)}</b><em>${A.porCobrar?'por cobrar '+clp(A.porCobrar):'alumnos'}</em></div>
        <div class='pn-stat'><small>Ya pagaron ${esc(cap(d.proximo.mes.split(' ')[0]))}</small><b>${d.proximo.alumnos}</b><em>${clp(d.proximo.recaudado)}</em></div>
      </div>
      ${tabs(d)}`;

    h += `<div class='pn-pane' data-pane='clases'>` + (d.uso && d.rol !== 'instructor' ? `<button class='pn-uso-link' data-ir='avisos'><span>📱 Mi clase: <b>${d.uso.semana} de ${d.uso.familias}</b> familias entraron esta semana</span><span>Ver ›</span></button>` : '') + (d.clases.length ? d.clases.map(claseCard).join('') : `<div class='pn-card'><p class='pn-empty'>No hay clases cargadas en el Calendario.</p></div>`) + `</div>`;

    h += `<div class='pn-pane' data-pane='lista'>${listaPane()}</div><div class='pn-pane' data-pane='alumnos'>${SK(1)}</div><div class='pn-pane' data-pane='mensajes'>${mensajesPane(d)}</div><div class='pn-verano' hidden>${SK(1)}</div>`;
    h += `<div class='pn-pane' data-pane='pagos'>
      <div class='pn-card' id='pn-xp'>${extrasCard()}</div>
      <div class='pn-card'><h3>Faltan por pagar ${esc(M)}</h3>
        ${A.faltan.length ? A.faltan.map((f,fi) => `<div class='pn-row pn-row--wrap'><div><b>${f.alumnos.map(esc).join(', ')}</b><small>${esc(f.apoderado||'')}${f.monto?' · '+clp(f.monto):''}${f.recordado?"<span class='pn-tag'>recordatorio enviado</span>":''}</small></div>
          <div class='pn-acts'>${wa(f.telefono) ? `<a class='pn-wa' target='_blank' rel='noopener' href='https://wa.me/${wa(f.telefono)}?text=${encodeURIComponent('Hola '+String(f.apoderado||'').split(' ')[0]+'! Te escribimos de Storm por la mensualidad de '+M+' de '+f.alumnos.join(' y ')+'.')}'>WhatsApp</a>` : (f.correo ? `<a class='pn-link' href='mailto:${esc(f.correo)}'>Correo</a>` : '')}
          ${f.monto ? `<button class='pn-paid' data-paid='${fi}'>Pagó ✓</button>` : ''}</div></div>`).join('')
          : `<p class='pn-empty'>Nadie tiene pagos pendientes este mes. 👌</p>`}
        ${A.faltan.some(f=>f.monto) ? `<p class='pn-sub' style='margin-top:10px'>Cuando te llegue una transferencia, aprieta "Pagó ✓" y queda anotado en la planilla.</p>` : ''}
      </div>
      <div class='pn-card'><h3>Pagaron ${esc(M)}<span class='pn-count'>${A.pagaron.length}</span></h3>
        ${A.pagaron.length ? A.pagaron.map(p => `<div class='pn-row'><div><b>${esc(p.alumno)}</b><small>${p.nuevo ? 'Recién anotado' : 'Plan ' + esc(p.plan)}${p.monto && p.fecha ? ' · '+esc(dm(p.fecha)) : ''}${p.grupo?' · '+esc(p.grupo):''}</small></div><span class='pn-amt'>${p.monto ? clp(p.monto) : 'Beca'}</span></div>`).join('')
          : `<p class='pn-empty'>Aún no hay pagos este mes.</p>`}
      </div>
      <p class='pn-note'>A los pagos con Mercado Pago se les descuenta una comisión de cerca de 3,4%; a las transferencias no. ${esc(cap(d.pasado.mes))}: ${clp(d.pasado.recaudado)} con ${d.pasado.alumnos} alumnos.</p>
    </div>`;

    h += `<div class='pn-finz' hidden><div class='pn-fsub'><button data-fsub='finanzas'>General</button><button data-fsub='anio'>Mi año</button><button data-fsub='gastos'>Sueldos Academia Anual</button></div><div class='pn-fpane' data-pane='finanzas'>${SK(1)}</div><div class='pn-fpane' data-pane='anio' hidden>${SK(1)}</div><div class='pn-fpane' data-pane='gastos' hidden>${SK(1)}</div><div class='pn-fpane' data-pane='sueldosv' hidden>${SK(1)}</div></div>`;
    h += `<div class='pn-pane' data-pane='avisos'>
      ${d.uso ? (() => { const u = d.uso, de = n => `<span>de ${u.familias}</span>`;
        return `<div class='pn-card' id='pn-uso'><h3>Uso de la app</h3>
        <p class='pn-sub'>Familias de la Academia Anual de este mes con correo (${u.familias}). Se cuenta desde el ${esc(dm(u.desde).replace('pagó el ',''))}.</p>
        <div class='pn-uso'><div><small>Entraron esta semana</small><b>${u.semana} ${de()}</b></div><div><small>Entraron este mes</small><b>${u.mes} ${de()}</b></div>
          <div><small>Con la app instalada</small><b>${u.app} ${de()}</b></div><div><small>Con avisos activados</small><b>${u.avisos} ${de()}</b></div></div>
        <p class='pn-uso__h'>Recursos más vistos (últimos 30 días)</p>
        ${u.recursos.length ? u.recursos.map(r => `<div class='pn-row'><div><b>${esc(r.titulo)}</b></div><span class='pn-amt'>${r.familias} ${r.familias === 1 ? 'familia' : 'familias'}</span></div>`).join('') : `<p class='pn-empty'>Todavía nadie abre un recurso.</p>`}
        <p class='pn-uso__h'>No han entrado nunca${u.nunca.length ? ` (${u.nunca.length})` : ''}</p>
        ${u.nunca.length ? u.nunca.map(f => `<div class='pn-row pn-row--wrap'><div><b>${esc(f.apoderado || f.correo)}</b><small>${esc(f.alumnos.join(', '))}</small></div><div class='pn-acts'>${wa(f.telefono) ? `<a class='pn-wa' target='_blank' rel='noopener' href='https://wa.me/${wa(f.telefono)}?text=${encodeURIComponent('Hola '+String(f.apoderado||'').split(' ')[0]+'! Te comparto Mi clase de Storm, donde ves las clases de '+f.alumnos.join(' y ')+', los avisos y recursos para la familia: https://app.stormsurf.cl · Entras con el correo que usaste al pagar y te llega un código.')}'>WhatsApp</a>` : ''}</div></div>`).join('') : `<p class='pn-empty'>Todas las familias ya entraron. 👌</p>`}
        ${u.sinCorreo ? `<p class='pn-sub' style='margin-top:10px'>${u.sinCorreo} ${u.sinCorreo === 1 ? 'alumno no tiene' : 'alumnos no tienen'} correo en la planilla, así que no se pueden contar.</p>` : ''}
        ${u.otras ? `<p class='pn-sub' style='margin-top:6px'>Además, ${u.otras} ${u.otras === 1 ? 'familia' : 'familias'} de otras academias (Verano) entraron esta semana.</p>` : ''}
      </div>`; })() : ''}
      ${d.revisar.length ? `<div class='pn-card'><h3>Pagos para revisar<span class='pn-count'>${d.revisar.length}</span></h3><p class='pn-sub'>Revísalos en la pestaña Pagos de la planilla: ${d.revisar.map(esc).join(', ')}</p></div>` : ''}
      <div class='pn-card'><h3>Alumnos sin grupo${d.sinGrupo.length?`<span class='pn-count'>${d.sinGrupo.length}</span>`:''}</h3>
        ${d.sinGrupo.length ? `<div class='pn-chips' style='margin-top:10px'>${d.sinGrupo.map(n=>`<span class='pn-chip'>${esc(n)}</span>`).join('')}</div><p class='pn-sub' style='margin-top:10px'>Anótalos en la pestaña Alumnos de la planilla (columna amarilla).</p>` : `<p class='pn-empty'>Todos tienen grupo. 👌</p>`}
      </div>
      <div class='pn-card'><h3>Encuesta a las familias${d.encuesta?`<span class='pn-count'>${d.encuesta.respuestas}</span>`:''}</h3>
        ${d.encuesta ? `<p class='pn-sub'>${esc(cap(d.encuesta.mes))}: promedio <b>${String(d.encuesta.promedio).replace('.',',')}</b> de 5 <span class='pn-stars'>${'★'.repeat(Math.round(d.encuesta.promedio))}</span></p>
          ${d.encuesta.comentarios.map(c => `<div class='pn-row'><div><b>${esc(c.alumno)} <span class='pn-stars'>${'★'.repeat(c.nota)}</span></b><small>“${esc(c.comentario)}”</small></div></div>`).join('')}`
          : `<p class='pn-empty'>Las familias responden en Mi clase entre el 24 y el 7 de cada mes. Aquí verás el promedio y los comentarios.</p>`}
      </div>
      <div class='pn-card'><h3>Últimos cambios de clase</h3>
        ${d.cambios.length ? d.cambios.map(c => `<div class='pn-row'><div><b>${esc(c.alumno)}</b><small>${esc(c.desde)} → ${esc(c.hacia)}</small></div></div>`).join('') : `<p class='pn-empty'>Nadie ha movido clases todavía.</p>`}
      </div>
      ${d.planilla ? `<p class='pn-note'><a class='pn-link' href='${esc(d.planilla)}' target='_blank' rel='noopener'>Abrir la planilla completa</a></p>` : ''}
    </div>`;

    app.innerHTML = h;
    tabsOn();
    document.getElementById('pn-out').onclick = () => { borrar(); auth = null; login(); };
    app.querySelectorAll('[data-paid]').forEach(b => b.onclick = async () => {
      const f = A.faltan[+b.dataset.paid];
      if(!b.dataset.ok){ b.dataset.ok = 1; b.textContent = '¿Confirmas?'; return; }
      // Al tiro en pantalla (pasa a "Pagaron"); la planilla se anota por detrás.
      const fi = A.faltan.indexOf(f), n = f.alumnos.length, hoy = hoyChile();
      const nuevos = f.alumnos.map((al, k) => ({alumno: al, plan: '', monto: Math.round(f.monto / n) + (k ? 0 : f.monto - Math.round(f.monto / n) * n), fecha: hoy, grupo: '', nuevo: true}));
      A.faltan.splice(fi, 1); A.porCobrar = Math.max(0, (A.porCobrar || 0) - f.monto); A.recaudado += f.monto; A.alumnos += n; A.pagaron = nuevos.concat(A.pagaron);
      const enPagos = () => { const pp = app.querySelector("[data-pane='pagos']"); return pp && pp.offsetParent !== null && !escribiendo(app); };
      render(d); guardarAnual(d);
      enFondo(Object.assign({}, auth, {accion:'marcar-pagado', alumnos:f.alumnos}), 'el pago de ' + f.alumnos.join(' y '),
        r => { guardarAnual(r); if(!pendientes() && enPagos()) render(r); },
        () => { A.pagaron = A.pagaron.filter(x => !nuevos.includes(x)); A.faltan.splice(Math.min(fi, A.faltan.length), 0, f); A.porCobrar += f.monto; A.recaudado -= f.monto; A.alumnos -= n; if(enPagos()) render(d); });
    });
  }


  // ---------- Gastos de la Academia Anual (solo administradores) ----------
  let GAS = null, gMes = '', gAbierto = '', gOtro = false, gClase = '';
  const notaClase = c => `Clase ${c.clase} ${c.texto}`;
  // La planilla convierte notas como "15/11" en fecha ("Sun Nov 15 2026 00:00:00 GMT-0300 …"): se muestra como 15/11.
  const MESES_EN = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
  const notaLimpia = t => { t = String(t || ''); const m = t.match(/^\w{3} (\w{3}) (\d{1,2}) \d{4} \d\d:\d\d:\d\d GMT/); return m && MESES_EN[m[1].toLowerCase()] ? `${+m[2]}/${MESES_EN[m[1].toLowerCase()]}` : t; };
  // Días que nombra una nota ("Pago clase 1, 5 y 8", "15/11"), sin contar montos como 25.000 o $25000.
  const diasNota = (t, mes) => { const out = [], r = /(?:^|[^\d])(\d{1,2})(?:\/(\d{1,2}))?(?![\d.])/g; let m;
    t = notaLimpia(t).replace(/\$\s*[\d.]+|\d{1,3}(?:\.\d{3})+|\d{3,}/g, ' ');
    while((m = r.exec(t))) if(+m[1] >= 1 && +m[1] <= 31 && (!m[2] || +m[2] === mes)) out.push(+m[1]);
    return out; };
  // Qué clases están pagadas al instructor:
  // 1) las marcadas con "Pagada" (pago con nota "Clase …"); 2) las que nombra la nota de un pago (ej. "clase 1, 5 y 8");
  // 3) el resto de lo pagado (adelantos) cubre las clases más antiguas que falten.
  function clasesPagadas(p){
    const valor = c => c.clase === 'Skate' ? p.skate : p.surf, pagos = p.movs.filter(m => /^pago/i.test(m.tipo));
    const out = p.clases.map(c => Object.assign({}, c, {valor: valor(c), pagoFila: 0, pagada: false, pagoDe: null}));
    const quedan = new Map(pagos.map(m => [m, m.monto]));
    out.forEach(c => { if(c.falto) return; const m = pagos.find(x => x.detalle === notaClase(c) && quedan.get(x) >= c.valor);
      if(m){ quedan.set(m, quedan.get(m) - c.valor); Object.assign(c, {pagada: true, pagoFila: m.fila, pagoDe: m}); } });
    pagos.forEach(m => { if(/^Clase (Surf|Skate) /.test(m.detalle)) return;
      diasNota(m.detalle, +String((out[0] || {}).fecha || '').slice(5, 7)).forEach(d => {
        const c = out.find(k => !k.falto && !k.pagada && +k.fecha.slice(8, 10) === d);
        if(c && quedan.get(m) >= c.valor){ quedan.set(m, quedan.get(m) - c.valor); Object.assign(c, {pagada: true, pagoDe: m}); } }); });
    let libre = [...quedan.values()].reduce((t, v) => t + v, 0);
    out.forEach(c => { if(!c.falto && !c.pagada && libre >= c.valor){ libre -= c.valor; Object.assign(c, {pagada: true, pagoDe: 'adelanto'}); } });
    out.suelto = libre;
    return out;
  }
  const mesCorto = m => cap(String(m).split(' ')[0]);
  async function cargarGastos(mes){
    const pane = app.querySelector("[data-pane='gastos']"); if(!pane) return;
    if(!GAS && !mes){ GAS = cacheLeer('gastos'); if(GAS){ gMes = GAS.mes; pintarGastos(); } }
    if(!GAS || (mes && mes !== GAS.mes)) pane.innerHTML = `${SK(1)}${SK(1)}`;
    let listo = false;
    if(!mes) rapidaPrimero('gastos', 'gastos', () => listo, d => { if(gCola.length || escribiendo(pane)) return; GAS = d; gMes = d.mes; pintarGastos(); });
    try{ const d = await post(Object.assign({}, auth, {accion:'gastos', mes: mes || gMes})); listo = true; if(gCola.length) return; const igual = GAS && JSON.stringify(GAS) === JSON.stringify(d); GAS = d; gMes = GAS.mes; cacheGuardar('gastos', d); if(!igual && !escribiendo(pane)) pintarGastos(); }
    catch(x){ falloCarga(pane, 'los sueldos', () => cargarGastos(mes), x); }
  }
  // Anotar es inmediato en pantalla: se aplica aquí al tiro y se guarda en la planilla por detrás, uno tras otro.
  // Para borrar se busca la fila en lo último guardado (las filas cambian al borrar otras).
  const gCola = []; let gSrv = null;
  const filaDe = (G, r) => { if(!G) return 0;
    if(r.otro){ const o = G.otros.filter(x => x.detalle === r.detalle && x.monto === r.monto).pop(); return o ? o.fila : 0; }
    const p = G.personas.find(x => x.nombre === r.persona); if(!p) return 0;
    if(r.falta){ const c = p.clases.find(x => x.fecha === r.falta); return c ? c.falto : 0; }
    const m = p.movs.filter(x => x.tipo === r.tipo && x.detalle === r.detalle && x.monto === r.monto).pop(); return m ? m.fila : 0; };
  function gLocal(op){
    const G = GAS, p = op.persona && G.personas.find(x => x.nombre === op.persona), hoy = hoyChile();
    const valor = c => c.clase === 'Skate' ? p.skate : p.surf;
    const total = (q, d) => { q.total += d; q.saldo += d; G.sueldos += d; G.gastos += d; };
    const pago = (q, d) => { q.pagado += d; q.saldo -= d; G.pagado += d; };
    if(op.tipo === 'pago'){ p.movs.push({fila: 0, tipo: 'Pago', fecha: hoy, clase: '', monto: op.monto, detalle: op.detalle}); pago(p, op.monto); }
    else if(op.tipo === 'falta'){ const c = p.clases.find(x => x.fecha === op.clase); if(c && !c.falto){ c.falto = -1; c.clase === 'Skate' ? p.nSkate-- : p.nSurf--; total(p, -valor(c)); } }
    else if(op.tipo === 'otro'){ G.otros.push({fila: 0, fecha: hoy, monto: op.monto, detalle: op.detalle}); G.otrosTotal += op.monto; G.gastos += op.monto; G.pagado += op.monto; }
    else if(op.tipo === 'borrar'){ const r = op.ref;
      if(r.otro){ const i = G.otros.findIndex(x => x.detalle === r.detalle && x.monto === r.monto); if(i >= 0){ G.otros.splice(i, 1); G.otrosTotal -= r.monto; G.gastos -= r.monto; G.pagado -= r.monto; } }
      else if(r.falta){ const c = p.clases.find(x => x.fecha === r.falta); if(c && c.falto){ c.falto = 0; c.clase === 'Skate' ? p.nSkate++ : p.nSurf++; total(p, valor(c)); } }
      else { const i = p.movs.findIndex(x => x.tipo === r.tipo && x.detalle === r.detalle && x.monto === r.monto); if(i >= 0){ p.movs.splice(i, 1); if(/^pago/i.test(r.tipo)) pago(p, -r.monto); } } }
  }
  function gasto(op){
    if(!GAS) return;
    if(!gCola.length) gSrv = JSON.parse(JSON.stringify(GAS));
    op.mes = gMes; gLocal(op); gAbierto = ''; gOtro = false; pintarGastos();
    gCola.push(op); if(gCola.length === 1) gEnviar();
  }
  async function gEnviar(){
    while(gCola.length){
      const op = gCola[0], body = Object.assign({}, auth, {accion:'gasto', mes: op.mes, tipo: op.tipo});
      if(op.tipo === 'borrar'){ body.fila = filaDe(gSrv, op.ref); if(!body.fila){ gCola.shift(); continue; } }
      else ['persona', 'monto', 'clase'].forEach(k => { if(op[k] != null) body[k] = op[k]; });
      // El apóstrofo hace que la planilla guarde la nota como texto (si no, "15/11" queda como fecha).
      if(op.detalle) body.detalle = "'" + op.detalle;
      estado('Guardando…');
      try{ gSrv = await post(body); gCola.shift(); }
      catch(x){ gCola.length = 0; estado(''); if(gSrv && gSrv.mes === gMes){ GAS = gSrv; pintarGastos(); } toastError(sinRed() || /fetch/i.test(x.message) ? 'Sin internet: no se anotó. Quedó como estaba.' : `No se pudo anotar: ${x.message}. Quedó como estaba.`); return; }
    }
    estado('');
    if(gSrv && gSrv.mes === gMes){ cacheGuardar('gastos', gSrv); GAS = gSrv; if(!escribiendo(app.querySelector("[data-pane='gastos']"))) pintarGastos(); }
  }
  function pintarGastos(){
    const pane = app.querySelector("[data-pane='gastos']"); if(!pane || !GAS) return;
    const g = GAS, queda = g.recaudado - g.gastos;
    let h = sueldosSw('gastos') + `<div class='pn-gm'>${g.meses.map(m => `<button class='pn-gbtn${m===g.mes?' on':''}' data-gmes='${esc(m)}'>${esc(mesCorto(m))}</button>`).join('')}</div>
      <div class='pn-stats'>
        <div class='pn-stat'><small>Gastos de ${esc(mesCorto(g.mes))}</small><b>${clp(g.gastos)}</b><em>${g.clasesSurf} clases de surf · ${g.clasesSkate} de skate</em></div>
        <div class='pn-stat${g.gastos - g.pagado > 0 ? ' pn-stat--warn' : ''}'><small>Falta pagar</small><b>${clp(g.gastos - g.pagado)}</b><em>ya pagaste ${clp(g.pagado)}</em></div>
        <div class='pn-stat pn-stat--main'><small>Recaudado − gastos</small><b>${queda < 0 ? '−' : ''}${clp(Math.abs(queda))}</b><em>recaudado ${clp(g.recaudado)} (antes de comisión)</em></div>
      </div>`;
    h += g.personas.map((p, pi) => {
      const det = p.fijo ? `Pago mensual ${clp(p.fijo)}` : [p.surf ? `${p.nSurf} surf × ${clp(p.surf)}` : '', p.skate ? `${p.nSkate} skate × ${clp(p.skate)}` : ''].filter(Boolean).join(' + ');
      const valorClase = p.surf || p.skate;
      const abierto = gAbierto === p.nombre;
      return `<div class='pn-card pn-gp'>
        <h3><span>${esc(p.nombre)}</span>${p.total && p.saldo <= 0 ? `<span class='pn-gok'>Pagado ✓</span>` : `<span class='pn-gsal'>${clp(p.saldo)}<small>por pagar</small></span>`}</h3>
        <p class='pn-sub'>${det} = <b>${clp(p.total)}</b>${p.pagado ? ` · pagado ${clp(p.pagado)}` : ''}</p>
        ${p.fijo ? '' : (() => { const cl = clasesPagadas(p), nPag = cl.filter(c => c.pagada).length, nVal = cl.filter(c => !c.falto).length, sel = cl.find(c => gClase === p.nombre + '|' + c.fecha);
          return `<div class='pn-gcl'>${cl.map(c => `<button class='pn-gc${c.falto?' no':c.pagada?' pag':''}${sel === c ? ' sel' : ''}' data-gp='${pi}' data-gcl='${c.fecha}'>${c.pagada ? '✓ ' : ''}${esc(c.texto)}<small>${c.falto ? 'No vino' : c.pagada ? 'Pagada' : c.clase}</small></button>`).join('')}</div>
          ${sel ? `<div class='pn-gcbox'><p>${esc(sel.texto)} · ${esc(sel.clase)} · ${clp(sel.valor)}</p>
            ${sel.falto ? `<div class='pn-gseg'><button data-gcvino>Sí vino</button></div>` : sel.pagoFila ? `<div class='pn-gseg'><button data-gcdes>Desmarcar pago</button></div>`
              : sel.pagada ? `<p class='pn-hint'>Pagada ${sel.pagoDe === 'adelanto' ? 'con lo que ya le pagaste' : `con el pago del ${esc(corta(sel.pagoDe.fecha))} (${clp(sel.pagoDe.monto)})`}. Para cambiarla, borra ese pago abajo.</p>`
              : `<div class='pn-gseg'><button data-gcfalta>No vino</button><button class='on' data-gcpag>✓ Pagada</button></div>`}</div>`
          : `<p class='pn-hint'>${nVal ? `${nPag} de ${nVal} pagadas` : ''}${cl.suelto > 0 ? ` · ${clp(cl.suelto)} de adelanto` : ''}</p>`}`; })()}
        ${p.movs.length ? `<div class='pn-gmov'>${p.movs.map((m, mi) => `<div><span>${esc(m.tipo)} · ${esc(corta(m.fecha))}${m.detalle ? ' · ' + esc(notaLimpia(m.detalle)) : ''}</span><b>${clp(m.monto)}</b><button data-gdel='${pi}:${mi}' aria-label='Borrar'>×</button></div>`).join('')}</div>` : ''}
        ${abierto ? `<div class='pn-gbox'>
            <p>¿Cuánto le pagaste a <b>${esc(p.nombre.split(' ')[0])}</b>?</p>
            <div class='pn-gpre'>${!p.fijo && valorClase ? [1,2,3].map(n => `<button data-gpre='${n*valorClase}'>${n} clase${n>1?'s':''}</button>`).join('') : ''}${p.saldo > 0 ? `<button data-gpre='${p.saldo}'>Todo (${clp(p.saldo)})</button>` : ''}</div>
            <input inputmode='numeric' placeholder='Monto, ej: 25000' id='pn-gmonto'>
            <input placeholder='Nota (opcional), ej: adelanto' id='pn-gnota'>
            <div class='pn-acts'><button class='pn-link' data-gcan>Cancelar</button><button class='pn-ntgo' data-gsave='${pi}'>Anotar pago</button></div>
          </div>` : `<button class='pn-nt' data-gopen='${pi}'>+ Anotar pago o adelanto</button>`}
      </div>`;
    }).join('');
    h += `<div class='pn-card'><h3>Otros gastos<span class='pn-count'>${clp(g.otrosTotal)}</span></h3>
      ${g.otros.length ? `<div class='pn-gmov'>${g.otros.map((o, oi) => `<div><span>${esc(notaLimpia(o.detalle))} · ${esc(corta(o.fecha))}</span><b>${clp(o.monto)}</b><button data-gdel='o:${oi}' aria-label='Borrar'>×</button></div>`).join('')}</div>` : `<p class='pn-empty'>Nada anotado este mes.</p>`}
      ${gOtro ? `<div class='pn-gbox'><input placeholder='¿En qué fue? ej: parafina, bencina' id='pn-godet'><input inputmode='numeric' placeholder='Monto' id='pn-gomonto'>
        <div class='pn-acts'><button class='pn-link' data-gcan>Cancelar</button><button class='pn-ntgo' data-gosave>Anotar gasto</button></div></div>` : `<button class='pn-nt' data-gonew>+ Anotar otro gasto</button>`}
    </div>
    <p class='pn-note'>Los valores por clase y los pagos fijos están en la pestaña Sueldos de la planilla. Las clases canceladas en el Calendario no se pagan.</p>`;
    pane.innerHTML = h; sueldosSwBind(pane);
    pane.querySelectorAll('[data-gmes]').forEach(b => b.onclick = () => { gAbierto = ''; gOtro = false; gClase = ''; cargarGastos(b.dataset.gmes); });
    pane.querySelectorAll('[data-gopen]').forEach(b => b.onclick = () => { gAbierto = g.personas[+b.dataset.gopen].nombre; gOtro = false; gClase = ''; pintarGastos(); const i = pane.querySelector('#pn-gmonto'); i && i.focus(); });
    pane.querySelectorAll('[data-gcan]').forEach(b => b.onclick = () => { gAbierto = ''; gOtro = false; pintarGastos(); });
    pane.querySelectorAll('[data-gpre]').forEach(b => b.onclick = () => { pane.querySelector('#pn-gmonto').value = b.dataset.gpre; });
    pane.querySelectorAll('[data-gsave]').forEach(b => b.onclick = () => {
      const monto = +String(pane.querySelector('#pn-gmonto').value).replace(/\D/g, '');
      if(!monto) return pane.querySelector('#pn-gmonto').focus();
      gasto({tipo:'pago', persona: g.personas[+b.dataset.gsave].nombre, monto, detalle: pane.querySelector('#pn-gnota').value.trim()});
    });
    pane.querySelectorAll('[data-gcl]').forEach(b => b.onclick = () => {
      const k = g.personas[+b.dataset.gp].nombre + '|' + b.dataset.gcl;
      gClase = gClase === k ? '' : k; gAbierto = ''; gOtro = false; pintarGastos();
    });
    const gSel = () => { const [n, f] = gClase.split('|'), p = g.personas.find(x => x.nombre === n); return p && {p, c: clasesPagadas(p).find(x => x.fecha === f)}; };
    const gcb = (sel, fn) => { const b = pane.querySelector(sel); if(b) b.onclick = () => { const s = gSel(); if(s && s.c){ gClase = ''; fn(s.p, s.c); } }; };
    const refMov = (p, m) => ({persona: p.nombre, tipo: m.tipo, detalle: m.detalle, monto: m.monto});
    gcb('[data-gcpag]', (p, c) => gasto({tipo:'pago', persona: p.nombre, monto: c.valor, detalle: notaClase(c)}));
    gcb('[data-gcdes]', (p, c) => gasto({tipo:'borrar', persona: p.nombre, ref: refMov(p, c.pagoDe)}));
    gcb('[data-gcfalta]', (p, c) => gasto({tipo:'falta', persona: p.nombre, clase: c.fecha}));
    gcb('[data-gcvino]', (p, c) => gasto({tipo:'borrar', persona: p.nombre, ref: {persona: p.nombre, falta: c.fecha}}));
    pane.querySelectorAll('[data-gdel]').forEach(b => b.onclick = () => {
      if(!b.dataset.ok){ b.dataset.ok = 1; b.textContent = '¿Borrar?'; b.classList.add('ask'); return; }
      const [a, i] = b.dataset.gdel.split(':');
      if(a === 'o'){ const o = g.otros[+i]; gasto({tipo:'borrar', ref: {otro: 1, detalle: o.detalle, monto: o.monto}}); }
      else { const p = g.personas[+a]; gasto({tipo:'borrar', persona: p.nombre, ref: refMov(p, p.movs[+i])}); }
    });
    const ng = pane.querySelector('[data-gonew]'); if(ng) ng.onclick = () => { gOtro = true; gAbierto = ''; pintarGastos(); pane.querySelector('#pn-godet').focus(); };
    const og = pane.querySelector('[data-gosave]'); if(og) og.onclick = () => {
      const detalle = pane.querySelector('#pn-godet').value.trim(), monto = +String(pane.querySelector('#pn-gomonto').value).replace(/\D/g, '');
      if(!detalle) return pane.querySelector('#pn-godet').focus();
      if(!monto) return pane.querySelector('#pn-gomonto').focus();
      gasto({tipo:'otro', detalle, monto});
    };
  }
  const corta = f => { const m = String(f||'').match(/(\d{4})-(\d{2})-(\d{2})/); return m ? (+m[3]) + '/' + (+m[2]) : f; };

  // ---------- Sueldos de la Academia de Verano (Isidora 14-12, solo administradores) ----------
  // Cada persona con sus días (o un pago mensual). Tocar un día: "No vino" o "✓ Pagado".
  // Lo anotado no se descuenta del Verano: se descuenta recién al marcarlo pagado (la planilla lo suma como gasto del Verano).
  let SV = null, svMes = '', svSel = '', SV_DEMO = false;
  const svCola = []; let svSrv = null;
  const DIA3 = ['dom','lun','mar','mié','jue','vie','sáb'];
  const svDia = f => { const d = new Date(f + 'T12:00:00'); return DIA3[d.getDay()] + ' ' + d.getDate(); };
  const svCuenta = p => { p.total = p.dia ? p.dias.filter(x => !x.falto).length * p.dia : p.fijo;
    p.pagado = p.dia ? p.dias.filter(x => x.pagado).length * p.dia : (p.mesPagado ? p.fijo : 0); };
  const svTotales = S => { S.personas.forEach(svCuenta); S.total = S.personas.reduce((t, p) => t + p.total, 0); S.pagado = S.personas.reduce((t, p) => t + p.pagado, 0); };
  function svLocal(op){
    const p = SV.personas.find(x => x.nombre === op.persona); if(!p) return;
    op.dias.forEach(k => { if(k === 'mes'){ p.mesPagado = op.estado === 'pagado'; return; }
      const d = p.dias.find(x => x.fecha === k); if(d){ d.pagado = op.estado === 'pagado'; d.falto = op.estado === 'falta'; } });
    svTotales(SV);
  }
  function svMarcar(persona, dias, estado){
    if(!SV || !dias.length) return;
    if(!svCola.length) svSrv = JSON.parse(JSON.stringify(SV));
    const op = {mes: SV.mes, persona, dias, estado}; svLocal(op); svSel = ''; pintarSueldosV();
    if(SV_DEMO) return;
    svCola.push(op); if(svCola.length === 1) svEnviar();
  }
  async function svEnviar(){
    while(svCola.length){
      const op = svCola[0];
      try{ svSrv = await post(Object.assign({}, auth, {accion:'sueldo-verano'}, op)); svCola.shift(); }
      catch(x){ svCola.length = 0; if(svSrv && svSrv.mes === svMes){ SV = svSrv; pintarSueldosV(); }
        toastError(sinRed() || /fetch/i.test(x.message) ? 'Sin internet: no se anotó. Quedó como estaba.' : `No se pudo anotar: ${x.message}. Quedó como estaba.`); return; }
    }
    estado('Guardado ✓', false, true); estado('');
    if(svSrv && svSrv.mes === svMes){ SV = svSrv; cacheGuardar('sueldosv', svSrv); if(!escribiendo(app.querySelector("[data-pane='sueldosv']"))) pintarSueldosV(); }
  }
  async function cargarSueldosV(mes){
    const pane = app.querySelector("[data-pane='sueldosv']"); if(!pane) return;
    if(!SV && !mes){ SV = cacheLeer('sueldosv'); if(SV){ svMes = SV.mes; pintarSueldosV(); } }
    if(!SV || (mes && mes !== SV.mes)) pane.innerHTML = `${SK(1)}${SK(1)}`;
    try{ const d = await post(Object.assign({}, auth, {accion:'sueldos-verano', mes: mes || svMes}), 45000); if(svCola.length) return;
      const igual = SV && JSON.stringify(SV) === JSON.stringify(d); SV = d; svMes = d.mes; cacheGuardar('sueldosv', d); if(!igual && !escribiendo(pane)) pintarSueldosV(); }
    catch(x){ falloCarga(pane, 'los sueldos del Verano', () => cargarSueldosV(mes), x); }
  }
  // Selector Academia Anual | Academia de Verano arriba de los dos Sueldos
  const sueldosSw = on => `<div class='pn-fsw pn-ssw'><button data-ssw='gastos' class='${on==='gastos'?'on':''}'>Academia Anual</button><button data-ssw='sueldosv' class='${on==='sueldosv'?'on':''}'>Academia de Verano</button></div>`;
  const sueldosSwBind = pane => pane.querySelectorAll('[data-ssw]').forEach(b => b.onclick = () => { if(b.classList.contains('on')) return;
    try{ sessionStorage.setItem(KEY + '-sueldos', b.dataset.ssw); }catch(_){} fSub = b.dataset.ssw; mostrarFsub(); });
  // Categorías del Verano en orden; el cargo de la planilla Equipo Verano dice a cuál va. Sin cargo = arriba sin título.
  const SV_CAT = [['', /^\s*$/], ['Kids', /kid/i], ['Iniciante', /inicia/i], ['Progress', /progres/i], ['Intermedio', /intermed/i], ['Avanzado', /avanzad/i],
    ['Federados', /federad/i], ['Ayudantes', /ayudant/i], ['Recepción', /recep/i], ['Catering', /catering|cocin|comida/i], ['Administradora', /admin/i]];
  const svCat = c => { const i = SV_CAT.findIndex(([, re]) => re.test(String(c || ''))); return i < 0 ? SV_CAT.length : i; };
  // Bajo el nombre solo lo que el título no dice ("Recepción fin de semana" sí, "Kids" no)
  const svSub = (c, t) => { const a = String(c).trim().toLowerCase(), b = String(t).toLowerCase(); return a === b || b.startsWith(a) || a === b.replace(/s$/, '') ? '' : c; };
  function pintarSueldosV(){
    const pane = app.querySelector("[data-pane='sueldosv']"); if(!pane || !SV) return;
    const S = SV, m = mesCorto(S.mes), hoy = hoyChile(), falta = S.total - S.pagado;
    let h = (SV_DEMO ? '' : sueldosSw('sueldosv')) + `<div class='pn-gm'>${S.meses.map(k => `<button class='pn-gbtn${k===S.mes?' on':''}' data-svmes='${esc(k)}'>${esc(mesCorto(k))}</button>`).join('')}</div>`;
    if(!S.personas.length){ pane.innerHTML = h + `<div class='pn-card'><p class='pn-empty'>Aún no hay sueldos de ${esc(m.toLowerCase())}. Se agregan en la pestaña Equipo Verano de la planilla Finanzas Storm.</p></div>`; bindSv(pane); return; }
    h += `<div class='pn-stats'>
        <div class='pn-stat'><small>Sueldos de ${esc(m.toLowerCase())}</small><b>${clp(S.total)}</b><em>anotado, aún no se descuenta</em></div>
        <div class='pn-stat${falta > 0 ? ' pn-stat--warn' : ''}'><small>Falta pagar</small><b>${clp(falta)}</b></div>
        <div class='pn-stat pn-stat--main'><small>Ya pagado</small><b>${clp(S.pagado)}</b><em>ya se descontó del Verano</em></div>
      </div>`;
    // Isidora 31-12: por categoría con título y subtotal (Isidora sola arriba), no por orden de la planilla
    const grupos = SV_CAT.map(([t]) => ({t, ps: []})).concat({t: 'Otros', ps: []});
    S.personas.forEach((p, pi) => grupos[svCat(p.cargo)].ps.push([p, pi]));
    const tarjeta = ([p, pi], t) => {
      const listo = p.total > 0 && p.pagado >= p.total, sub = p.cargo && svSub(p.cargo, t);
      const cab = `<h3><span>${esc(p.nombre)}${sub ? `<small class='pn-svc'>${esc(sub)}</small>` : ''}</span>${listo ? `<span class='pn-gok'>Pagado ✓</span>` : `<span class='pn-gsal'>${clp(p.total - p.pagado)}<small>por pagar</small></span>`}</h3>`;
      if(!p.dia) return `<div class='pn-card pn-gp'>${cab}
        <button class='pn-fij${p.mesPagado?' on':''}' data-svmesp='${pi}'><i>${p.mesPagado?'✓':''}</i><span><b>${esc(m)} completo</b><small>${p.mesPagado?'Pagado':'Tócalo cuando le pagues'}</small></span><em>${clp(p.fijo)}</em></button></div>`;
      const n = p.dias.filter(x => !x.falto).length, sem = {};
      p.dias.forEach(x => { const d = new Date(x.fecha + 'T12:00:00'), k = d.getDate() - ((d.getDay() + 6) % 7); sem[k] = (sem[k] || 0) + 1; });
      const porSem = Math.max(1, ...Object.values(sem));
      const sel = p.dias.find(x => svSel === p.nombre + '|' + x.fecha);
      const hasta = p.dias.filter(x => x.fecha <= hoy && !x.falto && !x.pagado);
      return `<div class='pn-card pn-gp'>${cab}
        <p class='pn-sub'>${n} días × ${clp(p.dia)} = <b>${clp(p.total)}</b>${p.pagado ? ` · pagado ${clp(p.pagado)}` : ''}</p>
        <div class='pn-gcl' style='grid-template-columns:repeat(${porSem},1fr)'>${p.dias.map(x => `<button class='pn-gc${x.falto?' no':x.pagado?' pag':''}${sel === x ? ' sel' : ''}' data-svp='${pi}' data-svd='${x.fecha}'>${x.pagado ? '✓ ' : ''}${svDia(x.fecha)}<small>${x.falto ? 'No vino' : x.pagado ? 'Pagado' : '&nbsp;'}</small></button>`).join('')}</div>
        ${sel ? `<div class='pn-gcbox'><p>${esc(p.nombre.split(' ')[0])} · ${svDia(sel.fecha)} · ${clp(p.dia)}</p>
            ${sel.falto ? `<div class='pn-gseg'><button data-svx=''>Sí vino</button></div>` : sel.pagado ? `<div class='pn-gseg'><button data-svx=''>Desmarcar pago</button></div>`
              : `<div class='pn-gseg'><button data-svx='falta'>No vino</button><button class='on' data-svx='pagado'>✓ Pagado</button></div>`}</div>`
          : hasta.length ? `<button class='pn-nt' data-svhasta='${pi}'>✓ Pagar hasta hoy · ${clp(hasta.length * p.dia)}</button>` : ''}
      </div>`;
    };
    h += grupos.filter(g => g.ps.length).map(g => (g.t ? `<p class='pn-svgh'><span>${esc(g.t)}</span><b>${clp(g.ps.reduce((t, [p]) => t + p.total, 0))}</b></p>` : '')
      + g.ps.map(x => tarjeta(x, g.t)).join('')).join('');
    h += `<p class='pn-note'>Lo anotado aquí no se descuenta de la plata del Verano: se descuenta recién cuando lo marcas pagado. Los valores y días están en la pestaña Equipo Verano de la planilla Finanzas Storm.</p>`;
    pane.innerHTML = h; bindSv(pane);
  }
  function bindSv(pane){
    if(!SV_DEMO) sueldosSwBind(pane);
    pane.querySelectorAll('[data-svmes]').forEach(b => b.onclick = () => { svSel = ''; if(SV_DEMO){ SV.mes = b.dataset.svmes; SV.personas = b.dataset.svmes.startsWith('enero') ? SV._enero : []; svTotales(SV); return pintarSueldosV(); } cargarSueldosV(b.dataset.svmes); });
    pane.querySelectorAll('[data-svd]').forEach(b => b.onclick = () => { const k = SV.personas[+b.dataset.svp].nombre + '|' + b.dataset.svd; svSel = svSel === k ? '' : k; pintarSueldosV(); });
    pane.querySelectorAll('[data-svx]').forEach(b => b.onclick = () => { const [n, f] = svSel.split('|'); svMarcar(n, [f], b.dataset.svx); });
    pane.querySelectorAll('[data-svhasta]').forEach(b => b.onclick = () => { const p = SV.personas[+b.dataset.svhasta], hoy = hoyChile();
      svMarcar(p.nombre, p.dias.filter(x => x.fecha <= hoy && !x.falto && !x.pagado).map(x => x.fecha), 'pagado'); });
    pane.querySelectorAll('[data-svmesp]').forEach(b => b.onclick = () => { const p = SV.personas[+b.dataset.svmesp]; svMarcar(p.nombre, ['mes'], p.mesPagado ? '' : 'pagado'); });
  }
  // Vista previa sin código (?demo=1&vista=sueldos): datos de ejemplo, no guarda nada. "Hoy" = viernes 15 de enero 2027.
  function demoSueldos(el){
    SV_DEMO = true; app = el;
    // tipo: 5 = lun a vie, 4 = sin miércoles, 'fds' = sábados y domingos de todo el mes
    const dias = tipo => { const o = []; for(let d = tipo === 'fds' ? 1 : 4; d <= (tipo === 'fds' ? 31 : 29); d++){ const w = new Date(2027, 0, d).getDay();
      if(tipo === 'fds' ? (w !== 0 && w !== 6) : (w === 0 || w === 6 || (tipo === 4 && w === 3))) continue; o.push({fecha: '2027-01-' + String(d).padStart(2, '0'), falto: false, pagado: false}); } return o; };
    const P = (nombre, cargo, dia, tipo) => ({nombre, cargo, dia, fijo: 0, dias: dias(tipo), mesPagado: false});
    const personas = [P('Isidora','Administradora',35000,4), P('Lilianet','Recepción',35000,5), P('Samanta','Recepción fin de semana',30000,'fds'), P('Diego Téllez','Federados',35000,5), P('Celeste Alvarez','Kids',25000,4), P('Pedro Castillo','Kids',25000,4),
      P('Emerson Donoso','Iniciante',25000,4), P('Esteban Lobos','Iniciante',25000,4), P('Artemio Espinoza','Progress',25000,4), P('Jean Marie Perramant','Progress',25000,4), P('Iñaki Maturana','Intermedio',25000,4),
      P('Juan Manuel Espinoza','Intermedio',30000,4), P('Francisco Jara','Avanzado',25000,4), P('Andrea Petersen','Ayudante',15000,4), P('Lila Alvarez','Ayudante',8125,4), P('Ema Rodriguez','Ayudante',6250,4), P('Alejandro Heaguer','Ayudante',8125,4), P('Sofia Scotti','Catering',18750,4)];
    // como en la planilla: Pedro y Juan Manuel solo semanas 1 y 2, Andrea parte el jueves 7
    [5, 11].forEach(k => personas[k].dias.slice(8).forEach(x => x.falto = true)); personas[13].dias.slice(0, 2).forEach(x => x.falto = true);
    SV = {ok:true, mes:'enero 2027', meses:['enero 2027','febrero 2027'], personas, _enero: personas}; svTotales(SV); svMes = SV.mes;
    const T = Date.UTC(2027, 0, 15, 15) - Date.now(), D0 = Date.now, RD = Date; Date.now = () => D0() + T;
    window.Date = class extends RD { constructor(...a){ if(a.length) super(...a); else super(D0() + T); } static now(){ return D0() + T; } };
    el.innerHTML = `<div class='pn-vdemo'><p>Vista previa · no se guarda nada. Hace como si hoy fuera viernes 15 de enero.</p></div><div class='pn-fpane' data-pane='sueldosv'></div>`;
    pintarSueldosV();
  }

  // Vista previa sin código (?demo=1&vista=plata): gastos grandes aparte de la ganancia del mes. Datos de ejemplo, no guarda nada.
  function demoPlata(el){
    app = el; AREA_ABIERTAS.add('a:Casa');
    const L = (d, m) => ({detalle: d, monto: m});
    FIN = {ok:true, demo:true, mes:'diciembre 2026', modo:'resultado', meses:['noviembre 2026','diciembre 2026'], fijos:[{detalle:'Arriendo', monto:900000, pagado:'2026-12-05'}, {detalle:'Luz y agua', monto:85000, pagado:''}], movs:[
        {fila:9, fecha:'2026-12-07', tipo:'Gasto', area:'Casa', detalle:'Trajes nuevos (crecimiento)', monto:1133344, mes:'diciembre 2026', corr:'diciembre 2026'},
        {fila:8, fecha:'2026-12-06', tipo:'Gasto', area:'Casa', detalle:'Tabla de Isidora rota', monto:400000, mes:'diciembre 2026', corr:'diciembre 2026'}],
      areas:[
        {area:'Escuela', ingresos:4411000, gastos:1980000, lineas:{ingresos:[L('Clases Panel Storm', 4411000)], gastos:[L('Pago instructores', 1850000), L('Comisión Webpay y Flow (online)', 130000)]}},
        {area:'Rentas', ingresos:1250000, gastos:30000, lineas:{ingresos:[L('Rentas Panel y Tuu', 1250000)], gastos:[L('Comisión Tuu', 30000)]}},
        {area:'Anual', ingresos:1450000, gastos:1100000, lineas:{ingresos:[L('Mensualidades', 1450000)], gastos:[L('Sueldos instructores', 1060000), L('Comisión Mercado Pago y Webpay', 40000)]}},
        {area:'Surfshop', ingresos:180000, gastos:4000, lineas:{ingresos:[L('Tienda Panel y Tuu', 180000)], gastos:[L('Comisión Tuu', 4000)]}},
        {area:'Casa', ingresos:0, gastos:2518344, lineas:{ingresos:[], gastos:[L('Gastos fijos', 985000), {detalle:'Caja chica', monto:1533344, items:[L('Trajes nuevos (crecimiento)', 1133344), L('Tabla de Isidora rota', 400000)]}]}}]};
    FIN.ingresos = FIN.areas.reduce((t, a) => t + a.ingresos, 0); FIN.gastos = FIN.areas.reduce((t, a) => t + a.gastos, 0); FIN.balance = FIN.ingresos - FIN.gastos; // como lo manda la planilla de antes
    ANIO = {ok:true, inicio:{fecha:'2026-11-30', banco:2930585, mp:0, total:2930585, mes:'noviembre 2026'}, fijosMes:985000, porPagar:600000, ahorroTotal:0, ahorroPct:0.1,
      grandes:[{fila:2, detalle:'Trajes nuevos', monto:1133344, mes:'diciembre 2026', pagado:true}, {fila:3, detalle:'Certificación instructores', monto:600000, mes:'marzo 2027', pagado:false}],
      meses:[{mes:'noviembre 2026', ingresos:0, gastos:0, balance:0, grande:0, cuenta:false, saldo:2930585, aporte:0, conFondo:0, ahorrado:0},
        {mes:'diciembre 2026', ingresos:7291000, gastos:4499000, balance:2792000, grande:1133344, cuenta:true, saldo:2930585 + 2792000 - 1133344, aporte:0, conFondo:2792000, ahorrado:0}]};
    ANIO.saldo = ANIO.meses[1].saldo; ANIO.libre = ANIO.saldo - ANIO.porPagar; ANIO.colchon = Math.round(ANIO.saldo / ANIO.fijosMes * 10) / 10;
    VCAJA = {meses:[], deja:0}; ADEL = [];
    el.innerHTML = `<div class='pn-vdemo'><p>Vista previa · no se guarda nada. Ejemplo de diciembre con los trajes como gasto grande.</p></div>
      <h2 class='pn-fh2'>Plata · General</h2><div class='pn-fpane' data-pane='finanzas'></div><h2 class='pn-fh2'>Mi año</h2><div class='pn-fpane' data-pane='anio'></div>`;
    pintarFinanzas(); pintarAnio0(el.querySelector("[data-pane='anio']"));
    el.querySelectorAll("[data-pane='finanzas'] input, [data-pane='finanzas'] .pn-ntgo, [data-pane='anio'] .pn-ntgo").forEach(x => x.disabled = true);
  }

  // Vista previa sin código (Isidora 1-1-2027): ?demo=1&vista=adultos. Cuentas de Adultos con meses anteriores. Datos de ejemplo, no guarda nada.
  function demoAdultos(el){
    app = el; ES_ADMIN = true;
    const AL = [['Alumna Uno', 'a1', 6, 0], ['Alumno Dos', 'a2', 6, 0], ['Alumna Tres', 'a3', 4, 0], ['Alumno Cuatro', 'a4', 2, 18000], ['Alumna Cinco', 'a5', 1, 0], ['Alumno Seis', 'a6', 1, 0]];
    const cu = (mes, fue, x) => Object.assign({mes, pagos: x.pagos, ingresos: x.ingresos, comision: x.comision, hechas: x.hechas, vencido: 0, ganado: x.hechas, instructor: Math.round(x.hechas / 2), storm: x.hechas - Math.round(x.hechas / 2), porUsar: 180000, porCobrar: 0, clasesHechas: x.clases, asistencias: fue.reduce((t, n) => t + n, 0),
      alumnos: AL.map((a, i) => ({nombre: a[0], clave: a[1], telefono: '', link: '', fue: fue[i], pagado: 100000, debe: a[3], debeClases: a[3] ? 1 : 0, quedan: a[3] ? 0 : 3}))});
    const meses = ['noviembre 2026', 'diciembre 2026', 'enero 2027'];
    const cls = ['2026-12-26', '2026-12-30', '2027-01-02', '2027-01-06'].map(f => ({fecha: f, texto: adDia(f).d + ' ' + adDia(f).n, horario: '9:00 a 11:00', hora: '9:00', cambio: '', cancelada: false, vino: [], voy: []}));
    ADU = {ok: true, demo: true, hoy: '2027-01-01', clases: cls, planes: {'4 clases': {monto: 60000}, '8 clases': {monto: 100000}}, clase: 18000,
      alumnos: AL.map(a => ({nombre: a[0], clave: a[1], quedan: a[3] ? 0 : 3, debe: a[3], pagadas: 4})),
      cuentas: Object.assign(cu('enero 2027', [0, 0, 0, 0, 0, 0], {pagos: 0, ingresos: 0, comision: 0, hechas: 0, clases: 0}), {meses, actual: true}),
      demoMeses: {'diciembre 2026': cu('diciembre 2026', [6, 6, 4, 2, 1, 1], {pagos: 3, ingresos: 260000, comision: 5500, hechas: 277335, clases: 8}),
        'noviembre 2026': cu('noviembre 2026', [5, 4, 3, 3, 2, 0], {pagos: 6, ingresos: 450000, comision: 9800, hechas: 231000, clases: 9})}};
    adSel = '2026-12-30';
    el.innerHTML = `<div class='pn-vdemo'><p>Vista previa con datos de ejemplo · no se guarda nada. Hace como si hoy fuera 1 de enero. Toca Diciembre o Noviembre arriba.</p></div><div class='pn-adultos'></div>`;
    pintarAdultos();
  }

  // ---------- Finanzas Storm (solo administradores) ----------
  const AREAS = ['Verano','Anual','Adultos','Escuela','Rentas','Surfshop','Casa'];
  // Isidora (12-12): gastos del Verano ordenados por sección. Primero el atajo con que se anotó ("Comida: …"), si no por palabras.
  const VER_SECC = [['Premios', /premio|regalo|tinta|medalla|trofeo/i], ['Materiales Kids', /kids|niñ[oa]s?\b|snorkel|balde|l[aá]pi[cz]|pintura|papel|arte\b/i],
    ['Equipamiento', /lycra|plancha|mesa|colgador|material|equipo|toldo|carpa|silla|cono|boya/i], ['Salas para actividades', /\bsala|arriendo|renta\b/i],
    ['Comida', /comida|icb|dulce|colaci|snack|fruta|almuerzo|jugo|agua\b|galleta/i]];
  const veranoSec = det => { const t = String(det || ''), pre = (t.match(/^([^:]+):/) || [])[1]; if (/^sueldos?$/i.test(String(pre || '').trim())) return 'Sueldos';
    const p = pre && VER_SECC.find(([n]) => n.toLowerCase() === pre.trim().toLowerCase()); if (p) return p[0];
    if (/^sala de yoga/i.test(t)) return 'Salas para actividades'; if (/^materiales:/i.test(t)) return 'Equipamiento';
    const k = VER_SECC.find(([, re]) => re.test(t)); return k ? k[0] : 'Otros'; };
  // Junta comisiones + gastos anotados + sueldos en secciones (cada una con su total y sus gastos debajo).
  const veranoSecciones = m => { const d = m.detalle || {}, out = [], com = [];
    if (d.comisionMP != null) { if (d.comisionMP) com.push({detalle:'Comisión Mercado Pago', monto:d.comisionMP}); if (d.comisionShopify) com.push({detalle:'Comisión Shopify', monto:d.comisionShopify}); } else if (m.comision) com.push({detalle:'Comisión', monto:m.comision});
    if (com.length) out.push({sec:'Comisiones', items:com});
    const g = {}; (d.gastos || []).forEach(x => (g[veranoSec(x.detalle)] = g[veranoSec(x.detalle)] || []).push(x));
    VER_SECC.map(([n]) => n).concat('Otros').forEach(n => { if (g[n]) out.push({sec:n, items:g[n]}); });
    if (!d.gastos && m.gastosAnotados) out.push({sec:'Gastos anotados', items:[{detalle:'Gastos anotados', monto:m.gastosAnotados}]});
    const su = (g.Sueldos || []).map(x => Object.assign({}, x, {detalle: x.detalle.replace(/^sueldos?:\s*/i, '')})).concat(m.sueldos ? [{detalle:'Isidora y Diego', monto:m.sueldos}] : []);
    out.push({sec:'Sueldos', items: su, aun: !su.length});
    out.forEach(x => x.monto = x.items.reduce((t, y) => t + y.monto, 0)); return out; };
  // Detalle de un mes del Verano (al tocar la tarjeta en Finanzas)
  const veranoDetalle = v => { const d = v.detalle || {}, fila = (t, m, signo) => `<div><span>${t}</span><b${signo === '+' ? " class='pn-fin'" : ''}>${signo || ''}${clp(m)}</b></div>`;
    const medios = (d.porMedio || []).filter(x => x.monto);
    return `<div class='pn-vmes'><h4>${esc(cap(v.mes))}</h4>
      <p class='pn-vh'>Cómo pagaron</p><div class='pn-gmov'>${medios.length ? medios.map(x => `<div><span>${esc(x.medio)}${x.comision ? `<small>comisión ${clp(x.comision)}</small>` : ''}</span><b class='pn-fin'>+${clp(x.monto)}</b></div>`).join('') : `<p class='pn-empty'>Todavía no hay pagos.</p>`}</div>
      ${d.comisionMP || d.comisionShopify ? `<p class='pn-vh'>Comisión</p><div class='pn-gmov'>${d.comisionMP ? fila('Mercado Pago (2,29% + IVA)', d.comisionMP, '−') : ''}${d.comisionShopify ? fila('Shopify (2%)', d.comisionShopify, '−') : ''}</div>` : ''}
      ${d.arriendos ? `<p class='pn-vh'>Arriendos</p><div class='pn-gmov'>${fila('Arriendos de equipo', d.arriendos, '+')}</div>` : ''}
      ${(d.gastos || []).length ? veranoSecciones(v).filter(x => x.sec !== 'Comisiones' && x.sec !== 'Sueldos').map(x => `<p class='pn-vh'>${esc(x.sec)} · −${clp(x.monto)}</p><div class='pn-gmov'>${x.items.map(g => `<div><span>${esc(g.detalle || 'Gasto')}${g.fecha ? `<small>${esc(fechaCorta(g.fecha))}</small>` : ''}</span><b>−${clp(g.monto)}</b></div>`).join('')}</div>`).join('') : `<p class='pn-vh'>Gastos anotados</p><p class='pn-empty'>Sin gastos anotados.</p>`}
      ${(() => { const su = veranoSecciones(v).find(x => x.sec === 'Sueldos'); return `<p class='pn-vh'>Sueldos pagados${su.monto ? ' · −' + clp(su.monto) : ''}</p><div class='pn-gmov'>${su.items.length ? su.items.map(x => fila(esc(x.detalle), x.monto, '−')).join('') : `<p class='pn-empty'>Aún no hay sueldos pagados.</p>`}</div>`; })()}</div>`; };
  // Página aparte con el detalle del Verano (crecerá: sueldos, comida, etc.)
  let VERANO_FIN = null;
  const AREA_ABIERTAS = new Set(); // Isidora (12-12): cada sección de Plata cerrada con su total; la flecha › la abre
  const abreH = (k, tit, total, neg) => `<h3 class='pn-ahead${AREA_ABIERTAS.has(k)?' on':''}' data-areaab='${esc(k)}' role='button' tabindex='0' aria-expanded='${AREA_ABIERTAS.has(k)}'><span><i class='pn-vflecha'>›</i>${tit}</span><b class='${neg?'pn-aneg':''}'>${total}</b></h3>`;
  const VER_ABIERTAS = new Set(); // Isidora (12-12): cada sección del Verano cerrada, muestra su total; la flecha la abre
  function abrirVeranoDetalle(){
    const v = VERANO_FIN; if(!v) return;
    const pg = document.createElement('div'); pg.className = 'pn-pg';
    pg.innerHTML = `<div class='pn-pgh'><button class='pn-pgb' aria-label='Volver'>‹ Finanzas</button></div><div class='pn-pgc'><h2>Academia de Verano ${esc(String(v.anio || ''))}</h2>
      <div class='pn-vtot${v.deja<0?' neg':''}'><small>Deja el Verano</small><b>${v.deja<0?'−':''}${clp(Math.abs(v.deja))}</b></div>
      ${v.meses.map(veranoDetalle).join('')}</div>`;
    const cerrar = () => { pg.remove(); document.documentElement.style.overflow = ''; if(history.state && history.state.pnVer) history.back(); };
    pg.querySelector('.pn-pgb').onclick = cerrar;
    window.addEventListener('popstate', function f(){ window.removeEventListener('popstate', f); pg.remove(); document.documentElement.style.overflow = ''; });
    try{ history.pushState({pnVer:1}, ''); }catch(_){}
    document.documentElement.style.overflow = 'hidden'; document.body.appendChild(pg); pg.scrollTop = 0;
  }
  document.addEventListener('click', e => { if(e.target.closest('[data-verdet]')) abrirVeranoDetalle(); });
  const AREA_TXT = {Verano:'Academia de Verano', Anual:'Academia Anual', Adultos:'Academia Adultos', Surfshop:'Surf Shop', Casa:'Casa Storm', Revisar:'Sin nombre (Tuu)'};
  const anioVer = (() => { const d = new Date(); return d.getFullYear() + (d.getMonth() >= 2 ? 1 : 0); })();
  let fCorr = 'enero';
  let FIN = null, fMes = '', fTipo = 'gasto', fArea = [10,11,0,1].includes(new Date().getMonth()) ? 'Verano' : 'Anual';
  async function cargarFinanzas(mes){
    const pane = app.querySelector("[data-pane='finanzas']"); if(!pane) return;
    // Isidora (30-11): Plata se quedaba cargando. Si la copia guardada en el teléfono no se puede mostrar, se descarta y se sigue cargando.
    if(!FIN && !mes){ FIN = cacheLeer('finanzas'); if(FIN){ fMes = FIN.mes; try{ pintarFinanzas(); }catch(x){ console.warn('finanzas guardadas', x); FIN = null; fMes = ''; } } }
    // Isidora (26-12): al tocar otro mes (ej. noviembre) con poca señal, la pantalla quedaba en blanco sin los meses.
    // Ahora: si ese mes ya se vio en este teléfono se muestra al tiro; si no, los meses quedan arriba con "Cargando…".
    if(mes && FIN && mes !== FIN.mes){
      const c = cacheLeer('finanzas@' + mes), antes = FIN;
      if(c){ FIN = c; fMes = c.mes; try{ pintarFinanzas(); }catch(x){ console.warn('mes guardado', x); FIN = antes; fMes = antes.mes; } }
      if(FIN.mes !== mes){
        pane.innerHTML = `<div class='pn-gm'>${(FIN.meses || []).map(m => `<button class='pn-gbtn${m===mes?' on':''}' data-fmes='${esc(m)}'>${esc(mesCorto(m))}</button>`).join('')}</div><p class='pn-sub' style='margin:4px 2px 10px'>Cargando ${esc(mes)}… con poca señal puede tardar un poco.</p>${SK(1)}${SK(1)}`;
        pane.querySelectorAll('[data-fmes]').forEach(b => b.onclick = () => cargarFinanzas(b.dataset.fmes));
      }
    }
    else if(!FIN) pane.innerHTML = `${SK(1)}${SK(1)}`;
    if(FIN && FIN.demo){ if(mes && FIN.mes !== mes){ const d = Object.assign({}, FIN, {mes, movs: FIN.movs.filter(m => m.mes === mes)}); setTimeout(() => { FIN = d; fMes = mes; pintarFinanzas(); pane.querySelectorAll('input, .pn-ntgo').forEach(x => x.disabled = true); }, 2500); } return; } // vista previa: simula la espera
    let listo = false;
    const v0 = fVer; // Isidora (19-12): si se anota algo mientras esto carga, lo que llega viene sin lo anotado: no pisar la pantalla
    if(!mes) rapidaPrimero('finanzas', 'finanzas', () => listo, d => { if(escribiendo(pane) || fVer !== v0) return; FIN = conPendientes(d); fMes = d.mes; pintarFinanzas(); }, () => !!pane.querySelector('.pn-skc'));
    try{ let d = await post(Object.assign({}, auth, {accion:'finanzas', mes: mes || fMes}), 45000); listo = true; if(fBorrando || (fVer !== v0 && !mes)) return; d = conPendientes(d); const igual = FIN && JSON.stringify(FIN) === JSON.stringify(d); FIN = d; fMes = FIN.mes; if(!igual && !escribiendo(pane)) pintarFinanzas(); cacheGuardar('finanzas', d); if(d && d.mes) cacheGuardar('finanzas@' + d.mes, d); }
    catch(x){ falloCarga(pane, 'las finanzas', () => cargarFinanzas(mes), x); }
  }
  let fBorrados = [], fBorrando = 0, fVer = 0, fRepetido = '';
  const mesHoy = () => { const [y, m] = hoyChile().split('-'); return ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][+m - 1] + ' ' + y; };
  // Lo anotado que aún va camino a la planilla se muestra igual, aunque llegue una lectura que todavía no lo tiene.
  function conPendientes(d){
    if(!d || !Array.isArray(d.movs)) return d;
    const pen = colaLeer().map(it => it.body).filter(b => b.accion === 'movimiento' && !b.borrar && !b.fijo && b.monto && b.mes === d.mes)
      .filter(b => !d.movs.some(m => m.detalle === b.detalle && +m.monto === +b.monto && m.area === b.area && m.fecha === hoyChile()));
    if(!pen.length) return d;
    return Object.assign({}, d, {movs: pen.map(b => ({fecha: hoyChile(), tipo: b.tipo === 'ingreso' ? 'Ingreso' : 'Gasto', area: b.area, detalle: b.detalle, monto: +b.monto, mes: d.mes, corr: b.corresponde || '', enviando: true})).concat(d.movs)});
  }
  // Anota un gasto o ingreso al tiro: se suma en pantalla y la planilla se escribe por detrás.
  function anotarFondo(b){
    // Isidora (19-12): se anota siempre en el mes de hoy, aunque estés mirando otro mes (antes quedaba en ese mes y no se veía).
    const hoyMes = mesHoy(), body = Object.assign({}, auth, {accion:'movimiento', mes: hoyMes}, b), antes = FIN ? JSON.stringify(FIN) : null;
    fVer++;
    if(FIN && FIN.mes !== hoyMes){ fMes = hoyMes; cargarFinanzas(hoyMes); }
    else if(FIN){
      const ing = b.tipo === 'ingreso', monto = +b.monto || 0;
      const mov = {fecha: hoyChile(), tipo: ing ? 'Ingreso' : 'Gasto', area: b.area, detalle: b.detalle, monto, mes: FIN.mes, corr: b.corresponde || '', enviando: true};
      if(Array.isArray(FIN.movs)) FIN.movs = [mov].concat(FIN.movs);
      if(!b.corresponde){ // sumar al tiro en los totales del mes (si corresponde a otro mes, lo calcula la planilla)
        if(ing) FIN.ingresos = (FIN.ingresos || 0) + monto; else FIN.gastos = (FIN.gastos || 0) + monto;
        FIN.balance = (FIN.ingresos || 0) - (FIN.gastos || 0);
        const ar = (FIN.areas || []).find(x => x.area === b.area); if(ar){ if(ing) ar.ingresos += monto; else ar.gastos += monto; }
      }
      if(app && app.querySelector("[data-pane='finanzas']")) try{ pintarFinanzas(); }catch(_){}
    }
    return new Promise((res, rej) => enFondo(body, 'el ' + (b.tipo === 'ingreso' ? 'ingreso' : 'gasto'), d => { fVer++; if(fBorrando){ res(d); return; } FIN = conPendientes(d); fMes = d.mes; cacheGuardar('finanzas', d); if(app && app.querySelector("[data-pane='finanzas']") && !escribiendo(app.querySelector("[data-pane='finanzas']"))) pintarFinanzas(); res(d); }, e => { if(antes && FIN && FIN.movs && FIN.movs.some(x => x.enviando)) FIN = JSON.parse(antes); if(app && app.querySelector("[data-pane='finanzas']")) try{ pintarFinanzas(); }catch(_){} rej(new Error(e)); }));
  }

  // ---------- Ventas de la máquina Tuu (recepción) ----------
  // Se leen solas desde Cloudflare (/api/reservas). Las que llegan sin producto quedan "Por revisar": un toque y quedan ordenadas.
  const TUU = {}, TUU_CAT = {clase:'Clase', renta:'Renta', producto:'Producto (Surf Shop)', academia:'Academia (Verano, Anual, Adultos)', anulada:'Anulada'};
  const mesIso = m => { const p = String(m || '').split(' '), i = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'].indexOf(p[0]); return i < 0 ? '' : p[1] + '-' + String(i + 1).padStart(2, '0'); };
  async function postTuu(body){
    const r = await fetch('/api/reservas', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(Object.assign({}, auth, body))});
    const d = await r.json(); if(!d.ok) throw new Error(d.error || 'No se pudo'); return d;
  }
  async function cargarTuu(mes, forzar){
    const k = mesIso(mes); if(!k) return;
    if(TUU[k] && !forzar && Date.now() - TUU[k].t < 60000) return;
    try{ const d = await postTuu({accion:'tuu-mes', mes:k, forzar: !!forzar}); TUU[k] = {t: Date.now(), d}; }
    catch(x){ TUU[k] = {t: Date.now(), error: x.message}; }
    pintarTuu(mes);
  }
  function pintarTuu(mes){ const el = app && app.querySelector('#pn-tuu'); if(el) { el.innerHTML = tuuHtml(mes); enlazarTuu(el, mes); } }
  // Grupos de hasta 4 elementos de l que suman m (el más corto primero).
  function tuuSuma(l, m){
    const n = Math.min(l.length, 12);
    for(let k = 1; k <= 4; k++){ const ir = (desde, quedan, suma, sel) => { if(!quedan) return suma === m ? sel : null; for(let i = desde; i < n; i++){ const r = ir(i + 1, quedan - 1, suma + l[i].monto, sel.concat(i)); if(r) return r; } return null; }; const r = ir(0, k, 0, []); if(r) return r; }
    return null;
  }
  // Junta cada venta de la máquina con lo anotado con POS que suma lo mismo. Devuelve lo que calza y lo que queda suelto.
  function tuuParejas(maq, ano){
    let a = ano.slice(); const juntas = [], sueltas = [];
    maq.slice().sort((p, q) => q.monto - p.monto).forEach(v => { const r = tuuSuma(a, v.monto); if(r){ juntas.push({v, a: r.map(i => a[i])}); a = a.filter((_, i) => !r.includes(i)); } else sueltas.push(v); });
    return {juntas, maquina: sueltas.sort((p, q) => String(p.hora).localeCompare(String(q.hora))), anotado: a};
  }
  // Día con POS anotado de más (dt < 0): ¿algo de lo anotado que se puede mover explica la falta de otro día (dt > 0)?
  function tuuMoverSug(x, malos){
    if(!(x.dt < 0)) return null;
    const suelto = tuuParejas(x.maquina || [], x.anotado || []).anotado.filter(i => i.tipo);
    for(const y of malos){ if(y === x || !(y.dt > 0)) continue; const r = tuuSuma(suelto, Math.min(-x.dt, y.dt)); if(r) return {de: x.fecha, a: y.fecha, items: r.map(i => suelto[i])}; }
    return null;
  }
  function tuuHtml(mes){
    const x = TUU[mesIso(mes)]; if(!x || x.error || !x.d) return '';
    const d = x.d, pr = d.porRevisar || [];
    // Isidora (23-11): "está todo muy confuso". Una sola tarjeta: si todo está bien, solo "✓ Todo cuadra".
    // Si algo falta, un renglón por problema, en simple, con lo que hay que hacer y su botón.
    const c = d.cuadre || {porRevisar: 0, claseSinPanel: [], sinTuu: []};
    const fila = (monto, cuando, que, botones, extra) => `<div class='pn-tuuv'><div class='pn-tuuh'><b>${clp(monto)}</b><small>${esc(cuando)}</small></div><p class='pn-tuuq'>${que}</p>${extra || ''}${botones ? `<div class='pn-tuub'>${botones}</div>` : ''}</div>`;
    const agenda = `<a class='pn-gbtn' href='/agenda/'>Anotar clase</a>`;
    const filas = [
      ...pr.map(v => fila(v.monto, corta(v.fecha) + ' · ' + v.hora, '¿Qué fue esta venta?', Object.keys(TUU_CAT).filter(k => k !== 'anulada').map(k => `<button class='pn-gbtn' data-tuu='${esc(v.id)}' data-cat='${k}'>${TUU_CAT[k].split(' (')[0]}</button>`).join('') + `<button class='pn-gbtn' data-tuu='${esc(v.id)}' data-cat='anulada'>Anulada</button>`)),
      ...(c.claseSinPanel || []).map(v => fila(v.monto, corta(v.fecha) + ' · ' + v.hora, 'Se cobró una clase que no está en el Panel. Anótala con pago POS.', agenda + (v.producto ? '' : `<button class='pn-gbtn' data-tuu='${esc(v.id)}' data-cat=''>No era clase</button>`))),
      ...(c.sinTuu || []).map(v => fila(v.monto, corta(v.fecha) + ' · ' + v.hora + ' · ' + v.nombre, 'Clase con pago POS que no aparece en la máquina. ¿Se cobró? Si pagó de otra forma, cámbiala en la clase.', agenda.replace('Anotar clase', 'Ver clase'))),
      // Isidora (23-11): desde el 24-11 todo se anota en el Panel al cobrar. Solo se compara el total con tarjeta de cada día y el cierre de caja.
      // Isidora (26-11): cada día que no cuadra se resuelve aquí mismo: ver qué hubo, unirlo con el otro día (misma venta) o darlo por revisado con una nota.
      ...((d.control && d.control.malos) || []).map(x => { const dt = x.dt, ci = x.cierre, de = x.de, malos = d.control.malos;
        const que = [dt > 0 ? `Se pasaron ${clp(dt)} por la máquina que no están anotados en el Panel.` : dt < 0 ? `Hay ${clp(-dt)} anotados con POS que no aparecen en la máquina. ¿Se cobraron?` : '', de ? (de > 0 ? `En la caja sobraron ${clp(de)} en efectivo.` : `En la caja faltaron ${clp(-de)} en efectivo.`) : '', ci && ci.nota ? 'Nota: ' + esc(ci.nota) : ''].filter(Boolean).join(' ');
        // Isidora (30-11): "es obvio que Marco Guida pagó 45.000". Cada venta de la máquina se junta sola con lo anotado que suma lo mismo
        // (una pasada puede ser varias cosas). Lo que queda sin pareja es lo que hay que mirar.
        const pj = tuuParejas(x.maquina || [], x.anotado || []);
        // Lo anotado este día que en verdad se pagó otro día (ej: renta 'Falta pagar' del 28/11 pagada el 30/11 junto con otra).
        const dest = malos.concat(d.control.revisados || []), mov = tuuMoverSug(x, dest), movAqui = malos.map(y => y !== x && tuuMoverSug(y, dest)).find(m => m && m.a === x.fecha);
        const sug = mov || movAqui, its = sug ? sug.items.map(i => esc(i.que) + ' (' + clp(i.monto) + ')').join(' + ') : '';
        const sugH = sug ? `<span class='pn-tuusug'>${mov ? `Parece que ${its}, anotado el ${corta(x.fecha)}, se pagó el <b>${corta(sug.a)}</b>.` : `Parece que es ${its}, anotado el ${corta(sug.de)}, que se pagó este día.`}</span>` : '';
        const par = !sug && dt && !de && malos.find(y => y !== x && y.dt === -dt && !y.de);
        const fl = i => `<div><span>${esc((i.hora ? i.hora + ' · ' : '') + i.que)}</span><b>${clp(i.monto)}</b></div>`;
        const otros = dt < 0 ? dest.filter(y => y !== x && y.dt > 0).slice(0, 3) : [];
        const fa = i => `<div><span>${esc(i.que)}${i.tipo && otros.length ? otros.map(y => ` <button class='pn-tuumv' data-tuumv='${esc(JSON.stringify([{tipo: i.tipo, id: i.id, i: i.i}]))}' data-a='${y.fecha}'>Se pagó el ${corta(y.fecha)}</button>`).join('') : ''}</span><b>${clp(i.monto)}</b></div>`;
        const ver = dt ? `<details class='pn-tuudet'${sug ? '' : ' open'}><summary>Ver qué hubo ese día</summary>
          ${pj.juntas.length ? `<div class='pn-tuud pn-tuuok2'><small>✓ Calzan</small>${pj.juntas.map(j => `<div><span>${esc(j.v.hora)} · máquina ${clp(j.v.monto)} = ${j.a.map(i => esc(i.que)).join(' + ')}</span><b>✓</b></div>`).join('')}</div>` : ''}
          ${pj.maquina.length ? `<div class='pn-tuud'><small>En la máquina, sin anotar en el Panel</small>${pj.maquina.map(fl).join('')}</div>` : ''}
          ${pj.anotado.length ? `<div class='pn-tuud'><small>Anotado con POS, sin venta en la máquina este día</small>${pj.anotado.map(fa).join('')}</div>` : ''}</details>` : '';
        return fila(Math.abs(dt) + Math.abs(de), corta(x.fecha) + (ci ? ' · cerró ' + ci.por : ' · sin cierre'), que + sugH,
          (sug ? `<button class='pn-gbtn on' data-tuumv='${esc(JSON.stringify(sug.items.map(i => ({tipo: i.tipo, id: i.id, i: i.i}))))}' data-a='${sug.a}'>Sí, se pagó el ${corta(sug.a)}</button>` : '') +
          (par ? `<button class='pn-gbtn' data-tuuunir='${x.fecha}' data-con='${par.fecha}'>Es lo mismo que el ${corta(par.fecha)}</button>` : '') + `<button class='pn-gbtn' data-tuurev='${x.fecha}'>Ya lo revisé</button>`, ver); })
    ];
    const rev = (d.control && d.control.revisados) || [];
    const revH = rev.length ? `<details class='pn-tuurevs'><summary>Revisadas (${rev.length})</summary>${rev.map(x => `<div class='pn-tuul'><div><span><b>${esc(corta(x.fecha))}</b> · ${clp(Math.abs(x.dt) + Math.abs(x.de))}${x.revisado.nota ? ' · ' + esc(x.revisado.nota) : ''}<br><small>${esc(x.revisado.por)}</small></span><button class='pn-gbtn' data-tuuabrir='${x.fecha}'>Abrir</button></div></div>`).join('')}</details>` : '';
    // Boletas exentas de los pagos con Webpay (Isidora 24-11: desde el 1-12 se emiten solas en SimpleFactura)
    const bl = d.boletas, malas = bl ? bl.lista.filter(b => b.estado !== 'emitida') : [];
    const bh = bl && bl.lista.length ? `<div class='pn-card pn-tuuc'><h3>Boletas exentas (Webpay)<span class='pn-count ${malas.length ? 'pn-tuuwarn' : 'pn-tuuok'}'>${malas.length ? malas.length + ' sin emitir' : '✓ ' + bl.emitidas + ' emitidas · ' + clp(bl.total)}</span></h3>
      ${bl.lista.map(b => `<div class='pn-row'><div><b>${b.folio ? 'N° ' + b.folio : 'Sin emitir'} · ${clp(b.monto)}</b><small>${esc(corta(b.fecha))} · ${esc(b.detalle)}${b.estado !== 'emitida' ? ' · se reintenta sola' : ''}</small></div>${b.link ? `<a class='pn-gbtn' href='${esc(b.link)}' target='_blank' rel='noopener'>Ver</a>` : ''}</div>`).join('')}</div>` : '';
    return bh + `<div class='pn-card pn-tuuc'><h3>Ventas de la máquina Tuu<span class='pn-count ${filas.length ? 'pn-tuuwarn' : 'pn-tuuok'}'>${filas.length ? filas.length + ' por resolver' : '✓ Todo cuadra'}</span></h3>${filas.join('')}${revH}</div>`;
  }
  function enlazarTuu(el, mes){
    el.querySelectorAll('[data-tuu]').forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = '…';
      try{ const d = await postTuu({accion:'tuu-asignar', id: b.dataset.tuu, categoria: b.dataset.cat}); TUU[mesIso(mes)] = {t: Date.now(), d}; pintarTuu(mes); cargarFinanzas(mes); }
      catch(x){ alert(x.message); pintarTuu(mes); }
    });
    const revisar = async (b, body) => {
      b.disabled = true; b.textContent = '…';
      try{ const d = await postTuu(Object.assign({accion:'tuu-revisar'}, body)); TUU[mesIso(mes)] = {t: Date.now(), d}; pintarTuu(mes); }
      catch(x){ alert(x.message); pintarTuu(mes); }
    };
    el.querySelectorAll('[data-tuumv]').forEach(b => b.onclick = async e => {
      e.preventDefault(); b.disabled = true; b.textContent = '…';
      try{ let d; for(const it of JSON.parse(b.dataset.tuumv)) d = await postTuu(Object.assign({accion:'tuu-mover', fecha: b.dataset.a, mes: mesIso(mes)}, it)); TUU[mesIso(mes)] = {t: Date.now(), d}; pintarTuu(mes); cargarFinanzas(mes); }
      catch(x){ alert(x.message); pintarTuu(mes); }
    });
    el.querySelectorAll('[data-tuuunir]').forEach(b => b.onclick = () => revisar(b, {fecha: b.dataset.tuuunir, con: b.dataset.con, op:'revisar'}));
    el.querySelectorAll('[data-tuuabrir]').forEach(b => b.onclick = () => revisar(b, {fecha: b.dataset.tuuabrir, op:'abrir'}));
    el.querySelectorAll('[data-tuurev]').forEach(b => b.onclick = () => {
      const caja = b.closest('.pn-tuub'), f = b.dataset.tuurev;
      caja.outerHTML = `<div class='pn-tuurevf'><input placeholder='¿Qué pasó? ej: se cobró en efectivo' maxlength='300'><div class='pn-tuub'><button class='pn-gbtn' data-tuuno>Volver</button><button class='pn-gbtn on' data-tuuok='${f}'>Listo, revisado</button></div></div>`;
      const fm = el.querySelector(`[data-tuuok='${f}']`).closest('.pn-tuurevf'), inp = fm.querySelector('input'); inp.focus();
      fm.querySelector('[data-tuuno]').onclick = () => pintarTuu(mes);
      fm.querySelector('[data-tuuok]').onclick = e => revisar(e.currentTarget, {fecha: f, nota: inp.value, op:'revisar'});
    });
    const ya = el.querySelector('[data-tuuya]'); if(ya) ya.onclick = () => { ya.textContent = 'Actualizando…'; cargarTuu(mes, true); };
  }
  // Isidora (17-12): un gasto grande pagado no es gasto del mes: sale de la plata general de Storm. La ganancia del mes va sin él,
  // y aparte se ven los gastos grandes pagados ese mes y cómo queda con ellos. (Programa Anual v60 lo manda separado;
  // si la planilla todavía manda el de antes, aquí se saca de Casa Storm.)
  const esGrandeMov = m => m && m.area === 'Casa' && !/^ingreso/i.test(m.tipo) && /\(crecimiento\)\s*$/i.test(String(m.detalle));
  const sinCrec = t => String(t).replace(/\s*\(crecimiento\)\s*$/i, '');
  function finGrandes(f){
    if(f.grandes && f.grandes.items) return f;
    const items = []; (f.areas || []).filter(a => a.area === 'Casa').forEach(a => (a.lineas && a.lineas.gastos || []).forEach(l => {
      if(!l.items) return; const gr = l.items.filter(y => /\(crecimiento\)\s*$/i.test(String(y.detalle))); if(!gr.length) return;
      const t = gr.reduce((s, y) => s + y.monto, 0); l.items = l.items.filter(y => !gr.includes(y)); l.monto -= t; a.gastos -= t; f.gastos -= t;
      gr.forEach(y => items.push({detalle: sinCrec(y.detalle), monto: y.monto})); }));
    (f.areas || []).forEach(a => { if(a.lineas) a.lineas.gastos = a.lineas.gastos.filter(l => l.monto || !l.items); });
    const total = items.reduce((s, y) => s + y.monto, 0);
    f.balance = (f.ingresos || 0) - (f.gastos || 0); f.grandes = {total, items}; f.conGrandes = f.balance - total;
    return f;
  }
  function pintarFinanzas(){
    const pane = app.querySelector("[data-pane='finanzas']"); if(!pane || !FIN) return;
    finGrandes(FIN); FIN.conGrandes = FIN.balance - FIN.grandes.total;
    const f = FIN, max = Math.max(1, ...f.areas.map(a => Math.max(a.ingresos, a.gastos)));
    let h = `<div class='pn-card pn-fadd'><h3>Anotar</h3>
      <div class='pn-fsw'><button data-ftipo='gasto' class='${fTipo==='gasto'?'on':''}'>Gasto</button><button data-ftipo='ingreso' class='${fTipo==='ingreso'?'on':''}'>Ingreso</button></div>
      <input inputmode='numeric' placeholder='Monto, ej: 3500' id='pn-fmonto'>
      <input placeholder='${fTipo==='gasto'?'¿En qué fue? ej: hielo, parafina, bencina':'¿De qué? ej: clase particular, arriendo tabla'}' id='pn-fdet'>
      <div class='pn-gm'>${AREAS.map(a => `<button class='pn-gbtn${a===fArea?' on':''}' data-farea='${a}'>${AREA_TXT[a]||a}</button>`).join('')}</div>
      ${fArea==='Verano' ? `<p class='pn-sub' style='margin:10px 0 4px'>¿A qué corresponde?</p><div class='pn-fsw'>${['enero','febrero','ambos'].map(c => `<button data-fcorr='${c}' class='${fCorr===c?'on':''}'>${c==='ambos'?'Enero y febrero':cap(c)+' '+anioVer}</button>`).join('')}</div>` : ''}
      ${fArea==='Casa' && fTipo==='gasto' ? `<div class='pn-gpre' style='margin-top:10px'>${['IVA','Mantención oficina','Crecimiento','Marketing'].map(x => `<button data-fqk='${x}'>${x}</button>`).join('')}</div>` : ''}
      ${['Anual','Adultos'].includes(fArea) && fTipo==='gasto' ? `<div class='pn-gpre' style='margin-top:10px'><button data-fqk='Ayudante'>Ayudante</button></div><p class='pn-sub' style='margin:6px 2px 0'>Escribe su nombre y la clase, ej: Ayudante: Ale · clase Jacqueline 22-11.</p>` : ''}
      ${fArea==='Verano' && fTipo==='gasto' ? `<div class='pn-gpre' style='margin-top:10px'>${['Premios','Materiales Kids','Equipamiento','Salas para actividades','Comida'].map(x => `<button data-fqk='${x}'>${x}</button>`).join('')}</div>` : ''}
      <div class='pn-acts'><span id='pn-fmsg'></span><button class='pn-ntgo' id='pn-fgo'>Anotar ${fTipo}</button></div>
    </div>
    <div class='pn-gm'>${f.meses.map(m => `<button class='pn-gbtn${m===f.mes?' on':''}' data-fmes='${esc(m)}'>${esc(mesCorto(m))}</button>`).join('')}</div>
    <div class='pn-stats'>
      <div class='pn-stat'><small>Ingresos ${esc(mesCorto(f.mes))}</small><b>${clp(f.ingresos)}</b></div>
      <div class='pn-stat'><small>Gastos ${esc(mesCorto(f.mes))}</small><b>${clp(f.gastos)}</b></div>
      <div class='pn-stat pn-stat--main${f.balance<0?' pn-fneg':''}'><small>Ganancia del mes</small><b>${f.balance<0?'−':''}${clp(Math.abs(f.balance))}</b><em>${f.grandes.total ? 'sin gastos grandes' : 'ingresos − gastos'}</em></div>
    </div>
    ${f.grandes.total ? `<p class='pn-sub pn-fgr'>Aparte: gastos grandes pagados este mes −${clp(f.grandes.total)} (${f.grandes.items.map(x => esc(sinCrec(x.detalle))).join(', ')}). No se restan de la ganancia del mes: salen de la plata de Storm y se ven en Mi año.</p>` : ''}
    ${(() => {
      const L = x => { const k = x.vsec && x.items && x.items.length ? x.vsec : '', ab = k && VER_ABIERTAS.has(k);
        return `<div${k ? ` class='pn-vsec${ab?' on':''}' data-vsec='${esc(k)}' role='button' tabindex='0' aria-expanded='${ab}'` : ''}><span>${k ? `<i class='pn-vflecha'>›</i>` : ''}${esc(String(x.detalle).replace(/(\d+,\d)\d+%/, '$1%'))}</span><b>${x.txt ? esc(x.txt) : (x.neg?'−':'')+clp(x.monto)}</b></div>` + ((!k || ab) && x.items && x.items.length ? x.items.map(y => `<div class='pn-fsub2'><span>${esc(y.detalle)}</span><b>−${clp(y.monto)}</b>${y.fila ? `<button data-vdel='${y.fila}' aria-label='Borrar'>×</button>` : ''}</div>`).join('') : ''); };
      const sec = (tit, total, lineas, neg) => `<div class='pn-fsec'><div class='pn-fsh'><b>${tit}</b><b class='${neg?'':'pn-fin'}'>${neg && total?'−':''}${clp(total)}</b></div>${lineas.map(x => L(Object.assign({neg}, x))).join('')}</div>`;
      const tot = (t, tit) => `<div class='pn-ftot${t<0?' neg':''}'><b>${tit||'Total'}</b><b>${t<0?'−':''}${clp(Math.abs(t))}</b></div>`;
      const card = a => { const t = a.ingresos - a.gastos, Ls = a.lineas || {ingresos: [], gastos: []};
        let h = `<div class='pn-card pn-fres'>` + abreH('a:' + a.area, esc(AREA_TXT[a.area]||a.area), (t<0?'−':'') + clp(Math.abs(t)), t<0);
        if (!AREA_ABIERTAS.has('a:' + a.area)) return h + `</div>`;
        if (a.area !== 'Casa') h += sec('Ingresos', a.ingresos, Ls.ingresos);
        if (a.gastos || a.area === 'Casa' || a.area === 'Escuela') h += sec('Gastos', a.gastos, Ls.gastos, true);
        h += tot(t, a.area === 'Casa' ? 'Total gastos' : 'Total');
        if (a.area === 'Surfshop' && a.inversion != null) { const queda = a.inversion - t; h += `<div class='pn-fsec'><div><span>Inversión acumulada (meses anteriores)</span><b>−${clp(a.inversion)}</b></div><div class='pn-fsh'><b>Queda por recuperar</b><b>${queda>0?'−':''}${clp(Math.abs(queda))}</b></div></div>`; }
        return h + `</div>`; };
      const verano = () => { const v = f.verano; if(!v) return ''; VERANO_FIN = v;
        const mesH = m => { const d = m.detalle || {}, arr = d.arriendos || 0, ing = [{detalle:'Inscripciones', monto:m.ingresos - arr}, {detalle:'Arriendos', monto:arr}].filter(x=>x.monto), gas = veranoSecciones(m).map(x => ({detalle:x.sec, monto:x.monto, txt: x.aun ? 'aún no' : '', items:x.items, vsec: m.mes + '|' + x.sec}));
          return `<h4 class='pn-fmesv'>${esc(cap(m.mes))}${m.ninos?` <small>${m.ninos} niños</small>`:''}</h4>` + sec('Ingresos', m.ingresos, ing) + sec('Gastos', m.gastos, gas, true) + tot(m.deja, 'Total ' + esc(cap(m.mes).split(' ')[0].toLowerCase())); };
        const hv = abreH('a:Verano', 'Academia de Verano ' + esc(String(v.anio)), (v.deja<0?'−':'') + clp(Math.abs(v.deja)), v.deja<0);
        if (!AREA_ABIERTAS.has('a:Verano')) return `<div class='pn-card pn-fres'>${hv}</div>`;
        return `<div class='pn-card pn-fres'>${hv}${v.meses.map(mesH).join('')}${tot(v.deja, 'Total temporada')}<span class='pn-vver pn-vdet' role='button' tabindex='0' data-verdet>Ver detalle</span></div>`; };
      const orden = ['Escuela','Rentas','Anual','Verano','Adultos','Surfshop','Casa','Revisar'];
      return orden.map(k => k === 'Verano' ? verano() : (f.areas.find(a => a.area === k) ? card(f.areas.find(a => a.area === k)) : '')).join('');
    })()}
    <h2 class='pn-fh2'>Gastos que vas sumando</h2>
    ${(() => { const fila = m => `<div><span>${esc(m.detalle)}${m.corr && m.corr!==m.mes ? ' · '+esc(cap(m.corr)) : ''} · ${esc(corta(m.fecha))}</span><b class='${/^ingreso/i.test(m.tipo)?'pn-fin':''}'>${/^ingreso/i.test(m.tipo)?'+':'−'}${clp(m.monto)}</b>${m.enviando ? `<i class='pn-spin' title='Guardando'></i>` : m.fila ? `<button data-fdel='${m.fila}' aria-label='Borrar'>×</button>` : ''}</div>`;
      const grupo = (titulo, lista, vacio) => { const g = lista.reduce((t,m)=>t+(/^ingreso/i.test(m.tipo)?0:m.monto),0), i = lista.reduce((t,m)=>t+(/^ingreso/i.test(m.tipo)?m.monto:0),0); const k = 'g:' + titulo; return `<div class='pn-card'>${abreH(k, titulo, g||!i ? '−' + clp(g) : '+'+clp(i))}${!AREA_ABIERTAS.has(k) ? '' : lista.length ? `<div class='pn-gmov'>${lista.map(fila).join('')}</div>` : `<p class='pn-empty'>${vacio}</p>`}</div>`; };
      const casa = f.movs.filter(m => m.area === 'Casa' && !esGrandeMov(m)), ver = f.movs.filter(m => m.area === 'Verano'), otros = f.movs.filter(m => m.area !== 'Casa' && m.area !== 'Verano');
      return grupo('Casa Storm', casa, 'Aún no sumas gastos de Casa Storm este mes.') + `<div class='pn-card pn-ffij'>${abreH('fijos', 'Gastos fijos', f.fijos.filter(x=>x.pagado).length + ' de ' + f.fijos.length + ' pagados')}
      ${!AREA_ABIERTAS.has('fijos') ? '' : f.fijos.map(x => `<button class='pn-fij${x.pagado?' on':''}' data-fij='${esc(x.detalle)}'><i>${x.pagado?'✓':''}</i><span><b>${esc(x.detalle)}</b><small>${x.pagado?'Pagado el '+esc(corta(x.pagado)):'Por pagar'}</small></span><em>${clp(x.monto)}</em></button>`).join('') + `
      <p class='pn-sub' style='margin-top:8px'>Tócalo cuando lo pagues. Quedan por pagar ${clp(f.fijos.filter(x=>!x.pagado).reduce((t,x)=>t+x.monto,0))}. Los montos se cambian en la pestaña Fijos de la planilla.</p>`}</div>`
        + grupo('Academia de Verano', ver, 'Aún no sumas gastos del Verano este mes.') + [...new Set(otros.map(m => m.area))].map(ar => grupo(esc(AREA_TXT[ar]||ar), otros.filter(m => m.area === ar), '')).join(''); })()}
    ${f.planilla ? `<p class='pn-note'><a class='pn-link' href='${esc(f.planilla)}' target='_blank' rel='noopener'>Abrir la planilla Finanzas Storm</a></p>` : ''}`;
    pane.innerHTML = h;
    // Isidora (30-11): sin la tarjeta "Ventas de la máquina Tuu" en Plata (no se actualiza al tiro y molesta). Tuu sigue leyéndose para la comisión.
    pane.querySelectorAll('[data-ftipo]').forEach(b => b.onclick = () => { fTipo = b.dataset.ftipo; pintarFinanzas(); });
    pane.querySelectorAll('[data-farea]').forEach(b => b.onclick = () => { const m = pane.querySelector('#pn-fmonto').value, d = pane.querySelector('#pn-fdet').value; fArea = b.dataset.farea; pintarFinanzas(); pane.querySelector('#pn-fmonto').value = m; pane.querySelector('#pn-fdet').value = d; });
    pane.querySelectorAll('[data-fcorr]').forEach(b => b.onclick = () => { const m = pane.querySelector('#pn-fmonto').value, d = pane.querySelector('#pn-fdet').value; fCorr = b.dataset.fcorr; pintarFinanzas(); pane.querySelector('#pn-fmonto').value = m; pane.querySelector('#pn-fdet').value = d; });
    pane.querySelectorAll('[data-fqk]').forEach(b => b.onclick = () => { const i = pane.querySelector('#pn-fdet'); i.value = b.dataset.fqk + (i.value && !i.value.startsWith(b.dataset.fqk) ? ': ' + i.value : ''); i.focus(); });
    pane.querySelectorAll('[data-fmes]').forEach(b => b.onclick = () => cargarFinanzas(b.dataset.fmes));
    pane.querySelector('#pn-fgo').onclick = async e => {
      const b = e.currentTarget, monto = +String(pane.querySelector('#pn-fmonto').value).replace(/\D/g, ''), detalle = pane.querySelector('#pn-fdet').value.trim();
      if(!monto) return pane.querySelector('#pn-fmonto').focus();
      if(!detalle) return pane.querySelector('#pn-fdet').focus();
      // Isidora (19-12): avisar si ya anotaste lo mismo (mismo monto y área, o mismo detalle) este mes. Un segundo toque lo anota igual.
      const msg0 = pane.querySelector('#pn-fmsg'), llave = fArea + '|' + monto + '|' + detalle.toLowerCase();
      const igual = FIN && FIN.mes === mesHoy() && (FIN.movs || []).find(m => (+m.monto === monto && m.area === fArea) || String(m.detalle || '').trim().toLowerCase() === detalle.toLowerCase());
      if(igual && fRepetido !== llave){ fRepetido = llave; if(msg0) msg0.textContent = `Ya anotaste "${igual.detalle}" por ${clp(+igual.monto)} el ${corta(igual.fecha)}. Toca Anotar otra vez si es otro gasto.`; return; }
      fRepetido = '';
      anotarFondo({tipo: fTipo, area: fArea, detalle, monto, corresponde: fArea==='Verano' ? (fCorr==='ambos' ? 'verano '+anioVer : fCorr+' '+anioVer) : ''});
      pane.querySelector('#pn-fmonto').value = ''; pane.querySelector('#pn-fdet').value = '';
      const m = pane.querySelector('#pn-fmsg'); if(m) m.textContent = 'Anotado ✓';
    };
    pane.querySelectorAll('[data-fij]').forEach(b => b.onclick = () => {
      const x = (FIN.fijos || []).find(y => y.detalle === b.dataset.fij); if(!x) return;
      x.pagado = x.pagado ? '' : new Date().toISOString().slice(0, 10); pintarFinanzas(); // al tiro
      enFondo(Object.assign({}, auth, {accion:'movimiento', mes: fMes, fijo: b.dataset.fij}), 'el gasto fijo', d => { if(fBorrando || colaLeer().some(it => it.body.fijo)) return; /* si tocó varios seguidos, espera el último */ FIN = d; cacheGuardar('finanzas', d); pintarFinanzas(); }, () => { x.pagado = x.pagado ? '' : 'antes'; pintarFinanzas(); });
    });
    pane.querySelectorAll('[data-fdel]').forEach(b => b.onclick = async () => {
      if(!b.dataset.ok){ b.dataset.ok = 1; b.textContent = '¿Borrar?'; b.classList.add('ask'); return; }
      // Al tiro en pantalla; la planilla borra por detrás, en orden. Mientras haya borrados en camino, las filas
      // de la pantalla son las de antes: se corrige cada número por los borrados anteriores (las filas de abajo suben).
      const fila = +b.dataset.fdel, i = (FIN.movs || []).findIndex(m => m.fila === fila); if(i < 0) return;
      const m = FIN.movs[i], ing = /^ingreso/i.test(m.tipo);
      FIN.movs.splice(i, 1);
      if(!m.corr || m.corr === FIN.mes){
        if(ing) FIN.ingresos -= m.monto; else FIN.gastos -= m.monto;
        FIN.balance = (FIN.ingresos || 0) - (FIN.gastos || 0);
        const ar = (FIN.areas || []).find(x => x.area === m.area); if(ar){ if(ing) ar.ingresos -= m.monto; else ar.gastos -= m.monto; }
      }
      pintarFinanzas();
      const real = fila - fBorrados.filter(x => x < fila).length; fBorrados.push(fila);
      enFondo(Object.assign({}, auth, {accion:'movimiento', mes: fMes, borrar: true, fila: real}), 'el borrado de ' + m.detalle,
        d => { if(--fBorrando > 0) return; fBorrados = []; if(pendientes()) return; FIN = d; cacheGuardar('finanzas', d); if(!escribiendo(pane)) pintarFinanzas(); },
        () => { fBorrando = 0; fBorrados = []; cargarFinanzas(); });
      fBorrando++;
    });
    pane.querySelectorAll('[data-areaab]').forEach(b => b.onclick = () => { const k = b.dataset.areaab; AREA_ABIERTAS.has(k) ? AREA_ABIERTAS.delete(k) : AREA_ABIERTAS.add(k); pintarFinanzas(); });
    pane.querySelectorAll('[data-vsec]').forEach(b => b.onclick = e => { e.stopPropagation(); const k = b.dataset.vsec; VER_ABIERTAS.has(k) ? VER_ABIERTAS.delete(k) : VER_ABIERTAS.add(k); pintarFinanzas(); });
    // Isidora (12-12): borrar un gasto del Verano desde su tarjeta (igual que la × de Casa Storm: toca × y luego ¿Borrar?).
    pane.querySelectorAll('[data-vdel]').forEach(b => b.onclick = e => {
      e.stopPropagation();
      if(!b.dataset.ok){ b.dataset.ok = 1; b.textContent = '¿Borrar?'; b.classList.add('ask'); return; }
      const fila = +b.dataset.vdel, v = FIN.verano; if(!v) return;
      let quien = null;
      v.meses.forEach(m => { const g = (m.detalle && m.detalle.gastos) || [], i = g.findIndex(x => x.fila === fila); if(i < 0) return;
        quien = g[i]; g.splice(i, 1); m.gastosAnotados -= quien.monto; m.gastos -= quien.monto; m.deja += quien.monto; v.deja += quien.monto; });
      if(!quien) return;
      const k = (FIN.movs || []).findIndex(m => m.fila === fila); if(k >= 0) FIN.movs.splice(k, 1);
      pintarFinanzas();
      const real = fila - fBorrados.filter(x => x < fila).length; fBorrados.push(fila);
      enFondo(Object.assign({}, auth, {accion:'movimiento', mes: fMes, borrar: true, fila: real}), 'el borrado de ' + quien.detalle,
        d => { if(--fBorrando > 0) return; fBorrados = []; if(pendientes()) return; FIN = d; cacheGuardar('finanzas', d); if(!escribiendo(pane)) pintarFinanzas(); },
        () => { fBorrando = 0; fBorrados = []; cargarFinanzas(); });
      fBorrando++;
    });
  }
  // ---------- Mi año: saldo real de partida + balance de cada mes ----------
  let ANIO = null, CAJA = null, ADEL = null, anioEscrito = 0;
  // Isidora (13-12): "anoto y no se guarda". Sí se guardaba, pero una lectura más vieja de la planilla llegaba después y lo tapaba,
  // y si estaba escribiendo no se repintaba. Ahora lo que está en la cola del teléfono se pone siempre encima de lo que llega,
  // y una lectura que partió antes de la última escritura no pisa lo nuevo.
  const grKey = g => String(g.detalle).trim() + '|' + (+g.monto);
  function conCola(d){
    if(!d) return d;
    if((d.grandes || []).some(g => !g.fila)) d = Object.assign({}, d, {grandes: d.grandes.filter(g => g.fila)}); // sin los que ya estaban puestos encima
    const ops = colaLeer().filter(x => x.body && x.body.accion === 'anio' && x.body.grande).map(x => x.body);
    d = Object.assign({}, d); let L = (d.grandes || []).map(g => Object.assign({}, g));
    const pend = {};
    ops.forEach(o => {
      if(o.grande === 'nuevo'){ const k = grKey(o); pend[k] = pend[k] || {o, quiere: +o.antes || 0}; pend[k].quiere++; }
      else if(o.grande === 'borrar') L = L.filter(g => !(g.fila === +o.fila && grKey(g) === grKey(o)));
      else if(o.grande === 'pagar'){ const g = L.find(x => x.fila === +o.fila); if(g) g.pagado = o.pagado ? (g.pagado || hoyChile()) : ''; }
    });
    Object.keys(pend).forEach(k => { const {o, quiere} = pend[k]; let hay = L.filter(g => g.fila && grKey(g) === k).length;
      for(; hay < quiere; hay++) L.push({fila: 0, detalle: String(o.detalle).trim(), monto: +o.monto, mes: o.mes || '', pagado: ''}); });
    d.grandes = L; const antes = d.porPagar || 0;
    d.porPagar = L.filter(g => !g.pagado).reduce((t, g) => t + g.monto, 0);
    if(d.libre != null) d.libre -= d.porPagar - antes;
    return d;
  }
  async function cargarAnio(extra){
    const pane = app.querySelector("[data-pane='anio']"); if(!pane) return;
    if(!ANIO && !extra){ ANIO = conCola(cacheLeer('anio')); if(ANIO) pintarAnio(); }
    if(!ANIO) pane.innerHTML = `${SK(1)}${SK(1)}`;
    let listo = false; const inicio = Date.now();
    if(!extra) rapidaPrimero('anio', 'anio', () => listo || anioEscrito > inicio, d => { ANIO = conCola(d); pintarAnio(); });
    if(!extra) postTuu({accion:'caja'}).then(d => { CAJA = d.verano; ADEL = d.adelantos || []; if(ANIO && !escribiendo(pane)) pintarAnio(); }).catch(() => {});
    if(!extra) veranoCaja(pane);
    try{ const d = await post(Object.assign({}, auth, {accion:'anio'}, extra || {})); listo = true;
      if(anioEscrito > inicio) return; // ya llegó algo más nuevo (se anotó algo mientras esto cargaba)
      anioEscrito = Date.now(); cacheGuardar('anio', d); const n = conCola(d), igual = ANIO && JSON.stringify(ANIO) === JSON.stringify(n); ANIO = n; if(!igual) pintarAnio(); }
    catch(x){ falloCarga(pane, 'Mi año', () => cargarAnio(extra), x); }
  }
  // Plata del Verano (Isidora 30-11): está aparte de la cuenta de Storm (Mercado Pago de Isidora y efectivo). Solo para no olvidarla.
  let cajaEdit = false;
  // Cobrado por adelantado (Isidora 30-11): ya está en el banco, pero Finanzas lo suma el mes de la clase.
  // Anual del mes que viene (lo que ya pagaron) + clases particulares de meses que vienen + gift cards sin usar.
  function adelantos(){
    const L = [], pr = ULT && ULT.proximo;
    if(pr && pr.recaudado) L.push({que: 'Academia Anual ' + pr.mes.split(' ')[0], sub: pr.alumnos + (pr.alumnos === 1 ? ' alumno' : ' alumnos'), monto: pr.recaudado});
    const MES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
    (ADEL || []).forEach(g => L.push({que: g.nombre, sub: g.gift ? 'Gift card ' + g.gift + ' · sin usar · vale hasta el ' + corta(g.vence) : g.clases + (g.clases === 1 ? ' clase' : ' clases') + ' · ' + (g.desde === g.hasta ? corta(g.desde) : corta(g.desde) + ' al ' + corta(g.hasta)), monto: g.monto}));
    return {L, total: L.reduce((t, x) => t + x.monto, 0), listo: ADEL !== null};
  }
  // Plata del Verano (Isidora 4-12): se calcula sola desde la planilla del Verano, sin anotar nada a mano.
  // Lo que pagaron por las inscripciones (con arriendos), menos comisiones, menos los gastos del Verano (los mismos de Finanzas > Academia de Verano).
  let VCAJA = null;
  function veranoCaja(pane){
    const usar = v => { if(!v || !v.meses) return false; VCAJA = v; if(ANIO && !escribiendo(pane)) pintarAnio(); return true; };
    if(usar(FIN && FIN.verano) || usar((cacheLeer('finanzas') || {}).verano)){}
    post(Object.assign({}, auth, {accion:'finanzas'}), 45000).then(d => usar(d && d.verano)).catch(() => {});
  }
  function cajaH(){
    const v = VCAJA;
    if(!v) return `<div class='pn-card'><h3>Plata del Verano</h3><p class='pn-sub'>Calculando…</p></div>`;
    const s = k => v.meses.reduce((t, m) => t + (m[k] || 0), 0);
    const ins = s('ingresos'), com = s('comision'), gas = s('gastosAnotados'), sue = s('sueldos');
    return `<div class='pn-card'><h3>Plata del Verano<span class='pn-count'>${clp(v.deja)}</span></h3>
      <div class='pn-gmov'><div><span>Inscripciones</span><b>${clp(ins)}</b></div><div><span>Comisiones</span><b>−${clp(com)}</b></div><div><span>Gastos del Verano</span><b>−${clp(gas)}</b></div>${sue ? `<div><span>Sueldos Isidora y Diego</span><b>−${clp(sue)}</b></div>` : ''}</div>
      <p class='pn-sub' style='margin-top:8px'>Se calcula sola con cada inscripción y cada gasto del Verano. No se suma en la cuenta de Storm.</p></div>`;
  }
  function bindCaja(){}
  function pintarAnio(){
    const pane = app.querySelector("[data-pane='anio']"); if(!pane || !ANIO) return;
    // Repintar sin borrar lo que se está escribiendo (antes no se repintaba y lo anotado no aparecía).
    const vals = {}, act = document.activeElement, foco = act && pane.contains(act) && act.id ? act.id : '';
    pane.querySelectorAll('input[id]').forEach(i => { if(i.value) vals[i.id] = i.value; });
    pintarAnio0(pane);
    Object.keys(vals).forEach(k => { const i = pane.querySelector('#' + k); if(i && !i.value) i.value = vals[k]; });
    if(foco){ const i = pane.querySelector('#' + foco); if(i) i.focus(); }
  }
  function pintarAnio0(pane){
    const a = Object.assign({}, ANIO), neg = n => (n<0?'−':'') + clp(Math.abs(n));
    // Isidora (30-11): el saldo de partida es plata de Storm, no del Verano. El Fondo de Verano parte recién al cerrar febrero.
    if(a.fondo && !a.fondo.desdeFebrero){ a.fondo = null; a.meses = (a.meses || []).map(m => Object.assign({}, m, {aporte: 0, conFondo: m.balance})); }
    const partida = `<div class='pn-card pn-fadd'><h3>¿Cuánto hay en la cuenta de Storm?</h3>
      <p class='pn-sub'>Se anota una sola vez. Desde ahí se suma solo lo que entra y sale cada mes.</p>
      <input inputmode='numeric' placeholder='Banco, ej: 2195000' id='pn-abanco'>
      <div class='pn-acts'><span></span><button class='pn-ntgo' id='pn-ago'>Guardar saldo</button></div></div>`;
    const grandes = `<div class='pn-card pn-fadd'><h3>Gastos grandes que vienen<span class='pn-count'>${clp(a.porPagar||0)}</span></h3>
      <p class='pn-sub'>Trajes, certificaciones, operación renta… Anótalos antes, así sabes cuánto tienes libre. Tócalo cuando lo pagues: sale de la plata de Storm, no de la ganancia del mes.</p>
      ${(a.grandes||[]).length ? (a.grandes||[]).map(g => `<div class='pn-grrow'><button class='pn-fij${g.pagado?' on':''}' data-gr='${g.fila}'><i>${g.pagado?'✓':''}</i><span><b>${esc(g.detalle)}</b><small>${esc(cap(g.mes))}${g.pagado?' · pagado':''}</small></span><em>${clp(g.monto)}</em></button>${g.fila ? `<button class='pn-grdel' data-grdel='${g.fila}' aria-label='Borrar'>×</button>` : ''}</div>`).join('') : ''}
      <input placeholder='¿Qué es? ej: trajes nuevos' id='pn-grdet'>
      <input inputmode='numeric' placeholder='Monto, ej: 900000' id='pn-grmonto'>
      <input placeholder='¿Para qué mes? ej: diciembre 2026' id='pn-grmes'>
      <div class='pn-acts'><span></span><button class='pn-ntgo' id='pn-grgo'>Anotar gasto grande</button></div></div>`;
    if(!a.inicio){ pane.innerHTML = cajaH() + partida + grandes; bindAnio(pane); bindCaja(pane); return; }
    const val = m => m.aporte ? m.conFondo : m.balance, ad = adelantos();
    const max = Math.max(1, ...a.meses.map(m => Math.abs(val(m))));
    pane.innerHTML = `<div class='pn-stats'>
      <div class='pn-stat pn-stat--main${a.saldo + ad.total<0?' pn-fneg':''}'><small>Debería haber en el banco</small><b>${neg(a.saldo + ad.total)}</b><em>${ad.total ? `incluye ${clp(ad.total)} cobrados por adelantado` : `partiste con ${clp(a.inicio.total)} el ${esc(corta(a.inicio.fecha))}`}</em></div>
      <div class='pn-stat${a.libre<0?' pn-fneg':''}'><small>Libre para usar</small><b>${neg(a.libre)}</b><em>después de los gastos grandes</em></div>
      <div class='pn-stat'><small>Te alcanza para</small><b>${String(a.colchon).replace('.',',')} meses</b><em>de gastos fijos (${clp(a.fijosMes)})</em></div>
    </div>
    ${ad.L.length ? `<div class='pn-card'><h3>Cobrado por adelantado<span class='pn-count'>${clp(ad.total)}</span></h3>
      <p class='pn-sub'>Ya está en el banco, pero es de clases que vienen: se suma como ingreso el mes de la clase.</p>
      <div class='pn-gmov'>${ad.L.map(x => `<div><span>${esc(x.que)}<br><small>${esc(x.sub)}</small></span><b>${clp(x.monto)}</b></div>`).join('')}
        <div><span>Storm según la app (sin adelantos)</span><b>${neg(a.saldo)}</b></div></div>
      <p class='pn-sub' style='margin-top:8px'>Partiste con ${clp(a.inicio.total)} el ${esc(corta(a.inicio.fecha))}.</p></div>` : ''}
    ${cajaH()}
    ${(() => { // Isidora (17-12): los gastos grandes no son del mes, son de la plata que Storm ha ganado. Aquí se ven todos juntos.
      const pg = (a.grandes || []).filter(g => g.pagado), ms = (a.meses || []).filter(m => m.cuenta), gan = ms.reduce((t, m) => t + m.balance, 0), gr = ms.reduce((t, m) => t + (m.grande || 0), 0);
      if(!pg.length && !gr) return '';
      const desde = ms.length ? cap(ms[0].mes).split(' ')[0].toLowerCase() : '';
      return `<div class='pn-card'><h3>Gastos grandes<span class='pn-count'>−${clp(gr || pg.reduce((t, g) => t + g.monto, 0))}</span></h3>
      <p class='pn-sub'>Equipo y otras inversiones (tablas, trajes…). No se restan del mes en que se pagan: salen de lo que Storm ha ganado.</p>
      <div class='pn-gmov' style='margin-top:6px'>${pg.map(g => `<div><span>${esc(g.detalle)}<br><small>${esc(cap(g.mes))}</small></span><b>−${clp(g.monto)}</b></div>`).join('')}</div>
      ${ms.length && ms.some(m => m.grande != null) ? `<div class='pn-gmov' style='margin-top:10px'><div><span>Storm ganó ${desde === cap(ms[ms.length-1].mes).split(' ')[0].toLowerCase() ? 'en ' + desde : 'desde ' + desde}</span><b class='${gan<0?'':'pn-fin'}'>${neg(gan)}</b></div><div><span>Gastos grandes</span><b>−${clp(gr)}</b></div></div>
      <div class='pn-ftot${gan - gr<0?' neg':''}'><b>Queda</b><b>${neg(gan - gr)}</b></div>` : ''}</div>`; })()}
    ${a.ganancia && +a.ganancia.anio >= 2027 ? `<div class='pn-card'><h3>Ganancia real ${esc(a.ganancia.anio)}<span class='pn-count'>${a.ganancia.meses} ${a.ganancia.meses===1?'mes':'meses'}</span></h3>
      <div class='pn-fah' style='font-size:1.6em;margin:4px 0 2px'><b class='${a.ganancia.total<0?'neg':''}'>${neg(a.ganancia.total)}</b></div>
      <p class='pn-sub'>Todo lo que entró (${clp(a.ganancia.ingresos)}) menos todo lo que salió (${clp(a.ganancia.gastos)}): comisiones, instructores, fijos y retiro de socios.</p>
      <div class='pn-gmov' style='margin-top:8px'>${a.ganancia.areas.map(x => `<div><span>${esc(x.area)}</span><b class='${x.balance<0?'':'pn-fin'}'>${x.balance<0?'−':'+'}${clp(Math.abs(x.balance))}</b></div>`).join('')}
        ${a.ganancia.grandes ? `<div><span>Gastos grandes (aparte)</span><b>−${clp(a.ganancia.grandes)}</b></div><div><span><b>Con gastos grandes</b></span><b class='${a.ganancia.conGrandes<0?'':'pn-fin'}'>${neg(a.ganancia.conGrandes)}</b></div>` : ''}</div></div>` : ''}
    ${a.fondo && a.fondo.aporte ? `<div class='pn-card'><h3>Fondo de Verano</h3>
      <p class='pn-sub'>${a.fondo.desdeFebrero ? 'Lo que quedó al cerrar el verano' : 'Lo que hay hoy'} (${clp(a.fondo.base)}) se reparte en ${a.fondo.meses} ${a.fondo.meses===1?'mes':'meses'} hasta diciembre: cada mes recibe <b>${clp(a.fondo.aporte)}</b>. Si el mes queda en verde, vas bien aunque sea invierno. Si queda en rojo, ese mes gastaste más de lo que te tocaba.</p></div>` : ''}
    ${a.utilidades && a.utilidades.listo ? (() => { const u = a.utilidades; return `<div class='pn-card'><h3>Utilidades del verano</h3>
      <p class='pn-sub'>La ganancia de ustedes por el trabajo del verano, aparte del sueldo. Se calcula al cerrar febrero, dejando cubierto el resto del año.</p>
      <div class='pn-gmov' style='margin-top:6px'>
        <div><span>Gastos fijos al mes</span><b>${clp(a.fijosMes)}</b></div>
        <div><span>Lo que dejan la Anual y la escuela al mes (aprox.)</span><b class='pn-fin'>+${clp(u.esperado)}</b></div>
        <div><span>Falta cubrir al mes, de marzo a diciembre</span><b>${clp(u.faltaPorMes)}</b></div>
        <div><span>Storm necesita guardar (10 meses + gastos grandes)</span><b>${clp(u.necesita)}</b></div>
        ${u.listo ? `<div><span>Había al cerrar febrero</span><b>${clp(u.saldoFeb)}</b></div>
        <div><span><b>Pueden retirar como utilidades</b></span><b class='${u.disponible>0?'pn-fin':''}'>${u.disponible>0?clp(u.disponible):'$0'}</b></div>` : ''}
      </div>
      <p class='pn-sub' style='margin-top:8px'>${u.listo ? (u.disponible>0 ? 'Si lo retiran, anótenlo en General como gasto "Utilidades socios".' : 'Este año no conviene retirar: lo que hay se necesita para llegar al próximo verano.') : 'El 1 de marzo, con lo que haya en la cuenta, aquí aparece cuánto pueden retirar.'}</p></div>`; })() : ''}
    <div class='pn-card'><h3>Mes a mes</h3>
      ${a.meses.map(m => `<div class='pn-farea'><div class='pn-fah'><b>${esc(cap(m.mes))}</b><span class='${val(m)<0?'neg':''}'>${neg(val(m))}</span></div>
        <div class='pn-fbar'><i class='${val(m)<0?'out':'in'}' style='width:${Math.abs(val(m))/max*100}%'></i></div>
        <small>entró ${clp(m.ingresos)}${m.aporte?' + fondo de verano '+clp(m.aporte):''} · salió ${clp(m.gastos)}${m.grande ? ' · gasto grande aparte −' + clp(m.grande) : ''} · ${m.cuenta ? 'en la cuenta ' + neg(m.saldo) : 'ya está dentro del saldo de partida'}</small></div>`).join('')}
      ${a.fondo ? `<p class='pn-sub' style='margin-top:8px'>Enero y febrero no reciben fondo: son los meses que lo llenan.</p>` : ''}</div>
    ${(() => { // fin de mes (desde el 25) el mes que termina; los primeros 7 días, el mes que pasó
      const dia = new Date().getDate(), u = dia >= 25 ? a.meses[a.meses.length-1] : dia <= 7 ? a.meses[a.meses.length-2] : null;
      // Isidora (30-11): el ahorro es el 10% de lo que Storm ganó el mes (entró − salió), no de lo que entró. Mes en rojo: no se ahorra.
      const pct = a.ahorroPct || 0.1, sug = u ? Math.round(Math.max(0, u.balance) * pct / 1000) * 1000 : 0, falta = u ? Math.max(0, sug - u.ahorrado) : 0;
      // Isidora (30-11): "hay varias cosas de pasar a ahorro, no entendí". Aparece solo cuando hay algo que hacer.
      if(!falta) return a.ahorroTotal ? `<div class='pn-card'><h3>Cuenta de ahorro<span class='pn-count'>${clp(a.ahorroTotal)}</span></h3><p class='pn-sub'>Lo que ya pasaste a la cuenta de ahorro.</p></div>` : '';
      return `<div class='pn-card pn-fadd'><h3>Pasar a ahorro</h3>
      <p class='pn-sub'>En ${esc(cap(u.mes).split(' ')[0].toLowerCase())} Storm ganó ${clp(u.balance)} (entró ${clp(u.ingresos)}, salió ${clp(u.gastos)}). Pasa el ${Math.round(pct*100)}% de la ganancia a la cuenta de ahorro y toca el botón.${a.ahorroTotal ? ' Llevas ' + clp(a.ahorroTotal) + ' ahorrados.' : ''}</p>
      <input inputmode='numeric' id='pn-ahmonto' value='${falta}'><div class='pn-acts'><span></span><button class='pn-ntgo' id='pn-ahgo' data-mes='${esc(u.mes)}'>Ya lo pasé a ahorro</button></div></div>`; })()}
    ${grandes}
    <div class='pn-card pn-fadd'><h3>Comparar con el banco</h3>
      <p class='pn-sub'>Una vez al mes escribe aquí el banco + lo que falta liberar (Transbank, Mercado Pago) + el efectivo de Storm, sin la plata del Verano. No cambia nada, solo te muestra si falta anotar algo.</p>
      <input inputmode='numeric' placeholder='Lo que dice el banco hoy' id='pn-acmp'><p class='pn-sub' id='pn-acmpr'></p></div>`;
    bindAnio(pane); bindCaja(pane);
  }
  function anioFondo(extra, que){
    enFondo(Object.assign({}, auth, {accion:'anio'}, extra), que,
      d => { anioEscrito = Date.now(); cacheGuardar('anio', d); ANIO = conCola(d); pintarAnio(); },
      () => cargarAnio());
  }
  function bindAnio(pane){
    const go = pane.querySelector('#pn-ago');
    if(go) go.onclick = async e => {
      const banco = String(pane.querySelector('#pn-abanco').value).replace(/\D/g, '');
      if(!banco) return pane.querySelector('#pn-abanco').focus();
      e.currentTarget.disabled = true; e.currentTarget.textContent = 'Guardando…';
      await cargarAnio({banco: +banco});
    };
    const gg = pane.querySelector('#pn-grgo');
    if(gg) gg.onclick = async e => {
      const detalle = pane.querySelector('#pn-grdet').value.trim(), monto = +String(pane.querySelector('#pn-grmonto').value).replace(/\D/g, ''), mes = pane.querySelector('#pn-grmes').value.trim();
      if(!detalle) return pane.querySelector('#pn-grdet').focus();
      if(!monto) return pane.querySelector('#pn-grmonto').focus();
      // Al tiro en pantalla; la planilla lo anota por detrás. "antes" = cuántos iguales había, para no mostrarlo dos veces.
      const antes = (ANIO.grandes || []).filter(g => g.fila && grKey(g) === grKey({detalle, monto})).length;
      ['#pn-grdet', '#pn-grmonto', '#pn-grmes'].forEach(q => { const i = pane.querySelector(q); i.value = ''; i.blur(); });
      anioFondo({grande:'nuevo', detalle, monto, mes, antes}, 'el gasto grande'); ANIO = conCola(ANIO); pintarAnio();
    };
    pane.querySelectorAll('[data-gr]').forEach(b => b.onclick = () => {
      const g = (ANIO.grandes || []).find(x => x.fila === +b.dataset.gr); if(!g || !g.fila) return;
      // Isidora (30-11): marcarlo pagado lo suma como gasto del mes: se confirma antes (un toque sin querer sumaba $1.398.315).
      if(!g.pagado && !confirm('¿Ya pagaste ' + g.detalle + ' (' + clp(g.monto) + ')? Sale de la plata de Storm, no de la ganancia del mes.')) return;
      anioFondo({grande:'pagar', fila: g.fila, detalle: g.detalle, monto: g.monto, pagado: !g.pagado}, 'el gasto grande'); ANIO = conCola(ANIO); pintarAnio(); // estado final (no "cambiar"): si se reintenta, no se suma dos veces
    });
    // Isidora (12-12): × para borrar un gasto grande anotado por error (toca × y luego ¿Borrar?). Si ya estaba pagado, su gasto del mes queda en Plata.
    pane.querySelectorAll('[data-grdel]').forEach(b => b.onclick = () => {
      if(!b.dataset.ok){ b.dataset.ok = 1; b.textContent = '¿Borrar?'; b.classList.add('ask'); return; }
      const i = (ANIO.grandes || []).findIndex(x => x.fila === +b.dataset.grdel); if(i < 0) return;
      const g = ANIO.grandes[i];
      anioFondo({grande:'borrar', fila: g.fila, detalle: g.detalle, monto: g.monto}, 'el borrado de ' + g.detalle); ANIO = conCola(ANIO); pintarAnio();
    });
    const ahg = pane.querySelector('#pn-ahgo');
    if(ahg) ahg.onclick = async e => { const monto = +String(pane.querySelector('#pn-ahmonto').value).replace(/\D/g, ''); if(!monto) return; e.currentTarget.disabled = true; e.currentTarget.textContent = 'Anotando…'; await cargarAnio({ahorro: 1, monto, mes: e.currentTarget.dataset.mes}); };
    const cmp = pane.querySelector('#pn-acmp');
    if(cmp) cmp.oninput = () => {
      const v = +String(cmp.value).replace(/\D/g, ''), r = pane.querySelector('#pn-acmpr');
      if(!v){ r.textContent = ''; return; }
      const dif = v - ANIO.saldo - adelantos().total;
      r.innerHTML = Math.abs(dif) < 1000 ? '✓ Cuadra.' : dif < 0 ? `En el banco hay <b>${clp(-dif)}</b> menos. Falta anotar algún gasto.` : `En el banco hay <b>${clp(dif)}</b> más. Falta anotar algún ingreso.`;
    };
  }
  // Desde Verano: botón para anotar un gasto hormiga (abre Finanzas con el área Verano).
  function irAFinanzasVerano(){
    fArea = 'Verano'; fTipo = 'gasto'; fSub = 'finanzas'; acad = 'finanzas'; try{ sessionStorage.setItem(KEY + '-acad', 'finanzas'); }catch(_){}
    mostrarAcad(); window.scrollTo(0, 0);
  }
  // ---------- Notas internas por alumno (solo el equipo; las familias no las ven) ----------
  let NOTAS = null, ntAbierta = '', aGrupo = '', aCambio = '', aNuevo = '', aMsg = '', ES_ADMIN = false;
  let clAbierta = '', clMover = '', clHacia = '';
  // Cajita para elegir el nivel nuevo (Anual y Verano).
  function nivelBox(nombre, actual, niveles, nuevo, p){
    return `<div class='pn-nvbox'><p>¿A qué nivel pasa <b>${esc(nombre.split(' ')[0])}</b>?${actual ? ' Hoy está en ' + esc(actual) + '.' : ''}</p>
      <div class='pn-nvops'>${niveles.map(x => `<button data-${p}nv='${x}' class='${x===actual?'act':''}${x===nuevo?' on':''}'${x===actual?' disabled':''}>${x}</button>`).join('')}</div>
      <label><input type='checkbox' id='pn-${p}nvav' checked> Avisar a la familia en la app</label>
      <button class='pn-nvgo' id='pn-${p}nvgo'${nuevo?'':' disabled'}>Guardar</button><button class='pn-link' id='pn-${p}nvx'>Cancelar</button></div>`;
  }
  const nk = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
  const notasDe = nombre => NOTAS ? NOTAS.notas.filter(n => nk(n.alumno) === nk(nombre)) : [];
  async function cargarNotas(forzar){
    if(NOTAS && !forzar) return NOTAS;
    if(!NOTAS && !forzar){
      // La copia rápida responde en menos de medio segundo; Google se consulta igual por detrás.
      const fresco = post(Object.assign({}, auth, {accion:'notas'})).then(r => { NOTAS = r; return r; }).catch(() => null);
      const e = await Promise.race([espejo('notas'), fresco]);
      if(e && e.datos){ NOTAS = e.datos; return NOTAS; }
      if(await fresco) return NOTAS;
    }
    try{ const r = await post(Object.assign({}, auth, {accion:'notas'})); NOTAS = r; }
    catch(x){ NOTAS = NOTAS || {alumnos:[], notas:[], error: x.message}; }
    return NOTAS;
  }
  const fechaCorta = f => { const m = String(f).match(/(\d{4})-(\d{2})-(\d{2})/); return m ? (+m[3]) + '/' + (+m[2]) + '/' + m[1].slice(2) : f; };
  // Botón "Notas" + cajita con las notas y para escribir una nueva.
  function notaBtn(nombre){
    const n = notasDe(nombre).length;
    return ntAbierta === nombre ? '' : `<button class='pn-nt' data-nt='${esc(nombre)}'>Notas${n ? `<i>${n}</i>` : ''}</button>`;
  }
  function notaBox(nombre, academia){
    if(ntAbierta !== nombre) return '';
    const ns = notasDe(nombre);
    return `<div class='pn-ntbox' data-ntbox data-acad='${academia}'><p class='pn-sub'>Notas internas de <b>${esc(nombre.split(' ')[0])}</b>. Solo las ve el equipo Storm, nunca la familia.</p>
      ${ns.map(n => `<div class='pn-n'><small>${esc(fechaCorta(n.fecha))} · ${esc(n.de || 'Storm')} · ${esc(n.academia)}</small>${esc(n.nota)}</div>`).join('') || ''}
      <textarea placeholder='Cómo va, qué está trabajando, algo a tener en cuenta…'></textarea>
      <button class='pn-ntgo'>Guardar nota</button><button class='pn-link' data-ntx style='margin-left:10px'>Cerrar</button></div>`;
  }
  function bindNotas(root, repintar){
    root.querySelectorAll('[data-nt]').forEach(b => b.onclick = async () => { ntAbierta = b.dataset.nt; await cargarNotas(); repintar(); const t = root.querySelector('[data-ntbox] textarea'); if(t) t.focus(); });
    root.querySelectorAll('[data-ntx]').forEach(b => b.onclick = () => { ntAbierta = ''; repintar(); });
    root.querySelectorAll('[data-ntbox]').forEach(box => {
      const go = box.querySelector('.pn-ntgo'), ta = box.querySelector('textarea');
      go.onclick = async () => {
        if(ta.value.trim().length < 2) return ta.focus();
        // Al tiro en pantalla; la planilla se anota por detrás.
        const nota = {alumno: ntAbierta, academia: box.dataset.acad, nota: ta.value.trim(), fecha: hoyChile(), de: 'Tú'};
        NOTAS.notas = (NOTAS.notas || []).concat(nota); repintar();
        enFondo(Object.assign({}, auth, {accion:'nota', alumno: nota.alumno, academia: nota.academia, nota: nota.nota}), 'la nota de ' + nota.alumno,
          r => { if(!pendientes()){ NOTAS = r; if(!escribiendo(root)) repintar(); } },
          () => { NOTAS.notas = NOTAS.notas.filter(x => x !== nota); repintar(); });
      };
    });
  }
  // ---------- Clases de cada alumno: cuántas le quedan y mover una (v45 de la planilla) ----------
  const clasesDe = nombre => { const c = NOTAS && NOTAS.clases; if(!c) return null; const k = Object.keys(c).find(x => nk(x) === nk(nombre)); return k ? c[k] : []; };
  const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const mesDeF = f => MESES[+String(f).slice(5,7) - 1] || '';
  const tipoClase = c => /skate/i.test(c || '') ? 'skate' : 'surf';
  function quedanTxt(nombre){
    const cs = clasesDe(nombre); if(!cs) return '';
    const fut = cs.filter(c => !c.pasada);
    if(!fut.length) return `<span class='pn-qd pn-qd--0'>No le quedan clases</span>`;
    const porMes = {}; fut.forEach(c => { const m = mesDeF(c.fecha); porMes[m] = (porMes[m] || 0) + 1; });
    const det = Object.keys(porMes).length > 1 ? ' · ' + Object.keys(porMes).map(m => porMes[m] + ' en ' + m).join(', ') : ' en ' + Object.keys(porMes)[0];
    return `<span class='pn-qd'>Le quedan <b>${fut.length}</b> clase${fut.length === 1 ? '' : 's'}${esc(det)}</span>`;
  }
  function claseBtn(nombre){
    if(!clasesDe(nombre) || clAbierta === nombre) return '';
    return `<button class='pn-nt' data-cl='${esc(nombre)}'>Clases</button>`;
  }
  function claseBox(nombre){
    if(clAbierta !== nombre) return '';
    const cs = clasesDe(nombre) || [], pn = esc(nombre.split(' ')[0]);
    const fila = c => {
      const est = c.pasada ? (c.vino === true ? `<em class='pn-cle si'>Vino</em>` : c.vino === false ? `<em class='pn-cle no'>No vino</em>` : `<em class='pn-cle'>Pasó</em>`) : (c.movida ? `<em class='pn-cle mv'>Movida</em>` : '');
      const puede = ES_ADMIN && c.vino !== true;
      let h = `<div class='pn-clr${c.pasada ? ' pasada' : ''}'><div><b>${esc(cap(c.texto))}</b><small>${esc(c.clase)} · ${esc(c.horario)}</small></div><div>${est}${puede && clMover !== c.fecha ? `<button class='pn-clmv' data-clmv='${c.fecha}'>Mover</button>` : ''}</div></div>`;
      if(puede && clMover === c.fecha){
        const ops = (NOTAS.opciones || []).filter(o => tipoClase(o.clase) === tipoClase(c.clase) && !cs.some(x => x.fecha === o.fecha));
        const meses = [...new Set(ops.map(o => mesDeF(o.fecha)))];
        h += `<div class='pn-nvbox pn-clbox'><p>¿A qué día pasamos la clase de <b>${pn}</b> del ${esc(c.texto)}?</p>
          ${ops.length ? meses.map(m => `<p class='pn-clmes'>${esc(cap(m))}</p><div class='pn-nvops'>${ops.filter(o => mesDeF(o.fecha) === m).map(o => `<button data-clh='${o.fecha}' class='${o.fecha === clHacia ? 'on' : ''}'>${esc(cap(o.texto))}<small>${esc(o.horario)}${o.libres ? '' : ' · llena'}</small></button>`).join('')}</div>`).join('') : `<p class='pn-empty'>No hay otras clases de ${tipoClase(c.clase)} cargadas en el Calendario.</p>`}
          <label><input type='checkbox' id='pn-clav' checked> Avisar a la familia (correo y celular)</label>
          <button class='pn-nvgo' id='pn-clgo'${clHacia ? '' : ' disabled'}>Guardar cambio</button><button class='pn-link' id='pn-clx'>Cancelar</button></div>`;
      }
      return h;
    };
    const fut = cs.filter(c => !c.pasada), pas = cs.filter(c => c.pasada);
    return `<div class='pn-ntbox pn-clist'><p class='pn-sub'>Clases de <b>${pn}</b>${ES_ADMIN ? '. Toca Mover si avisan que no puede ir (también sirve para una clase que ya pasó).' : '.'}</p>
      ${fut.length ? fut.map(fila).join('') : `<p class='pn-empty'>No le quedan clases agendadas.</p>`}
      ${pas.length ? `<details${clMover && pas.some(c => c.fecha === clMover) ? ' open' : ''}><summary class='pn-sub' style='cursor:pointer;margin-top:8px'>Clases que ya pasaron este mes (${pas.length})</summary>${pas.slice().reverse().map(fila).join('')}</details>` : ''}
      <button class='pn-link' data-clx style='margin-top:8px'>Cerrar</button></div>`;
  }
  function bindClases(root, repintar){
    root.querySelectorAll('[data-cl]').forEach(b => b.onclick = () => { clAbierta = b.dataset.cl; clMover = ''; clHacia = ''; aMsg = ''; repintar(); });
    root.querySelectorAll('[data-clx]').forEach(b => b.onclick = () => { clAbierta = ''; clMover = ''; clHacia = ''; repintar(); });
    root.querySelectorAll('[data-clmv]').forEach(b => b.onclick = () => { clMover = b.dataset.clmv; clHacia = ''; repintar(); });
    root.querySelectorAll('[data-clh]').forEach(b => b.onclick = () => { clHacia = b.dataset.clh; const av = root.querySelector('#pn-clav').checked; repintar(); const a2 = root.querySelector('#pn-clav'); if(a2) a2.checked = av; });
    const x = root.querySelector('#pn-clx'); if(x) x.onclick = () => { clMover = ''; clHacia = ''; repintar(); };
    const go = root.querySelector('#pn-clgo');
    if(go) go.onclick = async () => {
      // Al tiro en pantalla; la planilla mueve la clase (y avisa a la familia) por detrás.
      const alumno = clAbierta, desde = clMover, hacia = clHacia, avisar = root.querySelector('#pn-clav').checked;
      const cs = clasesDe(alumno) || [], c = cs.find(x => x.fecha === desde), o = (NOTAS.opciones || []).find(x => x.fecha === hacia) || {};
      const antes = c && Object.assign({}, c);
      if(c){ Object.assign(c, {fecha: hacia, texto: o.texto || hacia, horario: o.horario || c.horario, clase: o.clase || c.clase, pasada: false, vino: null, movida: true}); cs.sort((a, b) => a.fecha < b.fecha ? -1 : 1); }
      aMsg = `Listo: la clase de ${alumno} del ${String(antes ? antes.texto : desde).toLowerCase()} quedó para el ${String(o.texto || hacia).toLowerCase()}.` + (avisar ? ' Le avisamos a la familia.' : '');
      clMover = ''; clHacia = ''; repintar();
      const p = app.querySelector("[data-pane='alumnos']"); if(p) p.scrollIntoView({behavior:'smooth', block:'start'});
      enFondo(Object.assign({}, auth, {accion:'mover-panel', alumno, desde, hacia, avisar}), 'el cambio de clase de ' + alumno,
        r => { if(!pendientes()){ NOTAS = r; if(!escribiendo(root)) repintar(); } },
        () => { if(c && antes){ Object.keys(c).forEach(k => delete c[k]); Object.assign(c, antes); } aMsg = ''; repintar(); });
    };
  }
  // ---------- Autorización y exención de responsabilidad (la pide la Armada) ----------
  // Vive en Cloudflare (/api/autorizacion): casilla aceptada al inscribirse en la web (planilla o Shopify) o aceptada en el link que manda Storm.
  let AUT = (() => { try{ return JSON.parse(localStorage.getItem(KEY + '-aut') || 'null'); }catch(_){ return null; } })(), autAbierta = '', autLink = {};
  const postAut = b => fetch('/api/autorizacion', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(Object.assign({}, auth, b))}).then(r => r.json()).then(d => { if(!d.ok) throw new Error(d.error || 'Error'); return d; });
  async function cargarAut(){
    try{ AUT = (await postAut({accion:'lista'})).autorizaciones || []; try{ localStorage.setItem(KEY + '-aut', JSON.stringify(AUT)); }catch(_){} }catch(_){ AUT = AUT || null; }
    return AUT;
  }
  const lev = (a, b) => { if(Math.abs(a.length - b.length) > 2) return 9; let p = [...Array(b.length + 1).keys()]; for(let i = 1; i <= a.length; i++){ const c = [i]; for(let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j-1] + 1, p[j-1] + (a[i-1] === b[j-1] ? 0 : 1)); p = c; } return p[b.length]; };
  // Mismo niño aunque el nombre venga escrito distinto ("Martin" / "Martín", "Diminga" / "Dominga", "Lucas" / "Lucas Undurraga").
  const mismoNino = (x, y) => { const a = nk(x), b = nk(y); if(a === b) return true; const ta = a.split(' '), tb = b.split(' ');
    if(ta[0] === tb[0] && Math.min(ta.length, tb.length) >= 2 && (ta.every(w => tb.includes(w)) || tb.every(w => ta.includes(w)))) return true;
    return a.length >= 8 && lev(a, b) <= 2 && ta[ta.length-1].slice(0, 3) === tb[tb.length-1].slice(0, 3); };
  // Primero la aceptada en el link de Storm; si no, la casilla de la web más reciente.
  const autDe = (acad, nombre) => !AUT ? undefined : AUT.filter(x => x.academia === acad && mismoNino(x.alumno, nombre)).sort((a, b) => (b.como === 'firma') - (a.como === 'firma') || (a.fecha < b.fecha ? 1 : -1))[0] || null;
  const fechaAut = f => { const m = String(f).match(/(\d{4})-(\d{2})-(\d{2})/); return m ? (+m[3]) + ' ' + ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'][+m[2]-1] + ' ' + m[1] : f; };
  function autBtn(acad, nombre){
    const x = autDe(acad, nombre); if(x === undefined) return '';
    return `<button class='pn-nt pn-aut${x ? ' pn-aut--ok' : ' pn-aut--no'}${autAbierta === acad + '|' + nombre ? ' on' : ''}' data-aut='${esc(acad + '|' + nombre)}'>${x ? '✓ Autorización' : '⚠︎ Falta autorización'}</button>`;
  }
  function autBox(acad, nombre, abierta){
    if(!abierta && autAbierta !== acad + '|' + nombre) return '';
    const x = autDe(acad, nombre), l = autLink[acad + '|' + nombre];
    if(x) return `<div class='pn-autbox pn-autbox--ok'><p><b>${esc(x.apoderado || 'Su apoderado/a')}</b> aceptó la autorización y exención de responsabilidad el <b>${esc(fechaAut(x.fecha))}</b>${x.como === 'firma' ? ', en el link que le mandamos.' : ', al inscribir' + (x.alumno && nk(x.alumno) !== nk(nombre) ? ' a ' + esc(x.alumno) : '') + ' y pagar en la web.'}</p>
      ${x.rut ? `<small>RUT ${esc(x.rut)}${x.ref ? ' · ' + esc(x.ref) : ''}</small>` : x.ref ? `<small>${esc(x.ref)}</small>` : ''}
      <a class='pn-autdoc' href='/autorizacion/?doc=${encodeURIComponent(x.id)}' target='_blank' rel='noopener'>Ver documento</a></div>`;
    return `<div class='pn-autbox'><p>Su apoderado/a todavía no acepta la autorización${acad === 'anual' ? ' (se inscribió por transferencia o a mano)' : ''}.</p>
      ${ES_ADMIN ? (l ? `<p class='pn-sub'>Mándale este link a la familia para que la acepte (nombre, RUT y marcar la casilla):</p><div class='pn-autlink'>${esc(l)}</div>
        <a class='pn-autwa' target='_blank' rel='noopener' href='https://wa.me/?text=${encodeURIComponent('Hola 👋 Para que ' + nombre.split(' ')[0] + ' pueda entrar al mar en la ' + (acad === 'anual' ? 'Academia Anual' : 'Academia de Verano') + ', necesitamos que aceptes la autorización y exención de responsabilidad. Toma 1 minuto: ' + l + '\n\nGracias, equipo Storm 🌊')}'>Mandar por WhatsApp</a><button class='pn-autbtn' data-autcp='${esc(acad + '|' + nombre)}'>Copiar link</button>`
        : `<button class='pn-autbtn pn-autbtn--go' data-autlk='${esc(acad + '|' + nombre)}'>Pedirla por WhatsApp</button>`) : `<small>Avísale a Isidora para que se la pida.</small>`}</div>`;
  }
  // Resumen arriba (solo administradores): cuántos tienen la autorización y quiénes faltan.
  function autResumen(acad, nombres){
    nombres = nombres.filter(n => !/prueba/i.test(n));
    if(!ES_ADMIN || !AUT || !nombres.length) return '';
    const faltan = nombres.filter(n => !autDe(acad, n));
    // Verano: la tarjeta solo aparece si falta alguna.
    if(acad === 'verano' && !faltan.length) return '';
    return `<div class='pn-card pn-autres${faltan.length ? '' : ' pn-autres--ok'}'><h3>Autorizaciones aceptadas<span class='pn-count'>${nombres.length - faltan.length} de ${nombres.length}</span></h3>
      <p class='pn-sub'>${faltan.length ? `Faltan: ${faltan.map(n => `<button class='pn-autfalta' data-aut='${esc(acad + '|' + n)}'>${esc(n)}</button>`).join(' ')}` : 'Todos los alumnos tienen la autorización y exención de responsabilidad aceptada por su apoderado/a. 👌'}</p></div>`;
  }
  function bindAut(root, repintar){
    root.querySelectorAll('[data-aut]').forEach(b => b.onclick = () => {
      const k = b.dataset.aut; autAbierta = autAbierta === k ? '' : k; repintar();
      const row = [...root.querySelectorAll('[data-autrow]')].find(x => x.dataset.autrow === k); if(row && b.classList.contains('pn-autfalta')) row.scrollIntoView({behavior:'smooth', block:'center'});
    });
    root.querySelectorAll('[data-autlk]').forEach(b => b.onclick = async () => {
      const [academia, ...r] = b.dataset.autlk.split('|'), alumno = r.join('|');
      b.disabled = true; b.textContent = 'Un momento…';
      try{ autLink[b.dataset.autlk] = (await postAut({accion:'link', academia, alumno})).link; repintar(); }
      catch(x){ b.disabled = false; b.textContent = 'Pedirla por WhatsApp · ' + x.message; }
    });
    root.querySelectorAll('[data-autcp]').forEach(b => b.onclick = () => { const l = autLink[b.dataset.autcp];
      (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(() => { b.textContent = 'Copiado ✓'; }).catch(() => prompt('Copia el link:', l)); });
  }
  // Ficha del alumno en la plataforma Storm (tocar al alumno): la autorización de cada academia donde está.
  async function autFicha(el, nombre){
    if(!AUT) await cargarAut(); else cargarAut().then(() => pintar());
    const ver = VER || cacheLeer('verano');
    function pintar(){
      if(!el.isConnected) return;
      const en = a => autDe(a, nombre) || (a === 'anual' ? (NOTAS && NOTAS.alumnos || []).some(x => mismoNino(x.nombre, nombre)) : ((ver && ver.alumnos) || []).some(x => mismoNino(x.nombre, nombre)));
      el.innerHTML = AUT ? ['anual', 'verano'].filter(en).map(a => `<p class='sp-h3'>Autorización · ${a === 'anual' ? 'Academia Anual' : 'Academia de Verano'}</p>${autBox(a, nombre, true)}`).join('') : '';
      bindAut(el, pintar);
    }
    pintar();
  }
  async function abrirAlumno(nombre, que){
    await cargarNotas(); aGrupo = ''; aMsg = '';
    if(que === 'aut'){ autAbierta = 'anual|' + nombre; } else if(que === 'nivel'){ aCambio = nombre; aNuevo = ''; } else if(que === 'clases'){ clAbierta = nombre; clMover = ''; clHacia = ''; } else { ntAbierta = nombre; }
    pintarAlumnos();
    const row = [...app.querySelectorAll('[data-alumno]')].find(x => x.dataset.alumno === nombre); if(row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  // ---------- Informes de fin de mes (borradores que deja Claude en la pestaña Informes) ----------
  let INF = null;
  async function cargarInformes(){ try{ INF = (await post(Object.assign({}, auth, {accion:'informes'}))).informes || []; }catch(_){ INF = INF || []; } return INF; }
  function informesHTML(){
    if(!ES_ADMIN || !INF) return '';
    const bor = INF.filter(x => x.estado === 'Borrador'), env = INF.filter(x => x.estado === 'Enviado');
    if(!bor.length && !env.length) return '';
    return `<div class='pn-card'><h3>Informes de fin de mes${bor.length ? `<span class='pn-count'>${bor.length} por revisar</span>` : ''}</h3>
      ${bor.length ? `<p class='pn-sub'>Revisa cada informe, corrige lo que quieras y envíalo. A la familia le llega un aviso y lo ve en Mi clase.</p>` : `<p class='pn-sub'>No hay informes por revisar. 👌</p>`}
      ${bor.map(x => `<div class='pn-ntbox' style='margin-top:10px'><p class='pn-sub'><b>${esc(x.alumno)}</b> · ${esc(cap(x.mes))} · ${esc(x.academia)}</p>
        <textarea data-inf='${x.fila}' style='min-height:150px'>${esc(x.texto)}</textarea>
        <button class='pn-ntgo' data-infgo='${x.fila}'>Enviar a la familia</button></div>`).join('')}
      ${env.length ? `<details style='margin-top:10px'><summary class='pn-sub' style='cursor:pointer'>Enviados (${env.length})</summary>${env.map(x => `<div class='pn-row'><div><b>${esc(x.alumno)}</b><small>${esc(cap(x.mes))} · ${esc(x.academia)} · enviado ${esc(fechaCorta(x.enviado))}</small></div></div>`).join('')}</details>` : ''}
    </div>`;
  }
  function bindInformes(pane){
    pane.querySelectorAll('[data-infgo]').forEach(b => b.onclick = async () => {
      const ta = pane.querySelector(`[data-inf='${b.dataset.infgo}']`);
      // Al tiro en pantalla; la planilla lo envía por detrás.
      const x = INF.find(i => i.fila === +b.dataset.infgo), antes = x && Object.assign({}, x); if(!x) return;
      Object.assign(x, {texto: ta.value.trim(), estado: 'Enviado', enviado: hoyChile()}); pintarAlumnos();
      enFondo(Object.assign({}, auth, {accion:'informe', fila: x.fila, texto: x.texto}), 'el informe de ' + x.alumno,
        r => { if(!pendientes()){ INF = r.informes || INF; if(!escribiendo(pane)) pintarAlumnos(); } },
        () => { Object.assign(x, antes); pintarAlumnos(); });
    });
  }
  function pintarAlumnos(){
    const pane = app.querySelector("[data-pane='alumnos']"); if(!pane || !NOTAS) return;
    const nn = t => String(t || '').trim().toLowerCase();
    const delMes = ULT && ULT.actual ? new Set([...(ULT.actual.pagaron || []).filter(p => !/^\s*skate\s*$/i.test(p.plan || '')).map(p => nn(p.alumno)), ...(ULT.actual.faltan || []).flatMap(f => f.alumnos.map(nn))]) : null;
    const soloSkate = ULT && ULT.actual ? new Set((ULT.actual.pagaron || []).filter(p => /^\s*skate\s*$/i.test(p.plan || '')).map(p => nn(p.alumno))) : new Set();
    const al = (NOTAS.alumnos || []).filter(a => !soloSkate.has(nn(a.nombre)) && (!delMes || !delMes.size || delMes.has(nn(a.nombre)))).sort((a,b) => primeroMio()(a.grupo, b.grupo) || a.nombre.localeCompare(b.nombre));
    const grupos = [...new Set(al.map(a => a.grupo || 'Sin grupo'))];
    const lista = aGrupo ? al.filter(a => (a.grupo || 'Sin grupo') === aGrupo) : al;
    pane.innerHTML = (aMsg ? `<div class='pn-ok'>${esc(aMsg)}</div>` : '') + informesHTML() + autResumen('anual', al.map(a => a.nombre)) + (NOTAS.error ? `<div class='pn-msg'>${esc(NOTAS.error)}${/desconocida/i.test(NOTAS.error) ? ' (falta pegar el programa nuevo de la planilla Anual)' : ''}</div>` : '') +
      `<div class='pn-gsel'><button class='pn-gbtn${aGrupo?'':' on'}' data-ag=''>Todos<small>${al.length}</small></button>${grupos.map(g => `<button class='pn-gbtn${aGrupo===g?' on':''}' data-ag='${esc(g)}'>${esc(g)}<small>${al.filter(a => (a.grupo||'Sin grupo') === g).length}</small></button>`).join('')}</div>
      <div class='pn-card'><h3>Alumnos${aGrupo ? ' · ' + esc(aGrupo) : ''}${aGrupo && mio(aGrupo) ? `<span class='pn-tu'>Tu grupo</span>` : ''}<span class='pn-count'>${lista.length}</span></h3>${aGrupo && ACARGO[aGrupo] ? `<p class='pn-sub' style='margin-bottom:4px'>A cargo: ${esc(ACARGO[aGrupo])}</p>` : ''}
      <p class='pn-sub'>${ES_ADMIN ? 'Mira cuántas clases le quedan a cada alumno y muévelas si te avisan. ' : ''}Anota cómo va cada alumno en 📝 Notas: son solo para el equipo, la familia no las ve.</p>
      ${lista.map(a => `<div class='pn-al' data-alumno='${esc(a.nombre)}' data-autrow='anual|${esc(a.nombre)}'><div><b class='pn-alb'>${esc(a.nombre)}</b><small style='display:block;opacity:.65;font-size:1.2rem'>${esc(a.grupo || 'Sin grupo')}</small>${quedanTxt(a.nombre)}</div><div>${autBtn('anual', a.nombre)}${notaBtn(a.nombre)}${claseBtn(a.nombre)}${ES_ADMIN && aCambio !== a.nombre ? `<button class='pn-nv' data-acn='${esc(a.nombre)}'>Cambiar nivel</button>` : ''}</div>${aCambio === a.nombre ? nivelBox(a.nombre, a.grupo, ORDEN.slice(0,5), aNuevo, 'a') : ''}${autBox('anual', a.nombre)}${claseBox(a.nombre)}${notaBox(a.nombre, 'Anual')}</div>`).join('') || `<p class='pn-empty'>No hay alumnos este mes.</p>`}</div>`;
    pane.querySelectorAll('[data-ag]').forEach(b => b.onclick = () => { aGrupo = b.dataset.ag; pintarAlumnos(); });
    bindInformes(pane);
    pane.querySelectorAll('[data-acn]').forEach(b => b.onclick = () => { aCambio = b.dataset.acn; aNuevo = ''; aMsg = ''; pintarAlumnos(); });
    pane.querySelectorAll('[data-anv]').forEach(b => b.onclick = () => { aNuevo = b.dataset.anv; const av = pane.querySelector('#pn-anvav').checked; pintarAlumnos(); pane.querySelector('#pn-anvav').checked = av; });
    const ax = pane.querySelector('#pn-anvx'); if(ax) ax.onclick = () => { aCambio = ''; aNuevo = ''; pintarAlumnos(); };
    const ago = pane.querySelector('#pn-anvgo');
    if(ago) ago.onclick = async () => {
      // Al tiro en pantalla; la planilla lo cambia (y avisa a la familia) por detrás.
      const alumno = aCambio, grupo = aNuevo, avisar = pane.querySelector('#pn-anvav').checked;
      const a = (NOTAS.alumnos || []).find(x => x.nombre === alumno), antes = a && a.grupo;
      if(a) a.grupo = grupo;
      aMsg = `Listo: ${alumno} ahora está en ${grupo}.` + (avisar ? ' Le avisamos a la familia en la app.' : '');
      aCambio = ''; aNuevo = ''; pintarAlumnos();
      enFondo(Object.assign({}, auth, {accion:'grupo', alumno, grupo, avisar}), 'el cambio de nivel de ' + alumno,
        r => { if(!pendientes()){ NOTAS = r; if(!escribiendo(pane)) pintarAlumnos(); } },
        () => { if(a) a.grupo = antes; aMsg = ''; pintarAlumnos(); });
    };
    bindNotas(pane, pintarAlumnos);
    bindClases(pane, pintarAlumnos);
    bindAut(pane, pintarAlumnos);
    if(!pintarAlumnos.aut){ pintarAlumnos.aut = 1; cargarAut().then(() => { if(!escribiendo(pane)) pintarAlumnos(); }); }
  }

  // ---------- Academia de Verano ----------
  let VER = null, vSem = '', vNiv = '', vCambio = '', vNuevo = '', vMsg = '';
  // Selector Academia Anual / Academia de Verano (en enero y febrero parte en Verano).
  let acad = (() => { try{ return sessionStorage.getItem(KEY + '-acad'); }catch(_){ return null; } })() || ([0,1].includes(new Date().getMonth()) ? 'verano' : 'anual');
  function ponerSelector(){
    if(!API_VERANO) return;
    const head = app.querySelector('.pn-head'); if(!head || app.querySelector('.pn-sw')) return;
    head.insertAdjacentHTML('afterend', `<div class='pn-sw' role='tablist'><button data-acad='anual'>Anual</button>${ES_ADMIN || (() => { const d = new Date(), m = d.getMonth(); return m === 0 || m === 1 || (m === 11 && d.getDate() >= 15); })() ? `<button data-acad='verano'>Verano</button>` : ''}<button data-acad='adultos'>Adultos</button>${ES_ADMIN ? `<button data-acad='finanzas'>Finanzas</button>` : ''}<button data-acad='guia'>Guía</button></div>`);
    if(!app.querySelector('.pn-adultos')) app.insertAdjacentHTML('beforeend', `<div class='pn-adultos' hidden></div>`);
    if(!app.querySelector('.pn-guia')) app.insertAdjacentHTML('beforeend', `<div class='pn-guia' hidden></div>`);
    app.querySelectorAll('[data-acad]').forEach(b => b.onclick = () => { acad = b.dataset.acad; try{ sessionStorage.setItem(KEY + '-acad', acad); }catch(_){} mostrarAcad(); });
    mostrarAcad();
  }
  // ---------- Guía del instructor: ser mejor instructor de Storm más allá de la técnica ----------
  // Cada tema se recorre como tarjetas (tocar o deslizar): idea, puntos, "Evita", "¿Qué harías?" y el reto.
  const GUIA = [
    {t:'Puntualidad', ico:'⏰', c:'#FDE7C8', k:'#A85A1E', s:'Llegar a tiempo es la primera forma de respeto.',
     si:['Llega 20 minutos antes: revisa el mar, saca el equipo y recibe a tus alumnos con calma.','A la hora de la clase ya estás cambiado y con la polera celeste.','La clase parte a la hora, aunque falten alumnos. Los que llegan tarde se suman al grupo.','No te vas apenas termina: te quedas hasta que todo queda ordenado.'],
     no:'Llegar justo, cambiarte mientras los alumnos esperan o atrasar la clase esperando a los que llegan tarde.',
     q:[{p:'Es la hora de partir y faltan 3 alumnos de tu grupo.', op:['Esperamos 10 minutos a que lleguen.','Parto a la hora con los que están. Los que llegan se suman.','Los dejo jugando mientras llegan los demás.'], ok:1, fb:'La clase parte a la hora. Esperar castiga a los que llegaron puntuales y enseña que da lo mismo llegar tarde.'},
       {p:'Te quedaste dormido y vas a llegar 15 minutos tarde.', op:['Llego y explico cuando esté allá.','Aviso altiro a Isidora o Diego.','Mejor no voy.'], ok:1, fb:'Avisar con tiempo permite que alguien reciba a tu grupo. Nunca a última hora, nunca sin avisar.'}],
     reto:'Llega 20 minutos antes y parte cada clase a la hora exacta.'},
    {t:'Tu rol', ico:'👕', c:'#DCEBF7', k:'#2D6E94', s:'Instructor, no par. Con la polera celeste estás trabajando y pones la disciplina.',
     si:['Puedes ser cercano y divertido, pero eres el adulto a cargo de su seguridad.','Cada juego tiene un objetivo de la clase. Los juegos bruscos o fuera de lugar se cortan altiro, con buena onda pero firme.','Tu atención está en tu grupo: no en el celular, en tus olas ni conversando con otros adultos.','Llegas aseado, limpio y ordenado. Tu imagen es la imagen de Storm.','Muchos niños sueñan con usar la polera celeste. Lo que haces les enseña más que lo que dices.'],
     no:'Jugar con los niños como uno más, juegos bruscos o tratos de “amigo”.',
     q:[{p:'Antes de entrar, tus alumnos te invitan a tirarse arena y hacerse zancadillas.', op:['Juego un rato, así me gano su confianza.','Lo corto con buena onda y los llevo a calentar.','Los dejo jugar mientras preparo las tablas.'], ok:1, fb:'Eres su instructor, no su par. Los juegos fuera de la clase se cortan altiro: la disciplina también los cuida.'},
       {p:'En el agua, un alumno se pone a botar a sus compañeros de la tabla.', op:['Me río, son niños.','Lo detengo, le explico el peligro y vuelve a la actividad.','Lo saco del agua sin decirle nada.'], ok:1, fb:'Una tabla suelta puede golpear a alguien. Se detiene altiro, se explica por qué y se sigue con la clase.'}],
     reto:'Que cada juego de tu clase tenga un objetivo. Corta altiro los que no.'},
    {t:'Trato', ico:'💬', c:'#FBE0E6', k:'#A63D58', s:'Cada alumno tiene que sentirse visto.',
     si:['Saluda a cada uno por su nombre, al llegar y al despedirte.','Háblales a su altura, mirándolos a los ojos y con calma.','Corrige la conducta, nunca a la persona. Si alguien se porta mal, háblale aparte y con cariño.','Trata a todos por igual: sin favoritos y sin dejar a nadie de lado.'],
     no:'Garabatos, gritos o burlas, aunque sean “en buena”. Comparar a un alumno con otro.',
     q:[{p:'Un niño se cae cinco veces y te dice: “no puedo”.', op:['“Todavía no puedes, sigue intentando.”','“¡Sí puedes! Vamos paso a paso: primero la remada.”','“Mira a tu compañero, él sí puede.”'], ok:1, fb:'Siempre en positivo: “¡Sí puedes!”. Y dale un paso chico que sí pueda lograr ahora.'}],
     reto:'Usa el nombre de cada alumno en cada clase.'},
    {t:'Motivar', ico:'⭐', c:'#FFF1BF', k:'#8A6A00', s:'Creer en ellos es lo que los hace avanzar.',
     si:['Felicita logros concretos: “¡Qué buena remada, metiste el brazo profundo!” vale más que “bien”.','Propón a cada uno un desafío que pueda lograr.','Si a alguien le cuesta, busca otra forma de explicarle. No te rindes.','Llega con buena energía, aunque haga frío o el mar esté difícil.'],
     no:'Apurar a quien tiene miedo o dejar de insistir con quien le cuesta.',
     q:[{p:'Una niña tiene miedo y no quiere entrar al agua.', op:['La llevo igual, ya se le va a pasar.','La escucho, le digo que es normal y la acompaño de a poco.','Que se quede sentada en la arena.'], ok:1, fb:'El miedo es normal. Escúchalo, quédate cerca y avancen de a poco. Si necesitas, pide ayuda a un ayudante.'}],
     reto:'Felicita a cada alumno por algo concreto que hizo bien.'},
    {t:'La clase', ico:'📋', c:'#E1F1E6', k:'#2F7A4C', s:'Una clase planificada se nota.',
     si:['Llega sabiendo qué vas a trabajar con tu grupo.','En la arena: muestras, cada uno lo hace y corriges uno por uno.','Antes de entrar explicas el plan: objetivo, zona y señales.','Cierras en grupo: felicitas y adelantas el próximo desafío.'],
     no:'Improvisar la clase.',
     q:[{p:'Todos los grupos llegan a la arena al mismo tiempo.', op:['Calentamos todos juntos, es más rápido.','Cada grupo calienta separado, con su instructor.','Nos saltamos el calentamiento.'], ok:1, fb:'Cada grupo calienta separado y según su nivel. Nunca todos juntos.'}],
     reto:'Antes de cada clase, define en una frase qué va a aprender tu grupo.'},
    {t:'Seguridad', ico:'🛟', c:'#FCDDD6', k:'#B23A26', s:'Lo primero, siempre.',
     si:['Revisa el mar antes de entrar y define la zona.','Cuenta a tu grupo al llegar, varias veces en el agua, al salir y al entregarlo.','Tus alumnos conocen las señales: puño extendido es “¿estás bien?”, mano en la cabeza es “estoy bien”, brazo moviéndose es “ayuda”.','Llevas siempre tu silbato.'],
     no:'Perder de vista a un alumno, aunque sea un momento.',
     q:[{p:'Estás a cargo y entra un set buenísimo.', op:['Me tomo una ola rápida.','Le pido a un alumno que mire al grupo.','Sigo mirando a mi grupo y los cuento.'], ok:2, fb:'Mientras estás a cargo no surfeas tus propias olas. Tu grupo es tu ola.'}],
     reto:'Cuenta a tu grupo cada vez que entra un set.'},
    {t:'Familias', ico:'👨‍👩‍👧', c:'#ECE3F7', k:'#6447A0', s:'Storm habla con las familias.',
     si:['Saluda y sé amable. Los temas importantes (progreso, conducta, salud, pagos o cambio de grupo) los ve Storm.','No des tu WhatsApp personal ni escribas a las familias por tu cuenta.','Avisa el mismo día cualquier golpe, conducta difícil o algo que te preocupó.','Ningún niño se va solo ni con alguien que no conoces sin que Storm lo sepa.'],
     no:'Defenderte frente a un reclamo o prometer algo en nombre de Storm.',
     q:[{p:'Un apoderado te reclama porque su hijo no avanza.', op:['Le explico que su hijo no hace caso.','Escucho, agradezco y aviso altiro a Isidora o Diego.','Le doy mi WhatsApp para conversarlo.'], ok:1, fb:'“Gracias por contarme, se lo paso altiro a Isidora y Diego.” Escuchar sin discutir, y Storm lo soluciona.'}],
     reto:'Cuéntanos el mismo día cualquier cosa que te haya preocupado.'},
    {t:'Equipo', ico:'🙌', c:'#D9F1EF', k:'#17736E', s:'Sumar, no restar.',
     si:['Ves lo que falta y lo haces sin que te lo pidan: sacar tablas, ayudar con un traje, apoyar otro grupo.','Celebras las olas de todos, no solo las de tu grupo.','Compartes lo que sabes y propones ideas para mejorar.'],
     no:'Decir “no es mi parte” o hablar mal de un compañero.',
     q:[{p:'Terminó tu clase y otro instructor está solo guardando todas las tablas.', op:['Me voy, mi clase ya terminó.','Lo ayudo sin que me lo pida.','Le pido a un alumno que lo ayude.'], ok:1, fb:'En Storm nadie ordena solo. Ver lo que falta y hacerlo es lo que más se nota.'}],
     reto:'Ayuda a otro instructor sin que te lo pida.'},
    {t:'Orden', ico:'🧹', c:'#F0E9DE', k:'#7A5A36', s:'La escuela queda mejor de como la encontramos.',
     si:['Tablas sin arena y guardadas en su lugar, nunca tiradas al sol.','Trajes enjuagados y colgados en su talla.','Escuela barrida y ordenada al terminar tu día.'],
     no:'Irte dejando tablas, trajes o tus cosas tiradas.',
     q:[{p:'Al guardar ves que una tabla tiene un golpe nuevo.', op:['La guardo igual, se ve poco.','Aviso a Isidora o Diego.','La dejo atrás de las otras.'], ok:1, fb:'Una tabla dañada que nadie avisa puede cortar a un alumno. Siempre se avisa.'}],
     reto:'Antes de irte, revisa que todo quede en su lugar.'},
    {t:'Crecer', ico:'🌱', c:'#E5F3D6', k:'#4A7A1C', s:'Siempre hay algo nuevo que aprender del mar y de los demás.',
     si:['Después de cada clase piensa: ¿qué salió bien? ¿qué haría distinto?','Deja notas de tus alumnos en la app: qué lograron y en qué están.','Sigue formándote. Si quieres certificarte en primeros auxilios, rescate o como instructor, cuéntanos y te acompañamos.'],
     no:'Creer que ya lo sabes todo.',
     q:[{p:'Diego te corrige frente al grupo.', op:['Le explico que yo lo hago así.','Escucho, agradezco y lo pruebo.','Me pongo serio el resto de la clase.'], ok:1, fb:'Aceptar una corrección sin ponerse a la defensiva también es enseñar humildad a los niños.'}],
     reto:'Pídele a Isidora o Diego un consejo para tu próxima clase.'}
  ];
  const GKEY = KEY + '-guia';
  const gLeer = () => { try{ const g = JSON.parse(localStorage.getItem(GKEY) || '{}'); return {vistos: g.vistos || [], retos: g.retos || []}; }catch(_){ return {vistos: [], retos: []}; } };
  const gGuardar = g => { try{ localStorage.setItem(GKEY, JSON.stringify(g)); }catch(_){} };
  const gSemana = () => Math.floor((Date.now() / 864e5 + 3) / 7); // cambia cada lunes
  function pintarGuia(pane){
    const g = gLeer(), sem = gSemana(), r = sem % GUIA.length, hecho = g.retos.includes(sem), n = g.vistos.length;
    pane.innerHTML = `<div class='pn-gur' style='--c:${GUIA[r].c};--k:${GUIA[r].k}'>
        <small>Reto de esta semana</small><span class='pn-gur-ico'>${GUIA[r].ico}</span>
        <b>${esc(GUIA[r].reto)}</b>
        <button class='pn-gur-ok${hecho ? ' on' : ''}' data-greto>${hecho ? '✓ ¡Lo cumpliste!' : 'Lo cumplí'}</button>
        ${g.retos.length ? `<em>${g.retos.length} reto${g.retos.length === 1 ? '' : 's'} cumplido${g.retos.length === 1 ? '' : 's'} 🔥</em>` : ''}
      </div>
      <div class='pn-guav'><span>Tu avance</span><b>${n} de ${GUIA.length} temas</b><i><u style='width:${n / GUIA.length * 100}%'></u></i></div>
      <div class='pn-gugr'>${GUIA.map((t, i) => `<button class='pn-gut${g.vistos.includes(i) ? ' ok' : ''}' data-gt='${i}' style='--c:${t.c};--k:${t.k}'><span>${t.ico}</span><b>${esc(t.t)}</b><small>${esc(t.s)}</small></button>`).join('')}</div>
      <div class='pn-guc'><p>“Confíen en sus capacidades: son buenos instructores y tienen mucho por enseñar e inspirar a las nuevas generaciones.”</p><small>Isidora y Diego</small></div>`;
    pane.querySelectorAll('[data-gt]').forEach(b => b.onclick = () => abrirTema(+b.dataset.gt, pane));
    pane.querySelector('[data-greto]').onclick = () => {
      const g = gLeer(); g.retos = g.retos.includes(sem) ? g.retos.filter(x => x !== sem) : g.retos.concat(sem); gGuardar(g); pintarGuia(pane);
      if(g.retos.includes(sem)) festejo(pane.querySelector('[data-greto]'));
    };
  }
  function festejo(el){
    if(!el) return; const r = el.getBoundingClientRect();
    for(let i = 0; i < 14; i++){ const s = document.createElement('i'); s.className = 'pn-guf'; s.textContent = ['🌊','⭐','🔥','🤙'][i % 4];
      s.style.left = (r.left + r.width / 2) + 'px'; s.style.top = (r.top + r.height / 2) + 'px';
      s.style.setProperty('--x', (Math.random() * 220 - 110) + 'px'); s.style.setProperty('--y', (-60 - Math.random() * 140) + 'px');
      document.body.appendChild(s); setTimeout(() => s.remove(), 1000); }
  }
  // Un tema = una serie de tarjetas, como historias.
  function abrirTema(i, pane){
    const t = GUIA[i];
    const cards = [{tipo:'portada'}].concat(t.si.map(x => ({tipo:'punto', x})), [{tipo:'evita'}], t.q.map(q => ({tipo:'quiz', q, resp: -1})), [{tipo:'reto'}]);
    let k = 0;
    const ov = document.createElement('div'); ov.className = 'pn-guo'; ov.style.cssText = `--c:${t.c};--k:${t.k}`;
    document.body.appendChild(ov); document.documentElement.style.overflow = 'hidden';
    const cerrar = () => { ov.remove(); document.documentElement.style.overflow = ''; pintarGuia(pane); };
    const pinta = dir => {
      const c = cards[k], resp = c.resp, Q = c.q, ult = k === cards.length - 1, quiz = c.tipo === 'quiz';
      let body = '';
      if(c.tipo === 'portada') body = `<span class='pn-guo-ico'>${t.ico}</span><h2>${esc(t.t)}</h2><p class='pn-guo-s'>${esc(t.s)}</p>`;
      else if(c.tipo === 'punto') body = `<small>${k} de ${t.si.length}</small><p class='pn-guo-p'>${esc(c.x)}</p>`;
      else if(c.tipo === 'evita') body = `<span class='pn-guo-tag no'>Evita</span><p class='pn-guo-p'>${esc(t.no)}</p>`;
      else if(quiz) body = `<span class='pn-guo-tag'>¿Qué harías?</span><p class='pn-guo-q'>${esc(Q.p)}</p><div class='pn-guo-ops'>${Q.op.map((o, j) => `<button data-op='${j}' class='${resp < 0 ? '' : j === Q.ok ? 'bien' : j === resp ? 'mal' : 'off'}'>${esc(o)}</button>`).join('')}</div>${resp >= 0 ? `<p class='pn-guo-fb'><b>${resp === Q.ok ? '¡Bien! 🙌' : 'Mejor la otra 👀'}</b>${esc(Q.fb)}</p>` : ''}`;
      else body = `<span class='pn-guo-tag ok'>Tu reto</span><p class='pn-guo-p'>${esc(t.reto)}</p>`;
      ov.innerHTML = `<div class='pn-guo-in'>
        <div class='pn-guo-top'><div class='pn-guo-bar'>${cards.map((_, j) => `<i class='${j < k ? 'ya' : j === k ? 'ahora' : ''}'></i>`).join('')}</div><button class='pn-guo-x' aria-label='Cerrar'>✕</button></div>
        <div class='pn-guo-card${dir ? ' in-' + dir : ''}'>${body}</div>
        <div class='pn-guo-nav'>${k ? `<button class='pn-guo-atras' aria-label='Atrás'>‹</button>` : ''}<button class='pn-guo-sig' ${quiz && resp < 0 ? 'disabled' : ''}>${ult ? 'Acepto el reto 🤙' : k === 0 ? 'Empezar' : quiz && resp < 0 ? 'Elige una' : 'Siguiente'}</button></div></div>`;
      ov.querySelector('.pn-guo-x').onclick = cerrar;
      const at = ov.querySelector('.pn-guo-atras'); if(at) at.onclick = () => ir(-1);
      ov.querySelector('.pn-guo-sig').onclick = () => ir(1);
      ov.querySelectorAll('[data-op]').forEach(b => b.onclick = () => { if(c.resp >= 0) return; c.resp = +b.dataset.op; pinta(); });
    };
    const ir = d => {
      const c = cards[k];
      if(d > 0 && c.tipo === 'quiz' && c.resp < 0) return;
      if(d > 0 && k === cards.length - 1){ const g = gLeer(); if(!g.vistos.includes(i)) g.vistos.push(i); gGuardar(g); festejo(ov.querySelector('.pn-guo-sig')); setTimeout(cerrar, 650); return; }
      k = Math.max(0, Math.min(cards.length - 1, k + d)); pinta(d > 0 ? 'der' : 'izq');
    };
    let x0 = null;
    ov.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, {passive:true});
    ov.addEventListener('touchend', e => { if(x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if(Math.abs(dx) > 50) ir(dx < 0 ? 1 : -1); }, {passive:true});
    pinta();
  }
  let fSub = (() => { try{ return sessionStorage.getItem(KEY + '-fsub'); }catch(_){ return null; } })() || 'finanzas';
  function mostrarAcad(){
    if(acad === 'finanzas' && !app.querySelector('.pn-finz')) acad = 'anual';
    const ver = acad === 'verano', fin = acad === 'finanzas', adu = acad === 'adultos', gui = acad === 'guia';
    app.querySelectorAll('[data-acad]').forEach(b => b.classList.toggle('on', b.dataset.acad === acad));
    [...app.children].forEach(el => { if(!el.matches('.pn-head,.pn-sw,.pn-verano,.pn-finz,.pn-adultos,.pn-guia')) el.style.display = (ver || fin || adu || gui) ? 'none' : ''; });
    const pa = app.querySelector('.pn-adultos'); if(pa) pa.hidden = !adu;
    const pg = app.querySelector('.pn-guia'); if(pg){ pg.hidden = !gui; if(gui) pintarGuia(pg); }
    const pv = app.querySelector('.pn-verano'); pv.hidden = !ver;
    const pf = app.querySelector('.pn-finz'); if(pf) pf.hidden = !fin;
    const h1 = app.querySelector('.pn-head h1'); if(h1){ h1.dataset.t = h1.dataset.t || h1.textContent; h1.textContent = ver ? 'Verano 2027' : fin ? 'Finanzas Storm' : adu ? 'Academia de Adultos' : gui ? 'Guía del instructor' : h1.dataset.t; }
    if(ver) loadVerano();
    if(adu) loadAdultos();
    if(fin) mostrarFsub();
  }
  function mostrarFsub(){
    const pf = app.querySelector('.pn-finz'); if(!pf) return;
    try{ sessionStorage.setItem(KEY + '-fsub', fSub); }catch(_){}
    pf.querySelectorAll('[data-fsub]').forEach(b => { b.classList.toggle('on', b.dataset.fsub === fSub || (fSub === 'sueldosv' && b.dataset.fsub === 'gastos')); b.onclick = () => { fSub = b.dataset.fsub; mostrarFsub(); }; });
    pf.querySelectorAll('.pn-fpane').forEach(p => { const v = p.dataset.pane === fSub; if(v && p.hidden){ p.classList.remove('pn-in-anim'); void p.offsetWidth; p.classList.add('pn-in-anim'); } p.hidden = !v; });
    if(fSub === 'gastos') cargarGastos(); else if(fSub === 'sueldosv') cargarSueldosV(); else if(fSub === 'anio') cargarAnio(); else cargarFinanzas();
  }
  const NIV = ['Kids','Iniciante','Progress','Intermedio','Avanzado','Federados'];
  async function loadVerano(){
    const pane = app.querySelector('.pn-verano'); if(!pane) return;
    if(VER) return pintarVerano(pane);
    const viejo = cacheLeer('verano');
    if(viejo){ VER = viejo; pintarVerano(pane); }
    try{
      const r = await (await fetch(API_VERANO, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({}, auth, {accion:'panel'}))})).json();
      if(!r.ok) throw new Error(r.error || 'No se pudo cargar Verano.');
      cacheGuardar('verano', r);
      const igual = viejo && JSON.stringify(viejo) === JSON.stringify(r);
      VER = r; if(!igual && !escribiendo(pane)) pintarVerano(pane);
      cargarNotas().then(() => { if(!escribiendo(pane)) pintarVerano(pane); });
    }catch(x){ if(!viejo) pane.innerHTML = `<div class='pn-msg'>${esc(x.message)}</div>`; }
  }
  // Cuánto va el niño en el mes de la semana elegida: mes completo o cuántas semanas.
  const MES_SEM = {ene:['s1','s2','s3','s4'], feb:['s5','s6','s7','s8']};
  function duracion(a){
    if(!vSem || vSem === 'todas') return '';
    const mes = MES_SEM.ene.includes(vSem) ? MES_SEM.ene : MES_SEM.feb;
    const n = mes.filter(x => a.semanas.includes(x)).length;
    const num = id => Number(id.slice(1)), act = num(vSem), sig = 's' + (act + 1);
    const delMes = a.semanas.filter(x => mes.includes(x)).sort((x, y) => num(x) - num(y));
    const despues = delMes.filter(x => num(x) > act);
    const sigue = delMes.includes(sig) ? `<span class='pn-sig pn-sig--si'>Sigue la semana ${act + 1}</span>`
      : despues.length ? `<span class='pn-sig'>Vuelve la semana ${num(despues[0])}</span>` : `<span class='pn-sig pn-sig--no'>Última semana del mes</span>`;
    const sems = `<span class='pn-sems'>${delMes.map(x => x === vSem ? `<b>S${num(x)}</b>` : `S${num(x)}`).join(' ')}</span>`;
    return (n === 4 ? `<span class='pn-dur pn-dur--mes'>Mes completo</span> ` : `<span class='pn-dur'>${n} semana${n===1?'':'s'}</span> `) + sigue + ' ' + sems + '<br>';
  }

  // Fila de un niño del Verano (Isidora 5-12: ordenado y liviano). Cerrada: nombre, edad, cuánto viene, arriendos y solo los avisos
  // (salud, falta autorización). Al tocarla se abre el detalle: semanas, apoderado, emergencia y botones.
  let vAbierto = '';
  const edadTxt = e => { e = String(e == null ? '' : e).trim(); return !e || e === '0' ? '' : /^\d+$/.test(e) ? e + ' años' : e; };
  const vieneTxt = a => { if(!vSem || vSem === 'todas') return semanasTxt(a.semanas);
    const mes = MES_SEM.ene.includes(vSem) ? MES_SEM.ene : MES_SEM.feb, n = mes.filter(x => a.semanas.includes(x)).length;
    return n === 4 ? 'Mes completo' : n + (n === 1 ? ' semana' : ' semanas'); };
  const semanasTxt = s => [['Enero', MES_SEM.ene], ['Febrero', MES_SEM.feb]].map(([m, ids]) => { const w = ids.filter(x => (s || []).includes(x)); return w.length ? m + ': ' + (w.length === 4 ? 'mes completo' : w.map(x => x.replace('s', 'S')).join(' ')) : ''; }).filter(Boolean).join(' · ');
  // Semana elegida: ¿sigue la próxima, vuelve después o es la última del mes?
  const sigueTxt = a => { if(!vSem || vSem === 'todas' || !a.semanas.includes(vSem)) return '';
    const num = id => Number(id.slice(1)), act = num(vSem), mes = MES_SEM.ene.includes(vSem) ? MES_SEM.ene : MES_SEM.feb;
    const desp = a.semanas.filter(x => mes.includes(x) && num(x) > act).sort((x, y) => num(x) - num(y));
    return a.semanas.includes('s' + (act + 1)) && desp.length ? 'Sigue la semana ' + (act + 1) : desp.length ? 'Vuelve la semana ' + num(desp[0]) : 'Última semana del mes'; };
  const iniciales = n => esc(String(n).split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase());
  function vFila(a, admin, rec){
    const k = 'verano|' + a.nombre, falta = autDe('verano', a.nombre) === null;
    const abierta = vAbierto === a.nombre || vCambio === a.nombre || ntAbierta === a.nombre || autAbierta === k;
    const tel = (admin || rec) && wa(a.telefono), nNotas = notasDe(a.nombre).length;
    const sub = [edadTxt(a.edad), !vSem || vSem === 'todas' ? semanasTxt(a.semanas) : MES_SEM[vSem] ? (w => w.length === 4 ? 'mes completo' : (w.length === 1 ? 'semana ' : 'semanas ') + w.map(x => x.slice(1)).join(', '))(a.semanas.filter(x => MES_SEM[vSem].includes(x)).sort()) : '', (([t, r]) => t && r ? 'tabla y traje' : t ? 'tabla' : r ? 'traje' : '')(vSem && !MES_SEM[vSem] && vSem !== 'todas' ? [conTabla(a, vSem), conTraje(a, vSem)] : [a.tabla, a.traje])].filter(Boolean).map(esc).join(' · ');
    const dato = (t, v) => v ? `<div><small>${t}</small><span>${v}</span></div>` : '';
    return `<div class='pn-vf${abierta ? ' on' : ''}' data-autrow='${esc(k)}' data-vq='${esc(nk(a.nombre))}'>
      <button class='pn-vfh' data-vab='${esc(a.nombre)}' aria-expanded='${abierta}'><span class='pn-vav' data-niv='${esc(a.nivel)}'>${iniciales(a.nombre)}</span>
        <span class='pn-vfn'><b>${esc(a.nombre.split(' ')[0])} <span>${esc(a.nombre.split(' ').slice(1).join(' '))}</span></b><small>${sub}</small>
        <span class='pn-vfa'>${cambioTxt(a) ? `<em class='pn-vup${a.cambio.sube ? '' : ' pn-vup--b'}'>${a.cambio.sube ? '⬆︎ ' : ''}${esc(cambioTxt(a))}</em>` : ''}${a.salud ? `<em class='pn-vw' title='${esc(a.salud)}'>⚠︎ Salud</em>` : ''}${falta ? `<em class='pn-vw pn-vw--aut'>Falta autorización</em>` : ''}${nNotas ? `<em class='pn-vn'>📝 ${nNotas}</em>` : ''}</span></span><i class='pn-vfc'>›</i></button>
      ${abierta ? `<div class='pn-vfd'>
        ${a.salud ? `<p class='pn-vsal'>⚠︎ ${esc(a.salud)}</p>` : ''}
        <div class='pn-vdat'>${cambioTxt(a) ? dato('Cambio de nivel', esc((a.cambio.sube ? 'Subió de ' : 'Pasó de ') + a.cambio.desde + ' a ' + a.nivel + (a.cambio.fecha ? ' el ' + a.cambio.fecha : ''))) : ''}${dato('Semanas', esc(semanasTxt(a.semanas)))}${dato('Esta semana', sigueTxt(a))}
          ${(admin || rec) && a.apoderado ? dato('Apoderado', esc(a.apoderado) + (a.telefono ? `<br><a href='tel:+${wa(a.telefono)}'>${esc(a.telefono)}</a>` : '') + (rec && a.correo ? '<br>' + esc(a.correo) : '')) : ''}
          ${a.emergencia ? dato('Emergencia', esc(a.emergencia) + (a.emergenciaTel ? `<br><a href='tel:+${wa(a.emergenciaTel)}'>${esc(a.emergenciaTel)}</a>` : '')) : ''}</div>
        <div class='pn-vact'>${tel ? `<a class='pn-vwa' target='_blank' rel='noopener' href='https://wa.me/${tel}'>WhatsApp</a>` : ''}${notaBtn(a.nombre)}${falta ? autBtn('verano', a.nombre) : ''}${(admin || rec) && vCambio !== a.nombre ? `<button class='pn-nv' data-cn='${esc(a.nombre)}'>Cambiar nivel</button>` : ''}</div>
        ${vCambio === a.nombre ? `<div class='pn-nvbox'><p>¿A qué nivel pasa <b>${esc(a.nombre.split(' ')[0])}</b>? Hoy está en ${esc(a.nivel)}.</p>
          <div class='pn-nvops'>${NIV.map(x => `<button data-nv='${x}' class='${x===a.nivel?'act':''}${x===vNuevo?' on':''}'${x===a.nivel?' disabled':''}>${x}</button>`).join('')}</div>
          ${vNuevo === 'Federados' ? `<p class='pn-nvfed'>Federados es solo en enero, lunes, miércoles y viernes de 9:00 a 14:00, con máximo 7 por semana.</p>` : ''}
          <label><input type='checkbox' id='pn-nvav' checked> Avisar a la familia en la app</label>
          <button class='pn-nvgo' id='pn-nvgo'${vNuevo?'':' disabled'}>Guardar</button><button class='pn-link' id='pn-nvx'>Cancelar</button></div>` : ''}${falta ? autBox('verano', a.nombre) : ''}${notaBox(a.nombre, 'Verano')}</div>` : ''}</div>`;
  }
  // ---------- Avisos a las familias del Verano, con fotos (Isidora 13-12) ----------
  // El instructor a cargo avisa a SU grupo (Diego → Federados) para hoy o para mañana. Isidora y la recepción, a cualquier grupo o a todos,
  // y también un mensaje general (se ve solo hoy, hoy y mañana o toda la semana). Hasta 4 fotos: se achican en el celular y se guardan en la app (/api/fotos). Llega al celular y sale en Mi clase.
  const INI_SEM = {s1:'2027-01-04', s2:'2027-01-11', s3:'2027-01-18', s4:'2027-01-25', s5:'2027-02-01', s6:'2027-02-08', s7:'2027-02-15', s8:'2027-02-22'};
  const isoMas = n => new Intl.DateTimeFormat('en-CA', {timeZone:'America/Santiago', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date(Date.now() + n * 864e5));
  const semDe = f => { const d = new Date(f + 'T12:00:00Z'); if(d.getUTCDay() === 0 || d.getUTCDay() === 6) return ''; return Object.keys(INI_SEM).find(id => { const x = (d - new Date(INI_SEM[id] + 'T12:00:00Z')) / 864e5; return x >= 0 && x < 5; }) || ''; };
  const horaChile = () => +new Intl.DateTimeFormat('en-GB', {timeZone:'America/Santiago', hour:'numeric', hour12:false}).format(new Date());
  let vm = {abierto:false, grupos:[], cuando:'', dias:7, texto:'', fotos:[], estado:'', error:'', listo:''};
  const vmPuede = v => v.rol !== 'instructor' || !!v.recepcion;
  const vmMios = v => (v.miGrupo || []).filter(g => NIV.includes(g));
  // Niños que reciben el aviso (los del grupo que vienen ese día; general = todos los inscritos del grupo)
  function vmNinos(v){
    const gs = vm.grupos, f = vm.cuando === 'hoy' ? isoMas(0) : vm.cuando === 'manana' ? isoMas(1) : '', s = f ? semDe(f) : '';
    if(f && !s) return null;
    return (v.alumnos || []).filter(a => (gs.includes('Todos') || gs.includes(a.nivel)) && (!s || a.semanas.includes(s))).length;
  }
  const DIAS_C = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  const diaTxt = n => { const f = isoMas(n), d = new Date(f + 'T12:00:00Z'); return DIAS_C[d.getUTCDay()] + ' ' + d.getUTCDate(); };
  function vmCard(v){
    const puede = vmPuede(v), mios = vmMios(v);
    if(!puede && !mios.length) return '';
    if(!vm.cuando) vm.cuando = horaChile() < 13 ? 'hoy' : 'manana';
    if(!vm.grupos.length && !puede) vm.grupos = mios.slice();
    const ult = (v.mensajes || []);
    if(!vm.abierto) return `<div class='pn-card pn-vm'><div class='pn-vmh'><div><h3>Avisar a las familias</h3><p class='pn-sub'>${puede ? 'A un grupo o a todos, con fotos.' : 'A tu grupo ' + esc(mios.join(' y ')) + ', para hoy o mañana, con fotos.'}</p></div><button class='pn-go' data-vm-abrir>Escribir aviso</button></div>
      ${vm.listo ? `<div class='pn-ok' style='margin:12px 0 0'>${esc(vm.listo)}</div>` : ''}${ult.length ? vmLista(ult.slice(0, 3)) : ''}</div>`;
    const n = vmNinos(v), gsOp = puede ? NIV.filter(g => (v.alumnos || []).some(a => a.nivel === g)).concat('Todos') : mios;
    const cuandos = [['hoy', 'Hoy · ' + diaTxt(0)], ['manana', 'Mañana · ' + diaTxt(1)]].concat(puede ? [['general', 'General · todos los inscritos']] : []);
    const env = vm.estado === 'enviando' || vm.estado === 'subiendo';
    return `<div class='pn-card pn-vm'><h3>Avisar a las familias</h3>
      ${gsOp.length > 1 ? `<p class='pn-vml'>Grupo</p><div class='pn-gsel'>${gsOp.map(g => `<button class='pn-gbtn${vm.grupos.includes(g) ? ' on' : ''}' data-vm-g='${esc(g)}'>${esc(g)}</button>`).join('')}</div>` : `<p class='pn-vml'>Grupo <b>${esc(gsOp[0])}</b></p>`}
      <p class='pn-vml'>¿Para cuándo?</p><div class='pn-gsel'>${cuandos.map(([k, t]) => `<button class='pn-gbtn${vm.cuando === k ? ' on' : ''}' data-vm-c='${k}'>${esc(t)}</button>`).join('')}</div>
      ${vm.cuando === 'general' ? `<p class='pn-vml'>¿Hasta cuándo se ve en Mi clase?</p><div class='pn-gsel'>${[[0, 'Solo hoy'], [1, 'Hoy y mañana'], [7, 'Toda la semana']].map(([k, t]) => `<button class='pn-gbtn${vm.dias === k ? ' on' : ''}' data-vm-d='${k}'>${t}</button>`).join('')}</div>` : ''}
      <textarea class='pn-ta' maxlength='800' data-vm-t placeholder='${vm.cuando === 'manana' ? 'Ej: Mañana nos juntamos 8:30 en la escuela. Vamos a surfear a Punta de Lobos, traigan colación.' : 'Ej: Hoy el mar está grande: nos quedamos en la playa chica. ¡Nos vemos a las 9:00!'}'>${esc(vm.texto)}</textarea>
      <div class='pn-vmf'>${vm.fotos.map((f, i) => `<div class='pn-vmft'><img src='${f}' alt=''><button data-vm-x='${i}' aria-label='Quitar foto'>×</button></div>`).join('')}
        ${vm.fotos.length < 4 ? `<label class='pn-vmadd'><input type='file' accept='image/*' multiple data-vm-file hidden><span>＋</span>${vm.fotos.length ? 'Otra foto' : 'Agregar fotos'}</label>` : ''}</div>
      <p class='pn-vmn'>${!vm.grupos.length ? 'Elige el grupo.' : n === null ? (vm.cuando === 'hoy' ? 'Hoy' : 'Mañana') + ' no hay Academia de Verano.' : n === 0 ? 'No hay niños de ' + esc(vm.grupos.join(', ')) + (vm.cuando === 'general' ? ' inscritos.' : vm.cuando === 'hoy' ? ' hoy.' : ' mañana.') : `Le llega a las familias de <b>${n} niño${n === 1 ? '' : 's'}</b> en la app y lo ven en Mi clase.`}</p>
      ${vm.error ? `<div class='pn-msg'>${esc(vm.error)}</div>` : ''}
      <div class='pn-vmb'><button class='pn-go pn-save' data-vm-go${env ? ' disabled' : ''}>${vm.estado === 'subiendo' ? 'Subiendo fotos…' : vm.estado === 'enviando' ? 'Enviando…' : vm.estado === 'confirmar' ? '¿Enviar a ' + esc(vm.grupos.join(', ')) + '?' : 'Enviar aviso'}</button><button class='pn-link' data-vm-cerrar${env ? ' disabled' : ''}>Cancelar</button></div>
      ${ult.length ? vmLista(ult.slice(0, 5)) : ''}</div>`;
  }
  function vmLista(ms){
    return `<p class='pn-vml' style='margin-top:16px'>Últimos avisos</p>` + ms.map(m => `<div class='pn-vmm'><small>${esc(m.cuando)} · ${esc(m.grupo)} · ${esc(m.de)} · ${esc(m.enviado)}${m.familias ? ' · ' + m.familias + ' familia' + (m.familias === 1 ? '' : 's') : ''}</small>${m.mensaje ? `<p>${esc(m.mensaje)}</p>` : ''}${(m.fotos || []).length ? `<div class='pn-vmfs'>${m.fotos.map(u => `<a href='${esc(u)}' target='_blank' rel='noopener'><img src='${esc(u)}' alt='' loading='lazy'></a>`).join('')}</div>` : ''}</div>`).join('');
  }
  // Foto achicada (lado mayor 1600 px, JPEG): pesa ~200-400 KB aunque venga de la cámara.
  function achicar(file){
    return new Promise((ok, mal) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const hacer = (max, q) => { const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
          const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); };
        let d = hacer(1600, 0.82); if(d.length > 1100000) d = hacer(1280, 0.72); if(d.length > 1100000) d = hacer(1024, 0.65);
        URL.revokeObjectURL(url); ok(d);
      };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('Esa foto no se pudo abrir. Prueba con otra.')); };
      img.src = url;
    });
  }
  async function subirFoto(data){
    if(VM_DEMO) return {id:'', url:data};
    const r = await (await fetch('/api/fotos', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(Object.assign({}, auth, {foto:data}))})).json();
    if(!r.ok) throw new Error(r.error || 'No se pudo subir la foto.');
    return r;
  }
  let VM_DEMO = false;
  function bindVm(pane, v, redo){
    const box = pane.querySelector('.pn-vm'); if(!box) return;
    const pinta = () => { const t = box.querySelector('[data-vm-t]'); if(t) vm.texto = t.value; redo(); };
    const a = box.querySelector('[data-vm-abrir]'); if(a) a.onclick = () => { vm.abierto = true; vm.listo = ''; redo(); const t = pane.querySelector('[data-vm-t]'); if(t) t.focus(); };
    const c = box.querySelector('[data-vm-cerrar]'); if(c) c.onclick = () => { vm.abierto = false; vm.estado = ''; vm.error = ''; redo(); };
    const ta = box.querySelector('[data-vm-t]'); if(ta) ta.oninput = () => { vm.texto = ta.value; if(vm.estado === 'confirmar'){ vm.estado = ''; const g = box.querySelector('[data-vm-go]'); if(g) g.textContent = 'Enviar aviso'; } };
    box.querySelectorAll('[data-vm-g]').forEach(b => b.onclick = () => { const g = b.dataset.vmG;
      vm.grupos = g === 'Todos' ? (vm.grupos.includes('Todos') ? [] : ['Todos']) : (vm.grupos.includes(g) ? vm.grupos.filter(x => x !== g) : vm.grupos.filter(x => x !== 'Todos').concat(g));
      vm.estado = ''; vm.error = ''; pinta(); });
    box.querySelectorAll('[data-vm-c]').forEach(b => b.onclick = () => { vm.cuando = b.dataset.vmC; vm.estado = ''; vm.error = ''; pinta(); });
    box.querySelectorAll('[data-vm-d]').forEach(b => b.onclick = () => { vm.dias = +b.dataset.vmD; vm.estado = ''; pinta(); });
    box.querySelectorAll('[data-vm-x]').forEach(b => b.onclick = () => { vm.fotos.splice(+b.dataset.vmX, 1); vm.estado = ''; pinta(); });
    const fi = box.querySelector('[data-vm-file]');
    if(fi) fi.onchange = async () => {
      const fs = [...fi.files].slice(0, 4 - vm.fotos.length); vm.error = '';
      for(const f of fs){ try{ vm.fotos.push(await achicar(f)); }catch(x){ vm.error = x.message; } }
      vm.estado = ''; pinta();
    };
    const go = box.querySelector('[data-vm-go]');
    if(go) go.onclick = async () => {
      vm.texto = (box.querySelector('[data-vm-t]') || {}).value || vm.texto;
      const n = vmNinos(v);
      if(!vm.grupos.length){ vm.error = 'Elige el grupo.'; return pinta(); }
      if(vm.texto.trim().length < 3 && !vm.fotos.length){ vm.error = 'Escribe el aviso.'; return pinta(); }
      if(!n){ vm.error = n === null ? (vm.cuando === 'hoy' ? 'Hoy' : 'Mañana') + ' no hay Academia de Verano.' : 'No hay niños de ' + vm.grupos.join(', ') + (vm.cuando === 'general' ? ' inscritos.' : vm.cuando === 'hoy' ? ' hoy.' : ' mañana.'); return pinta(); }
      if(vm.estado !== 'confirmar'){ vm.estado = 'confirmar'; vm.error = ''; return pinta(); }
      vm.error = ''; vm.estado = vm.fotos.length ? 'subiendo' : 'enviando'; pinta();
      try{
        vm.idem = vm.idem || (Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
        const subidas = []; for(const f of vm.fotos) subidas.push(await subirFoto(f));
        vm.estado = 'enviando'; redo();
        const body = Object.assign({}, auth, {accion:'mensaje', grupos: vm.grupos, cuando: vm.cuando, dias: vm.dias, mensaje: vm.texto.trim(), fotos: subidas.map(s => s.id), idem: vm.idem});
        const r = VM_DEMO ? {ok:true, familias:n, mensajes:[{cuando: vm.cuando === 'hoy' ? 'Para hoy' : vm.cuando === 'manana' ? 'Para mañana' : 'General · ' + (vm.dias === 0 ? 'solo ese día' : vm.dias === 1 ? 'ese día y el siguiente' : 'una semana'), grupo: vm.grupos.join(', '), de: v.yo || 'Storm', enviado:'Recién', mensaje: vm.texto.trim(), fotos: subidas.map(s => s.url), familias:n}].concat(v.mensajes || [])}
          : await (await fetch(API_VERANO, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(body)})).json();
        if(!r.ok) throw new Error(/acci[oó]n desconocida/i.test(r.error || '') ? 'Todavía falta pegar el programa nuevo del Verano. Apenas Isidora lo pegue, esto funciona.' : (r.error || 'No se pudo enviar el aviso.'));
        if(r.mensajes){ v.mensajes = r.mensajes; if(VER === v && !VM_DEMO) cacheGuardar('verano', v); }
        vm = {abierto:false, grupos: vmPuede(v) ? [] : vmMios(v), cuando:'', dias:7, texto:'', fotos:[], estado:'', error:'', listo:'Enviado a ' + r.familias + ' familia' + (r.familias === 1 ? '' : 's') + ' ✓'};
        redo();
      }catch(x){ vm.estado = ''; vm.error = /failed to fetch|load failed|network/i.test(x.message) ? 'Sin conexión. Revisa la señal y vuelve a tocar Enviar.' : x.message; redo(); }
    };
  }
  // Vista previa sin código (?demo=1&vista=avisos en *.storm-app.pages.dev): así lo ve Diego (o Isidora). No manda nada.
  // Foto de ejemplo para la vista previa (mar y olas dibujados, sin subir nada).
  function fotoDemo(){
    const c = document.createElement('canvas'); c.width = 900; c.height = 600; const x = c.getContext('2d');
    let g = x.createLinearGradient(0, 0, 0, 300); g.addColorStop(0, '#9fd3e6'); g.addColorStop(1, '#e8f4f2'); x.fillStyle = g; x.fillRect(0, 0, 900, 300);
    g = x.createLinearGradient(0, 260, 0, 600); g.addColorStop(0, '#2f7f8f'); g.addColorStop(1, '#174b57'); x.fillStyle = g; x.fillRect(0, 260, 900, 340);
    x.fillStyle = '#f4d58d'; x.beginPath(); x.arc(720, 110, 46, 0, 7); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 6;
    for(let k = 0; k < 5; k++){ x.beginPath(); for(let i = 0; i <= 900; i += 10) x.lineTo(i, 320 + k * 55 + Math.sin(i / 60 + k) * 10); x.stroke(); }
    x.fillStyle = '#e9d9b5'; x.fillRect(0, 560, 900, 40);
    return c.toDataURL('image/jpeg', 0.8);
  }
  function demoAvisos(el){
    VM_DEMO = true; app = el; acad = 'verano';
    const nombres = [['Agustín Pérez','Federados',['s1','s2','s3','s4']],['Florencia Rojas','Federados',['s1','s2']],['Benjamín Silva','Federados',['s1','s2','s3','s4']],['Josefa Muñoz','Federados',['s2','s3']],['Tomás Díaz','Federados',['s1']],['Martina Soto','Avanzado',['s1','s2']],['Lucas Vera','Intermedio',['s1']],['Emilia Contreras','Kids',['s1','s5']],['Vicente Torres','Iniciante',['s2','s3']],['Sofía Reyes','Progress',['s1','s2','s3','s4']]];
    // La vista previa hace como si "hoy" fuera el martes 5 de enero (semana 1), para que se vean niños.
    const base = {ok:true, total:nombres.length, tablas:3, trajes:2, niveles:[{nivel:'Federados', n:5}], semanas:Object.keys(INI_SEM).map(id => ({id, nombre:'Semana ' + id.slice(1), fechas:'', n:1})),
      aCargo:{Federados:'Diego'}, alumnos: nombres.map(([nombre, nivel, semanas]) => ({nombre, nivel, semanas, edad:'14', tabla:false, traje:false, salud:''})),
      mensajes:[{cuando:'Para mañana', grupo:'Federados', de:'Diego', enviado:'Ayer 19:10', familias:4, mensaje:'Mañana nos juntamos 8:30 en la escuela y vamos a surfear a Punta de Lobos. Traigan colación y agua.', fotos:[fotoDemo()]}]};
    const como = quien => {
      const v = JSON.parse(JSON.stringify(base));
      if(quien === 'diego'){ v.rol = 'instructor'; v.miGrupo = ['Federados']; v.yo = 'Diego'; } else { v.rol = 'admin'; v.miGrupo = []; v.yo = 'Isidora'; }
      vm = {abierto:true, grupos: quien === 'diego' ? ['Federados'] : [], cuando:'', dias:7, texto:'', fotos:[], estado:'', error:'', listo:''};
      const redo = () => { el.innerHTML = `<div class='pn-vdemo'><p>Vista previa · no se manda nada. ${['diego','isidora'].map(k => `<button class='pn-gbtn${k === quien ? ' on' : ''}' data-como='${k}'>Como ${k === 'diego' ? 'Diego' : 'Isidora'}</button>`).join('')}</p></div><div class='pn-verano'>${vmCard(v)}</div>`;
        el.querySelectorAll('[data-como]').forEach(b => b.onclick = () => como(b.dataset.como));
        bindVm(el.querySelector('.pn-verano'), v, redo); };
      redo();
    };
    // "hoy" = martes 5 de enero 2027 (10:00) solo en la vista previa
    const T = Date.UTC(2027, 0, 5, 13) - Date.now(), D0 = Date.now; Date.now = () => D0() + T;
    como('diego');
  }
  // ---------- Tablas y trajes por semana (Isidora 20-12) ----------
  // Por semana: cuántas tablas y trajes hay que tener listos y qué niños los arriendan (todos los niveles). Con el mes elegido, una línea por semana.
  // tablaSem/trajeSem: semanas en que arrienda (programa Verano 20-dic). Sin eso, se usa "arrienda" en todas sus semanas.
  let vEqAb = false;
  const conTabla = (a, s) => a.tablaSem ? a.tablaSem.includes(s) : !!a.tabla && a.semanas.includes(s);
  const conTraje = (a, s) => a.trajeSem ? a.trajeSem.includes(s) : !!a.traje && a.semanas.includes(s);
  const nTxt = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
  function vEquipo(v, soloMio){
    const al = v.alumnos || [], ord = (a, b) => NIV.indexOf(a.nivel) - NIV.indexOf(b.nivel) || a.nombre.localeCompare(b.nombre);
    if(MES_SEM[vSem]){
      const filas = v.semanas.filter(s => MES_SEM[vSem].includes(s.id)).map(s => { const t = al.filter(a => conTabla(a, s.id)).length, r = al.filter(a => conTraje(a, s.id)).length;
        return `<button class='pn-veqs' data-vs='${s.id}'><b>Semana ${esc(s.id.slice(1))}</b><small>${esc(s.fechas)}</small><span>${nTxt(t, 'tabla', 'tablas')} · ${nTxt(r, 'traje', 'trajes')}</span><i>›</i></button>`; }).join('');
      return `<div class='pn-card pn-veq'><h3>Tablas y trajes por semana</h3><p class='pn-sub'>Toca una semana para ver los nombres.</p>${filas}</div>`;
    }
    if(!vSem || vSem === 'todas') return '';
    const s = vSem, ninos = al.filter(a => conTabla(a, s) || conTraje(a, s)).sort(ord);
    const t = ninos.filter(a => conTabla(a, s)).length, r = ninos.filter(a => conTraje(a, s)).length;
    return `<div class='pn-card pn-veq${vEqAb ? ' on' : ''}'><button class='pn-veqh' data-veq aria-expanded='${vEqAb}'><span><b>Tablas y trajes</b><small>Semana ${esc(s.slice(1))} · ${soloMio ? 'tu grupo' : 'todos los niveles'}</small></span>
        <span class='pn-veqn'><b>${t}</b> ${t === 1 ? 'tabla' : 'tablas'}</span><span class='pn-veqn'><b>${r}</b> ${r === 1 ? 'traje' : 'trajes'}</span><i>›</i></button>
      ${vEqAb ? (ninos.length ? `<div class='pn-veql'>${ninos.map(a => `<div><i data-niv='${esc(a.nivel)}'></i><b>${esc(a.nombre)}</b><small>${esc(a.nivel)}</small><span>${conTabla(a, s) && conTraje(a, s) ? 'Tabla y traje' : conTabla(a, s) ? 'Tabla' : 'Traje'}</span></div>`).join('')}</div>`
        : `<p class='pn-empty'>Nadie arrienda tabla ni traje esta semana.</p>`) : ''}</div>`;
  }
  // Vista previa sin código (Isidora 20-12): ?demo=1&vista=equipo. Niños de ejemplo, como lo ve la recepción (sin plata). No guarda nada.
  function demoEquipo(el){
    VM_DEMO = true; app = el; acad = 'verano'; pintarVerano.aut = 1;
    const S = (...n) => n.map(x => 's' + x), E = S(1, 2, 3, 4);
    const ninos = [['Agustín Pérez','Federados',E,[],[]],['Florencia Rojas','Avanzado',S(1,2),S(1,2),S(1,2)],['Martina Soto','Avanzado',E,[],E],['Lucas Vera','Intermedio',S(1,3),S(1),S(1,3)],
      ['Benjamín Silva','Intermedio',E,E,E],['Sofía Reyes','Progress',E,E,[]],['Vicente Torres','Iniciante',S(1,2,5),S(1,2,5),S(1,2,5)],['Josefa Muñoz','Iniciante',S(2,3),S(2,3),S(2,3)],
      ['Tomás Díaz','Iniciante',S(1),[],S(1)],['Emilia Contreras','Kids',S(1,5),[],S(1,5)],['Amanda Fuentes','Kids',E,[],E],['Pedro Lagos','Progress',S(5,6,7,8),S(5,6,7,8),[]]];
    const fechas = {s1:'4 al 8 ene', s2:'11 al 15 ene', s3:'18 al 22 ene', s4:'25 al 29 ene', s5:'1 al 5 feb', s6:'8 al 12 feb', s7:'15 al 19 feb', s8:'22 al 26 feb'};
    const alumnos = ninos.map(([nombre, nivel, semanas, tablaSem, trajeSem]) => ({nombre, nivel, semanas, tablaSem, trajeSem, tabla:!!tablaSem.length, traje:!!trajeSem.length, edad:'11', salud:''}));
    VER = {ok:true, rol:'instructor', recepcion:true, miGrupo:[], mensajes:[], total:alumnos.length, tablas:alumnos.filter(a => a.tabla).length, trajes:alumnos.filter(a => a.traje).length,
      niveles:NIV.map(n => ({nivel:n, n:alumnos.filter(a => a.nivel === n).length})).filter(x => x.n), aCargo:{},
      semanas:Object.keys(INI_SEM).map(id => ({id, nombre:'Semana ' + id.slice(1), fechas:fechas[id], n:alumnos.filter(a => a.semanas.includes(id)).length})), alumnos};
    vSem = 's1'; vEqAb = true;
    el.innerHTML = `<div class='pn-vdemo'><p>Vista previa con niños de ejemplo · no se guarda nada.</p></div><div class='pn-verano'></div>`;
    pintarVerano(el.querySelector('.pn-verano'));
  }
  // Isidora 30-12: cada instructor ve en el Verano SOLO su grupo (pestaña Equipo de la Anual, columna E "A cargo Verano") y sus niños.
  // La recepción e Isidora siguen viendo todo. El programa Verano ya manda solo esos niños; esto lo asegura igual en la app.
  function vSoloMio(V){
    const m = V.miGrupo || [], al = (V.alumnos || []).filter(a => m.includes(a.nivel));
    return Object.assign({}, V, {alumnos: al, total: al.length, tablas: al.filter(a => a.tabla).length, trajes: al.filter(a => a.traje).length,
      niveles: NIV.map(n => ({nivel:n, n:al.filter(a => a.nivel === n).length})).filter(x => x.n),
      semanas: (V.semanas || []).map(s => Object.assign({}, s, {n: al.filter(a => a.semanas.includes(s.id)).length, cupo: null}))});
  }
  // Niño que cambió de nivel hace poco (pestaña "Cambios de nivel", últimos 30 días): el instructor lo ve marcado en su lista.
  const cambioTxt = a => a.cambio && a.cambio.desde ? (a.cambio.sube ? 'Subió de ' : 'Viene de ') + a.cambio.desde : '';
  // Vista previa sin código (Isidora 30-12): ?demo=1&vista=grupo. Cómo ve cada instructor su grupo del Verano. Niños de ejemplo, no guarda nada.
  function demoGrupo(el){
    VM_DEMO = true; app = el; acad = 'verano'; pintarVerano.aut = 1;
    const S = (...n) => n.map(x => 's' + x), E = S(1, 2, 3, 4);
    const ninos = [['Emilia Contreras','Kids',S(1,5)],['Amanda Fuentes','Kids',E],['Vicente Torres','Iniciante',S(1,2,5)],['Josefa Muñoz','Iniciante',S(1,3)],['Tomás Díaz','Iniciante',S(1)],
      ['Sofía Reyes','Progress',E],['Pedro Lagos','Progress',S(1,2)],['Lucas Vera','Intermedio',S(1,3),{desde:'Progress', fecha:'6-ene', sube:true}],['Benjamín Silva','Intermedio',E],
      ['Florencia Rojas','Avanzado',S(1,2)],['Martina Soto','Avanzado',E,{desde:'Intermedio', fecha:'5-ene', sube:true}],['Agustín Pérez','Federados',E]];
    const fechas = {s1:'4 al 8 ene', s2:'11 al 15 ene', s3:'18 al 22 ene', s4:'25 al 29 ene', s5:'1 al 5 feb', s6:'8 al 12 feb', s7:'15 al 19 feb', s8:'22 al 26 feb'};
    const alumnos = ninos.map(([nombre, nivel, semanas, cambio]) => ({nombre, nivel, semanas, tablaSem:[], trajeSem:[], tabla:false, traje:false, edad:'11', salud:'', ...(cambio ? {cambio} : {})}));
    const aCargo = {Kids:'Celeste Alvarez', Iniciante:'Emerson Donoso y Esteban Lobos', Progress:'Artemio Espinoza y Jean Marie Perramant', Intermedio:'Iñaki Maturana y Juan Manuel', Avanzado:'Francisco Jara', Federados:'Diego Téllez'};
    const quienes = [['Iñaki','Intermedio'],['Francisco','Avanzado'],['Artemio','Progress'],['Celeste','Kids'],['Isidora','']];
    const avisos = {Iñaki:'⬆️ Lucas Vera sube a tu grupo · Lucas pasó de Progress a Intermedio. Ya está en tu lista de Intermedio.', Artemio:'Lucas Vera pasó a Intermedio · Ya no está en tu lista de Progress.',
      Francisco:'⬆️ Martina Soto sube a tu grupo · Martina pasó de Intermedio a Avanzado. Ya está en tu lista de Avanzado.'};
    const como = q => {
      const [nom, g] = quienes.find(x => x[0] === q);
      VER = {ok:true, rol: g ? 'instructor' : 'admin', miGrupo: g ? [g] : [], mensajes:[], total:alumnos.length, tablas:0, trajes:0, recaudado:0, ultimos:[], revisar:[],
        niveles:NIV.map(n => ({nivel:n, n:alumnos.filter(a => a.nivel === n).length})).filter(x => x.n), aCargo,
        semanas:Object.keys(INI_SEM).map(id => ({id, nombre:'Semana ' + id.slice(1), fechas:fechas[id], n:alumnos.filter(a => a.semanas.includes(id)).length})), alumnos};
      vSem = 's1'; vNiv = g; vAbierto = '';
      el.innerHTML = `<div class='pn-vdemo'><p>Vista previa con niños de ejemplo · no se guarda nada.<br>${quienes.map(([k]) => `<button class='pn-gbtn${k === q ? ' on' : ''}' data-como='${k}'>Como ${k}</button>`).join('')}</p>
        ${avisos[q] ? `<p><small>Aviso que le llegó al celular:</small><br><b>${esc(avisos[q])}</b></p>` : ''}</div><div class='pn-verano'></div>`;
      el.querySelectorAll('[data-como]').forEach(b => b.onclick = () => como(b.dataset.como));
      pintarVerano(el.querySelector('.pn-verano'));
    };
    como('Iñaki');
  }
  // ---------- Qué toca hoy (Isidora 30-12) ----------
  // Arriba del Verano: cada instructor ve qué hace hoy su grupo (de la pestaña "Semana tipo" de la planilla Verano)
  // y la recepción e Isidora ven lo de todos los grupos, con quién está a cargo. Si hoy no hay academia, muestra el próximo día.
  const DSEM_V = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'], MES_V = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const sinTv = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  let vHoyDia = '', vHoyBase = ''; // vHoyBase: fecha de "hoy" (la vista previa la fija)
  const isoSuma = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  function tocaDia(v, f, grupos){
    const st = v.semanaTipo || {}, sem = semDe(f), dia = DSEM_V[new Date(f + 'T12:00:00Z').getUTCDay()];
    if(!sem) return [];
    return grupos.map(n => { const x = ((st[n] || {}).dias || []).find(z => sinTv(z.dia) === sinTv(dia));
      if(!x || !x.que || /^sin\b/i.test(sinTv(x.que))) return null;
      const ninos = (v.alumnos || []).filter(a => a.nivel === n && a.semanas.includes(sem)).length;
      return {nivel: n, que: x.que, horario: (st[n] || {}).horario || '', ninos, cargo: (v.aCargo || {})[n] || ''}; }).filter(x => x && x.ninos);
  }
  function hoyCard(v, soloMio){
    if(!v.semanaTipo || !Object.keys(v.semanaTipo).length) return '';
    const grupos = soloMio ? NIV.filter(n => (v.miGrupo || []).includes(n)) : NIV, hoy = vHoyBase || hoyChile();
    const dias = []; for(let i = 0; i < 60 && dias.length < 2; i++){ const f = isoSuma(hoy, i); if(tocaDia(v, f, grupos).length) dias.push(f); }
    if(!dias.length) return '';
    if(!dias.includes(vHoyDia)) vHoyDia = dias[0];
    const nombre = f => { const d = new Date(f + 'T12:00:00Z'), k = f === hoy ? 'Hoy' : f === isoSuma(hoy, 1) ? 'Mañana' : DSEM_V[d.getUTCDay()];
      return {tab: k === 'Hoy' || k === 'Mañana' ? k : k + ' ' + d.getUTCDate(), largo: (k === 'Hoy' || k === 'Mañana' ? k + ' ' + DSEM_V[d.getUTCDay()].toLowerCase() : k) + ' ' + d.getUTCDate() + ' de ' + MES_V[d.getUTCMonth()]}; };
    const n = nombre(vHoyDia), hora = h => esc(String(h).replace(/\s*hrs?\.?$/i, ''));
    // Isidora 30-12: sin "Surf +" (todos surfean) y los grupos que hacen lo mismo, juntos en una línea.
    const act = q => { const t = String(q).replace(/^\s*surf\s*\+\s*/i, '').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Surf'; };
    const toca = [];
    tocaDia(v, vHoyDia, grupos).forEach(t => { const a = act(t.que), j = toca.find(x => sinTv(x.que) === sinTv(a) && x.horario === t.horario);
      if(j){ j.niveles.push(t.nivel); j.ninos += t.ninos; if(t.cargo) j.cargos.push(t.cargo); } else toca.push({que: a, horario: t.horario, ninos: t.ninos, niveles: [t.nivel], cargos: t.cargo ? [t.cargo] : []}); });
    // Isidora 30-12: solo los grupos y la actividad (sin hora, niños ni instructores).
    const fila = t => `<div class='pn-hoyv__g'><span class='pn-hoyv__d'>${t.niveles.map(x => `<i data-niv='${esc(x)}'></i>`).join('')}</span><div><b>${soloMio ? '' : esc(t.niveles.join(' + ')) + ' · '}${esc(t.que)}</b></div></div>`;
    return `<div class='pn-card pn-hoyv'><div class='pn-hoyv__h'><h3>${esc(n.largo)}</h3>${dias.length > 1 ? `<div class='pn-hoyv__t'>${dias.map(f => `<button data-vhoy='${f}' class='${f === vHoyDia ? 'on' : ''}'>${esc(nombre(f).tab)}</button>`).join('')}</div>` : ''}</div>
      <p class='pn-sub'>${soloMio ? 'Te toca' : 'Lo que hace cada grupo'}</p>${toca.map(fila).join('')}</div>`;
  }
  // Vista previa sin código (Isidora 30-12): ?demo=1&vista=hoy. "Hoy" = lunes 4 de enero 2027. Niños y semana tipo de ejemplo, no guarda nada.
  function demoHoy(el){
    VM_DEMO = true; app = el; acad = 'verano'; pintarVerano.aut = 1; vHoyBase = '2027-01-04';
    const S = (...n) => n.map(x => 's' + x), E = S(1, 2, 3, 4);
    const ninos = [['Emilia Contreras','Kids',S(1,5)],['Amanda Fuentes','Kids',E],['Rosa Ide','Kids',S(1)],['Vicente Torres','Iniciante',S(1,2,5)],['Josefa Muñoz','Iniciante',S(1,3)],['Tomás Díaz','Iniciante',S(1)],
      ['Sofía Reyes','Progress',E],['Pedro Lagos','Progress',S(1,2)],['Lucas Vera','Intermedio',S(1,3)],['Benjamín Silva','Intermedio',E],['Florencia Rojas','Avanzado',S(1,2)],['Martina Soto','Avanzado',E],['Agustín Pérez','Federados',E],['Clara Núñez','Federados',E]];
    const fechas = {s1:'4 al 8 ene', s2:'11 al 15 ene', s3:'18 al 22 ene', s4:'25 al 29 ene', s5:'1 al 5 feb', s6:'8 al 12 feb', s7:'15 al 19 feb', s8:'22 al 26 feb'};
    const alumnos = ninos.map(([nombre, nivel, semanas]) => ({nombre, nivel, semanas, tablaSem:[], trajeSem:[], tabla:false, traje:false, edad:'11', salud:''}));
    const aCargo = {Kids:'Celeste Alvarez', Iniciante:'Emerson Donoso y Esteban Lobos', Progress:'Artemio Espinoza y Jean Marie Perramant', Intermedio:'Iñaki Maturana y Juan Manuel', Avanzado:'Francisco Jara', Federados:'Diego Téllez'};
    const sem = (lu, ma, ju) => ({horario:'9:00 a 12:30', dias:[{dia:'Lunes', que:'Surf + ' + lu}, {dia:'Martes', que:'Surf + ' + ma}, {dia:'Miércoles', que:'Sin clases'}, {dia:'Jueves', que:'Surf + ' + ju}, {dia:'Viernes', que:'Surf + charla'}]});
    const semanaTipo = {Kids: sem('arte', 'juegos de playa', 'yoga'), Iniciante: sem('yoga', 'skate', 'juegos de playa'), Progress: sem('skate', 'juegos de playa', 'yoga'),
      Intermedio: sem('juegos de playa', 'yoga', 'skate'), Avanzado: sem('juegos de playa', 'yoga', 'skate'),
      Federados: {horario:'9:00 a 14:00', dias:[{dia:'Lunes', que:'Surf + entrenamiento'}, {dia:'Miércoles', que:'Surf + yoga'}, {dia:'Viernes', que:'Surf + video análisis'}]}};
    const quienes = [['Celeste','Kids'],['Emerson','Iniciante'],['Diego','Federados'],['Recepción','']];
    const como = q => {
      const g = (quienes.find(x => x[0] === q) || [])[1];
      VER = {ok:true, rol:'instructor', recepcion: !g, miGrupo: g ? [g] : [], mensajes:[], total:alumnos.length, tablas:0, trajes:0, semanaTipo,
        niveles:NIV.map(n => ({nivel:n, n:alumnos.filter(a => a.nivel === n).length})).filter(x => x.n), aCargo,
        semanas:Object.keys(INI_SEM).map(id => ({id, nombre:'Semana ' + id.slice(1), fechas:fechas[id], n:alumnos.filter(a => a.semanas.includes(id)).length})), alumnos};
      vSem = 's1'; vNiv = g || ''; vAbierto = ''; vHoyDia = '';
      el.innerHTML = `<div class='pn-vdemo'><p>Vista previa con niños de ejemplo · "hoy" es el lunes 4 de enero · no se guarda nada.<br>${quienes.map(([k]) => `<button class='pn-gbtn${k === q ? ' on' : ''}' data-como='${k}'>${k === 'Recepción' ? 'Como recepción' : 'Como ' + k}</button>`).join('')}</p></div><div class='pn-verano'></div>`;
      el.querySelectorAll('[data-como]').forEach(b => b.onclick = () => como(b.dataset.como));
      pintarVerano(el.querySelector('.pn-verano'));
    };
    como(/[?&]como=recepcion/.test(location.search) ? 'Recepción' : 'Celeste');
  }
  // Vista previa sin código (Isidora 30-12): ?demo=1&vista=autorizaciones. La tarjeta "Autorizaciones aceptadas" del Verano solo aparece si falta alguna.
  function demoAut(el){
    demoHoy(el); ES_ADMIN = true;
    const caso = falta => {
      const al = VER.alumnos.map(a => a.nombre), sin = falta ? ['Tomás Díaz', 'Martina Soto'] : [];
      AUT = al.filter(n => !sin.includes(n)).map((n, i) => ({id:'d' + i, academia:'verano', alumno:n, apoderado:'Apoderado/a de ejemplo', fecha:'2026-12-20', como:'web'}));
      VER = Object.assign({}, VER, {rol:'admin', recepcion:false, miGrupo:[], ultimos:[], revisar:[]}); vNiv = ''; vAbierto = ''; autAbierta = '';
      el.innerHTML = `<div class='pn-vdemo'><p>Vista previa con niños de ejemplo · no se guarda nada.<br><button class='pn-gbtn${falta ? '' : ' on'}' data-caso='0'>Todas aceptadas</button><button class='pn-gbtn${falta ? ' on' : ''}' data-caso='1'>Faltan 2</button></p></div><div class='pn-verano'></div>`;
      el.querySelectorAll('[data-caso]').forEach(b => b.onclick = () => caso(b.dataset.caso === '1'));
      pintarVerano(el.querySelector('.pn-verano'));
    };
    caso(/[?&]falta=1/.test(location.search));
  }
  function pintarVerano(pane){
    const admin = VER.rol !== 'instructor', rec = !admin && !!VER.recepcion; // rec: la recepción ve contactos del apoderado, nunca montos ni pagos
    const soloMio = !admin && !rec, v = soloMio ? vSoloMio(VER) : VER;
    if(soloMio && !(v.miGrupo || []).length){ pane.innerHTML = `<div class='pn-card'><h3>Academia de Verano</h3><p class='pn-empty'>Aún no tienes un grupo de Verano a cargo. Cuando Isidora te lo asigne, aquí vas a ver a tus niños.</p></div>`; return; }
    if(!vSem){ // parte en la semana de hoy (Verano 2027: semana 1 = lunes 4 de enero); si no, la primera con niños
      const d = Math.floor((Date.now() - Date.UTC(2027, 0, 4, 3)) / 864e5), w = d >= 0 ? Math.floor(d / 7) + 1 : 0, conNinos = v.semanas.filter(s => s.n);
      vSem = w >= 1 && w <= 8 && v.semanas.some(s => s.id === 's' + w) ? 's' + w : conNinos.length ? conNinos[0].id : 'ene'; // Isidora 5-12: sin 'todo el verano', solo por mes o semana
      if(!admin && (v.miGrupo || []).length) vNiv = v.miGrupo[0]; }
    if(soloMio && !v.miGrupo.includes(vNiv) && !(vNiv === '' && v.miGrupo.length > 1)) vNiv = v.miGrupo[0];
    const vMios = v.miGrupo || [], vOrden = NIV.slice().sort(primeroMio(vMios));
    const enSem = vSem === 'todas' ? v.alumnos : MES_SEM[vSem] ? v.alumnos.filter(a => a.semanas.some(x => MES_SEM[vSem].includes(x))) : v.alumnos.filter(a => a.semanas.includes(vSem));
    const lista = vNiv ? enSem.filter(a => a.nivel === vNiv) : enSem;
    const sem = v.semanas.find(s => s.id === vSem);
    const fed = v.niveles.find(n => n.nivel === 'Federados');
    const chipSem = s => `<button class='pn-vsc${vSem === s.id ? ' on' : ''}${s.n ? '' : ' vacia'}' data-vs='${s.id}' title='${esc(s.nombre + ' · ' + s.fechas)}'>${esc(s.id.slice(1))}</button>`;
    // Isidora 5-12: arriba simple y claro. Un resumen en una línea, la semana con números y el nivel con su color.
    let h = (vMsg ? `<div class='pn-ok'>${esc(vMsg)}</div>` : '') + hoyCard(v, soloMio) + `<div class='pn-vres'><b>${v.total}</b> ${soloMio ? `niño${v.total === 1 ? '' : 's'} en tu grupo (${esc(v.miGrupo.join(' y '))})` : 'niños en el Verano'}<span>${v.tablas} con tabla · ${v.trajes} con traje${fed && !soloMio ? ' · ' + fed.n + ' Federados' : ''}</span>${admin ? `<span>Recaudado ${clp(v.recaudado)} antes de comisión</span>` : ''}</div>
    ${vmCard(v)}
    ${autResumen('verano', [...new Set(enSem.map(a => a.nombre))])}
    <div class='pn-vsel'>
      <div class='pn-vsm'><small>Enero</small><button class='pn-vsc pn-vsc--todo${vSem === 'ene' ? ' on' : ''}' data-vs='ene'>Todo</button>${v.semanas.filter(s => MES_SEM.ene.includes(s.id)).map(chipSem).join('')}</div>
      <div class='pn-vsm'><small>Febrero</small><button class='pn-vsc pn-vsc--todo${vSem === 'feb' ? ' on' : ''}' data-vs='feb'>Todo</button>${v.semanas.filter(s => MES_SEM.feb.includes(s.id)).map(chipSem).join('')}</div>
    </div>
    <p class='pn-vsemt'>${sem ? `<b>${esc(sem.nombre)}</b> · ${esc(sem.fechas)} · ${enSem.length} niño${enSem.length === 1 ? '' : 's'}${sem.cupo ? ' de ' + sem.cupo : ''}` : MES_SEM[vSem] ? `<b>Todo ${vSem === 'ene' ? 'enero' : 'febrero'}</b> · ${enSem.length} niño${enSem.length === 1 ? '' : 's'}` : `<b>Todo el verano</b> · ${v.total} niños`}</p>
    ${vEquipo(v, soloMio)}
    ${soloMio && v.miGrupo.length < 2 ? '' : `<div class='pn-vniv'><button class='${vNiv ? '' : 'on'}' data-vn=''>${soloMio ? 'Mis grupos' : 'Todos'}<small>${enSem.length}</small></button>${vOrden.map(n => { const c = enSem.filter(a => a.nivel === n).length;
      return c ? `<button class='${vNiv === n ? 'on' : ''}' data-vn='${esc(n)}'><i data-niv='${esc(n)}'></i>${esc(n)}${mio(n, vMios) ? ' ★' : ''}<small>${c}</small></button>` : ''; }).join('')}</div>`}
    <div class='pn-card'><h3>${vNiv ? esc(vNiv) : soloMio ? 'Mis grupos' : 'Todos los niveles'}<span class='pn-count'>${lista.length}</span></h3>
      ${vNiv && v.aCargo && v.aCargo[vNiv] ? `<p class='pn-vcargo'>A cargo: ${esc(v.aCargo[vNiv])}</p>` : ''}${lista.length > 6 ? `<input class='pn-vbus' type='search' placeholder='Buscar niño por nombre' data-vbus autocomplete='off'>` : ''}
      ${lista.length ? vOrden.map(n => { const g = lista.filter(a => a.nivel === n); if(!g.length) return '';
        return `<div class='pn-grp'>${vNiv ? '' : grpHead(n, g.length, v.aCargo, vMios)}${g.map(a => vFila(a, admin, rec)).join('')}</div>`; }).join('')
        : `<p class='pn-empty'>${vNiv ? 'No hay niños de '+esc(vNiv)+' esta semana.' : 'Todavía no hay niños inscritos esta semana.'}</p>`}
    </div>`;
    if(admin){
      h += `<button class='pn-vfin' data-vfin>+ Anotar gasto de Verano</button>`;
      if(v.revisar && v.revisar.length) h += `<div class='pn-card'><h3>Pagos para revisar<span class='pn-count'>${v.revisar.length}</span></h3><p class='pn-sub'>Revísalos en la pestaña Pagos de la planilla de Verano: ${v.revisar.map(esc).join(', ')}</p></div>`;
      h += `<div class='pn-card'><h3>Últimos pagos web</h3>${v.ultimos.length ? v.ultimos.map(p => `<div class='pn-row'><div><b>${esc(p.alumnos.join(', '))}</b><small>${esc(p.apoderado)} · ${esc(p.fecha)}${p.codigo?" <span class='pn-tag'>"+esc(p.codigo)+'</span>':''}</small></div><span class='pn-amt'>${p.total ? clp(p.total) : 'Beca'}</span></div>`).join('') : `<p class='pn-empty'>Aún no hay pagos con Mercado Pago. Las inscripciones de antes (Shopify) ya están en la lista.</p>`}</div>`;
      if(v.planilla) h += `<p class='pn-note'><a class='pn-link' href='${esc(v.planilla)}' target='_blank' rel='noopener'>Abrir la planilla de Verano</a></p>`;
    }
    pane.innerHTML = h;
    const vf = pane.querySelector('[data-vfin]'); if(vf) vf.onclick = irAFinanzasVerano;
    bindVm(pane, v, () => pintarVerano(pane));
    pane.querySelectorAll('[data-vhoy]').forEach(b => b.onclick = () => { vHoyDia = b.dataset.vhoy; pintarVerano(pane); });
    pane.querySelectorAll('[data-vs]').forEach(b => b.onclick = () => { const deMes = b.classList.contains('pn-veqs'); vSem = b.dataset.vs; if(deMes) vEqAb = true; pintarVerano(pane); });
    const eq = pane.querySelector('[data-veq]'); if(eq) eq.onclick = () => { vEqAb = !vEqAb; pintarVerano(pane); };
    const vb = pane.querySelector('[data-vbus]'); if(vb) vb.oninput = () => { const t = nk(vb.value); pane.querySelectorAll('[data-vq]').forEach(r => { r.hidden = !!t && !r.dataset.vq.split(' ').some(w => w.startsWith(t)) && !r.dataset.vq.includes(t); }); pane.querySelectorAll('.pn-grp').forEach(g => { g.hidden = !g.querySelector('[data-vq]:not([hidden])'); }); };
    pane.querySelectorAll('[data-vab]').forEach(b => b.onclick = () => { const n = b.dataset.vab, ab = b.parentNode.classList.contains('on'); vAbierto = ab ? '' : n; if(ab){ if(vCambio === n) vCambio = ''; if(ntAbierta === n) ntAbierta = ''; if(autAbierta === 'verano|' + n) autAbierta = ''; } pintarVerano(pane); });
    pane.querySelectorAll('[data-vn]').forEach(b => b.onclick = () => { vNiv = b.dataset.vn; pintarVerano(pane); });
    bindNotas(pane, () => pintarVerano(pane));
    bindAut(pane, () => pintarVerano(pane));
    if(!pintarVerano.aut){ pintarVerano.aut = 1; cargarAut().then(() => { if(!escribiendo(pane)) pintarVerano(pane); }); }
    pane.querySelectorAll('[data-cn]').forEach(b => b.onclick = () => { vCambio = b.dataset.cn; vNuevo = ''; vMsg = ''; pintarVerano(pane); });
    pane.querySelectorAll('[data-nv]').forEach(b => b.onclick = () => { vNuevo = b.dataset.nv; const av = pane.querySelector('#pn-nvav').checked; pintarVerano(pane); pane.querySelector('#pn-nvav').checked = av; });
    const nx = pane.querySelector('#pn-nvx'); if(nx) nx.onclick = () => { vCambio = ''; vNuevo = ''; pintarVerano(pane); };
    const go = pane.querySelector('#pn-nvgo');
    if(go) go.onclick = async () => {
      go.disabled = true; go.textContent = 'Guardando…';
      try{
        const r = await (await fetch(API_VERANO, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
          body: JSON.stringify(Object.assign({}, auth, {accion:'nivel', alumno: vCambio, nivel: vNuevo, avisar: pane.querySelector('#pn-nvav').checked}))})).json();
        if(!r.ok) throw new Error(r.error || 'No se pudo cambiar el nivel.');
        VER = Object.assign({ miGrupo: VER.miGrupo, mensajes: VER.mensajes, semanaTipo: VER.semanaTipo }, r); const c = r.cambio || {};
        vMsg = `Listo: ${c.alumno || vCambio} ahora está en ${c.nivel || vNuevo}.` + (c.avisado ? ' Le avisamos a la familia en la app.' : '');
        vCambio = ''; vNuevo = ''; pintarVerano(pane); window.scrollTo({top:0, behavior:'smooth'});
      }catch(x){ go.disabled = false; go.textContent = 'Guardar'; const e = pane.querySelector('.pn-nverr') || go.parentNode.appendChild(Object.assign(document.createElement('p'), {className:'pn-nverr'})); e.style.cssText = 'color:#a12c1c;margin:8px 0 0'; e.textContent = x.message; }
    };
  }

// ---------- Academia de Adultos (pasar lista, quiénes van, cambiar clase; cuentas solo admin) ----------
  let ADU = null, adSel = '', adForm = false, adTipo = 'hora', adPagoDe = '', adLink = null; // adLink: link de pago abierto {clave, link, total, clases, nombre, telefono}
  // Cuentas de meses anteriores (Isidora 1-1-2027: "necesito ver eso siempre"). adMes = mes elegido ('' = este mes); ADUM[mes] = sus cuentas.
  let adMes = '', adMesError = '';
  const ADUM = {};
  async function adCargarMes(mes){
    adMesError = '';
    if(!ADUM[mes]){ const c = cacheLeer('adultos@' + mes); if(c) ADUM[mes] = c; }
    pintarAdultos();
    if(ADU && ADU.demo){ if(!ADUM[mes]) setTimeout(() => { ADUM[mes] = ADU.demoMeses[mes]; if(adMes === mes) pintarAdultos(); }, 1500); return; } // vista previa: simula la espera
    try{
      const d = await post(Object.assign({}, auth, {accion:'adultos-panel', mes}), 45000);
      if(!d.cuentas || d.cuentas.mes !== mes) throw new Error('No se pudo traer ' + mes + '. Vuelve a tocarlo.');
      ADUM[mes] = d.cuentas; cacheGuardar('adultos@' + mes, d.cuentas);
    }catch(x){ if(!ADUM[mes]) adMesError = x.message; }
    if(adMes === mes && !escribiendo(app.querySelector('.pn-adultos'))) pintarAdultos();
  }
  const adDia = f => { const d = new Date(f + 'T12:00'); return { d: ['dom','lun','mar','mié','jue','vie','sáb'][d.getDay()], n: d.getDate() }; };
  async function loadAdultos(){
    const pane = app.querySelector('.pn-adultos'); if(!pane) return;
    if(!ADU){ ADU = cacheLeer('adultos'); if(ADU) pintarAdultos(); else pane.innerHTML = `${SK(1)}${SK(1)}`; }
    else pintarAdultos();
    let listo = false;
    rapidaPrimero('adultos-panel', 'adultos', () => listo, d => { if(escribiendo(pane)) return; ADU = adConCola(d); pintarAdultos(); });
    try{ const d = await post(Object.assign({}, auth, {accion:'adultos-panel'})); listo = true; ADU = adConCola(d); cacheGuardar('adultos', d); if(!escribiendo(pane)) pintarAdultos(); }
    catch(x){ if(!ADU) pane.innerHTML = `<div class='pn-msg'>${esc(x.message)}</div>`; }
  }
  // Pasar lista: se marca al instante en pantalla y se guarda por detrás, de a una, reintentando si falla.
  let adCola = [], adGuardando = false, adAviso = '';
  function adMarcarLocal(c, clave, vino){
    c.vino = (c.vino || []).filter(v => v.clave !== clave);
    if(vino) c.vino.push({ clave, marco: 'Instructor' });
  }
  const adConCola = d => { adCola.forEach(t => { const k = (d.clases || []).find(x => x.fecha === t.fecha); if(k) adMarcarLocal(k, t.alumno, t.vino); }); return d; };
  function adMarcar(c, clave, vino){
    adMarcarLocal(c, clave, vino); adAviso = '';
    adCola = adCola.filter(x => !(x.fecha === c.fecha && x.alumno === clave));
    adCola.push({ fecha: c.fecha, alumno: clave, vino, intentos: 0 });
    pintarAdultos(); adGuardar();
  }
  async function adGuardar(){
    if(adGuardando) return; adGuardando = true;
    let ultimo = null;
    while(adCola.length){
      const t = adCola[0];
      try{ ultimo = await post(Object.assign({}, auth, {accion:'adultos-lista', fecha:t.fecha, alumno:t.alumno, vino:t.vino})); adCola.shift(); }
      catch(x){
        t.intentos++;
        if(t.intentos < 3){ await new Promise(r => setTimeout(r, 1500 * t.intentos)); continue; }
        adCola.shift();
        const c = (ADU.clases || []).find(k => k.fecha === t.fecha); if(c) adMarcarLocal(c, t.alumno, !t.vino);
        const a = (ADU.alumnos || []).find(k => k.clave === t.alumno);
        adAviso = 'No se pudo guardar ' + (a ? a.nombre : 'una marca') + '. Revisa la señal y vuelve a tocarlo.';
        pintarAdultos();
      }
    }
    adGuardando = false;
    if(ultimo && ultimo.ok !== false){ ADU = ultimo; cacheGuardar('adultos', ultimo); if(!escribiendo(app.querySelector('.pn-adultos'))) pintarAdultos(); }
  }
  // Se cierra al tiro y la planilla lo anota por detrás; cuando responde, se actualiza la pantalla.
  async function adEnviar(body){
    enFondo(Object.assign({}, auth, body), body.accion === 'adultos-pago-manual' ? 'el pago' : body.accion === 'adultos-agregar' ? 'el alumno agregado' : 'el cambio de clase',
      d => { if(pendientes() || adCola.length) return; ADU = adConCola(d); cacheGuardar('adultos', d); if(!escribiendo(app.querySelector('.pn-adultos'))) pintarAdultos(); });
    return true;
  }
  // Mismo mensaje y mismos botones que el Link de pago de la Tienda.
  const adMsgLink = n => 'Hola' + (n.nombre ? ' ' + n.nombre.split(' ')[0] : '') + ', aquí puedes pagar en Storm (' + clp(n.total) + '): ' + n.link;
  const AD_WA = `<svg viewBox='0 0 24 24' width='20' height='20' fill='currentColor' aria-hidden='true'><path d='M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.6 14.1c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5-4.5-.2-.2-1.2-1.6-1.2-3s.7-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.6 2.1 1.1 1 2.1 1.3 2.4 1.4.3.2.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.4Z'/></svg>`;
  const adLinkCaja = n => { const tel = wa(n.telefono), bt = 'display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border-radius:999px;font:inherit;font-weight:700;font-size:1.5rem;padding:13px;cursor:pointer;text-decoration:none;box-sizing:border-box';
    return `<div style='margin-top:10px;padding:14px;background:#F6F4F1;border-radius:14px'>
      <div style='display:flex;justify-content:space-between;align-items:baseline'><span style='font-size:1.35rem;opacity:.7'>Link de pago · ${n.clases === 1 ? '1 clase' : n.clases + ' clases'}</span><b style='font-size:1.8rem'>${clp(n.total)}</b></div>
      <a href='https://wa.me/${tel}?text=${encodeURIComponent(adMsgLink(n))}' target='_blank' rel='noopener' style='${bt};margin-top:12px;border:0;background:#0f6e74;color:#fff'>${AD_WA}Mandar por WhatsApp</a>
      <button data-adcopiar style='${bt};margin-top:8px;background:#fff;color:#0f6e74;border:2px solid #0f6e74'>Copiar link</button>
      <p style='font-size:1.2rem;color:#8a8986;margin:10px 2px 0;text-align:center'>Cuando pague, queda anotado solo.</p></div>`; };
  function pintarAdultos(){
    const pane = app.querySelector('.pn-adultos'); if(!pane || !ADU) return;
    const d = ADU, hoy = d.hoy, cls = d.clases || [];
    if(!cls.some(c => c.fecha === adSel)) adSel = (cls.find(c => c.fecha === hoy) || cls.filter(c => c.fecha <= hoy).slice(-1)[0] || cls[0] || {}).fecha || '';
    const c = cls.find(x => x.fecha === adSel), AL = d.alumnos || [];
    const estado = a => a.debe ? `<span class='pn-tag' style='background:#F6E3DF;color:#B5543C'>Debe ${clp(a.debe)}</span>` : !a.pagadas ? `<span class='pn-tag' style='background:#F1EFEC;color:#77756f'>Sin pago</span>` : !a.quedan ? `<span class='pn-tag' style='background:#F1EFEC;color:#77756f'>Usó todas</span>` : `<span class='pn-tag' style='background:#E7F4EE;color:#24684d'>Le ${a.quedan === 1 ? 'queda 1' : 'quedan ' + a.quedan}</span>`;
    let top = '';
    // Mes de las cuentas: este mes o uno anterior (los chips salen cuando la planilla manda la lista de meses).
    const kHoy = d.cuentas, otroMes = kHoy && adMes && adMes !== kHoy.mes, K = otroMes ? ADUM[adMes] : kHoy;
    if(kHoy && (kHoy.meses || []).length > 1) top += `<div class='pn-gm' style='margin-top:14px'>${kHoy.meses.map(m => `<button class='pn-gbtn${m === (otroMes ? adMes : kHoy.mes) ? ' on' : ''}' data-admes='${esc(m)}'>${esc(mesCorto(m))}${m === kHoy.mes ? '<small>este mes</small>' : ''}</button>`).join('')}</div>`;
    if(otroMes && !K) top += adMesError ? `<div class='pn-msg' style='margin-top:12px'>${esc(adMesError)}</div>` : `<p class='pn-sub' style='margin:10px 2px'>Cargando las cuentas de ${esc(mesCorto(adMes).toLowerCase())}… puede tardar unos segundos.</p>${SK(1)}`;
    if(K){
      const k = K, esteMes = !otroMes, mesMin = k.mes.split(' ')[0];
      const debenA = (kHoy.alumnos || []).filter(a => a.debe), M = k.mes.charAt(0).toUpperCase() + k.mes.split(' ')[0].slice(1);
      top += `<div class='pn-stats' style='margin-top:14px'><div class='pn-stat pn-stat--main' style='background:#4F7F86'><small>Recaudado en ${esc(M)}</small><b>${clp(k.ingresos)}</b><em>${k.pagos || 0} ${k.pagos === 1 ? 'pago' : 'pagos'}${k.comision ? ' · comisión MP ' + clp(k.comision) : ''}</em></div>
        <div class='pn-stat'><small>Le toca al instructor</small><b>${clp(k.instructor)}</b><em>50% de las clases hechas</em></div>
        <div class='pn-stat${debenA.length ? ' pn-stat--warn' : ''}' ${debenA.length ? `data-adver style='cursor:pointer'` : ''}><small>Faltan por pagar</small><b>${debenA.length}</b><em>${debenA.length ? 'por cobrar ' + clp(debenA.reduce((t, a) => t + a.debe, 0)) : 'alumnos'}</em></div></div>
        <details${esteMes ? '' : ' open'} style='margin-top:10px'><summary style='cursor:pointer;font-size:1.35rem;opacity:.75'>Ver detalle de las cuentas de ${esc(mesMin)}</summary>
        <div class='pn-card'>${(k.ganado != null ? [[esteMes ? 'Entró este mes' : 'Entró en ' + mesMin, clp(k.ingresos)], ['Comisión Mercado Pago', '− ' + clp(k.comision)], ['Valor de las clases hechas', clp(k.hechas)]].concat(k.vencido ? [['Clases no usadas (plan vencido)', clp(k.vencido)]] : []).concat([['50% instructor', clp(k.instructor)], ['50% Storm', clp(k.storm)], ['Pagado y aún por usar', clp(k.porUsar)], ['Clases hechas', k.clasesHechas], ['Asistencias', k.asistencias]])
          : [['Entró', clp(k.ingresos)], ['Comisión Mercado Pago', '− ' + clp(k.comision)], ['Neto', clp(k.ingresos - k.comision)], ['50% instructor', clp(k.instructor)], ['50% Storm', clp(k.storm)], ['Clases hechas', k.clasesHechas], ['Asistencias', k.asistencias]]).map(r => `<div style='display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line);font-size:1.45rem'><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}</div></details>`;
    }
    let h = top + (adAviso ? `<div class='pn-msg' style='margin-top:12px'>${esc(adAviso)}</div>` : '') + `<p class='pn-note' style='text-align:left;margin-top:14px'>Toca a cada persona que vino. Si alguien no está en la lista, agrégalo abajo. Aquí también cambias o cancelas una clase.</p>`;
    h += `<div style='display:flex;gap:8px;overflow-x:auto;padding:4px 0 8px'>` + cls.slice().reverse().map(x => { const k = adDia(x.fecha);
      return `<button data-adcl='${x.fecha}' style='flex:none;border:1.5px solid ${x.fecha === adSel ? '#2C2C2B' : x.fecha === hoy ? '#4F7F86' : 'rgba(44,44,43,.12)'};background:${x.fecha === adSel ? '#2C2C2B' : '#fff'};color:${x.fecha === adSel ? '#fff' : '#2C2C2B'};border-radius:14px;padding:8px 12px;font:inherit;cursor:pointer;line-height:1.15;text-align:center;${x.cancelada ? 'text-decoration:line-through;opacity:.55' : ''}'><small style='display:block;font-size:1.1rem;text-transform:uppercase;opacity:.7'>${k.d}</small><b style='font-size:1.8rem'>${k.n}</b></button>`; }).join('') + `</div>`;
    if(!c){ pane.innerHTML = h + `<div class='pn-card'><p class='pn-empty'>No hay clases cargadas.</p></div>`; return; }
    const vino = {}; (c.vino || []).forEach(v => vino[v.clave] = v.marco);
    const voy = new Set(c.voy || []);
    const fut = c.fecha > hoy;
    h += `<div class='pn-card'><div style='display:flex;justify-content:space-between;align-items:center;gap:10px'><b style='font-size:1.6rem'>${esc(c.texto)}${c.fecha === hoy ? ' · hoy' : ''}</b><span class='pn-tag'>${fut ? voy.size + (voy.size === 1 ? ' va' : ' van') : Object.keys(vino).length + (Object.keys(vino).length === 1 ? ' vino' : ' vinieron')}</span></div>
      <p style='margin:4px 0 0;font-size:1.35rem;opacity:.7'>${esc(c.horario)}${c.cambio ? ' · ' + esc(c.cambio) : ''}</p>`;
    if(!c.cancelada || fut){
      if(!adForm) h += `<p style='margin:10px 0 0'><button class='pn-link' data-adabrir>Cambiar o cancelar esta clase</button></p>`;
      else {
        const b = (t, l) => `<button data-adtipo='${t}' style='flex:1;border:1.5px solid ${adTipo === t ? '#4F7F86' : 'rgba(44,44,43,.12)'};background:#fff;border-radius:12px;padding:10px;font:inherit;font-weight:600;cursor:pointer'>${l}</button>`;
        h += `<div style='margin-top:12px;padding:14px;background:#E3EDEE;border-radius:14px'><div style='display:flex;gap:8px'>${b('hora','Otra hora')}${b('dia','Otro día')}${b('cancelar','Cancelar')}</div>
          ${adTipo !== 'cancelar' ? `<label style='display:block;margin-top:12px;font-size:1.3rem'>Hora de inicio<input id='ad-h' type='time' value='${esc(String(c.hora).padStart(5,'0'))}' class='pn-in' style='display:block;width:100%;margin-top:4px'></label>` : ''}
          ${adTipo === 'dia' ? `<label style='display:block;margin-top:12px;font-size:1.3rem'>Nuevo día<input id='ad-d' type='date' value='${c.fecha}' min='${hoy}' class='pn-in' style='display:block;width:100%;margin-top:4px'></label>` : ''}
          <label style='display:block;margin-top:12px;font-size:1.3rem'>Motivo<input id='ad-m' type='text' value='por el pronóstico' class='pn-in' style='display:block;width:100%;margin-top:4px'></label>
          <label style='display:flex;gap:8px;align-items:center;margin-top:12px;font-size:1.3rem'><input id='ad-a' type='checkbox' checked> Avisar a los alumnos al celular</label>
          <div style='display:flex;gap:8px;margin-top:14px'><button class='pn-nvgo' data-adguardar style='border:0;border-radius:999px;background:#4F7F86;color:#fff;font:inherit;font-weight:600;padding:10px 18px;cursor:pointer'>Guardar cambio</button><button class='pn-link' data-adcerrar>No cambiar</button></div></div>`;
      }
    }
    if(c.cancelada) h += `<p class='pn-note'>Esta clase está cancelada.</p></div>`;
    else if(fut){
      const van = AL.filter(a => voy.has(a.clave));
      h += `<p style='margin:14px 0 4px;font-weight:600'>${van.length ? van.length + (van.length === 1 ? ' dijo que va' : ' dijeron que van') : 'Nadie ha marcado "Voy" todavía'}</p>` + van.map(a => `<div class='pn-row' style='display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)'><b>${esc(a.nombre)}</b>${estado(a)}</div>`).join('') + `<p class='pn-note'>La lista se pasa el mismo día de la clase.</p></div>`;
    } else {
      h += `<div style='margin-top:10px;border-top:1px solid var(--line)'>` + AL.map(a => { const m = vino[a.clave];
        const suyo = m && /^alumno/i.test(m);
        const sub = suyo ? 'Lo marcó el alumno desde su celular' : a.agregado && !m ? 'Agregado en el Panel' : !m && voy.has(a.clave) ? 'Dijo que venía' : '';
        return `<div ${suyo ? `data-adsuyo` : `data-adal='${esc(a.clave)}'`} data-on='${m ? 1 : 0}' style='display:flex;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid var(--line);cursor:${suyo ? 'default' : 'pointer'}'><span style='flex:none;width:32px;height:32px;border-radius:${suyo ? '50%' : '9px'};border:2px solid ${m ? '#3E9B76' : 'rgba(44,44,43,.22)'};background:${suyo ? '#E7F4EE' : m ? '#3E9B76' : '#fff'};color:${suyo ? '#3E9B76' : '#fff'};display:grid;place-items:center;font-weight:700'>${m ? '✓' : ''}</span><div style='flex:1;min-width:0'><b style='font-size:1.5rem'>${esc(a.nombre)}</b>${sub ? `<small style='display:block;font-size:1.2rem;opacity:.62'>${sub}</small>` : ''}</div>${estado(a)}</div>`; }).join('') +
        `</div><div style='display:flex;gap:8px;margin-top:12px'><input id='ad-nuevo' class='pn-in' placeholder='Nombre de alguien que vino' style='flex:1;min-width:0'><button data-adagregar style='border:0;border-radius:999px;background:#4F7F86;color:#fff;font:inherit;font-weight:600;padding:10px 16px;cursor:pointer'>Agregar</button></div></div>
        <p class='pn-note'>Los que tienen ✓ en círculo lo marcaron ellos mismos y no se pueden quitar aquí. "Debe" aparece cuando alguien fue a más clases de las que pagó.</p>`;
    }
    if(d.cuentas){
      const k = d.cuentas, kf = otroMes && K ? K : null, fueDe = {}; // kf: el mes elegido, para "Fue a N en diciembre"
      if(kf) (kf.alumnos || []).forEach(a => fueDe[a.clave] = a.fue);
      h += `<h2 id='ad-pagos' style='margin:26px 0 0;font-weight:500;font-size:2rem'>Pagos por alumno</h2>
        <div class='pn-card'>` + (k.alumnos || []).slice().sort((x, y) => (y.debe ? 1 : 0) - (x.debe ? 1 : 0)).map(a => `<div style='padding:10px 0;border-bottom:1px solid var(--line)'><div style='display:flex;justify-content:space-between;align-items:center;gap:8px'><div><b style='font-size:1.5rem'>${esc(a.nombre)}</b><small style='display:block;font-size:1.2rem;opacity:.62'>Fue a ${kf ? (fueDe[a.clave] || 0) + ' en ' + esc(kf.mes.split(' ')[0]) : a.fue + ' este mes'} · pagó ${a.pagado ? clp(a.pagado) : 'nada aún'}</small></div><div style='display:flex;gap:6px;align-items:center'>${a.debe ? `<span class='pn-tag' style='background:#F6E3DF;color:#B5543C;white-space:nowrap'>Debe ${clp(a.debe)}</span>` : `<button class='pn-link' data-adpagode='${esc(a.clave)}'>Anotar pago</button>`}</div></div>
          ${a.debe ? `<div style='display:flex;gap:16px;align-items:center;margin-top:6px;white-space:nowrap'><button class='pn-link' data-adlink='${esc(a.clave)}'>Link de pago</button><button class='pn-link' data-adpagode='${esc(a.clave)}'>Anotar pago</button>${a.link ? `<span class='pn-tag' style='margin-left:auto'>Esperando pago</span>` : ''}</div>` : ''}
          ${adLink && adLink.clave === a.clave ? adLinkCaja(adLink) : ''}
          ${adPagoDe === a.clave ? `<div style='margin-top:8px;padding:12px;background:#F6F4F1;border-radius:12px'><select id='ad-pl' class='pn-in'>${a.debeClases ? `<option value='Deuda'>Lo que debe (${a.debeClases} ${a.debeClases === 1 ? 'clase' : 'clases'}, ${clp(a.debe)})</option>` : ''}<option value='4 clases'>4 clases · ${clp(d.planes['4 clases'].monto)}</option><option value='8 clases'>8 clases · ${clp(d.planes['8 clases'].monto)}</option><option value='Suelta'>Clase suelta · ${clp(d.clase)}</option></select>
            <select id='ad-me' class='pn-in' style='margin-left:6px'><option>Transferencia</option><option>Efectivo</option></select> <button data-adpagar='${esc(a.clave)}' data-n='${a.debeClases}' style='border:0;border-radius:999px;background:#2C2C2B;color:#fff;font:inherit;font-weight:600;padding:8px 14px;cursor:pointer;margin-top:8px'>Guardar pago</button></div>` : ''}</div>`).join('') + `</div>
        <p class='pn-note'>${k.ganado != null ? 'Cada clase vale lo pagado (menos comisión) dividido por las clases del plan. Se reparte 50% y 50% en el mes en que se hace la clase; lo que no se usa, en el mes en que vence el plan. ' : ''}Lo que se paga en línea (Mi clase o Link de pago) se anota solo. "Anotar pago" es para transferencias o efectivo.</p>`;
    }
    pane.innerHTML = h;
    pane.querySelectorAll('[data-adcl]').forEach(b => b.onclick = () => { adSel = b.dataset.adcl; adForm = false; pintarAdultos(); });
    pane.querySelectorAll('[data-admes]').forEach(b => b.onclick = () => { const m = b.dataset.admes; if(m === ADU.cuentas.mes){ adMes = ''; adMesError = ''; pintarAdultos(); } else { adMes = m; adCargarMes(m); } });
    const ab = pane.querySelector('[data-adabrir]'); if(ab) ab.onclick = () => { adForm = true; adTipo = 'hora'; pintarAdultos(); };
    const ac = pane.querySelector('[data-adcerrar]'); if(ac) ac.onclick = () => { adForm = false; pintarAdultos(); };
    pane.querySelectorAll('[data-adtipo]').forEach(b => b.onclick = () => { adTipo = b.dataset.adtipo; pintarAdultos(); });
    const ag = pane.querySelector('[data-adguardar]'); if(ag) ag.onclick = async () => {
      const body = {accion:'adultos-cambio', fecha:c.fecha, tipo:adTipo, motivo:pane.querySelector('#ad-m').value.trim(), avisar:pane.querySelector('#ad-a').checked};
      if(adTipo !== 'cancelar') body.hora = pane.querySelector('#ad-h').value;
      if(adTipo === 'dia') body.nueva = pane.querySelector('#ad-d').value;
      if(adTipo === 'cancelar' && !confirm('¿Cancelar la clase del ' + c.texto.toLowerCase() + '?')) return;
      adEnviar(body); adForm = false; pintarAdultos();
    };
    pane.querySelectorAll('[data-adal]').forEach(r => r.onclick = () => adMarcar(c, r.dataset.adal, r.dataset.on !== '1'));
    const an = pane.querySelector('[data-adagregar]'); if(an) an.onclick = () => { const n = pane.querySelector('#ad-nuevo').value.trim(); if(n){ adEnviar({accion:'adultos-agregar', fecha:c.fecha, nombre:n}); pane.querySelector('#ad-nuevo').value = ''; } };
    pane.querySelectorAll('[data-adpagode]').forEach(b => b.onclick = () => { adPagoDe = adPagoDe === b.dataset.adpagode ? '' : b.dataset.adpagode; adLink = null; pintarAdultos(); });
    const av = pane.querySelector('[data-adver]'); if(av) av.onclick = () => { const t = pane.querySelector('#ad-pagos'); if(t) t.scrollIntoView({behavior:'smooth', block:'start'}); };
    // Link de pago: lo que debe, para mandarlo por WhatsApp. Si ya hay uno esperando pago por lo mismo, se usa ese.
    pane.querySelectorAll('[data-adlink]').forEach(b => b.onclick = async () => {
      const clave = b.dataset.adlink, a = (ADU.cuentas.alumnos || []).find(x => x.clave === clave) || {};
      if(adLink && adLink.clave === clave){ adLink = null; return pintarAdultos(); }
      adPagoDe = '';
      if(a.link){ adLink = {clave, link:a.link, total:a.debe, clases:a.debeClases, nombre:a.nombre, telefono:a.telefono}; return pintarAdultos(); }
      b.disabled = true; b.textContent = 'Creando link…';
      try{
        const d = await post(Object.assign({}, auth, {accion:'adultos-link', alumno:clave}));
        if(!d.link) throw new Error(d.error || 'No pudimos crear el link.');
        adLink = Object.assign({clave}, d, {telefono: d.telefono || a.telefono});
        a.link = d.link; pintarAdultos();
      }catch(x){ alert(x.message); b.disabled = false; b.textContent = 'Link de pago'; }
    });
    const lc = pane.querySelector('[data-adcopiar]'); if(lc) lc.onclick = () => {
      const ok = () => { lc.textContent = '✓ Copiado'; setTimeout(() => lc.textContent = 'Copiar link', 1800); };
      (navigator.clipboard ? navigator.clipboard.writeText(adLink.link) : Promise.reject()).then(ok).catch(() => prompt('Copia el link:', adLink.link));
    };
    pane.querySelectorAll('[data-adpagar]').forEach(b => b.onclick = async () => {
      let plan = pane.querySelector('#ad-pl').value, clases = 1; if(plan === 'Deuda'){ plan = 'Suelta'; clases = +b.dataset.n || 1; }
      adEnviar({accion:'adultos-pago-manual', alumno:b.dataset.adpagar, plan, clases, medio:pane.querySelector('#ad-me').value});
      const al = ((ADU.cuentas || {}).alumnos || []).find(x => x.clave === b.dataset.adpagar); if(al && pane.querySelector('#ad-pl').value === 'Deuda'){ al.debe = 0; al.debeClases = 0; }
      adPagoDe = ''; pintarAdultos();
    });
  }
  async function load(){
    if(!auth) return login();
    let viejo = cacheLeer('anual');
    let tocado = false;
    const tocar = () => { tocado = true; };
    // Si lo guardado ya no se puede mostrar (datos viejos o de otro programa), se borra y se espera lo nuevo.
    if(viejo){ try{ render(viejo); } catch(e){ console.warn('Panel: datos guardados no sirven', e); viejo = null; try{ localStorage.removeItem(KEY+'-datos'); }catch(_){} } }
    if(viejo){ app.addEventListener('click', tocar, {once:true}); app.addEventListener('input', tocar, {once:true}); }
    else app.innerHTML = `${SK(1)}${SK(1)}${SK(1)}`;
    // Copia rápida en Cloudflare (la planilla la actualiza cada minuto): se muestra mientras Google responde.
    let listo = false;
    fetch('/api/espejo', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(Object.assign({accion:'panel'}, auth))})
      .then(r => r.json()).then(e => {
        if(listo || tocado || !e || !e.ok || !e.datos) return;
        let ms = 0; try{ ms = +localStorage.getItem(KEY+'-anual-ms') || 0; }catch(_){}
        if(viejo && e.ms <= ms) return;
        if(viejo && JSON.stringify(viejo) === JSON.stringify(e.datos)) return;
        try{ const habia = !!viejo; render(e.datos); viejo = e.datos; if(!habia){ app.addEventListener('click', tocar, {once:true}); app.addEventListener('input', tocar, {once:true}); } }catch(x){ console.warn('Panel: copia rápida no sirve', x); }
      }).catch(() => {});
    try{
      const d = await post(Object.assign({}, auth, {accion:'panel'}));
      listo = true;
      if(!d.actual && d.rol !== 'instructor') throw new Error('El programa de la planilla Anual no respondió como Panel. Revisa que esté pegado el programa de la Academia Anual.');
      if(viejo && JSON.stringify(viejo) === JSON.stringify(d)) return;
      if(!viejo || !tocado){ render(d); guardarAnual(d); return; }
      guardarAnual(d);
      // Ya estás usando el Panel: no te cambiamos la pantalla, te dejamos el botón para actualizar.
      if(!app.querySelector('.pn-nuevo')) app.insertAdjacentHTML('afterbegin', `<button class='pn-nuevo' style='display:block;width:100%;margin:0 0 10px;padding:10px;border:0;border-radius:12px;background:#0f6e74;color:#fff;font:inherit;cursor:pointer'>Hay datos nuevos · Toca para actualizar</button>`);
      app.querySelector('.pn-nuevo').onclick = () => render(d);
    }
    catch(x){
      if(/sesión|expir|acceso/i.test(x.message)){ const e = auth.email; borrar(); auth = null; return login(e, /acceso/.test(x.message) ? x.message : 'Por seguridad, vuelve a entrar.'); }
      if(!viejo) falloCarga(app, 'el Panel', load, x); else toastError(sinRed() ? 'Sin internet. Te muestro lo último guardado.' : 'No se pudo actualizar el Panel. Te muestro lo último guardado.', load);
    }
  }
  // Al volver a la app (por ejemplo tocando una notificación) se revisa si hay datos nuevos.
  let ultimaVuelta = Date.now();
  document.addEventListener('visibilitychange', async () => {
    if(document.visibilityState !== 'visible' || !auth || !app || Date.now() - ultimaVuelta < 30000) return;
    ultimaVuelta = Date.now();
    try{
      const d = await post(Object.assign({}, auth, {accion:'panel'}));
      if(!d.actual && d.rol !== 'instructor') return;
      const viejo = cacheLeer('anual'); if(viejo && JSON.stringify(viejo) === JSON.stringify(d)) return;
      guardarAnual(d);
      if(!escribiendo(app) && acad === 'anual') return render(d);
      if(!app.querySelector('.pn-nuevo')) app.insertAdjacentHTML('afterbegin', `<button class='pn-nuevo' style='display:block;width:100%;margin:0 0 10px;padding:10px;border:0;border-radius:12px;background:#0f6e74;color:#fff;font:inherit;cursor:pointer'>Hay datos nuevos · Toca para actualizar</button>`);
      app.querySelector('.pn-nuevo').onclick = () => render(d);
    }catch(_){}
  });
  // Dentro de la plataforma Storm (/storm/) el menú de afuera decide qué se ve.
  if(window.STORM_SHELL){
    window.StormPanel = {
      adultos: () => ADU,
      async cargarAdultos(){ // para Hoy: trae las clases de Adultos sin abrir la pestaña
        if(!ADU) ADU = cacheLeer('adultos');
        try{ const d = await post(Object.assign({}, auth, {accion:'adultos-panel'})); ADU = adConCola(d); cacheGuardar('adultos', d); }catch(_){}
        return ADU;
      },
      montar(el, a){ app = el; auth = a; load(); },
      demoAvisos: el => demoAvisos(el),
      demoGrupo: el => demoGrupo(el), // vista previa sin código: cada instructor ve solo su grupo del Verano
      demoAut: el => demoAut(el), // vista previa sin código: autorizaciones del Verano solo si falta alguna
      demoHoy: el => demoHoy(el), // vista previa sin código: qué toca hoy en el Verano
      demoEquipo: el => demoEquipo(el), // vista previa sin código: tablas y trajes por semana (Verano)
      demoPlata: el => demoPlata(el), // vista previa sin código: gastos grandes aparte
      demoAdultos: el => demoAdultos(el), // vista previa sin código: cuentas de Adultos de meses anteriores
      demoSueldos: el => demoSueldos(el), // vista previa sin código: sueldos de Verano // vista previa sin código: avisos con fotos (Verano)
      ir(x){ acad = x; try{ sessionStorage.setItem(KEY + '-acad', x); }catch(_){} if(app && app.querySelector('.pn-sw')) mostrarAcad(); },
      tab(t){ tab = t; const b = app && app.querySelector(`.pn-tab[data-tab='${t}']`); if(b) b.click(); },
      // Hoy > tocar una clase de la Anual (30-12): abre Clases y lleva a esa clase, marcada un momento
      clave: c => claveClase(c),
      verClase(k){
        tab = 'clases'; const b = app && app.querySelector(".pn-tab[data-tab='clases']"); if(b) b.click();
        const c = app && [...app.querySelectorAll("[data-pane='clases'] [data-cli]")].find(x => x.dataset.cli === k); if(!c) return;
        c.scrollIntoView({block:'center'}); c.classList.add('pn-card--ver'); setTimeout(() => c.classList.remove('pn-card--ver'), 2200);
      },
      alumnos: () => NOTAS,
      autFicha, // ficha del alumno: autorización y exención de responsabilidad
      async alumno(nombre, que){
        tab = 'alumnos'; const b = app && app.querySelector(".pn-tab[data-tab='alumnos']"); if(b) b.click();
        await abrirAlumno(nombre, que);
      },
      fsub(x){ if(x === 'gastos'){ let u = null; try{ u = sessionStorage.getItem(KEY + '-sueldos'); }catch(_){} x = u || ([0, 1].includes(new Date().getMonth()) ? 'sueldosv' : 'gastos'); } fSub = x; if(app && app.querySelector('.pn-finz')) mostrarFsub(); },
      anotar: b => anotarFondo(b), // vuelve al tiro; la promesa se cumple cuando la planilla lo guardó
      pendientes: () => colaLeer().length,
      fin: () => FIN,
      datos: () => alDia(cacheLeer('anual')),
      verano: () => VER || cacheLeer('verano'),
      async cargarVerano(){ // para el buscador: trae Verano sin abrir la pestaña
        if(VER) return VER;
        try{ const r = await (await fetch(API_VERANO, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({}, auth, {accion:'panel'}))})).json(); if(r.ok) cacheGuardar('verano', r); }catch(_){}
        return VER || cacheLeer('verano');
      }
    };
  } else load();
})();
