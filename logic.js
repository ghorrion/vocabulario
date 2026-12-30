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

// Todo lo que vale como respuesta, incluidos los sinónimos guardados en otras palabras.
function clavesAceptadas(palabra, sentido, todas) {
  const pregunta = sentido, destino = sentido === 'de' ? 'es' : 'de';
  const aceptadas = claves(palabra[destino], destino);
  const enunciado = claves(palabra[pregunta], pregunta);
  for (const otra of todas) {
    if (comparten(claves(otra[pregunta], pregunta), enunciado)) {
      for (const k of claves(otra[destino], destino)) aceptadas.add(k);
    }
  }
  return aceptadas;
}

// sentido: 'de' = se pregunta en alemán y se responde en español; 'es' = al revés.
export function corregir(respuesta, palabra, sentido, todas = [palabra]) {
  const destino = sentido === 'de' ? 'es' : 'de';
  const aceptadas = clavesAceptadas(palabra, sentido, todas);
  const dadas = variantes(respuesta).map(v => normalizar(v, destino)).filter(Boolean);
  return dadas.length > 0 && dadas.every(k => aceptadas.has(k));
}

// Respuestas habladas. El dictado escribe los números con cifras, separa compuestos y añade palabras.
const NUMEROS = {
  de: 'null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn zwanzig',
  es: 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte',
};
const ARTICULOS_ES = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas']);
function normalizarVoz(texto, idioma) {
  const nums = NUMEROS[idioma].split(' ').map(n => normalizar(n, idioma));
  const ps = normalizar(texto, idioma).split(/[\s,;:-]+/).filter(Boolean).map(p => /^\d+$/.test(p) && nums[+p] || p);
  const sin = idioma === 'es' ? ps.filter(p => !ARTICULOS_ES.has(p)) : ps;
  return (sin.length ? sin : ps).join(' ');
}
const contiene = (texto, clave) => clave.length > 1 && ` ${texto} `.includes(` ${clave} `) ||
  texto.replace(/ /g, '') === clave.replace(/ /g, '');

// 'bien', 'mal', 'articulo' (solo falla el artículo alemán), 'repite' (lo ha pedido) o 'nada' (silencio).
export function juzgarVoz(textos, palabra, sentido, todas = [palabra]) {
  const destino = sentido === 'de' ? 'es' : 'de';
  const dichos = textos.map(t => normalizarVoz(t, destino)).filter(Boolean);
  if (!dichos.length) return 'nada';
  const aceptadas = [...clavesAceptadas(palabra, sentido, todas)].map(k => normalizarVoz(k, destino));
  if (dichos.some(t => aceptadas.some(k => contiene(t, k)))) return 'bien';
  if (dichos.some(t => /^(repite|repetir|repitelo|otra vez|nochmal|noch mal|noch einmal|wiederholen)( por favor| bitte)?$/.test(t))) return 'repite';
  const peladas = destino === 'de' ? aceptadas.filter(k => /^(der|die|das) /.test(k)).map(k => k.slice(4)) : [];
  return dichos.some(t => peladas.some(k => contiene(t, k))) ? 'articulo' : 'mal';
}

export function respuestaSiNo(textos) {
  for (const t of textos) {
    const ps = normalizar(t, 'es').split(/[\s,]+/);
    if (ps.includes('no')) return 'no';
    if (ps.some(p => ['si', 'claro', 'vale', 'venga', 'bueno', 'ok', 'jugar', 'otra'].includes(p))) return 'si';
  }
  return null;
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
