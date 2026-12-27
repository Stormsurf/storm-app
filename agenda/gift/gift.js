/* Gift card digital (Isidora 30-11): su diseño de Canva como plantilla y encima los datos de cada tarjeta.
 * StormGift.imagen({ codigo, nombre, personas, vence:'AAAA-MM-DD' }) -> Promise<Blob PNG>
 * Medidas en puntos del PDF original (419,25 × 297,75); la plantilla está a 3x. */
window.StormGift = (() => {
  const BASE = '/agenda/gift/', W = 419.25, H = 297.75, TINTA = '#3b3b3b';
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  let listo = null;
  const cargar = () => listo || (listo = (async () => {
    const fuentes = [['GCMontserrat', 'montserrat-bold.woff2', { weight: '700' }], ['GCMontserrat', 'montserrat-bold-italic.woff2', { weight: '700', style: 'italic' }],
      ['GCMontserrat', 'montserrat-italic.woff2', { weight: '400', style: 'italic' }], ['GCBarlow', 'barlow-condensed-500.woff2', { weight: '500' }]];
    await Promise.all(fuentes.map(async ([f, a, o]) => { const ff = new FontFace(f, `url(${BASE + a})`, o); await ff.load(); document.fonts.add(ff); }));
    const img = new Image(); img.src = BASE + 'plantilla.png?v=1'; await img.decode(); return img;
  })().catch(e => { listo = null; throw e; }));
  const fechaLarga = f => { const [a, m, d] = String(f).split('-').map(Number); return d + ' de ' + MESES[m - 1] + ' ' + a; };
  async function canvas(g) {
    const img = await cargar(), c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d'), s = c.width / W; x.drawImage(img, 0, 0); x.scale(s, s); x.fillStyle = TINTA; x.textBaseline = 'alphabetic';
    const linea = (txt, font, y) => { x.font = font; x.textAlign = 'center'; x.fillText(txt, W / 2, y); };
    const p = Math.max(1, Number(g.personas) || 1);
    linea('Clase Particular ' + p + (p === 1 ? ' Persona' : ' Personas'), "700 13.7px GCMontserrat", 134.2);
    linea(String(g.nombre || '').toUpperCase(), "italic 700 11.7px GCMontserrat", 159.2);
    // Isidora 21-12: se agenda en línea con el código, sin llamar. Se tapa el texto del teléfono del diseño y va el nuevo.
    x.fillStyle = '#E3DFD8'; x.fillRect(78, 178, 263, 34); x.fillStyle = TINTA;
    linea('Agenda tu clase con tu código en app.stormsurf.cl/reservar', "700 7.6px GCMontserrat", 190.6);
    linea('o escríbenos al +56 9 6639 2504', "700 7.6px GCMontserrat", 204.2);
    x.font = "italic 400 7.7px GCMontserrat"; x.textAlign = 'left'; x.fillText(fechaLarga(g.vence), 221.84, 227.26);
    // código arriba a la derecha, en un recuadro
    const cod = String(g.codigo || ''), esp = 'letterSpacing' in x;
    x.font = "500 8px GCBarlow"; x.textAlign = 'center'; x.textBaseline = 'middle'; if (esp) x.letterSpacing = '1px';
    const bw = Math.max(42, x.measureText(cod).width + 10), bx = 388.3 - bw; // borde derecho fijo, como en el diseño
    x.strokeStyle = TINTA; x.lineWidth = 0.6; x.strokeRect(bx, 35, bw, 13);
    x.fillText(cod, bx + bw / 2 + (esp ? 0.5 : 0), 41.8);
    return c;
  }
  const imagen = async g => { const c = await canvas(g); return new Promise(r => c.toBlob(r, 'image/png')); };
  const archivo = g => 'Gift card ' + String(g.nombre || '').trim() + ' ' + (g.codigo || '') + '.png';
  return { imagen, archivo, fechaLarga };
})();
