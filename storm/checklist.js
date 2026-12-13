/* Checklist del día de la recepción (Isidora 11-12): las tareas del Checklist del día impreso.
   Se reinicia solo cada día. Isidora 13-12: se guarda en la app (no solo en este equipo), así lo marcado
   en el computador aparece en el celular y al revés. Sin internet se guarda aquí y se manda al volver. */
(() => {
  // Tareas del Checklist del día impreso (Isidora 11-12: más completo; 12-12: sin las de instructores, que son constantes; dispensador solo lunes; muffins solo jueves). Las de lycras solo en Verano (enero y febrero).
  const VER = [0, 1].includes(new Date().getMonth()) || /[?&]verano=1/.test(location.search), DIA = +((location.search.match(/[?&]dia=(\d)/) || [])[1] ?? new Date().getDay()); // 0 domingo … 4 jueves
  // Verano (Isidora 12-12): colación de la academia. Domingo a jueves jamón y queso; el jueves, muffins o donuts para el viernes.
  const JAMON = VER && DIA <= 4, MUFFIN = VER && DIA === 4;
  const GR = [
    ['Al abrir', [
      'Llegué a la hora',
      'Miré las clases de hoy en la app',
      'Revisé cuáles no han pagado o no tienen fichas',
      'Leí los avisos en Notas',
      'Revisé el celular de Storm: mensajes sin leer',
      'Prendí las máquinas Tuu y revisé la batería',
      'Saqué afuera los trajes mojados para que sigan secándose',
      'Ordené lo de los instructores; trajes secos a bodega',
      'Ventanas y espejos limpios (si no, los limpio)',
      'Hice el baño, barrí y trapeé la oficina'
    ].filter(Boolean)],
    ['Durante el día', [
      'Celular de Storm atendido (WhatsApp, llamadas e Instagram)',
      'Fichas listas antes de entrar al agua',
      'Rentas: hoja firmada y explicación de seguridad',
      'Baño revisado y oficina, deck y ducha barridos a mediodía',
      DIA === 1 && 'Dispensador de agua cargado · quedan 2+ bidones llenos',
      VER && 'Lycras colgadas, secándose por el lado del color',
      'Tienda ordenada y sin polvo',
      JAMON && 'Jamón y queso descongelados (si no, bájalos al refrigerador)',
      MUFFIN && 'Muffins o donuts del viernes: bájalos hoy al refrigerador'
    ].filter(Boolean)],
    ['Al cerrar', [
      'Todas las clases de hoy con su pago anotado',
      'Rentas de medio día devueltas',
      'Todo cobrado desde el catálogo de la Tuu y anotado en la app',
      'Total de la Tuu calza con la app',
      'Cerré el día en la app',
      'Trajes enjuagados y colgados, tablas limpias',
      'Leash enjuagados, con velcros cerrados y ordenados',
      'Lo seco, guardado en la bodega',
      'Hice el baño, barrí y trapeé la oficina; barrí deck y ducha',
      VER && 'Lycras dobladas por color en el canasto de poleras',
      'Basureros revisados; los llenos, vaciados',
      'Clases de mañana: avisé a cada instructor y mandé la ficha a quien no la ha llenado',
      'Todo apagado y cerrado con llave'
    ].filter(Boolean)]
  ];
  const CSS = `
  .ck{background:#fff;border:1px solid var(--line,rgba(44,44,43,.12));border-radius:18px;padding:14px 16px;margin-top:14px}
  .ck-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .ck-top b{font-size:1.6rem}.ck-top span{font-size:1.3rem;color:#6d6c68;white-space:nowrap}
  .ck-bar{height:6px;border-radius:99px;background:#EFECE8;margin:10px 0 4px;overflow:hidden}.ck-bar i{display:block;height:100%;background:#0f6e74;border-radius:99px;transition:width .2s}
  .ck-g{border-top:1px solid var(--line,rgba(44,44,43,.12));margin-top:8px}
  .ck-gh{display:flex;align-items:center;justify-content:space-between;width:100%;border:0;background:none;font:inherit;padding:10px 0 4px;cursor:pointer;color:#0f6e74;font-size:1.25rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
  .ck-gh em{font-style:normal;color:#8a8986;letter-spacing:0;text-transform:none;font-weight:500}.ck-gh em.ok{color:#2e8b57}
  .ck-i{display:flex;align-items:flex-start;gap:12px;width:100%;border:0;background:none;font:inherit;text-align:left;padding:9px 0;cursor:pointer;color:#2C2C2B;font-size:1.5rem;line-height:1.3}
  .ck-i i{flex:none;width:22px;height:22px;border:2px solid #2C2C2B;border-radius:6px;display:grid;place-items:center;margin-top:1px}
  .ck-i.on{color:#8a8986}.ck-i.on span{text-decoration:line-through}.ck-i.on i{background:#0f6e74;border-color:#0f6e74}
  .ck-i.on i::after{content:'';width:6px;height:11px;border:solid #fff;border-width:0 2.5px 2.5px 0;transform:rotate(45deg) translate(-1px,-1px)}
  .ck-fin{font-size:1.35rem;color:#2e8b57;font-weight:600;margin-top:8px}
  `;
  const KEY = 'storm-checklist-v3';
  const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); // día de Chile
  // c.on: textos de las tareas marcadas; c.cola: cambios que aún no llegan a la app
  const leer = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.dia === hoy()) return Object.assign({ cola: [] }, c); } catch (_) {} return { dia: hoy(), on: [], cola: [] }; };
  const guardar = c => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (_) {} };
  const todas = () => GR.flatMap(g => g[1]);
  let auth = null, alCambiar = () => {}, enCurso = null, otraVez = false;
  // Manda lo marcado aquí y trae lo marcado en otros equipos. alCambiar() solo si cambió algo.
  function sync() {
    if (!auth) return Promise.resolve();
    if (enCurso) { otraVez = true; return enCurso; }
    const c0 = leer(), mando = c0.cola.slice(), antes = JSON.stringify(c0.on);
    enCurso = fetch('/api/reservas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, auth, { accion: 'checklist', cambios: mando })) })
      .then(r => r.json()).then(d => {
        if (!d || !d.ok) return;
        const c = leer(); if (d.dia !== c.dia) return;
        c.cola = c.cola.slice(mando.length); // lo que se marcó mientras tanto se manda en la próxima
        let on = d.on.slice(); c.cola.forEach(x => { on = on.filter(k => k !== x.k); if (x.on) on.push(x.k); });
        c.on = on; guardar(c);
        if (JSON.stringify(on) !== antes) alCambiar();
      }).catch(() => {}).finally(() => { enCurso = null; if (otraVez) { otraVez = false; sync(); } });
    return enCurso;
  }
  let abierto = null;
  const actual = () => { const h = new Date().getHours(); return h < 11 ? 0 : h < 16 ? 1 : 2; };
  function html() {
    if (!document.getElementById('ck-css')) { const s = document.createElement('style'); s.id = 'ck-css'; s.textContent = CSS; document.head.appendChild(s); }
    const c = leer(), tot = todas().length, n = todas().filter(x => c.on.includes(x)).length;
    if (abierto === null) abierto = actual();
    let h = `<div class='ck' data-ck><div class='ck-top'><b>Tu checklist de hoy</b><span>${n} de ${tot}</span></div><div class='ck-bar'><i style='width:${Math.round(n / tot * 100)}%'></i></div>`;
    GR.forEach(([t, its], gi) => {
      const hechos = its.filter(x => c.on.includes(x)).length;
      h += `<div class='ck-g'><button class='ck-gh' data-ckg='${gi}'>${t}<em class='${hechos === its.length ? 'ok' : ''}'>${hechos === its.length ? '✓ listo' : hechos + ' de ' + its.length}</em></button>`;
      if (abierto === gi) h += its.map((x, i) => `<button class='ck-i${c.on.includes(x) ? ' on' : ''}' data-cki='${gi}.${i}'><i></i><span>${x}</span></button>`).join('');
      h += `</div>`;
    });
    if (n === tot) h += `<p class='ck-fin'>Todo listo. ¡Buen trabajo! 🌊</p>`;
    return h + `</div>`;
  }
  function activar(el, repintar) {
    el.querySelectorAll('[data-ckg]').forEach(b => b.onclick = () => { const g = +b.dataset.ckg; abierto = abierto === g ? -1 : g; repintar(); });
    el.querySelectorAll('[data-cki]').forEach(b => b.onclick = () => {
      const [g, i] = b.dataset.cki.split('.').map(Number), k = GR[g][1][i], c = leer(), on = !c.on.includes(k);
      c.on = on ? c.on.concat(k) : c.on.filter(x => x !== k); c.cola.push({ k, on }); guardar(c); repintar(); sync();
    });
  }
  // montar: la sesión y qué hacer cuando llega algo marcado en otro equipo
  window.StormCheck = { html, activar, sync, montar(a, cb) { auth = a; alCambiar = cb || alCambiar; sync(); } };
})();
