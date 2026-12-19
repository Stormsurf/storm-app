/* Storm · Ventas de cada día (Isidora 19-12-2026)
   "Sé que se cierra la caja, pero no veo cuánto se vendió online, POS, tienda, renta." Plata > Cada día:
   el total de cada día del mes, por tipo (clases, rentas, tienda, academias) y por forma de pago (online, POS, efectivo, transferencia).
   Al tocar un día se ve cosa por cosa. Solo administradores. */
(() => {
  const API = '/api/reservas';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clp = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
  const TIPOS = [['clases', 'Clases particulares'], ['packs', 'Packs y gift cards'], ['rentas', 'Rentas'], ['tienda', 'Tienda'], ['anual', 'Academia Anual'], ['adultos', 'Academia Adultos']];
  const CORTO = { clases: 'Clases', packs: 'Packs', rentas: 'Rentas', tienda: 'Tienda', verano: 'Verano', anual: 'Anual', adultos: 'Adultos' };
  const MEDIOS = [['online', 'Online'], ['pos', 'POS'], ['efectivo', 'Efectivo'], ['transferencia', 'Transferencia']];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const PRIMER_MES = '2026-11'; // desde el 24-11 todo se anota en el Panel
  const mesTxt = m => { const [a, b] = m.split('-').map(Number); return MESES[b - 1] + ' ' + a; };
  const diaTxt = (f, hoy) => { const [a, b, c] = f.split('-').map(Number), d = DIAS[new Date(Date.UTC(a, b - 1, c)).getUTCDay()];
    const ayer = new Date(Date.UTC(...hoy.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - 86400000).toISOString().slice(0, 10);
    const t = (f === hoy ? 'Hoy · ' : f === ayer ? 'Ayer · ' : '') + d + ' ' + c; return t[0].toUpperCase() + t.slice(1); };
  const mover = (m, n) => { let [a, b] = m.split('-').map(Number); b += n; if (b < 1) { b = 12; a--; } if (b > 12) { b = 1; a++; } return a + '-' + String(b).padStart(2, '0'); };
  const CSS = `
  .vd{max-width:760px}
  .vd-mes{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 12px}
  .vd-mes h2{margin:0;font-size:1.9rem;text-transform:capitalize}
  .vd-mes button{border:1.5px solid var(--line);background:#fff;border-radius:999px;width:40px;height:40px;font:inherit;font-size:2rem;line-height:1;color:var(--ink);cursor:pointer}
  .vd-mes button[disabled]{opacity:.3;cursor:default}
  .vd-res{background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin-bottom:14px}
  .vd-res small{display:block;font-size:1.25rem;color:#6d6c68;font-weight:600}
  .vd-res .vd-big{font-size:3rem;font-weight:700;letter-spacing:-.01em;margin:2px 0 2px}
  .vd-res .vd-prom{font-size:1.35rem;color:#6d6c68}
  .vd-sub{font-size:1.2rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#8a8986;margin:14px 0 6px}
  .vd-filas>div{display:flex;justify-content:space-between;gap:10px;padding:6px 0;font-size:1.45rem;border-top:1px solid #f0eeea}
  .vd-filas>div:first-child{border-top:0}
  .vd-filas b{font-weight:600;white-space:nowrap}
  .vd-chips{display:flex;flex-wrap:wrap;gap:6px}
  .vd-chips span{background:#f4f2ee;border-radius:999px;padding:6px 12px;font-size:1.3rem}
  .vd-chips b{font-weight:700;margin-left:4px}
  .vd-dias{display:flex;flex-direction:column;gap:8px}
  .vd-dia{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px 16px;cursor:pointer}
  .vd-dia.cero{background:none;cursor:default;padding:8px 16px}
  .vd-dia.cero .vd-top span,.vd-dia.cero .vd-top b{color:#a3a29e;font-weight:500}
  .vd-top{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
  .vd-top span{font-size:1.5rem;font-weight:600}
  .vd-top b{font-size:1.7rem;font-weight:700;white-space:nowrap}
  .vd-top i{font-style:normal;display:inline-block;transition:transform .15s;color:#8a8986;margin-right:6px}
  .vd-dia.on .vd-top i{transform:rotate(90deg)}
  .vd-bar{height:6px;border-radius:999px;background:#f0eeea;margin:8px 0 6px;overflow:hidden}
  .vd-bar em{display:block;height:100%;background:#0f6e74;border-radius:999px}
  .vd-lin{font-size:1.3rem;color:#6d6c68;line-height:1.45}
  .vd-det{display:none;margin-top:8px}
  .vd-dia.on .vd-det{display:block}
  .vd-it{display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-top:1px solid #f0eeea;font-size:1.38rem}
  .vd-it span{min-width:0}
  .vd-it small{display:block;color:#8a8986;font-size:1.2rem;margin-top:1px}
  .vd-it b{font-weight:600;white-space:nowrap}
  .vd-ver{display:flex;justify-content:space-between;gap:10px;margin-top:14px;padding:10px 12px;background:#f4f2ee;border-radius:12px;font-size:1.4rem;color:#55544f}
  .vd-ver small{display:block;font-size:1.2rem;color:#8a8986;margin-top:1px}.vd-ver b{font-weight:600;white-space:nowrap}
  .vd-vl{display:block;color:#8a8986}
  .vd-nota{font-size:1.25rem;color:#8a8986;line-height:1.45;margin:14px 4px 0}
  .vd-vacio{background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px;color:#6d6c68;font-size:1.45rem}
  .vd-err{background:#fffaf8;border:1px solid #e7b9ad;color:#a6402c;border-radius:16px;padding:16px;font-size:1.4rem}
  .vd-err button{margin-top:10px;border:0;background:#0f6e74;color:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-weight:700;cursor:pointer}
  .vd-sk{height:120px;border-radius:18px;background:linear-gradient(90deg,#f1efeb,#f8f6f3,#f1efeb);background-size:200% 100%;animation:vd-sk 1.2s infinite;margin-bottom:10px}
  @keyframes vd-sk{to{background-position:-200% 0}}
  .vd-demo{background:#E3F1F1;color:#0b4f53;border-radius:14px;padding:10px 14px;font-size:1.35rem;margin-bottom:12px}`;
  let el = null, auth = null, mes = '', datos = {}, abiertos = new Set(), demo = false, pide = 0;
  const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
  function css() { if (document.getElementById('vd-css')) return; const s = document.createElement('style'); s.id = 'vd-css'; s.textContent = CSS; document.head.appendChild(s); }
  async function post(body) {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    const d = await r.json(); if (!d.ok) throw new Error(d.error || 'Error'); return d;
  }
  const lineaTipos = t => TIPOS.filter(([k]) => t[k]).map(([k]) => CORTO[k] + ' ' + clp(t[k])).join(' · ');
  const lineaMedios = m => MEDIOS.filter(([k]) => m[k]).map(([k, n]) => `<span>${n}<b>${clp(m[k])}</b></span>`).join('');
  function pintar() {
    if (!el) return;
    const d = datos[mes], hoy = hoyChile(), ant = mover(mes, -1), sig = mover(mes, 1);
    const cab = `<div class='vd-mes'><button data-vdm='-1' aria-label='Mes anterior' ${ant < PRIMER_MES ? 'disabled' : ''}>‹</button><h2>${esc(mesTxt(mes))}</h2><button data-vdm='1' aria-label='Mes siguiente' ${sig > hoy.slice(0, 7) ? 'disabled' : ''}>›</button></div>`;
    if (!d) { el.innerHTML = `<div class='vd'>${demo ? `<div class='vd-demo'>Vista previa · datos de ejemplo, no se guarda nada.</div>` : ''}${cab}<div class='vd-sk'></div><div class='vd-sk'></div></div>`; return enlazar(); }
    if (d.error) { el.innerHTML = `<div class='vd'>${cab}<div class='vd-err'>No se pudieron traer las ventas. ${esc(d.error)}<br><button data-vdre>Intentar de nuevo</button></div></div>`; return enlazar(); }
    // Todos los días del mes hasta hoy, también los que no tuvieron ventas (así se ve el ritmo)
    const por = {}; d.dias.forEach(x => por[x.fecha] = x);
    const fin = mes === hoy.slice(0, 7) ? hoy : mes + '-' + String(new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5), 0)).getUTCDate()).padStart(2, '0');
    const inicio = mes === d.desde.slice(0, 7) ? d.desde : mes + '-01', lista = [];
    for (let f = fin; f >= inicio; f = new Date(Date.UTC(...f.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - 86400000).toISOString().slice(0, 10)) lista.push(por[f] || { fecha: f, total: 0, tipos: {}, medios: {}, lista: [] });
    lista.forEach(x => { x.verano = x.verano || 0; x.veranoLista = x.veranoLista || []; });
    const max = Math.max(1, ...lista.map(x => x.total)), conVenta = lista.filter(x => x.total).length;
    const item = i => `<div class='vd-it'><span>${esc(i.que || CORTO[i.tipo])}<small>${esc([i.hora, CORTO[i.tipo], (MEDIOS.find(([k]) => k === i.medio) || [, ''])[1]].filter(Boolean).join(' · '))}</small></span><b>${clp(i.monto)}</b></div>`;
    const resumen = `<div class='vd-res'><small>Vendido en ${esc(MESES[+mes.slice(5) - 1])}${mes === hoy.slice(0, 7) ? ' hasta hoy' : ''}</small><div class='vd-big'>${clp(d.total)}</div>
      <div class='vd-prom'>${lista.length ? 'Promedio por día ' + clp(d.total / lista.length) : ''}${conVenta < lista.length && lista.length ? ' · ' + (lista.length - conVenta) + (lista.length - conVenta === 1 ? ' día sin ventas' : ' días sin ventas') : ''}</div>
      ${d.total ? `<p class='vd-sub'>Qué se vendió</p><div class='vd-filas'>${TIPOS.filter(([k]) => d.tipos[k]).sort((a, b) => d.tipos[b[0]] - d.tipos[a[0]]).map(([k, n]) => `<div><span>${n}</span><b>${clp(d.tipos[k])}</b></div>`).join('')}</div>
      <p class='vd-sub'>Cómo pagaron</p><div class='vd-chips'>${lineaMedios(d.medios)}</div>` : ''}
      ${d.verano ? `<div class='vd-ver'><span>Academia de Verano<small>Fondo aparte, no suma en las ventas</small></span><b>${clp(d.verano)}</b></div>` : ''}</div>`;
    const dias = lista.map(x => x.total || x.verano ? `<div class='vd-dia${abiertos.has(x.fecha) ? ' on' : ''}' data-vdd='${x.fecha}' role='button' tabindex='0' aria-expanded='${abiertos.has(x.fecha)}'>
        <div class='vd-top'><span><i>›</i>${esc(diaTxt(x.fecha, hoy))}</span><b>${clp(x.total)}</b></div>
        <div class='vd-bar'><em style='width:${Math.max(2, Math.round(x.total / max * 100))}%'></em></div>
        <div class='vd-lin'>${esc(lineaTipos(x.tipos))}${x.verano ? `<span class='vd-vl'>Aparte: Verano ${clp(x.verano)}</span>` : ''}</div>
        <div class='vd-det'>${x.lista.length ? `<p class='vd-sub'>Cómo pagaron</p><div class='vd-chips'>${lineaMedios(x.medios)}</div>
          <p class='vd-sub'>Cosa por cosa</p>${x.lista.map(item).join('')}` : ''}${x.veranoLista.length ? `<p class='vd-sub'>Academia de Verano · aparte</p>${x.veranoLista.map(item).join('')}` : ''}</div></div>`
      : `<div class='vd-dia cero'><div class='vd-top'><span>${esc(diaTxt(x.fecha, hoy))}</span><b>Sin ventas</b></div></div>`).join('');
    el.innerHTML = `<div class='vd'>${demo ? `<div class='vd-demo'>Vista previa · datos de ejemplo, no se guarda nada.</div>` : ''}${cab}${resumen}<div class='vd-dias'>${dias || `<div class='vd-vacio'>Todavía no hay ventas este mes.</div>`}</div>
      <p class='vd-nota'>Cuenta el día en que entró la plata: lo cobrado en la recepción, los links de pago y lo pagado online (clases, Anual y Adultos). La Academia de Verano se muestra aparte porque es un fondo aparte. No cuenta lo que falta pagar ni las transferencias que llegan directo al banco sin pasar por la app.${mes === PRIMER_MES ? ' Noviembre parte el 24, cuando todo empezó a anotarse en el Panel.' : ''}</p></div>`;
    enlazar();
  }
  function enlazar() {
    el.querySelectorAll('[data-vdm]').forEach(b => b.onclick = () => { mes = mover(mes, +b.dataset.vdm); abiertos.clear(); cargar(); });
    const re = el.querySelector('[data-vdre]'); if (re) re.onclick = () => { delete datos[mes]; cargar(); };
    el.querySelectorAll('[data-vdd]').forEach(b => { const t = () => { const f = b.dataset.vdd; abiertos.has(f) ? abiertos.delete(f) : abiertos.add(f); b.classList.toggle('on'); b.setAttribute('aria-expanded', abiertos.has(f)); };
      b.onclick = e => { if (e.target.closest('.vd-det')) return; t(); }; b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } }; });
  }
  async function cargar() {
    if (!el) return; if (!mes) mes = hoyChile().slice(0, 7);
    if (demo && !datos[mes]) datos[mes] = { ok: true, mes, desde: PRIMER_MES + '-24', total: 0, tipos: {}, medios: {}, dias: [] };
    pintar(); if (demo) return;
    const m = mes, n = ++pide;
    try { const d = await post(Object.assign({}, auth, { accion: 'ventas-dias', mes: m })); datos[m] = d; }
    catch (x) { if (!datos[m] || datos[m].error) datos[m] = { error: x.message }; }
    if (n === pide && m === mes) pintar();
  }
  function demoDatos() {
    const hoy = hoyChile(), m = hoy.slice(0, 7), dias = [];
    const ej = [[{ tipo: 'clases', medio: 'online', monto: 45000, que: 'Clase Camila Rojas (21/12)', hora: '09:12' }, { tipo: 'clases', medio: 'pos', monto: 67500, que: 'Clase Familia Pérez (19/12)', hora: '11:05' }, { tipo: 'rentas', medio: 'pos', monto: 20000, que: 'Renta Tomás Vidal', hora: '12:40' }, { tipo: 'tienda', medio: 'efectivo', monto: 4000, que: 'Cera', hora: '13:10' }, { tipo: 'verano', medio: 'online', monto: 450000, que: 'Academia de Verano · Paula Soto', hora: '16:22' }],
      [{ tipo: 'clases', medio: 'pos', monto: 45000, que: 'Clase Martín Lagos (18/12)', hora: '10:30' }, { tipo: 'rentas', medio: 'efectivo', monto: 40000, que: 'Renta Robbe Neyns', hora: '11:00' }, { tipo: 'tienda', medio: 'pos', monto: 17000, que: 'Solarez Azul', hora: '15:45' }],
      [], [{ tipo: 'packs', medio: 'transferencia', monto: 202500, que: 'Pack Javiera Muñoz', hora: '10:02' }, { tipo: 'clases', medio: 'online', monto: 25000, que: 'Clase Diana Sukhova (18/12)', hora: '18:44' }, { tipo: 'verano', medio: 'transferencia', monto: 140000, que: 'Academia de Verano · comprobante', hora: '20:15' }],
      [{ tipo: 'rentas', medio: 'pos', monto: 60000, que: 'Renta Wout Lingier', hora: '10:15' }, { tipo: 'clases', medio: 'efectivo', monto: 22500, que: 'Clase Ana Díaz (16/12) · diferencia', hora: '' }, { tipo: 'tienda', medio: 'pos', monto: 22000, que: 'Surfmud', hora: '14:20' }]];
    const dia = (i) => new Date(Date.UTC(...hoy.split('-').map((x, j) => j === 1 ? x - 1 : +x)) - i * 86400000).toISOString().slice(0, 10);
    for (let i = 0; i < Math.min(+hoy.slice(8), 12); i++) { const it = ej[i % ej.length]; if (!it.length) continue;
      const x = { fecha: dia(i), total: 0, tipos: {}, medios: {}, lista: it.map(y => Object.assign({}, y)) };
      x.veranoLista = x.lista.filter(y => y.tipo === 'verano'); x.lista = x.lista.filter(y => y.tipo !== 'verano'); x.verano = x.veranoLista.reduce((t, y) => t + y.monto, 0);
      x.lista.forEach(y => { x.total += y.monto; x.tipos[y.tipo] = (x.tipos[y.tipo] || 0) + y.monto; x.medios[y.medio] = (x.medios[y.medio] || 0) + y.monto; }); dias.push(x); }
    const sumar = k => dias.reduce((o, x) => { Object.keys(x[k]).forEach(t => o[t] = (o[t] || 0) + x[k][t]); return o; }, {});
    return { ok: true, mes: m, hoy, desde: dia(Math.min(+hoy.slice(8), 12) - 1), total: dias.reduce((t, x) => t + x.total, 0), verano: dias.reduce((t, x) => t + x.verano, 0), tipos: sumar('tipos'), medios: sumar('medios'), dias };
  }
  window.StormVentas = {
    montar(e, a) { css(); el = e; auth = a; },
    cargar,
    demo(e) { css(); el = e; demo = true; const d = demoDatos(); mes = d.mes; datos[mes] = d; abiertos.add(d.dias[0] && d.dias[0].fecha); pintar(); }
  };
})();
