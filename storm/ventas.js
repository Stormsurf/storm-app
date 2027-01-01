/* Storm · Ventas de cada día (Isidora 19-12-2026)
   "Sé que se cierra la caja, pero no veo cuánto se vendió online, POS, tienda, renta." Plata > Cada día:
   el total de cada día del mes, por tipo (clases, rentas, tienda, academias) y por forma de pago (online, POS, efectivo, transferencia).
   Al tocar un día se ve cosa por cosa. Solo administradores.
   Isidora (1-1-2027): la venta del día = lo que se hizo ese día (cada clase el día de la clase, no el día en que entró la plata),
   más la ganancia de clases (clases − instructores), comparadas con el mismo día de la semana del año anterior (viernes con viernes);
   al abrir el día también sale la misma fecha. "Día del pago" sigue disponible arriba. */
(() => {
  const API = '/api/reservas';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clp = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CL');
  const TIPOS = [['clases', 'Clases particulares'], ['rentas', 'Rentas'], ['tienda', 'Tienda'], ['anual', 'Academia Anual'], ['adultos', 'Academia Adultos']];
  const CORTO = { clases: 'Clases', rentas: 'Rentas', tienda: 'Tienda', verano: 'Verano', anual: 'Anual', adultos: 'Adultos' };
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
  .vd-modo{display:flex;background:#f0eeea;border-radius:999px;padding:3px;margin:0 0 12px}
  .vd-modo button{flex:1;border:0;background:none;border-radius:999px;padding:8px 10px;font:inherit;font-size:1.35rem;font-weight:600;color:#6d6c68;cursor:pointer}
  .vd-modo button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .vd-ant{font-size:1.3rem;color:#6d6c68;margin-top:4px}
  .vd-ant b{font-weight:700;white-space:nowrap}.vd-ant .up{color:#1d7a46}.vd-ant .dn{color:#a6402c}
  .vd-res .vd-ant{font-size:1.4rem;margin-top:6px}
  .vd-t{width:100%;border-collapse:collapse;font-size:1.35rem;margin-top:10px}
  .vd-t th{font-size:1.15rem;font-weight:600;color:#8a8986;text-align:right;padding:0 0 4px 8px;white-space:nowrap}
  .vd-t th:first-child{text-align:left;padding-left:0}
  .vd-t td{padding:5px 0 5px 8px;text-align:right;white-space:nowrap;border-top:1px solid #f0eeea}
  .vd-t td:first-child{text-align:left;padding-left:0;white-space:normal;color:#55544f}
  .vd-t tr.q td{font-weight:700;color:var(--ink)}
  .vd-t td.p{font-size:1.2rem;font-weight:700}.vd-t td.p.up{color:#1d7a46}.vd-t td.p.dn{color:#a6402c}
  .vd-t small{display:block;font-size:1.1rem;color:#8a8986;font-weight:400}
  .vd-aviso{font-size:1.3rem;color:#a6402c;margin-top:6px}
  .vd-demo{background:#E3F1F1;color:#0b4f53;border-radius:14px;padding:10px 14px;font-size:1.35rem;margin-bottom:12px}`;
  let el = null, auth = null, mes = '', datos = {}, abiertos = new Set(), demo = false, pide = 0, modo = 'hecho';
  const clave = () => modo + ':' + mes;
  const fCorta = f => { const [a, b, c] = f.split('-').map(Number); return DIAS[new Date(Date.UTC(a, b - 1, c)).getUTCDay()].slice(0, 3) + ' ' + c + ' ' + MESES[b - 1].slice(0, 3) + ' ' + a; };
  // Comparación con el año anterior: "Vie 2 ene 2026 · venta $954.390 ▼ -40% · ganancia $391.750 ▼ -18%"
  const pct = (a, b) => { if (!b) return ''; const d = Math.round((a - b) / Math.abs(b) * 100); return ` <b class='${d >= 0 ? 'up' : 'dn'}'>${d >= 0 ? '▲ +' : '▼ '}${d}%</b>`; };
  const Fc = f => { const t = fCorta(f); return t[0].toUpperCase() + t.slice(1); };
  // Isidora (1-1): que se entienda cómo se llega de la venta a cada número. Venta − instructores = queda (el total verde de su planilla 2026).
  const FILAS = [['Venta', x => x.total, ''], ['− Instructores', x => -(x.instructores || 0), ''], ['= Queda', x => x.total - (x.instructores || 0), 'q', 'Venta menos instructores'], ['Ganancia de clases', x => x.ganancia || 0, '', 'Solo clases menos instructores']];
  const mon = n => (n < 0 ? '−' : '') + clp(Math.abs(n));
  const pctN = (a, b) => b ? Math.round((a - b) / Math.abs(b) * 100) : null;
  const tabla = (x, tit, ant, antTit) => `<table class='vd-t'><tr><th></th><th>${esc(tit)}</th>${ant ? `<th>${esc(antTit)}</th><th></th>` : ''}</tr>${FILAS.map(([n, f, c, nota]) => { const a = f(x), b = ant ? f(ant) : 0, d = ant && n[0] !== '−' ? pctN(a, b) : null;
    return `<tr class='${c}'><td>${n}${nota ? `<small>${nota}</small>` : ''}</td><td>${mon(a)}</td>${ant ? `<td>${mon(b)}</td><td class='p ${d === null ? '' : d >= 0 ? 'up' : 'dn'}'>${d === null ? '' : (d >= 0 ? '+' : '') + d + '%'}</td>` : ''}</tr>`; }).join('')}</table>`;
  const AP = { anual: 'Academia Anual', adultos: 'Academia Adultos', verano: 'Academia de Verano' };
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
    const d = datos[clave()], hoy = hoyChile(), ant = mover(mes, -1), sig = mover(mes, 1);
    const cab = `<div class='vd-mes'><button data-vdm='-1' aria-label='Mes anterior' ${ant < PRIMER_MES ? 'disabled' : ''}>‹</button><h2>${esc(mesTxt(mes))}</h2><button data-vdm='1' aria-label='Mes siguiente' ${sig > hoy.slice(0, 7) ? 'disabled' : ''}>›</button></div>
      <div class='vd-modo' role='tablist'><button data-vdo='hecho' class='${modo === 'hecho' ? 'on' : ''}' role='tab' aria-selected='${modo === 'hecho'}'>Día de la clase</button><button data-vdo='pago' class='${modo === 'pago' ? 'on' : ''}' role='tab' aria-selected='${modo === 'pago'}'>Día del pago</button></div>`;
    if (!d) { el.innerHTML = `<div class='vd'>${demo ? `<div class='vd-demo'>Vista previa · datos de ejemplo, no se guarda nada.</div>` : ''}${cab}<div class='vd-sk'></div><div class='vd-sk'></div></div>`; return enlazar(); }
    if (d.error) { el.innerHTML = `<div class='vd'>${cab}<div class='vd-err'>No se pudieron traer las ventas. ${esc(d.error)}<br><button data-vdre>Intentar de nuevo</button></div></div>`; return enlazar(); }
    if (modo === 'hecho') return pintarHecho(d, hoy, cab);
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
  function pintarHecho(d, hoy, cab) {
    const max = Math.max(1, ...d.dias.map(x => x.total)), conVenta = d.dias.filter(x => x.total).length, n = d.dias.length;
    const item = i => `<div class='vd-it'><span>${esc(i.que || CORTO[i.tipo])}<small>${esc([i.hora, CORTO[i.tipo], i.como].filter(Boolean).join(' · '))}</small></span><b>${clp(i.monto)}</b></div>`;
    const itemAp = i => `<div class='vd-it'><span>${esc(i.que || AP[i.tipo])}<small>${esc([i.hora, (MEDIOS.find(([k]) => k === i.medio) || [, ''])[1]].filter(Boolean).join(' · '))}</small></span><b>${clp(i.monto)}</b></div>`;
    const apTxt = t => Object.keys(AP).filter(k => t[k]).map(k => CORTO[k] + ' ' + clp(t[k])).join(' · ');
    const apTot = Object.values(d.aparte || {}).reduce((t, v) => t + v, 0);
    const a = d.antes, rango = a ? (a.desde === a.hasta ? fCorta(a.desde) : fCorta(a.desde).replace(/ \d{4}$/, '') + ' al ' + fCorta(a.hasta)) : '';
    const resumen = `<div class='vd-res'><small>Vendido en ${esc(MESES[+mes.slice(5) - 1])}${mes === hoy.slice(0, 7) ? ' hasta hoy' : ''}</small><div class='vd-big'>${clp(d.total)}</div>
      ${tabla(d, mes === hoy.slice(0, 7) ? 'Este mes' : MESES[+mes.slice(5) - 1], a, a ? rango[0].toUpperCase() + rango.slice(1) : '')}${d.sinPago ? `<div class='vd-aviso'>${d.sinPago === 1 ? '1 clase no tiene' : d.sinPago + ' clases no tienen'} el pago del instructor anotado.</div>` : ''}
      <div class='vd-prom'>${n ? 'Promedio por día ' + clp(d.total / n) : ''}${conVenta < n && n ? ' · ' + (n - conVenta) + (n - conVenta === 1 ? ' día sin ventas' : ' días sin ventas') : ''}</div>
      ${d.total ? `<p class='vd-sub'>Qué se vendió</p><div class='vd-filas'>${TIPOS.filter(([k]) => d.tipos[k]).sort((x, y) => d.tipos[y[0]] - d.tipos[x[0]]).map(([k, t]) => `<div><span>${t}</span><b>${clp(d.tipos[k])}</b></div>`).join('')}</div>` : ''}
      ${apTot ? `<div class='vd-ver'><span>Academias<small>Lo que pagaron, aparte: ${esc(apTxt(d.aparte))}</small></span><b>${clp(apTot)}</b></div>` : ''}</div>`;
    const dias = d.dias.map(x => x.total || x.aparte ? `<div class='vd-dia${abiertos.has(x.fecha) ? ' on' : ''}' data-vdd='${x.fecha}' role='button' tabindex='0' aria-expanded='${abiertos.has(x.fecha)}'>
        <div class='vd-top'><span><i>›</i>${esc(diaTxt(x.fecha, hoy))}</span><b>${clp(x.total)}</b></div>
        <div class='vd-bar'><em style='width:${Math.max(2, Math.round(x.total / max * 100))}%'></em></div>
        <div class='vd-lin'>${esc(lineaTipos(x.tipos))}${x.aparte ? `<span class='vd-vl'>Aparte: ${esc(apTxt(x.aparteTipos))}</span>` : ''}</div>
        ${x.total ? `<div class='vd-ant'>Queda <b>${clp(x.total - x.instructores)}</b> · ganancia de clases <b>${clp(x.ganancia)}</b>${x.antes ? ` · ${esc(Fc(x.antes.fecha).replace(/ \d{4}$/, ''))}:${pct(x.total - x.instructores, x.antes.total - (x.antes.instructores || 0))}` : ''}</div>` : ''}
        <div class='vd-det'>${tabla(x, 'Este día', x.antes, x.antes ? Fc(x.antes.fecha) : '')}${x.mismaFecha ? `<p class='vd-sub'>Misma fecha del año pasado</p>${tabla(x, 'Este día', x.mismaFecha, Fc(x.mismaFecha.fecha))}` : ''}${x.lista.length ? `<p class='vd-sub'>Cosa por cosa</p>${x.lista.map(item).join('')}` : ''}${x.aparteLista.length ? `<p class='vd-sub'>Academias · aparte</p>${x.aparteLista.map(itemAp).join('')}` : ''}</div></div>`
      : `<div class='vd-dia cero'><div class='vd-top'><span>${esc(diaTxt(x.fecha, hoy))}</span><b>Sin ventas</b></div>${x.antes ? `<div class='vd-ant'>${esc(Fc(x.antes.fecha))}: venta <b>${clp(x.antes.total)}</b></div>` : ''}</div>`).join('');
    el.innerHTML = `<div class='vd'>${demo ? `<div class='vd-demo'>Vista previa · datos de ejemplo, no se guarda nada.</div>` : ''}${cab}${resumen}<div class='vd-dias'>${dias || `<div class='vd-vacio'>Todavía no hay ventas este mes.</div>`}</div>
      <p class='vd-nota'>Cuenta lo que se hizo cada día: cada clase particular el día de la clase (aunque se haya pagado antes o falte pagar; la de un pack vale el pack dividido por sus clases), cada renta el día que salió y la tienda el día de la venta. Las academias no tienen clase del día: van aparte con lo que pagaron. Queda = venta menos lo que se paga a los instructores (igual que el total verde de la planilla 2026). Ganancia de clases = solo las clases menos sus instructores (la tienda y las rentas tienen otros costos). Se compara con el mismo día de la semana del año pasado, y al abrir el día también con la misma fecha (de la planilla 2026, que tiene cada día de enero a junio; de julio a noviembre no hay días para comparar).${mes === PRIMER_MES ? ' Noviembre parte el 24, cuando todo empezó a anotarse en el Panel.' : ''}</p></div>`;
    enlazar();
  }
  function enlazar() {
    el.querySelectorAll('[data-vdm]').forEach(b => b.onclick = () => { mes = mover(mes, +b.dataset.vdm); abiertos.clear(); cargar(); });
    el.querySelectorAll('[data-vdo]').forEach(b => b.onclick = () => { if (modo === b.dataset.vdo) return; modo = b.dataset.vdo; cargar(); });
    const re = el.querySelector('[data-vdre]'); if (re) re.onclick = () => { delete datos[clave()]; cargar(); };
    el.querySelectorAll('[data-vdd]').forEach(b => { const t = () => { const f = b.dataset.vdd; abiertos.has(f) ? abiertos.delete(f) : abiertos.add(f); b.classList.toggle('on'); b.setAttribute('aria-expanded', abiertos.has(f)); };
      b.onclick = e => { if (e.target.closest('.vd-det')) return; t(); }; b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } }; });
  }
  async function cargar() {
    if (!el) return; if (!mes) mes = hoyChile().slice(0, 7);
    if (demo && !datos[clave()]) datos[clave()] = { ok: true, mes, desde: PRIMER_MES + '-24', total: 0, tipos: {}, medios: {}, aparte: {}, dias: [] };
    pintar(); if (demo) return;
    const k = clave(), n = ++pide;
    try { const d = await post(Object.assign({}, auth, { accion: modo === 'hecho' ? 'ventas-hechas' : 'ventas-dias', mes })); datos[k] = d; }
    catch (x) { if (!datos[k] || datos[k].error) datos[k] = { error: x.message }; }
    if (n === pide && k === clave()) pintar();
  }
  function demoDatos() {
    const hoy = hoyChile(), m = hoy.slice(0, 7), dias = [];
    const ej = [[{ tipo: 'clases', medio: 'online', monto: 45000, que: 'Clase Camila Rojas (21/12)', hora: '09:12' }, { tipo: 'clases', medio: 'pos', monto: 67500, que: 'Clase Familia Pérez (19/12)', hora: '11:05' }, { tipo: 'rentas', medio: 'pos', monto: 20000, que: 'Renta Tomás Vidal', hora: '12:40' }, { tipo: 'tienda', medio: 'efectivo', monto: 4000, que: 'Cera', hora: '13:10' }, { tipo: 'verano', medio: 'online', monto: 450000, que: 'Academia de Verano · Paula Soto', hora: '16:22' }],
      [{ tipo: 'clases', medio: 'pos', monto: 45000, que: 'Clase Martín Lagos (18/12)', hora: '10:30' }, { tipo: 'rentas', medio: 'efectivo', monto: 40000, que: 'Renta Robbe Neyns', hora: '11:00' }, { tipo: 'tienda', medio: 'pos', monto: 17000, que: 'Solarez Azul', hora: '15:45' }],
      [], [{ tipo: 'clases', medio: 'transferencia', monto: 202500, que: 'Pack Javiera Muñoz', hora: '10:02' }, { tipo: 'clases', medio: 'online', monto: 25000, que: 'Clase Diana Sukhova (18/12)', hora: '18:44' }, { tipo: 'verano', medio: 'transferencia', monto: 140000, que: 'Academia de Verano · comprobante', hora: '20:15' }],
      [{ tipo: 'rentas', medio: 'pos', monto: 60000, que: 'Renta Wout Lingier', hora: '10:15' }, { tipo: 'clases', medio: 'efectivo', monto: 22500, que: 'Clase Ana Díaz (16/12) · diferencia', hora: '' }, { tipo: 'tienda', medio: 'pos', monto: 22000, que: 'Surfmud', hora: '14:20' }]];
    const dia = (i) => new Date(Date.UTC(...hoy.split('-').map((x, j) => j === 1 ? x - 1 : +x)) - i * 86400000).toISOString().slice(0, 10);
    for (let i = 0; i < Math.min(+hoy.slice(8), 12); i++) { const it = ej[i % ej.length]; if (!it.length) continue;
      const x = { fecha: dia(i), total: 0, tipos: {}, medios: {}, lista: it.map(y => Object.assign({}, y)) };
      x.veranoLista = x.lista.filter(y => y.tipo === 'verano'); x.lista = x.lista.filter(y => y.tipo !== 'verano'); x.verano = x.veranoLista.reduce((t, y) => t + y.monto, 0);
      x.lista.forEach(y => { x.total += y.monto; x.tipos[y.tipo] = (x.tipos[y.tipo] || 0) + y.monto; x.medios[y.medio] = (x.medios[y.medio] || 0) + y.monto; }); dias.push(x); }
    const sumar = k => dias.reduce((o, x) => { Object.keys(x[k]).forEach(t => o[t] = (o[t] || 0) + x[k][t]); return o; }, {});
    return { ok: true, mes: m, hoy, desde: dia(Math.min(+hoy.slice(8), 12) - 1), total: dias.reduce((t, x) => t + x.total, 0), verano: dias.reduce((t, x) => t + x.verano, 0), tipos: sumar('tipos'), medios: sumar('medios'), dias };
  }
  // Vista previa "Día de la clase": los mismos ejemplos, con la academia aparte y el año pasado inventado.
  function demoHecho(p) {
    const COMO = { online: 'Online', pos: 'POS', efectivo: 'Efectivo', transferencia: 'Transferencia' }, ej = [[954390, 391750, 275000], [388000, 150000, 120000], [0, 0, 0], [312500, 120000, 90000], [176000, 60000, 50000]], mf = [403980, 140000, 110000];
    const sem = f => new Date(Date.UTC(...f.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - 364 * 86400000).toISOString().slice(0, 10), menos = f => (+f.slice(0, 4) - 1) + f.slice(4);
    const dias = []; for (let f = p.hoy; f >= p.desde; f = new Date(Date.UTC(...f.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - 86400000).toISOString().slice(0, 10)) {
      const x = p.dias.find(y => y.fecha === f), i = dias.length;
      const lista = x ? x.lista.map(y => Object.assign({}, y, { que: y.que.replace(/ \(\d\d\/\d\d\)/, '').replace(/^Pack /, 'Clase ') , como: /^Pack|Clase Javiera/.test(y.que) ? 'Pack' : COMO[y.medio] || '' })) : [];
      if (lista.length) lista.forEach(y => { if (y.que === 'Clase Javiera Muñoz') y.monto = 40500; });
      const tipos = {}; lista.forEach(y => tipos[y.tipo] = (tipos[y.tipo] || 0) + y.monto);
      const ap = x ? x.veranoLista : [];
      const ins = Math.round((tipos.clases || 0) * 0.4 / 5000) * 5000, e = ej[i % ej.length];
      dias.push({ fecha: f, total: lista.reduce((t, y) => t + y.monto, 0), tipos, lista, instructores: ins, ganancia: (tipos.clases || 0) - ins, aparte: ap.reduce((t, y) => t + y.monto, 0), aparteTipos: ap.length ? { verano: ap.reduce((t, y) => t + y.monto, 0) } : {}, aparteLista: ap,
        antes: { fecha: sem(f), total: e[0], ganancia: e[1], instructores: e[2] || 0 }, mismaFecha: { fecha: menos(f), total: mf[0], ganancia: mf[1], instructores: mf[2] } }); }
    const sumar = k => dias.reduce((o, x) => { Object.keys(x[k]).forEach(t => o[t] = (o[t] || 0) + x[k][t]); return o; }, {});
    const s2 = k => dias.reduce((t, x) => t + k(x), 0);
    return { ok: true, mes: p.mes, hoy: p.hoy, desde: p.desde, total: s2(x => x.total), ganancia: s2(x => x.ganancia), instructores: s2(x => x.instructores), sinPago: 0, tipos: sumar('tipos'), aparte: sumar('aparteTipos'),
      antes: { total: s2(x => x.antes.total), ganancia: s2(x => x.antes.ganancia), instructores: s2(x => x.antes.instructores), desde: dias[dias.length - 1].antes.fecha, hasta: dias[0].antes.fecha }, dias };
  }
  window.StormVentas = {
    montar(e, a) { css(); el = e; auth = a; },
    cargar,
    demo(e) { css(); el = e; demo = true; const d = demoDatos(); mes = d.mes; datos['pago:' + mes] = d; datos['hecho:' + mes] = demoHecho(d); abiertos.add(d.dias[0] && d.dias[0].fecha); pintar(); }
  };
})();
