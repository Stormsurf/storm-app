/* Storm · Rentas y Notas (22-11-2026)
   Rentas: qué tablas y trajes están afuera, medio día o día completo, y marcar cuando vuelven.
   Notas: avisos para el equipo (se marcan como listos) e información fija que hay que saber.
   Lo usan la recepción y los administradores. Habla con /api/reservas (Cloudflare). */
(() => {
  const API = '/api/reservas';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wa = t => { let n = String(t || '').replace(/\D/g, ''); if (n.length === 9 && n[0] === '9') n = '56' + n; if (n.length === 8) n = '569' + n; return n.length >= 10 ? n : ''; };
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const sv = d => `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${d}</svg>`;
  const ICO = {
    body: sv("<rect x='7' y='3' width='10' height='18' rx='4'/><path d='M7 17h10'/>"),
    tabla: sv("<path d='M12 2.5c3.5 3 4.5 9 3 14.5-.6 2.2-1.6 3.8-3 4.5-1.4-.7-2.4-2.3-3-4.5-1.5-5.5-.5-11.5 3-14.5Z'/><path d='M12 7v10'/>"),
    traje: sv("<path d='M9 3h6l1 3 3 2-1 5-2-1v9H8v-9l-2 1-1-5 3-2 1-3Z'/><path d='M12 6v6'/>"),
    ok: sv("<path d='m5 12.5 4.5 4.5L19 7.5'/>"),
    tarjeta: sv("<rect x='3' y='5.5' width='18' height='13' rx='2.5'/><path d='M3 10h18M7 15h3'/>"),
    billete: sv("<rect x='2.5' y='6' width='19' height='12' rx='2'/><circle cx='12' cy='12' r='2.6'/><path d='M6 9.5v5M18 9.5v5'/>"),
    banco: sv("<path d='M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18'/>"),
    carro: sv("<path d='M3 4h2l2.4 11h10.2L20 7.5H6.3'/><circle cx='9.5' cy='19' r='1.4'/><circle cx='17' cy='19' r='1.4'/>"),
    reloj: sv("<circle cx='12' cy='12' r='8.5'/><path d='M12 7.5V12l3 2'/>"),
    link: sv("<path d='M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1'/><path d='M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'/>"),
    wa: `<svg viewBox='0 0 24 24' fill='currentColor'><path d='M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.6 14.1c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5-4.5-.2-.2-1.2-1.6-1.2-3s.7-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.6 2.1 1.1 1 2.1 1.3 2.4 1.4.3.2.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.4Z'/></svg>`,
    sol: sv("<circle cx='12' cy='12' r='4'/><path d='M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4'/>"),
    alerta: sv("<path d='M12 3 2.5 20h19L12 3Z'/><path d='M12 10v4.5M12 17.5v.01'/>"),
    nota: sv("<path d='M5 4h14v12l-4 4H5z'/><path d='M15 20v-4h4M8.5 9h7M8.5 12.5h5'/>"),
    candado: sv("<rect x='5' y='10.5' width='14' height='10' rx='2.2'/><path d='M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3'/>")
  };
  const CSS = `
  .rn{--line:rgba(44,44,43,.12);--ink:#2C2C2B;color:var(--ink);max-width:760px}
  .rn-go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border:0;border-radius:999px;background:#0f6e74;color:#fff;font:inherit;font-weight:700;font-size:1.6rem;padding:15px;cursor:pointer}
  .rn-go svg{width:22px;height:22px;stroke-width:2.4}.rn-go[disabled]{opacity:.6}
  .rn-h{font-size:1.25rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#0f6e74;margin:22px 0 8px;display:flex;align-items:center;gap:8px}
  .rn-h em{font-style:normal;background:#0f6e74;color:#fff;border-radius:999px;padding:1px 9px;letter-spacing:0}
  .rn-h.gris{color:#8a8986}
  .rn-c{background:#fff;border:1px solid var(--line);border-left:5px solid #0f6e74;border-radius:16px;padding:14px;margin-top:8px}
  .rn-c.tarde{border-left-color:#c0503a}.rn-c.vuelta{border-left-color:#c9c6c0;opacity:.75}
  .rn-top{display:flex;align-items:flex-start;gap:12px}
  .rn-ic{flex:none;display:flex;gap:4px}.rn-ic i{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:#E3F1F1;color:#0f6e74;font-style:normal;position:relative}
  .rn-ic i svg{width:24px;height:24px}.rn-ic i b{position:absolute;right:-5px;top:-5px;background:#2C2C2B;color:#fff;border-radius:999px;font-size:1.05rem;min-width:19px;height:19px;display:grid;place-items:center;padding:0 4px}
  .rn-ic i.fib{background:#fdf0d8;color:#b5662b}
  .rn-c.vuelta .rn-ic i{background:#eeece8;color:#8a8986}
  .rn-tx{flex:1;min-width:0}.rn-tx b{display:block;font-size:1.6rem;font-weight:600}.rn-tx small{display:block;font-size:1.3rem;color:#6d6c68;margin-top:2px}
  .rn-tx .rn-nt{color:#2C2C2B;font-style:italic}
  .rn-tag{flex:none;border-radius:999px;padding:4px 10px;font-size:1.1rem;font-weight:700;background:#E3F1F1;color:#0f6e74;white-space:nowrap}
  .rn-tag.debe{background:#fbeee2;color:#b5662b}.rn-tag.tarde{background:#fbe3dd;color:#a6402c}
  .rn-acc{display:flex;gap:8px;margin-top:12px;align-items:center}
  .rn-vol{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;background:#2f9a6a;color:#fff;font:inherit;font-weight:700;font-size:1.5rem;padding:12px;cursor:pointer}
  .rn-vol svg{width:20px;height:20px;stroke-width:2.6}
  .rn-wa{flex:none;width:46px;height:46px;border-radius:50%;background:#25D366;color:#fff;display:grid;place-items:center}.rn-wa svg{width:22px;height:22px}
  .rn-lk{border:0;background:none;font:inherit;font-size:1.3rem;color:#0f6e74;text-decoration:underline;cursor:pointer;padding:6px 4px}
  .rn-lk.rojo{color:#a6402c}
  .rn-pg{border:1.5px solid #e0a03a;background:#fff;color:#b5662b;border-radius:999px;font:inherit;font-weight:700;font-size:1.35rem;padding:10px 14px;cursor:pointer}
  .rn-vacio{background:#fff;border:1px dashed var(--line);border-radius:14px;padding:18px;text-align:center;color:#8a8986;font-size:1.4rem;margin-top:8px}
  .rn-stk{width:100%;display:flex;align-items:center;gap:10px;text-align:left;background:#E3F1F1;border:1.5px solid #0f6e74;border-radius:16px;padding:12px 14px;font:inherit;color:var(--ink);cursor:pointer}
  .rn-stk span{flex:1;font-size:1.5rem;font-weight:600}.rn-stk b{font-size:2rem;color:#0f6e74}.rn-stk small{display:block;font-size:1.25rem;font-weight:400;color:#6d6c68;margin-top:2px}.rn-stk i{font-style:normal;font-size:2rem;color:#0f6e74}
  .rn-stk.warn{background:#FBF1E6;border-color:#b5662b}.rn-stk.warn small{color:#b5662b}
  .rn-sk{border:1px solid var(--line);border-radius:16px;padding:12px 14px;margin-top:10px}.rn-sk.chico{padding:10px 14px}
  .rn-skh{display:flex;align-items:baseline;gap:8px}.rn-skh b{flex:1;font-size:1.5rem}.rn-skh span{font-size:1.3rem;color:#6d6c68}.rn-skh em{font-style:normal;font-weight:700;font-size:1.9rem;color:#0f6e74}
  .rn-skm{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.rn-skm span{background:#F4F3EF;border-radius:999px;padding:4px 10px;font-size:1.25rem}.rn-skm b{margin-left:5px}
  .rn-sk>small{display:block;font-size:1.15rem;color:#8a8986;margin-top:6px}
  .rn-st input.rn-skin{width:96px;flex:none;margin:0;padding:9px 10px;text-align:center;font-weight:600}
  .rn-res{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .rn-res div{background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px}
  .rn-res b{display:block;font-size:2.2rem;line-height:1.1}.rn-res span{font-size:1.25rem;color:#6d6c68}
  @media (min-width:640px){.rn-res{grid-template-columns:repeat(4,minmax(0,1fr))}}
  /* nota nueva (Isidora 13-12) */
  .rn-nueva{position:fixed;top:calc(10px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:90;width:min(560px,calc(100% - 20px));display:flex;align-items:stretch;background:#0f6e74;color:#fff;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.25);animation:rnNv .25s ease-out}
  .rn-nueva.imp{background:#b5662b}
  .rn-nv{flex:1;min-width:0;border:0;background:none;color:inherit;font:inherit;text-align:left;padding:14px 4px 14px 16px;cursor:pointer}
  .rn-nv b{display:flex;align-items:center;gap:6px;font-size:1.5rem}.rn-nv b svg{width:18px;height:18px}
  .rn-nv span{display:block;font-size:1.45rem;line-height:1.35;margin-top:4px;opacity:.95}
  .rn-nx{flex:none;width:46px;border:0;background:none;color:inherit;font-size:1.6rem;cursor:pointer;opacity:.8}
  @keyframes rnNv{from{opacity:0;transform:translate(-50%,-12px)}to{opacity:1;transform:translate(-50%,0)}}
  /* formulario */
  .rn-f{--line:rgba(44,44,43,.12);--ink:#2C2C2B;color:var(--ink);position:fixed;inset:0;z-index:40;background:rgba(30,30,28,.45);display:flex;align-items:flex-end}
  .rn-f>div{position:relative;background:#fff;padding:20px 16px calc(18px + env(safe-area-inset-bottom));max-height:92vh;overflow:auto;width:100%;border-radius:20px 20px 0 0;box-sizing:border-box}
  .rn-f h2{margin:0 0 6px;font-size:2rem;font-weight:600}
  .rn-q{margin:16px 0 8px;font-size:1.25rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#8a8986}
  .rn-st{display:grid;grid-template-columns:1fr;gap:8px}
  .rn-st>div{border:1.5px solid var(--line);border-radius:16px;padding:10px;display:flex;align-items:center;gap:8px}
  .rn-st>div.on{border-color:#0f6e74;background:#E3F1F1}
  .rn-st i{color:#0f6e74;display:flex}.rn-st i svg{width:26px;height:26px}
  .rn-st span{flex:1;font-weight:600;font-size:1.45rem}.rn-st span small{display:block;font-weight:400;font-size:1.15rem;color:#6d6c68;margin-top:1px}
  .rn-st>div.agot{opacity:.55}.rn-st button:disabled{opacity:.35;cursor:default}
  .rn-st button{width:44px;height:44px;border-radius:50%;border:1.5px solid var(--line);background:#fff;font:inherit;font-size:2rem;line-height:1;color:#0f6e74;cursor:pointer;display:grid;place-items:center;padding:0}
  .rn-st b{min-width:20px;text-align:center;font-size:1.8rem}
  .rn-dias{margin-top:8px}.rn-vu{margin:8px 4px 0;font-size:1.3rem;color:#0f6e74;font-weight:600}.rn-dias span{padding-left:6px}
  .rn-cli{display:flex;flex-direction:column;gap:6px;margin-top:6px}.rn-cli:empty{display:none}
  .rn-cli button{display:flex;justify-content:space-between;align-items:center;gap:10px;text-align:left;border:1.5px solid var(--line);border-radius:12px;background:#fff;padding:10px 12px;font:inherit;font-size:1.45rem;color:var(--ink);cursor:pointer}
  .rn-cli button small{color:#8a8986;font-size:1.25rem}
  .rn-ch{display:flex;flex-wrap:wrap;gap:8px}
  .rn-ch button{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:11px 16px;font:inherit;font-size:1.45rem;font-weight:600;color:var(--ink);cursor:pointer}
  .rn-ch button.on{background:#0f6e74;border-color:#0f6e74;color:#fff}
  .rn-ch.dos button{flex:1}
  .rn-in{width:100%;box-sizing:border-box;border:1px solid #d9d6d0;border-radius:12px;padding:12px;font:inherit;font-size:1.5rem;margin-top:8px;background:#fff;color:var(--ink)}
  .rn-in:focus{outline:none;border-color:#0f6e74}
  textarea.rn-in{min-height:96px;resize:vertical}
  .rn-err{margin:8px 0 0;color:#a6402c;font-size:1.35rem;text-align:center;min-height:1em}
  .rn-x{position:absolute;right:12px;top:12px;width:38px;height:38px;border-radius:50%;border:0;background:#f3f1ec;font-size:1.5rem;cursor:pointer}
  @media (min-width:1000px){.rn-f{align-items:center;justify-content:center}.rn-f>div{max-width:520px;border-radius:22px}}
  /* notas */
  .rn-tabs{display:flex;gap:4px;padding:4px;background:#fff;border:1px solid var(--line);border-radius:999px;margin:0 0 14px}
  .rn-tabs button{flex:1;border:0;background:none;border-radius:999px;padding:10px 14px;font:inherit;font-size:1.45rem;font-weight:600;color:var(--ink);cursor:pointer}
  .rn-tabs button.on{background:#0f6e74;color:#fff}
  .rn-tabs em{font-style:normal;background:#c0503a;color:#fff;border-radius:999px;padding:0 7px;margin-left:6px;font-size:1.15rem}
  .rn-new{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px}
  .rn-new textarea{margin-top:0;border:0;padding:6px;min-height:70px}
  .rn-new .rn-row{display:flex;align-items:center;gap:10px;margin-top:6px;flex-wrap:wrap}
  .rn-imp{display:inline-flex;align-items:center;gap:6px;border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:9px 14px;font:inherit;font-size:1.35rem;font-weight:600;color:var(--ink);cursor:pointer}
  .rn-imp svg{width:18px;height:18px}.rn-imp.on{background:#fbe3dd;border-color:#c0503a;color:#a6402c}
  .rn-new .rn-go{width:auto;flex:1;padding:12px 18px;font-size:1.5rem}
  /* a quién va el aviso (Isidora 3-12) */
  .rn-para{display:flex;gap:6px;margin-top:6px}
  .rn-para button{flex:1;min-width:0;white-space:nowrap;border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:11px 4px;font:inherit;font-size:1.3rem;font-weight:600;color:var(--ink);cursor:pointer}
  .rn-para button.on{background:#0f6e74;border-color:#0f6e74;color:#fff}
  .rn-para.falta button{border-color:#c0503a}
  .rn-pq{margin:6px 2px 0;font-size:1.2rem;color:#8a8986;min-height:1em}.rn-pq.mal{color:#a6402c;font-weight:600}
  .rn-n .rn-pi{display:inline-flex;align-items:center;gap:5px;color:#0f6e74;font-weight:700;font-size:1.15rem;text-transform:uppercase;letter-spacing:.05em;margin:0 10px 6px 0}.rn-n .rn-pi svg{width:15px;height:15px}
  .rn-n{background:#fff;border:1px solid var(--line);border-left:5px solid #0f6e74;border-radius:16px;padding:14px;margin-top:8px}
  .rn-n.imp{border-left-color:#c0503a;background:#fffaf8}.rn-n.lista{opacity:.6;border-left-color:#c9c6c0}
  .rn-n.info{border-left-color:#61A1C8}
  .rn-tabs button{white-space:nowrap;padding:10px 8px}
  .rn-tabs em.gris{background:rgba(15,110,116,.14);color:#0f6e74}.rn-tabs button.on em.gris{background:rgba(255,255,255,.25);color:#fff}
  .rn-tabs svg{width:15px;height:15px;vertical-align:-2px;margin-right:5px}
  .rn-mio{display:flex;align-items:flex-start;gap:12px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px 10px 12px 12px;margin-top:8px}
  .rn-mio .rn-ck{flex:none;width:28px;height:28px;border-radius:50%;border:2px solid #0f6e74;background:#fff;cursor:pointer;display:grid;place-items:center;padding:0;margin-top:1px}
  .rn-mio .rn-ck svg{width:16px;height:16px;color:#fff;opacity:0}
  .rn-mio.hecho .rn-ck{background:#0f6e74}.rn-mio.hecho .rn-ck svg{opacity:1}
  .rn-mio div{flex:1;min-width:0}.rn-mio p{margin:3px 0 0;font-size:1.55rem;line-height:1.45;white-space:pre-wrap;word-break:break-word}
  .rn-mio small{display:block;margin-top:4px;font-size:1.15rem;color:#8a8986}
  .rn-mio.hecho p{text-decoration:line-through;color:#8a8986}
  .rn-mio .rn-bx{flex:none;border:0;background:none;color:#b3b0aa;font-size:1.6rem;line-height:1;padding:6px 6px;cursor:pointer;border-radius:8px}.rn-mio .rn-bx:hover{color:#a6402c;background:#fbf1ee}
  .rn-n p{margin:0;font-size:1.55rem;line-height:1.45;white-space:pre-wrap;word-break:break-word}
  .rn-n.lista p{text-decoration:line-through}
  .rn-n small{display:block;margin-top:8px;font-size:1.2rem;color:#8a8986}
  .rn-n .rn-it{display:inline-flex;align-items:center;gap:5px;color:#a6402c;font-weight:700;font-size:1.15rem;text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px}.rn-n .rn-it svg{width:16px;height:16px}
  .rn-n .rn-acc{margin-top:10px;flex-wrap:wrap}
  .rn-n .rn-vol{flex:none;padding:10px 18px;font-size:1.4rem}
  .rn-ed{width:100%}
  .rn-rs{margin-top:10px;border-left:2px solid #e4e1db;padding-left:12px}
  .rn-r{margin-top:8px}.rn-r:first-child{margin-top:0}
  .rn-r p{font-size:1.45rem}.rn-r small{margin-top:3px}
  .rn-n.lista .rn-r p{text-decoration:none}
  .rn-rf{margin-top:10px}.rn-rf textarea{margin-top:0;min-height:70px}
  /* tienda y cierre (23-11) */
  .rn-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .rn-go.sec{background:#fff;color:#0f6e74;border:2px solid #0f6e74}
  .rn-f>div.rn-cart{display:flex;flex-direction:column;padding:0;height:92vh;overflow:hidden}.rn-f .rn-cb{overscroll-behavior:contain}
  .rn-ch2{position:relative;padding:18px 16px 10px;border-bottom:1px solid var(--line)}.rn-ch2 h2{margin:0 44px 10px 0;font-size:2.2rem}.rn-ch2 .rn-in{margin:0}
  .rn-back{position:absolute;left:10px;top:12px;width:38px;height:38px;border-radius:50%;border:0;background:#f3f1ec;font-size:2.2rem;line-height:1;cursor:pointer;color:var(--ink)}
  .rn-back~h2{margin-left:44px}.rn-res{margin:0;font-size:1.3rem;color:#6d6c68}.rn-back~.rn-res{margin-left:44px}
  .rn-cb{flex:1;overflow:auto;padding:6px 16px 16px;-webkit-overflow-scrolling:touch}
  .rn-cf{flex:none;display:flex;align-items:center;gap:12px;padding:12px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line);background:#fff}.rn-cf:empty{display:none}
  .rn-cf .rn-go{width:auto;flex:1;max-width:220px;margin-left:auto}.rn-cf .rn-go[disabled]{opacity:.35}
  .rn-tt{display:flex;flex-direction:column}.rn-tt small{font-size:1.2rem;color:#8a8986}.rn-tt b{font-size:2.4rem;line-height:1.1}
  .rn-cl{border:1px solid var(--line);border-radius:16px;overflow:hidden}
  .rn-ci2{display:flex;align-items:center;gap:8px;padding:10px 12px;border-top:1px solid var(--line)}.rn-ci2:first-child{border-top:0}
  .rn-ci2 span{flex:1;min-width:0;font-weight:600;font-size:1.4rem}.rn-ci2 small{display:block;font-weight:400;color:#6d6c68;font-size:1.15rem}
  .rn-ci2 button{flex:none;width:32px;height:32px;border-radius:50%;border:1px solid var(--line);background:#fff;font:inherit;font-size:1.6rem;line-height:1;color:#0f6e74;cursor:pointer;display:grid;place-items:center;padding:0}
  .rn-ci2 b{min-width:16px;text-align:center;font-size:1.45rem}.rn-ci2 em{font-style:normal;font-weight:700;font-size:1.4rem;min-width:74px;text-align:right}
  .rn-sp{display:grid;gap:6px}
  .rn-sp button{display:flex;align-items:center;gap:10px;width:100%;border:1.5px dashed rgba(15,110,116,.4);background:#f6fbfb;border-radius:14px;padding:10px 12px;font:inherit;text-align:left;color:var(--ink);cursor:pointer}
  .rn-sp span{flex:1;min-width:0;font-weight:600;font-size:1.35rem}.rn-sp small{display:block;font-weight:400;color:#6d6c68;font-size:1.15rem}.rn-sp b{font-size:1.35rem}
  .rn-sp button.nueva{border-style:solid;background:#fff}
  .rn-sp i{flex:none;width:28px;height:28px;border-radius:50%;background:#0f6e74;color:#fff;font-style:normal;display:grid;place-items:center;font-size:1.7rem}
  .rn-pg2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .rn-pg2 button{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-height:64px;border:1px solid var(--line);background:#fff;border-radius:14px;padding:10px 12px;font:inherit;text-align:left;color:var(--ink);cursor:pointer}
  .rn-pg2 button span{font-weight:600;font-size:1.35rem;line-height:1.25;padding-right:22px}.rn-pg2 button small{font-size:1.2rem;color:#6d6c68}
  .rn-pg2 button.on{border-color:#0f6e74;background:#E3F1F1}
  .rn-pg2 i{position:absolute;top:8px;right:8px;min-width:22px;height:22px;border-radius:999px;background:#0f6e74;color:#fff;font-style:normal;font-weight:700;font-size:1.2rem;display:grid;place-items:center;padding:0 5px}
  .rn-otro{margin-top:10px}
  .rn-pm{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .rn-pm button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;height:96px;border:1.5px solid var(--line);background:#fff;border-radius:18px;font:inherit;font-weight:700;font-size:1.45rem;color:var(--ink);cursor:pointer}
  .rn-pm button svg{width:28px;height:28px;color:#0f6e74}.rn-pm button:active{background:#E3F1F1;border-color:#0f6e74}
  .rn-pm.chico button{flex-direction:row;justify-content:flex-start;height:56px;padding:0 14px;gap:10px;text-align:left}.rn-pm.chico button svg{width:22px;height:22px;flex:none}
  .rn-pm.chico button.ancho{grid-column:1/-1}.rn-pm button small{display:block;font-weight:500;font-size:1.15rem;color:#8a8986}
  .rn-pm button.on{background:#0f6e74;border-color:#0f6e74;color:#fff}.rn-pm button.on svg,.rn-pm button.on small{color:#fff}
  .rn-ch2.solo h2{margin-bottom:0}
  /* Bono a favor en rentas y tienda (Isidora 25-12) */
  .rn-bono{display:flex;align-items:center;gap:12px;width:100%;margin-top:12px;border:1.5px solid #e0a03a;background:#fff8ec;border-radius:16px;padding:12px 14px;font:inherit;text-align:left;color:var(--ink);cursor:pointer}
  .rn-bono span{flex:1;min-width:0;font-size:1.4rem}.rn-bono small{display:block;margin-top:2px;font-size:1.2rem;color:#6d6c68}
  .rn-bono i{flex:none;position:relative;width:46px;height:28px;border-radius:999px;background:#d9d6cf;transition:background .15s}
  .rn-bono i:after{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:left .15s}
  .rn-bono.on i{background:#0f6e74}.rn-bono.on i:after{left:21px}
  .rn-bonok{margin:8px 0 0;padding:12px 14px;border-radius:14px;background:#E3F1F1;color:#0f6e74;font-size:1.4rem;font-weight:600}
  .rn-ok2 .rn-cb{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.rn-ok2 h2{margin:12px 0 4px;font-size:2.2rem}.rn-ok2 p{margin:0;font-size:1.5rem;color:#55544f}.rn-ok2 p.rn-res{display:block;margin-top:8px;max-width:340px;font-size:1.4rem}
  .rn-ok2 .rn-big{width:72px;height:72px;border-radius:50%;background:#2f9a6a;color:#fff;display:grid;place-items:center;font-size:3.4rem;font-weight:700;margin:0}
  .rn-ok2 .rn-cf .rn-go{max-width:none}
  .rn-go.ter{background:none;color:#0f6e74;border:1.5px dashed rgba(15,110,116,.45);margin-top:8px;padding:11px;font-size:1.4rem}
  /* Inscribir en Verano (Isidora 2-12) */
  .rn-go.ver{background:#FADF70;color:#3B2610;margin-top:8px}.rn-go.ver svg{stroke-width:2}
  .rn-go.anu{background:#fff;color:#0f6e74;border:2px solid #0f6e74;margin-top:8px}
  .rv-sub{margin:0;font-size:1.3rem;color:#6d6c68}.rn-back~.rv-sub{margin-left:44px}
  .rv-n{border:1px solid var(--line);border-radius:16px;padding:12px;margin-top:10px;background:#fffdf4}
  .rv-n .rn-in:first-of-type{margin-top:4px}
  .rv-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}.rv-hd .rn-q{margin:2px 0 0}
  .rv-l{display:block;font-size:1.2rem;color:#6d6c68;margin:12px 2px 6px}
  .rv-n .rn-ch button{padding:9px 13px;font-size:1.35rem}
  .rv-sem{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
  .rv-sem button{border:1.5px solid var(--line);background:#fff;border-radius:12px;padding:8px 4px;font:inherit;font-size:1.25rem;font-weight:600;color:var(--ink);cursor:pointer;line-height:1.2}
  .rv-sem button small{display:block;font-weight:400;font-size:1.1rem;color:#8a8986}
  .rv-sem button.on{background:#0f6e74;border-color:#0f6e74;color:#fff}.rv-sem button.on small{color:#d7eeee}
  .rv-sem button.lleno{background:#F1EEE6;color:#a9a7a2;cursor:not-allowed}.rv-sem button.lleno .sc{color:#A3261B;font-weight:700}
  .rv-g{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}.rv-g .w{grid-column:1/-1}
  .rv-li{display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);font-size:1.4rem}.rv-li:last-child{border-bottom:0}
  .rv-li small{display:block;color:#6d6c68;font-size:1.2rem;margin-top:2px}.rv-li b{white-space:nowrap}
  .rv-tuu{background:#F3F8F8;border-radius:14px;padding:12px 14px;margin-top:12px;font-size:1.35rem;line-height:1.45}
  .rv-tuu b{white-space:nowrap}
  .rv-ok{display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:1.35rem;line-height:1.4;cursor:pointer}.rv-ok input{width:22px;height:22px;flex:none;margin-top:1px}
  .rv-doc{margin-top:8px;border:1px solid var(--line);border-radius:12px;padding:4px 12px;max-height:240px;overflow:auto;font-size:1.25rem;line-height:1.45;color:#55544f}
  .rv-doc h3{font-size:1.3rem;margin:10px 0 4px}.rv-doc ol{padding-left:18px;margin:0}
  .rn-ops{display:grid;gap:8px}
  .rn-op{display:flex;align-items:center;gap:10px;width:100%;border:1.5px solid var(--line);background:#fff;border-radius:16px;padding:12px 14px;font:inherit;text-align:left;color:var(--ink);cursor:pointer}
  .rn-op i{flex:none;width:24px;height:24px;border-radius:7px;border:1.5px solid var(--line);display:grid;place-items:center;font-style:normal;font-size:1.4rem;color:#fff}
  .rn-op.on{border-color:#0f6e74;background:#E3F1F1}.rn-op.on i{background:#0f6e74;border-color:#0f6e74}
  .rn-op span{flex:1;min-width:0;font-weight:600;font-size:1.4rem}.rn-op small{display:block;font-weight:400;color:#6d6c68;font-size:1.2rem}.rn-op b{font-size:1.4rem}
  .rn-lp{display:flex;flex-direction:column;gap:4px;margin-top:8px;font-size:1.3rem;color:#55544f}
  .rn-li{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px 14px;margin-top:8px}.rn-li.ok{opacity:.75}
  .rn-lt{display:flex;gap:10px;align-items:flex-start}.rn-lt span{flex:1;min-width:0;font-size:1.4rem}.rn-lt small{display:block;color:#6d6c68;font-size:1.2rem}.rn-lt em{font-style:normal;font-weight:700;font-size:1.45rem}
  .rn-li .rn-acc{align-items:center;flex-wrap:wrap;gap:6px;margin-top:8px}.rn-li .rn-wa{width:36px;height:36px}
  .rn-lok{margin:6px 0 0;color:#2f7a4d;font-weight:600;font-size:1.3rem}
  .rn-pr{display:grid;grid-template-columns:1fr;gap:8px}
  .rn-pr>div{border:1.5px solid var(--line);border-radius:16px;padding:10px 10px 10px 14px;display:flex;align-items:center;gap:8px}
  .rn-pr>div.on{border-color:#0f6e74;background:#E3F1F1}
  .rn-pr span{flex:1;font-weight:600;font-size:1.45rem}.rn-pr span small{display:block;font-weight:400;color:#6d6c68;font-size:1.25rem}
  .rn-pr button{width:44px;height:44px;border-radius:50%;border:1.5px solid var(--line);background:#fff;font:inherit;font-size:2rem;line-height:1;color:#0f6e74;cursor:pointer;display:grid;place-items:center;padding:0}
  .rn-pr b{min-width:20px;text-align:center;font-size:1.8rem}
  .rn-tot{display:flex;justify-content:space-between;align-items:baseline;margin-top:16px;font-size:1.5rem}.rn-tot b{font-size:2.4rem}
  .rn-v{display:flex;justify-content:space-between;gap:10px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:11px 14px;margin-top:6px;font-size:1.4rem}
  .rn-v span{min-width:0}.rn-v small{display:block;color:#8a8986;font-size:1.2rem}.rn-v b{white-space:nowrap}
  .rn-ci{background:#fff;border:1px solid var(--line);border-radius:16px;padding:6px 14px;margin-top:8px}
  .rn-ci>div{display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);font-size:1.45rem}.rn-ci>div:last-child{border-bottom:0}
  .rn-ok{color:#2f9a6a;font-weight:700}.rn-mal{color:#a6402c;font-weight:700}
  .rn-big{font-size:2rem;text-align:center;font-weight:700;margin-top:10px}
  /* caja en efectivo que se arrastra (Isidora 13-12) */
  .rn-cjl>div span{min-width:0}.rn-cjl>div span small{display:block;color:#8a8986;font-size:1.15rem;margin-top:1px}.rn-cjl>div b{white-space:nowrap}
  .rn-cjl .rn-lk{display:block;padding:2px 0 0;font-size:1.2rem}
  .rn-cjl>div.rn-cjt{border-top:2px solid var(--ink);font-weight:700}.rn-cjt span{font-weight:700}.rn-cjt b{font-size:1.75rem}
  .rn-cj0{background:#fdf6ea;border:1px solid #f0d9b5;border-radius:14px;padding:12px 14px;font-size:1.4rem;line-height:1.4;margin-top:8px}
  .rn-cjb{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.rn-cjb .rn-hj{flex:1}
  .rn-cjf{background:#f6f5f2;border-radius:16px;padding:12px;margin-top:10px}.rn-cjf .rn-ch button{padding:9px 13px;font-size:1.35rem}
  .rn-cjd{text-align:center;font-size:1.6rem;min-height:1.2em;margin-top:8px}
  .rn-tx .rn-fh{color:#b5662b;font-weight:600}
  .rn-hj svg{width:18px;height:18px;vertical-align:-3px}
  .rn-o3{display:flex;align-items:center;gap:12px;width:100%;margin-top:8px;border:1.5px solid rgba(44,44,43,.12);background:#fff;border-radius:16px;padding:14px;font:inherit;color:#2C2C2B;text-align:left;cursor:pointer}
  .rn-o3 b{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:50%;background:#0f6e74;color:#fff;font-size:1.4rem}
  .rn-o3 span{flex:1;font-size:1.55rem;font-weight:600}.rn-o3 small{display:block;font-size:1.25rem;font-weight:400;color:#6d6c68;margin-top:2px}
  .rn-hj{border:1.5px solid #0f6e74;background:#fff;color:#0f6e74;border-radius:999px;font:inherit;font-weight:700;font-size:1.35rem;padding:10px 14px;cursor:pointer;white-space:nowrap}
  `;
  let auth = null, R = null, N = null, cargando = null, alCambiar = () => {}, elR = null, elN = null, tabN = 'aviso', verListas = false, verDev = false, nueva = null, CL = [];

  let demoPost = null; // vista previa (?demo=1&vista=notas): datos de ejemplo, no guarda nada
  async function post(body) {
    if (demoPost) return demoPost(body);
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, auth, body)) });
    let d; try { d = await r.json(); } catch (_) { throw new Error('No se pudo conectar. Intenta de nuevo.'); }
    if (!d.ok) throw new Error(d.error || 'Error');
    return d;
  }
  const KEY = 'storm-rn-datos';
  const guardarCache = () => { try { localStorage.setItem(KEY, JSON.stringify({ email: auth.email, R, N })); } catch (_) {} };
  const leerCache = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.email === auth.email) { R = c.R; N = c.N; CL = (R && R.clientes) || []; } } catch (_) {} };
  // Clientes (Isidora 25-11): la lista viene con las rentas; se guarda aparte porque los cobros no la repiten.
  const ponerR = d => { if (d && d.clientes) CL = d.clientes; else if (d) d.clientes = CL; R = d; };

  function montar(r, n, a, cb) {
    elR = r; elN = n; auth = a; alCambiar = cb || alCambiar;
    if (!document.getElementById('rn-css')) { const s = document.createElement('style'); s.id = 'rn-css'; s.textContent = CSS; document.head.appendChild(s); }
    leerCache(); pintar();
  }
  // sePuede (Isidora 13-12, se actualiza sola): si hay algo a medio escribir o una ventana abierta, no se repinta ahora (sí el aviso de nota nueva).
  let sinPintar = false;
  function cargar(sePuede) {
    if (!auth) return Promise.resolve();
    if (cargando) return cargando;
    cargando = Promise.all([post({ accion: 'rentas' }), post({ accion: 'notas' })])
      .then(([a, b]) => {
        const antes = JSON.stringify([R, N]); ponerR(a); N = b; guardarCache();
        if (JSON.stringify([R, N]) !== antes) sinPintar = true;
        if (sinPintar && (!sePuede || sePuede())) { sinPintar = false; pintar(); }
        alCambiar(); revisarNuevas();
      })
      .catch(() => {}).finally(() => { cargando = null; });
    return cargando;
  }

  // ---------- Nota nueva (Isidora 13-12): aparece al tiro, arriba de todo, hasta que se ve ----------
  // Cuenta como vista al abrir Notas. La primera vez en un equipo se dan por vistas las que ya había.
  const VKEY = 'storm-notas-vistas';
  const vistasLeer = () => { try { const v = JSON.parse(localStorage.getItem(VKEY) || 'null'); return v && v.email === auth.email ? v.ids : null; } catch (_) { return null; } };
  const vistasGuardar = ids => { try { localStorage.setItem(VKEY, JSON.stringify({ email: auth.email, ids: ids.slice(-400) })); } catch (_) {} };
  // Isidora (17-12): una respuesta de otra persona también sale como nueva (cuenta por nota + número de respuestas).
  const ultR = x => (x.respuestas || []).length ? x.respuestas[x.respuestas.length - 1] : null;
  const vkey = x => (x.respuestas || []).length ? x.id + '#' + x.respuestas.length : x.id;
  const porVer = () => N ? N.notas.filter(x => !x.lista && (ultR(x) ? !ultR(x).mia : !x.mia)) : [];
  const TIT0 = document.title;
  function marcarVistas() {
    if (!N || !auth) return;
    const v = vistasLeer() || []; vistasGuardar(v.concat(porVer().map(vkey).filter(id => !v.includes(id))));
    const b = document.querySelector('.rn-nueva'); if (b) b.remove(); document.title = TIT0;
  }
  const enNotas = () => !!(elN && !elN.hidden && elN.closest('[hidden]') === null && !document.hidden);
  function revisarNuevas() {
    if (!N || !auth) return;
    const v = vistasLeer(); if (!v) return marcarVistas();
    if (enNotas()) return marcarVistas();
    const nuevas = porVer().filter(x => !v.includes(vkey(x))), viejo = document.querySelector('.rn-nueva');
    document.title = nuevas.length ? '(' + nuevas.length + ') ' + TIT0 : TIT0;
    if (!nuevas.length) { if (viejo) viejo.remove(); return; }
    const x = nuevas[0], imp = nuevas.some(n => n.importante), firma = nuevas.map(vkey).join(), xr = ultR(x);
    if (viejo && viejo.dataset.f === firma) return;
    if (!viejo && navigator.vibrate) try { navigator.vibrate([120, 60, 120]); } catch (_) {}
    const w = viejo || document.createElement('div'); w.className = 'rn-nueva' + (imp ? ' imp' : ''); w.dataset.f = firma;
    w.innerHTML = `<button class='rn-nv' data-ver><b>${imp ? ICO.alerta : '📌'} ${nuevas.length === 1 ? (xr ? 'Respuesta a una nota' : imp ? 'Nota importante' : 'Nota nueva') : nuevas.length + ' notas nuevas'}${(xr ? xr.por : x.por) ? ' · ' + esc(xr ? xr.por : x.por) : ''}</b><span>${esc((t => t.length > 140 ? t.slice(0, 137) + '…' : t)(xr ? xr.texto : x.texto))}</span></button><button class='rn-nx' aria-label='Cerrar'>✕</button>`;
    w.querySelector('[data-ver]').onclick = () => { w.remove(); window.dispatchEvent(new CustomEvent('storm-ir', { detail: 'notas' })); };
    w.querySelector('.rn-nx').onclick = () => w.remove(); // se cierra, pero vuelve a salir si llega otra
    if (!viejo) document.body.appendChild(w);
  }
  async function hacer(acc, body, btn) {
    if (btn) { btn.disabled = true; btn.dataset.t = btn.innerHTML; btn.textContent = 'Guardando…'; }
    try { const d = await post(Object.assign({ accion: acc }, body)); if (acc === 'rentas' || acc === 'tienda') ponerR(d); else N = d; guardarCache(); pintar(); alCambiar(); return true; }
    catch (x) { if (btn) { btn.disabled = false; btn.innerHTML = btn.dataset.t; } alert(x.message); return false; }
  }
  const pintar = () => { pintarRentas(); pintarNotas(); };
  const clp = n => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n || 0)).toLocaleString('es-CL');
  const pagoT = p => p === 'Link de pago' ? 'Esperando link' : p;
  const debe = x => x.pago === 'Falta pagar' || x.pago === 'Link de pago';
  // Bono a favor del cliente (Isidora 25-12): la plata que le quedó a favor se usa en clases, rentas o tienda
  const bonosR = () => (R && R.bonos) || [];
  const bonoDe = (nombre, tel) => { const n = String(nombre || '').trim().toLowerCase(), t = wa(tel); if (n.length < 2 && !t) return null; return bonosR().find(b => b.nombre.trim().toLowerCase() === n || (t && wa(b.telefono) === t)) || null; };
  const bonoBtn = (b, on, usa, at) => `<button class='rn-bono${on ? ' on' : ''}' ${at}><span><b>Usar su bono a favor</b><small>${esc(b.nombre)} tiene ${clp(b.quedan)} a favor${on && usa ? ' · se usan ' + clp(usa) + (b.quedan > usa ? ', le quedan ' + clp(b.quedan - usa) : '') : ''} · vence el ${esc(fechaC(b.vence))}</small></span><i></i></button>`;
  const PAGOS = [['POS', 'POS'], ['Efectivo', 'Efectivo'], ['Transferencia', 'Transferencia']];

  // ---------- Rentas ----------
  const hoy = () => (R && R.hoy) || (N && N.hoy) || new Date().toISOString().slice(0, 10);
  const fechaC = f => { const [y, m, d] = f.split('-'); return DIAS[new Date(+y, m - 1, +d).getDay()] + ' ' + (+d) + '/' + (+m); };
  const queEs = x => [x.tablas ? x.tablas + (x.tablas === 1 ? ' tabla soft' : ' tablas soft') : '', x.fibras ? x.fibras + (x.fibras === 1 ? ' tabla de fibra' : ' tablas de fibra') : '', x.bodys ? x.bodys + (x.bodys === 1 ? ' bodyboard' : ' bodyboards') : '', x.trajes ? x.trajes + (x.trajes === 1 ? ' traje' : ' trajes') : ''].filter(Boolean).join(' y ');
  // Isidora (25-11): día completo puede ser por varios días (1 tabla × 3 días). La cantidad es de equipos; los días van aparte.
  const diasDe = x => x.tiempo === 'dia' ? Math.max(1, x.dias || 1) : 1;
  const tiempoT = (t, d) => t !== 'dia' ? 'Medio día' : (d || 1) > 1 ? d + ' días completos' : 'Día completo';
  const sumarD = (f, n) => { const [y, m, d] = f.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d + n)); return x.toISOString().slice(0, 10); };
  // Isidora (25-11): cada día de renta son 24 horas. Sale mié 13:30 por 3 días → vuelve sáb 13:30. Medio día vuelve el mismo día.
  const ahoraH = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const vuelve = (f, h, x) => x.tiempo === 'dia' ? { f: sumarD(f, diasDe(x)), h } : { f, h: '' };
  const vuelveT = v => (v.f === hoy() ? 'hoy' : v.f === sumarD(hoy(), 1) ? 'mañana ' + fechaC(v.f) : fechaC(v.f)) + (v.h ? ' ' + v.h : '');
  const hace = (f, h) => { if (f !== hoy()) return ''; const [a, b] = h.split(':').map(Number), d = new Date(), m = d.getHours() * 60 + d.getMinutes() - (a * 60 + b); return m < 60 ? ' (hace ' + Math.max(0, m) + ' min)' : ' (hace ' + Math.floor(m / 60) + ' h' + (m % 60 >= 30 ? ' y media' : '') + ')'; };
  const afuera = () => R ? R.rentas.filter(x => !x.devuelta) : [];
  const tarde = x => { if (x.devuelta) return false; const v = vuelve(x.fecha, x.hora, x); return v.h ? v.f + ' ' + v.h < hoy() + ' ' + ahoraH() : v.f < hoy(); };
  function tarjeta(x) {
    const t = tarde(x), wl = wa(x.telefono);
    const msg = encodeURIComponent('Hola ' + x.nombre.split(' ')[0] + ', te escribimos de Storm por ' + (x.bodys ? ((x.tablas || x.fibras || x.trajes) ? 'el equipo' : x.bodys > 1 ? 'los bodyboards' : 'el bodyboard') : (x.tablas || x.fibras) && x.trajes || (x.tablas && x.fibras) ? 'el equipo' : (x.tablas || x.fibras) ? ((x.tablas || x.fibras) > 1 ? 'las tablas' : 'la tabla') : (x.trajes > 1 ? 'los trajes' : 'el traje')) + ' que arrendaste. ¿A qué hora lo traes? 🌊');
    return `<div class='rn-c${t ? ' tarde' : ''}${x.devuelta ? ' vuelta' : ''}'>
      <div class='rn-top'><div class='rn-ic'>${x.tablas ? `<i>${ICO.tabla}${x.tablas > 1 ? `<b>${x.tablas}</b>` : ''}</i>` : ''}${x.fibras ? `<i class='fib'>${ICO.tabla}${x.fibras > 1 ? `<b>${x.fibras}</b>` : ''}</i>` : ''}${x.bodys ? `<i>${ICO.body}${x.bodys > 1 ? `<b>${x.bodys}</b>` : ''}</i>` : ''}${x.trajes ? `<i>${ICO.traje}${x.trajes > 1 ? `<b>${x.trajes}</b>` : ''}</i>` : ''}</div>
        <div class='rn-tx'><b>${esc(x.nombre)}</b><small>${esc(queEs(x))} · ${tiempoT(x.tiempo, diasDe(x))}</small>
          <small>${x.devuelta ? 'Salió ' + esc(x.hora) + ' · volvió ' + esc(x.devueltaHora) : (x.fecha === hoy() ? 'Salió hoy ' + esc(x.hora) + (x.tiempo === 'dia' ? '' : hace(x.fecha, x.hora)) : 'Salió ' + fechaC(x.fecha) + ' ' + esc(x.hora)) + (x.tiempo === 'dia' ? ' · vuelve ' + vuelveT(vuelve(x.fecha, x.hora, x)) : '')}${x.por ? ' · anotó ' + esc(x.por) : ''}</small>
          ${x.nota ? `<small class='rn-nt'>${esc(x.nota)}</small>` : ''}${!x.firmada && !x.devuelta ? `<small class='rn-fh'>Falta firmar la hoja</small>` : ''}</div>
        ${t ? `<span class='rn-tag tarde'>No ha vuelto</span>` : debe(x) ? `<span class='rn-tag debe'>${x.pago === 'Link de pago' ? 'Esperando pago' : 'Falta pagar'}</span>` : `<span class='rn-tag'>${esc(pagoT(x.pago))}${x.monto + (x.aparte || 0) ? ' ' + clp(x.monto + (x.aparte || 0)) : ''}</span>`}</div>
      ${x.devuelta ? `<div class='rn-acc'>${x.firmada ? `<button class='rn-lk' data-verhoja='${esc(x.id)}'>Ver hoja</button>` : ''}<button class='rn-lk' data-op='deshacer' data-id='${esc(x.id)}'>No ha vuelto (deshacer)</button></div>`
        : `<div class='rn-acc'><button class='rn-vol' data-op='devuelta' data-id='${esc(x.id)}'>${ICO.ok}Volvió</button>${debe(x) ? `<button class='rn-pg' data-pagar='${esc(x.id)}'>Pagó</button>` : ''}${x.firmada ? '' : `<button class='rn-hj' data-firmar='${esc(x.id)}'>Hoja de renta</button>`}${wl ? `<a class='rn-wa' href='https://wa.me/${wl}?text=${msg}' target='_blank' rel='noopener' aria-label='WhatsApp'>${ICO.wa}</a>` : ''}</div>
          <div class='rn-acc' style='margin-top:4px'>${x.firmada ? `<button class='rn-lk' data-verhoja='${esc(x.id)}'>Ver hoja</button>` : ''}${x.pago !== 'Link de pago' ? `<button class='rn-lk' data-editar='${esc(x.id)}'>Editar</button>` : ''}<button class='rn-lk rojo' data-op='borrar' data-id='${esc(x.id)}'>Borrar (me equivoqué)</button></div>`}
    </div>`;
  }
  // Links de pago esperando (y los pagados de hoy)
  function linksH() {
    const L = (R && R.links) || []; if (!L.length) return '';
    return `<p class='rn-h'>Links de pago</p>` + L.map(l => `<div class='rn-li${l.estado === 'pagada' ? ' ok' : ''}'>
      <div class='rn-lt'><span><b>${esc(l.nombre || l.partes[0] || 'Link de pago')}</b><small>${esc(l.partes.join(' · '))}</small></span><em>${clp(l.total)}</em></div>
      ${l.estado === 'pagada' ? `<p class='rn-lok'>✓ Pagado · ${esc(l.medio)}</p>`
        : `<div class='rn-acc'><span class='rn-tag debe'>Esperando pago</span><a class='rn-wa' href='https://wa.me/${wa(l.telefono)}?text=${encodeURIComponent(msgLink(l))}' target='_blank' rel='noopener' aria-label='Mandar por WhatsApp'>${ICO.wa}</a><button class='rn-lk' data-lk='copiar' data-r='${esc(l.ref)}'>Copiar</button><button class='rn-lk' data-lk='revisar' data-r='${esc(l.ref)}'>¿Ya pagó?</button><button class='rn-lk rojo' data-lk='anular' data-r='${esc(l.ref)}'>Anular</button></div>`}
    </div>`).join('');
  }
  async function accionLink(op, ref, b) {
    const l = ((R && R.links) || []).find(x => x.ref === ref); if (!l) return;
    if (op === 'copiar') return copiar(l.link, b);
    if (op === 'anular' && !confirm('¿Anular este link? Ya no se podrá pagar.')) return;
    const t = b.textContent; b.disabled = true; b.textContent = op === 'revisar' ? 'Revisando…' : 'Anulando…';
    try { const d = await post({ accion: 'link', op, ref }); R.links = d.links; const y = d.links.find(x => x.ref === ref); if (op === 'revisar' && y && y.estado !== 'pagada') alert('Todavía no aparece pagado.'); await cargar(); }
    catch (x) { alert(x.message); } finally { b.disabled = false; b.textContent = t; }
  }
  function pintarRentas() {
    if (!elR) return;
    if (!R) { elR.innerHTML = `<div class='rn'><div class='pn-skel'></div><div class='pn-skel'></div></div>`; return; }
    const af = afuera().sort((a, b) => (tarde(b) - tarde(a)) || ((a.fecha + a.hora) < (b.fecha + b.hora) ? -1 : 1));
    const dev = R.rentas.filter(x => x.devuelta).sort((a, b) => (a.fecha + a.hora) < (b.fecha + b.hora) ? 1 : -1);
    const devHoy = dev.filter(x => x.fecha === hoy());
    const mes = R.rentas.filter(x => x.fecha.slice(0, 7) === hoy().slice(0, 7));
    const sum = (l, k, t) => l.filter(x => !t || x.tiempo === t).reduce((s, x) => s + (x[k] || 0) * diasDe(x), 0); // día completo cuenta cada día
    const nT = af.reduce((s, x) => s + x.tablas + (x.fibras || 0), 0), nB = af.reduce((s, x) => s + (x.bodys || 0), 0), nJ = af.reduce((s, x) => s + x.trajes, 0);
    const vHoy = (R.ventas || []).filter(v => v.fecha === hoy());
    let h = `<div class='rn'><div class='rn-2'><button class='rn-go' data-rnnueva>${sv("<path d='M12 5v14M5 12h14'/>")}Nueva renta</button><button class='rn-go sec' data-tienda>${ICO.carro}Cobrar</button></div>
      ${veranoAbierto() ? `<button class='rn-go ver' data-verano>${ICO.sol}Inscribir en Verano</button>` : ''}
      <button class='rn-go anu' data-anual>${ICO.tabla}Día Academia Anual</button>
      ${veranoHoy()}
      ${linksH()}
      <p class='rn-h'>Tablas</p>${stockLinea()}
      <p class='rn-h'>Afuera ahora ${af.length ? `<em>${[nT ? nT + (nT === 1 ? ' tabla' : ' tablas') : '', nB ? nB + (nB === 1 ? ' body' : ' bodys') : '', nJ ? nJ + (nJ === 1 ? ' traje' : ' trajes') : ''].filter(Boolean).join(' · ')}</em>` : ''}</p>
      ${af.length ? af.map(tarjeta).join('') : `<div class='rn-vacio'>No hay tablas ni trajes afuera. 🌊</div>`}`;
    const otras = verDev ? dev : devHoy;
    h += `<p class='rn-h gris'>${verDev ? 'Volvieron (últimos 30 días)' : 'Volvieron hoy'}</p>` + (otras.length ? otras.map(tarjeta).join('') : `<div class='rn-vacio'>Todavía nada.</div>`)
      + (dev.length > devHoy.length || verDev ? `<button class='rn-lk' data-verdev>${verDev ? 'Ver solo las de hoy' : 'Ver días anteriores'}</button>` : '');
    h += `<p class='rn-h gris'>Este mes</p><div class='rn-res'>
      <div><b>${sum(mes, 'tablas', 'medio') + sum(mes, 'fibras', 'medio') + sum(mes, 'bodys', 'medio')}</b><span>tablas medio día</span></div><div><b>${sum(mes, 'tablas', 'dia') + sum(mes, 'fibras', 'dia') + sum(mes, 'bodys', 'dia')}</b><span>tablas día completo</span></div>
      <div><b>${sum(mes, 'trajes', 'medio')}</b><span>trajes medio día</span></div><div><b>${sum(mes, 'trajes', 'dia')}</b><span>trajes día completo</span></div></div>
      <p class='rn-h'>Vendido hoy ${vHoy.length ? `<em>${clp(vHoy.reduce((a, v) => a + v.monto, 0))}</em>` : ''}</p>
      ${vHoy.length ? vHoy.map(v => `<div class='rn-v'><span>${esc(v.detalle)}<small>${esc(v.hora)} · ${esc(pagoT(v.pago))}${v.por ? ' · ' + esc(v.por) : ''}</small></span><b>${clp(v.monto)}</b></div>`).join('') + `<button class='rn-lk rojo' data-vborrar>Borrar una venta (me equivoqué)</button>` : `<div class='rn-vacio'>Todavía nada.</div>`}
      <p class='rn-h'>Cierre del día</p>
      <button class='rn-go' data-cierre style='margin-top:4px'>${ICO.ok}Cerrar el día</button>
      ${R.isidora ? `<button class='rn-go sec' data-retiro style='margin-top:8px'>Retiro de la caja (solo Isidora)</button>` : ''}
      <p style='font-size:1.2rem;color:#8a8986;margin:8px 2px 0'>Cobra en la máquina Tuu y anótalo aquí al tiro. Al final del día toca Cerrar el día.</p></div>`;
    elR.innerHTML = h;
    elR.querySelector('[data-rnnueva]').onclick = () => abrirNueva();
    elR.querySelector('[data-tienda]').onclick = () => abrirTienda();
    elR.querySelector('[data-stock]').onclick = () => abrirStock();
    const bv = elR.querySelector('[data-verano]'); if (bv) bv.onclick = () => abrirVerano();
    elR.querySelector('[data-anual]').onclick = () => abrirAnual();
    elR.querySelectorAll('[data-lk]').forEach(b => b.onclick = () => accionLink(b.dataset.lk, b.dataset.r, b));
    elR.querySelector('[data-cierre]').onclick = () => abrirCierre();
    const br = elR.querySelector('[data-retiro]'); if (br) br.onclick = () => abrirCierre(null, 'retiro');
    const vb = elR.querySelector('[data-vborrar]'); if (vb) vb.onclick = () => borrarVenta();
    const vd = elR.querySelector('[data-verdev]'); if (vd) vd.onclick = () => { verDev = !verDev; pintarRentas(); };
    elR.querySelectorAll('[data-op]').forEach(b => b.onclick = () => {
      if (b.dataset.op === 'borrar' && !confirm('¿Borrar esta renta? Úsalo solo si la anotaste por error.')) return;
      hacer('rentas', { op: b.dataset.op, id: b.dataset.id }, b);
    });
    elR.querySelectorAll('[data-pagar]').forEach(b => b.onclick = () => elegirPago(b.dataset.pagar));
    elR.querySelectorAll('[data-editar]').forEach(b => b.onclick = () => abrirNueva(b.dataset.editar));
    elR.querySelectorAll('[data-firmar]').forEach(b => b.onclick = () => firmarHoja([b.dataset.firmar]));
    elR.querySelectorAll('[data-verhoja]').forEach(b => b.onclick = () => verHoja(b.dataset.verhoja, b));
  }
  function elegirPago(id) {
    const rx = R && R.rentas.find(y => y.id === id); if (rx && bonoDe(rx.nombre, rx.telefono)) return abrirTienda({ sel: [id] }); // tiene bono a favor: se cobra en el carro, donde se usa
    const w = document.createElement('div'); w.className = 'rn-f';
    w.innerHTML = `<div><button class='rn-x' aria-label='Cerrar'>✕</button><h2>¿Cómo pagó?</h2><div class='rn-pm chico' style='margin-top:14px'>${[['POS', ICO.tarjeta], ['Efectivo', ICO.billete], ['Transferencia', ICO.banco]].map(([p, ic]) => `<button data-p='${p}'>${ic}<span>${p}</span></button>`).join('')}</div></div>`;
    document.body.appendChild(w);
    w.onclick = async e => { if (e.target === w || e.target.closest('.rn-x')) return w.remove(); const b = e.target.closest('[data-p]'); if (b && await hacer('rentas', { op: 'pago', id, pago: b.dataset.p }, b)) w.remove(); };
  }
  // Formulario de renta (lo usan Nueva renta y el carro de Cobrar)
  const rPR = () => (R && R.precios) || { tablas: { medio: 10000, dia: 20000 }, fibras: { medio: 20000, dia: 40000 }, bodys: { medio: 5000, dia: 10000 }, trajes: { medio: 10000, dia: 20000 } };
  const rHay = n => n.tablas + n.fibras + (n.bodys || 0) + n.trajes > 0;
  const rMonto = n => n.montoAMano ? Number(n.monto) || 0 : (n.tiempo && rHay(n) ? diasDe(n) * ['tablas', 'fibras', 'bodys', 'trajes'].reduce((t, k) => t + (n[k] || 0) * ((rPR()[k] || {})[n.tiempo] || 0), 0) : 0);
  const rQue = n => [n.tablas ? n.tablas + ' soft' : '', n.fibras ? n.fibras + ' fibra' : '', n.bodys ? n.bodys + ' body' : '', n.trajes ? n.trajes + (n.trajes === 1 ? ' traje' : ' trajes') : ''].filter(Boolean).join(' · ') + (diasDe(n) > 1 ? ' · ' + n.dias + ' días' : '');
  // Isidora (1-1-2027): no se puede rentar más de lo que hay adentro (inventario − lo que está afuera − lo ya puesto en este cobro).
  // Al editar una renta, lo que ya se lleva cuenta como disponible para ella.
  const EQK = { tablas: 'tablas', fibras: 'fibras', bodys: 'body', trajes: 'trajes' };
  let pendCarro = [];
  const quedan = (k, n) => { const s = stock(); let q = s[EQK[k]].adentro;
    if (n.id && R) { const x = R.rentas.find(y => y.id === n.id); if (x && !x.devuelta) q += x[k] || 0; }
    pendCarro.forEach(p => { if (p !== n) q -= p[k] || 0; }); return Math.max(0, q); };
  const rVacia = () => ({ tablas: 0, fibras: 0, bodys: 0, trajes: 0, tiempo: '', dias: 1, pago: '', nombre: '', telefono: '', nota: '', monto: '', montoAMano: false, editar: false });
  const rArriba = n => `<p class='rn-q' style='margin-top:4px'>¿Qué se lleva?</p>
        <div class='rn-st'>${[['tablas', 'Tabla soft', ICO.tabla], ['fibras', 'Tabla de fibra', ICO.tabla], ['bodys', 'Bodyboard', ICO.body], ['trajes', 'Traje', ICO.traje]].map(([k, t, ic]) => (q => `<div class='${n[k] ? 'on' : ''}${!q ? ' agot' : ''}'><i>${ic}</i><span>${t}<small>${!q ? 'No hay adentro' : n[k] >= q ? 'No quedan más adentro' : q + ' adentro'}</small></span><button data-m='${k}' aria-label='Menos'>−</button><b>${n[k]}</b><button data-p='${k}' aria-label='Más' ${n[k] >= q ? 'disabled' : ''}>+</button></div>`)(quedan(k, n))).join('')}</div>
        <p class='rn-q'>¿Cuánto tiempo?</p>
        <div class='rn-ch dos'>${[['medio', 'Medio día'], ['dia', 'Día completo']].map(([k, t]) => `<button class='${n.tiempo === k ? 'on' : ''}' data-t='${k}'>${t}</button>`).join('')}</div>
        ${n.tiempo === 'dia' ? `<div class='rn-st rn-dias'><div class='on'><span>¿Cuántos días?</span><button data-dm aria-label='Menos'>−</button><b>${n.dias}</b><button data-dp aria-label='Más'>+</button></div></div><p class='rn-vu'>${n.id ? 'Salió ' + (n.fecha === hoy() ? 'hoy' : fechaC(n.fecha)) + ' ' + esc(n.hora) : 'Sale hoy ' + ahoraH()} · vuelve ${vuelveT(n.id ? vuelve(n.fecha, n.hora, n) : vuelve(hoy(), ahoraH(), n))}</p>` : ''}`;
  const rQuien = n => `<p class='rn-q'>¿Quién arrienda?</p>
        <input id='rn-nom' class='rn-in' placeholder='Nombre (busca si ya es cliente)' autocomplete='off' value='${esc(n.nombre)}'>
        <div class='rn-cli' id='rn-cli'></div>
        <input id='rn-tel' class='rn-in' placeholder='WhatsApp (para avisarle si no vuelve)' inputmode='tel' autocomplete='off' value='${esc(n.telefono)}'>
        <input id='rn-nota' class='rn-in' placeholder='Nota (ej: tabla azul 8’0, traje talla M, dejó carnet o documento)' autocomplete='off' value='${esc(n.nota)}'>
        ${n.editar ? `<p class='rn-q'>Monto</p><input id='rn-monto' class='rn-in' inputmode='numeric' placeholder='Monto' value='${rMonto(n) || ''}'>` : `<button class='rn-lk' data-reditar style='display:block;margin:14px auto 0'>Cambiar el monto (descuento)</button>`}`;
  const rLeer = (w, n) => { const q = id => w.querySelector(id); if (q('#rn-nom')) { n.nombre = q('#rn-nom').value; n.telefono = q('#rn-tel').value; n.nota = q('#rn-nota').value; } if (q('#rn-monto')) { n.monto = q('#rn-monto').value.replace(/\D/g, ''); n.montoAMano = true; } };
  // Buscar cliente al escribir el nombre (como al agendar una clase): por nombre o teléfono. Al tocarlo se completa el WhatsApp.
  const solo = t => String(t || '').replace(/\D/g, '');
  function rClientes(w, alElegir) {
    const nom = w.querySelector('#rn-nom'), box = w.querySelector('#rn-cli'); if (!nom || !box) return;
    if (alElegir) { nom.onchange = alElegir; const tl = w.querySelector('#rn-tel'); if (tl) tl.onchange = alElegir; }
    const ver = () => {
      const q = nom.value.trim().toLowerCase(), qd = solo(q);
      const l = q.length < 2 ? [] : CL.filter(c => c.nombre.toLowerCase() !== q && (c.nombre.toLowerCase().includes(q) || (qd.length >= 4 && solo(c.telefono).includes(qd)))).slice(0, 5);
      box.innerHTML = l.map(c => `<button type='button' data-cli='${esc(c.nombre)}'><b>${esc(c.nombre)}</b>${c.telefono ? `<small>${esc(c.telefono)}</small>` : ''}</button>`).join('');
      if (l.length) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    nom.oninput = ver; nom.onfocus = ver;
    box.onclick = e => { const b = e.target.closest('[data-cli]'); if (!b) return; e.stopPropagation(); const c = CL.find(x => x.nombre === b.dataset.cli); if (!c) return;
      nom.value = c.nombre; const t = w.querySelector('#rn-tel'); if (t && !t.value.trim()) t.value = c.telefono || ''; box.innerHTML = ''; if (alElegir) alElegir(); };
  }
  /** Toques del formulario de renta (cantidades, tiempo, días, cambiar monto). true si lo atendió. */
  function rToque(w, n, b, repintar) {
    if (b.dataset.dm !== undefined || b.dataset.dp !== undefined) { rLeer(w, n); n.dias = Math.max(1, Math.min(14, (n.dias || 1) + (b.dataset.dm !== undefined ? -1 : 1))); if (!n.editar) n.montoAMano = false; repintar(); return true; }
    if (b.dataset.m || b.dataset.p) { rLeer(w, n); const k = b.dataset.m || b.dataset.p; if (b.dataset.p && n[k] >= quedan(k, n)) return true; n[k] = Math.max(0, Math.min(20, n[k] + (b.dataset.m ? -1 : 1))); if (!n.editar) n.montoAMano = false; repintar(); return true; }
    if (b.dataset.t) { rLeer(w, n); n.tiempo = b.dataset.t; if (!n.editar) n.montoAMano = false; repintar(); return true; }
    if (b.dataset.reditar !== undefined) { rLeer(w, n); n.monto = String(rMonto(n) || ''); n.montoAMano = true; n.editar = true; repintar(); const mm = w.querySelector('#rn-monto'); if (mm) { mm.focus(); mm.select(); } return true; }
    return false;
  }
  // Nueva renta (Isidora 24-11): misma forma que Cobrar. El monto sale solo según lo elegido, los botones de pago son parejos
  // y Guardar está siempre abajo. Si se cierra con algo elegido, pregunta antes de descartar; al guardar, confirma.
  // Isidora (30-11): Editar renta usa este mismo formulario, con los datos de la renta. Si ya pagó y el total sube, se elige cómo paga la diferencia.
  function abrirNueva(id) {
    const x = typeof id === 'string' && R && R.rentas.find(y => y.id === id); if (typeof id === 'string' && !x) return;
    pendCarro = [];
    const ya = x ? x.monto + (x.aparte || 0) : 0, debia = !x || debe(x);
    nueva = x ? Object.assign(rVacia(), { id: x.id, fecha: x.fecha, hora: x.hora, tablas: x.tablas, fibras: x.fibras || 0, bodys: x.bodys || 0, trajes: x.trajes, tiempo: x.tiempo, dias: diasDe(x), nombre: x.nombre, telefono: x.telefono || '', nota: x.nota || '', pago: debia ? x.pago : '' }) : rVacia();
    if (x && ya !== rMonto(nueva)) { nueva.monto = String(ya); nueva.montoAMano = true; }
    const hay = () => rHay(nueva), monto = () => rMonto(nueva), que = () => rQue(nueva), dif = () => debia ? 0 : monto() - ya;
    // Bono a favor (Isidora 25-12): si quien arrienda tiene uno, aparece ya marcado y paga la renta (o parte)
    let usaBono = true, bonoVisto = '', hechoV = null;
    const bonoN = () => x ? null : bonoDe(nueva.nombre, nueva.telefono);
    const conBono = () => { const b = bonoN(); return b && usaBono ? Math.min(b.quedan, monto()) : 0; };
    const cobra = () => monto() - conBono(), todoBono = () => conBono() > 0 && !cobra();
    const w = document.createElement('div'); w.className = 'rn-f'; document.body.appendChild(w);
    let listo = false;
    const cerrar = () => { rLeer(w, nueva); if (!x && !listo && (hay() || nueva.nombre.trim()) && !confirm('¿Descartar esta renta? No se ha guardado.')) return; w.remove(); };
    const MED = [['POS', 'POS', ICO.tarjeta], ['Efectivo', 'Efectivo', ICO.billete], ['Transferencia', 'Transferencia', ICO.banco], ['Falta pagar', 'Falta pagar', ICO.reloj, 'Paga al volver']];
    w.innerHTML = `<div class='rn-cart'><div class='rn-ch2 solo'><h2>${x ? 'Editar renta' : 'Nueva renta'}</h2><button class='rn-x' aria-label='Cerrar'>✕</button></div><div class='rn-cb'></div><div class='rn-cf'></div></div>`;
    const cb = w.querySelector('.rn-cb'), cf = w.querySelector('.rn-cf');
    function cuerpo() {
      const y = cb.scrollTop;
      const bn = bonoN(); bonoVisto = bn ? bn.id : '';
      if (todoBono()) nueva.pago = 'Bono'; else if (nueva.pago === 'Bono') nueva.pago = '';
      cb.innerHTML = `${rArriba(nueva)}
        ${todoBono() ? `<p class='rn-q'>Pago</p><p class='rn-bonok'>Queda pagada con su bono a favor</p>` : debia ? `<p class='rn-q'>${conBono() ? '¿Cómo paga lo que falta (' + clp(cobra()) + ')?' : '¿Cómo paga?'}</p>` : `<p class='rn-q'>Pago</p><p class='rn-vu' style='color:#8a8986;margin-top:0'>Ya pagó ${clp(ya)} con ${esc(x.pago)}</p>` + (dif() > 0 ? `<p class='rn-q'>¿Cómo paga la diferencia de ${clp(dif())}?</p>` : '')}
        ${!todoBono() && (debia || dif() > 0) ? `<div class='rn-pm chico'>${MED.map(([k, t, ic, sub]) => `<button class='${nueva.pago === k ? 'on' : ''}${sub ? ' ancho' : ''}' data-pg='${k}'>${ic}<span>${t}${sub ? `<small>${sub}</small>` : ''}</span></button>`).join('')}</div>` : ''}
        ${rQuien(nueva)}
        ${bn ? bonoBtn(bn, usaBono, conBono(), 'data-bnu') : ''}
        <p class='rn-err'></p>`;
      cb.scrollTop = y; rClientes(cb, () => { rLeer(w, nueva); const b = bonoN(); if ((b ? b.id : '') !== bonoVisto) cuerpo(); });
      const mm = cb.querySelector('#rn-monto'); if (mm) { mm.oninput = () => { nueva.monto = mm.value.replace(/\D/g, ''); nueva.montoAMano = true; pie(); }; if (!debia) mm.onchange = () => { rLeer(w, nueva); cuerpo(); }; }
      if (!debia && dif() <= 0) nueva.pago = '';
      pie();
    }
    function pie() {
      const ok = hay() && nueva.tiempo && (nueva.pago || (!debia && dif() <= 0)), m = cobra();
      const sub = !hay() ? 'Toca + en lo que se lleva' : !nueva.tiempo ? 'Elige medio día o día completo' : !debia && dif() > 0 && !nueva.pago ? 'Elige cómo paga la diferencia' : !debia && dif() <= 0 ? 'Pagado · ' + que() : todoBono() ? 'Pagada con su bono · ' + que() : !nueva.pago ? (conBono() ? 'Con bono ' + clp(conBono()) + ' · elige cómo paga el resto' : 'Elige cómo paga') : nueva.pago === 'Falta pagar' ? 'Paga al volver · ' + que() : (conBono() ? 'Con bono ' + clp(conBono()) + ' · ' : '') + que();
      cf.innerHTML = `<div class='rn-tt'><small>${esc(sub)}</small><b>${clp(m)}</b></div><button class='rn-go' data-guardar ${ok ? '' : 'disabled'}>Guardar</button>`;
    }
    function hecho() {
      listo = true;
      const hv = hechoV || { cobra: monto(), bono: 0 };
      const tag = nueva.pago === 'Bono' ? 'Pagada con su bono a favor' : (nueva.pago === 'Falta pagar' ? 'Falta pagar · se cobra al volver' : nueva.pago) + (hv.bono ? ' · y ' + clp(hv.bono) + ' con su bono' : '');
      w.innerHTML = `<div class='rn-cart rn-ok2'><div class='rn-cb'><div class='rn-big'>✓</div><h2>Renta guardada</h2><p>${clp(hv.cobra || hv.bono)} · ${esc(tag)}</p><p class='rn-res' style='text-align:center'>${esc(nueva.nombre.trim())} · ${esc(queEs(nueva))} · ${tiempoT(nueva.tiempo, diasDe(nueva))}${nueva.tiempo === 'dia' ? ' · vuelve ' + vuelveT(vuelve(hoy(), ahoraH(), nueva)) : ''}</p></div><div class='rn-cf'><button class='rn-go' data-fin>Listo</button></div></div>`;
      setTimeout(() => { if (w.isConnected) w.remove(); }, 2500);
    }
    cuerpo();
    w.onclick = async e => {
      if (e.target === w || e.target.closest('.rn-x')) return cerrar();
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.fin !== undefined) return w.remove();
      if (rToque(w, nueva, b, cuerpo)) return;
      if (b.dataset.pg) { rLeer(w, nueva); nueva.pago = b.dataset.pg; return cuerpo(); }
      if (b.dataset.bnu !== undefined) { rLeer(w, nueva); usaBono = !usaBono; return cuerpo(); }
      if (b.dataset.guardar !== undefined) {
        rLeer(w, nueva); const er = w.querySelector('.rn-err');
        if (!x && !monto() && nueva.pago !== 'Falta pagar') { er.textContent = 'Escribe el monto.'; return er.scrollIntoView({ block: 'center' }); }
        if (nueva.nombre.trim().length < 2) { er.textContent = 'Escribe el nombre de quien arrienda.'; const n = w.querySelector('#rn-nom'); n.scrollIntoView({ block: 'center' }); return n.focus(); }
        er.textContent = ''; b.disabled = true; b.textContent = 'Guardando…';
        try {
          const bid = conBono() ? bonoN().id : ''; hechoV = { cobra: cobra(), bono: conBono() };
          ponerR(await post(Object.assign({ accion: 'rentas', op: x ? 'editar' : 'nueva' }, nueva, { monto: String(monto()), bono: bid }))); guardarCache(); pintar(); alCambiar();
          if (x) { listo = true; return w.remove(); }
          if (R && R.nuevo && R.rentas.some(y => y.id === R.nuevo)) { listo = true; w.remove(); return firmarHoja([R.nuevo]); } // Isidora (6-12): al guardar, la hoja para que el cliente la firme
          hecho();
        } catch (x) { b.disabled = false; pie(); er.textContent = x.message; er.scrollIntoView({ block: 'center' }); }
      }
    };
  }

  // ---------- Hoja de renta (Isidora 6-12) ----------
  // Al guardar una renta aparece la hoja (renta/hoja.js, la misma que ve el cliente con el link). El cliente pone su RUT o pasaporte,
  // lee y firma con el dedo. Isidora (7-12): igual que la ficha de la clase, 3 opciones: 1) llenar la hoja aquí (en el celular o tablet
  // de recepción), 2) la llenó en papel (hoja impresa), 3) mandar el link por WhatsApp.
  // Mientras no la firme, la tarjeta dice "Falta firmar la hoja".
  async function linkHoja(id) { return (await post({ accion: 'rentas', op: 'linkhoja', id })).link; }
  async function mandarLink(x, como, b) {
    const t = b.innerHTML; b.disabled = true;
    try {
      const l = await linkHoja(x.id), msg = 'Hola ' + x.nombre.split(' ')[0] + ', antes de entregarte el equipo de Storm lee y firma la hoja de renta aquí: ' + l;
      if (como === 'wa') { const n = wa(x.telefono); window.open(n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(msg) : 'https://wa.me/?text=' + encodeURIComponent(msg), '_blank'); }
      else { await (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).catch(() => prompt('Copia el link:', l)); b.textContent = '✓ Copiado'; setTimeout(() => { b.innerHTML = t; }, 1800); }
    } catch (y) { alert(y.message); } finally { b.disabled = false; }
  }
  function firmarHoja(cola) {
    const id = cola[0], x = R && R.rentas.find(y => y.id === id); if (!x) return;
    const w = document.createElement('div'); w.className = 'rn-f'; document.body.appendChild(w);
    const nom = x.nombre.split(' ')[0];
    let listo = false, H = null;
    const siguiente = () => { const resto = cola.slice(1); if (resto.length) firmarHoja(resto); };
    // Paso 1: cómo la llena (las 3 opciones, igual que la ficha de la clase)
    function opciones() {
      H = null;
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2 solo'><h2>Hoja de renta</h2><button class='rn-x' aria-label='Cerrar'>✕</button></div><div class='rn-cb'>
        <p class='rn-vu' style='margin:10px 0 0;color:#6d6c68;font-weight:400'>${esc(nom)} tiene que firmar la hoja antes de llevarse el equipo. ¿Cómo la llena?</p>
        <button class='rn-o3' data-llenar><b>1</b><span>Llenar la hoja aquí<small>En este celular o tablet, firma con el dedo</small></span></button>
        <button class='rn-o3' data-papel><b>2</b><span>Llenó la hoja en papel<small>Firmó la hoja impresa</small></span></button>
        <button class='rn-o3' data-lwa><b>3</b><span>Mandar link por WhatsApp<small>La llena y firma en su celular</small></span></button>
        <button class='rn-lk' data-lcp style='display:block;margin:4px 0 0 56px'>Copiar link</button>
        <p class='rn-err'></p>
        <button class='rn-lk' data-despues style='display:block;margin:6px auto 0;color:#8a8986'>Después</button>
        </div></div>`;
    }
    // Paso 2 (opción 2): la hoja con firma con el dedo
    function llenar() {
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2 solo'><button class='rn-back' data-volver aria-label='Volver'>‹</button><h2>Hoja de renta</h2><button class='rn-x' aria-label='Cerrar'>✕</button></div><div class='rn-cb'>
        <p class='rn-vu' style='margin:10px 0 0;color:#6d6c68;font-weight:400'>Pásale el celular a ${esc(nom)} para que lo lea, complete y firme con el dedo.</p>
        <div class='rh-cuerpo'></div><p class='rn-err'></p></div><div class='rn-cf'></div></div>`;
      const cf = w.querySelector('.rn-cf');
      const pie = () => { const m = H.falta(); cf.innerHTML = `<div class='rn-tt'><small>${esc(m || 'Listo para guardar')}</small><b style='font-size:1.6rem'>${esc(nom)}</b></div><button class='rn-go' data-guardar ${m ? 'disabled' : ''}>Guardar</button>`; };
      H = StormHoja.montar(w.querySelector('.rh-cuerpo'), x, (R && R.hoja) || {}, () => pie()); pie();
    }
    function fin(txt) {
      listo = true; const resto = cola.slice(1), sig = resto.length && R.rentas.find(y => y.id === resto[0]);
      w.innerHTML = `<div class='rn-cart rn-ok2'><div class='rn-cb'><div class='rn-big'>✓</div><h2>${esc(txt)}</h2><p>${esc(x.nombre)}</p><p class='rn-res' style='text-align:center'>Ya puedes entregar el equipo.</p></div><div class='rn-cf'><button class='rn-go' data-fin>${sig ? 'Siguiente hoja: ' + esc(sig.nombre.split(' ')[0]) : 'Listo'}</button></div></div>`;
      w.onclick = e => { if (e.target === w || e.target.closest('[data-fin]')) { w.remove(); siguiente(); } };
    }
    // Isidora (8-12): firmando, la hoja a veces se cerraba sola: solo se cierra tocando afuera si el toque también empezó afuera.
    let afuera = false; w.addEventListener('pointerdown', e => { afuera = e.target === w; });
    w.onclick = async e => {
      const er = w.querySelector('.rn-err');
      if ((e.target === w && afuera) || e.target.closest('.rn-x')) { if (!listo && H && H.empezada() && !confirm('¿Salir sin guardar la hoja? La renta queda guardada.')) return; w.remove(); return siguiente(); }
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.volver !== undefined) { if (H && H.empezada() && !confirm('¿Volver sin guardar la hoja?')) return; return opciones(); }
      if (b.dataset.lwa !== undefined) return mandarLink(x, 'wa', b);
      if (b.dataset.lcp !== undefined) return mandarLink(x, 'copiar', b);
      if (b.dataset.llenar !== undefined) return llenar();
      if (b.dataset.despues !== undefined) { w.remove(); return siguiente(); }
      if (b.dataset.papel !== undefined) {
        if (!confirm('¿' + nom + ' firmó la hoja impresa?')) return;
        b.disabled = true;
        try { ponerR(await post({ accion: 'rentas', op: 'papel', id: x.id })); guardarCache(); pintar(); alCambiar(); return fin('Hoja en papel anotada'); }
        catch (y) { b.disabled = false; er.textContent = y.message; }
      }
      if (b.dataset.guardar !== undefined) {
        const m = H.falta(); if (m) { er.textContent = m + '.'; return; }
        b.disabled = true; b.textContent = 'Guardando…'; er.textContent = '';
        try { ponerR(await post(Object.assign({ accion: 'rentas', op: 'firmar', id: x.id }, H.datos()))); guardarCache(); pintar(); alCambiar(); fin('Hoja firmada'); }
        catch (y) { b.disabled = false; b.textContent = 'Guardar'; er.textContent = y.message; er.scrollIntoView({ block: 'center' }); }
      }
    };
    opciones();
  }
  async function verHoja(id, btn) {
    const t = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Abriendo…'; }
    let H; try { H = (await post({ accion: 'rentas', op: 'hoja', id })).hoja; } catch (y) { alert(y.message); return; } finally { if (btn) { btn.disabled = false; btn.textContent = t; } }
    const x = (R && R.rentas.find(y => y.id === id)) || {};
    const w = hoja(`<h2>Hoja de renta</h2>${StormHoja.vista(H, x.nombre)}`);
    w.onclick = e => { if (e.target === w || e.target.closest('.rn-x')) w.remove(); };
  }

  // ---------- Tienda (Isidora 23-11): se anota qué se vendió al cobrar ----------
  function hoja(html) { const w = document.createElement('div'); w.className = 'rn-f'; w.innerHTML = `<div><button class='rn-x' aria-label='Cerrar'>✕</button>${html}</div>`; document.body.appendChild(w); return w; }
  // Cobrar (Isidora 24-11): un solo carro con productos de la tienda y rentas.
  // Isidora (25-11): las clases NO van en este carro. Desde diciembre hay una máquina para lo afecto a IVA (rentas y tienda)
  // y otra exenta (clases): las clases se cobran desde la clase misma (Pagó o Link de pago), nunca junto con rentas y tienda.
  // Paso 1: armar el carro (buscador, productos con un toque, total siempre visible abajo). Paso 2: cómo paga (POS, efectivo
  // o transferencia). Al guardar se confirma; si se cierra con cosas en el carro, pregunta antes de descartar.
  function abrirTienda(opt) {
    opt = opt || {};
    const v = { cant: {}, sel: new Set(opt.sel || []), ops: null, nr: [], rn: null, paso: 'carro', otro: false, dano: false, q: '', od: '', om: '' };
    pendCarro = v.nr; // lo que ya está en este cobro no queda adentro
    const w = document.createElement('div'); w.className = 'rn-f'; document.body.appendChild(w);
    const num = t => Number(String(t || '').replace(/\D/g, '')) || 0;
    const sinT = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const prods = () => R.productos || [];
    const enCarro = () => prods().filter(x => v.cant[x.id]);
    const opsSel = () => (v.ops || []).filter(o => v.sel.has(o.id));
    const total = () => enCarro().reduce((t, x) => t + x.precio * v.cant[x.id], 0) + (v.otro ? num(v.om) : 0) + opsSel().reduce((t, o) => t + o.monto, 0) + v.nr.reduce((t, n) => t + rMonto(n), 0);
    const lleno = () => total() > 0;
    const cerrar = () => { if (v.paso === 'renta') rLeer(w, v.rn); if (v.paso !== 'listo' && (lleno() || (v.paso === 'renta' && rHay(v.rn))) && !confirm('¿Descartar este cobro? No se ha guardado.')) return; w.remove(); };
    post({ accion: 'link', op: 'opciones' }).then(d => { v.ops = (d.opciones || []).filter(o => o.tipo === 'renta'); if (v.paso === 'carro') cuerpo(); pie(); }).catch(() => { v.ops = []; if (v.paso === 'carro') cuerpo(); });
    // --- paso 1: el carro ---
    const fila = (k, nombre, sub, monto, n) => `<div class='rn-ci2'><span>${esc(nombre)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${n != null ? `<button data-m='${k}' aria-label='Uno menos'>−</button><b>${n}</b><button data-p='${k}' aria-label='Uno más'>+</button>` : `<button data-qs='${k}' aria-label='Quitar'>✕</button>`}<em>${clp(monto)}</em></div>`;
    function cuerpo() {
      const b = w.querySelector('.rn-cb'); if (!b) return;
      const q = sinT(v.q).trim(), lista = prods().filter(x => !q || sinT(x.nombre).includes(q));
      const libres = (v.ops || []).filter(o => !v.sel.has(o.id) && (!q || sinT(o.detalle + ' ' + o.sub).includes(q)));
      const items = enCarro().map(x => fila(x.id, x.nombre, '', x.precio * v.cant[x.id], v.cant[x.id])).join('') + opsSel().map(o => fila(o.id, o.detalle, o.sub, o.monto)).join('') + v.nr.map((n, i) => fila('nr' + i, 'Renta · ' + n.nombre.trim(), rQue(n).replace(/ · \d+ días$/, '') + ' · ' + tiempoT(n.tiempo, diasDe(n)).toLowerCase(), rMonto(n))).join('')
        + (v.otro && num(v.om) ? fila('otro', v.od || (v.dano ? 'Cobro por daño' : 'Otro'), v.dano ? 'Cobro por daño' : '', num(v.om)) : '');
      b.innerHTML = `${items ? `<p class='rn-q' style='margin-top:4px'>En el cobro</p><div class='rn-cl'>${items}</div>` : ''}
        <p class='rn-q'>Rentas</p><div class='rn-sp'><button data-rnueva class='nueva'><span>Renta nueva<small>Ármala aquí y se guarda al cobrar</small></span><i>+</i></button></div>
        ${libres.length ? `<p class='rn-q' style='margin-top:10px'>Sin pagar</p><div class='rn-sp'>${libres.map(o => `<button data-op='${esc(o.id)}'><span>${esc(o.detalle)}<small>${esc(o.sub)}</small></span><b>${clp(o.monto)}</b><i>+</i></button>`).join('')}</div>` : !v.ops ? `<div class='pn-skel' style='height:52px;margin-top:10px'></div>` : ''}
        <p class='rn-q'>Tienda</p>
        <div class='rn-pg2'>${lista.map(x => `<button data-p='${esc(x.id)}' class='${v.cant[x.id] ? 'on' : ''}'><span>${esc(x.nombre)}</span><small>${clp(x.precio)}</small>${v.cant[x.id] ? `<i>${v.cant[x.id]}</i>` : ''}</button>`).join('')}
          ${!q || 'otro'.includes(q) ? `<button data-otro class='${v.otro ? 'on' : ''}'><span>Otro monto</span><small>Escribe el monto</small></button>` : ''}</div>
        ${!lista.length && !libres.length ? `<div class='rn-vacio'>No hay nada con “${esc(v.q)}”. Usa Otro monto.</div>` : ''}
        ${v.otro ? `<div class='rn-otro'><input id='rn-od' class='rn-in' placeholder='${v.dano ? '¿Qué se rompió?' : '¿Qué es? (ej: parafina)'}' value='${esc(v.od)}'><input id='rn-om' class='rn-in' inputmode='numeric' placeholder='Monto' value='${esc(v.om)}'>
          <button class='rn-lk' data-dano>${v.dano ? '☑' : '☐'} Es un cobro por daño de algo arrendado</button></div>` : ''}
        ${R.admin ? `<button class='rn-lk' data-editar style='display:block;margin:14px auto 0'>Editar productos y precios</button>` : ''}`;
      const od = b.querySelector('#rn-od'), om = b.querySelector('#rn-om');
      if (od) od.oninput = () => { v.od = od.value; };
      if (om) { om.oninput = () => { v.om = om.value.replace(/\D/g, ''); pie(); }; om.onblur = () => cuerpo(); }
    }
    function pie() {
      const f = w.querySelector('.rn-cf'); if (!f) return;
      const n = enCarro().reduce((t, x) => t + v.cant[x.id], 0) + opsSel().length + v.nr.length + (v.otro && num(v.om) ? 1 : 0);
      f.innerHTML = v.paso === 'carro' ? `<div class='rn-tt'><small>${n ? n + (n === 1 ? ' cosa' : ' cosas') : 'Toca lo que se cobra'}</small><b>${clp(total())}</b></div><button class='rn-go' data-cobrar ${lleno() ? '' : 'disabled'}>Cobrar</button>` : '';
    }
    function carro() {
      v.paso = 'carro';
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2'><h2>Cobrar</h2><button class='rn-x' aria-label='Cerrar'>✕</button>
        <input id='rn-bq' class='rn-in' type='search' placeholder='Buscar producto o renta' autocomplete='off' value='${esc(v.q)}'></div>
        <div class='rn-cb'></div><div class='rn-cf'></div></div>`;
      const bq = w.querySelector('#rn-bq'); bq.oninput = () => { v.q = bq.value; cuerpo(); };
      cuerpo(); pie();
    }
    // --- renta nueva dentro del carro ---
    function rentaPaso() {
      v.paso = 'renta'; const n = v.rn;
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2 solo'><button class='rn-back' data-volver aria-label='Volver'>‹</button><h2>Renta nueva</h2><button class='rn-x' aria-label='Cerrar'>✕</button></div><div class='rn-cb'></div><div class='rn-cf'></div></div>`;
      const cb = w.querySelector('.rn-cb'), cf = w.querySelector('.rn-cf');
      const pieR = () => { const ok = rHay(n) && n.tiempo; cf.innerHTML = `<div class='rn-tt'><small>${esc(!rHay(n) ? 'Toca + en lo que se lleva' : !n.tiempo ? 'Elige medio día o día completo' : rQue(n))}</small><b>${clp(rMonto(n))}</b></div><button class='rn-go' data-ragregar ${ok ? '' : 'disabled'}>${n.i != null ? 'Listo' : 'Agregar al cobro'}</button>`; };
      v.rpinta = () => { const y = cb.scrollTop; cb.innerHTML = rArriba(n) + rQuien(n) + `<p class='rn-err'></p>`; cb.scrollTop = y; rClientes(cb); const mm = cb.querySelector('#rn-monto'); if (mm) mm.oninput = () => { n.monto = mm.value.replace(/\D/g, ''); n.montoAMano = true; pieR(); }; pieR(); };
      v.rpinta();
    }
    // --- paso 2: cómo paga ---
    const resumen = () => enCarro().map(x => (v.cant[x.id] > 1 ? v.cant[x.id] + ' × ' : '') + x.nombre).concat(opsSel().map(o => o.detalle), v.nr.map(n => 'Renta · ' + n.nombre.trim()), v.otro && num(v.om) ? [v.od || 'Otro'] : []).join(' · ');
    // Bono a favor (Isidora 25-12): si alguien del cobro tiene bono, aparece ya marcado; si no, se puede elegir de quién es.
    const bonoC = () => v.bono ? bonosR().find(b => b.id === v.bono) || null : null;
    const conBonoC = () => { const b = bonoC(); return b ? Math.min(b.quedan, total()) : 0; };
    function pago(err) {
      v.paso = 'pago';
      if (!v.bonoVisto) { v.bonoVisto = true; const n = v.nr.map(x => [x.nombre, x.telefono]).concat(opsSel().map(o => [String(o.detalle || '').replace(/^Renta · /, ''), ''])).map(([a, b]) => bonoDe(a, b)).find(Boolean); v.bono = n ? n.id : ''; }
      const b = bonoC(), usa = conBonoC(), falta = total() - usa;
      const otros = !b && v.verBonos ? bonosR() : [];
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2'><button class='rn-back' data-volver aria-label='Volver'>‹</button><h2>${clp(falta)}</h2><button class='rn-x' aria-label='Cerrar'>✕</button><p class='rn-res'>${esc(resumen())}${usa ? ' · ' + clp(total()) + ' − bono ' + clp(usa) : ''}</p></div>
        <div class='rn-cb'>
        ${b ? bonoBtn(b, true, usa, 'data-bnq') : bonosR().length ? (v.verBonos ? `<p class='rn-q' style='margin-top:6px'>¿De quién es el bono a favor?</p><div class='rn-sp'>${otros.map(x => `<button data-bnel='${esc(x.id)}'><span>${esc(x.nombre)}<small>Vence el ${esc(fechaC(x.vence))}</small></span><b>${clp(x.quedan)}</b><i>+</i></button>`).join('')}</div>` : `<button class='rn-lk' data-bnver style='display:block;margin:8px auto 0'>¿Tiene bono a favor? Úsalo aquí</button>`) : ''}
        ${falta ? `<p class='rn-q' style='margin-top:6px'>${usa ? '¿Cómo paga lo que falta?' : '¿Cómo paga?'}</p>
        <div class='rn-pm'>${[['POS', 'POS', ICO.tarjeta], ['Efectivo', 'Efectivo', ICO.billete], ['Transferencia', 'Transferencia', ICO.banco]].map(([k, t, ic]) => `<button data-pg='${k}'>${ic}<span>${t}</span></button>`).join('')}</div>`
          : `<p class='rn-bonok'>Todo queda pagado con su bono a favor${b.quedan > usa ? ' (le quedan ' + clp(b.quedan - usa) + ')' : ''}.</p><button class='rn-go' data-pg='Bono' style='margin-top:12px'>Guardar</button>`}
        <p class='rn-err'>${esc(err || '')}</p></div><div class='rn-cf'></div></div>`;
    }
    function listo(medio) {
      v.paso = 'listo';
      w.innerHTML = `<div class='rn-cart rn-ok2'><div class='rn-cb'><div class='rn-big'>✓</div><h2>Cobro guardado</h2><p>${clp(v.totalOk)} · ${esc(medio)}</p><p class='rn-res' style='text-align:center'>${esc(v.resOk)}</p></div><div class='rn-cf'><button class='rn-go' data-fin>Listo</button></div></div>`;
      setTimeout(() => { if (w.isConnected && v.paso === 'listo') w.remove(); }, 2500);
    }
    const base = () => ({ items: Object.keys(v.cant).filter(k => v.cant[k]).map(id => ({ id, cant: v.cant[id] })), otroDetalle: v.otro && !v.dano ? v.od : '', otroMonto: v.otro && !v.dano ? v.om : '', danoDetalle: v.otro && v.dano ? v.od : '', danoMonto: v.otro && v.dano ? v.om : '', rentas: [...v.sel], nuevasRentas: v.nr.map(n => ({ tablas: n.tablas, fibras: n.fibras, bodys: n.bodys || 0, trajes: n.trajes, tiempo: n.tiempo, dias: n.dias, nombre: n.nombre, telefono: n.telefono, nota: n.nota, monto: String(rMonto(n)) })) });
    w.onclick = async e => {
      if (e.target === w || e.target.closest('.rn-x')) return cerrar();
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.fin !== undefined) return w.remove();
      if (v.paso === 'renta' && rToque(w, v.rn, b, v.rpinta)) return;
      if (b.dataset.volver !== undefined) { if (v.paso === 'renta') { rLeer(w, v.rn); if (v.rn.i == null && (rHay(v.rn) || v.rn.nombre.trim()) && !confirm('¿Descartar esta renta?')) return; } return carro(); }
      if (b.dataset.rnueva !== undefined) { v.rn = rVacia(); return rentaPaso(); }
      if (b.dataset.ragregar !== undefined) {
        const n = v.rn; rLeer(w, n); const er = w.querySelector('.rn-err');
        if (n.nombre.trim().length < 2) { er.textContent = 'Escribe el nombre de quien arrienda.'; const x = w.querySelector('#rn-nom'); x.scrollIntoView({ block: 'center' }); return x.focus(); }
        if (!rMonto(n)) { er.textContent = 'Escribe el monto.'; return er.scrollIntoView({ block: 'center' }); }
        if (n.i != null) v.nr[n.i] = n; else v.nr.push(n);
        delete n.i; return carro();
      }
      if (b.dataset.p || b.dataset.m) { const k = b.dataset.p || b.dataset.m; v.cant[k] = Math.max(0, (v.cant[k] || 0) + (b.dataset.m ? -1 : 1)); cuerpo(); return pie(); }
      if (b.dataset.op) { v.sel.add(b.dataset.op); v.q = ''; const bq = w.querySelector('#rn-bq'); if (bq) bq.value = ''; cuerpo(); return pie(); }
      if (b.dataset.qs) { if (b.dataset.qs === 'otro') { v.otro = false; v.om = ''; v.od = ''; } else if (/^nr\d+$/.test(b.dataset.qs)) v.nr.splice(+b.dataset.qs.slice(2), 1); else v.sel.delete(b.dataset.qs); cuerpo(); return pie(); }
      if (b.dataset.otro !== undefined) { v.otro = !v.otro; cuerpo(); pie(); const om = w.querySelector('#rn-od'); if (om) om.focus(); return; }
      if (b.dataset.dano !== undefined) { v.dano = !v.dano; return cuerpo(); }
      if (b.dataset.editar !== undefined) { if (lleno() && !confirm('¿Descartar este cobro? No se ha guardado.')) return; w.remove(); return editarProductos(); }
      if (b.dataset.cobrar !== undefined) return pago();
      if (b.dataset.bnq !== undefined) { v.bono = ''; v.verBonos = false; return pago(); }
      if (b.dataset.bnver !== undefined) { v.verBonos = true; return pago(); }
      if (b.dataset.bnel) { v.bono = b.dataset.bnel; return pago(); }
      if (b.dataset.pg) {
        const usa = conBonoC(), bid = usa ? v.bono : '';
        w.querySelectorAll('button').forEach(x => x.disabled = true); b.innerHTML = 'Guardando…';
        v.totalOk = total() - usa || usa; v.resOk = resumen() + (usa ? ' · bono a favor ' + clp(usa) : '');
        try { ponerR(await post(Object.assign({ accion: 'tienda', op: 'venta', pago: b.dataset.pg, bono: bid }, base()))); guardarCache(); pintar(); alCambiar();
          const nv = ((R && R.nuevas) || []).filter(id => R.rentas.some(y => y.id === id)); // rentas nuevas del cobro: cada cliente firma su hoja
          if (nv.length) { v.paso = 'listo'; w.remove(); return firmarHoja(nv); }
          listo(b.dataset.pg === 'Bono' ? 'Pagado con bono a favor' : pagoT(b.dataset.pg)); }
        catch (x) { pago(x.message); }
      }
    };
    carro();
  }
  const msgLink = n => 'Hola' + (n.nombre ? ' ' + n.nombre.split(' ')[0] : '') + ', aquí puedes pagar en Storm (' + clp(n.total) + '): ' + n.link;
  function copiar(t, b) { const ok = () => { b.textContent = '✓ Copiado'; setTimeout(() => b.textContent = 'Copiar link', 1800); }; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(ok).catch(() => { prompt('Copia el link:', t); }); }
  function editarProductos() {
    const w = hoja('');
    const p = () => {
      w.firstChild.innerHTML = `<button class='rn-x' aria-label='Cerrar'>✕</button><h2>Productos de la tienda</h2><p style='font-size:1.3rem;color:#6d6c68;margin:0 0 6px'>Lo que aparece al anotar una venta.</p>
        ${(R.productos || []).map(x => `<div class='rn-v' data-pid='${esc(x.id)}'><span style='flex:1'><input class='rn-in' data-n value='${esc(x.nombre)}' style='margin:0 0 6px'><input class='rn-in' data-pr inputmode='numeric' value='${x.precio}' style='margin:0'></span><span style='display:flex;flex-direction:column;gap:4px'><button class='rn-pg' data-gd>Guardar</button><button class='rn-lk rojo' data-q>Quitar</button></span></div>`).join('')}
        <p class='rn-q'>Agregar producto</p><input class='rn-in' id='rn-nn' placeholder='Nombre (ej: Leash 7’)'><input class='rn-in' id='rn-np' inputmode='numeric' placeholder='Precio'>
        <button class='rn-go' data-add style='margin-top:12px'>Agregar</button><p class='rn-err'></p>`;
    };
    p();
    w.onclick = async e => {
      if (e.target === w || e.target.closest('.rn-x')) return w.remove();
      const b = e.target.closest('button'); if (!b) return; const er = w.querySelector('.rn-err'), fila = b.closest('[data-pid]');
      try {
        if (b.dataset.add !== undefined) R = await post({ accion: 'tienda', op: 'producto', nombre: w.querySelector('#rn-nn').value, precio: w.querySelector('#rn-np').value });
        else if (fila && b.dataset.gd !== undefined) R = await post({ accion: 'tienda', op: 'producto', id: fila.dataset.pid, nombre: fila.querySelector('[data-n]').value, precio: fila.querySelector('[data-pr]').value });
        else if (fila && b.dataset.q !== undefined) { if (!confirm('¿Quitar este producto de la lista?')) return; R = await post({ accion: 'tienda', op: 'quitar', id: fila.dataset.pid }); }
        else return;
        guardarCache(); p(); pintar();
      } catch (x) { er.textContent = x.message; }
    };
  }
  function borrarVenta() {
    const vHoy = (R.ventas || []).filter(v => v.fecha === hoy());
    const w = hoja(`<h2>¿Cuál borro?</h2>${vHoy.map(v => `<button class='rn-v' data-id='${esc(v.id)}' style='width:100%;font:inherit;cursor:pointer;text-align:left'><span>${esc(v.detalle)}<small>${esc(v.hora)} · ${esc(pagoT(v.pago))}</small></span><b>${clp(v.monto)}</b></button>`).join('')}`);
    w.onclick = async e => { if (e.target === w || e.target.closest('.rn-x')) return w.remove(); const b = e.target.closest('[data-id]'); if (b && confirm('¿Borrar esta venta?') && await hacer('tienda', { op: 'borrar', id: b.dataset.id }, b)) w.remove(); };
  }
  // ---------- Inscribir en Verano (Isidora 2-12) ----------
  // La recepcionista inscribe desde el PC y cobra con la máquina Tuu o en efectivo. El total lo calcula el programa del Verano
  // (mismos precios, códigos, hermanos y cupos que la web) y la inscripción queda en la planilla igual que una de la web.
  const VER_FIN = '2027-02-26';
  const VER_SEM = [['s1', '4-8 ene'], ['s2', '11-15 ene'], ['s3', '18-22 ene'], ['s4', '25-29 ene'], ['s5', '1-5 feb'], ['s6', '8-12 feb'], ['s7', '15-19 feb'], ['s8', '22-26 feb']];
  const VER_MES = [['m1', 'Enero'], ['m2', 'Febrero']];
  const VER_NIV = ['Kids', 'Iniciante', 'Progress', 'Intermedio', 'Avanzado', 'Federados'];
  const veranoAbierto = () => hoy() <= VER_FIN;
  function veranoHoy() {
    const l = ((R && R.verano) || []).filter(x => x.fecha === hoy()); if (!l.length) return '';
    return `<p class='rn-h'>Inscritos hoy en Verano <em>${clp(l.reduce((t, x) => t + x.monto, 0))}</em></p>` + l.map(x => `<div class='rn-v'><span>${esc(x.detalle)}<small>${esc(x.hora)} · ${esc(x.pago)}${x.por ? ' · ' + esc(x.por) : ''}</small></span><b>${clp(x.monto)}</b></div>`).join('');
  }
  let autTxt = null;
  const cargarAut = () => autTxt || (autTxt = new Promise(ok => { if (window.STORM_AUT) return ok(); const sc = document.createElement('script'); sc.src = '/autorizacion/textos.js?v=1'; sc.onload = sc.onerror = () => ok(); document.head.appendChild(sc); }));
  function abrirVerano() {
    const nino = () => ({ nombre: '', nac: '', nivel: '', modo: 'semana', semanas: [], meses: [], tabla: false, traje: false, salud: '' });
    const v = { ninos: [nino()], ap: { nombre: '', rut: '', telefono: '', correo: '', emergenciaNombre: '', emergenciaTel: '' }, codigo: '', paso: 'datos', c: null, pago: '', acepta: false, verDoc: false,
      clave: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), llenas: [] };
    const w = document.createElement('div'); w.className = 'rn-f'; document.body.appendChild(w);
    cargarAut();
    // Isidora 30-12: semana llena (tope en la pestaña Cupos de la planilla Verano) dice "Sin cupos" y no se puede elegir; el mes con una semana llena no aparece.
    const grupoDe = n => n.nivel === 'Federados' ? 'federados' : 'verano';
    const semLlena = (n, k) => v.llenas.includes(grupoDe(n) + '|' + k);
    const mesLleno = (n, m) => VER_SEM.filter((x, j) => (m === 'm1' ? j < 4 : j >= 4)).some(([k]) => semLlena(n, k));
    const ajustarCupos = () => v.ninos.forEach(n => {
      n.semanas = n.semanas.filter(k => !semLlena(n, k)); n.meses = n.meses.filter(m => !mesLleno(n, m));
      if (n.modo === 'mes' && !(n.nivel === 'Federados' ? ['m1'] : ['m1', 'm2']).some(m => !mesLleno(n, m))) n.modo = 'semana';
    });
    post({ accion: 'verano', op: 'cupos' }).then(r => {
      v.llenas = (r && r.llenas) || [];
      if (v.llenas.length && v.paso === 'datos' && w.isConnected) { leer(); ajustarCupos(); const cb = w.querySelector('.rn-cb'), t = cb ? cb.scrollTop : 0; datos(); const c2 = w.querySelector('.rn-cb'); if (c2) c2.scrollTop = t; }
    }).catch(() => {});
    const escrito = () => v.ninos.some(n => n.nombre.trim() || n.nivel) || v.ap.nombre.trim() || v.ap.correo.trim();
    const cerrar = () => { if (v.paso !== 'listo' && escrito() && !confirm('¿Descartar esta inscripción? No se ha guardado.')) return; w.remove(); };
    const fed = n => n.nivel === 'Federados';
    const inp = (id, val, ph, extra) => `<input class='rn-in' data-f='${id}' value='${esc(val)}' placeholder='${esc(ph)}'${extra || ''}>`;
    const payload = () => ({ alumnos: v.ninos.map(n => ({ nombre: n.nombre, nac: n.nac, nivel: n.nivel, modo: n.modo, semanas: fed(n) ? n.semanas.filter(s => ['s1', 's2', 's3', 's4'].includes(s)) : n.semanas, meses: fed(n) ? n.meses.filter(m => m === 'm1') : n.meses, tabla: !fed(n) && n.nivel !== 'Kids' && n.tabla, traje: !fed(n) && n.traje, salud: n.salud })),
      apoderado: { nombre: v.ap.nombre, rut: v.ap.rut, telefono: v.ap.telefono, emergenciaNombre: v.ap.emergenciaNombre, emergenciaTel: v.ap.emergenciaTel }, correo: v.ap.correo.trim(), codigo: v.codigo.trim() });
    function ninoH(n, i) {
      const sem = fed(n) ? VER_SEM.slice(0, 4) : VER_SEM, mes = (fed(n) ? VER_MES.slice(0, 1) : VER_MES).filter(([k]) => !mesLleno(n, k));
      return `<div class='rv-n'><div class='rv-hd'><p class='rn-q'>${v.ninos.length > 1 ? 'Niño o niña ' + (i + 1) : 'Niño o niña'}</p>${v.ninos.length > 1 ? `<button class='rn-lk rojo' data-quitar='${i}'>Quitar</button>` : ''}</div>
        ${inp('n' + i + '.nombre', n.nombre, 'Nombre y apellido', " autocomplete='off'")}
        <label class='rv-l'>Fecha de nacimiento</label><input class='rn-in' style='margin-top:0' type='date' data-f='n${i}.nac' value='${esc(n.nac)}' min='2005-01-01' max='2023-12-31'>
        <label class='rv-l'>Nivel</label><div class='rn-ch'>${VER_NIV.map(x => `<button class='${n.nivel === x ? 'on' : ''}' data-nv='${i}|${x}'>${x}</button>`).join('')}</div>
        <label class='rv-l'>¿Cuánto viene?</label><div class='rn-ch${mes.length ? ' dos' : ''}'><button class='${n.modo === 'semana' ? 'on' : ''}' data-modo='${i}|semana'>Por semana</button>${mes.length ? `<button class='${n.modo === 'mes' ? 'on' : ''}' data-modo='${i}|mes'>Mes completo</button>` : ''}</div>
        ${n.modo === 'semana' ? `<div class='rv-sem' style='margin-top:8px'>${sem.map(([k, t], j) => (semLlena(n, k) ? `<button class='lleno' disabled>Semana ${j + 1}<small>${t}</small><small class='sc'>Sin cupos</small></button>` : `<button class='${n.semanas.includes(k) ? 'on' : ''}' data-sem='${i}|${k}'>Semana ${j + 1}<small>${t}</small></button>`)).join('')}</div>`
          : `<div class='rn-ch dos' style='margin-top:8px'>${mes.map(([k, t]) => `<button class='${n.meses.includes(k) ? 'on' : ''}' data-mes='${i}|${k}'>${t}</button>`).join('')}</div>`}
        ${fed(n) ? `<p style='font-size:1.2rem;color:#8a8986;margin:6px 2px 0'>Federados: solo enero.</p>` : `<label class='rv-l'>Arrienda (opcional)</label><div class='rn-ch'>${n.nivel === 'Kids' ? '' : `<button class='${n.tabla ? 'on' : ''}' data-arr='${i}|tabla'>Tabla</button>`}<button class='${n.traje ? 'on' : ''}' data-arr='${i}|traje'>Traje</button></div>`}
        ${inp('n' + i + '.salud', n.salud, 'Salud o alergias (opcional)', " autocomplete='off'")}</div>`;
    }
    function datos(err) {
      v.paso = 'datos';
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2'><h2>Inscribir en Verano</h2><button class='rn-x' aria-label='Cerrar'>✕</button><p class='rv-sub'>Academia de Verano 2027 · lun, mar, jue y vie</p></div>
        <div class='rn-cb'>${v.ninos.map(ninoH).join('')}
          <button class='rn-go ter' data-otro>+ Otro hermano o hermana</button>
          <p class='rn-q'>Apoderado</p>
          <div class='rv-g'><div class='w'>${inp('ap.nombre', v.ap.nombre, 'Nombre y apellido', " autocomplete='off'")}</div>
            <div>${inp('ap.rut', v.ap.rut, 'RUT', " autocomplete='off'")}</div><div>${inp('ap.telefono', v.ap.telefono, 'Teléfono', " type='tel' autocomplete='off'")}</div>
            <div class='w'>${inp('ap.correo', v.ap.correo, 'Correo (le llega el comprobante y entra a Mi clase)', " type='email' autocomplete='off'")}</div></div>
          <p class='rn-q'>Contacto de emergencia</p>
          <div class='rv-g'><div>${inp('ap.emergenciaNombre', v.ap.emergenciaNombre, 'Nombre', " autocomplete='off'")}</div><div>${inp('ap.emergenciaTel', v.ap.emergenciaTel, 'Teléfono', " type='tel' autocomplete='off'")}</div></div>
          <p class='rn-q'>Código de descuento (si tiene)</p>
          ${inp('codigo', v.codigo, 'Ej: STORM-APELLIDO', " autocomplete='off' style='text-transform:uppercase'")}
          <p class='rn-err'>${esc(err || '')}</p></div>
        <div class='rn-cf'><div class='rn-tt'><small>${v.ninos.length === 1 ? '1 niño o niña' : v.ninos.length + ' niños'}</small></div><button class='rn-go' data-total>Ver total</button></div></div>`;
      if (err) { const e = w.querySelector('.rn-err'); e.scrollIntoView({ block: 'center' }); }
    }
    function leer() {
      w.querySelectorAll('[data-f]').forEach(el => { const [a, k] = el.dataset.f.split('.'); if (a === 'ap') v.ap[k] = el.value; else if (a === 'codigo') v.codigo = el.value; else { const n = v.ninos[+a.slice(1)]; if (n) n[k] = el.value; } });
    }
    function falta() {
      for (let i = 0; i < v.ninos.length; i++) {
        const n = v.ninos[i], q = v.ninos.length > 1 ? ' (niño o niña ' + (i + 1) + ')' : '';
        if (n.nombre.trim().split(/\s+/).length < 2) return ['n' + i + '.nombre', 'Escribe nombre y apellido' + q + '.'];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(n.nac)) return ['n' + i + '.nac', 'Falta la fecha de nacimiento' + q + '.'];
        if (!n.nivel) return ['', 'Elige el nivel' + q + '.'];
        if (!payload().alumnos[i][n.modo === 'mes' ? 'meses' : 'semanas'].length) return ['', 'Elige ' + (n.modo === 'mes' ? 'el mes' : 'al menos una semana') + q + '.'];
      }
      if (v.ap.nombre.trim().split(/\s+/).length < 2) return ['ap.nombre', 'Escribe nombre y apellido del apoderado.'];
      if (!v.ap.rut.trim()) return ['ap.rut', 'Falta el RUT del apoderado.'];
      if (v.ap.telefono.replace(/\D/g, '').length < 8) return ['ap.telefono', 'Revisa el teléfono del apoderado.'];
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.ap.correo.trim())) return ['ap.correo', 'Revisa el correo del apoderado.'];
      if (!v.ap.emergenciaNombre.trim() || v.ap.emergenciaTel.replace(/\D/g, '').length < 8) return [v.ap.emergenciaNombre.trim() ? 'ap.emergenciaTel' : 'ap.emergenciaNombre', 'Falta el contacto de emergencia (nombre y teléfono).'];
      return null;
    }
    const porNino = () => { const o = []; (v.c.lineas || []).forEach(l => { let x = o.find(y => y.alumno === l.alumno); if (!x) o.push(x = { alumno: l.alumno, nivel: l.nivel, periodos: [], monto: 0, arriendo: 0, desc: 0, tabla: l.tabla, traje: l.traje }); x.periodos.push(l.periodo.replace(/ \(.*\)/, '')); x.monto += l.monto; x.arriendo += l.arriendo; x.desc += l.descuento; }); return o; };
    function cobro(err) {
      v.paso = 'cobro';
      const c = v.c, ns = porNino(), acad = ns.reduce((t, x) => t + x.monto, 0), arr = ns.reduce((t, x) => t + x.arriendo, 0), gratis = c.total <= 0;
      // Isidora (7-12): en la Tuu el Verano va siempre exento y se anota "Inscripción Academia Verano semana X" con su valor
      const tuuTxt = 'Inscripción Academia Verano ' + [...new Set(ns.flatMap(x => x.periodos))].join(', ').replace(/Semana/g, 'semana');
      const listoOk = v.acepta && (gratis || v.pago);
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2'><button class='rn-back' data-volver aria-label='Volver'>‹</button><h2>${clp(c.total)}</h2><button class='rn-x' aria-label='Cerrar'>✕</button><p class='rv-sub'>${esc(ns.map(x => x.alumno.split(' ')[0]).join(' y '))} · Academia de Verano</p></div>
        <div class='rn-cb'><div class='rn-cl' style='padding:2px 14px;margin-top:8px'>
          ${ns.map(x => `<div class='rv-li'><span><b style='white-space:normal'>${esc(x.alumno)}</b><small>${esc(x.nivel)} · ${esc(x.periodos.join(', '))}${x.tabla || x.traje ? ' · arrienda ' + [x.tabla ? 'tabla' : '', x.traje ? 'traje' : ''].filter(Boolean).join(' y ') : ''}${x.desc ? ' · descuento ' + clp(x.desc) : ''}</small></span><b>${clp(x.monto + x.arriendo)}</b></div>`).join('')}
          ${c.codigo ? `<div class='rv-li'><span>${esc(/^HERMANOS/.test(c.codigo) ? 'Descuento hermanos 5%' : 'Código ' + c.codigo)}</span><b>✓</b></div>` : ''}</div>
          ${gratis ? `<div class='rv-tuu'>Sin cobro (beca completa). Solo toca Inscribir.</div>` : `<p class='rn-q'>¿Cómo paga?</p>
          <div class='rn-pm chico'>${[['POS', ICO.tarjeta], ['Efectivo', ICO.billete], ['Transferencia', ICO.banco, ' ancho']].map(([k, ic, c]) => `<button class='${v.pago === k ? 'on' : ''}${c || ''}' data-vp='${k}'>${ic}<span>${k}</span></button>`).join('')}</div>
          ${v.pago === 'Transferencia' ? `<div class='rv-tuu'>Datos para transferir ${clp(c.total)}:<br>Storm SpA · RUT 77.957.792-9<br>Banco de Chile · Cta. Vista 1367824213<br>contacto@stormsurf.cl<br>Revisa que la transferencia llegó. Después pásala por la máquina Tuu como efectivo, <b>exenta</b>, anotando <b>${esc(tuuTxt)}</b> · <b>${clp(c.total)}</b>, para que salga la boleta, y toca Inscribir.</div>` : v.pago ? `<div class='rv-tuu'>${v.pago === 'POS' ? 'Cobra' : 'Recibe el efectivo y pásalo'} en la máquina Tuu${v.pago === 'Efectivo' ? ' como efectivo' : ''}, siempre <b>exenta</b>, y anota:<br><b>${esc(tuuTxt)}</b> · <b>${clp(c.total)}</b><br>${v.pago === 'POS' ? 'Cuando salga aprobado, toca Inscribir.' : 'Entrega la boleta y toca Inscribir.'}</div>` : ''}`}
          <label class='rv-ok' style='margin-top:14px'><input type='checkbox' data-acepta ${v.acepta ? 'checked' : ''}><span>El apoderado acepta los términos de la Academia de Verano.</span></label>
          <p class='rn-err'>${esc(err || '')}</p></div>
        <div class='rn-cf'><div class='rn-tt'><small>${gratis ? 'Beca' : v.pago ? (v.pago === 'POS' ? 'Con POS' : v.pago === 'Efectivo' ? 'En efectivo' : 'Por transferencia') : 'Elige cómo paga'}</small><b>${clp(c.total)}</b></div><button class='rn-go' data-inscribir ${listoOk ? '' : 'disabled'}>Inscribir</button></div></div>`;
      if (err) w.querySelector('.rn-err').scrollIntoView({ block: 'center' });
    }
    function listo(r) {
      v.paso = 'listo';
      const ns = [...new Set((r.lineas || []).map(l => l.alumno))];
      w.innerHTML = `<div class='rn-cart rn-ok2'><div class='rn-cb'><div class='rn-big'>✓</div><h2>¡Inscrito en Verano!</h2><p>${esc(ns.join(' y '))}</p><p>${clp(r.total)}${r.total > 0 ? ' · ' + esc(v.pago) : ''}</p>
        <p class='rn-res' style='text-align:center'>Le llegó el comprobante a ${esc(r.correo || v.ap.correo)}. Con ese correo entra a Mi clase.</p></div><div class='rn-cf'><button class='rn-go' data-fin>Listo</button></div></div>`;
    }
    w.addEventListener('input', e => { const el = e.target.closest('[data-f]'); if (el) leer(); });
    w.addEventListener('change', e => { if (e.target.matches('[data-acepta]')) { v.acepta = e.target.checked; const b = w.querySelector('[data-inscribir]'); if (b) b.disabled = !(v.acepta && (v.c.total <= 0 || v.pago)); } else if (e.target.closest('[data-f]')) leer(); });
    w.onclick = async e => {
      if (e.target === w || e.target.closest('.rn-x')) return cerrar();
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.fin !== undefined) return w.remove();
      if (v.paso === 'datos') leer();
      const [i, val] = String(b.dataset.nv || b.dataset.modo || b.dataset.sem || b.dataset.mes || b.dataset.arr || '').split('|'), n = v.ninos[+i];
      const y = () => { const cb = w.querySelector('.rn-cb'); return cb ? cb.scrollTop : 0; }, rep = () => { const t = y(); datos(); w.querySelector('.rn-cb').scrollTop = t; };
      if (b.dataset.nv) { n.nivel = val; ajustarCupos(); return rep(); }
      if (b.dataset.modo) { n.modo = val; return rep(); }
      if (b.dataset.sem) { n.semanas = n.semanas.includes(val) ? n.semanas.filter(x => x !== val) : n.semanas.concat(val).sort(); return rep(); }
      if (b.dataset.mes) { n.meses = n.meses.includes(val) ? n.meses.filter(x => x !== val) : n.meses.concat(val).sort(); return rep(); }
      if (b.dataset.arr) { n[val] = !n[val]; return rep(); }
      if (b.dataset.otro !== undefined) { const ult = v.ninos[v.ninos.length - 1]; const x = nino(); x.modo = ult.modo; x.semanas = ult.semanas.slice(); x.meses = ult.meses.slice(); v.ninos.push(x); rep(); const ins = w.querySelectorAll(`[data-f='n${v.ninos.length - 1}.nombre']`)[0]; if (ins) { ins.scrollIntoView({ block: 'center' }); ins.focus(); } return; }
      if (b.dataset.quitar) { v.ninos.splice(+b.dataset.quitar, 1); return rep(); }
      if (b.dataset.volver !== undefined) return datos();
      if (b.dataset.doc !== undefined) { await cargarAut(); v.verDoc = !v.verDoc; const t = y(); cobro(); w.querySelector('.rn-cb').scrollTop = t; return; }
      if (b.dataset.vp) { v.pago = b.dataset.vp; const t = y(); cobro(); w.querySelector('.rn-cb').scrollTop = t; return; }
      if (b.dataset.total !== undefined) {
        const f = falta();
        if (f) { datos(f[1]); if (f[0]) { const el = w.querySelector(`[data-f='${f[0]}']`); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } } return; }
        b.disabled = true; b.textContent = 'Calculando…';
        try { v.c = await post(Object.assign({ accion: 'verano', op: 'cotizar' }, payload())); v.pago = v.c.total > 0 ? v.pago : ''; cobro(); }
        catch (x) { datos(x.message); }
        return;
      }
      if (b.dataset.inscribir !== undefined) {
        w.querySelectorAll('button').forEach(x => x.disabled = true); b.textContent = 'Inscribiendo…';
        try {
          const r = await post(Object.assign({ accion: 'verano', op: 'inscribir', pago: v.c.total > 0 ? v.pago : '', total: v.c.total, acepta: v.acepta, clave: v.clave }, payload()));
          if (R && r.verano) { R.verano = r.verano; guardarCache(); pintar(); alCambiar(); }
          listo(r);
        } catch (x) { cobro(x.message); }
      }
    };
    datos();
  }

  // ---------- Día Academia Anual (Isidora 7-12): un día suelto de la Anual cobrado en la recepción ----------
  // Queda en la caja del día y se anota solo como ingreso de la Academia Anual en Finanzas. En la Tuu va exenta.
  const ANUAL_DIA = [['surf', 'Surf', 25000], ['skate', 'Skate', 17000]];
  function abrirAnual() {
    const v = { alumno: '', tipo: '', pago: '' };
    const w = document.createElement('div'); w.className = 'rn-f'; document.body.appendChild(w);
    const monto = () => (ANUAL_DIA.find(x => x[0] === v.tipo) || [0, 0, 0])[2];
    function pinta(err) {
      const t = monto(), ok = v.alumno.trim().length > 1 && v.tipo && v.pago;
      w.innerHTML = `<div class='rn-cart'><div class='rn-ch2'><h2>Día Academia Anual</h2><button class='rn-x' aria-label='Cerrar'>✕</button><p class='rv-sub'>Un día suelto de un alumno de la Academia Anual</p></div>
        <div class='rn-cb'><p class='rn-q'>Alumno</p><input class='rn-in' data-al value='${esc(v.alumno)}' placeholder='Nombre y apellido' autocomplete='off'>
          <p class='rn-q'>¿Qué clase?</p><div class='rn-ch dos'>${ANUAL_DIA.map(([k, n, m]) => `<button class='${v.tipo === k ? 'on' : ''}' data-tp='${k}'>${n} · ${clp(m)}</button>`).join('')}</div>
          <p class='rn-q'>¿Cómo paga?</p>
          <div class='rn-pm chico'>${[['POS', ICO.tarjeta], ['Efectivo', ICO.billete], ['Transferencia', ICO.banco, ' ancho']].map(([k, ic, c]) => `<button class='${v.pago === k ? 'on' : ''}${c || ''}' data-vp='${k}'>${ic}<span>${k}</span></button>`).join('')}</div>
          ${v.pago === 'Transferencia' ? `<div class='rv-tuu'>Datos para transferir${t ? ' ' + clp(t) : ''}:<br>Storm SpA · RUT 77.957.792-9<br>Banco de Chile · Cta. Vista 1367824213<br>contacto@stormsurf.cl<br>Revisa que llegó y pásala por la máquina Tuu como efectivo, <b>exenta</b>, anotando <b>Clase Academia Anual</b>${t ? ' · <b>' + clp(t) + '</b>' : ''}.</div>`
            : v.pago ? `<div class='rv-tuu'>${v.pago === 'POS' ? 'Cobra' : 'Pásalo'} en la máquina Tuu${v.pago === 'Efectivo' ? ' como efectivo' : ''}, <b>exenta</b>, y anota <b>Clase Academia Anual</b>${t ? ' · <b>' + clp(t) + '</b>' : ''}.</div>` : ''}
          <p class='rn-err'>${esc(err || '')}</p></div>
        <div class='rn-cf'><div class='rn-tt'><small>${v.pago ? (v.pago === 'POS' ? 'Con POS' : v.pago === 'Efectivo' ? 'En efectivo' : 'Por transferencia') : 'Elige cómo paga'}</small><b>${clp(t)}</b></div><button class='rn-go' data-ok ${ok ? '' : 'disabled'}>Anotar</button></div></div>`;
    }
    function listo(d) {
      w.innerHTML = `<div class='rn-cart rn-ok2'><div class='rn-cb'><div class='rn-big'>✓</div><h2>¡Anotado!</h2><p>${esc(v.alumno.trim())} · ${clp(monto())} · ${esc(v.pago)}</p>
        <p class='rn-res' style='text-align:center'>${d.finanzas ? 'Quedó en la caja de hoy y en los ingresos de la Academia Anual.' : 'Quedó en la caja de hoy. No se pudo anotar en Finanzas: déjalo en Notas para Isidora.'}</p></div><div class='rn-cf'><button class='rn-go' data-fin>Listo</button></div></div>`;
    }
    w.addEventListener('input', e => { if (e.target.matches('[data-al]')) { v.alumno = e.target.value; const b = w.querySelector('[data-ok]'); if (b) b.disabled = !(v.alumno.trim().length > 1 && v.tipo && v.pago); } });
    w.onclick = async e => {
      if (e.target === w || e.target.closest('.rn-x')) { if (!v.alumno.trim() || w.querySelector('[data-fin]') || confirm('¿Descartar? No se ha anotado.')) w.remove(); return; }
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.fin !== undefined) return w.remove();
      if (b.dataset.tp) { v.tipo = b.dataset.tp; return pinta(); }
      if (b.dataset.vp) { v.pago = b.dataset.vp; return pinta(); }
      if (b.dataset.ok !== undefined) {
        w.querySelectorAll('button').forEach(x => x.disabled = true); b.textContent = 'Anotando…';
        try { const d = await post({ accion: 'tienda', op: 'anual', alumno: v.alumno, tipo: v.tipo, pago: v.pago }); ponerR(d); guardarCache(); pintar(); alCambiar(); listo(d); }
        catch (x) { pinta(x.message); }
      }
    };
    pinta();
  }

  // ---------- Cierre del día: se cuenta la caja y se compara con lo anotado ----------
  // Isidora (13-12): el efectivo se arrastra. La app dice cuánto debería haber en la caja (lo que quedó al cerrar + efectivo anotado
  // − caja chica − retiros) y se cuenta TODO el efectivo de la caja. Caja chica: cualquiera. Retiro: solo Isidora, dice cuánto queda.
  async function abrirCierre(postF, modo0) {
    const P = postF || post;
    const w = hoja(`<h2>Cierre del día</h2><div class='pn-skel'></div>`);
    w.onclick = e => { if (e.target === w || e.target.closest('.rn-x')) w.remove(); };
    let c; try { c = await P({ accion: 'cierre' }); } catch (x) { w.firstChild.innerHTML += `<p class='rn-err'>${esc(x.message)}</p>`; return; }
    const caja = w.firstChild;
    let modo = modo0 && c.isidora && c.ahora != null ? modo0 : '', area = '', contado = null, deja = false, eligeDia = -1; // modo: '' | 'gasto' | 'retiro'
    // Isidora (7-12): se puede cerrar un día anterior (últimos 7 días). Los que tuvieron cobros y no se cerraron salen en naranjo.
    const diaT = f => f === c.hoy ? 'Hoy' : f === sumarD(c.hoy, -1) ? 'Ayer' : fechaC(f);
    const diaL = f => f === c.hoy ? 'hoy' : f === sumarD(c.hoy, -1) ? 'ayer' : 'el ' + fechaC(f);
    const difH = () => {
      const k = c.caja || {}, v = contado == null ? '' : String(contado).replace(/\D/g, '');
      if (k.esperado == null || v === '') return '';
      const d = +v - k.esperado;
      return d === 0 ? `<b class='rn-ok'>✓ Calza</b>` : `<b class='rn-mal'>${d > 0 ? 'Sobran ' + clp(d) : 'Faltan ' + clp(-d)}</b>`;
    };
    const cajaH = () => {
      const k = c.caja || {};
      if (k.esperado == null) return `<div class='rn-cj0'>Primera vez con la caja completa: cuenta <b>todo</b> el efectivo que hay en la caja. Desde el próximo cierre la app te dice cuánto debería haber.</div>`;
      const de = k.de || {}, filas = [];
      // inicio: Isidora dijo cuánto había en ese momento; del efectivo de ese día solo cuenta lo anotado después
      const ini = de.tipo === 'inicio', antes = ini ? de.monto - de.base : 0;
      filas.push([ini ? `Isidora dejó la caja en ${diaL(de.fecha)}` : `Quedó al cerrar ${diaL(de.fecha)}${de.por ? ' (' + esc(de.por) + ')' : ''}`, clp(ini ? de.monto : de.base), '']);
      (k.dias || []).forEach(x => { const m = ini && x.fecha === de.fecha ? x.monto - antes : x.monto; if (m) filas.push([`Efectivo anotado ${diaL(x.fecha)}${ini && x.fecha === de.fecha ? ' (después)' : ''}`, (m < 0 ? '− ' : '+ ') + clp(Math.abs(m)), '']); });
      const retiroF = m => [`${m.monto >= 0 ? 'Retiro de Isidora' : 'Isidora dejó plata'} <small>${esc(diaL(m.fecha))} · quedaron ${clp(m.queda)}${m.nota ? ' · ' + esc(m.nota) : ''}</small>`, (m.monto >= 0 ? '− ' : '+ ') + clp(Math.abs(m.monto)), c.isidora ? `<button class='rn-lk rojo' data-cjbr='${esc(m.id)}'>Borrar</button>` : ''];
      const gastoF = m => [`Caja chica: ${esc(m.nota)} <small>${esc(m.por)} · ${esc(diaL(m.fecha))}${m.area && c.areas && c.areas[m.area] ? ' · ' + esc(c.areas[m.area]) : ''}</small>`, '− ' + clp(m.monto), (m.fecha === c.hoy || c.isidora) ? `<button class='rn-lk rojo' data-cjb='${esc(m.id)}'>Borrar</button>` : ''];
      const fila = f => `<div><span>${f[0]}${f[2]}</span><b>${f[1]}</b></div>`, des = (c.despues || []).map(m => m.tipo === 'gasto' ? gastoF(m) : retiroF(m));
      (k.movs || []).forEach(m => filas.push(m.tipo === 'gasto' ? gastoF(m) : retiroF(m)));
      return `<div class='rn-ci rn-cjl'>${filas.map(fila).join('')}
        <div class='rn-cjt'><span>Debería haber en la caja${des.length ? ' al cerrar' : ''}</span><b>${clp(k.esperado)}</b></div></div>`
        + (des.length ? `<p style='font-size:1.25rem;font-weight:700;margin:10px 2px 0'>Después de cerrar</p><div class='rn-ci rn-cjl'>${des.map(fila).join('')}
        <div class='rn-cjt'><span>Debería haber ahora</span><b>${clp(c.ahora)}</b></div></div><p style='font-size:1.2rem;color:#8a8986;margin:6px 2px 0'>Cuenta para el cierre de mañana.</p>` : '');
    };
    // Isidora (29-12): el retiro pide cuánto saca (o deja) y muestra cuánto queda en la caja.
    const quedaH = v => { const e = c.ahora; if (e == null) return ''; const s = Math.round(Number(String(v || '').replace(/\D/g, '')) || 0), q = e + (deja ? s : -s);
      return s ? (q < 0 ? `<b class='rn-mal'>Debería haber ${clp(e)} en la caja</b>` : `En la caja quedan <b>${clp(q)}</b>`) : `Ahora debería haber <b>${clp(e)}</b> en la caja`; };
    const formH = () => modo === 'gasto' ? `<div class='rn-cjf'><p class='rn-q' style='margin-top:4px'>Sacar de la caja chica</p>
        <input id='rn-gm' class='rn-in' inputmode='numeric' placeholder='¿Cuánto sacaste?'>
        <input id='rn-gn' class='rn-in' maxlength='200' placeholder='¿En qué se usó? ej: papel higiénico'>
        <p style='font-size:1.25rem;color:#6d6c68;margin:10px 2px 6px'>¿De qué área es?</p>
        <div class='rn-ch'>${Object.keys(c.areas || {}).map(a => `<button data-cja='${a}' class='${area === a ? 'on' : ''}'>${esc(c.areas[a])}</button>`).join('')}</div>
        <p style='font-size:1.2rem;color:#8a8986;margin:8px 2px 0'>Se descuenta de la caja y queda como gasto en Plata. Guarda la boleta en el sobre.</p>
        <div class='rn-acc'><button class='rn-lk' data-cjv>Volver</button><button class='rn-vol' data-cjg>Guardar</button></div><p class='rn-err' id='rn-cjerr'></p></div>`
      : modo === 'retiro' && c.ahora != null ? `<div class='rn-cjf'><p class='rn-q' style='margin-top:4px'>Retiro de la caja (solo Isidora)</p>
        <div class='rn-ch'><button data-cjd='' class='${deja ? '' : 'on'}'>Saco plata</button><button data-cjd='1' class='${deja ? 'on' : ''}'>Dejo plata</button></div>
        <input id='rn-rs' class='rn-in' inputmode='numeric' placeholder='${deja ? '¿Cuánto dejas en la caja?' : '¿Cuánto sacas de la caja?'}'>
        <p class='rn-cjq' style='font-size:1.3rem;margin:8px 2px 0'>${quedaH()}</p>
        <input id='rn-rn' class='rn-in' maxlength='200' placeholder='Nota (opcional) ej: depósito en el banco'>
        <p style='font-size:1.2rem;color:#8a8986;margin:8px 2px 0'>Puedes anotarlo en cualquier momento del día. Se descuenta solo al cerrar el día y las recepcionistas reciben el aviso en Notas.</p>
        <div class='rn-acc'><button class='rn-lk' data-cjv>Volver</button><button class='rn-vol' data-cjr>Guardar</button></div><p class='rn-err' id='rn-cjerr'></p></div>`
      : modo === 'retiro' ? `<div class='rn-cjf'><p class='rn-q' style='margin-top:4px'>Retiro de la caja (solo Isidora)</p>
        <input id='rn-rq' class='rn-in' inputmode='numeric' placeholder='¿Cuánto queda en la caja después de sacar?'>
        <input id='rn-rn' class='rn-in' maxlength='200' placeholder='Nota (opcional) ej: depósito en el banco'>
        <p style='font-size:1.2rem;color:#8a8986;margin:8px 2px 0'>La caja sigue desde ese monto. Las recepcionistas reciben el aviso en Notas.</p>
        <div class='rn-acc'><button class='rn-lk' data-cjv>Volver</button><button class='rn-vol' data-cjr>Guardar</button></div><p class='rn-err' id='rn-cjerr'></p></div>` : '';
    // Isidora (17-12): cuando no calza, se ve cosa por cosa lo anotado con POS y lo que pasó por la máquina. Lo que calza se junta solo.
    const posDet = ok => {
      const an = (c.anotado || []).map((x, k) => Object.assign({ k }, x)), mq = (c.maquina || []).map((x, k) => Object.assign({ k }, x));
      if (!an.length && !mq.length) return '';
      mq.forEach(m => { const a = an.find(x => !x.par && x.monto === m.monto); if (a) { a.par = m.par = 1; } });
      mq.filter(m => !m.par).forEach(m => { const l = an.filter(x => !x.par); for (let i = 0; i < l.length && !m.par; i++) for (let j = i + 1; j < l.length; j++) if (l[i].monto + l[j].monto === m.monto) { l[i].par = l[j].par = m.par = 1; break; } });
      const sA = an.filter(x => !x.par), sM = mq.filter(x => !x.par), nOk = an.length - sA.length;
      const fila = (t, sub, m, extra) => `<div><span>${t}${sub ? `<small>${sub}</small>` : ''}${extra || ''}</span><b>${clp(m)}</b></div>`;
      // Isidora (1-1): un pago anotado otro día que el que pasó por la máquina se cambia de día aquí (solo administradores).
      const aDia = f => f === c.hoy ? 'Pasar a hoy' : f === sumarD(c.hoy, -1) ? 'Pasar a ayer' : 'Pasar al ' + fechaC(f);
      const btn = (h, at) => `<span style='display:flex;flex-wrap:wrap;gap:6px;margin-top:6px'>${h.replace('%', at)}</span>`;
      const anH = x => {
        if (!c.admin) return fila(esc(x.que), '¿Se cobró con POS? Si pagó online, en efectivo o por transferencia, cámbialo en la app.' + (x.otro ? ` La máquina cobró ${clp(x.monto)} ${esc(diaL(x.otro.fecha))}: avísale a Isidora.` : ''), x.monto);
        if (x.otro) return fila(esc(x.que), `La máquina lo cobró ${esc(diaL(x.otro.fecha))}${x.otro.hora ? ' a las ' + esc(x.otro.hora) : ''}${x.otro.que ? ' (' + esc(x.otro.que) + ')' : ''}.`, x.monto,
          btn(`<button class='rn-vol' data-mv='${x.k}' data-mva='${x.otro.fecha}'>${esc(aDia(x.otro.fecha))}</button><button class='rn-lk' data-mvd='${x.k}'>Otro día</button>`) + (eligeDia === x.k ? diasH(x) : ''));
        return fila(esc(x.que), '¿Se cobró con POS? Si pagó online, en efectivo o por transferencia, cámbialo en la app.', x.monto,
          x.tipo ? btn(`<button class='rn-lk' data-mvd='${x.k}'>Se pagó otro día</button>`) + (eligeDia === x.k ? diasH(x) : '') : '');
      };
      const diasH = x => `<span style='display:block;font-size:1.2rem;color:#6d6c68;margin:8px 0 4px'>¿Qué día pasó por la máquina?</span><span class='rn-ch' style='display:flex;flex-wrap:wrap'>${(c.dias || []).filter(d => d.fecha !== c.fecha).map(d => `<button data-mv='${x.k}' data-mva='${d.fecha}'>${esc(diaT(d.fecha))}</button>`).join('')}</span>`;
      const mqH = x => {
        const sub = (x.hora ? esc(x.hora) + ' · ' : '');
        if (!x.otro) return fila(esc(x.que), sub + 'Anótalo en la app con POS.', x.monto);
        if (!c.admin) return fila(esc(x.que), sub + `Está anotado ${esc(diaL(x.otro.fecha))} (${esc(x.otro.que)}): avísale a Isidora.`, x.monto);
        return fila(esc(x.que), sub + `Está anotado ${esc(diaL(x.otro.fecha))}: ${esc(x.otro.que)}.`, x.monto, btn(`<button class='rn-vol' data-mvm='${x.k}'>${esc(aDia(c.fecha))}</button>`));
      };
      const h = (sA.length ? `<p style='font-size:1.25rem;font-weight:700;margin:10px 2px 0'>Anotado con POS que no está en la máquina</p><div class='rn-ci rn-cjl'>${sA.map(anH).join('')}</div>` : '')
        + (sM.length ? `<p style='font-size:1.25rem;font-weight:700;margin:10px 2px 0'>Pasó por la máquina y no está anotado con POS</p><div class='rn-ci rn-cjl'>${sM.map(mqH).join('')}</div>` : '')
        + (sA.length || sM.length ? `<p class='rn-err' id='rn-mverr'></p>` : '')
        + (nOk ? `<details style='margin-top:8px'><summary style='font-size:1.25rem;color:#6d6c68;cursor:pointer'>✓ ${nOk === 1 ? '1 cosa calza' : nOk + ' cosas calzan'} con la máquina</summary><div class='rn-ci rn-cjl'>${an.filter(x => x.par).map(x => fila(esc(x.que), '', x.monto)).join('')}</div></details>` : '');
      return ok ? (nOk ? `<details style='margin-top:8px'><summary style='font-size:1.25rem;color:#6d6c68;cursor:pointer'>Ver qué se anotó con POS</summary><div class='rn-ci rn-cjl'>${an.map(x => fila(esc(x.que), '', x.monto)).join('')}</div></details>` : '') : h;
    };
    const pinta = () => {
      const tOk = c.tuu === c.tarjeta, ci = c.cierre, esHoy = c.fecha === c.hoy, ese = esHoy ? 'hoy' : 'ese día';
      if (contado == null && ci && ci.total) contado = ci.contado;
      caja.innerHTML = `<button class='rn-x' aria-label='Cerrar'>✕</button><h2>Cierre del día</h2>
        <div class='rn-ch' style='flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px'>${(c.dias || []).map(x => `<button data-dia='${x.fecha}' class='${x.fecha === c.fecha ? 'on' : ''}' style='white-space:nowrap${!x.cerrado && x.mov && x.fecha !== c.fecha && x.fecha !== c.hoy ? ';border-color:#e07b39;color:#b5571c' : ''}'>${esc(diaT(x.fecha))}${!x.cerrado && x.mov && x.fecha !== c.hoy ? ' · sin cerrar' : ''}</button>`).join('')}</div>
        ${esHoy ? '' : `<p style='font-size:1.3rem;margin:8px 2px 0'>Cerrando el <b>${esc(fechaC(c.fecha))}</b>.</p>`}
        <p class='rn-q'>POS</p>
        <div class='rn-ci'><div><span>Anotado en el Panel</span><b>${clp(c.tarjeta)}</b></div><div><span>Máquina Tuu</span><b>${clp(c.tuu)}</b></div>
          <div><span>${tOk ? 'Calza' : c.tuu > c.tarjeta ? 'Falta anotar en el Panel' : 'Anotado de más (¿se cobró?)'}</span><b class='${tOk ? 'rn-ok' : 'rn-mal'}'>${tOk ? '✓' : clp(Math.abs(c.tuu - c.tarjeta))}</b></div></div>
        <p style='font-size:1.2rem;color:#8a8986;margin:6px 2px 0'>La máquina se lee cada 15 minutos: si recién cobraste, espera un poco.</p>
        ${posDet(tOk)}
        <p class='rn-q'>Efectivo en la caja</p>
        ${cajaH()}
        ${modo ? formH() : `<div class='rn-cjb'><button class='rn-hj' data-cjm='gasto'>Sacar de la caja chica</button>${c.isidora && esHoy ? `<button class='rn-hj' data-cjm='retiro'>Retiro (solo Isidora)</button>` : ''}</div>`}
        <input id='rn-cont' class='rn-in' inputmode='numeric' placeholder='¿Cuánto efectivo hay en la caja? Cuenta todo' value='${contado == null ? '' : esc(contado)}'>
        <div class='rn-cjd'>${difH()}</div>
        ${c.transferencia ? `<p class='rn-q'>Transferencias</p><div class='rn-ci'><div><span>Anotadas ${ese} (revisa que llegaron)</span><b>${clp(c.transferencia)}</b></div></div>` : ''}
        <input id='rn-cnota' class='rn-in' placeholder='Nota (si algo no calza, explica qué pasó)' value='${ci ? esc(ci.nota) : ''}'>
        ${ci ? `<p class='rn-big ${ci.diferencia ? 'rn-mal' : 'rn-ok'}'>${ci.diferencia ? 'Cerrado, no calza: Isidora tiene el aviso' : '✓ Día cerrado, todo calza'}</p><p style='text-align:center;font-size:1.2rem;color:#8a8986;margin:4px 0 0'>Cerró ${esc(ci.por)}${ci.total ? ' · contó ' + clp(ci.contado) : ''}</p>` : ''}
        <button class='rn-go' data-cerrar style='margin-top:14px'>${ci ? 'Cerrar de nuevo' : 'Cerrar el día'}</button><p class='rn-err' id='rn-cerr'></p>`;
      const rs = caja.querySelector('#rn-rs'); if (rs) rs.oninput = () => { caja.querySelector('.rn-cjq').innerHTML = quedaH(rs.value); };
      const ic = caja.querySelector('#rn-cont'); ic.oninput = () => { contado = ic.value; caja.querySelector('.rn-cjd').innerHTML = difH(); };
    };
    pinta();
    const enviar = async (b, body, errSel) => {
      b.disabled = true; const t0 = b.textContent; b.textContent = 'Guardando…';
      try { c = await P(Object.assign({ accion: 'cierre', fecha: c.fecha }, body)); modo = ''; area = ''; pinta(); return true; }
      catch (x) { b.disabled = false; b.textContent = t0; const e = caja.querySelector(errSel); if (e) e.textContent = x.message; return false; }
    };
    w.onclick = async e => {
      if (e.target === w || e.target.closest('.rn-x')) return w.remove();
      const dd = e.target.closest('[data-dia]');
      if (dd) { if (dd.dataset.dia === c.fecha) return; dd.textContent = '…'; try { c = await P({ accion: 'cierre', fecha: dd.dataset.dia }); contado = null; modo = ''; } catch (x) { alert(x.message); } return pinta(); }
      const vd = e.target.closest('[data-mvd]'); if (vd) { eligeDia = eligeDia === +vd.dataset.mvd ? -1 : +vd.dataset.mvd; return pinta(); }
      const mv = e.target.closest('[data-mv]'), mm = e.target.closest('[data-mvm]');
      if (mv || mm) { const x = mv ? c.anotado[+mv.dataset.mv] : c.maquina[+mm.dataset.mvm].otro, a = mv ? mv.dataset.mva : c.fecha;
        if (!x || !x.tipo) return;
        eligeDia = -1; return enviar(mv || mm, { op: 'mover', tipo: x.tipo, id: x.id, i: x.i, a }, '#rn-mverr'); }
      const m = e.target.closest('[data-cjm]'); if (m) { modo = m.dataset.cjm; pinta(); const f = caja.querySelector('.rn-cjf input'); if (f) f.focus(); return; }
      if (e.target.closest('[data-cjv]')) { modo = ''; area = ''; return pinta(); }
      const a = e.target.closest('[data-cja]'); if (a) { area = a.dataset.cja; caja.querySelectorAll('[data-cja]').forEach(x => x.classList.toggle('on', x === a)); return; }
      const g = e.target.closest('[data-cjg]'); if (g) return enviar(g, { op: 'gasto', monto: caja.querySelector('#rn-gm').value, nota: caja.querySelector('#rn-gn').value, area }, '#rn-cjerr');
      const dj = e.target.closest('[data-cjd]'); if (dj) { const v = (caja.querySelector('#rn-rs') || {}).value || '', n = (caja.querySelector('#rn-rn') || {}).value || ''; deja = !!dj.dataset.cjd; pinta(); caja.querySelector('#rn-rs').value = v; caja.querySelector('#rn-rn').value = n; caja.querySelector('.rn-cjq').innerHTML = quedaH(v); return; }
      const r = e.target.closest('[data-cjr]'); if (r) { const rs = caja.querySelector('#rn-rs'); return enviar(r, rs ? { op: 'retiro', sale: rs.value, deja: deja ? 1 : 0, nota: caja.querySelector('#rn-rn').value } : { op: 'retiro', queda: caja.querySelector('#rn-rq').value, nota: caja.querySelector('#rn-rn').value }, '#rn-cjerr'); }
      const br = e.target.closest('[data-cjbr]'); if (br) { if (!confirm('¿Borrar este retiro? También se borra su aviso en Notas.')) return; return enviar(br, { op: 'borrar-retiro', id: br.dataset.cjbr }, '#rn-cerr'); }
      const bg = e.target.closest('[data-cjb]'); if (bg) { if (!confirm('¿Borrar este gasto de la caja chica?')) return; return enviar(bg, { op: 'borrar-gasto', id: bg.dataset.cjb }, '#rn-cerr'); }
      const b = e.target.closest('[data-cerrar]'); if (!b) return;
      if (await enviar(b, { op: 'cerrar', contado: caja.querySelector('#rn-cont').value, nota: caja.querySelector('#rn-cnota').value }, '#rn-cerr') && !postF) cargar();
    };
  }

  // ---------- Notas ----------
  const cuando = x => (x.fecha === hoy() ? 'hoy' : fechaC(x.fecha)) + ' ' + x.hora;
  const avisosAbiertos = () => N ? N.notas.filter(x => x.tipo === 'aviso' && !x.lista) : [];
  function notaHTML(x) {
    const info = x.tipo === 'info';
    return `<div class='rn-n${x.importante && !x.lista ? ' imp' : ''}${x.lista ? ' lista' : ''}${info ? ' info' : ''}' data-n='${esc(x.id)}'>
      ${x.importante && !x.lista ? `<span class='rn-it'>${ICO.alerta}Importante</span>` : ''}${x.paraIsidora ? `<span class='rn-pi'>${ICO.candado}Solo Isidora</span>` : ''}
      <p>${esc(x.texto)}</p><small>${esc(x.por || 'Storm')} · ${cuando(x)}${x.lista ? ' · lista' + (x.listaPor ? ' (' + esc(x.listaPor) + ')' : '') : ''}</small>
      ${(x.respuestas || []).length ? `<div class='rn-rs'>${x.respuestas.map(r => `<div class='rn-r'><p>${esc(r.texto)}</p><small>${esc(r.por || 'Storm')} · ${cuando(r)}</small></div>`).join('')}</div>` : ''}
      <div class='rn-acc'>${info ? `<button class='rn-lk' data-ed='${esc(x.id)}'>Editar</button>` : x.lista ? `<button class='rn-lk' data-no='reabrir' data-id='${esc(x.id)}'>Volver a abrir</button>` : `<button class='rn-vol' data-no='lista' data-id='${esc(x.id)}'>${ICO.ok}Listo</button>`}
        ${info ? '' : `<button class='rn-lk' data-resp='${esc(x.id)}'>Responder</button>`}
        ${x.lista ? '' : `<button class='rn-lk' data-no='importante' data-imp='${x.importante ? '' : '1'}' data-id='${esc(x.id)}'>${x.importante ? 'Quitar importante' : 'Marcar importante'}</button>`}
        <button class='rn-lk rojo' data-no='borrar' data-id='${esc(x.id)}'>Borrar</button></div></div>`;
  }
  // Isidora (17-12): "Pendientes míos" reemplaza "Para saber" en su vista. Solo ella los ve; tocar el círculo = hecho.
  const mios = () => N ? N.notas.filter(x => x.tipo === 'mio') : [];
  const mioHTML = x => `<div class='rn-mio${x.lista ? ' hecho' : ''}'><button class='rn-ck' data-mck='${esc(x.id)}' aria-label='${x.lista ? 'Volver a pendiente' : 'Marcar hecho'}'>${ICO.ok}</button><div><p>${esc(x.texto)}</p><small>${x.lista ? 'Hecho ' + (x.listaFecha === hoy() ? 'hoy' : fechaC(x.listaFecha)) : cuando(x)}</small></div><button class='rn-bx' data-mbx='${esc(x.id)}' aria-label='Borrar'>✕</button></div>`;
  let impNueva = false, paraNueva = '', tabElegida = false;
  // Isidora (3-12): la recepción elige a quién avisa. "Isidora" = solo la ve Isidora (y quien la escribió), no la otra recepcionista.
  const PARA_T = { equipo: 'La ven las recepcionistas e Isidora.', isidora: 'Solo la ve Isidora. La otra recepcionista no la ve.' };
  function pintarNotas() {
    if (!elN) return;
    if (!N) { elN.innerHTML = `<div class='rn'><div class='pn-skel'></div><div class='pn-skel'></div></div>`; return; }
    // Isidora (17-12): para ella los pendientes van primero y Notas abre ahí (salvo que llegue por el aviso de una nota nueva).
    if (N.admin && (tabN === 'info' || !tabElegida)) { tabN = /[?&]area=notas/.test(location.search) && !tabElegida ? 'aviso' : 'mio'; tabElegida = true; }
    if (!N.admin && tabN === 'mio') tabN = 'aviso';
    const ab = avisosAbiertos(), ls = N.notas.filter(x => x.tipo === 'aviso' && x.lista), inf = N.notas.filter(x => x.tipo === 'info');
    const mp = mios().filter(x => !x.lista), mh = mios().filter(x => x.lista).sort((a, b) => b.ms - a.ms);
    const tabAv = `<button class='${tabN === 'aviso' ? 'on' : ''}' data-tab='aviso'>Avisos${ab.length ? `<em>${ab.length}</em>` : ''}</button>`;
    const tab2 = N.admin ? `<button class='${tabN === 'mio' ? 'on' : ''}' data-tab='mio'>${ICO.candado}Pendientes míos${mp.length ? `<em class='gris'>${mp.length}</em>` : ''}</button>` : `<button class='${tabN === 'info' ? 'on' : ''}' data-tab='info'>Para saber</button>`;
    const PH = { aviso: 'Escribe un aviso… (ej: mañana llega el proveedor de cera a las 11)', info: 'Información que todos deben saber… (ej: clave del wifi, dónde están las llaves, precios de renta)', mio: 'Algo que tienes que hacer… Solo lo ves tú.' };
    const prev = elN.querySelector('#rn-txt'), borrador = prev ? prev.value : '', elegir = tabN === 'aviso' && !N.admin;
    let h = `<div class='rn'><div class='rn-tabs'>${N.admin ? tab2 + tabAv : tabAv + tab2}</div>
      <div class='rn-new'><textarea id='rn-txt' class='rn-in' placeholder='${PH[tabN]}'>${esc(borrador)}</textarea>
        ${elegir ? `<div class='rn-para'><button class='${paraNueva === 'equipo' ? 'on' : ''}' data-para='equipo'>Avisar a recepcionistas</button><button class='${paraNueva === 'isidora' ? 'on' : ''}' data-para='isidora'>Avisar a Isidora</button></div><p class='rn-pq'>${paraNueva ? PARA_T[paraNueva] : ''}</p>` : ''}
        <div class='rn-row'>${tabN === 'aviso' ? `<button class='rn-imp${impNueva ? ' on' : ''}' data-impn>${ICO.alerta}Importante</button>` : ''}<button class='rn-go' data-nanotar>Anotar</button></div></div>`;
    if (tabN === 'aviso') {
      h += `<p class='rn-h'>Por hacer o saber</p>` + (ab.length ? ab.map(notaHTML).join('') : `<div class='rn-vacio'>No hay avisos pendientes. 👌</div>`);
      if (ls.length) h += `<button class='rn-lk' data-verls style='margin-top:12px'>${verListas ? 'Esconder los listos' : 'Ver los listos (' + ls.length + ')'}</button>` + (verListas ? ls.map(notaHTML).join('') : '');
    } else if (tabN === 'mio') {
      h += `<p class='rn-h'>Pendientes</p>` + (mp.length ? mp.map(mioHTML).join('') : `<div class='rn-vacio'>No tienes pendientes. 👌</div>`);
      if (mh.length) h += `<button class='rn-lk' data-verls style='margin-top:12px'>${verListas ? 'Esconder los hechos' : 'Ver los hechos (' + mh.length + ')'}</button>` + (verListas ? mh.map(mioHTML).join('') : '');
    } else h += `<p class='rn-h'>Para saber</p>` + (inf.length ? inf.map(notaHTML).join('') : `<div class='rn-vacio'>Aquí va lo que hay que saber siempre: horarios, claves, cómo se hace cada cosa.</div>`);
    elN.innerHTML = h + `</div>`;
    elN.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tabN = b.dataset.tab; verListas = false; pintarNotas(); });
    // Pendientes míos: marcar hecho y borrar al instante (se guarda por detrás).
    const alTiro = async (body, cambiar) => { cambiar(); pintarNotas(); try { N = await post(Object.assign({ accion: 'notas' }, body)); guardarCache(); } catch (x) { alert(x.message); cargar(); } pintarNotas(); alCambiar(); };
    elN.querySelectorAll('[data-mck]').forEach(b => b.onclick = () => { const x = N.notas.find(n => n.id === b.dataset.mck); if (!x) return; alTiro({ op: x.lista ? 'reabrir' : 'lista', id: x.id }, () => { x.lista = !x.lista; x.listaFecha = hoy(); }); });
    elN.querySelectorAll('[data-mbx]').forEach(b => b.onclick = () => { if (!confirm('¿Borrar este pendiente?')) return; const id = b.dataset.mbx; alTiro({ op: 'borrar', id }, () => { N.notas = N.notas.filter(n => n.id !== id); }); });
    const im = elN.querySelector('[data-impn]'); if (im) im.onclick = () => { impNueva = !impNueva; im.classList.toggle('on', impNueva); };
    const vl = elN.querySelector('[data-verls]'); if (vl) vl.onclick = () => { verListas = !verListas; pintarNotas(); };
    const pq = elN.querySelector('.rn-pq');
    elN.querySelectorAll('[data-para]').forEach(b => b.onclick = () => {
      paraNueva = b.dataset.para; b.parentNode.classList.remove('falta');
      elN.querySelectorAll('[data-para]').forEach(o => o.classList.toggle('on', o === b));
      pq.className = 'rn-pq'; pq.textContent = PARA_T[paraNueva];
    });
    elN.querySelector('[data-nanotar]').onclick = async e => {
      const t = elN.querySelector('#rn-txt'); if (t.value.trim().length < 2) return t.focus();
      if (elegir && !paraNueva) { elN.querySelector('.rn-para').classList.add('falta'); pq.className = 'rn-pq mal'; pq.textContent = 'Elige a quién avisar.'; return; }
      const ok = await hacer('notas', { op: 'nueva', tipo: tabN, texto: t.value, importante: tabN === 'aviso' && impNueva, para: elegir ? paraNueva : 'equipo' }, e.currentTarget);
      if (ok) { impNueva = false; paraNueva = ''; const t2 = elN.querySelector('#rn-txt'); if (t2) t2.value = ''; pintarNotas(); }
    };
    elN.querySelectorAll('[data-no]').forEach(b => b.onclick = () => {
      if (b.dataset.no === 'borrar' && !confirm('¿Borrar esta nota?')) return;
      hacer('notas', { op: b.dataset.no, id: b.dataset.id, importante: !!b.dataset.imp }, b);
    });
    // Isidora (17-12): responder dentro del mismo aviso, sin hacer una nota nueva.
    elN.querySelectorAll('[data-resp]').forEach(b => b.onclick = () => {
      const c = b.closest('.rn-n'), acc = c.querySelector('.rn-acc');
      if (c.querySelector('.rn-rf')) return c.querySelector('.rn-rf textarea').focus();
      acc.insertAdjacentHTML('beforebegin', `<div class='rn-rf'><textarea class='rn-in' placeholder='Escribe tu respuesta…'></textarea><div class='rn-acc'><button class='rn-vol' data-ro>Responder</button><button class='rn-lk' data-rc>Cancelar</button></div></div>`);
      acc.style.display = 'none';
      const f = c.querySelector('.rn-rf'), t = f.querySelector('textarea'); t.focus();
      f.querySelector('[data-rc]').onclick = () => { f.remove(); acc.style.display = ''; };
      f.querySelector('[data-ro]').onclick = e => { if (!t.value.trim()) return t.focus(); hacer('notas', { op: 'responder', id: b.dataset.resp, texto: t.value }, e.currentTarget); };
    });
    elN.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => {
      const x = N.notas.find(n => n.id === b.dataset.ed), c = b.closest('.rn-n');
      c.innerHTML = `<textarea class='rn-in rn-ed'>${esc(x.texto)}</textarea><div class='rn-acc'><button class='rn-vol' data-gd>Guardar</button><button class='rn-lk' data-cn>Cancelar</button></div>`;
      c.querySelector('[data-cn]').onclick = () => pintarNotas();
      c.querySelector('[data-gd]').onclick = e => hacer('notas', { op: 'editar', id: x.id, texto: c.querySelector('textarea').value }, e.currentTarget);
    });
  }

  // ---------- Tablas adentro y afuera (Isidora 1-1-2027) ----------
  // Afuera = rentas que no han vuelto + una tabla y un traje por persona en las clases que están en el agua + niños del Verano con tabla o traje
  // mientras dura su clase. Vuelven solas al terminar. El inventario (cuántas hay de cada medida) se cuenta cada semana y se deja al día aquí.
  const INV0 = { tablas: [["9'", 8], ["8'", 10], ["7'", 4], ["6'", 3]], fibras: [["7'", 2], ["6'", 2], ['Extra', 3]],
    trajes: [['3XL', 1], ['2XL', 2], ['XL', 6], ['L', 4], ['M', 10], ['S', 8], ['XS', 2], ['16', 1], ['14', 5], ['12', 6], ['10', 4], ['8', 4], ['4', 1]], body: 2, leash: 16, revisado: '2027-01-01', revisadoPor: 'Isidora' };
  const EQ = [['tablas', 'Tablas soft'], ['fibras', 'Tablas de fibra'], ['trajes', 'Trajes']];
  const inv = () => (R && R.inventario) || INV0;
  const usosFuera = () => { try { const u = window.StormUsos && window.StormUsos(); if (u) return u; } catch (_) {} return { ahora: [], luego: [] }; };
  const diasEntre = (a, b) => Math.round((Date.UTC(...b.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(...a.split('-').map((x, i) => i === 1 ? x - 1 : +x))) / 864e5);
  function stock() {
    const af = afuera(), u = usosFuera(), I = inv(), o = { u };
    EQ.forEach(([k]) => { const total = I[k].reduce((t, x) => t + x[1], 0), renta = af.reduce((t, x) => t + (x[k] || 0), 0), clases = u.ahora.reduce((t, x) => t + (x[k] || 0), 0);
      o[k] = { total, afuera: renta + clases, adentro: Math.max(0, total - renta - clases) }; });
    const bo = af.reduce((t, x) => t + (x.bodys || 0), 0); o.body = { total: I.body || 0, afuera: bo, adentro: Math.max(0, (I.body || 0) - bo) };
    const lf = o.tablas.afuera + o.fibras.afuera; o.leash = { total: I.leash || 0, afuera: lf, adentro: Math.max(0, (I.leash || 0) - lf) };
    o.revisar = !I.revisado || diasEntre(I.revisado, hoy()) >= 7;
    return o;
  }
  const nT = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  function abrirStock() {
    const w = document.createElement('div'); w.className = 'rn-f'; document.body.appendChild(w);
    const ver = () => {
      const s = stock(), I = inv(), af = afuera();
      const fila = ([k, t]) => { const x = s[k]; return `<div class='rn-sk'><div class='rn-skh'><b>${t}</b><span><em>${x.adentro}</em> adentro${x.afuera ? ' · ' + x.afuera + ' afuera' : ''}</span></div>
        <div class='rn-skm'>${I[k].map(([m, c]) => `<span>${esc(m)}<b>${c}</b></span>`).join('')}</div><small>Storm tiene ${x.total}</small></div>`; };
      const quien = [...af.map(x => `<div class='rn-v'><span>${esc(x.nombre)}<small>Renta · ${esc(queEs(x))}</small></span></div>`),
        ...s.u.ahora.map(x => `<div class='rn-v'><span>${esc(x.t)}<small>${esc(x.sub)}</small></span></div>`)];
      w.innerHTML = `<div><button class='rn-x' aria-label='Cerrar'>✕</button><h2>Tablas y trajes</h2>
        <p class='rn-vu' style='margin-top:0;color:#6d6c68'>Se descuentan solas con las rentas, las clases en el agua y el Verano, y vuelven al terminar.</p>
        ${EQ.map(fila).join('')}
        <div class='rn-sk chico'><div class='rn-skh'><b>Leash</b><span><em>${s.leash.adentro}</em> adentro${s.leash.afuera ? ' · ' + s.leash.afuera + ' afuera' : ''}</span></div></div>
        <div class='rn-sk chico'><div class='rn-skh'><b>Bodyboard</b><span><em>${s.body.adentro}</em> adentro${s.body.afuera ? ' · ' + s.body.afuera + ' afuera' : ''}</span></div></div>
        <p class='rn-h'>Afuera ahora</p>${quien.length ? quien.join('') : `<div class='rn-vacio'>Todo está adentro. 🌊</div>`}
        ${s.u.luego.length ? `<p class='rn-h gris'>Salen pronto</p>` + s.u.luego.map(x => `<div class='rn-v'><span>${esc(x.t)}<small>${esc(x.sub)}</small></span></div>`).join('') : ''}
        <p class='rn-h gris'>Inventario</p>
        <p class='rn-vu' style='margin:0 2px 10px;${s.revisar ? 'color:#b5662b;font-weight:700' : 'color:#6d6c68'}'>${I.revisado ? 'Contado el ' + fechaC(I.revisado) + (I.revisadoPor ? ' por ' + esc(I.revisadoPor) : '') : 'Todavía no se cuenta'}${s.revisar ? ' · toca contarlo esta semana' : ''}</p>
        <button class='rn-go${s.revisar ? '' : ' sec'}' data-contar>Contar el inventario</button></div>`;
    };
    const contar = () => {
      const I = JSON.parse(JSON.stringify(inv()));
      const pinta = () => {
        w.innerHTML = `<div><button class='rn-x' aria-label='Cerrar'>✕</button><h2>Contar el inventario</h2>
          <p class='rn-vu' style='margin-top:0;color:#6d6c68'>Cuenta lo que hay en Storm (también lo que está afuera) y deja cada número al día.</p>
          ${EQ.map(([k, t]) => `<p class='rn-q'>${t} <small style='font-weight:400;color:#8a8986'>· ${I[k].reduce((a, x) => a + x[1], 0)}</small></p><div class='rn-st'>${I[k].map(([m, c], i) => `<div class='${c ? 'on' : ''}'><input class='rn-in rn-skin' data-nm='${k}|${i}' value='${esc(m)}' aria-label='Medida'><span></span><button data-im='${k}|${i}' aria-label='Menos'>−</button><b>${c}</b><button data-ip='${k}|${i}' aria-label='Más'>+</button></div>`).join('')}</div>
            <button class='rn-lk' data-iadd='${k}' style='margin-top:6px'>+ Otra ${k === 'trajes' ? 'talla' : 'medida'}</button>`).join('')}
          <p class='rn-q'>Otros</p><div class='rn-st'>${[['leash', 'Leash'], ['body', 'Bodyboard']].map(([k, t]) => `<div class='${I[k] ? 'on' : ''}'><span>${t}</span><button data-im='${k}' aria-label='Menos'>−</button><b>${I[k] || 0}</b><button data-ip='${k}' aria-label='Más'>+</button></div>`).join('')}</div>
          <p class='rn-err'></p><button class='rn-go' data-iguardar style='margin-top:14px'>Guardar</button></div>`;
      };
      const leer = () => w.querySelectorAll('[data-nm]').forEach(x => { const [k, i] = x.dataset.nm.split('|'); I[k][i][0] = x.value; });
      w.onclick = async e => {
        if (e.target === w || e.target.closest('.rn-x')) return w.remove();
        const b = e.target.closest('button'); if (!b || b.disabled) return;
        const d = b.dataset.im || b.dataset.ip;
        if (d) { leer(); const [k, i] = d.split('|'), m = b.dataset.im ? -1 : 1; if (i == null) I[k] = Math.max(0, (I[k] || 0) + m); else { I[k][i][1] = Math.max(0, I[k][i][1] + m); if (!I[k][i][1] && m < 0 && !String(I[k][i][0]).trim()) I[k].splice(i, 1); } return pinta(); }
        if (b.dataset.iadd) { leer(); I[b.dataset.iadd].push(['', 1]); pinta(); const l = w.querySelectorAll(`[data-nm^='${b.dataset.iadd}|']`); return l[l.length - 1].focus(); }
        if (b.dataset.iguardar !== undefined) {
          leer(); EQ.forEach(([k]) => { I[k] = I[k].filter(x => String(x[0]).trim() || x[1]); });
          if (EQ.some(([k]) => I[k].some(x => !String(x[0]).trim()))) { w.querySelector('.rn-err').textContent = 'Falta escribir una medida.'; return; }
          if (await hacer('rentas', { op: 'inventario', inventario: I }, b)) { w.onclick = toque; ver(); }
        }
      };
      pinta();
    };
    const toque = e => { if (e.target === w || e.target.closest('.rn-x')) return w.remove(); if (e.target.closest('[data-contar]')) contar(); };
    w.onclick = toque; ver();
  }
  // Resumen de una línea (Tienda y Hoy)
  const stockLinea = () => { const s = stock(); return `<button class='rn-stk${s.revisar ? ' warn' : ''}' data-stock><span><b>${s.tablas.adentro}</b> ${s.tablas.adentro === 1 ? 'tabla soft' : 'tablas soft'} adentro${s.fibras.total ? ' · ' + s.fibras.adentro + ' de fibra' : ''}<small>${s.tablas.afuera + s.fibras.afuera ? nT(s.tablas.afuera + s.fibras.afuera, 'tabla afuera', 'tablas afuera') : 'Ninguna tabla afuera'}${s.u.luego.length ? ' · ' + s.u.luego.reduce((t, x) => t + (x.tablas || 0), 0) + ' salen pronto' : ''}${s.revisar ? ' · contar el inventario' : ''}</small></span><i>›</i></button>`; };

  window.StormRN = {
    montar, cargar,
    listo: () => !!(R && N),
    afuera: () => afuera().length,
    stock: () => stock(), abrirStock: () => (R ? Promise.resolve() : cargar()).then(() => { if (R) abrirStock(); }),
    tarde: () => afuera().filter(tarde).length,
    avisos: () => avisosAbiertos().filter(x => !x.mia).length, // Isidora 14-12: sus propias notas no le marcan aviso
    importantes: () => avisosAbiertos().filter(x => x.importante && !x.mia),
    nueva: abrirNueva,
    tienda: () => (R ? Promise.resolve() : cargar()).then(() => { if (R) abrirTienda(); }),
    cierre: abrirCierre, // vista previa (?demo=caja) le pasa su propio post
    css: () => { if (!document.getElementById('rn-css')) { const s = document.createElement('style'); s.id = 'rn-css'; s.textContent = CSS; document.head.appendChild(s); } },
    vistas: marcarVistas, revisarNuevas,
    // Vista previa del bono a favor en rentas y tienda (Isidora 25-12): ?demo=1&vista=bono. Clientes de ejemplo, no guarda nada.
    demoBono: (el, vista) => {
      const t = new Date(Date.now() - 3 * 3600e3), f = t.toISOString().slice(0, 10), hr = t.toISOString().slice(11, 16);
      const vence = new Date(Date.now() + 182 * 864e5).toISOString().slice(0, 10);
      const D = { ok: true, hoy: f, admin: true, rentas: [{ id: 'R-DEMO-1', fecha: f, hora: '10:30', nombre: 'Camila Ejemplo', telefono: '+56955556666', tablas: 1, fibras: 0, trajes: 1, tiempo: 'medio', dias: 1, pago: 'Falta pagar', monto: 20000, aparte: 0, nota: '', por: 'Recepción', devuelta: false, firmada: true }],
        ventas: [], productos: [{ id: 'P1', nombre: 'Cera', precio: 4000 }, { id: 'P2', nombre: 'Solarez Azul', precio: 17000 }, { id: 'P3', nombre: 'Surfmud 125gr', precio: 22000 }],
        precios: { tablas: { medio: 10000, dia: 20000 }, fibras: { medio: 20000, dia: 40000 }, bodys: { medio: 5000, dia: 10000 }, trajes: { medio: 10000, dia: 20000 } }, links: [], verano: [],
        bonos: [{ id: 'BN-DEMO-A', nombre: 'Antonio Ejemplo', telefono: '+56911112222', quedan: 15000, vence }, { id: 'BN-DEMO-C', nombre: 'Camila Ejemplo', telefono: '+56955556666', quedan: 25000, vence }],
        clientes: [{ nombre: 'Antonio Ejemplo', telefono: '+56911112222' }, { nombre: 'Camila Ejemplo', telefono: '+56955556666' }] };
      if (vista === 'tablas') { D.bonos = []; D.rentas.push({ id: 'R-DEMO-2', fecha: f, hora: '09:40', nombre: 'Tomás Ejemplo', telefono: '+56977778888', tablas: 2, fibras: 1, trajes: 0, tiempo: 'dia', dias: 1, pago: 'POS', monto: 80000, aparte: 0, nota: '', por: 'Recepción', devuelta: false, firmada: true }); }
      const usar = (id, m) => { const b = D.bonos.find(x => x.id === id); if (!b || !m) return 0; const u = Math.min(b.quedan, m); b.quedan -= u; if (!b.quedan) D.bonos.splice(D.bonos.indexOf(b), 1); return u; };
      demoPost = async b => {
        await new Promise(r => setTimeout(r, 250));
        if (b.accion === 'verano' && b.op === 'cupos') return { ok: true, llenas: (window.STORM_DEMO_LLENAS || []) };
        if (b.accion === 'verano') throw new Error('Vista previa: no se inscribe a nadie.');
        if (b.accion === 'link') return { ok: true, opciones: D.rentas.filter(x => x.pago === 'Falta pagar').map(x => ({ tipo: 'renta', id: x.id, detalle: 'Renta · ' + x.nombre, sub: '1 soft · 1 traje · medio día', monto: x.monto })) };
        const nr = r => { let m = +r.monto || 0; const u = b.bono ? usar(b.bono, m) : 0; m -= u; const x = { id: 'R-DEMO-' + Math.random().toString(36).slice(2, 7), fecha: f, hora: hr, nombre: r.nombre, telefono: r.telefono || '', tablas: r.tablas, fibras: r.fibras, bodys: r.bodys || 0, trajes: r.trajes, tiempo: r.tiempo, dias: r.dias || 1, pago: u && !m ? 'Bono' : b.pago, monto: m, aparte: 0, nota: u ? 'Bono a favor ' + clp(u) : '', por: 'Isidora', devuelta: false, firmada: true }; D.rentas.unshift(x); return x.id; };
        if (b.accion === 'rentas' && b.op === 'inventario') { D.inventario = Object.assign(b.inventario, { revisado: f, revisadoPor: 'Recepción' }); return D; }
        if (b.accion === 'rentas' && b.op === 'nueva') { nr(b); return Object.assign({}, D, { nuevo: '' }); }
        if (b.accion === 'tienda' && b.op === 'venta') {
          (b.nuevasRentas || []).forEach(nr);
          (b.items || []).forEach(i => { const p = D.productos.find(x => x.id === i.id); let m = p.precio * i.cant; const u = b.bono ? usar(b.bono, m) : 0; m -= u; D.ventas.unshift({ id: 'V-' + Math.random(), fecha: f, hora: hr, detalle: (i.cant > 1 ? i.cant + ' × ' : '') + p.nombre + (u ? ' · bono a favor ' + clp(u) : ''), area: 'tienda', monto: m, pago: u && !m ? 'Bono' : b.pago, por: 'Isidora' }); });
          (b.rentas || []).forEach(id => { const x = D.rentas.find(y => y.id === id); if (!x) return; const u = b.bono ? usar(b.bono, x.monto) : 0; x.monto -= u; x.pago = u && !x.monto ? 'Bono' : b.pago; });
          return Object.assign({}, D, { nuevas: [] });
        }
        return D;
      };
      auth = { email: 'vista-previa' }; elR = el; elN = null; ponerR(D); StormRN.css(); pintarRentas();
    },
    // Vista previa de responder una nota (Isidora 17-12): como Isidora, con avisos de ejemplo de la recepción.
    demoNotas: el => {
      const h = new Date(Date.now() - 3 * 3600e3), f = h.toISOString().slice(0, 10), hr = h.toISOString().slice(11, 16), ms = Date.now();
      const notas = [
        { id: 'N1', ms: ms - 3600e3, mia: false, fecha: f, hora: '10:05', por: 'Lili', tipo: 'aviso', texto: 'Se acabó la cera en la tienda. ¿Pido más al proveedor?', importante: false, lista: false, paraIsidora: true, respuestas: [] },
        { id: 'N2', ms: ms - 7200e3, mia: false, fecha: f, hora: '09:40', por: 'Lili', tipo: 'aviso', texto: 'La familia Rojas preguntó si la clase de mañana se puede cambiar a las 11:00.', importante: true, lista: false, paraIsidora: false,
          respuestas: [{ ms: ms - 5400e3, fecha: f, hora: '10:12', por: 'Isidora', texto: 'Sí, cámbiala a las 11:00 con Emerson.', mia: true }, { ms: ms - 4800e3, fecha: f, hora: '10:20', por: 'Lili', texto: 'Listo, ya la cambié y les avisé.', mia: false }] }
      ];
      const D = { ok: true, hoy: f, admin: true, notas };
      demoPost = async b => {
        await new Promise(r => setTimeout(r, 200));
        const x = notas.find(n => n.id === b.id);
        if (b.op === 'responder' && x) { x.respuestas.push({ ms: Date.now(), fecha: f, hora: hr, por: 'Isidora', texto: String(b.texto).trim(), mia: true }); x.lista = false; }
        else if (b.op === 'lista' && x) { x.lista = true; x.listaPor = 'Isidora'; }
        else if (b.op === 'reabrir' && x) x.lista = false;
        else if (b.op === 'importante' && x) x.importante = !!b.importante;
        else if (b.op === 'borrar' && x) notas.splice(notas.indexOf(x), 1);
        else if (b.op === 'nueva') notas.unshift({ id: 'N' + Date.now(), ms: Date.now(), mia: true, fecha: f, hora: hr, por: 'Isidora', tipo: b.tipo, texto: String(b.texto).trim(), importante: !!b.importante, lista: false, paraIsidora: false, respuestas: [] });
        return D;
      };
      auth = { email: 'vista-previa' }; elN = el; elR = null; N = D; tabN = 'aviso'; tabElegida = true; StormRN.css(); pintarNotas();
    }
  };
})();
