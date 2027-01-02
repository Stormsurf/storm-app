/* Agenda Storm · Escuela (clases particulares): reservas, calendario de cada instructor y ajustes.
   Habla con /api/reservas (Cloudflare). Usa la misma sesión del Panel. */
(() => {
  const API = '/api/reservas';
  // Al tocar un aviso de clase nueva llega ?clase=REF: se abre esa clase apenas estén los datos
  let pedida = (() => { try { return new URLSearchParams(location.search).get('clase') || ''; } catch (_) { return ''; } })();
  // El correo de comentario nuevo llega con ?ver=resenas: se abre Ajustes > Reseñas (Isidora 30-12)
  let verPedido = (() => { try { return new URLSearchParams(location.search).get('ver') || ''; } catch (_) { return ''; } })();
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const DC = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clp = n => '$' + Math.round(n || 0).toLocaleString('es-CL');
  const utc = f => { const [y, m, d] = f.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const sumar = (f, n) => new Date(utc(f) + n * 86400000).toISOString().slice(0, 10);
  const dsem = f => new Date(utc(f)).getUTCDay();
  const fcorta = f => { const x = new Date(utc(f)); return DC[x.getUTCDay()] + ' ' + x.getUTCDate() + ' ' + MESES[x.getUTCMonth()].slice(0, 3); };
  const flarga = f => { const x = new Date(utc(f)); return DIAS[x.getUTCDay()] + ' ' + x.getUTCDate() + ' de ' + MESES[x.getUTCMonth()]; };
  const aMin = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
  const deMin = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const fin = (h, dur) => deMin(aMin(h) + (dur || (E ? E.duracion : 90)));
  // Isidora (1-1-2027): en Clases, las que ya terminaron (hora de término pasada, hora de Chile) se van a "Ver clases anteriores"
  // Desde las 19:00 (hora de Chile) la Agenda abre en el día siguiente, mientras nadie haya elegido otro día
  const diaInicio = () => minChile() >= 19 * 60 ? sumar(E.hoy, 1) : E.hoy;
  const minChile = () => { const [h, m] = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number); return h * 60 + m; };
  let hechasVistas = ''; // qué clases estaban terminadas la última vez que se pintó Clases
  const hecha = r => r.fecha < E.hoy || (r.fecha === E.hoy && aMin(r.hora) + (r.duracion || E.duracion || 90) <= minChile());
  const wa = t => { let n = String(t || '').replace(/\D/g, ''); if (n.length === 9 && n[0] === '9') n = '56' + n; if (n.length === 8) n = '569' + n; return n.length >= 10 ? n : ''; };

  const css = `
  .es-sub{display:flex;gap:6px;margin-top:14px;overflow-x:auto;scrollbar-width:none}
  .es-sub button{flex:none;border:1px solid var(--line);background:#fff;border-radius:999px;padding:9px 14px;font:inherit;font-size:1.35rem;font-weight:600;cursor:pointer;color:var(--ink)}
  .es-sub button.on{background:#0f6e74;border-color:#0f6e74;color:#fff}
  .es-link{display:flex;align-items:center;gap:10px;justify-content:space-between}
  .es-link code{font-size:1.35rem;background:#F3F1EC;border-radius:8px;padding:6px 9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .es-btn{border:0;border-radius:999px;background:var(--ink);color:#fff;font:inherit;font-weight:600;font-size:1.3rem;padding:8px 14px;cursor:pointer;white-space:nowrap}
  .es-btn.sec{background:#fff;color:var(--ink);border:1.5px solid var(--line)}
  .es-btn.peligro{background:#fff;color:#a12c1c;border:1.5px solid #e9c3bb}
  .es-btn[disabled]{opacity:.5}
  .es-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
  .es-chip{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:7px 12px;font:inherit;font-size:1.3rem;cursor:pointer;color:var(--ink)}
  .es-dia-wrap{overflow-x:auto;margin:0 -4px;padding:0 4px 6px}
  .es-dia{display:grid;gap:0 4px;min-width:min-content}
  .es-dh{text-align:center;padding:4px 2px 8px;font-size:1.25rem;line-height:1.2;text-transform:none;letter-spacing:0;color:var(--ink)}
  .es-dh *{text-transform:none;letter-spacing:0}
  .es-dh b{display:block;margin-top:4px;color:var(--ink);font-size:1.3rem}
  .es-dh small{display:block;color:#8a8986;font-size:1.1rem;font-weight:500}
  .es-av{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#9a9893;color:#fff;font-weight:700;font-size:1.2rem}
  .es-dcol{position:relative;background:#fff;border-radius:10px}
  .es-dhoras{background:transparent}
  .es-dhoras span{position:absolute;right:4px;transform:translateY(-50%);font-size:1.1rem;color:#8a8986;font-weight:500;letter-spacing:0;text-transform:none}
  .es-dc{position:absolute;left:0;right:0;border:0;border-top:1px solid #f0eee9;background:transparent;padding:0;cursor:pointer}
  .es-dc.no{background:#ECEAE6;cursor:default}
  .es-dc:not(.no):hover{background:#E3F1F1}
  .es-db{position:absolute;left:3px;right:3px;border:0;border-left:4px solid #61A1C8;border-radius:8px;background:#DCEBF5;color:#1d4f70;text-align:left;padding:4px 6px;font:inherit;font-size:1.15rem;line-height:1.25;overflow:hidden;cursor:pointer;z-index:2}
  .es-db b{display:block;font-size:1.2rem;color:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .es-db small{display:block;opacity:.9}
  .es-dbh{display:block;font-style:normal;font-size:1.1rem;font-weight:700;opacity:.85;white-space:nowrap;padding-right:18px}
  @media (max-width:600px){.es-dbf{display:none}}
  .es-f input[type=date]{-webkit-appearance:none;appearance:none;min-width:0;width:100%;box-sizing:border-box;min-height:44px;text-align:left}
  .es-f input[type=date]::-webkit-date-and-time-value{text-align:left}
  .es-f label{min-width:0}
  .es-dbp{float:right;font-style:normal;width:18px;height:18px;border-radius:50%;background:#2f9a6a;color:#fff;font-size:1.1rem;font-weight:800;display:grid;place-items:center;margin-left:4px}
  .es-dbp.no{background:#e0a03a}
  .es-dbic{float:right;display:flex;flex-direction:column;gap:3px;margin-left:4px}.es-dbic .es-dbp{float:none;margin:0}.es-dbfi svg{width:12px;height:12px}
  .es-db.pend{background:#E3F1F1;color:#0f6e74;border:1.5px dashed #0f6e74}
  .es-db.otra{background:#F3F1EC;color:#6b6a67;border:1.5px dashed #c9c5bd;cursor:default;z-index:1}
  @media (min-width:1000px){.es-db{font-size:1.25rem}.es-db b{font-size:1.4rem}.es-dbh{font-size:1.2rem}} /* computador: letras de las clases levemente más grandes, mismo tamaño de calendario (Isidora 16-11) */
  .es-mes{background:#fff;border:1px solid var(--line);border-radius:18px;padding:10px 10px 6px;margin:0 0 10px}
  .es-mesh{display:flex;align-items:center;gap:4px;margin-bottom:4px}
  .es-mesh>button{flex:none;width:40px;height:40px;border:0;background:none;border-radius:50%;font:inherit;font-size:2.2rem;line-height:1;color:var(--ink);cursor:pointer}
  .es-messel{position:relative;display:flex;align-items:center}
  .es-mest{flex:1;display:flex;justify-content:center;gap:2px}
  .es-messel select{-webkit-appearance:none;appearance:none;border:0;background:none;font:inherit;font-size:1.6rem;font-weight:700;color:var(--ink);padding:6px 20px 6px 6px;cursor:pointer}
  .es-messel:after{content:'';position:absolute;right:6px;width:7px;height:7px;border:solid #55544f;border-width:0 1.8px 1.8px 0;transform:translateY(-2px) rotate(45deg);pointer-events:none}
  .es-mesg{display:grid;grid-template-columns:repeat(7,1fr);text-align:center}
  .es-mesg>span{font-size:1.15rem;color:#8a8986;padding:4px 0 2px}
  .es-md{border:0;background:none;font:inherit;color:var(--ink);cursor:pointer;padding:3px 0 1px;display:flex;flex-direction:column;align-items:center;gap:1px;min-height:44px}
  .es-md b{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-size:1.4rem;font-weight:500}
  .es-md.fuera b{color:#b9b7b2}
  .es-md.hoy b{color:#0f6e74;font-weight:800;box-shadow:inset 0 0 0 1.5px #0f6e74}
  .es-md.sel b{background:#0f6e74;color:#fff;font-weight:700;box-shadow:none}
  .es-md i{display:flex;gap:2px;height:5px}.es-md s{width:5px;height:5px;border-radius:50%;background:#0f6e74;opacity:.75}
  .es-md.fuera s{opacity:.3}
  .es-wk{scroll-margin-top:12px}
  .es-mes{margin-top:14px}
  @media (max-width:999px){.sp-shell .es-mes,.es-emb .es-mes{margin-bottom:76px}}
  .sp-cal .es-mes{margin:0;padding:8px 6px 4px}
  .sp-cal .es-messel select{font-size:1.4rem;padding-right:18px}
  .sp-cal .es-mesh{gap:0}.sp-cal .es-mesh>button{width:24px;height:34px;font-size:1.9rem}.sp-cal .es-mest{min-width:0}
  .sp-cal .es-md{min-height:38px}.sp-cal .es-md b{width:28px;height:28px;font-size:1.25rem}
  .es-ahora{position:absolute;left:0;right:0;border-top:2px solid #e0484e;z-index:3}
  /* cascarón: barra abajo en el celular, menú a la izquierda en el computador */
  .ap-top,.pn-head{display:none}
  .es-nav{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;justify-content:space-around;background:#fff;border-top:1px solid var(--line);padding:6px 4px calc(6px + env(safe-area-inset-bottom));box-shadow:0 -4px 18px rgba(0,0,0,.04)}
  .es-brand,.es-nav .es-nueva,.es-yo{display:none}
  .es-ni{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;border:0;background:none;font:inherit;font-size:1.1rem;font-weight:600;color:#8a8986;padding:6px 2px;cursor:pointer;border-radius:12px;min-width:0}
  .es-ni span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
  .es-ni svg{width:23px;height:23px}
  .es-ni.on{color:#0f6e74}
  .es-main{padding-bottom:96px}
  .es-side{display:contents}.es-side .sp-cal{display:none}
  .es-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 0 14px}
  .es-top h2{margin:0;font-size:2.3rem;font-weight:600;line-height:1.15}
  .es-topb{display:flex;align-items:center;gap:12px;flex:none}
  .es-nueva{border:0;background:#0f6e74;color:#fff;border-radius:999px;padding:10px 16px;font:inherit;font-size:1.35rem;font-weight:700;cursor:pointer;white-space:nowrap}
  .es-salir-m{border:0;background:none;color:#8a8986;font:inherit;font-size:1.25rem;text-decoration:underline;cursor:pointer;padding:0}
  .es-modal{position:fixed;inset:0;z-index:50;background:rgba(30,30,28,.45);display:flex;align-items:flex-end;justify-content:center}
  .es-sheet{background:#EFECE8;width:100%;max-width:720px;max-height:92vh;overflow:auto;border-radius:20px 20px 0 0;padding:6px 10px 16px}
  .es-sheet .pn-card{margin-top:6px}
  .es-mh{display:flex;align-items:center;justify-content:space-between;gap:10px}.es-mh h3{margin:0}
  .es-x{border:0;background:#F3F1EC;border-radius:999px;width:36px;height:36px;font-size:1.6rem;color:#555;cursor:pointer;flex:none}
  @media (min-width:1000px){
    main .pn{max-width:1440px}
    .es-app{display:grid;grid-template-columns:230px minmax(0,1fr);gap:28px;align-items:start;margin-top:8px}
    .es-side{display:flex;flex-direction:column;gap:14px;min-width:0}.es-side .sp-cal{display:block}.es-side .sp-cal:empty{display:none} /* Agenda sola en el computador: calendario del mes debajo del menú (Isidora 8-12) */
    .es-nav{position:static;flex-direction:column;justify-content:flex-start;align-items:stretch;gap:2px;border:1px solid var(--line);border-radius:18px;padding:18px 12px;box-shadow:none}
    .es-brand{display:flex;align-items:center;gap:10px;padding:2px 8px 16px;font-weight:600;font-size:1.6rem;color:#8a8986}
    .es-brand img{width:84px;height:auto}
    .es-nav .es-nueva{display:block;margin:0 0 12px;width:100%}
    .es-ni{flex:none;flex-direction:row;gap:12px;font-size:1.45rem;padding:11px 12px;color:var(--ink)}
    .es-ni:hover{background:#F3F1EC}
    .es-ni.on{background:#E3F1F1;color:#0f6e74}
    .es-yo{display:block;margin-top:18px;padding:14px 8px 0;border-top:1px solid var(--line);font-size:1.15rem;color:#8a8986;word-break:break-all}
    .es-yo button{display:block;margin-top:6px;border:0;background:none;padding:0;font:inherit;color:#0f6e74;text-decoration:underline;cursor:pointer}
    .es-main{padding-bottom:24px}
    .es-top{margin-top:0}
    .es-topb{display:none}
    .es-modal{align-items:center}
    .es-sheet{border-radius:20px}
  }
  /* computador: más ancho y en columnas */
  @media (min-width:1000px){
    .pn .pn-stats{grid-template-columns:2fr 1fr 1fr}
    .pn .pn-stat--main{grid-column:auto}
    .es-dl{display:grid;grid-template-columns:1fr 1fr;gap:0 12px;align-items:start}
    .es-2c{display:grid;grid-template-columns:1.3fr 1fr;gap:0 12px;align-items:start}
    .es-cols{columns:2;column-gap:12px}
    .es-cols>.pn-card{break-inside:avoid;display:inline-block;width:100%}
  }
  .es-chip.on{background:#0f6e74;border-color:#0f6e74;color:#fff}
  .es-chip.es-oc small{display:block;margin:2px 0 0;font-size:1.05rem}
  .es-chip.es-oc{border-style:dashed;color:#9a978f;background:#f7f6f3}.es-chip.es-oc small{color:#b4541f;opacity:1}
  .es-chip.es-oc.arm{border:1.5px solid #d9822b;background:#fff4e8;color:var(--ink)}
  .es-chip.es-oc.on{background:#0f6e74;border:1.5px solid #d9822b;color:#fff}.es-chip.es-oc.on small{color:#ffd9b0}
  .es-chip small{opacity:.65;margin-left:4px}
  .es-dia{margin:18px 0 6px;font-size:1.3rem;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:#0f6e74}
  .es-r{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px;margin-top:8px}
  .es-r-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
  .es-h{font-size:1.9rem;font-weight:700;line-height:1}
  .es-h small{display:block;font-size:1.15rem;font-weight:500;opacity:.6;margin-top:3px}
  .es-who{flex:1}
  .es-who b{display:block;font-size:1.5rem;font-weight:600}
  .es-who small{display:block;font-size:1.25rem;opacity:.7;line-height:1.4}
  .es-ins{display:inline-block;background:#E3F1F1;color:#0f6e74;border-radius:999px;padding:3px 10px;font-size:1.2rem;font-weight:700;margin:6px 4px 0 0}
  .es-est{display:inline-block;border-radius:999px;padding:3px 10px;font-size:1.15rem;font-weight:700;margin:6px 4px 0 0;background:#fbeee2;color:#b5662b}
  .es-com{margin:8px 0 0;font-size:1.3rem;background:#F3F1EC;border-radius:10px;padding:8px 10px;line-height:1.4}
  .es-imp{margin:8px 0 0;font-size:1.3rem;background:#f8e3df;color:#7a2e1f;border-radius:10px;padding:8px 10px;line-height:1.4}.es-imp b{color:#a6402c}
  .es-impc{background:#f8e3df;border:1.5px solid #e3a99c;border-radius:14px;padding:12px 14px;margin:0 0 14px;color:#7a2e1f;font-size:1.4rem;line-height:1.45}
  .es-dbi{display:block;margin-top:2px;color:#a6402c!important;font-weight:700}.es-impc h4{margin:0 0 6px;font-size:1.45rem;color:#a6402c}.es-impc p{margin:4px 0 0}
  .es-acc{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
  .es-box{background:#F3F1EC;border-radius:14px;padding:12px;margin-top:10px}
  .es-box p{margin:0 0 8px;font-size:1.35rem}
  .es-f{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .es-f label{display:block;font-size:1.2rem;font-weight:600}
  .es-f label.w{grid-column:1/-1}
  .es-f input,.es-f select,.es-f textarea{display:block;width:100%;margin-top:4px;border:1px solid var(--line);border-radius:10px;padding:9px 10px;font:inherit;font-size:1.4rem;background:#fff;color:var(--ink)}
  .es-err{color:#a12c1c;font-size:1.3rem;margin:8px 0 0}
  .es-cal{margin-top:6px}
  .es-cd{padding:10px 0;border-bottom:1px solid var(--line)}
  .es-cd:last-child{border-bottom:0}
  .es-cdh{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:1.4rem;font-weight:600}
  .es-pre{display:flex;gap:4px;flex:none}
  .es-cdh .es-pre button{text-decoration:none;border:1px solid var(--line);background:#fff;border-radius:999px;padding:5px 10px;font-weight:600;color:var(--ink)}
  .es-cdh .es-pre button.on{background:#0f6e74;border-color:#0f6e74;color:#fff}
  .es-cdh button{border:0;background:none;font:inherit;font-size:1.2rem;color:#0f6e74;text-decoration:underline;cursor:pointer;padding:0}
  .es-slots{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
  .es-s{border:1.5px solid #bfe0cc;background:#effaf3;color:#2f7a4d;border-radius:10px;padding:6px 9px;font:inherit;font-size:1.25rem;font-weight:600;cursor:pointer;line-height:1.15;text-align:left}
  .es-s small{display:block;font-size:1rem;font-weight:500;opacity:.8;max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .es-s.no{border-color:var(--line);background:#fff;color:#a5a39f;text-decoration:line-through}
  .es-s.res{border-color:#0f6e74;background:#0f6e74;color:#fff;cursor:default;text-decoration:none}
  .es-s.apag{border-color:var(--line);background:#fff;color:#6b6a67}
  .es-s.pas{opacity:.45;cursor:default}
  .es-ley{display:flex;flex-wrap:wrap;gap:10px;font-size:1.15rem;opacity:.75;margin-top:8px}
  .es-ley i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}
  .es-wk{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:12px}
  .es-wk b{text-align:center}
  .es-wk button{flex:none;white-space:nowrap;border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font:inherit;font-size:1.3rem;cursor:pointer;color:var(--ink)}
  .es-tab{width:100%;border-collapse:collapse;font-size:1.35rem;margin-top:6px}
  .es-tab th{font-size:1.15rem;text-align:left;opacity:.6;font-weight:600;padding:4px}
  .es-tab td{padding:4px}
  .es-tab td small{display:block;font-size:1.1rem;opacity:.6;line-height:1.3}
  .es-tab input{width:100%;border:1px solid var(--line);border-radius:8px;padding:7px 8px;font:inherit;font-size:1.35rem}
  .es-insrow{display:grid;grid-template-columns:1fr 1.4fr auto;gap:6px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}
  .es-insrow input{border:1px solid var(--line);border-radius:8px;padding:7px 8px;font:inherit;font-size:1.3rem;min-width:0}
  .es-insrow b{font-size:1.4rem}
  .es-sw{display:inline-flex;align-items:center;gap:8px;font-size:1.25rem;cursor:pointer;color:#8a8986}
  .es-sw input{position:absolute;opacity:0;width:0;height:0}
  .es-tg{width:38px;height:22px;border-radius:999px;background:#d6d3ce;position:relative;transition:.15s;flex:none}
  .es-tg:after{content:'';position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.15s}
  .es-sw input:checked+.es-tg{background:#0f6e74}.es-sw input:checked+.es-tg:after{left:19px}
  .es-ajt{margin-bottom:12px}
  .es-pago{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px;padding:10px;border-radius:12px;background:#fbeee2}
  .es-pago span{font-size:1.3rem;font-weight:700;color:#b5662b;margin-right:4px}
  .es-pago button{border:1.5px solid #e0a03a;background:#fff;color:#7a4a1a;border-radius:999px;padding:7px 12px;font:inherit;font-size:1.3rem;font-weight:600;cursor:pointer}
  .es-papel{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:1.3rem;color:#55544f;cursor:pointer}.es-papel input{width:20px;height:20px;accent-color:#0f6e74}
  .es-modal .es-sheet{position:relative}
  .es-x{position:sticky;top:0}
  .es-tabs2{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 14px}.es-tabs2 .es-nueva{margin-left:auto}
  .es-tabs2 .es-chip.on{background:#0f6e74;border-color:#0f6e74;color:#fff}
  @media (max-width:999px){.es-tabs2{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-right:-16px;padding-right:16px}.es-tabs2 .es-chip{flex:none}.es-tabs2 .es-nueva{position:fixed;right:16px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:25;padding:14px 20px;font-size:1.5rem;box-shadow:0 8px 24px rgba(15,110,116,.35)}}
  .es-op{padding:12px 0;border-bottom:1px solid var(--line)}.es-op:last-child{border-bottom:0}.es-op b{font-size:1.4rem}.es-op p{margin:3px 0 8px;font-size:1.25rem;color:#6b6a67}
  .es-op select{border:1px solid var(--line);border-radius:10px;padding:9px 10px;font:inherit;font-size:1.35rem;background:#fff;max-width:100%}
  .es-op .es-f{margin-top:10px}
  .es-toast{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:10px;background:#1f2b2b;color:#fff;border-radius:14px;padding:12px 16px;font-size:1.4rem;max-width:min(92vw,520px);box-shadow:0 10px 30px rgba(0,0,0,.18);animation:esT 5s forwards}
  .es-toast.mal{background:#8a2f22}
  .es-ti{flex:none;width:24px;height:24px;border-radius:50%;background:#2f9a6a;display:grid;place-items:center;font-weight:800;font-size:1.3rem}.es-toast.mal .es-ti{background:#fff;color:#8a2f22}
  @keyframes esT{0%{opacity:0;transform:translate(-50%,12px)}6%{opacity:1;transform:translate(-50%,0)}85%{opacity:1}100%{opacity:0;visibility:hidden}}
  .es-r{border-left:5px solid #2f9a6a}.es-r--pend{border-left-color:#e0a03a}.es-r--mal{border-left-color:#c0503a}.es-r--gris{border-left-color:#c9c6c0}
  .es-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px;align-items:center}
  .es-tags .es-ins{margin:0}
  .es-st{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:3px 10px 3px 4px;font-size:1.15rem;font-weight:700;background:#e5f2ea;color:#2f7a4d}
  .es-st i{width:18px;height:18px;border-radius:50%;background:#2f9a6a;color:#fff;display:grid;place-items:center;font-style:normal;font-size:1.05rem}.es-st i svg{width:12px;height:12px}
  .es-st.pend i{background:#e0a03a}.es-st.mal i{background:#c0503a}.es-st.gris i{background:#a9a6a0}
  .es-st.pend{background:#fbeee2;color:#b5662b}.es-st.mal{background:#f8e3df;color:#a6402c}.es-st.gris{background:#eeece8;color:#8a8986}
  .es-ct{display:flex;gap:8px;flex:none}
  .es-ctb{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:#E3F1F1;color:#0f6e74;text-decoration:none}
  .es-ctb.wa{background:#25D366;color:#fff}.es-ctb svg{width:22px;height:22px}
  .es-res{display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:8px;margin:0 0 12px}
  .es-rt{display:grid;grid-template-columns:auto 1fr;column-gap:10px;align-items:center;text-align:left;background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px;font:inherit;color:var(--ink);cursor:pointer}
  .es-rt i{grid-row:span 3;width:40px;height:40px;border-radius:12px;background:#E3F1F1;color:#0f6e74;display:grid;place-items:center}.es-rt i svg{width:22px;height:22px}
  .es-rt.pend i{background:#fbeee2;color:#b5662b}
  .es-rt b{font-size:2.2rem;line-height:1}.es-rt span{font-size:1.2rem;color:#55544f}.es-rt small{font-size:1.1rem;color:#8a8986}
  @media (max-width:999px){.es-rt{grid-template-columns:1fr;padding:10px 12px}.es-rt i{grid-row:auto;width:34px;height:34px;margin-bottom:6px}.es-rt b{font-size:2rem}.es-rt small{display:none}}
  .es-ajw{max-width:760px}
  .es-intro{margin:0 0 12px;font-size:1.35rem;color:#6b6a67}
  .es-nota{margin:8px 0 0;font-size:1.2rem;color:#8a8986}
  .es-ich{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}.es-ich b{font-size:1.6rem}
  .es-det{margin-top:12px;border-top:1px solid var(--line);padding-top:10px}
  .es-det summary{cursor:pointer;font-size:1.3rem;font-weight:600;color:#0f6e74}
  .es-tar{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 8px;margin-top:8px}
  .es-tar label{font-size:1.15rem;color:#6b6a67;display:block;min-width:0}
  .es-tar input{width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;padding:7px 8px;font:inherit;font-size:1.3rem;margin-top:2px}
  .es-como ul{margin:6px 0 0;padding-left:18px;font-size:1.3rem;line-height:1.5;color:#55544f}
  .es-ajw .es-cdh{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .es-aviso{background:#fbeee2;color:#7a4317;border-radius:14px;padding:12px 14px;font-size:1.35rem;line-height:1.45;margin-top:12px}
  /* páginas completas (nueva clase, detalle de clase, cliente) */
  .es-pg{position:fixed;inset:0;z-index:70;background:#F7F6F3;display:flex;flex-direction:column;color:var(--ink,#2C2C2B);--line:rgba(44,44,43,.12);--ink:#2C2C2B}
  .es-pgh{flex:none;display:flex;align-items:center;gap:6px;padding:calc(10px + env(safe-area-inset-top)) 12px 10px;background:#F7F6F3}
  .es-pgh h2{margin:0;font-size:2.2rem;font-weight:600}
  .es-back{width:44px;height:44px;border:0;background:none;border-radius:50%;display:grid;place-items:center;cursor:pointer;color:var(--ink);flex:none}.es-back svg{width:26px;height:26px}.es-back:hover{background:#ECEAE6}
  .es-pgb{flex:1;overflow:auto;padding:4px 20px 24px;-webkit-overflow-scrolling:touch}
  .es-pgb>*{max-width:640px;margin-left:auto;margin-right:auto}
  .es-pgf{flex:none;padding:12px 20px calc(12px + env(safe-area-inset-bottom));background:#F7F6F3;border-top:1px solid var(--line)}
  .es-pgf>*{max-width:640px;margin-left:auto;margin-right:auto}
  .es-pgf .es-err{text-align:center;margin:0 auto 8px}
  .es-big{display:block;width:100%;border:0;border-radius:999px;background:#0f6e74;color:#fff;font:inherit;font-size:1.7rem;font-weight:600;padding:16px;cursor:pointer}.es-big[disabled]{opacity:.5}
  @media (min-width:1000px){.es-pg{left:auto;width:560px;box-shadow:-20px 0 60px rgba(0,0,0,.15)}}
  .es-lb{display:block;font-size:1.45rem;color:#55544f;margin:18px 0 8px;font-weight:500}
  .es-lb small{font-size:1.2rem;color:#8a8986;font-weight:400}
  .es-in{display:block;width:100%;box-sizing:border-box;min-height:54px;border:1px solid #d9d6d0;border-radius:14px;background:#fff;padding:12px 16px;font:inherit;font-size:1.6rem;color:var(--ink);-webkit-appearance:none;appearance:none}
  textarea.es-in{min-height:90px;resize:vertical}
  select.es-in{background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2355544f' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 14px center/20px;padding-right:44px}
  .es-in:focus{outline:2px solid #0f6e74;outline-offset:-1px;border-color:transparent}
  .es-2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}.es-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  .es-2 .es-lb,.es-3 .es-lb{margin-top:18px}
  .es-pick{display:flex;align-items:center;gap:14px;width:100%;min-height:68px;border:1px solid #d9d6d0;border-radius:16px;background:#fff;padding:10px 16px 10px 12px;font:inherit;text-align:left;cursor:pointer;color:var(--ink)}
  .es-pick .es-rx b{font-weight:500}.es-pick.vacio .es-rx b{color:#8a8986;font-weight:400}
  .es-avl{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:1.5rem;background:#E9DDFB;color:#6B3FA0}.es-avl svg{width:22px;height:22px}
  .es-avl.xl{width:72px;height:72px;font-size:2.4rem}
  .es-mchips{display:flex;flex-wrap:wrap;gap:8px}
  .es-mchips .es-chip{padding:10px 16px;font-size:1.45rem}
  .es-caja{background:#fff;border:1px solid #e3e0da;border-radius:18px;padding:4px 16px 16px;margin-top:20px}
  .es-caja>b{display:block;font-size:1.6rem;margin-top:14px}
  .es-chk{display:flex;align-items:center;gap:10px;margin-top:14px;font-size:1.4rem;color:#55544f;cursor:pointer}.es-chk input{width:22px;height:22px;accent-color:#0f6e74;flex:none}
  .es-gt{margin:22px 0 8px;font-size:1.35rem;font-weight:600;color:#8a8986}
  .es-grp{background:#fff;border:1px solid #e3e0da;border-radius:18px;overflow:hidden}
  .es-row{display:flex;align-items:center;gap:14px;width:100%;box-sizing:border-box;padding:14px 16px;border:0;border-top:1px solid #eeebe6;background:#fff;font:inherit;text-align:left;color:var(--ink);text-decoration:none}
  .es-grp>.es-row:first-child{border-top:0}
  button.es-row,a.es-row,label.es-row{cursor:pointer}button.es-row:hover,a.es-row:hover{background:#FAF9F7}
  .es-ri{flex:none;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:#E3F1F1;color:#0f6e74;font-style:normal;font-weight:800;font-size:1.6rem}.es-ri svg{width:22px;height:22px}
  .es-ri.ok{background:#e5f2ea;color:#2f7a4d}.es-ri.pend{background:#fbeee2;color:#b5662b}.es-ri.mal{background:#f8e3df;color:#a6402c}.es-ri.gris{background:#eeece8;color:#8a8986}.es-ri.lila{background:#EFE8FB;color:#6B3FA0}
  .es-rx{flex:1;min-width:0}.es-rx b{display:block;font-size:1.6rem;font-weight:500;line-height:1.25}.es-rx small{display:block;font-size:1.35rem;color:#77756f;margin-top:2px;line-height:1.35}
  .es-rc{flex:none;color:#a5a39f;font-size:2.2rem;line-height:1}
  .es-row.rojo .es-rx b{color:#a12c1c}
  .es-row .es-sw{flex:none}
  .es-rpago{padding:4px 16px 14px;display:flex;flex-wrap:wrap;gap:8px}
  .es-gcprev{padding:6px 16px 10px}.es-gcprev img{display:block;width:100%;border-radius:10px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
  .es-gcf input{width:auto;flex:none;padding:8px 10px;font-size:1.4rem}
  .es-cbr{cursor:pointer}.es-cbr input{width:22px;height:22px;accent-color:#0f6e74;flex:none;margin:0}.es-cbr em{flex:none;font-style:normal;font-weight:600;font-size:1.5rem}
  .es-cbt{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 10px}.es-cbt small{font-size:1.35rem;color:#77756f}.es-cbt b{font-size:2.2rem}
  .es-cbp{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px}.es-cbp button{border:1.5px solid #cfd9d9;background:#fff;color:#0f6e74;border-radius:999px;padding:10px 4px;font:inherit;font-size:1.3rem;font-weight:600;cursor:pointer}.es-cbp button[disabled]{opacity:.45}
  .es-cbq{font-size:1.3rem;color:#77756f;text-align:center;margin:12px 0 0}
  .es-pkz{display:flex;align-items:center;gap:12px;background:#E3F1F1;border-radius:14px;padding:12px 14px;margin:8px 0 10px;cursor:pointer}
  .es-pkd{display:flex;gap:4px;margin:6px 0 2px}.es-pkd i{width:22px;height:6px;border-radius:3px;background:#fff;box-shadow:inset 0 0 0 1.5px #d9a54a}.es-pkd i.a{background:#0f6e74;box-shadow:none}.es-pkd i.h{background:#cfcac0;box-shadow:none}
  .es-pkz .es-rx b{font-size:1.4rem}.es-pkz .es-rx small{color:#0f6e74}
  .es-pkmas{background:#F3F9F9;border-radius:14px;padding:12px 14px;margin:0 0 10px}.es-pkmas>b{display:block;font-size:1.35rem;margin-bottom:2px}.es-pkmas>small{display:block;color:#5d6b6b;margin-bottom:8px}
  .es-pkf{display:grid;grid-template-columns:1.55fr 1fr .75fr 26px;gap:6px;align-items:center;margin-bottom:6px}.es-pkf .es-in{margin:0;padding:8px 6px;font-size:1.4rem;min-width:0}.es-pkf.cab{margin-bottom:2px;font-size:1.15rem;color:#5d6b6b;font-weight:600}
  .es-pkf button{border:0;background:none;font-size:2rem;color:#b54a3a;cursor:pointer;padding:0 6px}
  .es-pkadd{border:1.5px dashed #0f6e74;background:#fff;color:#0f6e74;border-radius:12px;padding:9px 12px;font:inherit;font-weight:600;width:100%;cursor:pointer}
  .es-pkb{display:flex;gap:6px;padding:0 16px 14px 62px}.es-pkb i{flex:1;max-width:46px;height:10px;border-radius:6px;background:#0f6e74}.es-pkb i.us{background:#DCD8D0}
  .es-rpago span{width:100%;font-size:1.3rem;color:#b5662b;font-weight:600}
  .es-rpago button{border:1.5px solid #e0a03a;background:#fff;color:#7a4a1a;border-radius:999px;padding:9px 14px;font:inherit;font-size:1.4rem;font-weight:600;cursor:pointer}
  .es-hero{display:flex;align-items:center;gap:16px;margin:8px auto 4px}
  .es-hero b{display:block;font-size:2.2rem;font-weight:600;line-height:1.2}.es-hero small{display:block;font-size:1.4rem;color:#77756f;margin-top:3px}
  .es-cta{display:flex;gap:10px;margin-top:16px}
  .es-cta a,.es-cta button{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 6px;border-radius:16px;background:#fff;border:1px solid #e3e0da;color:#0f6e74;font:inherit;font-size:1.3rem;font-weight:600;text-decoration:none;cursor:pointer}
  .es-cta svg{width:24px;height:24px}.es-cta .wa{color:#1a9e50}
  .es-srch{position:relative;margin:0 0 12px}.es-srch svg{position:absolute;left:16px;top:50%;transform:translateY(-50%);width:20px;height:20px;color:#8a8986}
  .es-srch input{width:100%;box-sizing:border-box;min-height:52px;border:1px solid #d9d6d0;border-radius:14px;background:#fff;padding:10px 14px 10px 46px;font:inherit;font-size:1.55rem;color:var(--ink)}
  .es-rv{cursor:pointer}.es-rv:hover{box-shadow:0 4px 16px rgba(0,0,0,.05)}.es-rv .es-r-top>.es-rc{align-self:center}
  .es-volver{border:0;background:none;padding:6px 0;font:inherit;font-size:1.4rem;font-weight:600;color:#0f6e74;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
  .es-ajh{font-size:2rem;margin:4px 0 12px}
  /* hojas (buscar / crear cliente) */
  .es-hf{position:fixed;inset:0;z-index:80;background:rgba(30,30,28,.45);display:flex;align-items:flex-end;justify-content:center}
  .es-hj{background:#fff;width:100%;max-width:640px;height:92vh;border-radius:22px 22px 0 0;display:flex;flex-direction:column;color:#2C2C2B;animation:esUp .2s ease-out}
  @keyframes esUp{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
  @media (min-width:1000px){.es-hf{align-items:center}.es-hj{border-radius:22px;height:80vh}}
  .es-hj:before{content:'';display:block;width:40px;height:5px;border-radius:9px;background:#cfccc6;margin:10px auto 0}
  .es-hjh{display:flex;align-items:center;justify-content:space-between;padding:10px 16px 6px 20px}.es-hjh b{font-size:1.9rem;font-weight:600}
  .es-hjh button{width:44px;height:44px;border:0;background:none;border-radius:50%;cursor:pointer;color:#55544f;display:grid;place-items:center}.es-hjh svg{width:24px;height:24px}
  .es-hjb{flex:1;overflow:auto;padding:6px 20px 20px}
  .es-hjb .es-row{padding:12px 0;border-top:1px solid #eeebe6}
  .es-crear{display:flex;align-items:center;gap:14px;border:0;background:none;padding:14px 0;font:inherit;font-size:1.6rem;font-weight:600;color:#0f6e74;cursor:pointer;width:100%;text-align:left}
  .es-crear i{width:44px;height:44px;border-radius:50%;background:#F1EFEB;display:grid;place-items:center;font-style:normal;font-size:2.2rem;font-weight:400;color:#55544f}
  .es-hjf{padding:12px 20px calc(14px + env(safe-area-inset-bottom))}
  .es-ed{padding-top:2px}.es-ed .es-big{margin-top:16px}.es-edp{font-size:1.35rem;color:#77756f;margin:14px 0 0;line-height:1.45}.es-ed .es-mchips{margin-top:14px}.es-ed .es-chip small{display:block;font-size:1.05rem}
  .es-big.rojo{background:#b23a26}
  .es-ayl{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:4px 0 14px;margin-bottom:2px;border-bottom:1px solid var(--line);font-size:1.5rem}.es-ayl small{display:block;font-size:1.25rem;color:#77756f}
  .es-ayq{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:6px 14px;font:inherit;font-size:1.3rem;font-weight:600;color:#b23a26;cursor:pointer}
  .es-no{display:block;width:100%;border:0;background:none;padding:14px;font:inherit;font-size:1.5rem;font-weight:600;color:#55544f;cursor:pointer}
  .es-ed .es-det{border-top:0;margin-top:16px;padding-top:0}
  .es-tapn{cursor:pointer}.es-tapn span{color:#a5a39f;font-weight:400}
  .es-mas{display:block;margin:18px auto 0;border:1px solid #d9d6d0;background:#fff;border-radius:999px;padding:12px 22px;font:inherit;font-size:1.45rem;font-weight:600;color:var(--ink);cursor:pointer}
  .es-monto{flex:none;font-size:1.7rem;font-weight:700}.es-monto.ok{color:#2f7a4d}
  .es-psd{padding:0 16px 14px;border-top:1px solid #eeebe6;background:#FAF9F7}
  .es-psl{display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #eeebe6;font-size:1.4rem}.es-psl small{display:block;color:#77756f;font-size:1.25rem}
  .es-psd .es-big{margin-top:14px}
  .es-psl>b{margin-left:auto;align-self:center}.es-psc{flex:none;align-self:center;border:1.5px solid #0f6e74;background:#fff;color:#0f6e74;border-radius:999px;padding:6px 12px;font:inherit;font-size:1.25rem;font-weight:600;cursor:pointer;font-style:normal;min-width:84px;text-align:center}.es-psc.ok{border-color:#2f7a4d;background:#e5f2ea;color:#2f7a4d}em.es-psc{cursor:default;border-color:#d9d6d0;color:#77756f}em.es-psc.ok{border-color:#2f7a4d;color:#2f7a4d}.es-pshint{font-size:1.25rem;color:#77756f;margin:10px 0 0;line-height:1.4}
  .pn-stats+.es-grp{margin-top:14px}
  /* ajustes y disponibilidad: mismos campos y botones */
  .es-ajw .es-f input,.es-ajw .es-f select,.es-ajw .es-tab input,.es-ajw .es-op select,.es-ajw .es-tar input,.es-ajw .es-insrow input{min-height:48px;border-radius:12px;border:1px solid #d9d6d0;font-size:1.5rem;padding:10px 12px;box-sizing:border-box}
  .es-ajw .es-f label,.es-ajw .es-tar label{font-weight:500;font-size:1.35rem;color:#55544f}
  .es-ajw .pn-card{border-radius:18px;border:1px solid #e3e0da;box-shadow:none;padding:18px}
  .es-ajw .es-acc .es-btn:not(.sec){background:#0f6e74;padding:14px 26px;font-size:1.55rem}
  .es-ajw .es-btn.sec{padding:10px 16px;font-size:1.4rem}
  .es-ajw .es-ich b{font-size:1.8rem}
  .es-cal+*,.es-2c .pn-card{border-radius:18px}
  .es-2c .pn-card{border:1px solid #e3e0da;box-shadow:none}
  .es-s{min-height:40px;padding:8px 12px;border-radius:12px;font-size:1.35rem}
  .es-chips .es-chip{padding:9px 15px;font-size:1.4rem}
  .es-wk button{min-width:44px;min-height:40px}
  @media (max-width:999px){.sp-shell .es-toast,.es-toast{bottom:calc(150px + env(safe-area-inset-bottom))}}
  `;

  let mesVer = '';
  let linkNuevo = null, E = null, auth = null, pane = null, sub = 'dia', diaVer = '', diaAuto = true, manualPre = null, filtroIns = '', verPasadas = false, abierta = '', modo = '', sel = [], forz = [], armado = '', sumarIns = false, msg = '', calIns = '', calDesde = '', manualOn = false, ajTab = '', vista = null, pila = [], cobroLink = null, solo = null; // solo = { t, refs }: Reservas muestra solo esas clases (las que faltan ficha o pago)
  const KEY = 'storm-agenda-datos';

  async function post(body) {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, auth, body)) });
    let d; try { d = await r.json(); } catch (_) { throw new Error('No se pudo conectar. Intenta de nuevo.'); }
    if (!d.ok) throw new Error(d.error || 'Error');
    return d;
  }
  const guardarCache = d => { try { localStorage.setItem(KEY, JSON.stringify({ email: auth.email, d })); } catch (_) {} };
  const leerCache = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.email === auth.email ? c.d : null; } catch (_) { return null; } };
  async function accion(body, btn) {
    if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = 'Guardando…'; }
    try { E = await post(body); guardarCache(E); abierta = ''; modo = ''; pintar(); return true; }
    catch (x) { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.t; } const e = (btn && btn.closest('.es-pg, .es-box, .pn-card') || pane).querySelector('.es-err.vivo') || pane.querySelector('.es-err.vivo') || (btn && btn.parentNode.appendChild(Object.assign(document.createElement('p'), { className: 'es-err vivo' }))); if (e) e.textContent = x.message; else alert(x.message); return false; }
  }

  // ---------- disponibilidad (igual que en el servidor) ----------
  // "Estoy disponible" (Isidora 31-12): horas que el instructor se activó él mismo ese día
  const activ = (inst, fecha) => ((E.activados || {})[fecha] || {})[inst] || [];
  const rangoH = l => l.length ? l[0] + (l.length > 1 ? ' a ' + l[l.length - 1] : '') : '';
  // ¿Esa hora ya le toca por su horario? (sin lo activado, sin al llamado y sin la emergencia de Diego)
  function deTurno(inst, fecha, hora) {
    if (emergenciaV(inst, fecha)) return false;
    const ex = E.excepciones, h = ex.find(e => e.instructor === inst && e.fecha === fecha && e.hora === hora); if (h) return h.libre;
    const d = ex.find(e => e.instructor === inst && e.fecha === fecha && e.hora === ''); if (d) return d.libre;
    if (veranoSolo(inst, fecha, hora)) return true;
    const sv = semanaVerano(inst, fecha); if (sv) return sv.includes(hora);
    const s = E.semana.find(s => s.instructor === inst && s.dia === dsem(fecha)); return !!(s && s.horas.includes(hora));
  }
  function dispo(inst, fecha, hora) {
    if (activ(inst, fecha).includes(hora)) return true;
    const ex = E.excepciones;
    const h = ex.find(e => e.instructor === inst && e.fecha === fecha && e.hora === hora); if (h) return h.libre;
    const d = ex.find(e => e.instructor === inst && e.fecha === fecha && e.hora === ''); if (d) return d.libre;
    if (veranoSolo(inst, fecha, hora)) return true;
    const sv = semanaVerano(inst, fecha); if (sv) return sv.includes(hora) || alLlamado(inst, fecha, hora);
    const s = E.semana.find(s => s.instructor === inst && s.dia === dsem(fecha));
    return !!(s && s.horas.includes(hora));
  }
  // Horario de instructores del Verano (igual que en el servidor): del inicio al fin del Verano reemplaza la semana tipo
  const TRAMOS_V = { M: ['08:00', '09:30', '11:00'], T: ['12:30', '14:00', '15:30', '17:00', '18:30'] };
  const enVeranoF = fecha => { const v = E.verano; return !!v && (v.inicio && v.fin ? fecha >= v.inicio && fecha <= v.fin : (v.meses || []).includes(+fecha.slice(5, 7))); };
  function semanaVerano(inst, fecha) { const s = E.verano && E.verano.semana; if (!s || !enVeranoF(fecha) || !(inst in s)) return null;
    return [].concat((s[inst] || {})[dsem(fecha)] || []).flatMap(x => x === 'D' ? TRAMOS_V.M.concat(TRAMOS_V.T) : TRAMOS_V[x] || [x]); }
  function alLlamado(inst, fecha, hora) { const v = E.verano; const fds = [0, 6].includes(dsem(fecha)); if (!v || !v.llamado || !enVeranoF(fecha) || (hora && !(fds ? TRAMOS_V.M.concat(TRAMOS_V.T) : TRAMOS_V.T).includes(hora))) return false;
    const sem = Math.floor((Date.parse(fecha + 'T12:00:00Z') - Date.parse(v.inicio + 'T12:00:00Z')) / (7 * 86400000));
    return (v.llamado[dsem(fecha)] || []).some(x => { const l = String(x).split('|'); return l[((sem % l.length) + l.length) % l.length] === inst; }); }
  // ¿Ese día va solo al llamado? (no tiene turno, pero puede venir si los demás están ocupados)
  const soloLlamado = (inst, fecha) => { const sv = semanaVerano(inst, fecha); return !!sv && !sv.some(h => TRAMOS_V.T.includes(h)) && alLlamado(inst, fecha, ''); };
  const soloNinosV = inst => ((E.verano || {}).soloNinos || []).includes(inst);
  const emergenciaV = (inst, fecha) => { const v = E.verano || {}; if (!(v.ultimo || []).includes(inst) || !enVeranoF(fecha)) return false; const r = (v.primero || {})[inst]; return !(r && (r.dias || []).includes(dsem(fecha))); }; // Diego lun a vie: solo emergencia (Isidora 30-12)
  // Academia de Verano: en ese rato quien da particulares (Cristopher) queda disponible aunque su semana tipo no tenga esas horas
  function veranoSolo(inst, fecha, hora) { const v = E.verano; if (!v || !(v.solo || []).includes(inst) || !(v.dias || []).includes(dsem(fecha))) return false;
    if (v.inicio && v.fin ? fecha < v.inicio || fecha > v.fin : !(v.meses || []).includes(+fecha.slice(5, 7))) return false;
    const ini = aMin(hora); return ini >= aMin(v.desde) && ini < aMin(v.hasta); }
  const otraCosa = (inst, fecha, hora) => { const ini = aMin(hora), f = ini + E.duracion, d = dsem(fecha);
    const o = (E.ocupaciones || []).find(o => leToca(o, inst) && caeEl(o, fecha, d) && aMin(o.desde) < f && aMin(o.hasta) > ini);
    return o ? o.motivo || 'Ocupado' : ''; };
  // igual que en el servidor: la clase de Surf de la Anual no bloquea a quienes solo dan particulares (ej. Cristopher)
  // las semanales con 'despues' (Adultos) valen solo pasada esa fecha; antes manda la clase real de la planilla (movida o cancelada)
  const caeEl = (o, fecha, d) => o.fecha ? o.fecha === fecha : o.dia === d && !(o.despues && fecha <= o.despues);
  function leToca(o, inst) { return o.instructor === inst || (o.instructor === '*' && !(o.origen === 'anual' && (E.soloParticulares || []).includes(inst))); }
  // Semana tipo: compromisos que se repiten ese día de la semana (horas fijas como Adultos o el taller municipal,
  // y la Academia Anual de las próximas 2 semanas). Esas horas salen bloqueadas para que nadie se confunda.
  const fijoSemana = (inst, d, hora) => { const ini = aMin(hora), f = ini + E.duracion, hasta = sumar(E.hoy, 13);
    const o = (E.ocupaciones || []).find(o => o.origen !== 'vacaciones' && leToca(o, inst)
      && (o.fecha ? o.fecha >= E.hoy && o.fecha <= hasta && dsem(o.fecha) === d : o.dia === d) && aMin(o.desde) < f && aMin(o.hasta) > ini);
    return o ? o.motivo || 'Ocupado' : ''; };
  const vacDe = inst => (E.vacaciones || []).filter(v => v.instructor === inst);
  // está en la clase: como instructor o como ayudante (Isidora 6-12)
  const va = (r, n) => r.instructores.includes(n) || (r.ayudantes || []).includes(n);
  const reservaEn = (inst, fecha, hora) => E.reservas.find(r => r.fecha === fecha && va(r, inst) && Math.abs(aMin(r.hora) - aMin(hora)) < E.duracion);
  // Isidora (26-12): quien está ocupado sale "No disponible" (con qué y hasta qué hora). Tocándolo 2 veces se usa igual: es decisión de ella
  // (ej. termina su otra clase a las 11 y a los clientes los visten y preparan mientras tanto).
  function noDispo(inst, fecha, hora, dur, ref) {
    const ini = aMin(hora), f = ini + (Number(dur) || E.duracion), d = dsem(fecha);
    const c = E.reservas.find(r => r.ref !== ref && r.fecha === fecha && r.estado !== 'cancelada' && va(r, inst) && aMin(r.hora) < f && aMin(r.hora) + (r.duracion || E.duracion) > ini);
    if (c) return 'en clase hasta las ' + fin(c.hora, c.duracion);
    const o = (E.ocupaciones || []).find(o => leToca(o, inst) && caeEl(o, fecha, d) && aMin(o.desde) < f && aMin(o.hasta) > ini);
    return o ? (o.motivo || 'Ocupado') + (o.hasta < '23:00' ? ' hasta las ' + o.hasta : '') : '';
  }
  const ocTxt = (oc, on, arm) => on ? 'No disponible · lo usas igual' : arm ? 'Toca otra vez para usarlo igual' : 'No disponible · ' + oc;
  // primer toque a alguien ocupado solo avisa; el segundo lo elige
  function segundoToque(b) {
    if (!b.classList.contains('es-oc') || b.classList.contains('arm')) { b.classList.remove('arm'); return true; }
    b.parentNode.querySelectorAll('.arm').forEach(x => x.classList.remove('arm'));
    b.classList.add('arm'); pintaOc(); return false;
  }
  // Nueva clase y Ayudante: pinta "No disponible" según el día, hora y duración que hay en pantalla
  function pintaOc() {
    const c = pane && pane.querySelector('[data-nf]');
    if (c) { const f = c.querySelector('[name=fecha]').value, h = c.querySelector('[name=hora]').value, dur = c.querySelector('[name=duracion]').value;
      c.querySelectorAll('[data-mi]').forEach(b => { const oc = f && h ? noDispo(b.dataset.mi, f, h, dur, '') : ''; b.classList.toggle('es-oc', !!oc); if (!oc) b.classList.remove('arm');
        b.innerHTML = esc(b.dataset.mi) + (oc ? '<small>' + esc(ocTxt(oc, b.classList.contains('on'), b.classList.contains('arm'))) + '</small>' : ''); }); }
    const r = abierta && E.reservas.find(x => x.ref === abierta);
    if (r && pane) pane.querySelectorAll('[data-ays]').forEach(b => { const oc = noDispo(b.dataset.ays, r.fecha, r.hora, r.duracion, r.ref); if (!oc) return;
      b.innerHTML = esc(b.dataset.ays) + '<small>' + esc(ocTxt(oc, b.classList.contains('on'), b.classList.contains('arm'))) + '</small>'; });
  }

  // A mano se puede anotar a cualquier hora (cada 30 min, 7:00 a 19:30), no solo los bloques de la web
  const horasMano = () => { const l = new Set(E.horarios); for (let m = 7 * 60; m <= 19 * 60 + 30; m += 30) l.add(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')); return [...l].sort(); };
  const msgLink = L => 'Hola ' + L.nombre.split(' ')[0] + '! Te dejo el link para pagar tu clase de surf con Storm: ' + flarga(L.fecha).toLowerCase() + ' a las ' + L.hora + ', ' + L.personas + (L.personas === 1 ? ' persona' : ' personas') + (L.instructores > 1 ? ' con ' + L.instructores + ' instructores' : '') + ', ' + clp(L.total) + '. Por favor realiza el pago apenas recibas este mensaje, porque si no el horario se libera. Al pagar te llega el comprobante y la ficha para llenar.\n' + L.url;
  const sv = d => `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${d}</svg>`;
  const ICO = {
    dia: sv("<rect x='3.5' y='5' width='17' height='15' rx='3'/><path d='M3.5 10h17M8 3v4M16 3v4'/>"),
    reservas: sv("<path d='M9 6h11M9 12h11M9 18h11'/><circle cx='4.5' cy='6' r='1'/><circle cx='4.5' cy='12' r='1'/><circle cx='4.5' cy='18' r='1'/>"),
    calendario: sv("<circle cx='12' cy='12' r='8.5'/><path d='M12 7.5V12l3 2'/>"),
    packs: sv("<path d='M3.5 8.5a2 2 0 0 0 0 4v3a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3a2 2 0 0 0 0-4v-1a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2z'/><path d='M14 5.5v12' stroke-dasharray='2 2'/>"),
    pagos: sv("<rect x='3' y='6' width='18' height='13' rx='3'/><path d='M3 10h18M7 15h3'/>"),
    ajustes: sv("<circle cx='12' cy='12' r='3'/><path d='M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8'/>")
  };
  const ICO_S = {
    editar: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4'/></svg>`,
    descargar: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 4v11M7 10l5 5 5-5M5 20h14'/></svg>`,
    reloj: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.4' stroke-linecap='round'><circle cx='12' cy='12' r='8.5'/><path d='M12 7.5V12l3 2'/></svg>`,
    ficha: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><rect x='5' y='3.5' width='14' height='17' rx='2.5'/><path d='M9 9h6M9 13h6M9 17h3'/></svg>`,
    wa: `<svg viewBox='0 0 24 24' fill='currentColor'><path d='M12 2.2a9.7 9.7 0 0 0-8.4 14.6L2.2 21.8l5.1-1.3A9.7 9.7 0 1 0 12 2.2Zm0 17.7c-1.5 0-2.9-.4-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.9Zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.4-.6 1.6-1.1.2-.5.2-1 .1-1.1l-.4-.2Z'/></svg>`,
    tel: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M5 3.5h3.2l1.6 4-2 1.3a11 11 0 0 0 5.4 5.4l1.3-2 4 1.6V17a3 3 0 0 1-3 3A14.5 14.5 0 0 1 2 6.5a3 3 0 0 1 3-3Z'/></svg>`,
    pago: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><rect x='3' y='6' width='18' height='13' rx='3'/><path d='M3 10h18'/></svg>`,
    cal: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><rect x='3.5' y='5' width='17' height='15' rx='3'/><path d='M3.5 10h17M8 3v4M16 3v4'/></svg>`,
    atras: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='m15 5-7 7 7 7'/></svg>`,
    x: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><path d='M6 6l12 12M18 6 6 18'/></svg>`,
    persona: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='8' r='4'/><path d='M4.5 20.5a7.5 7.5 0 0 1 15 0'/></svg>`,
    gente: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='9' cy='8' r='3.5'/><path d='M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5a6.5 6.5 0 0 1 3.5 5.5'/></svg>`,
    nota: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 20h4L19 9l-4-4L4 16v4Z'/></svg>`,
    mail: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='5' width='18' height='14' rx='3'/><path d='m4 7 8 6 8-6'/></svg>`,
    buscar: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><circle cx='11' cy='11' r='7'/><path d='m20 20-3.5-3.5'/></svg>`,
    mover: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3.5' y='5' width='17' height='15' rx='3'/><path d='M3.5 10h17M8 3v4M16 3v4M10 15h5m-2-2 2 2-2 2'/></svg>`,
    borrar: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><circle cx='12' cy='12' r='8.5'/><path d='m9 9 6 6M15 9l-6 6'/></svg>`,
    link: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><path d='M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'/></svg>`,
    llave: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 3 4.5 6v5c0 4.5 3.2 8.3 7.5 10 4.3-1.7 7.5-5.5 7.5-10V6L12 3Z'/></svg>`,
    candado: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><rect x='5' y='10.5' width='14' height='10' rx='2.5'/><path d='M8 10.5V8a4 4 0 0 1 8 0v2.5'/></svg>`,
    regla: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><circle cx='12' cy='12' r='8.5'/><path d='M12 7.5V12l3 2'/></svg>`
  };
  const PAL = [['#EFE8FB', '#6B3FA0'], ['#DDF3E7', '#23804F'], ['#FBE3EF', '#A3306B'], ['#FCE6DB', '#B24F2B'], ['#DFEDFB', '#1F5FA0'], ['#E3F1F1', '#0f6e74']];
  const colorDe = t => { let n = 0; for (const c of String(t || '')) n = (n * 31 + c.charCodeAt(0)) >>> 0; const p = PAL[n % PAL.length]; return `background:${p[0]};color:${p[1]}`; };
  const ini = t => esc(String(t || '').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase() || '?');
  const avatar = (t, cl = '') => `<span class='es-avl ${cl}' style='${colorDe(t)}'>${ini(t)}</span>`;
  const fila = (ic, t, sub, o = {}) => { const tag = o.tag || 'div'; return `<${tag} class='es-row${o.cl ? ' ' + o.cl : ''}' ${o.at || ''}><i class='es-ri ${o.ic || ''}'>${ic}</i><span class='es-rx'><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>${o.fin != null ? o.fin : tag === 'div' ? '' : `<span class='es-rc'>›</span>`}</${tag}>`; };
  const grupo = (t, filas) => { const f = filas.filter(Boolean); return f.length ? `${t ? `<p class='es-gt'>${t}</p>` : ''}<div class='es-grp'>${f.join('')}</div>` : ''; };
  // ---------- pintar ----------
  function pintar() {
    if (!pane || !E) return;
    if (pedida && (E.reservas || []).some(r => r.ref === pedida)) { vista = { t: 'clase', ref: pedida }; pila = []; manualOn = false; pedida = ''; try { history.replaceState(null, '', location.pathname); } catch (_) {} }
    const recep = E.rol === 'recepcion', admin = E.rol === 'admin' || recep;
    if (verPedido === 'resenas' && E.rol === 'admin') { sub = 'ajustes'; ajTab = 'resenas'; vista = null; pila = []; manualOn = false; verPedido = ''; try { history.replaceState(null, '', location.pathname); } catch (_) {} }
    if (recep && !['dia', 'reservas', 'packs'].includes(sub)) sub = 'dia';
    let h = `<style>${css}</style>`, cuerpo = '';
    const toast = msg; msg = '';
    if (linkNuevo) { const L = linkNuevo;
      cuerpo += `<div class='pn-card' style='border:2px solid #0f6e74'><h3>Link de pago listo</h3><p class='pn-sub'>${esc(L.nombre)} · ${esc(flarga(L.fecha))} ${esc(L.hora)} · ${L.personas} persona${L.personas === 1 ? '' : 's'} · ${clp(L.total)}. El horario queda guardado aunque no pague: si no viene, cancélala a mano.</p>
        <div class='es-acc'>${wa(L.telefono) ? `<a class='es-btn' style='text-decoration:none' target='_blank' rel='noopener' href='https://wa.me/${wa(L.telefono)}?text=${encodeURIComponent(msgLink(L))}'>Mandar por WhatsApp</a>` : ''}<button class='es-btn sec' data-lf='${esc(msgLink(L))}'>Copiar mensaje</button><button class='pn-link' data-lnx>Cerrar</button></div></div>`; }
    const IT = recep ? [['dia', 'Agenda'], ['reservas', 'Clases'], ['packs', 'Packs']] : admin ? [['dia', 'Agenda'], ['reservas', 'Clases'], ['packs', 'Packs'], ['pagos', 'Pagos'], ['ajustes', 'Ajustes']] : [['dia', 'Agenda'], ['reservas', 'Mis clases'], ['calendario', 'Disponibilidad'], ['pagos', 'Mis pagos']];
    const TIT = { dia: 'Agenda del día', clientes: 'Clientes', reservas: admin ? 'Clases' : 'Mis clases', calendario: admin ? 'Disponibilidad de instructores' : 'Mi disponibilidad', pagos: admin ? 'Pagos a instructores' : 'Mis pagos', ajustes: 'Ajustes' };
    if (window.STORM_SHELL) h += `<div class='es-emb'><div class='es-tabs2'>${IT.map(([k, t]) => `<button class='es-chip${admin && !recep && k === 'ajustes' && sub === 'calendario' ? ' on' : ''}' data-sub='${k}'>${t}</button>`).join('')}${admin && ['dia', 'reservas', 'packs'].includes(sub) ? `<button class='es-nueva' data-nueva>+ Nueva clase</button>` : ''}</div>` + cuerpo;
    else h += `<div class='es-app'><div class='es-side'><nav class='es-nav'><div class='es-brand'><img src='/img/storm-logo.png' alt='Storm'><span>Agenda</span></div>${admin ? `<button class='es-nueva' data-nueva>+ Nueva clase</button>` : ''}${IT.map(([k, t]) => `<button class='es-ni' data-sub='${k}'>${ICO[k]}<span>${t}</span></button>`).join('')}<div class='es-yo'>${esc(auth.email)}<button data-salir>Salir</button></div></nav><div class='sp-cal'></div></div>
      <div class='es-main'><div class='es-top'><h2>${TIT[sub] || ''}</h2><div class='es-topb'>${admin ? `<button class='es-nueva' data-nueva>+ Nueva</button>` : ''}<button class='es-salir-m' data-salir>Salir</button></div></div>` + cuerpo;
    cuerpo = '';
    if (sub === 'dia') h += diaVista(admin);
    else if (sub === 'calendario') h += (admin ? `<button class='es-volver' data-sub='ajustes'>${ICO_S.atras.replace('<svg', "<svg width='20' height='20'")}Ajustes</button><h2 class='es-ajh'>Disponibilidad de instructores</h2>` : '') + calendario(admin);
    else if (sub === 'packs' && admin) h += packsVista();
    else if (sub === 'pagos') h += pagosVista(admin);
    else if (sub === 'ajustes' && admin) h += ajustes();
    else if (sub === 'clientes' && admin) h += clientesVista();
    else h += reservas(admin);
    h += window.STORM_SHELL ? `</div>` : `</div></div>`;
    if (toast) h += `<div class='es-toast${/^No /.test(toast) ? ' mal' : ''}' role='status'><span class='es-ti'>${/^No /.test(toast) ? '!' : '✓'}</span>${esc(toast)}</div>`;
    if (vista && vista.t === 'clase' && !E.reservas.some(r => r.ref === vista.ref)) vista = pila.pop() || null;
    if (manualOn && admin) h += manualForm();
    else if (vista && vista.t === 'clase') h += paginaClase(E.reservas.find(r => r.ref === vista.ref), admin);
    else if (vista && vista.t === 'cliente' && admin) h += paginaCliente(vista.nombre);
    else if (vista && vista.t === 'cobro' && admin) h += paginaCobro(vista);
    document.documentElement.style.overflow = (manualOn && admin) || vista ? 'hidden' : '';
    pane.innerHTML = h;
    ponerMes();
    pane.querySelectorAll('[data-sub]').forEach(b => { b.classList.toggle('on', b.dataset.sub === sub || (b.dataset.sub === 'ajustes' && sub === 'calendario' && admin)); b.onclick = () => { sub = b.dataset.sub; solo = null; if (sub === 'ajustes') ajTab = ''; msg = ''; pintar(); }; });
    bind(admin);
  }

  function reservas(admin) {
    const m = E.mes || {};
    let h = '';
    if (admin && E.rol === 'admin' && (E.faltaConfigurar || []).length) {
      const QUE = { MP_TOKEN: 'la página para reservar todavía no cobra con Mercado Pago', CLAVE_CORREO: 'no salen los correos de reserva', TAREA_CLAVE: 'no corre la revisión automática de pagos', ONESIGNAL_KEY: 'no salen los avisos al celular del equipo por clases nuevas (los correos sí salen)' };
      h += `<div class='es-aviso'><b>Falta terminar de conectar:</b> ${E.faltaConfigurar.map(k => esc(QUE[k] || k)).join('; ')}.</div>`;
    }
    const mesTxt = MESES[Number((m.mes || E.hoy).slice(5, 7)) - 1];
    h += E.rol === 'recepcion' ? '' : admin
      ? `<div class='pn-stats'><div class='pn-stat pn-stat--main' style='background:#0f6e74'><small>Clases particulares en ${mesTxt}</small><b>${m.clases || 0}</b><em>${clp(m.total)} vendido</em></div>
         <div class='pn-stat'><small>Para instructores</small><b>${clp(m.pagoInstructores)}</b><em>${Object.entries(m.pagoPor || {}).map(([k, v]) => esc(k) + ' ' + clp(v)).join(' · ') || 'este mes'}</em></div>
         <div class='pn-stat'><small>Queda para Storm</small><b>${clp((m.total || 0) - (m.pagoInstructores || 0))}</b><em>antes de comisión</em></div></div>
`
      : `<div class='pn-stats'><div class='pn-stat pn-stat--main' style='background:#0f6e74'><small>Tus clases particulares en ${mesTxt}</small><b>${m.clases || 0}</b><em>${clp(m.pagoYo)} a pagarte</em></div></div>`;
    // Isidora (1-1-2027): los packs y gift cards ya no salen aquí; están en la pestaña Packs y en la ficha del cliente
    if (solo) { // Isidora (30-12): tocar "clases sin fichas" o "esperando pago" muestra solo esas clases, no todas
      const l = E.reservas.filter(r => solo.refs.includes(r.ref));
      const porDia = []; l.forEach(r => { const u = porDia[porDia.length - 1]; if (u && u.f === r.fecha) u.l.push(r); else porDia.push({ f: r.fecha, l: [r] }); });
      return `<div class='es-wk' style='margin:6px 0 10px'><button data-soloq aria-label='Ver todas las clases'>‹</button><b style='font-size:1.45rem'>${esc(solo.t)} · ${l.length}</b><span style='width:36px'></span></div>`
        + (l.length ? porDia.map(g => `<p class='es-dia'>${g.f === E.hoy ? 'Hoy · ' : g.f === sumar(E.hoy, 1) ? 'Mañana · ' : ''}${esc(flarga(g.f))}</p><div class='es-dl'>${g.l.map(r => tarjeta(r, admin)).join('')}</div>`).join('')
          : `<div class='pn-card'><p class='pn-empty'>Ya no queda ninguna. ✓</p></div>`)
        + `<button class='es-mas' data-soloq>Ver todas las clases</button>`;
    }
    hechasVistas = E.reservas.filter(hecha).map(r => r.ref).join();
    const lista = E.reservas.filter(r => verPasadas ? hecha(r) : !hecha(r)).filter(r => !filtroIns || va(r, filtroIns));
    if (verPasadas) lista.reverse();
    if (admin) {
      const fut = E.reservas.filter(r => !hecha(r));
      h += `<div class='es-chips' style='display:flex;flex-wrap:wrap;gap:6px 16px'><button class='es-chip${filtroIns ? '' : ' on'}' data-fi=''>Todos<small>${fut.length}</small></button>${E.instructores.filter(i => i.activo).map(i => `<button class='es-chip${filtroIns === i.nombre ? ' on' : ''}' data-fi='${esc(i.nombre)}'>${esc(i.nombre)}<small>${fut.filter(r => va(r, i.nombre)).length}</small></button>`).join('')}</div>`;
    }
    // agrupadas por día (en el computador, cada día en dos columnas)
    const porDia = []; lista.forEach(r => { const u = porDia[porDia.length - 1]; if (u && u.f === r.fecha) u.l.push(r); else porDia.push({ f: r.fecha, l: [r] }); });
    h += lista.length ? porDia.map(g => `<p class='es-dia'>${g.f === E.hoy ? 'Hoy · ' : g.f === sumar(E.hoy, 1) ? 'Mañana · ' : ''}${esc(flarga(g.f))}</p><div class='es-dl'>${g.l.map(r => tarjeta(r, admin)).join('')}</div>`).join('')
      : `<div class='pn-card'><p class='pn-empty'>${verPasadas ? 'No hay clases anteriores.' : 'Todavía no hay clases reservadas.'}</p></div>`;
    h += `<button class='es-mas' data-pasadas>${verPasadas ? 'Ver próximas clases' : 'Ver clases anteriores'}</button>`;
    return h;
  }

  const MEDIOS = [['POS', 'POS'], ['Transferencia', 'Transferencia'], ['Efectivo', 'Efectivo'], ['Factura', 'Factura'], ['Mercado Pago', 'Reserva online'], ['Por pagar', 'Aún no paga']];
  // Términos al pagar en la escuela (Isidora 31-12): sin casilla ni frase en pantalla; la recepción se lo dice al cliente y el comprobante trae el link.
  const EN_ESCUELA = ['POS', 'Efectivo', 'Transferencia', 'Factura'];
  const medioTxt = m => m === 'Mercado Pago' ? 'Reserva online' : m === 'Flow' ? 'Reserva online (Flow)' : /^Webpay/.test(m) ? 'Reserva online (' + m + ')' : m;
  // tabla de precios (igual que el servidor): máximo 4 personas y 2 menores de 8 por instructor (Armada); de 5 a 8 adultos, precio por persona
  // n0: instructores elegidos a mano. Si son más que los de la tabla, la clase se divide en más grupos y cada uno se cobra como una clase de su tamaño
  function cotiza(p, m, n0) {
    const a = E.ajustes || {}, g = [];
    p = Math.max(1, Math.floor(+p || 1)); m = Math.max(0, Math.min(p, Math.floor(+m || 0)));
    if (p > (a.maxWeb || 8) && !m) g.push(p); // grupo grande: total a mano
    else for (let n = Math.max(1, Math.ceil(p / 4), Math.floor(m / 2), Math.min(p, Math.floor(+n0 || 0))); ; n++) { const x = Array.from({ length: n }, (_, i) => [Math.floor(p / n) + (i < p % n ? 1 : 0), Math.floor(m / n) + (i < m % n ? 1 : 0)]); if (x.every(([t, k]) => t <= 4 && (k <= 2 || (k === 3 && t === 3)))) { x.forEach(([t]) => g.push(t)); break; } }
    const pp = p >= 5 && p <= (a.maxWeb || 8) ? Number(a.porPersona) || 25000 : 0, extra = pp ? Math.max(0, g.length - Math.ceil(p / 4)) : 0; // + porPersona por cada instructor de más que piden los niños
    const precios = g.map(x => pp ? x * pp : Number((a.precios || {})[x]) || 0); if (extra) precios.push(extra * pp);
    return { ins: g.length, precio: precios.every(Boolean) ? precios.reduce((t, x) => t + x, 0) : 0 };
  }
  // Cuántos instructores se pueden elegir (Isidora 28-12, igual que el servidor): 1 a 4 personas, 1 (2 si hay niños menores de 8); 5 o más, 2 o más
  function tope(p, m) {
    p = Math.max(1, Math.floor(+p || 1)); m = Math.max(0, Math.floor(+m || 0));
    const min = cotiza(p, m).ins; return { min, max: p <= 4 ? min : 99 }; // 1 a 4: los mismos que da la reserva online
  }
  const topeTxt = (p, m) => { const t = tope(p, m); p = Math.max(1, Math.floor(+p || 1)); return t.max === 99 ? `${p} personas: ${t.min} instructores o más` : t.max === 1 ? '1 a 4 personas: 1 instructor' : `con estos niños van ${t.max} instructores`; };
  // Lo que suma el instructor extra (por los niños o elegido a mano), comparado con la misma clase sin niños: igual que en la reserva online
  const difIns = (p, m, n) => { const sin = cotiza(p, 0), base = sin.precio, con = cotiza(p, m, n).precio, ex = n - sin.ins; return ex > 0 && base && con > base ? `Con ${n} instructores${m > 0 && n === tope(p, m).min ? ' (por los niños)' : ''} la clase sale <b>${clp(con)}</b>: ${clp(base)} con ${sin.ins} + <b>${clp(con - base)}</b> por ${ex === 1 ? 'el instructor extra' : 'los ' + ex + ' instructores extra'}.` : ''; };
  const ordenOn = card => { const o = (card._orden || []).filter(x => x.classList.contains('on')); return o.concat([...card.querySelectorAll('[data-mi].on')].filter(x => !o.includes(x))); };
  const faltaCobrar = r => (r.saldos || []).filter(x => !x.medio).reduce((t, x) => t + (x.monto || 0), 0);
  // Lo que falta cobrar de una clase (igual que en el servidor). Las que se están pagando en la web en este momento no cuentan.
  const debeDe = r => r.estado === 'cancelada' || r.pack || r.medio === 'Pack' ? 0 : r.estado === 'pendiente' ? (/^Agregada a mano/.test(r.nota || '') ? r.total || 0 : 0) : r.medio === 'Por pagar' ? r.total || 0 : faltaCobrar(r);
  const porCobrar = (nombre, tel) => { const t = wa(tel), n = String(nombre || '').trim().toLowerCase(); return (E.reservas || []).filter(r => debeDe(r) > 0 && (r.nombre.trim().toLowerCase() === n || (t && wa(r.telefono) === t))).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)); };
  const cobroFila = (nombre, tel) => { const l = porCobrar(nombre, tel); return l.length ? fila('$', l.length === 1 ? 'Cobrar con link de pago' : 'Cobrar sus ' + l.length + ' clases juntas', clp(l.reduce((t, r) => t + debeDe(r), 0)) + (l.length === 1 ? ' · o anotar cómo pagó' : ' · un solo link o un solo pago'), { tag: 'button', at: `data-cobro='${esc(nombre)}' data-tel='${esc(tel || '')}'`, ic: 'pend' }) : ''; };
  // ---------- packs de clases (5 clases con 10% de descuento, se pagan una vez) ----------
  const PK = () => Object.assign({ clases: 5, descuento: 10, meses: 1 }, (E.ajustes || {}).pack || {});
  // Días que se reserva hasta minHoras antes, sin cierre de la noche (Isidora 5-12: sábados y domingos; en el Verano, todos los días)
  const IN = () => Object.assign({ precios: {}, pagos: {}, max: 3, instructores: ['Diego', 'Francisco'] }, (E.ajustes || {}).intermedio || {});
  const MD = () => Object.assign({ dias: [] }, (E.ajustes || {}).mismoDia || {});
  const ESC = () => Object.assign({ minHoras: 1, seVa: '16:30' }, (E.ajustes || {}).escuela || {});
  const SEVA = ['12:00', '13:30', '15:00', '16:30', '18:00', '19:30']; // a qué hora se va (= cuando termina una clase)
  const MESC = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fechaCorta = f => f ? +f.slice(8, 10) + ' de ' + MESC[+f.slice(5, 7) - 1] : '';
  const diasTxt = l => { const n = [1, 2, 3, 4, 5, 6, 0].filter(i => l.includes(i)).map(i => DIAS[i].toLowerCase() + 's').map(x => x.replace('ss', 's')); const t = n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : n[0]; return t[0].toUpperCase() + t.slice(1); };
  const precioPack = p => { const k = PK(), v = cotiza(Math.max(1, Math.min(8, Math.floor(+p || 1))), 0).precio || 0; return Math.round(v * k.clases * (100 - k.descuento) / 100 / 100) * 100; };
  const packDe = c => { if (!c) return null; const t = wa(c.telefono), n = String(c.nombre || '').trim().toLowerCase(); return (E.packs || []).find(k => k.quedan > 0 && !k.vencido && (k.nombre.trim().toLowerCase() === n || (t && wa(k.telefono) === t))) || null; };
  const packsDeCliente = c => { const t = wa(c.telefono), n = String(c.nombre || '').trim().toLowerCase(); return (E.packs || []).filter(k => k.nombre.trim().toLowerCase() === n || (t && wa(k.telefono) === t)); };
  // Gift card (Isidora 30-11): pack de 1 clase con código GC-...; su clase cuenta en Finanzas el día que se usa.
  const esGift = k => /^GC-/.test(String((k && typeof k === 'object' ? k.id : k) || ''));
  const packTxt = k => esGift(k) ? 'Gift card ' + k.id + (k.quedan > 0 ? '' : ' · usada') : (k.quedan === 1 ? 'Queda 1' : 'Quedan ' + k.quedan) + ' de ' + k.clases + ' clases';
  const packDeClase = r => r.pack ? (E.packs || []).find(k => k.id === r.pack) : null;
  // Bono a favor (Isidora 19-12): plata que le sobró a un cliente (bajaron personas o canceló una clase pagada) para su próxima clase.
  const esDe = (k, c) => { const t = wa(c.telefono), n = String(c.nombre || '').trim().toLowerCase(); return k.nombre.trim().toLowerCase() === n || (t && wa(k.telefono) === t); };
  const bonosDeCliente = c => (E.bonos || []).filter(b => esDe(b, c));
  const bonoDe = c => c ? bonosDeCliente(c).find(b => b.quedan > 0 && !b.vencido) || null : null;
  const bonoUsado = r => { for (const b of E.bonos || []) { const u = (b.usos || []).find(x => x.ref === r.ref); if (u) return { b, monto: u.monto }; } return null; };
  const bonoOrigen = r => (E.bonos || []).find(b => b.origen === r.ref) || null;
  const esCliente = r => (E.clientes || []).some(c => c.nombre === r.nombre);
  // Lo que el cliente ya pagó de una clase (pago + diferencias cobradas); pack y gift card no cuentan (la clase vuelve a su pack)
  const pagadoDe = r => r.estado !== 'pagada' || ['Por pagar', 'Pack', 'Gift card'].includes(r.medio) ? 0
    : Math.max(0, (r.total || 0) - (r.saldos || []).filter(x => !x.medio || x.medio === 'favor').reduce((t, x) => t + (x.monto || 0), 0));
  const bonoTxt = b => clp(b.quedan) + (b.usado ? ' de ' + clp(b.monto) : '') + ' · ' + (b.vencido ? 'venció' : 'vence') + ' el ' + fcorta(b.vence);
  function estadoDe(r) {
    if (r.estado === 'cancelada') return { c: 'gris', i: '×', t: 'Cancelada' };
    if (r.estado === 'pendiente') return { c: 'pend', i: '$', t: r.linkPago && r.nota && /mano/.test(r.nota) ? 'Esperando pago' : 'Pagando ahora' };
    if (r.estado === 'revisar') return { c: 'mal', i: '!', t: 'Revisar: ' + (r.nota || '') };
    if (r.medio === 'Pack') { const k = packDeClase(r), n = k ? (k.refs || []).indexOf(r.ref) + 1 : 0; return { c: 'ok', i: '$', t: 'Pack' + (n ? ' · clase ' + n + ' de ' + k.clases : '') }; }
    if (r.medio === 'Gift card') return { c: 'ok', i: '$', t: 'Gift card' + (r.pack ? ' ' + r.pack : '') };
    if (r.medio === 'Bono') return { c: 'ok', i: '$', t: 'Pagada con bono a favor' };
    if (faltaCobrar(r) && r.medio !== 'Por pagar') return { c: 'pend', i: '$', t: 'Falta cobrar ' + clp(faltaCobrar(r)) };
    if (r.medio === 'Por pagar') return { c: 'pend', i: '$', t: 'No ha pagado' };
    if (r.medio) return { c: 'ok', i: '$', t: 'Pagada · ' + medioTxt(r.medio) };
    return { c: 'ok', i: '✓', t: 'Confirmada' };
  }
  const contacto = r => wa(r.telefono) ? `<div class='es-ct'><a class='es-ctb wa' target='_blank' rel='noopener' href='https://wa.me/${wa(r.telefono)}' title='WhatsApp' aria-label='WhatsApp'>${ICO_S.wa}</a><a class='es-ctb' href='tel:+${wa(r.telefono)}' title='Llamar' aria-label='Llamar'>${ICO_S.tel}</a></div>` : '';
  const fichasTag = r => `<span class='es-st ${r.fichasPapel || (r.fichas || []).length >= r.personas ? 'ok' : 'pend'}'><i>${ICO_S.ficha}</i>${r.fichasPapel ? 'Fichas en papel' : 'Fichas ' + (r.fichas || []).length + '/' + r.personas}</span>`;
  // Isidora (31-12): lo importante de la ficha (alergias, medicamentos, operaciones, embarazo, otros) a la vista del instructor
  const impTxt = x => x.items.map(i => esc(i.t) + (i.d ? ': ' + esc(i.d) : '')).join(' · ');
  const impLinea = r => (r.importante || []).length ? `<p class='es-imp'>⚠️ ${r.importante.map(x => `<b>${esc(x.nombre.split(' ')[0])}</b> ${impTxt(x)}`).join('<br>⚠️ ')}</p>` : '';
  // Isidora (2-1-2027): en la Agenda, abajo del círculo de pagado va uno chico de la ficha (verde hecha, naranjo falta)
  const fichaOk = r => r.fichasPapel || (r.fichas || []).length >= r.personas;
  const dbIcos = r => { const pg = r.medio ? `<i class='es-dbp${estadoDe(r).c === 'ok' ? '' : ' no'}' title='${esc(estadoDe(r).t)}'>$</i>` : '';
    const fi = r.estado !== 'pendiente' ? `<i class='es-dbp es-dbfi${fichaOk(r) ? '' : ' no'}' title='${r.fichasPapel ? 'Fichas en papel' : 'Fichas ' + (r.fichas || []).length + ' de ' + r.personas}'>${ICO_S.ficha}</i>` : '';
    return pg || fi ? `<span class='es-dbic'>${pg}${fi}</span>` : ''; };
  const gentes = r => `${r.personas} persona${r.personas === 1 ? '' : 's'}${r.menores ? ' · ' + r.menores + ' menor' + (r.menores === 1 ? '' : 'es') + ' de 8' : ''}${r.ninos ? ' · ' + r.ninos + ' de 8 a 11' : ''}${r.nivel === 'intermedio' ? ' · Intermedio' : ''}`;
  // tarjeta de la lista: se toca y abre la clase
  function tarjeta(r, admin) {
    const E0 = estadoDe(r), est = `<span class='es-st ${E0.c}'><i>${E0.i}</i>${esc(E0.t)}</span>`;
    return `<div class='es-r es-r--${E0.c} es-rv' data-ver='${esc(r.ref)}' role='button' tabindex='0'><div class='es-r-top'><div class='es-h'>${esc(r.hora)}<small>a ${fin(r.hora, r.duracion)}</small></div>
      <div class='es-who'><b>${esc(r.nombre)}</b><small>${gentes(r)}${admin && r.medio !== 'Pack' ? ' · ' + clp(r.total) : ''}</small>
      <div class='es-tags'>${est}${fichasTag(r)}${r.instructores.map(i => `<span class='es-ins'>${esc(i)}</span>`).join('')}${(r.ayudantes || []).map(i => `<span class='es-ins'>${esc(i)} · ayudante</span>`).join('')}</div></div>
      ${contacto(r)}<span class='es-rc'>›</span></div>${impLinea(r)}${r.comentario ? `<p class='es-com'>${esc(r.comentario)}</p>` : ''}</div>`;
  }
  // editores de una clase (cambiar instructor, mover, datos, cancelar)
  function editor(r) {
    if (abierta !== r.ref) return '';
    const pie = (go, txt, cl = '') => `<p class='es-err vivo'></p><button class='es-big${cl}' data-go='${go}'${go === 'ins' && !sel.length ? ' disabled' : ''}>${txt}</button><button class='es-no' data-cerrar>${go === 'cancelar' ? 'No, volver' : 'Cancelar'}</button>`;
    if (modo === 'ins') {
      const n = r.instructores.length, tp = tope(r.personas, r.menores || 0), cuesta = r.total != null && !esGift(r.pack);
      const dif = sel.length && sel.length !== n && cuesta ? cotiza(r.personas, r.menores || 0, sel.length).precio - cotiza(r.personas, r.menores || 0, n).precio : 0;
      const pagada = r.estado === 'pagada' && r.medio !== 'Por pagar';
      const difTxt = !dif ? '' : r.estado === 'pendiente' ? `Esta clase espera su pago por link: para ${sel.length > n ? 'sumar' : 'sacar'} un instructor, cancélala y anótala de nuevo.`
        : dif > 0 ? `Con ${sel.length} instructores la clase sube a <b>${clp((r.total || 0) + dif)}</b> (+${clp(dif)} por el instructor extra)${pagada ? ': la diferencia queda por cobrar aparte.' : '.'}`
        : `Con ${sel.length} instructor${sel.length === 1 ? '' : 'es'} la clase baja a <b>${clp(Math.max(0, (r.total || 0) + dif))}</b>${pagada ? ': le quedan ' + clp(-dif) + ' como bono a favor.' : '.'}`;
      return `<div class='es-caja es-ed'><p class='es-edp'>Toca ${n === 1 ? 'al nuevo instructor' : 'a los nuevos instructores'} de esta clase. El que elijas reemplaza al anterior.</p>
        <div class='es-mchips'>${E.instructores.filter(i => i.activo).map(i => {
          const oc = noDispo(i.nombre, r.fecha, r.hora, r.duracion, r.ref), on = sel.includes(i.nombre), arm = armado === i.nombre;
          return `<button class='es-chip${on ? ' on' : ''}${oc ? ' es-oc' : ''}${arm ? ' arm' : ''}' data-sel='${esc(i.nombre)}'>${esc(i.nombre)}${oc ? '<small>' + esc(ocTxt(oc, on, arm)) + '</small>' : !dispo(i.nombre, r.fecha, r.hora) ? '<small>no marcó disponible</small>' : ''}</button>`; }).join('')}</div>
        <p class='es-edp' style='margin-top:6px'>${sumarIns ? (tp.max === 99 ? 'Toca a quienes quieras sumar.' : `Toca a quien quieras sumar (máximo ${tp.max}).`) : sel.length < tp.max ? `<button class='pn-link' data-sumarins>Sumar otro instructor</button>` : `<small>${r.personas <= 4 ? 'De 1 a 4 personas van los mismos instructores que en la reserva online: 1, o 2 si hay más de 2 niños menores de 8.' : 'Esta clase ya tiene el máximo de instructores.'}</small>`}</p>
        ${difTxt ? `<p class='es-edp es-dif'>${difTxt}</p>` : ''}
        ${pie('ins', 'Guardar' + (sel.length && sel.length !== n ? ' (' + sel.length + ' instructor' + (sel.length === 1 ? '' : 'es') + ')' : ''))}</div>`;
    }
    if (modo === 'mover') return `<div class='es-caja es-ed'><div class='es-2'><label><span class='es-lb'>Nuevo día</span><input class='es-in' type='date' id='es-mf' value='${r.fecha}'></label>
        <label><span class='es-lb'>Nueva hora</span><select class='es-in' id='es-mh'>${horasMano().map(x => `<option value='${x}'${x === r.hora ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
        <p class='es-edp'>Se mantiene el mismo instructor. Después avísale al cliente por WhatsApp.</p>${pie('mover', 'Mover clase')}</div>`;
    // Isidora (17-12): una clase pagada online (Webpay) se editaba y quedaba como POS (la lista no tenía Webpay). Ahora su forma de pago se mantiene.
    if (modo === 'datos') {
      const dur = r.duracion || E.duracion, v = Object.values(r.pagos || {}), uno = v.length && v.every(x => x === v[0]) ? v[0] : '';
      return `<div class='es-caja es-ed es-datos'>
        <label><span class='es-lb'>Nombre del cliente</span><input class='es-in' name='nombre' value='${esc(r.nombre)}'></label>
        <div class='es-2'><label><span class='es-lb'>Teléfono</span><input class='es-in' name='telefono' type='tel' value='${esc(r.telefono || '')}'></label>
          <label><span class='es-lb'>Correo</span><input class='es-in' name='correo' type='email' value='${esc(r.correo || '')}'></label></div>
        <div class='es-3'><label><span class='es-lb'>Personas</span><input class='es-in' name='personas' type='number' min='1' value='${r.personas}' inputmode='numeric'></label>
          <label><span class='es-lb'>Niños &lt;8</span><input class='es-in' name='menores' type='number' min='0' value='${r.menores || 0}' inputmode='numeric'></label>
          <label><span class='es-lb'>Duración</span><select class='es-in' name='duracion'>${[[60, '1 h'], [90, '1 h 30'], [120, '2 h']].map(([x, t]) => `<option value='${x}'${x === dur ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
        ${r.pack ? `<p class='es-edp'>Esta clase se pagó con su pack. Si no va, cancélala y la clase vuelve al pack.</p>` : ''}${r.pack && !esGift(r.pack) ? `
        <label><span class='es-lb'>Cobro extra por personas sumadas</span><input class='es-in' name='total' inputmode='numeric' value='${r.total || 0}'></label>
        <p class='es-edp es-dif' hidden></p>` : ''}${r.pack ? '' : `
        <div class='es-2'><label><span class='es-lb'>¿Cómo pagó?</span><select class='es-in' name='medio'>${(MEDIOS.some(m => m[0] === r.medio) || !r.medio ? MEDIOS : [[r.medio, /^(Webpay|Flow)/.test(r.medio) ? 'Online (' + r.medio + ')' : r.medio === 'Bono' ? 'Bono a favor' : r.medio]].concat(MEDIOS)).map(([x, t]) => `<option value='${x}'${x === r.medio ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label><span class='es-lb'>Total</span><input class='es-in' name='total' inputmode='numeric' value='${r.total || 0}'></label></div>
        <p class='es-edp es-dif' hidden></p>
        `}
        <label><span class='es-lb'>Nota interna</span><input class='es-in' name='comentario' value='${esc(r.comentario || '')}'></label>
        <details class='es-det'><summary>Opciones avanzadas</summary><label><span class='es-lb'>Pago a cada instructor</span><input class='es-in' name='pagoInstructor' inputmode='numeric' value='${uno}' data-orig='${uno}' placeholder='según la tabla'></label>
          <p class='es-edp'>Vacío = según la tabla de precios. Si cambias las personas, se recalcula solo.</p></details>
        ${pie('datos', 'Guardar cambios')}</div>`;
    }
    if (modo === 'ayud') {
      const ya = r.ayudantes || [], pa = r.pagoAyudantes || {}, esAdm = E.rol === 'admin';
      return `<div class='es-caja es-ed es-ayud'>
        ${ya.map(n => `<div class='es-ayl'><span><b>${esc(n)}</b>${esAdm ? `<small>${clp(pa[n] || 0)} por la clase</small>` : ''}</span><button class='es-ayq' data-ayq='${esc(n)}'>Quitar</button></div>`).join('')}
        <p class='es-edp'>Toca a alguien del equipo o escribe su nombre.</p>
        <div class='es-mchips'>${E.instructores.filter(i => i.activo && !r.instructores.includes(i.nombre) && !ya.includes(i.nombre)).map(i => {
          const oc = noDispo(i.nombre, r.fecha, r.hora, r.duracion, r.ref);
          return `<button class='es-chip${oc ? ' es-oc' : ''}' data-ays='${esc(i.nombre)}'>${esc(i.nombre)}${oc ? '<small>' + esc(ocTxt(oc)) + '</small>' : ''}</button>`; }).join('')}</div>
        <label><span class='es-lb'>Nombre del ayudante</span><input class='es-in' name='ayNombre' autocomplete='off'></label>
        ${esAdm ? `<label><span class='es-lb'>Pago por la clase</span><input class='es-in' name='ayPago' inputmode='numeric' value='10.000'></label>` : `<p class='es-edp'>Se le pagan $10.000 por la clase.</p>`}
        ${pie('ayud', 'Sumar ayudante')}</div>`;
    }
    if (modo === 'cancelar') { const bo = bonoOrigen(r), pg = pagadoDe(r) - (bo ? bo.usado : 0);
      return `<div class='es-caja es-ed'><p class='es-edp' style='font-size:1.5rem;color:var(--ink)'>¿Cancelar la clase de <b>${esc(r.nombre)}</b>? El horario queda libre.${r.pack ? ' La clase vuelve a su pack.' : ''}${bonoUsado(r) ? ' El bono que usó vuelve a su bono.' : ''}</p>
        ${pg > 0 ? `<label class='es-pkz'><span class='es-rx'><b>Dejar lo pagado como bono a favor</b><small>Le quedan ${clp(pg)} a favor para clases, rentas o tienda (vale 6 meses)${bo && bo.quedan ? ', incluidos los ' + clp(bo.quedan) + ' que ya tenía a favor de esta clase' : ''}. Si le devuelves la plata, apágalo${r.medio === 'Mercado Pago' ? ' y devuélvela desde Mercado Pago' : ''}.</small></span><span class='es-sw'><input type='checkbox' data-cbono checked><span class='es-tg'></span></span></label>` : ''}
        ${pie('cancelar', 'Sí, cancelar clase', ' rojo')}</div>`; }
    return '';
  }
  const cabeza = t => `<header class='es-pgh'><button class='es-back' data-pgx aria-label='Volver'>${ICO_S.atras}</button><h2>${t}</h2></header>`;
  const botonesContacto = (tel, correo) => { const n = wa(tel); return n || correo ? `<div class='es-cta'>${n ? `<a class='wa' target='_blank' rel='noopener' href='https://wa.me/${n}'>${ICO_S.wa}WhatsApp</a><a href='tel:+${n}'>${ICO_S.tel}Llamar</a>` : ''}${correo ? `<a href='mailto:${esc(correo)}'>${ICO_S.mail}Correo</a>` : ''}</div>` : ''; };
  // página de una clase: todo lo de esa clase en un solo lugar
  function paginaClase(r, admin) {
    const E0 = estadoDe(r), nf = (r.fichas || []).length, viva = r.estado !== 'cancelada';
    const pide = 'Hola ' + r.nombre.split(' ')[0] + ', antes de la clase de surf necesitamos la ficha de cada participante (2 minutos): ' + (r.linkFicha || '');
    const ml = r.linkPago ? msgLink({ nombre: r.nombre, fecha: r.fecha, hora: r.hora, personas: r.personas, instructores: r.instructores.length, total: r.total, url: r.linkPago }) : '';
    let h = `<div class='es-pg'>${cabeza('Clase')}<div class='es-pgb'>`;
    const esCli = admin && (E.clientes || []).some(c => c.nombre === r.nombre);
    h += `<div class='es-hero'>${avatar(r.nombre, 'xl')}<div><b${esCli ? ` class='es-tapn' data-cliv='${esc(r.nombre)}'` : ''}>${esc(r.nombre)}${esCli ? ' <span>›</span>' : ''}</b><small>${esc(flarga(r.fecha))} · ${esc(r.hora)} a ${fin(r.hora, r.duracion)}</small></div></div>`;
    h += botonesContacto(r.telefono, admin ? r.correo : '');
    if ((r.importante || []).length) h += `<div class='es-impc'><h4>⚠️ Importante de la ficha</h4>${r.importante.map(x => `<p><b>${esc(x.nombre)}</b>: ${impTxt(x)}</p>`).join('')}</div>`;
    h += grupo('Clase', [
      fila(ICO_S.cal, esc(flarga(r.fecha)), esc(r.hora) + ' a ' + fin(r.hora, r.duracion)),
      fila(ICO_S.gente, gentes(r), ''),
      fila(ICO_S.persona, r.instructores.length === 1 ? 'Instructor' : 'Instructores', esc(r.instructores.join(', ') || 'Sin asignar')),
      (r.ayudantes || []).length ? fila(ICO_S.gente, r.ayudantes.length === 1 ? 'Ayudante' : 'Ayudantes', esc(r.ayudantes.join(', '))) : '',
      r.comentario ? fila(ICO_S.nota, 'Comentario', esc(r.comentario)) : ''
    ]);
    if (admin) {
      const kp = packDeClase(r);
      let pago = r.medio === 'Gift card' ? fila('$', 'Pagada con gift card ' + esc(r.pack || ''), clp(r.total) + ' · cuenta en Finanzas el día de la clase', kp ? { tag: 'button', at: `data-cliv='${esc(r.nombre)}'`, ic: 'ok' } : { ic: 'ok' }) : r.medio === 'Pack' ? fila('$', 'Pagada con pack' + (kp && (kp.refs || []).includes(r.ref) ? ' · clase ' + ((kp.refs || []).indexOf(r.ref) + 1) + ' de ' + kp.clases : ''), kp ? esc(packTxt(kp)) : '', kp ? { tag: 'button', at: `data-cliv='${esc(r.nombre)}'`, ic: 'ok' } : { ic: 'ok' }) : fila('$', esc(E0.t), clp(r.total), { ic: E0.c });
      // Diferencias (sumaron personas a una clase ya pagada): cada una con su forma de pago
      const botones = (at) => MEDIOS.filter(m => !['Por pagar', 'Mercado Pago'].includes(m[0])).map(([v, t]) => `<button ${at} data-m='${v}'>${t}</button>`).join('');
      if (r.saldos && r.saldos.length) {
        const base = (r.total || 0) - r.saldos.reduce((t, x) => t + (x.monto || 0), 0);
        if (r.medio !== 'Por pagar' && r.medio !== 'Pack') pago = fila('$', 'Pagó · ' + medioTxt(r.medio), clp(base), { ic: 'ok' });
        r.saldos.forEach((x, i) => {
          if (x.medio === 'favor') { const bo = bonoOrigen(r); pago += fila('$', 'Quedó como bono a favor', clp(-x.monto) + ' a favor (clases, rentas o tienda)' + (bo ? ' · ' + (bo.vencido ? 'venció' : 'vence') + ' el ' + esc(fcorta(bo.vence)) : ''), esCliente(r) ? { tag: 'button', at: `data-cliv='${esc(r.nombre)}'`, ic: 'ok' } : { ic: 'ok' }); return; }
          pago += fila('$', x.medio ? 'Diferencia pagada · ' + medioTxt(x.medio) : 'Diferencia por cobrar', clp(x.monto), { ic: x.medio ? 'ok' : 'pend' });
          if (!x.medio && viva) pago += `<div class='es-rpago'><span>¿Ya pagó la diferencia? Toca cómo:</span>${botones(`data-saldo='${esc(r.ref)}' data-i='${i}'`)}</div>`;
        });
      }
      const bu = bonoUsado(r);
      if (bu) pago = (r.medio === 'Bono' ? '' : pago) + fila('$', 'Bono a favor usado', '−' + clp(bu.monto) + (r.medio === 'Bono' ? ' · la clase quedó pagada con su bono' : ' descontados del precio de la clase'), { ic: 'ok' });
      if (viva && (r.medio === 'Por pagar' || r.estado === 'pendiente')) pago += `<div class='es-rpago'><span>¿Ya pagó? Toca cómo:</span>${MEDIOS.filter(m => !['Por pagar', 'Mercado Pago'].includes(m[0])).map(([v, t]) => `<button data-pago='${esc(r.ref)}' data-m='${v}'>${t}</button>`).join('')}</div>`;
      h += grupo('Pago', [pago, viva ? cobroFila(r.nombre, r.telefono) : '',
        r.linkPago && wa(r.telefono) ? fila(ICO_S.wa, 'Mandar link de pago por WhatsApp', '', { tag: 'a', at: `target='_blank' rel='noopener' href='https://wa.me/${wa(r.telefono)}?text=${encodeURIComponent(ml)}'`, ic: 'ok' }) : '',
        r.linkPago ? fila(ICO_S.link, 'Copiar link de pago', '', { tag: 'button', at: `data-lf='${esc(ml)}'` }) : '']);
    }
    if (r.estado !== 'pendiente') {
      const okF = r.fichasPapel || nf >= r.personas;
      h += grupo('Fichas', [
        fila(ICO_S.ficha, r.fichasPapel ? 'Hechas en papel' : nf + ' de ' + r.personas + ' fichas listas', r.fichasPapel ? 'Las llenaron en persona' : (nf ? esc(r.fichas.join(', ')) + ' · ' : '') + (okF ? 'Todas listas' : 'Faltan ' + (r.personas - nf)), { ic: okF ? 'ok' : 'pend' }),
        admin && viva ? fila(ICO_S.nota, 'Se hicieron en papel', 'Márcalo si las llenaron en persona', { tag: 'label', fin: `<span class='es-sw'><input type='checkbox' data-papel='${esc(r.ref)}'${r.fichasPapel ? ' checked' : ''}><span class='es-tg'></span></span>` }) : '',
        nf ? fila(ICO_S.ficha, 'Ver fichas', 'Para imprimir o guardar en PDF', { tag: 'a', at: `href='/agenda/fichas.html?ref=${encodeURIComponent(r.ref)}' target='_blank'` }) : '',
        !okF && r.linkFicha && wa(r.telefono) ? fila(ICO_S.wa, 'Pedir fichas por WhatsApp', '', { tag: 'a', at: `target='_blank' rel='noopener' href='https://wa.me/${wa(r.telefono)}?text=${encodeURIComponent(pide)}'`, ic: 'ok' }) : '',
        !okF && r.linkFicha ? fila(ICO_S.link, 'Copiar link de la ficha', '', { tag: 'button', at: `data-lf='${esc(r.linkFicha)}'` }) : '',
        // Ficha vigente (Isidora 7-12): la app usa sola la ficha de los últimos 30 días del mismo cliente (correo o teléfono); si es otra persona, con su RUT
        admin && viva && !okF ? `<div class='es-rpago'><span>¿Ya llenó la ficha en los últimos 30 días? Escribe su RUT o pasaporte:</span><input data-fvdoc='${esc(r.ref)}' autocomplete='off' placeholder='RUT o pasaporte' style='flex:1;min-width:0;border:1.5px solid #e0a03a;border-radius:999px;padding:9px 14px;font:inherit;font-size:1.4rem'><button data-fvig='${esc(r.ref)}'>Usar su ficha</button></div>` : '']);
    }
    // clases pasadas: se pueden editar o cancelar (por ejemplo, pruebas o errores)
    if (admin && viva) {
      if (abierta === r.ref) h += `<p class='es-gt'>${{ ins: 'Cambiar instructor', ayud: 'Ayudante', mover: 'Mover', datos: 'Editar', cancelar: 'Cancelar clase' }[modo] || ''}</p>` + editor(r);
      else h += grupo('Cambiar', [
        fila(ICO_S.nota, 'Editar datos y pago', r.pack ? 'Nombre, personas, duración' : 'Nombre, personas, total, cómo pagó', { tag: 'button', at: `data-abre='${esc(r.ref)}' data-modo='datos'` }),
        fila(ICO_S.mover, 'Mover día u hora', 'Se mantiene el instructor', { tag: 'button', at: `data-abre='${esc(r.ref)}' data-modo='mover'` }),
        fila(ICO_S.persona, 'Cambiar instructor', '', { tag: 'button', at: `data-abre='${esc(r.ref)}' data-modo='ins'` }),
        fila(ICO_S.gente, (r.ayudantes || []).length ? 'Ayudante: ' + esc(r.ayudantes.join(', ')) : 'Sumar ayudante', (r.ayudantes || []).length ? 'Sumar otro o quitar' : 'Se le pagan $10.000 por la clase', { tag: 'button', at: `data-abre='${esc(r.ref)}' data-modo='ayud'` }),
        fila(ICO_S.borrar, 'Cancelar clase', 'El horario queda libre', { tag: 'button', at: `data-abre='${esc(r.ref)}' data-modo='cancelar'`, ic: 'mal', cl: 'rojo' })]);
    }
    return h + `</div></div>`;
  }
  // Cobrar varias clases de un cliente juntas (Isidora 27-11): se eligen las clases sin pagar y se cobran con UN solo link de pago
  // o se anota que pagó todo junto (POS, transferencia, efectivo o factura). Son todas clases (exentas), así que pueden ir juntas.
  const msgCobro = L => 'Hola ' + L.nombre.split(' ')[0] + '! Te dejo el link para pagar ' + (L.n === 1 ? 'tu clase' : 'tus ' + L.n + ' clases') + ' de surf con Storm (' + L.dias + '), ' + clp(L.total) + ':\n' + L.link;
  function paginaCobro(v) {
    const l = porCobrar(v.nombre, v.tel), L = cobroLink && cobroLink.nombre === v.nombre ? cobroLink : null;
    let h = `<div class='es-pg'>${cabeza('Cobrar')}<div class='es-pgb'>`;
    h += `<div class='es-hero'>${avatar(v.nombre, 'xl')}<div><b>${esc(v.nombre)}</b><small>${l.length ? (l.length === 1 ? '1 clase sin pagar' : l.length + ' clases sin pagar') : 'No debe clases'}</small></div></div>`;
    if (L) h += `<div class='pn-card' style='border:2px solid #0f6e74'><h3>Link de pago listo</h3><p class='pn-sub'>${L.n === 1 ? '1 clase' : L.n + ' clases'} · ${clp(L.total)}. Cuando pague, quedan pagadas solas.</p>
        <div class='es-acc'>${wa(L.telefono) ? `<a class='es-btn' style='text-decoration:none' target='_blank' rel='noopener' href='https://wa.me/${wa(L.telefono)}?text=${encodeURIComponent(msgCobro(L))}'>Mandar por WhatsApp</a>` : ''}<button class='es-btn sec' data-lf='${esc(msgCobro(L))}'>Copiar mensaje</button></div></div>`;
    if (!l.length) return h + `<p class='pn-note'>Todas sus clases están pagadas.</p></div></div>`;
    h += `<p class='es-gt'>Toca las que se cobran</p><div class='es-grp'>` + l.map(r => `<label class='es-row es-cbr'><input type='checkbox' data-cbk='${esc(r.ref)}' data-m='${debeDe(r)}'${!L || L.refs.includes(r.ref) ? ' checked' : ''}><span class='es-rx'><b>${esc(fcorta(r.fecha))} · ${esc(r.hora)}</b><small>${esc(gentes(r))}${faltaCobrar(r) && r.medio !== 'Por pagar' ? ' · diferencia' : ''}</small></span><em>${clp(debeDe(r))}</em></label>`).join('') + `</div>`;
    return h + `</div><div class='es-pgf' data-cbf><div class='es-cbt'><small data-cbn></small><b data-cbtot></b></div><p class='es-err vivo'></p>
      <button class='es-big' data-cbl>Link de pago</button>
      <p class='es-cbq'>¿Ya pagó todo junto? Toca cómo:</p><div class='es-cbp'>${MEDIOS.filter(m => !['Por pagar', 'Mercado Pago'].includes(m[0])).map(([x, t]) => `<button data-cbm='${x}'>${t}</button>`).join('')}</div></div></div>`;
  }
  const clasesDe = c => { const t = wa(c.telefono), n = String(c.nombre || '').trim().toLowerCase(); return E.reservas.filter(r => r.nombre.trim().toLowerCase() === n || (t && wa(r.telefono) === t)).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)); };
  function clientesVista() {
    const l = E.clientes || [];
    return `<div class='es-srch'>${ICO_S.buscar}<input data-cq type='search' placeholder='Buscar por nombre, teléfono, correo o RUT' autocomplete='off'></div>
      <div class='es-grp'>${l.map(c => `<button class='es-row' data-cliv='${esc(c.nombre)}' data-q='${esc((c.nombre + ' ' + c.telefono + ' ' + c.correo + ' ' + (c.rut || '')).toLowerCase())}'>${avatar(c.nombre)}<span class='es-rx'><b>${esc(c.nombre)}</b><small>${esc([c.telefono, c.clases ? c.clases + (c.clases === 1 ? ' clase' : ' clases') : ''].filter(Boolean).join(' · '))}</small></span><span class='es-rc'>›</span></button>`).join('') || `<p class='pn-empty' style='padding:16px'>Todavía no hay clientes.</p>`}</div>
      <p class='pn-note'>Cada persona que reserva queda guardada aquí.</p>`;
  }
  function paginaCliente(nombre) {
    const c = (E.clientes || []).find(x => x.nombre === nombre) || { nombre, telefono: '', correo: '', clases: 0 }, cl = clasesDe(c);
    let h = `<div class='es-pg'>${cabeza('Cliente')}<div class='es-pgb'>`;
    h += `<div class='es-hero'>${avatar(c.nombre, 'xl')}<div><b>${esc(c.nombre)}</b><small>${c.clases ? `${c.clases} clase${c.clases === 1 ? '' : 's'} con Storm` : packsDeCliente(c).some(esGift) ? 'Gift card' : c.origen === 'renta' ? 'Arrendó equipo' : c.origen === 'ficha' ? 'Llenó la ficha de una clase' : 'Cliente de AgendaPro'}</small></div></div>`;
    h += botonesContacto(c.telefono, c.correo);
    h += grupo('Datos', [c.telefono ? fila(ICO_S.tel, esc(c.telefono), 'Teléfono') : '', c.correo ? fila(ICO_S.mail, esc(c.correo), 'Correo') : '', c.rut ? fila(ICO_S.ficha, esc(c.rut), 'RUT o pasaporte') : '', !c.telefono && !c.correo && !c.rut ? fila(ICO_S.persona, 'Sin teléfono ni correo', '') : '']);
    h += grupo('', [cobroFila(c.nombre, c.telefono)]);
    h += packGrupo(c);
    h += bonoGrupo(c);
    h += grupo('Clases', cl.map(r => { const E0 = estadoDe(r); return fila(ICO_S.cal, esc(flarga(r.fecha)) + ' · ' + esc(r.hora), esc(gentes(r) + ' · ' + E0.t), { tag: 'button', at: `data-ver='${esc(r.ref)}'`, ic: E0.c }); }));
    if (!cl.length) h += `<p class='pn-note'>Sus clases antiguas no se muestran aquí.</p>`;
    return h + `</div><div class='es-pgf'><button class='es-big' data-agendar='${esc(c.nombre)}'>Agendar clase</button></div></div>`;
  }

  // Bono a favor en la página del cliente (Isidora 19-12): cuánto le queda, de dónde salió, hasta cuándo vale
  let bonoEditar = '';
  function bonoGrupo(c) {
    return bonosDeCliente(c).filter(b => b.quedan > 0).map(b => {
      const de = b.origenClase ? (b.tipo === 'cancelada' ? 'Clase cancelada del ' : 'Le sobró de la clase del ') + fcorta(b.origenClase.fecha) : b.tipo === 'cancelada' ? 'Clase cancelada' : 'Le sobró de una clase';
      const usos = (b.usos || []).map(u => 'Usó ' + clp(u.monto) + (u.fecha ? (u.que === 'renta' ? ' en una renta el ' : u.que === 'tienda' ? ' en la tienda el ' : ' en la clase del ') + fcorta(u.fecha) : ''));
      return grupo('Bono a favor', [
        `<div class='es-row'><i class='es-ri ${b.vencido ? 'gris' : 'ok'}'>$</i><span class='es-rx'><b>${clp(b.quedan)} a favor</b><small>${esc(de)}${usos.length ? '<br>' + esc(usos.join(' · ')) : ''}<br><span style='color:${b.vencido ? '#b5662b' : '#0f6e74'}'>${b.vencido ? 'Venció' : 'Vence'} el ${esc(fcorta(b.vence))}</span></small></span></div>`,
        bonoEditar === b.id ? `<div class='es-rpago'><span>Vale hasta:</span><input type='date' data-bnfecha value='${esc(b.vence)}' style='flex:1;min-width:0;border:1.5px solid #e0a03a;border-radius:999px;padding:9px 14px;font:inherit;font-size:1.4rem'><button data-bnvence='${esc(b.id)}'>Guardar</button></div>`
          : fila(ICO_S.cal, 'Cambiar hasta cuándo vale', 'Se usa al agendarle una clase o al cobrarle rentas o tienda', { tag: 'button', at: `data-bned='${esc(b.id)}'` }),
        fila(ICO_S.borrar, 'Anular bono', 'Si le devolviste la plata o fue un error', { tag: 'button', at: `data-bnanular='${esc(b.id)}'`, ic: 'mal', cl: 'rojo' })]);
    }).join('');
  }

  // Pack en la página del cliente: cuántas le quedan, si pagó, y vender uno nuevo
  let packVender = false;
  function packGrupo(c) {
    const l = packsDeCliente(c), act = l.filter(k => !esGift(k) && k.quedan > 0 && !k.vencido), k = PK();
    let h = '';
    l.forEach(p => {
      const pagado = p.medio !== 'Por pagar';
      const gc = esGift(p);
      if (packEditar === p.id) { h += packForm(p); return; }
      h += grupo(gc ? 'Gift card' : l.length > 1 ? 'Pack del ' + esc(fcorta(p.creada.slice(0, 10))) : 'Pack de clases', [
        `<div class='es-row'><i class='es-ri ${p.quedan > 0 ? 'ok' : 'gris'}'>${p.clases}</i><span class='es-rx'><b>${esc(packTxt(p))}</b><small>${gc ? '1 clase · ' : ''}${p.personas} persona${p.personas === 1 ? '' : 's'} · ${clp(p.total)} · ${pagado ? 'pagado con ' + esc(p.medio) : 'no ha pagado'}${gc && /^Gift card de /.test(p.nota || '') ? '<br>Regalo ' + esc(p.nota.replace(/^Gift card (de [^·]+).*$/, '$1').trim()) : ''}${p.vence ? `<br><span style='color:${p.vencido ? '#b5662b' : '#0f6e74'}'>${p.vencido ? 'Venció' : 'Vence'} el ${esc(fcorta(p.vence))}</span>` : ''}</small></span></div>
         ${gc ? '' : `<div class='es-pkb'>${Array.from({ length: p.clases }, (_, i) => `<i class='${i < p.usadas ? 'us' : ''}'></i>`).join('')}</div>`}`,
        !pagado ? `<div class='es-rpago'><span>¿Ya pagó el pack? Toca cómo:</span>${MEDIOS.filter(m => !['Por pagar', 'Mercado Pago'].includes(m[0])).map(([v, t]) => `<button data-pkpago='${esc(p.id)}' data-m='${v}'>${t}</button>`).join('')}</div>` : '',
        gc ? `<div class='es-gcprev'><img data-gcimg='${esc(p.id)}' alt='Gift card ${esc(p.id)}' hidden></div>` : '',
        gc ? fila(GIFT_ICO, 'Compartir gift card', 'La imagen con tu diseño, para WhatsApp o correo', { tag: 'button', at: `data-gcshare='${esc(p.id)}'`, ic: 'ok' }) : '',
        gc ? fila(ICO_S.descargar, 'Descargar imagen', '', { tag: 'button', at: `data-gcdl='${esc(p.id)}'` }) : '',
        fila(ICO_S.editar, 'Editar', gc ? 'Nombre, precio, cómo pagó, válida hasta…' : 'Nombre, precio, cómo pagó, vence…', { tag: 'button', at: `data-pked='${esc(p.id)}'` }),
        !gc && p.quedan > 0 && !p.vencido && p.link && wa(p.telefono) ? fila(ICO_S.wa, 'Mandarle su link del pack', 'Con ese link agenda solo sus próximas clases', { tag: 'a', at: `target='_blank' rel='noopener' href='https://wa.me/${wa(p.telefono)}?text=${encodeURIComponent('Hola ' + p.nombre.split(' ')[0] + ', con este link agendas tus próximas clases de tu pack Storm (te ' + (p.quedan === 1 ? 'queda 1' : 'quedan ' + p.quedan) + '): ' + p.link)}'`, ic: 'ok' }) : '',
        !gc && p.quedan > 0 && !p.vencido && p.link ? fila(ICO_S.link, 'Copiar link del pack', '', { tag: 'button', at: `data-lf='${esc(p.link)}'` }) : '',
        p.usadas === 0 ? fila(ICO_S.borrar, gc ? 'Anular gift card' : 'Anular pack', 'Si fue un error', { tag: 'button', at: `data-pkanular='${esc(p.id)}'`, ic: 'mal', cl: 'rojo' }) : ''
      ]);
    });
    if (!act.length) {
      if (packVender) h += `<p class='es-gt'>Vender pack</p><div class='es-caja es-ed es-pkv'>
          <p class='es-edp'>Para 1 a 8 personas. ${k.clases} clases con ${k.descuento}% de descuento, para usar en ${k.meses === 1 ? '1 mes' : k.meses + ' meses'}. Se paga una vez y cada clase que le anotes descuenta una.</p>
          <div class='es-2'><label><span class='es-lb'>Personas por clase</span><input class='es-in' name='personas' type='number' min='1' max='8' value='1' inputmode='numeric'></label>
            <label><span class='es-lb'>Precio del pack</span><input class='es-in' name='total' inputmode='numeric' value='${precioPack(1)}' data-auto='1'></label></div>
          <label><span class='es-lb'>¿Cómo paga?</span><select class='es-in' name='medio'>${MEDIOS.filter(m => m[0] !== 'Mercado Pago').map(([v, t]) => `<option value='${v}'${v === 'Por pagar' ? ' selected' : ''}>${v === 'Por pagar' ? 'Aún no paga' : 'Ya pagó con ' + t}</option>`).join('')}</select></label>
          <p class='es-err vivo'></p><button class='es-big' data-pkgo='${esc(c.nombre)}' data-tel='${esc(c.telefono || '')}' data-mail='${esc(c.correo || '')}'>Vender pack</button><button class='es-no' data-pkno>Cancelar</button></div>`;
      else h += grupo('', [fila(String(k.clases), 'Vender pack de ' + k.clases + ' clases', k.descuento + '% de descuento · ' + clp(precioPack(1)) + ' para 1 persona', { tag: 'button', at: 'data-pkv', ic: 'ok' })]);
    }
    return h;
  }

  // Vender gift card (Isidora 30-11): para quién, de quién, precio, cómo pagó y hasta cuándo vale (6 meses). El código se crea solo (GC-iniciales+mes+día).
  let giftVender = false, packEditar = '';
  // Editar pack o gift card (Isidora 30-11)
  function packForm(p) {
    const gc = esGift(p), de = gc && /^Gift card de ([^·]+)/.exec(p.nota || '');
    return `<p class='es-gt'>Editar ${gc ? 'gift card ' + esc(p.id) : 'pack'}</p><div class='es-caja es-ed es-pked' data-id='${esc(p.id)}'>
      <div class='es-2'><label><span class='es-lb'>${gc ? 'Para' : 'Nombre'}</span><input class='es-in' name='nombre' value='${esc(p.nombre)}'></label>
        ${gc ? `<label><span class='es-lb'>De (opcional)</span><input class='es-in' name='de' value='${esc(de ? de[1].trim() : '')}'></label>` : `<label><span class='es-lb'>Teléfono</span><input class='es-in' name='telefono' inputmode='tel' value='${esc(p.telefono || '')}'></label>`}</div>
      <div class='es-2'>${gc ? `<label><span class='es-lb'>Teléfono</span><input class='es-in' name='telefono' inputmode='tel' value='${esc(p.telefono || '')}'></label>` : ''}
        <label><span class='es-lb'>Personas</span><select class='es-in' name='personas'>${(gc ? [1, 2, 3] : [1, 2, 3, 4, 5, 6, 7, 8]).map(n => `<option value='${n}'${n === p.personas ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class='es-2'><label><span class='es-lb'>Precio</span><input class='es-in' name='total' inputmode='numeric' value='${p.total || ''}'></label>
        <label><span class='es-lb'>${gc ? 'Válida hasta' : 'Vence'}</span><input class='es-in' type='date' name='vence' value='${esc(p.vence)}'></label></div>
      <label><span class='es-lb'>¿Cómo pagó?</span><select class='es-in' name='medio'>${MEDIOS.filter(m => m[0] !== 'Mercado Pago').map(([v, t]) => `<option value='${v}'${v === p.medio ? ' selected' : ''}>${v === 'Por pagar' ? 'Aún no paga' : 'Ya pagó con ' + t}</option>`).join('')}</select></label>
      <p class='es-err vivo'></p><button class='es-big' data-pkedgo>Guardar</button><button class='es-no' data-pkedno>Cancelar</button></div>`;
  }
  const GIFT_ICO = "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='8' width='18' height='4' rx='1'/><path d='M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5'/></svg>";
  const gcDatos = id => { const k = (E.packs || []).find(x => x.id === id); return k && { codigo: k.id, nombre: k.nombre, personas: k.personas, vence: k.vence }; };
  const gcCache = {};
  async function gcImagen(id) {
    const g = gcDatos(id); if (!g || !window.StormGift) return '';
    const key = JSON.stringify(g); if (!gcCache[key]) gcCache[key] = StormGift.imagen(g).then(b => ({ b, u: URL.createObjectURL(b) }));
    return (await gcCache[key]).u;
  }
  async function gcCompartir(id, bajar, btn) {
    const g = gcDatos(id); if (!g) return;
    btn.disabled = true;
    try {
      await gcImagen(id); const { b } = await gcCache[JSON.stringify(g)], nombre = StormGift.archivo(g), f = new File([b], nombre, { type: 'image/png' });
      if (!bajar && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (_) {} }
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }
    } catch (x) { msg = 'No se pudo crear la imagen. Intenta de nuevo.'; pintar(); }
    finally { btn.disabled = false; }
  }
  const enMeses = (f, m) => { const [a, b, c] = f.split('-').map(Number); return new Date(Date.UTC(a, b - 1 + m, c)).toISOString().slice(0, 10); };
  function giftForm() {
    const pr = n => Number(((E.ajustes || {}).precios || {})[n]) || '';
    return `<p class='es-gt'>Vender gift card</p><div class='es-caja es-ed es-gcv'>
      <p class='es-edp'>Vale por 1 clase particular. Queda como cobrado por adelantado y entra a Finanzas (clase exenta) el día que se usa.</p>
      <div class='es-2'><label><span class='es-lb'>Para</span><input class='es-in' name='nombre' placeholder='Quién la usa' list='es-clientes'></label>
        <label><span class='es-lb'>De (opcional)</span><input class='es-in' name='de' placeholder='Quién la regala'></label></div>
      <div class='es-2'><label><span class='es-lb'>Teléfono (opcional)</span><input class='es-in' name='telefono' inputmode='tel'></label>
        <label><span class='es-lb'>Personas</span><select class='es-in' name='personas'>${[1, 2, 3].map(n => `<option value='${n}'>${n}</option>`).join('')}</select></label></div>
      <div class='es-2'><label><span class='es-lb'>Precio</span><input class='es-in' name='total' inputmode='numeric' value='${pr(1)}' data-auto='1'></label>
        <label><span class='es-lb'>Válida hasta</span><input class='es-in' type='date' name='vence' value='${enMeses(E.hoy, 6)}'></label></div>
      <label><span class='es-lb'>¿Cómo paga?</span><select class='es-in' name='medio'>${MEDIOS.filter(m => m[0] !== 'Mercado Pago').map(([v, t]) => `<option value='${v}'${v === 'Por pagar' ? ' selected' : ''}>${v === 'Por pagar' ? 'Aún no paga' : 'Ya pagó con ' + t}</option>`).join('')}</select></label>
      <p class='es-edp' style='margin-top:10px'>El código se crea solo. Al venderla queda lista la tarjeta para compartir.</p>
      <p class='es-err vivo'></p><button class='es-big' data-gcgo>Vender gift card</button><button class='es-no' data-gcno>Cancelar</button></div>`;
  }

  // Packs vendidos (Isidora 27-11): seguimiento simple. Tocar abre la ficha del cliente.
  function packsVista() {
    const L = E.packs || [];
    const prox = k => (E.reservas || []).filter(r => r.pack === k.id && r.estado !== 'cancelada' && r.fecha >= E.hoy).sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
    const enUso = k => prox(k).length > 0 || (k.quedan > 0 && !k.vencido);
    const vivos = L.filter(enUso), listos = L.filter(k => !enUso(k)), sinPagar = L.filter(k => k.medio === 'Por pagar');
    const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
    const fila = k => { const pr = prox(k), ag = pr.length, hechas = Math.max(0, k.usadas - ag), libres = k.vencido ? 0 : k.quedan;
      const partes = [hechas ? pl(hechas, 'hecha', 'hechas') : '', ag ? pl(ag, 'agendada', 'agendadas') : '', libres ? `<span style='color:#b26a00'>${pl(libres, 'sin agendar', 'sin agendar')}</span>` : ''].filter(Boolean);
      const dots = Array.from({ length: k.clases }, (_, i) => `<i class='${i < hechas ? 'h' : i < hechas + ag ? 'a' : ''}'></i>`).join('');
      return `<button class='es-row' data-cliv='${esc(k.nombre)}'>${avatar(k.nombre)}<span class='es-rx'><b>${esc(k.nombre)}</b>
        <small>${esGift(k) ? 'Gift card ' + esc(k.id) + ' · ' : ''}${partes.join(' · ') || 'Sin clases'}</small><span class='es-pkd'>${dots}</span>
        <small>${pr.length ? 'Próxima: ' + esc(fcorta(pr[0].fecha)) + ' ' + esc(pr[0].hora) + ' · ' : ''}${k.vencido ? 'venció ' : 'vence '}${esc(fcorta(k.vence))} · ${clp(k.total)} · ${k.medio === 'Por pagar' ? '<span style="color:#b26a00">no ha pagado</span>' : 'pagado'}</small></span><span class='es-rc'>›</span></button>`; };
    let h = `<div class='pn-stats'><div class='pn-stat'><small>Packs en uso</small><b>${vivos.length}</b><em>${pl(vivos.reduce((t, k) => t + (k.vencido ? 0 : k.quedan), 0), 'clase', 'clases')} sin agendar</em></div>
      <div class='pn-stat'><small>Sin pagar</small><b>${sinPagar.length}</b><em>${sinPagar.length ? clp(sinPagar.reduce((t, k) => t + (k.total || 0), 0)) + ' por cobrar' : 'todo pagado'}</em></div></div>`;
    h += giftVender ? giftForm() : grupo('', [`<button class='es-row' data-gcv><i class='es-ri ok'>${GIFT_ICO}</i><span class='es-rx'><b>Vender gift card</b><small>Vale por una clase particular. Entra a Finanzas el día que se usa.</small></span><span class='es-rc'>›</span></button>`]);
    h += grupo('En uso', vivos.map(fila)) || `<p class='es-nota'>No hay packs en uso. Para vender uno: Nueva clase › Vender pack.</p>`;
    h += grupo('Terminados o vencidos', listos.map(fila));
    // Bonos a favor (Isidora 19-12): quién tiene plata a favor para su próxima clase
    h += grupo('Bonos a favor', (E.bonos || []).filter(b => b.quedan > 0).map(b => `<button class='es-row' data-cliv='${esc(b.nombre)}'>${avatar(b.nombre)}<span class='es-rx'><b>${esc(b.nombre)}</b><small>${esc(bonoTxt(b))}</small></span><span class='es-rc'>›</span></button>`));
    return h;
  }

  // Nueva clase: página completa, con flecha para volver
  function manualForm() {
    const n = E.instructores.filter(i => i.activo);
    return `<div class='es-pg' data-nf>${cabeza('Nueva clase')}<div class='es-pgb'>
      <div class='es-2'><label><span class='es-lb'>Fecha</span><input class='es-in' type='date' name='fecha' value='${E.hoy}'></label>
        <label><span class='es-lb'>Hora</span><select class='es-in' name='hora'>${horasMano().map(x => `<option value='${x}'${x === E.horarios[0] ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <span class='es-lb'>Cliente</span>
      <button type='button' class='es-pick vacio' data-cli><span class='es-avl' style='background:#EFE8FB;color:#6B3FA0'>${ICO_S.persona}</span><span class='es-rx'><b>Buscar cliente…</b></span><span class='es-rc'>›</span></button>
      <input type='hidden' name='nombre'><input type='hidden' name='telefono'><input type='hidden' name='correo'>
      <div class='es-3'><label><span class='es-lb'>Personas</span><input class='es-in' type='number' name='personas' min='1' value='2' inputmode='numeric'></label>
        <label><span class='es-lb'>Niños &lt;8</span><input class='es-in' type='number' name='menores' min='0' value='0' inputmode='numeric'></label>
        <label><span class='es-lb'>Duración</span><select class='es-in' name='duracion'><option value='60'>1 h</option><option value='90' selected>1 h 30</option><option value='120'>2 h</option></select></label></div>
      <span class='es-lb'>Instructores <small data-tope>· ${topeTxt(2, 0)}. Si no eliges, la app elige entre los libres</small></span>
      <div class='es-mchips'>${n.map(i => `<button type='button' class='es-chip' data-mi='${esc(i.nombre)}'>${esc(i.nombre)}</button>`).join('')}</div>
      <div class='es-caja'><b>Pago</b><input type='hidden' name='pack' value=''><input type='hidden' name='bono' value=''><div data-pkz></div><div data-bnz></div>
        <div class='es-2' data-pkh><label><span class='es-lb' data-pkl>Total a cobrar</span><input class='es-in' name='total' inputmode='numeric' value='${(cotiza(2, 0).precio || '')}' data-auto='1'></label>
          <label><span class='es-lb'>N° instructores</span><input class='es-in' type='number' name='nInstructores' min='1' value='${cotiza(2, 0).ins}' inputmode='numeric' data-auto='1'></label></div>
        <p class='es-edp es-dif' data-insdif hidden></p><p class='es-dif' data-bnn hidden></p>
        <label data-pkm><span class='es-lb'>¿Cómo paga?</span><select class='es-in' name='medio'>${MEDIOS.filter(m => m[0] !== 'Mercado Pago').map(([v, t]) => `<option value='${v}'${v === 'Por pagar' ? ' selected' : ''}>${v === 'Por pagar' ? 'Aún no paga' : 'Ya pagó con ' + t}</option>`).join('')}<option value='Link de pago' data-link>Aún no paga: mandarle link de pago</option></select></label>
        <label class='es-chk' data-pka><input type='checkbox' name='avisar'>Si ya pagó, mandarle el comprobante por correo</label></div>
      <label><span class='es-lb'>Nota interna</span><textarea class='es-in' name='comentario' rows='2' placeholder='Solo la ve el equipo'></textarea></label>
      <p class='es-nota' style='margin-top:14px'>El total y los instructores salen de la tabla de precios; puedes cambiarlos. Se pueden anotar clases que ya pasaron.</p>
      </div><div class='es-pgf'><p class='es-err vivo'></p><button class='es-big' data-manual-go>Crear clase</button></div></div>`;
  }
  // Pack en Nueva clase: si el cliente tiene pack, se usa (la clase va en $0); si no, se puede vender uno ahora (esta es su 1ª clase)
  function zonaPack(pg, c) {
    const z = pg.querySelector('[data-pkz]'); if (!z) return;
    const k = PK(), tiene = packDe(c), inp = pg.querySelector('[name=pack]'), tot = pg.querySelector('[name=total]');
    pg._cli = c; pg._mas = pg._mas || [];
    const precioDe = p => cotiza(Math.max(1, Math.min(8, Math.floor(+p || 1))), 0).precio || 0;
    // precio del pack: cada clase a su precio según personas (las no agendadas, como la 1ª), menos el descuento
    const precioMix = per => { let t = precioDe(per) * (k.clases - pg._mas.length); pg._mas.forEach(x => { t += precioDe(x.personas || per); }); return Math.round(t * (100 - k.descuento) / 100 / 100) * 100; };
    // Agendar más clases del pack de una vez (Isidora 27-11)
    const pintarMas = (usa, vende) => {
      let m = pg.querySelector('[data-pkmas]'); if (!m) { m = document.createElement('div'); m.dataset.pkmas = 1; z.after(m); }
      const tope = (vende ? k.clases : usa ? tiene.quedan : 0) - 1;
      if (tope <= 0) { m.innerHTML = ''; m.className = ''; pg._mas = []; return; }
      if (pg._mas.length > tope) pg._mas.length = tope;
      const per = pg.querySelector('[name=personas]').value, hs = horasMano();
      m.className = 'es-pkmas';
      m.innerHTML = `<b>Más clases del pack</b><small>Opcional: agenda aquí las otras clases (te ${tope === 1 ? 'queda 1' : 'quedan ' + tope}). Las que no agendes, se agendan después.</small>`
        + (pg._mas.length ? `<div class='es-pkf cab'><span>Día</span><span>Hora</span><span>Personas</span><span></span></div>` : '')
        + pg._mas.map((x, i) => `<div class='es-pkf'><input class='es-in' type='date' data-pf='${i}' value='${x.fecha}'><select class='es-in' data-ph='${i}'>${hs.map(h => `<option${h === x.hora ? ' selected' : ''}>${h}</option>`).join('')}</select><select class='es-in' data-pp='${i}'>${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<option value='${n}'${n === +x.personas ? ' selected' : ''}>${n}</option>`).join('')}</select><button type='button' data-px='${i}' aria-label='Quitar'>×</button></div>`).join('')
        + (pg._mas.length < tope ? `<button type='button' class='es-pkadd' data-pkadd>+ Agregar otra clase del pack</button>` : '');
      const otra = () => { const ult = pg._mas.length ? pg._mas[pg._mas.length - 1] : { fecha: pg.querySelector('[name=fecha]').value, hora: pg.querySelector('[name=hora]').value }; return { fecha: ult.fecha ? sumar(ult.fecha, 7) : E.hoy, hora: ult.hora || E.horarios[0], personas: Math.min(8, +per || 1) }; };
      const cambio = () => { if (vende && tot.dataset.auto) tot.value = precioMix(pg.querySelector('[name=personas]').value); };
      const add = m.querySelector('[data-pkadd]'); if (add) add.onclick = () => { pg._mas.push(otra()); pintarMas(usa, vende); cambio(); };
      m.querySelectorAll('[data-px]').forEach(b => b.onclick = () => { pg._mas.splice(+b.dataset.px, 1); pintarMas(usa, vende); cambio(); });
      m.querySelectorAll('[data-pf]').forEach(i => i.onchange = () => { pg._mas[+i.dataset.pf].fecha = i.value; });
      m.querySelectorAll('[data-ph]').forEach(i => i.onchange = () => { pg._mas[+i.dataset.ph].hora = i.value; });
      m.querySelectorAll('[data-pp]').forEach(i => i.onchange = () => { pg._mas[+i.dataset.pp].personas = +i.value; cambio(); });
    };
    pg._precioMix = precioMix;
    z.innerHTML = tiene
      ? `<label class='es-pkz'><span class='es-rx'><b>${esGift(tiene) ? 'Usar su gift card' : 'Usar su pack'}</b><small>${esc(packTxt(tiene))} · vence el ${esc(fcorta(tiene.vence))}${tiene.medio === 'Por pagar' ? (esGift(tiene) ? ' · la gift card no está pagada' : ' · el pack no está pagado') : ''}</small></span><span class='es-sw'><input type='checkbox' data-pku='${esc(tiene.id)}' checked><span class='es-tg'></span></span></label>`
      : `<label class='es-pkz'><span class='es-rx'><b>Vender pack de ${k.clases} clases</b><small>${k.descuento}% de descuento · se usa en ${k.meses === 1 ? '1 mes' : k.meses + ' meses'} · esta es su 1ª clase</small></span><span class='es-sw'><input type='checkbox' data-pkn><span class='es-tg'></span></span></label>`;
    const aplicar = () => {
      const n0 = z.querySelector('[data-pkn]'), grande = +pg.querySelector('[name=personas]').value > 8; // pack hasta 8 personas (Isidora 4-12; antes 1 a 3)
      if (n0) { n0.closest('.es-pkz').style.display = grande ? 'none' : ''; if (grande) n0.checked = false; }
      const u = z.querySelector('[data-pku]'), n = z.querySelector('[data-pkn]'), usa = u && u.checked, vende = n && n.checked;
      inp.value = usa ? u.dataset.pku : vende ? 'nuevo' : '';
      pg.querySelector('[data-pkh]').style.display = usa ? 'none' : '';
      pg.querySelector('[data-pkm]').style.display = usa ? 'none' : '';
      pg.querySelector('[data-pka]').style.display = usa ? 'none' : '';
      pg.querySelector('[data-pkl]').textContent = vende ? 'Precio del pack (' + k.clases + ' clases)' : 'Total a cobrar';
      const lk = pg.querySelector('[data-link]'); if (lk) { lk.disabled = vende; if (vende && pg.querySelector('[name=medio]').value === 'Link de pago') pg.querySelector('[name=medio]').value = 'Por pagar'; }
      const per = pg.querySelector('[name=personas]').value, pm = pg.querySelector('[name=menores]').value;
      pintarMas(usa, vende);
      tot.value = vende ? precioMix(per) : (cotiza(per, pm).precio || ''); tot.dataset.auto = '1';
      pintarBono(usa || vende);
    };
    // Bono a favor (Isidora 19-12): si el cliente tiene uno, aparece ya marcado y se descuenta del total (no junto con un pack)
    const bono = bonoDe(c), bz = pg.querySelector('[data-bnz]'), bin = pg.querySelector('[name=bono]'), bnn = pg.querySelector('[data-bnn]');
    const pintarBono = conPack => {
      if (!bono || conPack) { bz.innerHTML = ''; bz.dataset.id = ''; bin.value = ''; bnn.hidden = true; pg.querySelector('[data-pkm]').style.display = conPack && z.querySelector('[data-pku]') && z.querySelector('[data-pku]').checked ? 'none' : ''; return; }
      if (bz.dataset.id !== bono.id) { bz.dataset.id = bono.id;
        bz.innerHTML = `<label class='es-pkz'><span class='es-rx'><b>Usar su bono a favor</b><small>${esc(bonoTxt(bono))}</small></span><span class='es-sw'><input type='checkbox' data-bnu checked><span class='es-tg'></span></span></label>`;
        bz.querySelector('[data-bnu]').onchange = () => pintarBono(false); }
      const on = bz.querySelector('[data-bnu]').checked, total = +String(tot.value).replace(/\D/g, '') || 0, usa = Math.min(bono.quedan, total), falta = total - usa;
      bin.value = on ? bono.id : '';
      bnn.hidden = !on;
      bnn.innerHTML = !on ? '' : falta > 0 ? `Se descuentan <b>${clp(usa)}</b> de su bono. Queda por cobrar <b>${clp(falta)}</b>: abajo eliges cómo lo paga.` : `La clase queda pagada con su bono (se usan ${clp(usa)}${bono.quedan - usa > 0 ? '; le quedan ' + clp(bono.quedan - usa) + ' a favor' : ''}).`;
      pg.querySelector('[data-pkm]').style.display = on && falta <= 0 ? 'none' : '';
      pg.querySelector('[data-pka]').style.display = on && falta <= 0 ? 'none' : '';
    };
    if (!tot._bn) { tot._bn = 1; const otra = () => setTimeout(() => { if (pg._pintarBono) pg._pintarBono(); }); // el total cambia solo con personas y niños
      tot.addEventListener('input', otra); ['personas', 'menores'].forEach(n => { const i = pg.querySelector(`[name=${n}]`); if (i) i.addEventListener('input', otra); }); }
    pg._pintarBono = () => { const u = z.querySelector('[data-pku]'), n = z.querySelector('[data-pkn]'); pintarBono((u && u.checked) || (n && n.checked)); };
    z.querySelectorAll('input').forEach(i => i.onchange = aplicar);
    if (!pg._pkPer) { pg._pkPer = 1; pg.querySelector('[name=personas]').addEventListener('input', () => { const n = z.querySelector('[data-pkn]'); if (n && (+pg.querySelector('[name=personas]').value > 8) !== (n.closest('.es-pkz').style.display === 'none')) aplicar(); }); }
    aplicar();
  }
  // hoja para buscar o crear el cliente (sin volver a pintar la página)
  function hojaCliente(pg, crear) {
    const fuera = () => w.remove();
    const w = document.createElement('div'); w.className = 'es-hf';
    const elegir = c => { pg.querySelector('[name=nombre]').value = c.nombre; pg.querySelector('[name=telefono]').value = c.telefono || ''; pg.querySelector('[name=correo]').value = c.correo || '';
      const b = pg.querySelector('[data-cli]'); b.classList.remove('vacio'); b.innerHTML = `${avatar(c.nombre)}<span class='es-rx'><b>${esc(c.nombre)}</b>${c.telefono || c.correo ? `<small>${esc(c.telefono || c.correo)}</small>` : ''}</span><span class='es-rc'>›</span>`; fuera(); zonaPack(pg, c); };
    const lista = q => (E.clientes || []).filter(c => !q || (c.nombre + ' ' + c.telefono + ' ' + c.correo).toLowerCase().includes(q)).slice(0, 60)
      .map((c, k) => `<button class='es-row' data-k='${(E.clientes || []).indexOf(c)}'>${avatar(c.nombre)}<span class='es-rx'><b>${esc(c.nombre)}</b>${c.telefono ? `<small>${esc(c.telefono)}</small>` : ''}</span></button>`).join('') || `<p class='es-nota'>No hay nadie con ese nombre. Créalo con el botón de arriba.</p>`;
    const buscar = () => {
      w.innerHTML = `<div class='es-hj'><div class='es-hjh'><b>Buscar cliente</b><button data-hx aria-label='Cerrar'>${ICO_S.x}</button></div><div class='es-hjb'>
        <div class='es-srch' style='margin:4px 0 4px'>${ICO_S.buscar}<input data-hq type='search' placeholder='Nombre, teléfono o correo…' autocomplete='off'></div>
        <button class='es-crear' data-hn><i>+</i>Crear cliente nuevo</button><p class='es-gt' style='margin-top:6px'>RECIENTES</p><div data-hl>${lista('')}</div></div></div>`;
      const q = w.querySelector('[data-hq]'), l = w.querySelector('[data-hl]');
      q.oninput = () => { const v = q.value.trim().toLowerCase(); w.querySelector('.es-gt').textContent = v ? 'RESULTADOS' : 'RECIENTES'; l.innerHTML = lista(v); };
      w.querySelector('[data-hn]').onclick = () => nuevo(q.value.trim());
      setTimeout(() => q.focus(), 50);
    };
    const nuevo = pre => {
      const p = /^[+\d\s()-]{6,}$/.test(pre) ? ['', pre] : [pre, ''];
      w.innerHTML = `<div class='es-hj'><div class='es-hjh'><b>Nuevo cliente</b><button data-hx aria-label='Cerrar'>${ICO_S.x}</button></div><div class='es-hjb'>
        <label><span class='es-lb'>Nombre y apellido</span><input class='es-in' data-nn value='${esc(p[0])}' placeholder='Ingresa nombre' autocomplete='off'></label>
        <label><span class='es-lb'>Teléfono</span><input class='es-in' data-nt type='tel' value='${esc(p[1])}' placeholder='Ej: +56 9 1234 5678'></label>
        <label><span class='es-lb'>Correo electrónico <small>(opcional)</small></span><input class='es-in' data-nc type='email' placeholder='Ej: nombre@mail.com'></label>
        <p class='es-err' data-ne></p></div><div class='es-hjf'><button class='es-big' data-nok>Crear cliente</button></div></div>`;
      w.querySelector('[data-nok]').onclick = () => { const nn = w.querySelector('[data-nn]').value.trim().replace(/\s+/g, ' ');
        if (nn.length < 2) { w.querySelector('[data-ne]').textContent = 'Escribe el nombre.'; return; }
        elegir({ nombre: nn.replace(/(^|\s)\S/g, x => x.toUpperCase()), telefono: w.querySelector('[data-nt]').value.trim(), correo: w.querySelector('[data-nc]').value.trim() }); };
      setTimeout(() => w.querySelector('[data-nn]').focus(), 50);
    };
    w.onclick = e => { if (e.target === w || e.target.closest('[data-hx]')) return fuera(); const b = e.target.closest('[data-k]'); if (b) elegir(E.clientes[+b.dataset.k]); };
    if (crear) nuevo(''); else buscar();
    document.body.appendChild(w);
    return elegir;
  }

  // Atajos por día: Todo / Mañana (antes de las 13:00) / Tarde / No
  const basesDia = d => E.horarios.filter(x => d === 0 || x >= '09:00');
  const PRESETS = { todo: d => basesDia(d), manana: d => basesDia(d).filter(x => x < '13:00'), tarde: d => basesDia(d).filter(x => x >= '13:00'), no: () => [] };
  const igual = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  function preBtns(key, actuales, attr, dia, sirve) {
    const P = k => sirve ? PRESETS[k](dia).filter(sirve) : PRESETS[k](dia), act = sirve ? actuales.filter(sirve) : actuales;
    return `<div class='es-pre'>${[['todo', 'Todo'], ['manana', 'Mañana'], ['tarde', 'Tarde'], ['no', 'No']].map(([k, t]) => `<button ${attr}='${key}' data-p='${k}' class='${igual(act, P(k)) ? 'on' : ''}'>${t}</button>`).join('')}</div>`;
  }
  // Guardado al instante: se cambia en pantalla y se manda en orden por detrás
  let cola = Promise.resolve();
  function enviar(body) {
    cola = cola.then(() => post(Object.assign({ ligero: 1 }, body))).catch(x => { msg = 'No se guardó: ' + x.message; accion({ accion: 'escuela' }); });
  }

  // "Estoy disponible" (Isidora 31-12): el instructor elige un día y las horas en que puede venir aunque no le toque.
  // La web le da clases esas horas como a los de turno. Lo que tiene clase no se puede quitar; la academia y sus otros compromisos igual mandan.
  let actDia = '', actSel = null;
  function estoyDisponible(inst) {
    if (!actDia || actDia < E.hoy) actDia = E.hoy;
    const ya = activ(inst, actDia), sel = actSel || ya.slice(), gris = `class='es-s pas' style='background:#F3F1EC;border-color:#e3e0da;color:#6b6a67'`;
    let h = `<div class='pn-card'><h3>Estoy disponible</h3><p class='pn-sub'>Elige el día, toca las horas en que puedes venir y guarda. Tiene prioridad quien está de turno.</p>
      <div class='es-f'><label>Día<input type='date' id='es-ad' min='${E.hoy}' value='${actDia}'></label></div><div class='es-slots' style='margin:8px 0'>`;
    E.horarios.filter(x => x >= '08:00').forEach(x => {
      const r = reservaEn(inst, actDia, x), oc = otraCosa(inst, actDia, x);
      if (r) h += `<span class='es-s res'>${x}<small>clase</small></span>`;
      else if (oc) h += `<span ${gris}>${x}<small>${esc(oc.replace('Academia Anual · ', 'Anual '))}</small></span>`;
      else if (!ya.includes(x) && deTurno(inst, actDia, x)) h += `<span ${gris}>${x}<small>ya te toca</small></span>`;
      else h += `<button class='es-s${sel.includes(x) ? '' : ' apag'}' data-act='${x}'>${x}${sel.includes(x) ? '<small>disponible</small>' : ''}</button>`;
    });
    const cambio = !!actSel && actSel.slice().sort().join() !== ya.slice().sort().join();
    h += `</div><div class='es-acc'><button class='es-btn' data-actgo${cambio ? '' : ' disabled style="opacity:.45"'}>Guardar</button></div><p class='es-err vivo'></p>`;
    const mias = Object.keys(E.activados || {}).filter(f => f >= E.hoy && activ(inst, f).length).sort();
    if (mias.length) h += `<p class='es-nota' style='margin-top:10px'><b>Ya activado</b></p>` + mias.map(f => `<div class='es-cd'><div class='es-cdh'><span>${esc(fcorta(f))} · ${esc(activ(inst, f).join(', '))}</span><button data-actver='${f}'>Cambiar</button></div></div>`).join('');
    return h + `</div>`;
  }
  function calendario(admin) {
    const activos = E.instructores.filter(i => i.activo).map(i => i.nombre);
    const inst = admin ? (activos.includes(calIns) ? calIns : (calIns = activos[0] || '')) : E.yo;
    if (!calDesde || calDesde < E.hoy) calDesde = E.hoy;
    let h = '';
    if (admin) h += `<div class='es-chips' style='display:flex;flex-wrap:wrap;gap:6px 16px'>${activos.map(n => `<button class='es-chip${inst === n ? ' on' : ''}' data-ci='${esc(n)}'>${esc(n)}</button>`).join('')}</div>`;
    if (!inst) return h + `<div class='pn-card'><p class='pn-empty'>Agrega instructores en Ajustes.</p></div>`;
    if (!admin) h += estoyDisponible(inst);
    h += `<div class='es-2c'><div class='pn-card'><h3>${admin ? 'Calendario de ' + esc(inst) : 'Mi calendario'}</h3><p class='pn-sub'>Elige rápido Todo, Mañana, Tarde o No, o toca una hora para cambiarla sola. Se guarda al instante. Las clases reservadas salen en azul.</p>
      <div class='es-ley'><span><i style='background:#effaf3;border:1.5px solid #bfe0cc'></i>Disponible</span><span><i style='background:#fff;border:1.5px solid #ddd'></i>No disponible</span><span><i style='background:#0f6e74'></i>Clase reservada</span><span><i style='background:#F3F1EC;border:1.5px solid #e3e0da'></i>Academia Anual u otra cosa</span></div>
      <div class='es-wk'><button data-wk='-7'${calDesde <= E.hoy ? ' disabled style="opacity:.3"' : ''}>‹ Antes</button><b style='font-size:1.35rem'>${fcorta(calDesde)} – ${fcorta(sumar(calDesde, 6))}</b><button data-wk='7'>Después ›</button></div><div class='es-cal'>`;
    for (let k = 0; k < 7; k++) {
      const f = sumar(calDesde, k), diaEx = E.excepciones.find(e => e.instructor === inst && e.fecha === f && e.hora === '');
      const libres = E.horarios.filter(x => dispo(inst, f, x)).length;
      const tieneEx = E.excepciones.some(e => e.instructor === inst && e.fecha === f);
      h += `<div class='es-cd'><div class='es-cdh'><span>${esc(fcorta(f))}${tieneEx ? ` <button data-pf='${f}' data-p='semana'>volver a semana tipo</button>` : ''}</span>${preBtns(f, E.horarios.filter(x => dispo(inst, f, x)), 'data-pf', dsem(f))}</div><div class='es-slots'>`;
      E.horarios.filter(x => dsem(f) === 0 || x >= '09:00' || dispo(inst, f, x) || reservaEn(inst, f, x)).forEach(x => {
        const r = reservaEn(inst, f, x), ok = dispo(inst, f, x);
        if (r) h += r.hora === x ? `<span class='es-s res'>${x}<small>${esc(r.nombre.split(' ')[0])} · ${r.personas}p</small></span>` : `<span class='es-s res' style='opacity:.55'>${x}<small>sigue clase ${esc(r.hora)}</small></span>`;
        else if (otraCosa(inst, f, x)) h += `<span class='es-s pas' style='background:#F3F1EC;border-color:#e3e0da;color:#6b6a67'>${x}<small>${esc(otraCosa(inst, f, x).replace('Academia Anual · ', 'Anual '))}</small></span>`;
        else h += `<button class='es-s${ok ? '' : ' no'}' data-sf='${f}' data-sh='${x}' data-ok='${ok ? 1 : 0}'>${x}</button>`;
      });
      h += `</div></div>`;
    }
    h += `</div></div>`;
    // Semana tipo
    h += `<div class='pn-card'><h3>Semana tipo${admin ? ' de ' + esc(inst) : ''}</h3><p class='pn-sub'>Las horas que ${admin ? 'puede' : 'puedes'} trabajar cada semana. Lo de arriba cambia solo un día puntual.</p>`;
    h += `<div class='es-ley' style='margin-bottom:8px'><span><i style='background:#F3F1EC;border:1.5px solid #e3e0da'></i>Academia Anual, Adultos u otro compromiso: no se reservan particulares</span></div>`;
    [1, 2, 3, 4, 5, 6, 0].forEach(d => {
      const s = E.semana.find(s => s.instructor === inst && s.dia === d), horas = s ? s.horas : [], libre = x => !fijoSemana(inst, d, x);
      h += `<div class='es-cd'><div class='es-cdh'><span>${DIAS[d]}</span>${preBtns(d, horas, 'data-pd', d, libre)}</div><div class='es-slots'>${E.horarios.filter(x => d === 0 || x >= '09:00' || horas.includes(x)).map(x => {
        const oc = fijoSemana(inst, d, x);
        return oc ? `<span class='es-s pas' style='background:#F3F1EC;border-color:#e3e0da;color:#6b6a67'>${x}<small>${esc(oc.replace('Academia Anual · ', 'Anual ').replace('Academia de Adultos', 'Adultos'))}</small></span>`
          : `<button class='es-s${horas.includes(x) ? '' : ' no'}' data-sd='${d}' data-sh='${x}'>${x}</button>`; }).join('')}</div></div>`;
    });
    h += `</div>`;
    // Vacaciones
    const vs = vacDe(inst), fv = f => { const [y, m, d] = f.split('-'); return DIAS[dsem(f)].slice(0, 3) + ' ' + (+d) + '/' + (+m); };
    h += `<div class='pn-card'><h3>Vacaciones${admin ? ' de ' + esc(inst) : ''}</h3><p class='pn-sub'>Si ${admin ? 'va' : 'vas'} a salir de vacaciones o ${admin ? 'sabe' : 'sabes'} que ciertos días no ${admin ? 'va' : 'vas'} a estar, anótalo aquí. Esos días no ${admin ? 'le' : 'te'} llegan clases.</p>
      ${vs.map(v => `<div class='es-cd'><div class='es-cdh'><span>${v.desde === v.hasta ? 'El ' + fv(v.desde) : 'Del ' + fv(v.desde) + ' al ' + fv(v.hasta)}</span><button data-vdel='${v.desde}|${v.hasta}'>Quitar</button></div></div>`).join('') || `<p class='es-nota'>No hay vacaciones anotadas.</p>`}
      <div class='es-f'><label>Desde<input type='date' id='es-vd' min='${E.hoy}'></label><label>Hasta<input type='date' id='es-vh' min='${E.hoy}'></label></div>
      <div class='es-acc'><button class='es-btn' data-vadd>Anotar vacaciones</button></div><p class='es-err vivo'></p></div>`;
    return h + `</div>`;
  }

  // ---------- calendario del mes (celular: debajo de la agenda del día; computador: en el menú de la izquierda): tocar un día lo abre ----------
  function mesCal(mias) {
    const ym = mesVer || diaVer.slice(0, 7), [y, m] = ym.split('-').map(Number), uno = ym + '-01';
    const ini = sumar(uno, -((dsem(uno) + 6) % 7)), cuenta = {};
    mias.forEach(r => { cuenta[r.fecha] = (cuenta[r.fecha] || 0) + 1; });
    const anios = []; for (let a = Number(E.hoy.slice(0, 4)) - 1; a <= Number(E.hoy.slice(0, 4)) + 1; a++) anios.push(a);
    if (!anios.includes(y)) anios.push(y);
    let h = `<div class='es-mes'><div class='es-mesh'><button data-mesm='-1' aria-label='Mes anterior'>‹</button><span class='es-mest'>
      <label class='es-messel'><select data-mess='m' aria-label='Mes'>${MESES.map((t, i) => `<option value='${i + 1}'${i + 1 === m ? ' selected' : ''}>${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></label>
      <label class='es-messel'><select data-mess='y' aria-label='Año'>${anios.map(a => `<option${a === y ? ' selected' : ''}>${a}</option>`).join('')}</select></label></span>
      <button data-mesm='1' aria-label='Mes siguiente'>›</button></div><div class='es-mesg'>${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => `<span>${d}</span>`).join('')}`;
    for (let k = 0; k < 42; k++) {
      const f = sumar(ini, k), n = cuenta[f] || 0;
      if (k === 35 && f.slice(0, 7) !== ym) break;
      h += `<button class='es-md${f.slice(0, 7) !== ym ? ' fuera' : ''}${f === diaVer ? ' sel' : ''}${f === E.hoy ? ' hoy' : ''}' data-mesd='${f}' aria-label='${esc(flarga(f))}${n ? ', ' + n + (n === 1 ? ' clase' : ' clases') : ''}'><b>${Number(f.slice(8))}</b><i>${'<s></s>'.repeat(Math.min(n, 3))}</i></button>`;
    }
    return h + `</div></div>`;
  }
  // ---------- vista del día: una columna por instructor (como AgendaPro) ----------
  const D_INI = 8 * 60 + 30, D_FIN = 20 * 60, D_ROW = window.innerWidth >= 1000 ? 34 : 26; // cada 30 min (más alto en el computador)
  /** ¿Quién está en la escuela? (solo hoy). Prendido = la web deja reservar con él hasta poco antes. */
  function enEscuelaCard(admin) {
    const ee = E.enEscuela || {}, quien = E.instructores.filter(i => i.activo && (admin || i.nombre === E.yo)).map(i => i.nombre);
    if (!quien.length) return '';
    const m = +ESC().minHoras, antes = m === 0.5 ? '30 minutos' : m + (m === 1 ? ' hora' : ' horas');
    return `<div class='pn-card es-ee'><h3 style='margin:0 0 2px'>${admin ? '¿Quién está en la escuela?' : '¿Estás en la escuela?'}</h3>
      <p class='pn-sub' style='margin:0 0 10px'>Prendido: la web deja reservar ${admin ? 'con ese instructor' : 'contigo'} hasta ${antes} antes, solo hoy. Si ${admin ? 'ya tiene' : 'ya tienes'} una clase pagada, la hora justo después se abre sola hasta ${+ESC().minPegada || 2} horas antes.</p>
      ${quien.map(n => { const on = !!ee[n], va = ee[n] || ESC().seVa; return `<div style='display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:6px 0'>
        <label class='es-sw' style='color:var(--ink);min-width:150px'><input type='checkbox' data-ee='${esc(n)}'${on ? ' checked' : ''}><span class='es-tg'></span><b>${esc(admin ? n : 'Estoy en la escuela')}</b></label>
        <label style='display:flex;align-items:center;gap:6px;font-size:1.3rem;opacity:${on ? 1 : .55}'>se va a las <select data-eev='${esc(n)}' ${on ? `data-ee='${esc(n)}'` : ''} style='font-size:1.3rem;padding:4px 6px;border-radius:8px'>${SEVA.map(x => `<option${va === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>`; }).join('')}</div>`;
  }
  // Clases que esperan pago y clases de los próximos 7 días a las que les falta ficha (las mismas que cuentan los cuadros de arriba)
  function pendientes(admin) {
    const mias = E.reservas.filter(r => r.estado !== 'cancelada' && (admin || va(r, E.yo)));
    return { espera: mias.filter(r => r.fecha >= E.hoy && estadoDe(r).c === 'pend'), sinFicha: mias.filter(r => r.fecha >= E.hoy && r.fecha <= sumar(E.hoy, 7) && r.estado !== 'pendiente' && !r.fichasPapel && (r.fichas || []).length < r.personas) };
  }
  /** Abre esas clases: si es una sola, la clase misma; si son varias, Reservas con solo esas. */
  function verSolo(t, l) {
    msg = ''; manualOn = false; pila = [];
    if (l.length === 1) { solo = null; vista = { t: 'clase', ref: l[0].ref }; }
    else { solo = l.length ? { t, refs: l.map(r => r.ref) } : null; vista = null; sub = 'reservas'; verPasadas = false; filtroIns = ''; }
    if (pane) pintar(); window.scrollTo({ top: 0 });
  }
  function diaVista(admin) {
    if (!diaVer || diaAuto) { diaVer = diaInicio(); diaAuto = true; }
    const f = diaVer, activos = E.instructores.filter(i => i.activo).map(i => i.nombre).filter(n => admin || n === E.yo);
    const top = m => (m - D_INI) / 30 * D_ROW, alto = min => min / 30 * D_ROW;
    const mias = E.reservas.filter(r => r.estado !== 'cancelada' && (admin || va(r, E.yo)));
    const hoyN = mias.filter(r => r.fecha === E.hoy), prox = hoyN.filter(r => r.hora >= new Date().toTimeString().slice(0, 5))[0];
    const { espera, sinFicha } = pendientes(admin);
    let h = `<div class='es-res'>
      <button class='es-rt' data-dv='hoy'><i>${ICO_S.cal}</i><b>${hoyN.length}</b><span>${hoyN.length === 1 ? 'clase hoy' : 'clases hoy'}</span>${prox ? `<small>Próxima ${esc(prox.hora)} · ${esc(prox.nombre.split(' ')[0])}</small>` : ''}</button>
      ${admin ? `<button class='es-rt${espera.length ? ' pend' : ''}' data-irl='pago'><i>${ICO_S.pago}</i><b>${espera.length}</b><span>esperando pago</span></button>` : ''}
      <button class='es-rt${sinFicha.length ? ' pend' : ''}' data-irl='ficha'><i>${ICO_S.ficha}</i><b>${sinFicha.length}</b><span>${sinFicha.length === 1 ? 'clase sin fichas' : 'clases sin fichas'}</span><small>próximos 7 días</small></button></div>`;
    if (f === E.hoy) h += enEscuelaCard(admin);
    h += `<div class='es-wk' style='margin:6px 0 10px'><button data-dv='-1' aria-label='Día anterior'>‹</button><b style='font-size:1.45rem'>${f === E.hoy ? 'Hoy · ' : f === sumar(E.hoy, 1) ? 'Mañana · ' : ''}${esc(flarga(f))}</b><button data-dv='1' aria-label='Día siguiente'>›</button></div>`;
    if (f !== E.hoy) h += `<p style='text-align:center;margin:-4px 0 10px'><button class='pn-link' data-dv='hoy'>Volver a hoy</button></p>`;
    h += `<div class='es-dia-wrap'><div class='es-dia' style='grid-template-columns:44px repeat(${activos.length}, minmax(80px, 1fr))'>`;
    // cabecera
    h += `<div></div>` + activos.map(n => {
      const nRes = E.reservas.filter(r => r.fecha === f && va(r, n)).length;
      const libre = E.horarios.some(x => dispo(n, f, x) && !otraCosa(n, f, x) && !reservaEn(n, f, x));
      return `<div class='es-dh'><span class='es-av'>${esc(n.slice(0, 2).toUpperCase())}</span><b>${esc(n)}</b><small>${nRes ? nRes + ' clase' + (nRes === 1 ? '' : 's') : ''}${nRes && libre ? ' · ' : ''}${libre ? (activ(n, f).length ? `<i style="color:#2f7a4d;font-style:normal">se activó ${esc(rangoH(activ(n, f)))}</i>` : soloLlamado(n, f) ? '<i style="color:#a46a00;font-style:normal">al llamado</i>' : emergenciaV(n, f) ? '<i style="color:#a46a00;font-style:normal">solo emergencia</i>' : '<i style="color:#2f7a4d;font-style:normal">disponible</i>') : nRes ? '' : 'no disponible'}${libre && soloNinosV(n) && semanaVerano(n, f) ? ' · solo niños' : ''}</small></div>`; }).join('');
    // columna de horas
    let horas = `<div class='es-dcol es-dhoras' style='height:${top(D_FIN)}px'>`;
    for (let m = Math.ceil(D_INI / 60) * 60; m < D_FIN; m += 60) horas += `<span style='top:${top(m)}px'>${deMin(m)}</span>`;
    h += horas + `</div>`;
    activos.forEach(n => {
      // tramos disponibles = bloques de la web que marcó como disponible
      const cubre = []; E.horarios.forEach(x => { if (dispo(n, f, x)) cubre.push([aMin(x), aMin(x) + E.duracion]); });
      let col = `<div class='es-dcol' style='height:${top(D_FIN)}px'>`;
      for (let m = D_INI; m < D_FIN; m += 30) {
        const ok = cubre.some(([a, b]) => m >= a && m < b);
        col += `<button class='es-dc${ok ? '' : ' no'}' style='top:${top(m)}px;height:${D_ROW}px' ${admin ? `data-dn='${esc(n)}' data-dh='${deMin(m)}'` : 'disabled'} aria-label='${esc(n)} ${deMin(m)}'></button>`;
      }
      (E.ocupaciones || []).filter(o => leToca(o, n) && caeEl(o, f, dsem(f))).forEach(o => {
        const a = Math.max(D_INI, aMin(o.desde)), b = Math.min(D_FIN, aMin(o.hasta)); if (b <= a) return;
        col += `<div class='es-db otra' style='top:${top(a)}px;height:${alto(b - a) - 2}px'><b>${esc(o.motivo || 'Ocupado')}</b><small>${esc(o.desde)} - ${esc(o.hasta)}</small></div>`;
      });
      E.reservas.filter(r => r.fecha === f && va(r, n)).forEach(r => {
        const a = aMin(r.hora);
        col += `<button class='es-db${r.estado === 'pendiente' ? ' pend' : ''}' data-dr='${esc(r.ref)}' style='top:${top(a)}px;height:${alto(r.duracion || E.duracion) - 2}px'>${dbIcos(r)}<em class='es-dbh'>${esc(r.hora)}<span class='es-dbf'>–${esc(fin(r.hora, r.duracion))}</span></em><b>${esc(r.nombre)}</b><small>${r.personas} pers.${r.nivel === 'intermedio' ? ' · Interm.' : ''}${r.menores ? ' · ' + r.menores + ' niños' : ''}${r.estado === 'pendiente' ? ' · esperando pago' : ''}${r.instructores.includes(n) ? '' : ' · ayudante'}</small>${(r.importante || []).length ? `<small class='es-dbi'>⚠️ ${r.importante.map(x => esc(x.items.map(i => i.t).join(', '))).join(' · ')}</small>` : ''}</button>`;
      });
      if (f === E.hoy) { const ahora = new Date(), m = ahora.getHours() * 60 + ahora.getMinutes(); if (m > D_INI && m < D_FIN) col += `<div class='es-ahora' style='top:${top(m)}px'></div>`; }
      h += col + `</div>`;
    });
    h += `</div></div>`;
    h += `<div class='es-ley' style='margin-top:10px'><span><i style='background:#0f6e74'></i>Clase</span><span><i style='background:#fff;border:1.5px solid #ddd'></i>Disponible</span><span><i style='background:#ECEAE6'></i>No disponible</span><span><i style='background:#F3F1EC;border:1.5px dashed #c9c5bd'></i>Academia Anual u otra cosa</span></div>`;
    if (admin) h += `<p class='pn-note'>Toca un espacio libre para anotar una clase a mano con ese instructor y esa hora. Toca una clase para verla en Reservas.</p>`;
    return h + mesCal(mias);
  }

  // ---------- pago semanal (lunes a domingo; Isidora transfiere los domingos) ----------
  let PS = null, psLunes = '', psCargando = false, psAbierto = '';
  async function cargarPagos(extra) {
    psCargando = true; if (!extra) pintar();
    try { PS = await post(Object.assign({ accion: 'pagos-semana', lunes: psLunes }, extra || {})); psLunes = PS.lunes; }
    catch (x) { PS = { error: x.message }; }
    psCargando = false; pintar();
  }
  function pagosVista(admin) {
    if (!PS && !psCargando) { setTimeout(() => cargarPagos(), 0); return `<div class='pn-card'><p class='pn-empty'>Cargando…</p></div>`; }
    if (psCargando && !PS) return `<div class='pn-card'><p class='pn-empty'>Cargando…</p></div>`;
    if (PS.error) return `<div class='pn-card'><p class='es-err'>${esc(PS.error)}</p><button class='es-btn' data-psr>Intentar de nuevo</button></div>`;
    const esEsta = PS.hoy >= PS.lunes && PS.hoy <= PS.domingo;
    let h = `<div class='es-wk' style='margin:6px 0 10px'><button data-psw='-7'>‹ Antes</button><b style='font-size:1.35rem'>${esEsta ? 'Esta semana · ' : ''}${esc(fcorta(PS.lunes))} – ${esc(fcorta(PS.domingo))}</b><button data-psw='7'>Después ›</button></div>`;
    if (admin) {
      const pend = PS.instructores.reduce((t, x) => t + (x.porPagar != null ? x.porPagar : x.pagado ? 0 : x.total), 0);
      h += `<div class='pn-stats'><div class='pn-stat pn-stat--main' style='background:#0f6e74'><small>Total a transferir el domingo</small><b>${clp(PS.total)}</b><em>${pend && pend !== PS.total ? 'falta pagar ' + clp(pend) : pend ? 'clases particulares de la semana' : PS.total ? 'todo pagado ✓' : 'sin clases esta semana'}</em></div></div>`;
    }
    if (!PS.instructores.length) return h + `<div class='pn-card'><p class='pn-empty'>No hay clases pagadas esta semana.</p></div>`;
    const resumen = x => x.pagado ? `<span style="color:#2f7a4d">✓ todo pagado</span>` : x.pagadoMonto ? `pagado ${clp(x.pagadoMonto)} · <span style="color:#b5662b">falta ${clp(x.porPagar)}</span>` : x.total ? 'por pagar' : '';
    h += `<div class='es-grp'>` + PS.instructores.map(x => `<button class='es-row' data-psa='${esc(x.instructor)}'>${avatar(x.instructor)}<span class='es-rx'><b>${esc(x.instructor)}</b><small>${x.clases.length} clase${x.clases.length === 1 ? '' : 's'} · ${resumen(x)}</small></span><b class='es-monto${x.pagado ? ' ok' : ''}'>${clp(x.total)}</b><span class='es-rc' style='transform:rotate(${psAbierto === x.instructor ? 90 : 0}deg)'>›</span></button>
        ${psAbierto === x.instructor ? `<div class='es-psd'>${x.clases.map(c => `<div class='es-psl'><span>${esc(fcorta(c.fecha))} · ${esc(c.hora)}<small>${esc(c.cliente)} · ${c.personas} persona${c.personas === 1 ? '' : 's'}${c.menores ? ' (' + c.menores + ' niño' + (c.menores === 1 ? '' : 's') + ')' : ''}</small></span><b>${clp(c.monto)}</b>${admin
            ? (c.pagada ? `<button class='es-psc ok' data-psc='${esc(c.ref)}' data-psi='${esc(x.instructor)}' data-pv='0'>✓ Pagada</button>` : `<button class='es-psc' data-psc='${esc(c.ref)}' data-psi='${esc(x.instructor)}' data-pv='1'>Pagar</button>`)
            : (c.pagada ? `<em class='es-psc ok'>✓ Pagada</em>` : `<em class='es-psc'>Por pagar</em>`)}</div>`).join('')}
          ${admin ? (x.porPagarHoy ? `<button class='es-big' data-psp='${esc(x.instructor)}' data-pv='1'>Pagar lo hecho hasta hoy · ${clp(x.porPagarHoy)}</button>` : '')
            + (x.pagadoMonto ? `<button class='es-no' data-psp='${esc(x.instructor)}' data-pv='0'>Desmarcar todo</button>` : '') : ''}</div>` : ''}`).join('') + `</div>`;
    return h + `<p class='pn-note'>${admin ? 'Cuenta las clases pagadas de lunes a domingo. Cada instructor gana según su tarifa (en Ajustes) y el tamaño de su grupo.' : 'Tus clases de lunes a domingo y lo que te toca por cada una. Storm te transfiere el domingo.'}</p>`;
  }

  function ajustes() {
    const a = E.ajustes;
    const TABS = [['instructores', 'Instructores'], ['precios', 'Precios'], ['reglas', 'Reglas para reservar'], ['bloqueos', 'Horas bloqueadas'], ['admins', 'Accesos y avisos'], ['resenas', 'Reseñas']];
    if (!ajTab) {
      const it = (k, ic, c, t, d) => fila(ic, t, d, { tag: 'button', at: `data-ajt='${k}'`, ic: c });
      return `<div class='es-ajw'>` + grupo('Equipo', [
          it('instructores', ICO_S.gente, 'pend', 'Instructores', 'Quiénes dan clases, correos y pagos'),
          fila(ICO_S.cal, 'Disponibilidad', 'Qué horas puede trabajar cada instructor', { tag: 'button', at: "data-sub='calendario'", ic: 'ok' }),
          it('admins', ICO_S.llave, 'lila', 'Accesos y avisos', 'Administradores, recepción y notificaciones')])
        + grupo('Clases', [
          it('precios', '$', 'ok', 'Precios', 'Lo que paga el cliente y recibe el instructor'),
          it('reglas', ICO_S.regla, '', 'Horarios y reglas para reservar', 'Horas de clase y hasta cuándo se reserva'),
          it('bloqueos', ICO_S.candado, 'gris', 'Horas bloqueadas', 'Academia Anual y compromisos fijos'),
          it('resenas', '★', 'pend', 'Reseñas', (() => { const l = (E.resenas || []).filter(r => r.estrellas); return l.length ? l.length + ' respuestas · promedio ' + (l.reduce((t, r) => t + r.estrellas, 0) / l.length).toFixed(1).replace('.', ',') + ' ★' : 'Correo después de cada clase'; })())])
        + grupo('Reserva online', [fila(ICO_S.link, 'Link para reservar', esc(E.link.replace('https://', '')), { tag: 'button', at: 'data-copiar', fin: `<span class='es-btn sec' style='flex:none'>Copiar</span>` })]) + `</div>`;
    }
    let h = `<div class='es-ajw'><button class='es-volver' data-ajt=''>${ICO_S.atras.replace('<svg', "<svg width='20' height='20'")}Ajustes</button><h2 class='es-ajh'>${(TABS.find(t => t[0] === ajTab) || [, ''])[1]}</h2>`;
    const nota = t => `<p class='es-nota'>${t}</p>`;
    if (ajTab === 'instructores') {
      h += `<p class='es-intro'>Quiénes dan clases particulares. Con su correo entran a Agenda Storm y ven sus clases. Si apagas a alguien, no recibe clases nuevas.</p>`;
      h += E.instructores.map(i => `<div class='pn-card es-ic'><div class='es-ich'><b>${esc(i.nombre)}</b><label class='es-sw'><input type='checkbox' data-ia='${esc(i.nombre)}'${i.activo ? ' checked' : ''}><span class='es-tg'></span>${i.activo ? 'Activo' : 'Inactivo'}</label></div>
        <div class='es-f'><label>Correo<input data-ic='${esc(i.nombre)}' type='email' placeholder='correo@gmail.com' value='${esc(i.correo || '')}'></label><label>RUT (sale en la ficha)<input data-ir='${esc(i.nombre)}' value='${esc(i.rut || '')}'></label></div>
        <details class='es-det'${Object.keys(i.tarifas || {}).length ? ' open' : ''}><summary>Pago distinto a la tabla general</summary><p class='es-nota'>Llena solo si a ${esc(i.nombre)} le pagas otro monto. Vacío = lo de la pestaña Precios.</p>
          <div class='es-tar'>${['1', '2', '3', '4', 'grupo'].map(k => `<label>${k === 'grupo' ? 'Grupo grande' : k + (k === '1' ? ' persona' : ' personas')}<input data-it='${esc(i.nombre)}' data-k='${k}' inputmode='numeric' placeholder='${esc(String((a.pagos || {})[k] || ''))}' value='${esc(String((i.tarifas || {})[k] || ''))}'></label>`).join('')}</div></details></div>`).join('');
      h += `<div class='pn-card'><h3>Agregar instructor</h3><div class='es-f'><label>Nombre<input id='es-nn' placeholder='Nombre'></label><label>Correo<input id='es-nc' type='email' placeholder='correo@gmail.com'></label></div></div>
        <div class='es-acc'><button class='es-btn' data-aj='instructores'>Guardar cambios</button></div><p class='es-err vivo'></p>`;
    }
    if (ajTab === 'precios') {
      h += `<div class='pn-card'><h3>Precio por clase</h3><p class='pn-sub'>Lo que paga el cliente (lo ve en la página para reservar) y lo que recibe cada instructor por esa clase.</p>
        <table class='es-tab'><tr><th>Personas</th><th>Cliente paga</th><th>Instructor recibe</th></tr>${[1, 2, 3, 4].map(n => `<tr><td><b>${n}</b></td><td><input data-pr='${n}' value='${a.precios[n] || ''}' inputmode='numeric'></td><td><input data-pa='${n}' value='${a.pagos[n] || ''}' inputmode='numeric'></td></tr>`).join('')}
        <tr><td><b>5 a 8</b></td><td><input data-pp value='${a.porPersona || 25000}' inputmode='numeric'><small>por persona</small></td><td><small>2 instructores, cada uno según su grupo</small></td></tr>
        <tr><td colspan='2'>Grupo grande o empresa</td><td><input data-pa='grupo' value='${a.pagos.grupo || ''}' inputmode='numeric'></td></tr></table>
        ${nota('Máximo 4 alumnos por instructor (Armada). De 5 a 8 se cobra por persona y la app pone 2 instructores (5 = 3+2, 8 = 4+4); cada uno recibe lo de su grupo. Si por los niños hace falta un instructor más, se suma el precio por persona por cada uno. Con niños menores de 8: máximo 2 por instructor (3 niños solos pueden ir con 1) y se reparten entre todos los instructores.')}
        <h3 style='margin-top:18px'>Clase Intermedio</h3><p class='pn-sub'>Solo con ${esc(IN().instructores.join(' y '))}, máximo ${IN().max} personas. Cada instructor recibe este monto por clase.</p>
        <table class='es-tab'><tr><th>Personas</th><th>Cliente paga</th><th>Instructor recibe</th></tr>${Array.from({ length: IN().max }, (_, k) => k + 1).map(n => `<tr><td><b>${n}</b></td><td><input data-ipr='${n}' value='${IN().precios[n] || ''}' inputmode='numeric'></td><td><input data-ipa='${n}' value='${IN().pagos[n] || ''}' inputmode='numeric'></td></tr>`).join('')}</table>
        <h3 style='margin-top:18px'>Pack de clases</h3><p class='pn-sub'>Se vende desde la página del cliente o al anotar una clase. El instructor recibe lo mismo de siempre por cada clase.</p>
        <div class='es-f'><label>Clases del pack<input data-pk='clases' inputmode='numeric' value='${PK().clases}'></label><label>Descuento (%)<input data-pk='descuento' inputmode='numeric' value='${PK().descuento}'></label><label>Se usa en… (meses)<input data-pk='meses' inputmode='numeric' value='${PK().meses}'></label></div>
        ${nota('Con 1 persona el pack queda en ' + clp(precioPack(1)) + ' (' + PK().clases + ' clases de ' + clp(a.precios[1]) + ' menos ' + PK().descuento + '%).')}
        <div class='es-acc'><button class='es-btn' data-aj='precios'>Guardar precios</button></div><p class='es-err vivo'></p></div>`;
    }
    if (ajTab === 'reglas') {
      h += `<div class='pn-card'><h3>Cuándo se puede reservar</h3>
        <div class='es-f'><label>Se cierran las reservas a las… (del día anterior)<input id='es-noche' value='${esc(a.cierreNoche)}'></label>
        <label>Se puede reservar con hasta… días de anticipación<input id='es-dias' type='number' min='1' value='${a.diasAdelante}'></label>
        <label class='w'>Horas en que parten las clases (separadas por coma)<input id='es-hor' value='${esc(a.horarios.join(', '))}'></label>
        <label class='w'>Lugar (sale en el comprobante)<input id='es-lugar' value='${esc(a.lugar)}'></label></div>
        <div class='es-op'><b>Temporada alta</b><p>En estas fechas siempre hay alguien en la escuela: las clases que parten antes de las ${esc(MD().manana || '11:00')} se reservan hasta las ${esc(a.cierreNoche)} del día anterior (no se agendan en la noche para la mañana siguiente). Desde las ${esc(MD().manana || '11:00')}, hasta ${a.minHoras} horas antes.</p>
          <label class='es-sw' style='color:var(--ink);margin-top:10px'><input type='checkbox' id='es-mdt'${MD().desde ? ' checked' : ''}><span class='es-tg'></span>Temporada alta</label>
          <div class='es-f es-mdt'${MD().desde ? '' : " style='display:none'"}><label>Desde<input type='date' id='es-mdd' value='${esc(MD().desde || E.hoy)}'></label><label>Hasta<input type='date' id='es-mdh' value='${esc(MD().hasta || '')}'></label></div></div>
        <div class='es-op'><b>Instructor en la escuela</b><p>Cuando un instructor está en la escuela, se prende en la Agenda (Hoy). Mientras esté prendido, la web deja reservar con él hasta… (la hora justo después de una clase pagada se abre sola, hasta ${+ESC().minPegada || 2} horas antes).</p>
          <div class='es-f'><label>Reservar hasta<select id='es-escmin'>${[[0.5, '30 minutos'], [1, '1 hora'], [2, '2 horas']].map(([v, t]) => `<option value='${v}'${+ESC().minHoras === v ? ' selected' : ''}>${t} antes</option>`).join('')}</select></label>
          <label>Normalmente se va a las<select id='es-escva'>${SEVA.map(x => `<option${ESC().seVa === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div></div>
        <details class='es-det'><summary>Opciones avanzadas</summary>
          <div class='es-op'><b>Clases seguidas</b><p>¿Cuántas clases puede hacer un instructor una tras otra sin descanso?</p>
            <select id='es-seg'>${[1, 2, 3, 4].map(n => `<option value='${n}'${+(a.maxSeguidas || 2) === n ? ' selected' : ''}>${n === 1 ? '1 clase (siempre con descanso)' : n + ' clases seguidas'}</option>`).join('')}</select></div>
          <div class='es-op'><b>Reservar el mismo día</b><p>Hoy todas las clases se reservan hasta las ${esc(a.cierreNoche)} del día anterior. En verano puedes dejar que las de la tarde se reserven el mismo día.</p>
            <label class='es-sw' style='color:var(--ink)'><input type='checkbox' id='es-mismo'${a.horaTarde && a.horaTarde < '23:00' ? ' checked' : ''}><span class='es-tg'></span>Permitir reservar el mismo día</label>
            <div class='es-f es-mismo'${a.horaTarde && a.horaTarde < '23:00' ? '' : " style='display:none'"}>
              <label>Las clases desde las…<select id='es-tarde'>${['12:00', '13:00', '13:30', '15:00', '16:30'].map(x => `<option${a.horaTarde === x || (a.horaTarde >= '23:00' && x === '13:00') ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
              <label>…se pueden reservar hasta<select id='es-min'>${[1, 2, 3, 4, 6].map(n => `<option value='${n}'${+a.minHoras === n ? ' selected' : ''}>${n} hora${n === 1 ? '' : 's'} antes</option>`).join('')}</select></label></div></div>
        </details>
        <div class='es-acc'><button class='es-btn' data-aj='reglas'>Guardar</button></div><p class='es-err vivo'></p></div>
        <div class='pn-card es-como'><h3>Así funciona hoy</h3><ul>
          <li>${MD().dias.length ? diasTxt(MD().dias) + ' se reserva hasta ' + a.minHoras + ' horas antes. Los otros días, hasta' : 'Las clases se reservan hasta'} las ${esc(a.cierreNoche)} del día anterior.</li>
          ${MD().desde ? `<li>Temporada alta (${fechaCorta(MD().desde)} al ${fechaCorta(MD().hasta)}): las clases que parten antes de las ${esc(MD().manana || '11:00')} se reservan hasta las ${esc(a.cierreNoche)} del día anterior; desde las ${esc(MD().manana || '11:00')}, hasta ${a.minHoras} horas antes.</li>` : ''}
          <li>Si un instructor está prendido como "en la escuela", con él se reserva hasta ${+ESC().minHoras === 0.5 ? '30 minutos' : ESC().minHoras + (+ESC().minHoras === 1 ? ' hora' : ' horas')} antes.</li>
          <li>Si un instructor ya tiene una clase pagada ese día, la hora justo después se puede reservar con él hasta ${+ESC().minPegada || 2} horas antes (sin prender nada; en el agua no sabe que tendrá otra clase).</li>
          <li>En el Verano, sábados y domingos también hay clase a las 8:00, solo para 2 personas o más.</li>
          <li>La app reparte parejo: cada clase va al instructor que tiene menos clases ese día, así le toca una a cada uno antes de que alguien tenga dos. Entre iguales, al que la puede hacer seguida.</li>
          <li>Clases de 3 o más personas: primero Emerson y Francisco. De 1 o 2 personas: primero Cristopher.</li>
          <li>Más de ${a.maxSeguidas || 2} clases seguidas solo si no queda otro instructor libre.</li>
          <li>En enero y febrero (lunes, martes, jueves y viernes de 9:00 a 12:00) la web deja 1 solo instructor por la Academia de Verano, y las clases de la mañana parten 9:30, 11:00 y 12:30. A mano puedes anotar más.</li></ul></div>`;
    }
    if (ajTab === 'bloqueos') {
      const sy = E.anualSync;
      h += `<p class='es-intro'>En estas horas la app no le da clases particulares a ese instructor.</p>
        <div class='pn-card'><div class='es-cdh'><h3 style='margin:0'>Academia Anual</h3><button class='es-btn sec' data-sync>Actualizar ahora</button></div>
        ${nota('Se lee sola del calendario Storm cada hora. Las clases canceladas no bloquean. ' + (sy && sy.cuando ? 'Última vez: ' + esc(sy.cuando) + ' · ' + sy.clases + ' clases.' : 'Todavía no se ha leído.'))}</div>
        <div class='pn-card'><h3>Otros compromisos fijos</h3>
        ${(E.ocupaciones || []).filter(o => o.origen === 'fijo').map(o => `<div class='es-cd'><div class='es-cdh'><span>${esc(o.instructor === '*' ? 'Todos' : o.instructor)} · ${DIAS[o.dia]} ${esc(o.desde)} a ${esc(o.hasta)}</span><button data-fdel='${o.id}'>Quitar</button></div><p style='margin:2px 0 0;font-size:1.25rem;opacity:.7'>${esc(o.motivo)} · cada semana</p></div>`).join('') || nota('No hay ninguno.')}
        <p class='pn-sub' style='margin-top:14px'>Agregar uno (se repite cada semana):</p>
        <div class='es-f'>
          <label>Instructor<select id='es-fi'>${E.instructores.map(i => `<option>${esc(i.nombre)}</option>`).join('')}<option value='*'>Todos</option></select></label>
          <label>Día<select id='es-fd'>${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value='${d}'>${DIAS[d]}</option>`).join('')}</select></label>
          <label>Desde<input id='es-fdes' placeholder='09:00'></label><label>Hasta<input id='es-fhas' placeholder='11:00'></label>
          <label class='w'>Qué es<input id='es-fmot' placeholder='Taller municipal'></label></div>
        <div class='es-acc'><button class='es-btn' data-fadd>Agregar</button></div><p class='es-err vivo'></p></div>`;
    }
    if (ajTab === 'admins') {
      h += `<div class='pn-card'><h3>Administradores</h3><p class='pn-sub'>Ven todo: valores, pagos y estos ajustes. Los instructores no.</p>
        <div class='es-f'><label class='w'>Correos (separados por coma)<input id='es-adm' value='${esc((a.admins || []).join(', '))}'></label></div>
        <h3 style='margin-top:20px'>Recepción</h3><p class='pn-sub'>Solo ven la agenda y las clases particulares: pueden anotar, editar, marcar pagos y fichas. No ven ajustes, pagos a instructores, academias ni plata.</p>
        <div class='es-f'><label class='w'>Correos (separados por coma)<input id='es-rec' placeholder='recepcion@gmail.com' value='${esc((a.recepcion || []).join(', '))}'></label></div>
        <div class='es-acc'><button class='es-btn' data-aj='admins'>Guardar</button></div><p class='es-err vivo'></p></div>
        <div class='pn-card'><h3>Notificaciones</h3><p class='pn-sub'>Llegan al celular cuando alguien reserva y el día antes a las 19:00. Prueba que te lleguen a ti:</p>
        <div class='es-acc'><button class='es-btn sec' data-pp>Mandarme una notificación de prueba</button></div><p class='pn-sub' data-ppr></p></div>`;
    }
    if (ajTab === 'resenas') {
      const R = E.resenas || [], resp = R.filter(r => r.estrellas), st = n => `<span style='color:#F2B300;letter-spacing:1px'>${'★'.repeat(n)}</span><span style='color:#ddd;letter-spacing:1px'>${'★'.repeat(5 - n)}</span>`;
      h += `<p class='es-intro'>2 horas después de su clase, cada cliente recibe un correo para poner estrellas (una sola vez por persona). Con 4 o 5 lo invitamos a Google; con 1 a 3 te escribe a ti.</p>`;
      h += `<div class='pn-card'><h3>Link de reseñas de Google</h3><p class='pn-sub'>En Google, busca Storm con la cuenta de Storm y toca "Pedir reseñas". Pega ese link aquí. Sin link no se manda ningún correo.</p>
        <div class='es-f'><label class='w'>Link<input id='es-glink' placeholder='https://g.page/r/…/review' value='${esc(E.linkResena || '')}'></label></div>
        <div class='es-acc'><button class='es-btn' data-aj='resenas'>Guardar</button><button class='es-btn sec' data-rp>Mandarme un correo de prueba</button></div><p class='es-err vivo'></p></div>`;
      h += resp.length ? `<div class='pn-card'><h3>${resp.length} respuestas · promedio ${(resp.reduce((t, r) => t + r.estrellas, 0) / resp.length).toFixed(1).replace('.', ',')} ★</h3><p class='pn-sub'>${R.length} correos enviados.</p></div>` : '';
      h += R.length ? R.map(r => `<div class='pn-card'><div style='display:flex;justify-content:space-between;gap:10px;align-items:baseline'><b>${esc(r.nombre)}</b><span style='font-size:1.25rem;color:#8a8986'>${esc(r.fecha.split('-').reverse().slice(0, 2).join('-'))}</span></div>
        <p style='margin:4px 0 0;font-size:1.8rem'>${r.estrellas ? st(r.estrellas) : `<span style='font-size:1.3rem;color:#8a8986'>Aún no responde</span>`}</p>${r.comentario ? `<p style='margin:6px 0 0;font-size:1.45rem;line-height:1.45'>${esc(r.comentario)}</p>${r.publicar ? `<p style='margin:4px 0 0;font-size:1.2rem;color:#2f7a4d'>Se puede mostrar en la web</p>` : ''}` : ''}</div>`).join('')
        : `<div class='pn-card'><p class='pn-empty'>Todavía no hay reseñas.</p></div>`;
    }
    return h + `</div>`;
  }

  // El calendario del mes: en el computador va en el menú de la izquierda (hueco .sp-cal del Panel), en el celular debajo de la agenda
  // (en el computador está siempre, en todas las pestañas; tocar un día abre Clases › Agenda en ese día)
  function ponerMes() {
    const hueco = document.querySelector('.sp-cal');
    if (!hueco || !E) return;
    if (!matchMedia('(min-width:1000px)').matches) { hueco.innerHTML = ''; return; }
    const m = pane.querySelector('.es-mes'); if (m) m.remove();
    if (!diaVer || diaAuto) { diaVer = diaInicio(); diaAuto = true; }
    const admin = E.rol === 'admin' || E.rol === 'recepcion';
    hueco.innerHTML = mesCal(E.reservas.filter(r => r.estado !== 'cancelada' && (admin || va(r, E.yo))));
  }
  function bindMes() {
    const $$ = s => document.querySelectorAll('.es-mes ' + s);
    $$('[data-mesd]').forEach(b => b.onclick = () => { diaVer = b.dataset.mesd; diaAuto = false; mesVer = ''; sub = 'dia'; vista = null; pila = []; manualOn = false; msg = '';
      const area = pane.closest('.sp-area'), ir = area && area.hidden && document.querySelector('.sp-nav [data-area="particulares"]');
      if (ir) ir.click(); pintar(); if (!b.closest('.sp-cal')) { const w = pane.querySelector('.es-wk'); if (w) w.scrollIntoView({ block: 'start' }); } });
    $$('[data-mesm]').forEach(b => b.onclick = () => { const [y, m] = (mesVer || diaVer.slice(0, 7)).split('-').map(Number); mesVer = new Date(Date.UTC(y, m - 1 + Number(b.dataset.mesm), 1)).toISOString().slice(0, 7); pintar(); });
    $$('[data-mess]').forEach(s => s.onchange = () => { const [y, m] = (mesVer || diaVer.slice(0, 7)).split('-').map(Number), ny = s.dataset.mess === 'y' ? +s.value : y, nm = s.dataset.mess === 'm' ? +s.value : m; mesVer = ny + '-' + String(nm).padStart(2, '0'); pintar(); });
  }
  function bind(admin) {
    const $$ = s => pane.querySelectorAll(s), $ = s => pane.querySelector(s);
    $$('[data-fi]').forEach(b => b.onclick = () => { filtroIns = b.dataset.fi; pintar(); });
    $$('[data-pasadas]').forEach(b => b.onclick = () => { verPasadas = !verPasadas; pintar(); });
    $$('[data-lnx]').forEach(b => b.onclick = () => { linkNuevo = null; pintar(); });
    $$('[data-lf]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.lf); const t = b.querySelector('.es-rx b') || b; t.textContent = '¡Copiado!'; } catch (_) { prompt('Copia el link:', b.dataset.lf); } });
    $$('[data-copiar]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(E.link); (b.querySelector('.es-btn') || b).textContent = '¡Copiado!'; } catch (_) { prompt('Copia el link:', E.link); } });
    $$('[data-pgx]').forEach(b => b.onclick = () => { if (manualOn) manualOn = false; else if (abierta) { abierta = ''; modo = ''; } else vista = pila.pop() || null; msg = ''; pintar(); });
    const abrir = v => { if (vista) pila.push(vista); vista = v; abierta = ''; modo = ''; packVender = false; msg = ''; pintar(); const b = pane.querySelector('.es-pgb'); if (b) b.scrollTop = 0; };
    $$('[data-ver]').forEach(c => c.onclick = e => { if (e.target.closest('a') || (e.target.closest('button') && e.target.closest('button') !== c)) return; abrir({ t: 'clase', ref: c.dataset.ver }); });
    $$('[data-cliv]').forEach(b => b.onclick = () => abrir({ t: 'cliente', nombre: b.dataset.cliv }));
    $$('[data-cobro]').forEach(b => b.onclick = () => { cobroLink = null; abrir({ t: 'cobro', nombre: b.dataset.cobro, tel: b.dataset.tel }); });
    const cbf = $('[data-cbf]');
    if (cbf) {
      const elegidas = () => [...pane.querySelectorAll('[data-cbk]')].filter(i => i.checked);
      const suma = () => { const l = elegidas(), t = l.reduce((s, i) => s + (+i.dataset.m || 0), 0); cbf.querySelector('[data-cbn]').textContent = l.length ? (l.length === 1 ? '1 clase' : l.length + ' clases') : 'Elige al menos una'; cbf.querySelector('[data-cbtot]').textContent = clp(t); cbf.querySelectorAll('button').forEach(x => x.disabled = !l.length); };
      pane.querySelectorAll('[data-cbk]').forEach(i => i.onchange = suma); suma();
      const er = cbf.querySelector('.es-err');
      cbf.querySelector('[data-cbl]').onclick = async e => {
        const b = e.currentTarget, refs = elegidas().map(i => i.dataset.cbk), rs = refs.map(x => E.reservas.find(r => r.ref === x)).filter(Boolean);
        b.disabled = true; b.textContent = 'Creando link…'; er.textContent = '';
        try {
          const d = await post({ accion: 'link', op: 'crear', clases: refs, nombre: vista.nombre, telefono: vista.tel || (rs[0] || {}).telefono || '' });
          cobroLink = { nombre: vista.nombre, telefono: d.nuevo.telefono || vista.tel || '', total: d.nuevo.total, link: d.nuevo.link, n: refs.length, refs, dias: rs.map(r => fcorta(r.fecha).toLowerCase()).join(', ') };
          pintar(); const pb = pane.querySelector('.es-pgb'); if (pb) pb.scrollTop = 0;
        } catch (x) { er.textContent = x.message; b.disabled = false; b.textContent = 'Link de pago'; }
      };
      cbf.querySelectorAll('[data-cbm]').forEach(b => b.onclick = () => { const n = elegidas().length, quien = vista.nombre.split(' ')[0];
        accion({ accion: 'cobrar-clases', refs: elegidas().map(i => i.dataset.cbk), medio: b.dataset.cbm }, b).then(ok => { if (ok) { cobroLink = null; vista = pila.pop() || null; msg = quien + ': ' + (n === 1 ? '1 clase pagada' : n + ' clases pagadas') + ' con ' + b.dataset.t + '.'; pintar(); } }); });
    }
    const cq = $('[data-cq]'); if (cq) cq.oninput = () => { const v = cq.value.trim().toLowerCase(); $$('[data-cliv]').forEach(b => b.style.display = !v || b.dataset.q.includes(v) ? '' : 'none'); };
    $$('[data-agendar]').forEach(b => b.onclick = () => { const c = (E.clientes || []).find(x => x.nombre === b.dataset.agendar); manualPre = { cliente: c }; manualOn = true; pintar(); });
    const pgN = $('[data-nf]'); if (pgN) pgN.querySelector('[data-cli]').onclick = () => hojaCliente(pgN);
    $$('[data-nueva]').forEach(b => b.onclick = () => { if (sub === 'dia' && diaVer && diaVer !== E.hoy) manualPre = { fecha: diaVer }; manualOn = true; msg = ''; pintar(); });
    const fondo = $('[data-fondo]'); if (fondo) fondo.onclick = e => { if (e.target === fondo) { manualOn = false; pintar(); } };
    $$('[data-salir]').forEach(b => b.onclick = () => { const o = document.getElementById('pn-out'); if (o) o.click(); });
    $$('[data-abre]').forEach(b => b.onclick = () => { abierta = b.dataset.abre; modo = b.dataset.modo; msg = ''; sel = (E.reservas.find(r => r.ref === abierta) || {}).instructores.slice(); forz = []; armado = ''; sumarIns = false; pintar(); const ed = pane.querySelector('.es-ed'); if (ed) { const g = ed.previousElementSibling || ed; g.scrollIntoView({ block: 'start', behavior: 'smooth' }); } });
    $$('[data-cerrar]').forEach(b => b.onclick = () => { abierta = ''; modo = ''; pintar(); });
    // Ayudante: tocar a alguien del equipo escribe su nombre; Quitar lo saca de la clase
    $$('[data-ays]').forEach(b => b.onclick = () => { const i = pane.querySelector('[name=ayNombre]');
      if (!b.classList.contains('on') && !segundoToque(b)) return; i.value = b.dataset.ays; $$('[data-ays]').forEach(x => x.classList.toggle('on', x === b)); pintaOc(); });
    { const i = pane.querySelector('[name=ayNombre]'); if (i) i.oninput = () => $$('[data-ays]').forEach(x => x.classList.toggle('on', x.dataset.ays === i.value.trim())); }
    $$('[data-ayq]').forEach(b => b.onclick = () => { const r = E.reservas.find(x => x.ref === abierta), n = b.dataset.ayq; accion({ accion: 'ayudante', ref: abierta, nombre: n, quitar: true }, b).then(ok => { if (ok) { msg = n + ' ya no está de ayudante en la clase de ' + (r ? r.nombre : '') + '.'; pintar(); } }); });
    $$('[data-sumarins]').forEach(b => b.onclick = () => { sumarIns = true; pintar(); });
    $$('[data-sel]').forEach(b => b.onclick = () => {
      // Cambiar instructor: el nuevo reemplaza al anterior (la clase sigue con la misma cantidad de instructores).
      // Solo con "Sumar otro instructor" se agregan más.
      const v = b.dataset.sel, r = E.reservas.find(x => x.ref === abierta), n = Math.max(1, (r && r.instructores.length) || 1);
      if (!sel.includes(v) && b.classList.contains('es-oc') && armado !== v) { armado = v; pintar(); return; }
      armado = '';
      if (sel.includes(v)) { sel = sel.filter(x => x !== v); forz = forz.filter(x => x !== v); }
      else { sel.push(v); if (b.classList.contains('es-oc')) forz.push(v); const mx = sumarIns && r ? tope(r.personas, r.menores || 0).max : n; while (sel.length > mx) sel.shift(); }
      pintar();
    });
    const go = $('[data-go]');
    if (go) go.onclick = () => {
      const r = E.reservas.find(x => x.ref === abierta);
      if (go.dataset.go === 'ins') accion({ accion: 'editar', ref: abierta, instructores: sel, forzar: forz.filter(x => sel.includes(x)) }, go).then(ok => { if (ok) { msg = 'Listo: ' + r.nombre + ' ahora tiene clase con ' + sel.join(' y ') + '.'; pintar(); } });
      if (go.dataset.go === 'mover') { const f = $('#es-mf').value, hh = $('#es-mh').value; accion({ accion: 'editar', ref: abierta, fecha: f, hora: hh }, go).then(ok => { if (ok) { msg = 'Listo: clase de ' + r.nombre + ' movida al ' + flarga(f) + ' a las ' + hh + '. Avísale por WhatsApp.'; pintar(); } }); }
      if (go.dataset.go === 'datos') {
        const b = go.closest('.es-datos'), v = { accion: 'datos', ref: abierta };
        b.querySelectorAll('[name]').forEach(i => { if (i.name === 'pagoInstructor') { if (i.value.trim() !== i.dataset.orig) v.pagoInstructor = i.value.trim(); } else v[i.name] = i.value.trim(); });
        accion(v, go).then(ok => { if (ok) { msg = 'Listo: clase de ' + v.nombre + ' actualizada.'; pintar(); } });
      }
      if (go.dataset.go === 'ayud') {
        const b = go.closest('.es-ayud'), n = b.querySelector('[name=ayNombre]').value.trim(), pg = b.querySelector('[name=ayPago]');
        if (n.length < 2) { go.previousElementSibling.textContent = 'Toca a alguien o escribe el nombre del ayudante.'; return; }
        const fz = [...b.querySelectorAll('[data-ays].on.es-oc')].map(x => x.dataset.ays).filter(x => x === n);
        accion({ accion: 'ayudante', ref: abierta, nombre: n, forzar: fz, ...(pg ? { pago: pg.value.trim() } : {}) }, go).then(ok => { if (ok) { msg = 'Listo: ' + n + ' quedó de ayudante en la clase de ' + r.nombre + '.'; pintar(); } });
      }
      if (go.dataset.go === 'cancelar') { const cb = go.closest('.es-ed').querySelector('[data-cbono]'), bono = !!(cb && cb.checked);
        accion({ accion: 'cancelar', ref: abierta, bono }, go).then(ok => { if (ok) { msg = 'Clase de ' + r.nombre + ' cancelada.' + (E.bono ? ' Le quedó un bono a favor de ' + clp(E.bono.monto) + ' para clases, rentas o tienda.' : ''); pintar(); } }); }
    };
    $$('[data-saldo]').forEach(b => b.onclick = () => { const r = E.reservas.find(x => x.ref === b.dataset.saldo); accion({ accion: 'saldo', ref: b.dataset.saldo, i: +b.dataset.i, medio: b.dataset.m }, b).then(ok => { if (ok) { msg = (r ? r.nombre + ': ' : '') + 'diferencia pagada con ' + b.textContent + '.'; pintar(); } }); });
    // Editar: al cambiar personas o niños, el total sube o baja según la tabla (mantiene descuentos) y avisa la diferencia por cobrar
    $$('.es-datos').forEach(f => {
      const r = E.reservas.find(x => x.ref === abierta); if (!r || esGift(r.pack)) return; // pack (Isidora 7-12): si suman personas, se cobra la diferencia aparte
      const tot = f.querySelector("[name='total']"), dif = f.querySelector('.es-dif'), per = f.querySelector("[name='personas']"), men = f.querySelector("[name='menores']");
      const pagada = r.estado === 'pagada' && r.medio !== 'Por pagar';
      let escrito = false;
      const sl = r.saldos || [], pagado = (r.total || 0) - sl.filter(x => !x.medio || x.medio === 'favor').reduce((t, x) => t + (x.monto || 0), 0);
      const avisar = () => { const d = (+String(tot.value).replace(/[^0-9]/g, '') || 0) - pagado; dif.hidden = !(pagada && d !== 0);
        dif.innerHTML = d > 0 ? `Ya pagó ${clp(pagado)}. La diferencia de <b>${clp(d)}</b> queda por cobrar aparte: después tocas cómo la pagó.` : `Ya pagó ${clp(pagado)}. Le quedan <b>${clp(-d)}</b> como bono a favor para clases, rentas o tienda (no se cobra nada).`; };
      const recalc = () => { if (escrito) return; const d = cotiza(per.value, men.value).precio - cotiza(r.personas, r.menores || 0).precio; tot.value = Math.max(0, (r.total || 0) + d); avisar(); };
      tot.addEventListener('input', () => { escrito = true; avisar(); });
      per.addEventListener('input', recalc); men.addEventListener('input', recalc);
    });
    $$('[data-pago]').forEach(b => b.onclick = () => { const r = E.reservas.find(x => x.ref === b.dataset.pago); accion({ accion: 'datos', ref: b.dataset.pago, medio: b.dataset.m, pagada: true }, b).then(ok => { if (ok) { msg = (r ? r.nombre + ': ' : '') + 'pagada con ' + b.textContent + '.'; pintar(); } }); });
    $$('[data-pkv]').forEach(b => b.onclick = () => { packVender = true; pintar(); const f = pane.querySelector('.es-pkv'); if (f) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
    $$('[data-pkno]').forEach(b => b.onclick = () => { packVender = false; pintar(); });
    $$('[data-gcv]').forEach(b => b.onclick = () => { giftVender = true; pintar(); const f = pane.querySelector('.es-gcv'); if (f) { f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.querySelector('[name=nombre]').focus(); } });
    $$('[data-gcno]').forEach(b => b.onclick = () => { giftVender = false; pintar(); });
    $$('[data-bned]').forEach(b => b.onclick = () => { bonoEditar = b.dataset.bned; pintar(); });
    $$('[data-bnvence]').forEach(b => b.onclick = () => { const v = b.parentNode.querySelector('[data-bnfecha]').value; accion({ accion: 'bono', id: b.dataset.bnvence, vence: v }, b).then(ok => { if (ok) { bonoEditar = ''; msg = 'Listo: el bono vale hasta el ' + fcorta(v) + '.'; pintar(); } }); });
    $$('[data-bnanular]').forEach(b => b.onclick = () => { if (b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.querySelector('b').textContent = '¿Seguro? Toca de nuevo para anular'; return; } accion({ accion: 'bono', id: b.dataset.bnanular, anular: 1 }, b).then(ok => { if (ok) { msg = 'Bono anulado.'; pintar(); } }); });
    const gcv = $('.es-gcv'); if (gcv) { const g = n => gcv.querySelector(`[name=${n}]`), nom = g('nombre'), per = g('personas'), tot = g('total');
      nom.oninput = () => { const c = (E.clientes || []).find(x => x.nombre.toLowerCase() === nom.value.trim().toLowerCase()); if (c && !g('telefono').value) g('telefono').value = c.telefono || ''; };
      tot.oninput = () => { delete tot.dataset.auto; };
      per.onchange = () => { if (tot.dataset.auto) tot.value = Number(((E.ajustes || {}).precios || {})[per.value]) || ''; }; }
    $$('[data-gcgo]').forEach(b => b.onclick = () => { const f = b.closest('.es-gcv'), v = { accion: 'pack', vender: 1, gift: 1 }; f.querySelectorAll('[name]').forEach(i => v[i.name] = i.value.trim());
      accion(v, b).then(ok => { if (ok) { giftVender = false; const k = (E.packs || []).find(x => x.id === E.gift); msg = 'Gift card ' + (E.gift || '') + ' lista. Compártela con el botón de abajo.'; if (k) abrir({ t: 'cliente', nombre: k.nombre }); else pintar(); } }); });
    // Gift card digital: vista previa, compartir (WhatsApp, correo…) o descargar la imagen
    $$('[data-gcimg]').forEach(im => gcImagen(im.dataset.gcimg).then(u => { if (u) { im.src = u; im.hidden = false; } }).catch(() => {}));
    $$('[data-gcshare]').forEach(b => b.onclick = () => gcCompartir(b.dataset.gcshare, false, b));
    $$('[data-gcdl]').forEach(b => b.onclick = () => gcCompartir(b.dataset.gcdl, true, b));
    $$('[data-pked]').forEach(b => b.onclick = () => { packEditar = b.dataset.pked; pintar(); const f = pane.querySelector('.es-pked'); if (f) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
    $$('[data-pkedno]').forEach(b => b.onclick = () => { packEditar = ''; pintar(); });
    $$('[data-pkedgo]').forEach(b => b.onclick = () => { const f = b.closest('.es-pked'), v = { accion: 'pack', editar: 1, id: f.dataset.id }; f.querySelectorAll('[name]').forEach(i => v[i.name] = i.value.trim());
      accion(v, b).then(ok => { if (ok) { packEditar = ''; if (vista && vista.t === 'cliente' && E.editado) vista.nombre = E.editado; msg = 'Cambios guardados.'; pintar(); } }); });
    const pkv = $('.es-pkv'); if (pkv) { const per = pkv.querySelector('[name=personas]'), t = pkv.querySelector('[name=total]'); per.oninput = () => { if (t.dataset.auto) t.value = precioPack(per.value); }; t.oninput = () => { delete t.dataset.auto; }; }
    $$('[data-pkgo]').forEach(b => b.onclick = () => { const f = b.closest('.es-pkv'), v = { accion: 'pack', vender: 1, nombre: b.dataset.pkgo, telefono: b.dataset.tel, correo: b.dataset.mail }; f.querySelectorAll('[name]').forEach(i => v[i.name] = i.value.trim());
      accion(v, b).then(ok => { if (ok) { packVender = false; msg = 'Pack vendido a ' + v.nombre + '.'; pintar(); } }); });
    $$('[data-pkpago]').forEach(b => b.onclick = () => accion({ accion: 'pack', id: b.dataset.pkpago, pagado: b.dataset.m }, b).then(ok => { if (ok) { msg = 'Pack pagado con ' + b.textContent + '.'; pintar(); } }));
    $$('[data-pkanular]').forEach(b => b.onclick = () => { if (!confirm('¿Anular este pack?')) return; accion({ accion: 'pack', id: b.dataset.pkanular, anular: 1 }, b).then(ok => { if (ok) { msg = 'Pack anulado.'; pintar(); } }); });
    $$('[data-fvig]').forEach(b => b.onclick = () => { const i = pane.querySelector(`[data-fvdoc='${b.dataset.fvig}']`), v = i ? i.value.trim() : ''; if (!v) { if (i) i.focus(); return; }
      accion({ accion: 'ficha-vigente', ref: b.dataset.fvig, documento: v }, b).then(ok => { if (ok) { msg = E.aviso || 'Ficha agregada.'; pintar(); } }); });
    $$('[data-papel]').forEach(c => c.onchange = () => accion({ accion: 'datos', ref: c.dataset.papel, fichasPapel: c.checked ? 1 : 0 }, null).then(ok => { if (ok) { msg = c.checked ? 'Fichas en papel anotadas.' : 'Listo.'; pintar(); } }));
    $$('[data-mi]').forEach(b => b.onclick = () => { if (!b.classList.contains('on') && !segundoToque(b)) return;
      const card = b.closest('.es-pg, .pn-card'), per = card.querySelector('[name=personas]'), men = card.querySelector('[name=menores]');
      if (!b.classList.contains('on') && per) { // Isidora 28-12: tope de instructores; el nuevo reemplaza al primero que se eligió
        const mx = tope(per.value, men && men.value).max, on = ordenOn(card);
        if (on.length >= mx) on.slice(0, on.length - mx + 1).forEach(x => x.classList.toggle('on', false)); }
      b.classList.toggle('on'); card._orden = ordenOn(card).filter(x => x !== b).concat(b.classList.contains('on') ? [b] : []);
      pintaOc(); const n = card.querySelectorAll('[data-mi].on').length, ni = card.querySelector('[name=nInstructores]'); if (ni && n > +ni.value) ni.value = n; if (card._re) card._re(); });
    const nomIn = $('[name=nombre][list=es-clientes]');
    if (nomIn) nomIn.onchange = () => { const c = (E.clientes || []).find(x => x.nombre.toLowerCase() === nomIn.value.trim().toLowerCase()); if (!c) return; const f = nomIn.closest('.pn-card, .es-gcv'); if (!f) return; const t = f.querySelector('[name=telefono]'), m = f.querySelector('[name=correo]'); if (t && !t.value) t.value = c.telefono; if (m && !m.value) m.value = c.correo; };
    $$('[data-dv]').forEach(b => b.onclick = () => { diaVer = b.dataset.dv === 'hoy' ? E.hoy : sumar(diaVer, +b.dataset.dv); diaAuto = false; mesVer = ''; pintar(); });
    bindMes();
    $$('[data-dr]').forEach(b => b.onclick = () => abrir({ t: 'clase', ref: b.dataset.dr }));
    $$('[data-dn]').forEach(b => b.onclick = () => { if (b.classList.contains('no') && !confirm(b.dataset.dn + ' no marcó disponible a esa hora. ¿Anotar igual?')) return; manualPre = { fecha: diaVer, hora: b.dataset.dh, ins: b.dataset.dn }; manualOn = true; pintar(); });
    if (manualPre) { const c = pgN; if (c) { if (manualPre.fecha) c.querySelector('[name=fecha]').value = manualPre.fecha; if (manualPre.hora) c.querySelector('[name=hora]').value = manualPre.hora; const ch = manualPre.ins && c.querySelector(`[data-mi="${CSS.escape(manualPre.ins)}"]`); if (ch) ch.classList.add('on'); if (manualPre.cliente) { hojaCliente(c)(manualPre.cliente); } } manualPre = null; }
    // Nueva clase: los ocupados se marcan según el día, la hora y la duración elegidos
    if (pgN) { pgN.querySelectorAll('[name=fecha],[name=hora],[name=duracion]').forEach(i => i.addEventListener('change', pintaOc)); pintaOc(); }
    $$('[data-psw]').forEach(b => b.onclick = () => { psLunes = sumar(PS.lunes, +b.dataset.psw); psAbierto = ''; cargarPagos(); });
    $$('[data-psa]').forEach(b => b.onclick = () => { psAbierto = psAbierto === b.dataset.psa ? '' : b.dataset.psa; pintar(); });
    $$('[data-psr]').forEach(b => b.onclick = () => { PS = null; cargarPagos(); });
    $$('[data-psp]').forEach(b => b.onclick = () => {
      if (b.dataset.pv === '0' && !b.dataset.ok) { b.dataset.ok = 1; b.textContent = '¿Desmarcar todas sus clases de la semana?'; return; }
      b.disabled = true; b.textContent = 'Guardando…'; cargarPagos({ marcar: { instructor: b.dataset.psp, pagado: b.dataset.pv === '1' } }); });
    $$('[data-psc]').forEach(b => b.onclick = () => {
      if (b.dataset.pv === '0' && !b.dataset.ok) { b.dataset.ok = 1; b.textContent = '¿Desmarcar?'; b.classList.remove('ok'); return; }
      b.disabled = true; b.textContent = '…'; cargarPagos({ marcarClase: { instructor: b.dataset.psi, ref: b.dataset.psc, pagado: b.dataset.pv === '1' } }); });
    const mc = pgN;
    if (mc) {
      const re = () => { const p = mc.querySelector('[name=personas]').value, m = mc.querySelector('[name=menores]').value, t = mc.querySelector('[name=total]'), n = mc.querySelector('[name=nInstructores]');
        const pk = mc.querySelector('[name=pack]').value, tp = tope(p, m);
        // Isidora 28-12: nunca más instructores que el tope (si bajan las personas o los niños, sale el último elegido) ni menos que los de la tabla
        const on = ordenOn(mc); on.slice(tp.max).forEach(x => x.classList.toggle('on', false)); mc._orden = on.slice(0, tp.max);
        const elegidos = Math.min(on.length, tp.max);
        if (n.dataset.auto) n.value = Math.max(tp.min, elegidos); else n.value = Math.min(tp.max, Math.max(tp.min, elegidos, +n.value || 1));
        n.max = tp.max === 99 ? '' : tp.max;
        const ni = Math.max(tp.min, +n.value || 1), c = cotiza(p, m, ni);
        if (t.dataset.auto) t.value = pk === 'nuevo' ? (mc._precioMix ? mc._precioMix(p) : precioPack(p)) : (c.precio || ''); t.placeholder = c.precio ? '' : 'escribe el total (grupo grande)';
        const tx = mc.querySelector('[data-tope]'); if (tx) tx.textContent = '· ' + topeTxt(p, m) + '. Si no eliges, la app elige entre los libres';
        const dz = mc.querySelector('[data-insdif]'), dh = pk ? '' : difIns(p, m, ni); if (dz) { dz.hidden = !dh; dz.innerHTML = dh; } };
      mc._re = re; re();
      // Pagó en la escuela: queda marcado mandarle el comprobante (trae el link a los términos)
      const md = mc.querySelector('[name=medio]'), av = mc.querySelector('[name=avisar]');
      if (md && av) md.addEventListener('change', () => { av.checked = EN_ESCUELA.includes(md.value) && !!(mc.querySelector('[name=correo]') || {}).value; });
      mc.querySelectorAll('[name=personas],[name=menores]').forEach(i => i.addEventListener('input', re));
      mc.querySelectorAll('[name=total],[name=nInstructores]').forEach(i => i.addEventListener('input', () => { delete i.dataset.auto; }));
      mc.querySelector('[name=nInstructores]').addEventListener('change', re);
    }
    const mg = $('[data-manual-go]');
    if (mg) mg.onclick = () => {
      const c = mg.closest('.es-pg'), v = {}; c.querySelectorAll('[name]').forEach(i => v[i.name] = i.type === 'checkbox' ? i.checked : i.value.trim());
      const elegidos = [...c.querySelectorAll('[data-mi].on')].map(b => b.dataset.mi);
      const body = Object.assign({ accion: 'manual' }, v, { instructores: elegidos, forzar: [...c.querySelectorAll('[data-mi].on.es-oc')].map(b => b.dataset.mi) });
      if (v.pack && c._mas && c._mas.length) { if (c._mas.some(x => !x.fecha)) { c.querySelector('.es-err').textContent = 'Elige el día de cada clase del pack.'; return; } body.mas = c._mas.map(x => ({ fecha: x.fecha, hora: x.hora, personas: x.personas })); }
      if (!v.nombre) { c.querySelector('.es-err').textContent = 'Elige o crea el cliente.'; return; }
      accion(body, mg).then(ok => { if (ok) { manualOn = false; vista = null; pila = []; const pm = E.packMas; msg = E.nuevoLink ? '' : (pm ? (pm.ok + 1) + ' clases de ' + v.nombre + ' guardadas' : 'Clase de ' + v.nombre + ' guardada') + (v.pack === 'nuevo' ? ' y pack vendido' : v.pack ? ' con su pack' : '') + '.' + (pm && pm.fallas.length ? ' No se pudo agendar: ' + pm.fallas.join(', ') + ' (ese horario se tomó). Agéndala aparte.' : ''); c._mas = []; linkNuevo = E.nuevoLink || null; sub = 'reservas'; pintar(); window.scrollTo({ top: 0, behavior: 'smooth' }); } });
    };
    // Estoy disponible
    const ad = $('#es-ad'); if (ad) ad.onchange = () => { actDia = ad.value || E.hoy; actSel = null; pintar(); };
    $$('[data-act]').forEach(b => b.onclick = () => { const x = b.dataset.act, l = actSel || activ(E.yo, actDia).slice(); actSel = l.includes(x) ? l.filter(y => y !== x) : l.concat(x).sort(); pintar(); });
    $$('[data-actver]').forEach(b => b.onclick = () => { actDia = b.dataset.actver; actSel = null; pintar(); });
    const ag = $('[data-actgo]');
    if (ag) ag.onclick = () => { const horas = (actSel || []).slice().sort(), f = actDia, txt = horas.length ? 'Listo: el ' + flarga(f) + ' quedas disponible ' + horas.join(', ') + '.' : 'Listo: el ' + flarga(f) + ' ya no quedas disponible.';
      if (E.demo) { E.activados = Object.assign({}, E.activados); const d = E.activados[f] = Object.assign({}, E.activados[f]); if (horas.length) d[E.yo] = horas; else delete d[E.yo]; actSel = null; msg = txt + ' (vista previa: no se guarda)'; pintar(); return; }
      accion({ accion: 'activarme', fecha: f, horas }, ag).then(ok => { if (ok) { actSel = null; msg = E.aviso || txt; pintar(); } }); };
    // calendario
    $$('[data-ci]').forEach(b => b.onclick = () => { calIns = b.dataset.ci; pintar(); });
    $$('[data-wk]').forEach(b => b.onclick = () => { calDesde = sumar(calDesde, +b.dataset.wk); if (calDesde < E.hoy) calDesde = E.hoy; pintar(); });
    const inst = admin ? calIns : E.yo;
    $$('[data-sf]').forEach(b => b.onclick = () => {
      const f = b.dataset.sf, hh = b.dataset.sh, ahora = b.dataset.ok === '1', quiero = !ahora;
      const sinHora = Object.assign({}, E, { excepciones: E.excepciones.filter(e => !(e.instructor === inst && e.fecha === f && e.hora === hh)) });
      const base = (() => { const old = E; E = sinHora; const v = dispo(inst, f, hh); E = old; return v; })();
      const libre = base === quiero ? null : quiero;
      E.excepciones = sinHora.excepciones.concat(libre === null ? [] : [{ instructor: inst, fecha: f, hora: hh, libre }]);
      pintar(); enviar({ accion: 'disponible', instructor: inst, fecha: f, hora: hh, libre });
    });
    $$('[data-pf]').forEach(b => b.onclick = () => {
      const f = b.dataset.pf, p = b.dataset.p, volver = p === 'semana', horas = volver ? [] : PRESETS[p](dsem(f));
      E.excepciones = E.excepciones.filter(e => !(e.instructor === inst && e.fecha === f));
      if (!volver) E.excepciones.push({ instructor: inst, fecha: f, hora: '', libre: false }, ...horas.map(x => ({ instructor: inst, fecha: f, hora: x, libre: true })));
      pintar(); enviar({ accion: 'dia-horas', instructor: inst, fecha: f, horas, volver });
    });
    $$('[data-pd]').forEach(b => b.onclick = () => {
      const d = +b.dataset.pd, horas = PRESETS[b.dataset.p](d).filter(x => !fijoSemana(inst, d, x));
      const s = E.semana.find(s => s.instructor === inst && s.dia === d); if (s) s.horas = horas; else E.semana.push({ instructor: inst, dia: d, horas });
      pintar(); enviar({ accion: 'semana', instructor: inst, dia: d, horas });
    });
    $$('[data-dia]').forEach(b => b.onclick = () => { const l = b.dataset.libre; accion({ accion: 'disponible', instructor: inst, fecha: b.dataset.dia, hora: '', libre: l === 'x' ? null : l === '1' }, b); });
    $$('[data-sd]').forEach(b => b.onclick = () => {
      const d = +b.dataset.sd, s = E.semana.find(s => s.instructor === inst && s.dia === d), horas = s ? s.horas.slice() : [], x = b.dataset.sh;
      const nuevas = horas.includes(x) ? horas.filter(y => y !== x) : horas.concat(x);
      if (s) s.horas = nuevas; else E.semana.push({ instructor: inst, dia: d, horas: nuevas });
      pintar(); enviar({ accion: 'semana', instructor: inst, dia: d, horas: nuevas });
    });
    $$('[data-vadd]').forEach(b => b.onclick = () => { const de = $('#es-vd').value, ha = $('#es-vh').value || de;
      accion({ accion: 'vacaciones', instructor: inst, desde: de, hasta: ha }, b).then(ok => { if (ok) { msg = 'Listo: vacaciones anotadas. Esos días no ' + (admin ? 'le' : 'te') + ' llegan clases.'; pintar(); } }); });
    $$('[data-vdel]').forEach(b => b.onclick = () => { const [de, ha] = b.dataset.vdel.split('|'); accion({ accion: 'vacaciones', instructor: inst, desde: de, hasta: ha, borrar: true }, b); });
    $$('[data-semtodo]').forEach(b => b.onclick = () => accion({ accion: 'semana', instructor: inst, dia: +b.dataset.semtodo, horas: b.dataset.v === '1' ? E.horarios.filter(x => +b.dataset.semtodo === 0 || x >= '09:00') : [] }, b));
    // ajustes
    $$('[data-ia]').forEach(c => c.onchange = () => { c.parentElement.lastChild.textContent = c.checked ? 'Activo' : 'Inactivo'; });
    $$('[data-irl]').forEach(b => b.onclick = () => { const p = pendientes(admin); b.dataset.irl === 'pago' ? verSolo('Esperando pago', p.espera) : verSolo('Clases sin fichas', p.sinFicha); });
    $$('[data-soloq]').forEach(b => b.onclick = () => { solo = null; pintar(); window.scrollTo({ top: 0 }); });
    $$('[data-irv]').forEach(b => b.onclick = () => { solo = null; sub = b.dataset.irv; verPasadas = false; filtroIns = ''; pintar(); window.scrollTo({ top: 0 }); });
    const mt = $('#es-mdt'); if (mt) mt.onchange = () => { $('.es-mdt').style.display = mt.checked ? '' : 'none'; };
    // Instructor en la escuela (Isidora 5-12): prender/apagar y a qué hora se va
    $$('[data-ee]').forEach(x => x.onchange = async () => {
      const n = x.dataset.ee, on = x.type === 'checkbox' ? x.checked : true, sel = document.querySelector(`[data-eev="${CSS.escape(n)}"]`);
      x.disabled = true;
      const ok = await accion({ accion: 'en-escuela', instructor: n, on, seVa: sel ? sel.value : '' });
      if (ok) { msg = on ? n + ' está en la escuela: la web ya deja reservar con él.' : n + ' ya no está en la escuela.'; pintar(); }
      else { x.disabled = false; if (x.type === 'checkbox') x.checked = !on; }
    });
    const mi = $('#es-mismo'); if (mi) mi.onchange = () => { $('.es-mismo').style.display = mi.checked ? '' : 'none'; };
    $$('[data-ajt]').forEach(b => b.onclick = () => { ajTab = b.dataset.ajt; msg = ''; pintar(); });
    $$('[data-sync]').forEach(b => b.onclick = () => accion({ accion: 'sincronizar' }, b).then(ok => { if (ok) { msg = 'Academia Anual actualizada.'; pintar(); } }));
    $$('[data-fdel]').forEach(b => b.onclick = () => accion({ accion: 'fijo', borrar: b.dataset.fdel }, b));
    $$('[data-fadd]').forEach(b => b.onclick = () => accion({ accion: 'fijo', instructor: $('#es-fi').value, dia: $('#es-fd').value, desde: $('#es-fdes').value, hasta: $('#es-fhas').value, motivo: $('#es-fmot').value }, b).then(ok => { if (ok) { msg = 'Guardado.'; pintar(); } }));
    const pp = $('[data-pp]');
    if (pp) pp.onclick = async () => { const o = $('[data-ppr]'); pp.disabled = true; o.textContent = 'Enviando…';
      try { const r = await post({ accion: 'probar-push' }); o.textContent = r.enviado ? '¡Enviada! Debería llegarte en unos segundos donde tengas Panel Storm o Agenda Storm con notificaciones.' : 'No llegó: este correo (' + auth.email + ') no tiene la app con notificaciones activadas. Abre Panel Storm en el celular, entra con ese correo y acepta las notificaciones. (' + r.detalle + ')'; }
      catch (x) { o.textContent = x.message; } pp.disabled = false; };
    const rp = $('[data-rp]'); if (rp) rp.onclick = async () => { rp.disabled = true; rp.textContent = 'Enviando…'; try { await post({ accion: 'resena-prueba' }); rp.textContent = 'Listo, revisa tu correo'; } catch (x) { rp.disabled = false; rp.textContent = 'Mandarme un correo de prueba'; rp.parentNode.nextElementSibling.textContent = x.message; } };
    $$('[data-aj]').forEach(b => b.onclick = async () => {
      const t = b.dataset.aj;
      if (t === 'precios') {
        const precios = {}, pagos = {}, pack = {}; $$('[data-pr]').forEach(i => precios[i.dataset.pr] = i.value); $$('[data-pa]').forEach(i => pagos[i.dataset.pa] = i.value); $$('[data-pk]').forEach(i => pack[i.dataset.pk] = i.value);
        const intermedio = { precios: {}, pagos: {} }; $$('[data-ipr]').forEach(i => intermedio.precios[i.dataset.ipr] = i.value); $$('[data-ipa]').forEach(i => intermedio.pagos[i.dataset.ipa] = i.value);
        if (await accion({ accion: 'ajustes', precios, pagos, pack, intermedio, porPersona: ($('[data-pp]') || {}).value }, b)) { msg = 'Precios guardados. La página para reservar ya muestra los nuevos.'; pintar(); }
      }
      if (t === 'reglas' && await accion({ accion: 'ajustes', horarios: $('#es-hor').value.split(/[,\s]+/).filter(Boolean), minHoras: $('#es-min').value, maxSeguidas: $('#es-seg').value, diasAdelante: $('#es-dias').value, horaTarde: $('#es-mismo').checked ? $('#es-tarde').value : '23:59', cierreNoche: $('#es-noche').value, mismoDia: Object.assign({ dias: MD().dias }, $('#es-mdt').checked ? { desde: $('#es-mdd').value, hasta: $('#es-mdh').value } : {}), escuela: { minHoras: $('#es-escmin').value, seVa: $('#es-escva').value }, lugar: $('#es-lugar').value }, b)) { msg = 'Horarios y reglas guardados.'; pintar(); }
      if (t === 'resenas' && await accion({ accion: 'ajustes', linkResena: $('#es-glink').value.trim() }, b)) { msg = 'Link guardado.'; pintar(); }
      if (t === 'admins' && await accion({ accion: 'ajustes', admins: $('#es-adm').value.split(/[,\s]+/).filter(Boolean), recepcion: $('#es-rec').value.split(/[,\s]+/).filter(Boolean) }, b)) { msg = 'Accesos guardados.'; pintar(); }
      if (t === 'instructores') {
        b.disabled = true; b.textContent = 'Guardando…';
        try {
          for (const i of E.instructores) {
            const c = pane.querySelector(`[data-ic="${CSS.escape(i.nombre)}"]`).value.trim(), a = pane.querySelector(`[data-ia="${CSS.escape(i.nombre)}"]`).checked, rt = pane.querySelector(`[data-ir="${CSS.escape(i.nombre)}"]`).value.trim();
            const tar = {}; pane.querySelectorAll(`[data-it="${CSS.escape(i.nombre)}"]`).forEach(x => { const v = x.value.replace(/\D/g, ''); if (v) tar[x.dataset.k] = +v; });
            const cambiaTar = JSON.stringify(tar) !== JSON.stringify(Object.fromEntries(Object.entries(i.tarifas || {}).map(([k, v]) => [k, +v])));
            if (c !== (i.correo || '') || a !== i.activo || rt !== (i.rut || '') || cambiaTar) E = await post({ accion: 'instructor', nombre: i.nombre, correo: c, telefono: i.telefono || '', rut: rt, activo: a, tarifas: tar });
          }
          const nn = $('#es-nn').value.trim(); if (nn) E = await post({ accion: 'instructor', nombre: nn, correo: $('#es-nc').value.trim(), activo: true });
          guardarCache(E); msg = 'Instructores guardados.'; pintar();
        } catch (x) { b.disabled = false; b.textContent = 'Guardar instructores'; b.parentNode.nextElementSibling.textContent = x.message; }
      }
    });
  }

  // Lo guardado en el teléfono puede ser de otro día: si se estaba viendo ese "hoy" viejo, se pasa al hoy de verdad
  function alDiaDe(d) { if (E && d && d.hoy && E.hoy !== d.hoy && (!diaVer || diaAuto || diaVer === E.hoy)) { diaVer = d.hoy; diaAuto = true; mesVer = ''; } }
  let salir = null;
  async function cargar(p, a, alSalir) {
    pane = p; auth = a; salir = alSalir || null;
    if (!E) E = leerCache();
    if (E) pintar(); else pane.innerHTML = `<div class='pn-skel'></div><div class='pn-skel'></div>`;
    try {
      const d = await post({ accion: 'escuela' });
      const cambio = !E || JSON.stringify(E) !== JSON.stringify(d);
      alDiaDe(d); E = d; guardarCache(d);
      const a = document.activeElement;
      if (pedida || (cambio && !(a && pane.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))) pintar();
      pedida = '';
    } catch (x) {
      if (salir && /sesión|expir/i.test(x.message)) return salir(x.message);
      if (!E) pane.innerHTML = `<div class='pn-msg'>${esc(x.message)}</div>`;
    }
  }
  // Isidora (13-12): la recepción ve las clases nuevas sola, sin tocar actualizar. Trae los datos y pinta solo si se puede
  // (sin formularios a medio llenar ni ventanas abiertas); si no, pinta en la próxima vuelta.
  let sinPintar = false, trayendo = false;
  async function refrescar(sePuede) {
    if (!auth || !pane || trayendo) return false;
    trayendo = true;
    try {
      const d = await post({ accion: 'escuela' });
      if (JSON.stringify(E) !== JSON.stringify(d)) { alDiaDe(d); E = d; guardarCache(d); sinPintar = true; }
    } catch (_) {} finally { trayendo = false; }
    if (sinPintar && (!sePuede || sePuede())) { sinPintar = false; pintar(); return true; }
    return false;
  }
  // Cada minuto: si una clase terminó mientras se mira Clases, se va sola de la lista (sin tocar nada si hay algo abierto o se está escribiendo)
  setInterval(() => { if (!pane || !E || sub !== 'reservas' || verPasadas || solo || vista || manualOn || !pane.isConnected) return;
    const k = E.reservas.filter(hecha).map(r => r.ref).join(); if (k === hechasVistas) return;
    const ae = document.activeElement; if (!(ae && pane.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName))) pintar(); }, 60000);
  window.StormEscuela = { cargar, refrescar, datos: () => E, ir: x => { sub = x; solo = null; msg = ''; vista = null; pila = []; manualOn = false; if (x === 'ajustes') ajTab = ''; if (pane) pintar(); }, nueva: () => { manualOn = true; msg = ''; if (pane) pintar(); }, clase: ref => { vista = { t: 'clase', ref }; pila = []; manualOn = false; msg = ''; if (pane) pintar(); window.scrollTo({ top: 0 }); },
    // Varias clases a la vez (Hoy > particulares sin pagar): una sola abre esa clase; varias, Reservas con solo esas
    lista: (t, refs) => { if (!E) return; const l = E.reservas.filter(r => refs.includes(r.ref)); if (l.length) verSolo(t, l); else { sub = 'reservas'; solo = null; vista = null; if (pane) pintar(); } },
    dia: f => { sub = 'dia'; solo = null; diaVer = f; diaAuto = false; vista = null; if (pane) pintar(); },
    activar: f => { sub = 'calendario'; actDia = f; actSel = null; vista = null; if (pane) pintar(); },
    linkListo: L => { linkNuevo = L; sub = 'dia'; vista = null; if (pane) pintar(); window.scrollTo({ top: 0 }); } }; // vista previa ?demo=1&vista=link
})();
