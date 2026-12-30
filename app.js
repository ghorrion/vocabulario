import { abrir, validarCopia } from './db.js';
import { TANDA, buscarAlemana, corregir, crearTanda, fusionar, porcentaje, variantes } from './logic.js';
import { crearCoche } from './coche.js';
import { formasDePalabra, formasVerbo, pareceVerbo } from './verbs.js';

const $ = id => document.getElementById(id);
// Crea un elemento; el texto siempre entra como texto, nunca como HTML.
const el = (tag, props = {}, ...hijos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...hijos);
  return e;
};
const svg = (tag, attrs = {}, texto) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (texto != null) e.textContent = texto;
  return e;
};
const limpio = s => s.trim().replace(/\s+/g, ' ');
const avisar = (id, texto, mal = false) => { $(id).textContent = texto; $(id).classList.toggle('mal', mal); };

const db = await abrir();
let palabras = await db.palabras();
let tanda = await db.enCurso(); // { preguntas, i, resultados }
let ocupado = false; // evita guardar dos veces con una pulsación doble

async function enExclusiva(avisoId, fn) {
  if (ocupado) return;
  ocupado = true;
  try { await fn(); }
  catch (e) { console.error(e); avisar(avisoId, 'No se pudo guardar: ' + (e?.message || e), true); }
  finally { ocupado = false; }
}

/* ---------- Pestañas ---------- */
function mostrar(tab) {
  cerrarCoche();
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== tab;
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
  if (tab === 'introducir') pintarLista();
  if (tab === 'aprender') pintarAprender();
  if (tab === 'estadisticas') pintarEstadisticas();
}
for (const b of document.querySelectorAll('nav button')) b.onclick = () => mostrar(b.dataset.tab);

/* ---------- Introducir ---------- */
function paso(n) {
  $('paso-de').hidden = n !== 1;
  $('paso-es').hidden = n !== 2;
  $('n-boton').textContent = n === 1 ? 'Siguiente' : 'Guardar';
  $('eco-de').textContent = limpio($('n-de').value);
  $(n === 1 ? 'n-de' : 'n-es').focus();
}
$('volver-de').onclick = () => paso(1);

// Diccionario (1,3 MB): se carga aparte para no retrasar el arranque.
const diccionario = import('./articulos.js').catch(e => (console.error(e), null));

$('f-nueva').onsubmit = ev => {
  ev.preventDefault();
  if (ocupado) return;
  const de = limpio($('n-de').value);
  if (!variantes(de).length) return avisar('n-aviso', 'Escribe la palabra en alemán.', true);
  if ($('paso-es').hidden) { avisar('n-aviso', ''); $('n-articulo').hidden = true; return paso(2); }
  const es = limpio($('n-es').value);
  if (!variantes(es).length) return avisar('n-aviso', 'Escribe la traducción.', true);
  avisar('n-aviso', '');
  enExclusiva('n-aviso', async () => {
    const dic = await diccionario;
    const verbo = dic?.revisarVerbo(de, es);
    if (verbo) return proponer(`No encuentro el verbo «${verbo.mal}».` +
      (verbo.sugerencias.length ? ' ¿Querías decir…?' : ' Revisa si está bien escrito.'), verbo.sugerencias, de, es);
    const art = dic?.revisarArticulo(de, es);
    if (art) return proponer(`Creo que el artículo de «${art.nombre}» (${es}) es «${art.bien}», no «${art.mal}».`, art.sugerencias, de, es);
    await guardarNueva(de, es, dic);
  });
};

// Enseña las correcciones; no se guarda nada hasta que se pulsa un botón.
function proponer(mensaje, sugerencias, de, es) {
  const guardar = texto => () => enExclusiva('n-aviso', async () => guardarNueva(texto, es, await diccionario));
  $('n-propuesta').replaceChildren(
    el('p', { textContent: mensaje }),
    el('div', { className: 'opciones' },
      ...sugerencias.map(s => el('button', { type: 'button', className: 'principal', textContent: `Cambiar a «${s}»`, onclick: guardar(s) })),
      el('button', { type: 'button', textContent: `Dejar «${de}»`, onclick: guardar(de) })));
  $('n-propuesta').hidden = false;
  $('n-boton').hidden = true;
  $('n-propuesta').scrollIntoView({ block: 'nearest' });
}
function cerrarPropuesta() { $('n-propuesta').hidden = true; $('n-boton').hidden = false; }
$('n-de').addEventListener('input', cerrarPropuesta);
$('n-es').addEventListener('input', cerrarPropuesta);
$('volver-de').addEventListener('click', cerrarPropuesta);

async function guardarNueva(escrito, es, dic) {
  const info = dic ? dic.ponerArticulo(escrito, es) : { de: escrito };
  const { de } = info;
  // Si ya estaba guardada sin artículo, se completa en lugar de duplicarla.
  const pelada = variantes(de).length === 1 && de.replace(/^(der|die|das)\s+/i, '');
  const candidata = pelada && pelada !== de && buscarAlemana(pelada, palabras);
  // "essen" (comer) y "das Essen" (comida) son palabras distintas.
  const sinArticulo = candidata && !pareceVerbo(candidata.de, candidata.es) &&
    (/^[A-ZÄÖÜ]/.test(candidata.de) || variantes(fusionar(candidata.es, es)).length < variantes(candidata.es).length + variantes(es).length)
    ? candidata : undefined;
  const previa = buscarAlemana(de, palabras) || sinArticulo;
  const p = previa ? { ...previa, es: fusionar(previa.es, es), de: previa === sinArticulo ? de : previa.de }
    : { de, es, aciertos: 0, intentos: 0, creada: Date.now() };
  p.id = await db.guardarPalabra(p);
  palabras = previa ? palabras.map(x => x.id === p.id ? p : x) : [...palabras, p];
  avisar('n-aviso', previa ? `Ya estaba. Ahora: ${p.de} = ${p.es}` : `Guardada: ${p.de} = ${p.es}`);
  $('n-de').value = $('n-es').value = '';
  cerrarPropuesta();
  paso(1);
  pintarLista();
  $('n-articulo').hidden = !info.nombre || variantes(p.de).length > 1;
  if (info.nombre) pintarArticulos(p.id, info);
}

// Botones para cambiar el artículo de la palabra recién guardada.
function pintarArticulos(id, { nombre, articulo, duda }) {
  const elegir = art => () => enExclusiva('n-aviso', async () => {
    const actual = palabras.find(x => x.id === id);
    if (!actual) return void ($('n-articulo').hidden = true);
    const de = art ? `${art} ${nombre}` : nombre;
    const otra = buscarAlemana(de, palabras, id);
    if (otra) return avisar('n-aviso', `Ya existe: ${otra.de} = ${otra.es}`, true);
    const p = { ...actual, de };
    await db.guardarPalabra(p);
    palabras = palabras.map(x => x.id === id ? p : x);
    avisar('n-aviso', `Guardada: ${p.de} = ${p.es}`);
    pintarLista();
    pintarArticulos(id, { nombre, articulo: art });
  });
  $('n-articulo').replaceChildren(
    el('p', { className: 'nota', textContent: duda ? 'Si es un sustantivo, elige su artículo:' : 'Artículo:' }),
    el('div', { className: 'opciones' }, ...['der', 'die', 'das', ''].map(art => {
      const b = el('button', { type: 'button', textContent: art || 'Sin artículo', onclick: elegir(art) });
      b.setAttribute('aria-pressed', !duda && (articulo || '') === art);
      return b;
    })));
}

function pintarLista() {
  abierta = null;
  const q = $('buscar').value.trim().toLowerCase();
  const vistas = palabras.filter(p => !q || (p.de + ' ' + p.es).toLowerCase().includes(q)).sort((a, b) => b.id - a.id);
  $('cuenta').textContent = palabras.length || '';
  $('buscar').hidden = !palabras.length;
  $('lista').replaceChildren(...vistas.map(p => {
    const b = el('button', { type: 'button', className: 'palabra', onclick: () => editar(p) },
      el('span', { lang: 'de' }, p.de, el('small', { textContent: p.es, lang: 'es' })),
      el('span', { className: 'der', textContent: `${p.aciertos}/${p.intentos}`, title: 'aciertos/intentos' }));
    const li = el('li', {}, b, el('button', { type: 'button', className: 'eliminar', ariaLabel: `Eliminar ${p.de}`,
      onclick: () => enExclusiva('n-aviso', () => borrar(p.id)) }, el('span', { textContent: 'Eliminar' })));
    deslizable(li, b);
    return li;
  }));
  if (!vistas.length) $('lista').append(el('li', { className: 'vacio', textContent: q ? 'Ninguna coincide.' : 'Aún no hay palabras.' }));
}
$('buscar').oninput = pintarLista;

async function borrar(id) {
  await db.borrarPalabra(id);
  palabras = palabras.filter(x => x.id !== id);
  $('n-articulo').hidden = true;
  pintarLista();
}

// Deslizar hacia la izquierda descubre "Eliminar". El botón crece desde la derecha
// y la palabra se queda en su sitio, siempre a la vista.
const ANCHO_ELIMINAR = 92;
let abierta = null; // fila con el botón a la vista
function abrirFila(li, abrir) {
  if (abrir && abierta && abierta !== li) abrirFila(abierta, false);
  li.style.setProperty('--ancho', (abrir ? ANCHO_ELIMINAR : 0) + 'px');
  li.classList.toggle('abierta', abrir);
  if (abrir) abierta = li; else if (abierta === li) abierta = null;
}
function deslizable(li, fila) {
  let x0, y0, inicial, moviendo = false, ignorarClic = false;
  fila.addEventListener('pointerdown', ev => {
    if (!ev.isPrimary || ev.button) return;
    x0 = ev.clientX; y0 = ev.clientY; moviendo = ignorarClic = false;
    inicial = li === abierta ? ANCHO_ELIMINAR : 0;
  });
  fila.addEventListener('pointermove', ev => {
    if (x0 === undefined) return;
    const dx = ev.clientX - x0;
    if (!moviendo) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(ev.clientY - y0)) return;
      moviendo = true;
      fila.setPointerCapture(ev.pointerId);
      li.classList.add('moviendo');
    }
    li.style.setProperty('--ancho', Math.max(0, Math.min(ANCHO_ELIMINAR, inicial - dx)) + 'px');
  });
  const soltar = ev => {
    if (x0 === undefined) return;
    if (moviendo) {
      const ancho = inicial - (ev.clientX - x0);
      li.classList.remove('moviendo');
      ignorarClic = true;
      abrirFila(li, ev.type === 'pointercancel' ? !!inicial : ancho > ANCHO_ELIMINAR / 2);
    }
    x0 = undefined; moviendo = false;
  };
  fila.addEventListener('pointerup', soltar);
  fila.addEventListener('pointercancel', soltar);
  // Un toque sobre cualquier fila cierra la abierta en vez de editar.
  fila.addEventListener('click', ev => {
    if (!ignorarClic && !abierta) return;
    if (!ignorarClic) abrirFila(abierta, false);
    ignorarClic = false;
    ev.stopImmediatePropagation();
  }, true);
}

/* ---------- Editor ---------- */
let editada;
function editar(p) {
  editada = p;
  $('e-de').value = p.de; $('e-es').value = p.es;
  $('e-verbo').value = p.verbo || '';
  $('e-pasado').value = p.pasado || ''; $('e-participio').value = p.participio || '';
  avisar('e-aviso', '', true);
  formasEditor();
  $('editor').showModal();
}
function formasEditor() {
  const de = $('e-de').value;
  const formas = formasDePalabra({ de, es: $('e-es').value, verbo: $('e-verbo').value, pasado: $('e-pasado').value, participio: $('e-participio').value });
  $('e-formas').hidden = !formas && $('e-verbo').value !== 'si';
  const auto = formasVerbo(de);
  $('e-pasado').placeholder = auto?.past || ''; $('e-participio').placeholder = auto?.part || '';
}
$('e-verbo').onchange = $('e-de').oninput = $('e-es').oninput = formasEditor;
$('e-cancelar').onclick = () => $('editor').close();
$('f-editar').onsubmit = ev => {
  ev.preventDefault();
  const de = limpio($('e-de').value), es = limpio($('e-es').value);
  if (!variantes(de).length || !variantes(es).length) return avisar('e-aviso', 'Faltan la palabra o la traducción.', true);
  const otra = buscarAlemana(de, palabras, editada.id);
  if (otra) return avisar('e-aviso', `Ya existe: ${otra.de} = ${otra.es}`, true);
  enExclusiva('e-aviso', async () => {
    const p = { ...editada, de, es, verbo: $('e-verbo').value, pasado: limpio($('e-pasado').value), participio: limpio($('e-participio').value) };
    await db.guardarPalabra(p);
    palabras = palabras.map(x => x.id === p.id ? p : x);
    $('editor').close();
    pintarLista();
  });
};
$('e-borrar').onclick = () => {
  if (!confirm(`¿Borrar "${editada.de}"?`)) return;
  enExclusiva('e-aviso', async () => {
    await borrar(editada.id);
    $('editor').close();
  });
};

/* ---------- Aprender ---------- */
let jugando = false;
const respondida = () => tanda.resultados.length > tanda.i;
const terminada = () => tanda?.resultados.length === tanda?.preguntas.length;
const preguntaActual = () => {
  const q = tanda.preguntas[tanda.i];
  return { ...q, palabra: palabras.find(p => p.id === q.id) };
};

function pintarAprender() {
  if (tanda && !palabras.length && !terminada()) { tanda = null; jugando = false; }
  $('modos').hidden = jugando || enCoche;
  $('tanda').hidden = !jugando || terminada();
  $('resumen').hidden = !jugando || !terminada() || respondida();
  if (!jugando) {
    $('modo-texto').textContent = tanda && !terminada()
      ? `Continuar la tanda: ${tanda.resultados.length} de ${tanda.preguntas.length} respondidas`
      : `Tanda de ${TANDA} palabras, en alemán o en español`;
  } else if (terminada() && !respondida()) pintarResumen();
  else { $('tanda').hidden = false; pintarPregunta(); }
}

$('modo-aleatorio').onclick = () => {
  if (!palabras.length) return avisar('modo-aviso', 'Primero añade alguna palabra en Introducir.', true);
  avisar('modo-aviso', '');
  if (!tanda || terminada()) tanda = { preguntas: crearTanda(palabras), i: 0, resultados: [] };
  else if (respondida()) tanda.i++;
  jugando = true;
  pintarAprender();
  $('resp').focus();
  enExclusiva('modo-aviso', () => db.guardarEnCurso(tanda));
};
$('t-salir').onclick = () => { jugando = false; pintarAprender(); };

function pintarPregunta() {
  if (!respondida() && !preguntaActual().palabra) {
    // La palabra se borró a mitad de tanda: se sustituye por otra que no esté en ella.
    const libres = palabras.filter(p => !tanda.preguntas.some(q => q.id === p.id));
    tanda.preguntas[tanda.i] = crearTanda(libres.length ? libres : palabras, 1)[0];
  }
  const { sentido, palabra } = preguntaActual();
  const r = respondida() ? tanda.resultados[tanda.i] : null;
  const hecho = tanda.resultados.length;
  $('t-num').textContent = `Palabra ${tanda.i + 1} de ${tanda.preguntas.length}`;
  $('t-prog').max = tanda.preguntas.length; $('t-prog').value = hecho;
  $('t-sentido').textContent = sentido === 'de' ? 'Del alemán al español' : 'Del español al alemán';
  $('t-pregunta').textContent = r ? r[sentido] : palabra[sentido];
  $('t-pregunta').lang = sentido;
  $('resp').lang = sentido === 'de' ? 'es' : 'de';
  $('resp').value = r ? r.respuesta : '';
  $('t-nose').hidden = !!r;
  $('t-boton').textContent = !r ? 'Comprobar' : terminada() ? 'Ver resultado' : 'Siguiente';
  $('t-solucion').replaceChildren(...(r ? solucion(r) : []));
}

function solucion(r) {
  const out = [
    el('p', { className: 'veredicto ' + (r.ok ? 'bien' : 'mal'), textContent: r.ok ? '✓ Correcto' : '✗ Incorrecto' }),
    el('p', {}, el('b', { textContent: r.de }), ' = ', el('b', { textContent: r.es })),
  ];
  if (r.formas) out.push(el('dl', { className: 'formas' },
    el('dt', { textContent: 'Pasado' }), el('dd', { textContent: r.formas.past, lang: 'de' }),
    el('dt', { textContent: 'Participio' }), el('dd', { textContent: r.formas.part, lang: 'de' })));
  return out;
}

function responder(texto) {
  enExclusiva('modo-aviso', async () => {
    const { sentido, palabra } = preguntaActual();
    const ok = corregir(texto, palabra, sentido, palabras);
    const nueva = { ...palabra, intentos: palabra.intentos + 1, aciertos: palabra.aciertos + (ok ? 1 : 0) };
    const r = { ok, respuesta: texto, de: palabra.de, es: palabra.es, formas: formasDePalabra(palabra) };
    const sig = { ...tanda, resultados: [...tanda.resultados, r] };
    const fin = sig.resultados.length === sig.preguntas.length
      ? { fecha: Date.now(), aciertos: sig.resultados.filter(x => x.ok).length, total: sig.preguntas.length } : null;
    try { await db.guardarRespuesta(nueva, sig, fin); }
    catch (e) { $('t-solucion').textContent = 'No se pudo guardar la respuesta. Inténtalo otra vez.'; throw e; }
    palabras = palabras.map(p => p.id === nueva.id ? nueva : p);
    tanda = sig;
    pintarPregunta();
    $('t-solucion').scrollIntoView({ block: 'nearest' });
  });
}

// Tras responder no se puede cambiar el texto, pero el campo sigue enfocado
// para que el teclado no se cierre y se pueda seguir pulsando Intro.
$('resp').addEventListener('beforeinput', ev => {
  if (respondida() && ev.inputType !== 'insertLineBreak') ev.preventDefault();
});
$('f-resp').onsubmit = ev => {
  ev.preventDefault();
  if (ocupado) return;
  if (respondida()) {
    tanda.i++;
    pintarAprender();
    if (terminada()) document.activeElement?.blur(); else $('resp').focus();
    return;
  }
  const texto = limpio($('resp').value);
  if (texto) responder(texto); else $('resp').focus();
};
$('t-nose').onclick = () => { if (!respondida()) { $('resp').focus(); responder(''); } };

function pintarResumen() {
  const rs = tanda.resultados, fallos = rs.filter(r => !r.ok);
  const salir = otra => () => { jugando = false; tanda = null; db.borrarEnCurso(); if (otra) $('modo-aleatorio').click(); else pintarAprender(); };
  $('resumen').replaceChildren(
    el('div', { className: 'tarjeta' },
      el('p', { textContent: 'Tanda terminada' }),
      el('p', { className: 'nota-grande', textContent: `${rs.length - fallos.length}/${rs.length}` }),
      el('div', { className: 'botones' },
        el('button', { textContent: 'Terminar', onclick: salir(false) }),
        el('button', { className: 'principal', textContent: 'Otra tanda', onclick: salir(true) }))),
    ...(fallos.length ? [el('h2', { textContent: 'Fallos' }), el('ul', { className: 'lista' }, ...fallos.map(r =>
      el('li', {}, el('div', { className: 'dato' }, el('span', {}, `${r.de} = ${r.es}`,
        el('small', { textContent: r.respuesta ? `Tu respuesta: ${r.respuesta}` : 'Sin respuesta' }))))))] : []));
}

/* ---------- Coche ---------- */
let enCoche = false;
// Segundos de espera para el Bluetooth del coche. La web no puede saber si está conectado: se elige a mano.
let pausaBluetooth = 0;
try { pausaBluetooth = [1, 2, 3].find(s => s === Number(localStorage.getItem('pausaBluetooth'))) || 0; } catch { /* sin almacenamiento */ }
const textoBluetooth = () => 'Bluetooth: ' + (pausaBluetooth ? `${pausaBluetooth} s` : 'no');
function cambiarBluetooth(ev) {
  pausaBluetooth = (pausaBluetooth + 1) % 4;
  try { localStorage.setItem('pausaBluetooth', pausaBluetooth); } catch { /* vale solo para esta vez */ }
  ev.currentTarget.textContent = textoBluetooth();
}
const coche = crearCoche({ palabras: () => palabras, formas: formasDePalabra, pintar: pintarCoche, pausaBluetooth: () => pausaBluetooth });
function cerrarCoche() {
  if (!enCoche) return;
  coche.salir();
  enCoche = false;
  $('coche').hidden = true;
}
$('modo-coche').onclick = () => {
  if (!palabras.length) return avisar('modo-aviso', 'Primero añade alguna palabra en Introducir.', true);
  avisar('modo-aviso', '');
  enCoche = true;
  $('coche').hidden = false;
  coche.empezar(true);
  pintarAprender();
};

const MOTIVOS = {
  'not-allowed': 'No hay permiso para usar el micrófono, o iOS no lo permite en esta app.',
  'service-not-allowed': 'iOS no permite reconocer la voz en esta app. Comprueba que esté activado Ajustes → General → Teclado → Dictado.',
  'no-disponible': 'Aquí no hay reconocimiento de voz.',
  'sordo': 'El micrófono está encendido, pero no me llega sonido. Es un fallo conocido de iOS 27: cierra la app del todo, espera un minuto y vuelve a abrirla.',
  'network': 'Para reconocer la voz hace falta conexión a internet.',
};
const VEREDICTOS = { bien: '✓ Correcto', mal: '✗ Incorrecto', articulo: '✗ Falla el artículo', nada: 'No te he oído' };
function pintarCoche(estado, d) {
  const linea = (textContent, className = 'estado') => el('p', { className, textContent });
  const boton = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
  const botones = (...bs) => el('div', { className: 'botones' }, ...bs);
  const palabra = d.n ? [linea(`Palabra ${d.n} de ${d.total}`, 'nota'), el('p', { className: 'grande', lang: d.idioma, textContent: d.texto })] : [];
  const contenido = {
    preparando: () => [linea('Seguimos…')],
    ronda: () => [linea(d.texto, 'grande ronda')],
    espera: () => [linea('Un momento…')],
    prueba: () => [linea(d.aviso || 'Prueba terminada', 'grande'), ...d.lineas.map(t => linea(t, 'nota')),
      ...(d.codigo ? [linea(d.codigo, 'grande'), linea('Este es el código de la prueba.', 'nota'),
        botones(boton('Repetir', coche.probar), boton('Jugar', () => coche.empezar(true), 'principal'))] : [])],
    palabra: () => [...palabra, linea('🔊')],
    escucha: () => [...palabra, linea(d.conMicro ? '🎤 Contesta ahora' : 'Contesta en voz alta…')],
    solucion: () => [...palabra,
      ...(d.juicio ? [linea(VEREDICTOS[d.juicio], 'veredicto ' + (d.juicio === 'bien' ? 'bien' : 'mal'))] : []),
      el('p', {}, el('b', { textContent: d.de }), ' = ', el('b', { textContent: d.es })),
      ...(d.formas ? [linea(`${d.formas.past} · ${d.formas.part}`, 'nota')] : []),
      ...(d.oido ? [linea(`He entendido: ${d.oido}`, 'nota')] : [])],
    preguntar: () => [...(d.aciertos == null ? [] : [linea(`${d.aciertos}/${d.total}`, 'nota-grande')]),
      linea('¿Quieres jugar otra vez?', 'grande'), botones(boton('No', coche.noMas), boton('Sí', coche.otra, 'principal'))],
    pausa: () => [linea('Juego en pausa', 'grande'), botones(boton('Continuar', coche.seguir, 'principal'))],
    sinVoz: () => [linea('No puedo escucharte', 'grande'), linea(MOTIVOS[d.codigo] || 'El reconocimiento de voz no ha respondido.', ''),
      linea(`Código: ${d.codigo}`, 'nota'),
      linea('Puedes jugar sin micrófono: digo la palabra, te dejo 5 segundos para contestar y digo la solución.', 'nota'),
      boton('Probar micrófono', coche.probar, 'enlace'),
      botones(boton('Reintentar', () => coche.empezar(true)), boton('Sin micrófono', () => coche.empezar(false), 'principal'))],
    fin: () => [linea('Hasta luego', 'grande'), linea('El juego ha terminado. Ya puedes cerrar la app.', '')],
  }[estado]();
  $('coche').replaceChildren(
    el('div', { className: 'fila' }, el('span', { textContent: 'Coche' }),
      boton(textoBluetooth(), cambiarBluetooth, 'enlace'),
      boton(estado === 'fin' ? 'Volver' : 'Salir', () => { cerrarCoche(); pintarAprender(); }, 'enlace')),
    el('div', { className: 'tarjeta' }, ...contenido));
}

/* ---------- Estadísticas ---------- */
const fmt = o => { const f = new Intl.DateTimeFormat('es', o); return ms => f.format(ms); };
const diaCorto = fmt({ day: 'numeric', month: 'numeric' });
const fechaHora = fmt({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

async function pintarEstadisticas() {
  const tandas = (await db.tandas()).sort((a, b) => a.fecha - b.fecha || a.id - b.id);
  if (!tandas.length) {
    return $('est').replaceChildren(el('p', { className: 'tarjeta vacio', textContent: 'Aquí verás el acierto de cada tanda cuando termines la primera.' }));
  }
  const caja = el('div', { className: 'grafico' });
  $('est').replaceChildren(
    el('div', { className: 'tarjeta' }, el('b', { textContent: 'Acierto por tanda' }),
      el('p', { className: 'nota', textContent: 'De la más antigua a la más reciente. Toca un punto para ver el detalle.' }), caja),
    el('h2', {}, 'Tandas ', el('span', { textContent: tandas.length })),
    el('ul', { className: 'lista' }, ...tandas.map((t, i) => el('li', {}, el('div', { className: 'dato' },
      el('span', {}, `Tanda ${i + 1}`, el('small', { textContent: fechaHora(t.fecha) })),
      el('span', { className: 'der', textContent: `${t.aciertos}/${t.total} · ${porcentaje(t)} %` })))).reverse()));
  dibujar(caja, tandas);
}

function dibujar(caja, tandas) {
  const alto = 210, arriba = 24, abajo = 182, anchoEje = 44, margen = 26;
  const visible = caja.clientWidth - anchoEje;
  const n = tandas.length;
  const hueco = n > 1 ? Math.min(64, Math.max(28, (visible - 2 * margen) / (n - 1))) : 0;
  const ancho = Math.max(visible, 2 * margen + hueco * (n - 1));
  const x = i => margen + i * hueco, y = v => abajo - (abajo - arriba) * v / 100;

  const eje = svg('svg', { width: anchoEje, height: alto, 'aria-hidden': 'true' });
  const g = svg('svg', { width: ancho, height: alto, role: 'img', 'aria-label': `Porcentaje de acierto de ${n} tandas; los valores están en la lista de abajo` });
  for (const v of [0, 25, 50, 75, 100]) {
    if (v % 50 === 0) eje.append(svg('text', { x: anchoEje - 6, y: y(v) + 4, 'text-anchor': 'end' }, `${v} %`));
    g.append(svg('line', { class: v ? 'rejilla' : 'eje', x1: 0, x2: ancho, y1: y(v), y2: y(v) }));
  }
  const cada = hueco ? Math.ceil(48 / hueco) : 1;
  tandas.forEach((t, i) => {
    // Las etiquetas se cuentan desde el final para que la última tanda siempre lleve fecha.
    if ((n - 1 - i) % cada === 0) g.append(svg('text', { x: x(i), y: alto - 8, 'text-anchor': 'middle' }, diaCorto(t.fecha)));
  });
  const guia = svg('line', { class: 'guia', y1: arriba, y2: abajo, visibility: 'hidden' });
  g.append(guia, svg('polyline', { class: 'trazo', points: tandas.map((t, i) => `${x(i)},${y(porcentaje(t))}`).join(' ') }));
  tandas.forEach((t, i) => g.append(svg('circle', { class: 'punto', cx: x(i), cy: y(porcentaje(t)), r: 5 })));
  const ult = porcentaje(tandas[n - 1]);
  const baja = n > 1 && porcentaje(tandas[n - 2]) > ult && ult >= 15; // debajo del punto, para no pisar la línea
  g.append(svg('text', { class: 'valor', x: x(n - 1), y: y(ult) + (baja ? 20 : -10), 'text-anchor': 'middle' }, `${ult} %`));

  const rollo = el('div', { className: 'rollo' }, g), globo = el('div', { className: 'globo', hidden: true });
  caja.append(eje, rollo, globo);
  rollo.scrollLeft = ancho;

  const ocultar = () => { globo.hidden = true; guia.setAttribute('visibility', 'hidden'); };
  const senalar = ev => {
    const px = ev.clientX - g.getBoundingClientRect().left;
    const i = hueco ? Math.max(0, Math.min(n - 1, Math.round((px - margen) / hueco))) : 0;
    const t = tandas[i];
    guia.setAttribute('x1', x(i)); guia.setAttribute('x2', x(i)); guia.setAttribute('visibility', 'visible');
    globo.textContent = `${t.aciertos}/${t.total} · ${fechaHora(t.fecha)}`;
    globo.hidden = false;
    const cx = anchoEje + x(i) - rollo.scrollLeft - globo.offsetWidth / 2;
    globo.style.left = Math.max(0, Math.min(caja.clientWidth - globo.offsetWidth, cx)) + 'px';
    // Arriba tapa los puntos altos: en ese caso baja a la base del gráfico.
    globo.style.top = porcentaje(t) > 70 ? '140px' : '0';
  };
  g.addEventListener('click', senalar);
  g.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse') senalar(ev); });
  g.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') ocultar(); });
  rollo.addEventListener('scroll', ocultar);
}
addEventListener('resize', () => { if (!$('estadisticas').hidden) pintarEstadisticas(); });

/* ---------- Copia de seguridad ---------- */

$('exportar').onclick = async () => {
  try {
    const copia = JSON.stringify({ app: 'vocabulario', version: 1, palabras, tandas: await db.tandas() }, null, 1);
    const hoy = new Date(), dd = n => String(n).padStart(2, '0');
    const nombre = `vocabulario-${hoy.getFullYear()}-${dd(hoy.getMonth() + 1)}-${dd(hoy.getDate())}.json`;
    const archivo = new File([copia], nombre, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
      await navigator.share({ files: [archivo] });
    } else {
      const url = URL.createObjectURL(archivo);
      el('a', { href: url, download: nombre }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    avisar('c-aviso', 'Copia creada.');
  } catch (e) {
    if (e.name !== 'AbortError') avisar('c-aviso', 'No se pudo exportar: ' + e.message, true);
  }
};
$('importar').onclick = () => $('archivo').click();
$('archivo').onchange = async () => {
  const f = $('archivo').files[0];
  $('archivo').value = '';
  if (!f) return;
  let copia;
  try { copia = validarCopia(JSON.parse(await f.text())); }
  catch { return avisar('c-aviso', 'El archivo no es una copia válida de esta app.', true); }
  if (!confirm(`La copia tiene ${copia.palabras.length} palabras y ${copia.tandas.length} tandas. Sustituirá a todo lo que hay ahora. ¿Continuar?`)) return;
  enExclusiva('c-aviso', async () => {
    await db.reemplazarTodo(copia);
    palabras = await db.palabras();
    tanda = null; jugando = false;
    await pintarEstadisticas();
    avisar('c-aviso', 'Copia restaurada.');
  });
};

/* ---------- Arranque ---------- */
mostrar('introducir');
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
