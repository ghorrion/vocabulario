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
// iOS 27 deja el micrófono sordo (arranca, pero no le llega sonido) si se corta una escucha con
// stop() o abort(), y a veces durante minutos: https://bugs.webkit.org/show_bug.cgi?id=321436
// Lo que lo evita: hablar justo antes de cada escucha, un reconocedor nuevo cada vez y dejar que
// termine solo. Solo se corta si no acaba nunca o si se sale del juego.
const Reconocedor = window.SpeechRecognition || window.webkitSpeechRecognition;
let oyendo = null;
class SinVoz extends Error {}

// Devuelve { textos, sonido }: transcripciones posibles ([] si hay silencio) y si ha llegado algún sonido.
// Lanza SinVoz si no se puede escuchar.
function escuchar(idioma, { primera = false } = {}) {
  return new Promise((ok, mal) => {
    if (!Reconocedor) return mal(new SinVoz('no-disponible'));
    const r = new Reconocedor();
    let textos = [], sonido = false, fijo = false, reloj, hecho = false, arrancado = false;
    const cerrar = (error, cortar = true) => {
      if (hecho) return;
      hecho = true;
      clearTimeout(reloj);
      oyendo = null;
      if (cortar) try { r.abort(); } catch { /* ya parado */ }
      if (error) mal(new SinVoz(error)); else ok({ textos, sonido });
    };
    const alCabo = (ms, error) => { clearTimeout(reloj); reloj = setTimeout(() => cerrar(error), ms); };
    r.lang = VOZ[idioma];
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 5;
    r.onstart = () => { arrancado = true; alCabo(20000); };
    r.onsoundstart = r.onspeechstart = () => { sonido = true; };
    r.onresult = ev => {
      if (fijo) return;
      sonido = true;
      const partes = [...ev.results];
      const n = Math.max(...partes.map(p => p.length));
      textos = Array.from({ length: n }, (_, k) => partes.map(p => (p[k] || p[0]).transcript).join(' ').trim()).filter(Boolean);
      alCabo(8000); // ya hay respuesta: se espera a que iOS cierre la escucha
    };
    r.onerror = ev => {
      if (['no-speech', 'aborted'].includes(ev.error)) return; // después llega onend
      cerrar(ev.error || 'desconocido', false);
    };
    r.onend = () => cerrar(arrancado ? null : 'no-arranca', false);
    oyendo = {
      cancelar: () => { textos = []; cerrar(); },
      // Respuesta dada con un botón: también se deja terminar la escucha.
      responder: t => { textos = [t]; fijo = true; alCabo(6000); },
    };
    // La primera vez puede salir el permiso del micrófono: hay que dar tiempo a aceptarlo.
    alCabo(primera ? 30000 : 6000, 'no-arranca');
    try { r.start(); } catch (e) { cerrar(e.name || 'start', false); }
  });
}

/* ---------- Juego ---------- */
const PARADO = Symbol('parado');

// pintar(estado, datos) dibuja la pantalla.
// Estados: preparando, espera, prueba, palabra, escucha, solucion, preguntar, sinVoz, pausa, fin.
export function crearCoche({ palabras, formas, pintar }) {
  let turno = 0;        // cambia al parar: lo que estuviera en marcha se abandona
  let partida = null;   // solo en memoria
  let enMarcha = false;
  let bloqueo = null;

  const ui = (estado, datos = {}) => {
    enMarcha = ['preparando', 'espera', 'palabra', 'escucha', 'solucion'].includes(estado);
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
  // Siempre justo después de hablar. Si repetidamente no llega sonido, avisa en vez de seguir a ciegas.
  let oido = false, silencios = 0;
  const oir = async (paso, idioma) => {
    const { textos, sonido } = await paso(escuchar(idioma, { primera: !oido && !silencios }));
    if (sonido || textos.length) { oido = true; silencios = 0; }
    else if (++silencios >= (oido ? 4 : 2)) throw new SinVoz('sordo');
    return textos;
  };

  async function jugar(paso) {
    const { preguntas, conMicro } = partida;
    while (partida.i < preguntas.length) {
      const { palabra: p, sentido } = preguntas[partida.i], destino = sentido === 'de' ? 'es' : 'de';
      const datos = { n: partida.i + 1, total: preguntas.length, texto: p[sentido], idioma: sentido };
      let juicio, intentos = 0;
      do {
        ui('palabra', datos);
        await hablar(paso, p[sentido], sentido);
        ui('escucha', { ...datos, conMicro });
        if (!conMicro) { await paso(esperar(5000)); break; }
        const textos = await oir(paso, destino);
        juicio = juzgarVoz(textos, p, sentido, palabras());
        datos.oido = textos[0];
        if (juicio === 'nada') intentos++;
      } while (juicio === 'repite' || juicio === 'nada' && intentos < 2);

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
    mantenerPantalla();
    if (!seguir) nueva(conMicro);
    oido = false; silencios = 0;
    ui('preparando');
    const saludo = decir(seguir ? 'Seguimos' : 'Empezamos', 'es');
    return ejecutar(async paso => {
      await paso(saludo);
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
    otra: () => {
      if (!oyendo) return arrancar(partida.conMicro, false);
      oyendo.responder('sí');
      ui('espera');
    },
    // Tres rondas de hablar y escuchar, como en el juego. Código: 0 no arranca, 1 sordo, 2 oye, 3 entiende.
    probar: () => {
      parar();
      partida = null;
      const lineas = [], codigo = [navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'app' : 'web'];
      const ver = aviso => ui('prueba', { lineas: [...lineas], aviso, codigo: aviso ? null : codigo.join('-') });
      return ejecutar(async paso => {
        for (let n = 1; n <= 3; n++) {
          ver('Escucha…');
          await hablar(paso, `Prueba ${n}. Di: uno, dos, tres.`, 'es');
          ver('🎤 Di: uno, dos, tres');
          let nivel, detalle;
          try {
            const { textos, sonido } = await paso(escuchar('es', { primera: n === 1 }));
            nivel = textos.length ? 3 : sonido ? 2 : 1;
            detalle = textos[0] ? `entiendo «${textos[0]}»` : sonido ? 'oigo, pero no entiendo' : 'no me llega sonido';
          } catch (e) {
            if (!(e instanceof SinVoz)) throw e;
            nivel = 0; detalle = e.message;
          }
          lineas.push(`Prueba ${n}: ${detalle}`);
          codigo.push(nivel);
        }
        ver(null);
      });
    },
    noMas: () => { parar(); return ejecutar(terminar); },
    salir: () => { parar(); partida = null; enMarcha = false; },
  };
}
