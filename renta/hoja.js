/* Storm · Hoja de renta (Isidora 6-12-2026)
   La misma hoja que "Hoja de renta - Storm.pdf": datos, equipo que recibe, declaro que y precios por daño.
   Isidora (7-12): el cliente firma con el dedo (queda guardada con nombre, RUT, fecha y hora).
   La usan la recepción (en su celular o tablet, desde Tienda) y el cliente (en su propio celular, con el link que le mandan).
   StormHoja.montar(el, renta, textos, alCambiar) → { falta(), datos() } · StormHoja.vista(hoja, nombre) → html de la hoja aceptada */
(() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clp = n => '$' + Math.round(n || 0).toLocaleString('es-CL');
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const fechaC = f => { const [y, m, d] = String(f).split('-'); return DIAS[new Date(+y, m - 1, +d).getDay()] + ' ' + (+d) + '/' + (+m); };
  const sumarD = (f, n) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const dias = x => x.tiempo === 'dia' ? Math.max(1, x.dias || 1) : 1;
  // Cada día de renta son 24 horas (Isidora 25-11)
  const tiempoT = x => x.tiempo !== 'dia' ? 'Medio día' : (dias(x) > 1 ? dias(x) + ' días completos' : 'Día completo') + ' · vuelve ' + fechaC(sumarD(x.fecha, dias(x))) + ' ' + x.hora;
  const FIBRAS = ['Fibra 6 pies', 'Fibra 7 pies', 'Longboard'];
  const CSS = `
  .rh{--line:rgba(44,44,43,.12);color:#2C2C2B}
  .rh-t{margin:14px 0 6px;font-size:1.2rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#2C2C2B;padding-bottom:5px;border-bottom:2px solid #f2c94c}
  .rh-d{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:1.4rem}.rh-d span{color:#8a8986}.rh-d b{font-weight:600;min-width:0;overflow-wrap:anywhere}
  .rh-in{display:block;width:100%;box-sizing:border-box;border:1px solid #d9d6d0;border-radius:12px;padding:12px;font:inherit;font-size:1.6rem;margin-top:8px;background:#fff;color:#2C2C2B}
  .rh-in:focus{outline:none;border-color:#0f6e74}
  .rh-eq{margin:0;padding:0;list-style:none;font-size:1.45rem}.rh-eq li{padding:6px 0;border-bottom:1px solid var(--line)}.rh-eq li:last-child{border:0}
  .rh-eq .rh-in{margin-top:6px;padding:9px 12px;font-size:1.5rem}
  .rh-ch{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
  .rh-ch button{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:8px 12px;font:inherit;font-size:1.3rem;font-weight:600;color:#2C2C2B;cursor:pointer}
  .rh-ch button.on{background:#0f6e74;border-color:#0f6e74;color:#fff}
  .rh-ol{margin:0;padding-left:22px;font-size:1.4rem;line-height:1.45}.rh-ol li{margin:4px 0}
  .rh-p{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--line);font-size:1.35rem}.rh-p b{white-space:nowrap}
  .rh-sub{margin:10px 0 2px;font-size:1.1rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#8a8986}
  .rh-ck{display:flex;align-items:center;gap:10px;width:100%;margin-top:8px;border:1.5px solid var(--line);background:#fff;border-radius:12px;padding:11px 12px;font:inherit;font-size:1.45rem;color:#2C2C2B;text-align:left;cursor:pointer}
  .rh-ck i{flex:none;width:22px;height:22px;border-radius:6px;border:2px solid #b9b6b0;display:grid;place-items:center;font-style:normal;font-size:1.4rem;color:#fff}
  .rh-ck.on{border-color:#0f6e74}.rh-ck.on i{background:#0f6e74;border-color:#0f6e74}
  .rh-fz{position:relative;height:170px;margin-top:8px;border:1.5px dashed #b9b6b0;border-radius:14px;background:#fff;overflow:hidden}
  .rh-fz{touch-action:none;-webkit-user-select:none;user-select:none;overscroll-behavior:contain}.rh-fz canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair;-webkit-touch-callout:none}
  .rh-fz p{position:absolute;left:0;right:0;bottom:12px;margin:0;text-align:center;font-size:1.3rem;color:#a3a09a;pointer-events:none}
  .rh-fz.listo p{display:none}
  .rh-lb{display:block;margin:6px auto 0;border:0;background:none;font:inherit;font-size:1.3rem;font-weight:600;color:#0f6e74;cursor:pointer}
  .rh-img{display:block;width:100%;max-width:420px;margin-top:8px;border:1px solid var(--line);border-radius:12px;background:#fff}
  .rh-pie{font-size:1.25rem;color:#6d6c68;margin:6px 0 0}`;
  const css = () => { if (!document.getElementById('rh-css')) { const s = document.createElement('style'); s.id = 'rh-css'; s.textContent = CSS; document.head.appendChild(s); } };
  const declaro = h => `<p class='rh-t'>Declaro que</p><ol class='rh-ol'>${(h.declaro || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol>`;
  const precios = h => `<p class='rh-t'>Si se daña o se pierde</p>${(h.danos || []).map(([t, m]) => `<div class='rh-p'><span>${esc(t)}</span><b>${clp(m)}</b></div>`).join('')}
    <p class='rh-sub'>Tabla quebrada o perdida: valor de una tabla nueva</p>${(h.nueva || []).map(([t, m]) => `<div class='rh-p'><span>${esc(t)}</span><b>${clp(m)}</b></div>`).join('')}`;

  /** Hoja para firmar. alCambiar() avisa cuando cambia algo (para habilitar el botón Firmar). */
  function montar(el, x, h, alCambiar) {
    css(); alCambiar = alCambiar || (() => {});
    const f = { doc: x.rut || '', tel: x.telefono || '', fib: [], carnet: x.tiempo === 'dia' };
    el.classList.add('rh');
    el.innerHTML = `<p class='rh-t'>Datos</p><div class='rh-d'><span>Nombre</span><b>${esc(x.nombre)}</b><span>Fecha</span><b>${fechaC(x.fecha)} · ${esc(x.hora)}</b></div>
      <input data-doc class='rh-in' placeholder='RUT o pasaporte' autocomplete='off' autocapitalize='characters' value='${esc(f.doc)}'>
      <input data-tel class='rh-in' placeholder='Teléfono' inputmode='tel' autocomplete='tel' value='${esc(f.tel)}'>
      <p class='rh-t'>Equipo que recibo</p><ul class='rh-eq'>
        ${x.tablas ? `<li>${x.tablas} × Tabla soft</li>` : ''}
        ${x.fibras ? `<li>${x.fibras} × Tabla de fibra<div class='rh-ch'>${FIBRAS.map(t => `<button type='button' data-fib='${t}'>${t}</button>`).join('')}</div></li>` : ''}
        ${x.bodys ? `<li>${x.bodys} × Bodyboard</li>` : ''}
        ${x.trajes ? `<li>${x.trajes} × Traje</li>` : ''}
        <li style='color:#6d6c68'>${esc(tiempoT(x))}</li></ul>
      <button type='button' class='rh-ck${f.carnet ? ' on' : ''}' data-carnet><i>✓</i>Dejo mi carnet u otro documento de identidad</button>
      ${declaro(h)}${precios(h)}
      <p class='rh-t'>Firma</p><p class='rh-pie' style='margin-top:0'>Al firmar acepto lo de esta hoja.</p>
      <div class='rh-fz'><canvas></canvas><p>Firma aquí con el dedo</p></div>
      <button type='button' class='rh-lb' data-limpiar>Borrar firma</button>`;
    const q = s => el.querySelector(s);
    // Firma con el dedo (o con el mouse en el computador)
    const cv = q('canvas'), fz = q('.rh-fz'), ctx = cv.getContext('2d');
    let trazos = 0, ult = null;
    const ajustar = () => { const r = cv.getBoundingClientRect(); if (!r.width) return; const k = window.devicePixelRatio || 1; cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.lineWidth = 2.4; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#1d2a44'; trazos = 0; fz.classList.remove('listo'); };
    const pto = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    // Isidora (8-12): al firmar la pantalla se movía y a veces se cerraba la hoja. El recuadro queda quieto: el dedo sobre él no
    // desplaza la página (iPhone necesita además touchstart/touchmove con preventDefault) y, si el teclado estaba abierto, se cierra antes.
    const quieto = e => { if (e.cancelable) e.preventDefault(); };
    cv.addEventListener('touchstart', quieto, { passive: false }); cv.addEventListener('touchmove', quieto, { passive: false });
    cv.onpointerdown = e => { e.preventDefault(); const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur(); if (!cv.width || cv.width < 10) ajustar(); cv.setPointerCapture && cv.setPointerCapture(e.pointerId); ult = pto(e); ctx.beginPath(); ctx.arc(ult[0], ult[1], 1.2, 0, 7); ctx.fillStyle = '#1d2a44'; ctx.fill(); };
    cv.onpointermove = e => { if (!ult) return; e.preventDefault(); const p = pto(e); ctx.beginPath(); ctx.moveTo(ult[0], ult[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); ult = p; };
    cv.onpointerup = cv.onpointercancel = () => { if (!ult) return; ult = null; trazos++; fz.classList.add('listo'); alCambiar(); };
    requestAnimationFrame(ajustar);
    window.addEventListener('resize', function rs() { if (!cv.isConnected) return window.removeEventListener('resize', rs); if (!trazos) ajustar(); });
    const png = () => { const r = cv.getBoundingClientRect(), o = document.createElement('canvas'), k = Math.min(2, 700 / r.width); o.width = Math.round(r.width * k); o.height = Math.round(r.height * k); const c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, o.width, o.height); c.drawImage(cv, 0, 0, o.width, o.height); return o.toDataURL('image/png'); };
    q('[data-doc]').oninput = e => { f.doc = e.target.value; alCambiar(); };
    q('[data-tel]').oninput = e => { f.tel = e.target.value; };
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.fib) { f.fib = f.fib.includes(b.dataset.fib) ? f.fib.filter(t => t !== b.dataset.fib) : (x.fibras > 1 ? f.fib.concat(b.dataset.fib) : [b.dataset.fib]); el.querySelectorAll('[data-fib]').forEach(y => y.classList.toggle('on', f.fib.includes(y.dataset.fib))); alCambiar(); }
      else if (b.dataset.carnet !== undefined) { f.carnet = !f.carnet; b.classList.toggle('on', f.carnet); }
      else if (b.dataset.limpiar !== undefined) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore(); trazos = 0; fz.classList.remove('listo'); alCambiar(); }
    };
    const equipo = () => [x.tablas ? x.tablas + ' × Tabla soft' : '', x.fibras ? x.fibras + ' × ' + (f.fib.length ? f.fib.join(', ') : 'Tabla de fibra') : '', x.bodys ? x.bodys + ' × Bodyboard' : '', x.trajes ? x.trajes + ' × Traje' : ''].filter(Boolean);
    return {
      falta: () => f.doc.replace(/[^0-9a-z]/gi, '').length < 5 ? 'Escribe tu RUT o pasaporte' : x.fibras && !f.fib.length ? 'Elige qué tabla de fibra' : !trazos ? 'Firma con el dedo al final' : '',
      empezada: () => !!(trazos || f.doc.trim() !== (x.rut || '')),
      equipo, carnet: () => f.carnet,
      datos: () => ({ documento: f.doc.trim().toUpperCase(), telefono: f.tel.trim(), carnet: f.carnet, equipo: equipo(), trazo: png() })
    };
  }
  /** Hoja ya firmada (solo para ver). */
  function vista(H, nombre) {
    css(); const h = H.texto || {};
    if (h.papel) return `<div class='rh'><p class='rh-t'>Hoja en papel</p><p class='rh-pie' style='font-size:1.4rem;color:#2C2C2B'>☑ ${esc(nombre || 'El cliente')} firmó la hoja impresa el ${fechaC(H.firmada.fecha)} a las ${esc(H.firmada.hora)}${H.por ? ' · atendió ' + esc(H.por) : ''}.</p></div>`;
    return `<div class='rh'><p class='rh-t'>Datos</p><div class='rh-d'><span>Nombre</span><b>${esc(nombre || '')}</b><span>RUT o pasaporte</span><b>${esc(H.documento)}</b>${H.telefono ? `<span>Teléfono</span><b>${esc(H.telefono)}</b>` : ''}<span>Fecha</span><b>${fechaC(H.firmada.fecha)} · ${esc(H.firmada.hora)}</b></div>
      <p class='rh-t'>Equipo que recibo</p><ul class='rh-eq'>${String(H.equipo).split(' · ').map(e => `<li>${esc(e)}</li>`).join('')}<li>${H.carnet ? '☑ Dejó su carnet o documento' : '☐ No dejó carnet ni documento'}</li></ul>
      ${declaro(h)}${precios(h)}
      <p class='rh-t'>Firma</p>${H.firma ? `<img class='rh-img' src='${esc(H.firma)}' alt='Firma'>` : ''}<p class='rh-pie' style='font-size:1.4rem;color:#2C2C2B'>${esc(nombre || 'El cliente')} ${H.firma ? 'firmó' : 'aceptó'} esta hoja el ${fechaC(H.firmada.fecha)} a las ${esc(H.firmada.hora)}${H.por ? ' · ' + (H.por === 'Link' ? 'en su celular, con el link' : 'atendió ' + esc(H.por)) : ''}.</p></div>`;
  }
  window.StormHoja = { montar, vista };
})();
