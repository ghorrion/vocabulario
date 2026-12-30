// Funciones puras: comparar respuestas y sortear palabras.

export const TANDA = 10;

// Separa variantes por comas, respetando las que van entre paréntesis.
export const variantes = texto =>
  texto.split(/[,;](?![^(]*\))/).map(s => s.trim()).filter(Boolean);

export function normalizar(texto, idioma) {
  let s = texto.normalize('NFC').toLowerCase().replace(/[’‘`´]/g, "'");
  if (idioma === 'de') {
    s = s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  } else {
    // Quita tildes y diéresis, pero conserva la ñ.
    s = s.replace(/ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'ñ');
  }
  return s.replace(/[.!?¡¿…]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Claves aceptadas de un texto. Lo que va entre paréntesis es opcional.
function claves(texto, idioma) {
  const out = new Set();
  for (const v of variantes(texto)) {
    for (const forma of [v, v.replace(/\([^)]*\)/g, ' '), v.replace(/[()]/g, '')]) {
      const k = normalizar(forma, idioma);
      if (k) out.add(k);
    }
  }
  return out;
}

const comparten = (a, b) => [...a].some(k => b.has(k));

// sentido: 'de' = se pregunta en alemán y se responde en español; 'es' = al revés.
export function corregir(respuesta, palabra, sentido, todas = [palabra]) {
  const pregunta = sentido, destino = sentido === 'de' ? 'es' : 'de';
  const aceptadas = claves(palabra[destino], destino);
  const enunciado = claves(palabra[pregunta], pregunta);
  for (const otra of todas) {
    if (comparten(claves(otra[pregunta], pregunta), enunciado)) {
      for (const k of claves(otra[destino], destino)) aceptadas.add(k);
    }
  }
  const dadas = variantes(respuesta).map(v => normalizar(v, destino)).filter(Boolean);
  return dadas.length > 0 && dadas.every(k => aceptadas.has(k));
}

export const buscarAlemana = (de, palabras, exceptoId) =>
  palabras.find(p => p.id !== exceptoId && comparten(claves(p.de, 'de'), claves(de, 'de')));

// Añade a `actual` las traducciones de `nuevas` que no estuvieran.
export function fusionar(actual, nuevas) {
  const out = variantes(actual);
  const vistas = new Set(out.map(v => normalizar(v, 'es')));
  for (const v of variantes(nuevas)) {
    const k = normalizar(v, 'es');
    if (!vistas.has(k)) { vistas.add(k); out.push(v); }
  }
  return out.join(', ');
}

export const peso = p => 1 / (1 + (p.aciertos || 0));

export function sortearUna(palabras, azar = Math.random) {
  let r = azar() * palabras.reduce((s, p) => s + peso(p), 0);
  for (const p of palabras) if ((r -= peso(p)) < 0) return p;
  return palabras[palabras.length - 1];
}

// n preguntas { id, sentido }. No repite palabra mientras queden sin salir.
export function crearTanda(palabras, n = TANDA, azar = Math.random) {
  const out = [];
  let quedan = [];
  while (palabras.length && out.length < n) {
    if (!quedan.length) quedan = [...palabras];
    const ultima = out.at(-1)?.id;
    const candidatas = quedan.filter(p => p.id !== ultima);
    const p = sortearUna(candidatas.length ? candidatas : quedan, azar);
    quedan = quedan.filter(q => q !== p);
    out.push({ id: p.id, sentido: azar() < 0.5 ? 'de' : 'es' });
  }
  return out;
}

export const porcentaje = t => Math.round(100 * t.aciertos / t.total);
