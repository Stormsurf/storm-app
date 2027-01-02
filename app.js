// App Storm (app.stormsurf.cl): aviso para instalar en el celular y notificaciones con OneSignal.
(() => {
  const C = window.STORM_APP || {};
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const movil = ios || /Android/i.test(ua);
  // App de App Store / Google Play (app-tiendas/): abre esta misma web y trae sus propios avisos (StormAvisos).
  // Ahí no hay avisos de navegador: Notification y OneSignal se reemplazan por los del celular, y no se pide instalar.
  const cap = window.Capacitor, nativa = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const AV = nativa && cap.Plugins && cap.Plugins.StormAvisos ? cap.Plugins.StormAvisos : null;
  const standalone = nativa || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (AV) {
    const N = { permission: 'default', requestPermission: async () => { try { N.permission = (await AV.pedirPermiso()).permiso; } catch (_) {} return N.permission; } };
    try { window.Notification = N; } catch (_) {}
    const est = () => AV.estado().then(r => { if (r.permiso !== N.permission) { N.permission = r.permiso; if (typeof decidir === 'function') decidir(); } }).catch(() => {});
    est(); addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') est(); });
  }
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} }
  };
  const auth = () => { try { const a = JSON.parse(ls.get(C.clave) || 'null'); return a && a.email ? a : null; } catch (_) { return null; } };
  const callado = k => { const t = +ls.get(k) || 0; return Date.now() < t; };
  const callar = (k, dias) => ls.set(k, String(Date.now() + dias * 864e5));
  const ICON = C.raiz + 'icons/storm-app-180.png', NAME = C.nombre || 'Storm';
  const svg = {
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
    dotsH: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>'
  };

  // ---------- Banner (uno a la vez) ----------
  let banner = null;
  function quitar() { if (banner) { banner.remove(); banner = null; } }
  function mostrar(html, onGo, onX) {
    quitar();
    const d = document.createElement('div'); d.className = 'st-app'; d.innerHTML = html;
    d.querySelector('.st-go').onclick = onGo;
    d.querySelector('.st-x').onclick = () => { quitar(); onX && onX(); };
    document.body.appendChild(d); banner = d;
  }
  const step = (n, ic, t, sub) => `<div class="st-step"><span class="st-n">${n}</span><span class="st-ic">${ic}</span><span>${t}${sub ? '<small>' + sub + '</small>' : ''}</span></div>`;
  function guia() {
    const s = document.createElement('div'); s.className = 'st-sheet';
    s.innerHTML = `<div class="st-card"><h3>Agrega ${NAME} a tu celular</h3><p class="st-sub">Son 3 toques y queda como app, con avisos de Storm.</p>`
      + (ios
        ? step(1, svg.share, 'Toca <b>Compartir</b>', 'Está en la barra de Safari. Si no lo ves, toca primero los ···')
        + step(2, svg.plus, 'Elige <b>Agregar a inicio</b>', 'Baja un poco en la lista si no aparece')
        + step(3, svg.check, 'Toca <b>Agregar</b>', 'Después ábrela desde el ícono de Storm')
        : step(1, svg.dots, 'Toca los <b>⋮</b> de Chrome', 'Arriba a la derecha')
        + step(2, svg.plus, 'Elige <b>Agregar a pantalla principal</b>', 'o "Instalar app"')
        + step(3, svg.check, 'Toca <b>Agregar</b>', '¡Listo!'))
      + '<button class="st-ok">Entendido</button></div>';
    s.onclick = e => { if (e.target === s || e.target.classList.contains('st-ok')) s.remove(); };
    document.body.appendChild(s);
  }
  let instalar = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; decidir(); });

  // ---------- Notificaciones (OneSignal) ----------
  const T0 = Date.now(), ERRS = [];
  addEventListener('error', e => ERRS.push((e.message || 'error') + (e.filename ? ' @' + String(e.filename).split('/').pop() + ':' + e.lineno : '')));
  addEventListener('unhandledrejection', e => ERRS.push('promesa: ' + (e.reason && e.reason.message || e.reason)));
  let OS = null, osEstado = 'no empezó', permiso = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const pushPosible = () => !!C.appId && 'serviceWorker' in navigator && 'PushManager' in window && (!ios || standalone);
  window.STORM_APP_OK = true;
  // 1-1-2027: OneSignal se carga desde aquí, sin bloquear nada (antes, si su archivo se quedaba pegado, esta app no corría).
  // Si no cargó en 12 s, se intenta una vez más.
  const SDK = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
  const cargarSDK = extra => { const s = document.createElement('script'); s.src = SDK + (extra || ''); s.async = true; document.head.appendChild(s); };
  if (AV) {
    // Mismo uso que OneSignal web, pero por el celular: mismo OneSignal, mismo correo, mismos avisos.
    let tipo = null;
    OS = { nativo: true,
      Notifications: { requestPermission: () => Notification.requestPermission(), addEventListener() {} },
      User: { externalId: null, onesignalId: 'nativo',
        addTag: (k, v) => { if (k === 'tipo') { tipo = v; if (OS.User.externalId) AV.entrar({ id: OS.User.externalId, tipo }).catch(() => {}); } },
        PushSubscription: { get optedIn() { return Notification.permission === 'granted'; }, get id() { return Notification.permission === 'granted' ? 'nativo' : null; }, optIn: async () => {}, addEventListener() {} } },
      login: async id => { await AV.entrar(tipo ? { id, tipo } : { id }); OS.User.externalId = id; },
      logout: async () => { await AV.salir(); OS.User.externalId = null; } };
    osEstado = 'app de tiendas';
  }
  if (C.appId && !AV && !document.querySelector('script[src^="' + SDK + '"]')) {
    cargarSDK();
    setTimeout(() => { if (!OS && osEstado === 'no empezó') { osEstado = 'reintento'; cargarSDK('?r=' + Date.now()); } }, 12000);
  }
  if (C.appId && !AV) {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    OneSignalDeferred.push(async OneSignal => {
      osEstado = 'cargando';
      try {
        await OneSignal.init({ appId: C.appId, safari_web_id: C.safariId, serviceWorkerPath: 'OneSignalSDKWorker.js', serviceWorkerParam: { scope: '/' }, notifyButton: { enable: false }, autoResubscribe: true,
          welcomeNotification: { title: 'Storm 🌊', message: '¡Ya eres parte de la familia Storm! Aquí te avisaremos de las clases y novedades.' } });
        OS = OneSignal; osEstado = 'cargó';
        OneSignal.Notifications.addEventListener('permissionChange', () => { permiso = Notification.permission; ultimo = null; sincronizar(); decidir(); });
        try { OneSignal.User.PushSubscription.addEventListener('change', () => decidir()); } catch (_) {}
        sincronizar(); decidir();
      } catch (x) { osEstado = 'error: ' + (x && x.message || x); console.warn('OneSignal', x); }
    });
  }
  let ultimo = null;
  const ADMINS = ['isidoravergara@gmail.com', 'contacto@stormsurf.cl'];
  async function sincronizar() {
    if (!OS) return;
    const a = auth(), email = a ? String(a.email).toLowerCase() : '';
    if (email === ultimo) return;
    ultimo = email;
    try {
      // iPhone: cada ícono instalado tiene su propia suscripción. Si una administradora entra a Mi clase con su correo,
      // ese ícono no se registra: sus avisos (equipo y familia) le llegan una sola vez, por el ícono Storm (Isidora 6-12).
      // 1-1-2027 Isidora: quiere recibir en el ícono Storm todo lo que recibe un papá, así que ya no se saca (puede llegarle doble con el Panel).
      if (email) {
        await OS.login(email); OS.User.addTag('tipo', C.clave === 'storm-panel' ? 'equipo' : 'familia');
        // 1-1-2027: con el permiso del celular ya dado, la suscripción igual puede haber quedado apagada (optedOut). Se vuelve a encender sola.
        const ps = OS.User && OS.User.PushSubscription;
        if (ps && typeof Notification !== 'undefined' && Notification.permission === 'granted' && !ps.optedIn) await ps.optIn();
      }
      else if (OS.User && OS.User.externalId) await OS.logout();
    } catch (x) { console.warn('OneSignal login', x); }
  }
  async function activar() {
    quitar();
    // Se pide dentro del mismo toque (el iPhone lo exige). Sin OneSignal cargado, se pide directo; al cargar, OneSignal suscribe solo (autoResubscribe).
    try { if (OS) await OS.Notifications.requestPermission(); else await Notification.requestPermission(); } catch (_) {}
    permiso = Notification.permission;
    if (permiso === 'granted') { ultimo = null; sincronizar(); }
    if (permiso === 'granted') {
      ls.set('storm-push-ok', '1');
      mostrar(`<span class="st-bell">${svg.check}</span><p><b>¡Listo!</b>Te avisaremos aquí cuando Storm mande un mensaje.</p><button class="st-go">OK</button><button class="st-x" aria-label="Cerrar">×</button>`, quitar);
      banner.dataset.fijo = '1'; setTimeout(quitar, 5000);
    }
  }

  // ---------- Qué mostrar ----------
  // ---------- Mi clase: tarjeta grande arriba de todo (Isidora 1-1-2027: que los papás la instalen y activen avisos antes de partir) ----------
  const ARRIBA = C.clave === 'storm-mi-clase';
  let top = null, avisosCerrados = false;
  // Vista previa (solo *.pages.dev con ?demo=1): &avisos=no (no los activó) o &avisos=bloqueados (tocó "No permitir")
  const demoAvisos = () => { const q = new URLSearchParams(location.search); return /\.pages\.dev$/.test(location.hostname) && q.get('demo') === '1' && !avisosCerrados ? (q.get('avisos') || '') : ''; };
  function quitarTop() { if (top) { top.remove(); top = null; } if (typeof ponerFlecha === 'function') ponerFlecha(false); }
  function tarjeta(clase, html, acciones) {
    if (top && top.dataset.k === clase && document.body.contains(top)) return;
    quitarTop(); quitar();
    const d = document.createElement('section'); d.className = 'st-top ' + clase; d.dataset.k = clase; d.innerHTML = html;
    Object.keys(acciones).forEach(sel => d.querySelectorAll(sel).forEach(b => b.onclick = acciones[sel]));
    const ref = document.querySelector('.mc-hero') || document.querySelector('main > *');
    if (ref) ref.parentNode.insertBefore(d, ref); else document.body.prepend(d);
    top = d;
  }
  // Dónde está "Compartir" en el iPhone: Safari 26 (iOS 26) lo guarda en los ··· de abajo a la derecha; antes, al centro abajo.
  // Dentro de Instagram, Facebook, Gmail u otras apps no se puede agregar a inicio: primero hay que abrirla en Safari.
  const enOtraApp = /Instagram|FBAN|FBAV|FB_IAB|GSA\/|Line\/|LinkedInApp|Snapchat|Twitter|WhatsApp/i.test(ua);
  const safariV = +((ua.match(/Version\/(\d+)/) || [])[1] || 0), chromeIOS = /CriOS/.test(ua);
  const ios26 = safariV >= 26;
  const pasos = () => !ios
    ? step(1, svg.dots, 'Toca los <b>⋮</b> de Chrome', 'Arriba a la derecha')
      + step(2, svg.plus, 'Elige <b>Agregar a pantalla principal</b>', 'o "Instalar app"')
      + step(3, svg.check, 'Toca <b>Instalar</b> o <b>Agregar</b>', 'Después abre Storm desde el ícono nuevo')
    : enOtraApp
    ? step(1, svg.dotsH, 'Toca los <b>···</b> o el ícono de <b>Safari</b>', 'Arriba o abajo de esta pantalla')
      + step(2, svg.share, 'Elige <b>Abrir en Safari</b>', 'Aquí dentro no se puede agregar')
      + step(3, svg.plus, 'En Safari, sigue los pasos', 'Te van a aparecer aquí mismo')
    : chromeIOS
    ? step(1, svg.share, 'Toca <b>Compartir</b>', 'Arriba a la derecha, junto a la dirección')
      + step(2, svg.plus, 'Elige <b>Agregar a inicio</b>', 'Baja un poco en la lista si no aparece')
      + step(3, svg.check, 'Toca <b>Agregar</b>', 'Después abre Storm desde el ícono nuevo')
    // Safari del iPhone: sirve para todos los diseños (barra arriba o abajo, iOS 26 o antes)
    : step(1, svg.share, 'Toca <b>Compartir</b>', 'El cuadrado con la flecha, en la barra de Safari. Si no lo ves, toca primero los ··· o sube un poco la página')
      + step(2, svg.plus, 'Elige <b>Agregar a inicio</b>', 'Baja en la lista. Si no aparece, toca "Ver más"')
      + step(3, svg.check, 'Toca <b>Agregar</b>', 'Después abre Storm desde el ícono nuevo');
  // Flecha que apunta al botón de verdad (solo Safari del iPhone)
  let flecha = null;
  function ponerFlecha(si) {
    if (si && flecha && document.body.contains(flecha)) return;
    if (flecha) { flecha.remove(); flecha = null; }
    if (!si || !ios || enOtraApp || chromeIOS) return;
    flecha = document.createElement('div'); flecha.className = 'st-flecha' + (ios26 ? ' st-flecha--der' : '');
    flecha.innerHTML = '<span>' + (ios26 ? 'Toca los ···' : 'Toca Compartir') + '</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v15M6 13l6 6 6-6"/></svg>';
    document.body.appendChild(flecha);
  }
  function decidirArriba() {
    const a = auth();
    // Después de "Ahora no" queda un botón chico arriba para volver a ver los pasos.
    if (movil && !standalone && callado('storm-app-top') && !demoAvisos()) {
      return tarjeta('st-top--mini', `<button class="st-top__mini" data-ver><img src="${ICON}" alt="">Instalar Storm en tu celular</button>`,
        { '[data-ver]': () => { ls.set('storm-app-top', '0'); decidirArriba(); } });
    }
    if (movil && !standalone && !callado('storm-app-top') && !demoAvisos()) {
      return tarjeta('st-top--app' + (instalar ? '-i' : ''), `<div class="st-top__hd"><img src="${ICON}" alt=""><div><h2>Ten Storm en tu celular</h2><p>Por aquí te avisamos todo lo de la academia. Es muy importante que la tengas instalada.</p></div></div>`
        + (instalar ? `<button class="st-top__go" data-inst>Instalar Storm</button>` : `<div class="st-top__pasos">${pasos()}</div>`)
        + `<button class="st-top__no" data-no>Ahora no</button>`,
        { '[data-inst]': async () => { if (!instalar) return; instalar.prompt(); const r = await instalar.userChoice; instalar = null; if (r.outcome === 'accepted') quitarTop(); else decidirArriba(); },
          '[data-no]': () => { callar('storm-app-top', 1); decidirArriba(); } });
    }
    // 1-1-2027: siempre hay cómo activar los avisos mientras este celular no tenga una suscripción encendida
    // (permiso por pedir, permiso dado pero suscripción apagada, o avisos bloqueados en Ajustes).
    // Isidora 1-1-2027: si no los activó, se le recuerda CADA vez que abre la app ("Ahora no" la cierra solo en esta visita).
    // 1-1-2027 (Isidora): mientras este celular no tenga una suscripción CONFIRMADA (OneSignal cargado, encendida y con id),
    // sale una tarjeta en cada apertura. No depende de que OneSignal cargue. "Ahora no" la cierra solo en esta visita.
    if (typeof Notification !== 'undefined') permiso = Notification.permission;
    const ps = OS && OS.User && OS.User.PushSubscription;
    const confirmada = !!(ps && ps.optedIn && ps.id);
    const dA = demoAvisos();
    const app = standalone || !movil; // en el celular solo la app instalada recibe avisos (sin instalar sale la tarjeta de instalar)
    const sinSoporte = !AV && typeof Notification === 'undefined' || !('PushManager' in window) || !('serviceWorker' in navigator);
    const puede = dA || (a && C.appId && app && !confirmada && !avisosCerrados);
    const titulo = ls.get('storm-push-visto') ? 'Recuerda activar los avisos' : 'Activa los avisos';
    const cerrar = () => { avisosCerrados = true; ls.set('storm-push-visto', '1'); quitarTop(); };
    const hd = (h, t) => `<div class="st-top__hd"><span class="st-bell">${svg.bell}</span><div><h2>${h}</h2><p>${t}</p></div></div>`;
    const no = `<button class="st-top__no" data-no>Ahora no</button>`;
    if (!puede) return quitarTop();
    // Este ícono no puede recibir avisos (iPhone sin actualizar, o agregado de otra forma)
    if (dA === 'sinsoporte' || (!dA && sinSoporte)) {
      return tarjeta('st-top--push st-top--sin', hd('Recuerda activar los avisos', ios
        ? 'En este ícono no se pueden activar. Bórralo, abre app.stormsurf.cl en Safari y agrégalo con Compartir › Agregar a inicio. Si sigue igual, actualiza tu iPhone (Ajustes › General › Actualización de software).'
        : 'En este navegador no se pueden activar. Abre Storm en Chrome y agrégalo a tu pantalla de inicio.') + no, { '[data-no]': cerrar });
    }
    if (dA === 'no' || (!dA && permiso !== 'denied')) {
      // Permiso por pedir, o dado pero sin suscripción confirmada: el botón lo arregla.
      return tarjeta('st-top--push st-top--act', hd(titulo, 'Así te llega al celular todo lo de la academia.')
        + `<button class="st-top__go" data-act>Activar avisos</button>` + no,
        { '[data-act]': async () => {
            ls.set('storm-push-visto', '1'); quitarTop(); if (dA) return;
            try {
              if (Notification.permission === 'default') { if (OS) await OS.Notifications.requestPermission(); else await Notification.requestPermission(); }
              permiso = Notification.permission;
              if (OS && permiso === 'granted') { ultimo = null; await sincronizar(); const p2 = OS.User.PushSubscription; if (!p2.optedIn) await p2.optIn(); }
            } catch (x) { ERRS.push('activar: ' + (x && x.message || x)); }
            // Sin OneSignal cargado: se vuelve a abrir la app para que se conecte con el permiso ya dado.
            if (!OS && permiso === 'granted') return location.reload();
            setTimeout(decidirArriba, 1500);
          }, '[data-no]': cerrar });
    }
    {
      const pasosA = ios
        ? step(1, svg.dots, 'Abre <b>Ajustes</b> del iPhone', 'La app gris con el engranaje')
          + step(2, svg.bell, 'Toca <b>Notificaciones</b> y después <b>Storm</b>', 'Baja en la lista hasta encontrarla')
          + step(3, svg.check, 'Activa <b>Permitir notificaciones</b>', 'Listo, vuelve a Storm')
        : step(1, svg.dots, 'Mantén apretado el ícono de <b>Storm</b>', 'En tu pantalla de inicio')
          + step(2, svg.bell, 'Toca <b>Información de la app</b> › <b>Notificaciones</b>', 'o la ⓘ')
          + step(3, svg.check, 'Activa <b>Permitir notificaciones</b>', 'Listo, vuelve a Storm');
      return tarjeta('st-top--push', `<div class="st-top__hd"><span class="st-bell">${svg.bell}</span><div><h2>Recuerda activar los avisos</h2><p>Los tienes apagados, así que no te llega lo de la academia. Se prenden así:</p></div></div>`
        + `<div class="st-top__pasos">${pasosA}</div><button class="st-top__no" data-no>Ahora no</button>`,
        { '[data-no]': cerrar });
    }
    quitarTop();
  }

  // 1-1-2027: recuadro "Estado de avisos" que solo ve Isidora en Mi clase, para ver qué responde su celular.
  let diagBox = null;
  function diag() {
    try {
      const a = auth(), email = a ? String(a.email).toLowerCase() : '';
      let sesion = '';
      if (!email) { try { const r = ls.get(C.clave); sesion = r ? 'guardada sin correo (' + r.length + ' letras)' : 'nada guardado'; } catch (_) {} }
      const q = new URLSearchParams(location.search);
      // 1-1-2027: a Isidora ya le llegan los avisos; el recuadro queda solo en vistas previas (?demo=1&diag=1).
      const ver = (q.get('demo') === '1' && q.get('diag') === '1' && /\.pages\.dev$/.test(location.hostname));
      if (!ver || !ARRIBA) { if (diagBox) { diagBox.remove(); diagBox = null; } return; }
      const js = ([...document.scripts].map(s => s.src).find(s => /app\.js/.test(s)) || '').split('?')[1] || '?';
      const ps = OS && OS.User && OS.User.PushSubscription;
      let idOS = '—'; try { idOS = (OS && OS.User && OS.User.onesignalId) || '—'; } catch (_) {}
      let ext = '—'; try { ext = (OS && OS.User && OS.User.externalId) || '—'; } catch (_) {}
      const filas = [
        ['Versión', 'app.js ' + js],
        ['Instalada', (standalone ? 'sí' : 'no') + (navigator.standalone === true ? ' (iOS)' : '') + ' · ' + (ios ? 'iPhone' : movil ? 'Android' : 'PC')],
        ['Sesión', email || ('sin sesión: ' + sesion)],
        ['Permiso', typeof Notification === 'undefined' ? 'no existe Notification' : Notification.permission],
        ['PushManager', 'PushManager' in window ? 'sí' : 'NO'],
        ['serviceWorker', 'serviceWorker' in navigator ? 'sí' : 'NO'],
        ['OneSignal', (window.OneSignal ? 'script sí' : 'script NO') + ' · ' + osEstado + ' · ' + Math.round((Date.now() - T0) / 1000) + ' s'],
        ['Suscripción', ps ? ('optedIn ' + (ps.optedIn ? 'sí' : 'NO') + ' · id ' + (ps.id ? String(ps.id).slice(0, 8) + '…' : 'NINGUNO')) : '—'],
        ['Correo en OneSignal', ext],
        ['Usuario OneSignal', String(idOS).slice(0, 8) + (idOS !== '—' ? '…' : '')],
        ['Tarjeta', top ? top.dataset.k : 'ninguna' + (avisosCerrados ? ' (Ahora no)' : '')],
        ['Errores', ERRS.slice(-3).join(' | ') || 'ninguno'],
        ['Navegador', ua.replace(/^Mozilla\/5\.0 /, '').slice(0, 120)]
      ];
      if (!diagBox || !document.body.contains(diagBox)) {
        diagBox = document.createElement('section'); diagBox.className = 'st-diag';
        diagBox.style.cssText = 'margin:10px auto;max-width:560px;background:#fff;border:2px solid #F5D36B;border-radius:14px;padding:10px 12px;font:12px/1.4 -apple-system,system-ui,sans-serif;color:#2C2C2B;word-break:break-word';
        const ref = document.querySelector('.mc-hero') || document.querySelector('main > *');
        if (ref) ref.parentNode.insertBefore(diagBox, ref); else document.body.prepend(diagBox);
      }
      diagBox.innerHTML = '<b style="font-size:13px">Estado de avisos (solo tú lo ves)</b>' + filas.map(([k, v]) => '<div><span style="opacity:.6">' + k + ':</span> ' + String(v).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';') + '</div>').join('');
    } catch (x) { try { console.warn('diag', x); } catch (_) {} }
  }
  setInterval(diag, 2000);

  function decidir() {
    if (ARRIBA) { if (!(banner && banner.dataset.fijo)) decidirArriba(); diag(); return; }
    if (banner && banner.dataset.fijo) return;
    const a = auth();
    // 1) iPhone sin instalar: las notificaciones solo funcionan con la app en la pantalla de inicio.
    if (movil && !standalone && !callado('storm-app-aviso2')) {
      const texto = ios ? `<b>Ten ${NAME} en tu celular</b>Instálala para recibir los avisos de Storm.` : `<b>Ten ${NAME} en tu celular</b>Como una app, a un toque.`;
      return mostrar(`<img src="${ICON}" alt=""><p>${texto}</p><button class="st-go">Agregar</button><button class="st-x" aria-label="Cerrar">×</button>`,
        async () => { if (instalar) { instalar.prompt(); const r = await instalar.userChoice; instalar = null; if (r.outcome === 'accepted') quitar(); } else guia(); },
        () => callar('storm-app-aviso2', 5));
    }
    // 2) Con sesión iniciada: pedir permiso de notificaciones.
    if (a && OS && pushPosible() && permiso === 'default' && !callado('storm-push-aviso')) {
      return mostrar(`<span class="st-bell">${svg.bell}</span><p><b>Activa los avisos de Storm</b>Te llegan al celular los mensajes de tu grupo.</p><button class="st-go">Activar</button><button class="st-x" aria-label="Cerrar">×</button>`,
        activar, () => callar('storm-push-aviso', 3));
    }
    quitar();
  }

  // La sección guarda la sesión en localStorage al entrar o salir: revisamos cada pocos segundos.
  setInterval(() => { const e = (auth() || {}).email || ''; if (e !== (decidir.e || '')) { decidir.e = e; sincronizar(); decidir(); } }, 2500);
  // Al estar lista la página (no espera imágenes ni OneSignal, que pueden tardar o quedarse pegados).
  const partir = () => setTimeout(() => { decidir.e = (auth() || {}).email || ''; decidir(); setTimeout(decidir, 8000); }, ARRIBA ? 200 : 1200);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', partir); else partir();
})();

// ---------- Actualizar: botón ↻ y deslizar hacia abajo (como recargar la página) ----------
// La app igual se actualiza sola al abrirla y al volver a ella; esto es para pedirlo cuando uno quiera.
(() => {
  const ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>';
  window.STORM_REF_ICO = ICO;
  const escribiendo = () => { const a = document.activeElement; return !!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.value); };
  function actualizar(btn) {
    if (btn) btn.classList.add('go');
    if (typeof window.stormActualizar === 'function') {
      Promise.resolve(window.stormActualizar()).catch(() => {}).then(() => { if (btn) btn.classList.remove('go'); });
    } else location.reload();
  }
  window.stormRefrescar = actualizar;
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-actualizar]'); if (b) { e.preventDefault(); actualizar(b); } });

  // Deslizar hacia abajo desde arriba de todo.
  let y0 = null, dy = 0, ind = null;
  const LIM = 80;
  const bloqueado = t => !!(t.closest && t.closest('input,textarea,select,.st-sheet,.sp-mas,.pn-toast,[data-sin-ptr]')) || document.querySelector('.sp-mas, .st-sheet');
  addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || scrollY > 0 || bloqueado(e.target)) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 0 || scrollY > 0) { if (ind) ind.style.opacity = 0; return; }
    if (!ind) { ind = document.createElement('div'); ind.className = 'st-ptr'; ind.innerHTML = ICO; document.body.appendChild(ind); }
    const p = Math.min(1, dy / LIM);
    ind.style.opacity = p; ind.style.transform = `translateY(${Math.min(dy, LIM) * .7 - 20}px) rotate(${p * 270}deg)`;
  }, { passive: true });
  addEventListener('touchend', () => {
    if (y0 == null || !ind) { y0 = null; return; }
    const listo = dy >= LIM && !escribiendo(); y0 = null;
    if (listo) { ind.classList.add('go'); ind.style.transform = `translateY(${LIM * .7 - 20}px)`; setTimeout(() => actualizar(), 150); }
    else { ind.style.opacity = 0; }
  }, { passive: true });
})();
