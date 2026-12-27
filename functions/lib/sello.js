/**
 * Sello de cambios (Isidora 27-12-2026, límite diario de lecturas de la base).
 * Cada vez que algo se guarda en la base se anota la hora en ajustes.sello. La app de recepción pregunta cada 30 s
 * solo por ese sello (lo lee junto con la sesión, sin lecturas extra) y trae todos los datos únicamente si cambió
 * (o cada 5 min, por si acaso). Antes traía todo cada 30 s aunque nada cambiara.
 */
const ESCRIBE = /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i;

export function conSello(context) {
  const env = context.env, db = env && env.DB;
  if (!db) return { context, cerrar: () => {} };
  let escribio = false, cerrado = false, tarde = null;
  const sellar = () => db.prepare("INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('sello', ?)").bind(String(Date.now())).run().catch(e => console.error('sello', e));
  const espera = p => { try { context.waitUntil(p); } catch (_) {} };
  const db2 = new Proxy(db, { get(t, k) {
    if (k === 'prepare') return sql => {
      if (ESCRIBE.test(sql)) {
        escribio = true;
        // algo que se guarda después de responder (tareas por detrás): se sella un poco después
        if (cerrado && !tarde) espera(tarde = new Promise(r => setTimeout(r, 2000)).then(sellar).finally(() => { tarde = null; }));
      }
      return t.prepare(sql);
    };
    const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v;
  } });
  const env2 = Object.assign({}, env, { DB: db2 });
  const ctx2 = new Proxy(context, { get(t, k) { if (k === 'env') return env2; const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v; } });
  return { context: ctx2, cerrar() { cerrado = true; if (escribio) espera(sellar()); } };
}
