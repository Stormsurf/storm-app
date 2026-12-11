/* Checklist del día de la recepción (Isidora 11-12): solo lo realmente importante.
   Se marca en el celular y se reinicia solo cada día (se guarda en este equipo). */
(() => {
  const GR = [
    ['Al abrir', [
      'Clases de hoy: pagos, fichas e instructor',
      'Leí Notas y los mensajes del celular de Storm'
    ]],
    ['Durante el día', [
      'Celular de Storm atendido (WhatsApp, llamadas e Instagram)',
      'Nadie entra al agua sin ficha (clase) u Hoja de renta firmada (renta)',
      'Antes de entrar al agua, el instructor sabe si da otra clase'
    ]],
    ['Al cerrar', [
      'Total de la Tuu calza con la app y cerré el día',
      'Trajes, leash y tablas enjuagados; lo seco, a la bodega',
      'Clases de mañana: avisé a cada instructor y mandé las fichas que faltan',
      'Todo apagado y cerrado con llave'
    ]]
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
  const KEY = 'storm-checklist';
  const hoy = () => { const d = new Date(Date.now() - 4 * 3600e3); return d.toISOString().slice(0, 10); }; // Chile (UTC-3/-4): el día cambia de noche
  const leer = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.dia === hoy() ? c : { dia: hoy(), on: [] }; } catch (_) { return { dia: hoy(), on: [] }; } };
  const guardar = c => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (_) {} };
  let abierto = null;
  const actual = () => { const h = new Date().getHours(); return h < 11 ? 0 : h < 16 ? 1 : 2; };
  function html() {
    if (!document.getElementById('ck-css')) { const s = document.createElement('style'); s.id = 'ck-css'; s.textContent = CSS; document.head.appendChild(s); }
    const c = leer(), tot = GR.reduce((t, g) => t + g[1].length, 0), n = c.on.length;
    if (abierto === null) abierto = actual();
    let h = `<div class='ck' data-ck><div class='ck-top'><b>Tu checklist de hoy</b><span>${n} de ${tot}</span></div><div class='ck-bar'><i style='width:${Math.round(n / tot * 100)}%'></i></div>`;
    GR.forEach(([t, its], gi) => {
      const hechos = its.filter((_, i) => c.on.includes(gi + '.' + i)).length;
      h += `<div class='ck-g'><button class='ck-gh' data-ckg='${gi}'>${t}<em class='${hechos === its.length ? 'ok' : ''}'>${hechos === its.length ? '✓ listo' : hechos + ' de ' + its.length}</em></button>`;
      if (abierto === gi) h += its.map((x, i) => { const k = gi + '.' + i; return `<button class='ck-i${c.on.includes(k) ? ' on' : ''}' data-cki='${k}'><i></i><span>${x}</span></button>`; }).join('');
      h += `</div>`;
    });
    if (n === tot) h += `<p class='ck-fin'>Todo listo. ¡Buen trabajo! 🌊</p>`;
    return h + `</div>`;
  }
  function activar(el, repintar) {
    el.querySelectorAll('[data-ckg]').forEach(b => b.onclick = () => { const g = +b.dataset.ckg; abierto = abierto === g ? -1 : g; repintar(); });
    el.querySelectorAll('[data-cki]').forEach(b => b.onclick = () => { const c = leer(), k = b.dataset.cki; c.on = c.on.includes(k) ? c.on.filter(x => x !== k) : c.on.concat(k); guardar(c); repintar(); });
  }
  window.StormCheck = { html, activar };
})();
