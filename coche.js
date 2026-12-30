// Modo Coche: la app dice la palabra y escucha la respuesta. No guarda nada.
import { crearTanda, juzgarVoz, respuestaSiNo } from './logic.js';

const VOZ = { de: 'de-DE', es: 'es-ES' };
const esperar = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Hablar ---------- */
let frase; // referencia viva: si se pierde, algunos navegadores no avisan del final
function decir(texto, idioma) {
  return new Promise(fin => {
    const limpio = texto.replace(/[()]/g, ' ').trim();
    if (!limpio || !window.speechSynthesis) return fin();
    frase = new SpeechSynthesisUtterance(limpio);
    frase.lang = VOZ[idioma];
    const codigo = v => v.lang.replace('_', '-');
    const voces = speechSynthesis.getVoices().filter(v => codigo(v).startsWith(idioma));
    const voz = voces.find(v => codigo(v) === VOZ[idioma]) || voces[0];
    if (voz) frase.voice = voz;
    frase.rate = 0.95;
    // iOS a veces no avisa de que ha terminado: no esperar para siempre.
    const tope = setTimeout(() => { speechSynthesis.cancel(); fin(); }, 4000 + limpio.length * 150);
    frase.onend = frase.onerror = () => { clearTimeout(tope); fin(); };
    speechSynthesis.speak(frase);
  });
}

/* ---------- Escuchar ---------- */
const Reconocedor = window.SpeechRecognition || window.webkitSpeechRecognition;
let oyendo = null;
class SinVoz extends Error {}

// Devuelve las transcripciones posibles ([] si hay silencio). Lanza SinVoz si no se puede escuchar.
function escuchar(idioma, { soloProbar = false } = {}) {
  return new Promise((ok, mal) => {
    if (!Reconocedor) return mal(new SinVoz('no-disponible'));
    const r = new Reconocedor();
    let textos = [], reloj, hecho = false, arrancado = false;
    const cerrar = error => {
      if (hecho) return;
      hecho = true;
      clearTimeout(reloj);
      oyendo = null;
      try { r.abort(); } catch { /* ya parado */ }
      if (error) mal(new SinVoz(error)); else ok(textos);
    };
    const alCabo = (ms, error) => { clearTimeout(reloj); reloj = setTimeout(() => cerrar(error), ms); };
    r.lang = VOZ[idioma];
    r.interimResults = true;
    r.maxAlternatives = 5;
    r.onstart = () => { arrancado = true; if (soloProbar) cerrar(); else alCabo(8000); };
    r.onresult = ev => {
      const partes = [...ev.results];
      const n = Math.max(...partes.map(p => p.length));
      textos = Array.from({ length: n }, (_, k) => partes.map(p => (p[k] || p[0]).transcript).join(' ').trim()).filter(Boolean);
      // iOS no siempre marca el resultado como definitivo: vale tras un momento sin cambios.
      if (partes.every(p => p.isFinal)) cerrar(); else if (textos.length) alCabo(1400);
    };
    r.onerror = ev => cerrar(['no-speech', 'aborted'].includes(ev.error) ? null : ev.error || 'desconocido');
    r.onend = () => cerrar(arrancado ? null : 'no-arranca');
    oyendo = { cancelar: () => { textos = []; cerrar(); } };
    // La primera vez sale el permiso del micrófono: hay que dar tiempo a aceptarlo.
    alCabo(soloProbar ? 30000 : 4000, 'no-arranca');
    try { r.start(); } catch (e) { cerrar(e.name || 'start'); }
  });
}

/* ---------- Prueba del micrófono ---------- */
// Escucha apuntando todo lo que pasa. nivel: 0 nada, 1 error, 2 arranca, 3 detecta sonido, 4 entiende.
function sondear(ms) {
  return new Promise(fin => {
    if (!Reconocedor) return fin({ nivel: 0, detalle: 'no existe' });
    const r = new Reconocedor();
    let nivel = 0, detalle = 'sin respuesta', hecho = false;
    const cerrar = () => {
      if (hecho) return;
      hecho = true;
      clearTimeout(reloj);
      oyendo = null;
      try { r.abort(); } catch { /* ya parado */ }
      fin({ nivel, detalle });
    };
    const sube = (n, d) => { if (n > nivel) { nivel = n; detalle = d; } };
    const reloj = setTimeout(cerrar, ms);
    r.lang = VOZ.es;
    r.interimResults = true;
    r.onstart = () => sube(2, 'arranca, pero no oye');
    r.onsoundstart = r.onspeechstart = () => sube(3, 'oye, pero no entiende');
    r.onresult = ev => { sube(4, `entiende: ${ev.results[0][0].transcript}`); if (ev.results[0].isFinal) cerrar(); };
    r.onerror = ev => { if (nivel < 4) { detalle = `${detalle} (${ev.error})`; nivel = nivel || 1; } cerrar(); };
    r.onend = cerrar;
    oyendo = { cancelar: cerrar };
    try { r.start(); } catch (e) { nivel = 1; detalle = e.name; cerrar(); }
  });
}

// Micrófono sin el reconocimiento de Apple. nivel: 0 no se puede abrir, 1 silencio, 2 llega sonido.
async function medirSonido(ms) {
  let flujo, ctx;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    await Promise.race([ctx.resume(), esperar(1000)]);
    const an = ctx.createAnalyser(), datos = new Float32Array(an.fftSize);
    ctx.createMediaStreamSource(flujo).connect(an);
    let pico = 0;
    for (const hasta = Date.now() + ms; Date.now() < hasta; await esperar(50)) {
      an.getFloatTimeDomainData(datos);
      for (const x of datos) pico = Math.max(pico, Math.abs(x));
    }
    return { nivel: pico > 0.02 ? 2 : 1, detalle: `volumen ${Math.round(pico * 100)} (${ctx.state})` };
  } catch (e) {
    return { nivel: 0, detalle: e.name || 'error' };
  } finally {
    flujo?.getTracks().forEach(t => t.stop());
    ctx?.close().catch(() => {});
  }
}

/* ---------- Juego ---------- */
const PARADO = Symbol('parado');

// pintar(estado, datos) dibuja la pantalla.
// Estados: preparando, prueba, palabra, escucha, solucion, preguntar, sinVoz, pausa, fin.
export function crearCoche({ palabras, formas, pintar }) {
  let turno = 0;        // cambia al parar: lo que estuviera en marcha se abandona
  let partida = null;   // solo en memoria
  let enMarcha = false;
  let bloqueo = null;

  const ui = (estado, datos = {}) => {
    enMarcha = ['preparando', 'palabra', 'escucha', 'solucion'].includes(estado);
    pintar(estado, datos);
  };

  async function mantenerPantalla() {
    const mio = turno;
    try {
      const b = await navigator.wakeLock?.request('screen');
      if (mio + 1 < turno) b?.release(); else bloqueo = b;
    } catch { /* sin permiso o no disponible */ }
  }
  function parar() {
    turno++;
    oyendo?.cancelar();
    window.speechSynthesis?.cancel();
    bloqueo?.release?.().catch(() => {});
    bloqueo = null;
  }

  // Ejecuta fn y la abandona en silencio si se para el juego.
  async function ejecutar(fn) {
    const mio = ++turno;
    const paso = async promesa => { const v = await promesa; if (mio !== turno) throw PARADO; return v; };
    try { await fn(paso); }
    catch (e) {
      if (e === PARADO || mio !== turno) return;
      if (!(e instanceof SinVoz)) console.error(e);
      parar();
      ui('sinVoz', { codigo: e.message });
    }
  }
  const hablar = (paso, texto, idioma) => paso(decir(texto, idioma));
  const oir = async (paso, idioma) => {
    await paso(esperar(200)); // para que no se oiga a sí misma
    return paso(escuchar(idioma));
  };

  async function jugar(paso) {
    const { preguntas, conMicro } = partida;
    while (partida.i < preguntas.length) {
      const { palabra: p, sentido } = preguntas[partida.i], destino = sentido === 'de' ? 'es' : 'de';
      const datos = { n: partida.i + 1, total: preguntas.length, texto: p[sentido], idioma: sentido };
      let juicio, silencios = 0;
      do {
        ui('palabra', datos);
        await hablar(paso, p[sentido], sentido);
        ui('escucha', { ...datos, conMicro });
        if (!conMicro) { await paso(esperar(5000)); break; }
        const textos = await oir(paso, destino);
        juicio = juzgarVoz(textos, p, sentido, palabras());
        datos.oido = textos[0];
        if (juicio === 'nada') silencios++;
      } while (juicio === 'repite' || juicio === 'nada' && silencios < 2);

      // Ya contestada: si se pausa durante la solución, no se vuelve a preguntar ni a contar.
      partida.i++;
      if (juicio === 'bien') partida.aciertos++;
      const f = formas(p);
      ui('solucion', { ...datos, juicio, de: p.de, es: p.es, formas: f });
      if (juicio === 'bien') await hablar(paso, 'Correcto', 'es');
      else {
        const aviso = { mal: 'No. Es', articulo: 'Casi. Falla el artículo. Es', nada: 'La respuesta es' }[juicio];
        if (aviso) await hablar(paso, aviso, 'es');
        await hablar(paso, p[destino], destino);
      }
      if (f) await hablar(paso, `${f.past}, ${f.part}`.replace(/—,? ?/g, ''), 'de');
      await paso(esperar(700));
    }
    await preguntar(paso);
  }

  async function preguntar(paso) {
    const { conMicro, aciertos, preguntas } = partida;
    ui('preguntar', { aciertos: conMicro ? aciertos : null, total: preguntas.length });
    await hablar(paso, (conMicro ? `Has acertado ${aciertos} de ${preguntas.length}. ` : '') + '¿Quieres jugar otra vez?', 'es');
    for (let intento = 0; conMicro && intento < 3; intento++) {
      if (intento) await hablar(paso, '¿Jugamos otra vez? Di sí o no.', 'es');
      const r = respuestaSiNo(await oir(paso, 'es'));
      if (r === 'si') { nueva(true); return jugar(paso); }
      if (r === 'no') return terminar(paso);
    }
    // Sin respuesta: quedan los botones en pantalla.
  }

  async function terminar(paso) {
    await hablar(paso, 'Hasta luego', 'es');
    parar();
    partida = null;
    ui('fin');
    window.close(); // iOS no suele permitirlo; por eso queda la pantalla de despedida
  }

  function nueva(conMicro) {
    // Sin pasar los aciertos, todas las palabras tienen la misma probabilidad.
    const lista = palabras();
    const preguntas = crearTanda(lista.map(p => ({ id: p.id })))
      .map(q => ({ ...q, palabra: lista.find(p => p.id === q.id) }));
    partida = { preguntas, i: 0, aciertos: 0, conMicro };
  }

  // Debe llamarse desde un toque: solo así deja iOS hablar y pedir el micrófono.
  function arrancar(conMicro, seguir) {
    parar();
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(' '));
    mantenerPantalla();
    if (!seguir) nueva(conMicro);
    ui('preparando');
    return ejecutar(async paso => {
      if (conMicro) await paso(escuchar('es', { soloProbar: true }));
      await jugar(paso);
    });
  }

  document.addEventListener('visibilitychange', () => {
    // Con la pantalla apagada o en otra app, iOS corta el micrófono y la voz.
    if (!document.hidden || !partida) return;
    const jugando = enMarcha;
    parar();
    if (jugando) ui('pausa');
  });

  return {
    empezar: conMicro => arrancar(conMicro, false),
    seguir: () => arrancar(partida.conMicro, true),
    otra: () => arrancar(partida.conMicro, false),
    // Cuatro pruebas por separado: escuchar tras un toque, abrir el micrófono, hablar y escuchar sin toque.
    probar: () => {
      parar();
      partida = null;
      const lineas = [], codigo = [navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'app' : 'web'];
      const ver = aviso => ui('prueba', { lineas: [...lineas], aviso, codigo: aviso ? null : codigo.join('-') });
      const anotar = (letra, nombre, r) => { lineas.push(`${nombre}: ${r.detalle}`); codigo.push(letra + r.nivel); };
      const primera = sondear(8000);
      ver('Di en voz alta: uno, dos, tres.');
      return ejecutar(async paso => {
        anotar('A', '1. Escuchar', await paso(primera));
        ver('Otra vez: uno, dos, tres.');
        await paso(esperar(500));
        anotar('B', '2. Micrófono', await paso(medirSonido(4000)));
        ver('Ahora hablo yo.');
        const t0 = Date.now();
        await paso(decir('Ahora hablo yo. Después, di otra vez uno, dos, tres.', 'es'));
        const s = Math.round((Date.now() - t0) / 100) / 10;
        anotar('C', '3. Hablar', { nivel: s < 1 ? 0 : s > 11 ? 1 : 2, detalle: `${s} s` });
        ver('Por última vez: uno, dos, tres.');
        await paso(esperar(300));
        anotar('D', '4. Escuchar después de hablar', await paso(sondear(8000)));
        ver(null);
      });
    },
    noMas: () => { parar(); return ejecutar(terminar); },
    salir: () => { parar(); partida = null; enMarcha = false; },
  };
}
