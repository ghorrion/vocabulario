// Artículo de los sustantivos y corrección de verbos mal escritos, sin conexión.
import { SUSTANTIVOS, AMBIGUOS, FUNCION, ADJETIVADOS, VERBOS } from './lexico.js';
import { esVerboConocido, esInfinitivoEspanol, plano } from './verbs.js';
import { variantes, normalizar } from './logic.js';

const ART = { m: 'der', f: 'die', n: 'das', p: 'die' };

const generos = new Map();   // 'Hund' -> 'm'
const porPlano = new Map();  // 'hund' -> 'Hund'
for (const g in SUSTANTIVOS) for (const w of SUSTANTIVOS[g].split(' ')) generos.set(w, g);
for (const w of generos.keys()) { const k = plano(w.toLowerCase()); if (!porPlano.has(k)) porPlano.set(k, w); }
const ambiguos = new Set(AMBIGUOS.split(' ')), funcion = new Set(FUNCION.split(' '));
const adjetivados = new Set(ADJETIVADOS.split(' '));
const verbos = VERBOS.split(' '), verbosPlanos = new Set(verbos.map(plano));

// Palabras con varios géneros: el artículo depende del significado.
// género:raíces de la traducción (sin tildes); el primer género es el preferente.
const POR_SIGNIFICADO = Object.fromEntries(`
See m:lago f:mar,oceano
Band n:cinta,lazo,vinculo,ligamento m:tomo,volumen f:grupo,banda,conjunto
Leiter m:jefe,director,lider,conductor,gerente,responsable f:escalera
Steuer f:impuesto,tasa,tributo n:volante,timon
Tor n:puerta,gol,porteria,porton,arco m:tonto,necio,loco
Kiefer m:mandibula,maxilar,quijada f:pino
Gehalt n:sueldo,salario,paga m:contenido
Verdienst m:ganancia,ingreso,sueldo n:merito
Erbe n:herencia,patrimonio,legado m:heredero
Teil m:parte n:pieza,componente
Golf m:golfo n:golf
Kunde m:cliente f:noticia
Flur m:pasillo,corredor,vestibulo f:campo
Messer n:cuchill,navaja m:medidor
Schild n:letrero,senal,cartel,rotulo,placa m:escudo
Bauer m:campesin,agricultor,granjero,peon n:jaula
Heide f:brezal,landa m:pagan
Hut m:sombrero,gorro f:guardia,cuidado
Mast m:mastil,poste f:engorde,ceba
Mark f:marco n:medula,tuetano
Pony n:poni,pony m:flequillo
Tau m:rocio n:cuerda,soga,cabo,maroma
Weise f:manera,modo,forma,melodia m:sabi
Taube f:palom m:sord
Otter m:nutria f:vibora
Laster m:camion n:vicio
Bund m:alianza,federacion,union,liga n:manojo,ramo
Militär n:ejercito,fuerzas m:militar
Kristall m:cristal n:cristaleria
Harz n:resina m:harz
Single m:solter f:sencillo n:individual
Junge m:chico,nino,muchacho n:cria,cachorro
Gefallen m:favor n:placer,agrado
Stift m:lapiz,boli,rotulador,clavija n:convento,fundacion
Service m:servicio n:vajilla,juego
Alter n:edad,vejez m:viejo
Marsch m:marcha f:marisma
Plastik n:plastico f:escultura
Moment m:momento,instante n:factor
Wehr f:defensa n:presa,dique
Maß n:medida f:jarra
Orange f:naranja n:color
Elf f:once m:elfo,duende
Erkenntnis f:conocimiento,reconocimiento n:sentencia,fallo
Gift n:veneno
Korn n:grano,cereal m:aguardiente
Lot n:plomada,perpendicular
Ekel m:asco,repugnancia n:asqueroso
Haft f:prision,arresto,detencion
Mangel m:falta,carencia,defecto f:rodillo
Schock m:choque,shock
Koch m:cocinero
Reis m:arroz
Tausend n:mil
Hundert n:cien
Level n:nivel
Event n:evento
Tattoo n:tatuaje
Yoga n:yoga
Poster n:poster
Virus n:virus
Radio n:radio
Bikini m:bikini
Keks m:galleta
Schwulst m:pompa
Ort m:lugar,sitio
Tag m:dia
Mensch m:persona,humano,hombre
Loch n:agujero
Mund m:boca
Sinn m:sentido`.trim().split('\n').map(l => {
  const [w, ...gs] = l.split(' ');
  return [w, gs.map(g => { const [k, r] = g.split(':'); return [k, r.split(',')]; })];
}));

// { g: género, validos: los que no se deben corregir }
function elegirGenero(nombre, es) {
  const palabras = variantes(es).flatMap(v => normalizar(v, 'es').replace(/ñ/g, 'n').split(' '));
  const reglas = POR_SIGNIFICADO[nombre];
  if (reglas) {
    // Gana la primera traducción que encaje con algún significado.
    for (const p of palabras) for (const [g, raices] of reglas) {
      if (raices.some(r => r.length < 4 ? p === r || p === r + 's' : p.startsWith(r))) {
        return { g, validos: reglas.length === 1 ? g + generos.get(nombre).split('/')[0] : g };
      }
    }
    return { g: reglas[0][0], validos: generos.get(nombre) + reglas.map(r => r[0]).join('') };
  }
  const g = generos.get(nombre);
  // Adjetivos usados como nombre (Angestellte, Deutsche): según el género de la traducción.
  if (adjetivados.has(nombre)) {
    const p = palabras.find(x => !/^(el|la|un|una)$/.test(x)) || '';
    if (/o$/.test(p)) return { g: 'm', validos: 'mn' };
    if (/a$/.test(p)) return { g: 'f', validos: 'fn' };
    return { g: g[0], validos: 'mfnp' };
  }
  return { g: g[0], validos: g.split('/')[0] };
}

const TERMINACIONES = [[/(ung|heit|keit|schaft|tät|ion)$/, 'f'], [/(chen|lein)$/, 'n'], [/ismus$/, 'm']];
const mayuscula = s => s[0].toUpperCase() + s.slice(1);

// Una palabra suelta: { nombre, articulo, duda } o null si no es un sustantivo.
function analizar(v, es) {
  if (!/^[a-zäöüßé][a-zäöüßé-]+$/i.test(v)) return null;
  const min = v.toLowerCase(), enMayuscula = v[0] !== min[0];
  const nombre = generos.has(mayuscula(min)) ? mayuscula(min) : generos.has(v) ? v : porPlano.get(plano(min));
  const conArticuloEs = /^\s*(el|la|los|las|un|una|unos|unas)\s/i.test(es);

  if (esInfinitivoEspanol(es) && !(enMayuscula && nombre) && existe(min)) return null;
  if (nombre) {
    if (generos.get(nombre) === '-') return null;
    if (!enMayuscula && !conArticuloEs) {
      if (funcion.has(min)) return null;
      if (ambiguos.has(min)) return { nombre, articulo: null, duda: true };
    }
    const { g, validos } = elegirGenero(nombre, es);
    return { nombre, articulo: ART[g], validos: [...validos].map(x => ART[x]) };
  }
  if (!enMayuscula && !conArticuloEs && !/(ung|heit|keit|schaft|tät|ismus)$/.test(min)) return null;
  const n = mayuscula(v);
  // Compuesto: manda la última parte (Lieblings|farbe).
  for (let i = 3; i <= min.length - 3; i++) {
    const g = generos.get(mayuscula(min.slice(i)));
    if (g && g !== '-') return { nombre: n, articulo: ART[g[0]] };
  }
  if (enMayuscula && existe(min)) return { nombre: n, articulo: 'das' }; // infinitivo usado como nombre
  for (const [re, g] of TERMINACIONES) if (re.test(min)) return { nombre: n, articulo: ART[g] };
  return { nombre: n, articulo: null, duda: true };
}

// { de, nombre?, articulo?, duda? }; `nombre` solo si es una única palabra (para poder cambiarle el artículo).
export function ponerArticulo(de, es) {
  const vs = variantes(de), rs = vs.map(v => analizar(v, es));
  const texto = vs.map((v, i) => rs[i]?.articulo ? `${rs[i].articulo} ${rs[i].nombre}` : v).join(', ');
  return vs.length === 1 && rs[0] ? { de: texto, ...rs[0] } : { de: texto };
}

// Artículo escrito que no cuadra: { mal, bien, nombre, sugerencias } o null si no hay nada que objetar.
export function revisarArticulo(de, es) {
  const vs = variantes(de);
  for (let i = 0; i < vs.length; i++) {
    const m = /^(der|die|das)\s+(\S+)$/i.exec(vs[i]);
    if (!m) continue;
    const mal = m[1].toLowerCase(), r = analizar(mayuscula(m[2]), es);
    if (!r?.articulo || (r.validos || [r.articulo]).includes(mal)) continue;
    // "die Lehrer" = profesores: plural igual que el singular, o que no está en el diccionario.
    if (mal === 'die' && variantes(es).some(v => esPlural(v))) continue;
    const bien = `${r.articulo} ${r.nombre}`;
    return { mal, bien: r.articulo, nombre: r.nombre, sugerencias: [vs.map((v, j) => j === i ? bien : v).join(', ')] };
  }
  return null;
}
const SINGULAR_EN_S = /^(lunes|martes|miercoles|jueves|viernes|crisis|virus|autobus|bus|paraguas|pais|mes|ingles|frances|portugues|holandes|irlandes|japones|interes|tos|gas|dos|tres|seis|dios|analisis|dosis|tesis|oasis|atlas|cactus|compas|estres|reves|cumpleanos|sacacorchos|abrelatas|lavavajillas|rascacielos|paracaidas|parabrisas|parachoques|microondas|limpiaparabrisas|cascanueces|lavaplatos|salvavidas|chasis|bis|res|marques|cortes|arnes|as|jueces|gafas|tijeras|pantalones|vacaciones|alicates|tenazas)$/;
function esPlural(v) {
  const p = normalizar(v, 'es').replace(/ñ/g, 'n').split(' ');
  if (/^(los|las|unos|unas)$/.test(p[0])) return true;
  if (/^(el|la|un|una)$/.test(p[0])) return false;
  return p[0].endsWith('s') && !SINGULAR_EN_S.test(p[0]);
}

// Distancia de edición con transposiciones; confundir ä/a, ö/o, ü/u o ß/s cuesta la mitad,
// y olvidar una letra, algo menos que cambiarla.
const SIN = { ä: 'a', ö: 'o', ü: 'u', ß: 's' };
const base = c => SIN[c] || c;
export function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const x = a[i - 1], y = b[j - 1];
    let m = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 0.9, d[i - 1][j - 1] + (x === y ? 0 : base(x) === base(y) ? 0.5 : 1));
    if (i > 1 && j > 1 && x === b[j - 2] && a[i - 2] === y) m = Math.min(m, d[i - 2][j - 2] + 1);
    d[i][j] = m;
  }
  return d[a.length][b.length];
}

const existe = v => verbosPlanos.has(plano(v)) || esVerboConocido(v, x => verbosPlanos.has(plano(x)));

// null si no hay nada que objetar; si no, { mal, sugerencias: [textos completos corregidos] }.
export function revisarVerbo(de, es) {
  if (!esInfinitivoEspanol(es)) return null;
  const vs = variantes(de);
  for (let i = 0; i < vs.length; i++) {
    const partes = vs[i].replace(/\s*\([^)]*\)\s*$/, '').split(/\s+/);
    if (/^(der|die|das|ein|eine)$/i.test(partes[0])) continue;
    const mal = partes.at(-1), v = mal.toLowerCase();
    if (!/^[a-zäöüß]{2,}$/.test(v) || existe(v)) continue;
    const acabaEnN = v.endsWith('n');
    if (funcion.has(v) || ambiguos.has(v)) continue;
    if ((mal !== v || !acabaEnN) && porPlano.has(plano(v))) continue;
    const max = !acabaEnN || v.length <= 4 ? 1 : v.length <= 8 ? 2 : 3;
    const sugerencias = verbos
      .map((w, k) => [w, Math.abs(w.length - v.length) > max ? 99 : distancia(v, w), k])
      .filter(x => x[1] <= max)
      // A igual parecido, primero el más frecuente.
      .map(([w, d, k]) => [w, d + 0.9 * k / verbos.length, d])
      .sort((a, b) => a[1] - b[1])
      .filter((x, _, t) => x[2] <= t[0][2] + 0.5)
      .slice(0, 3)
      .map(([w]) => vs.map((x, j) => j === i ? [...partes.slice(0, -1), w].join(' ') : x).join(', '));
    if (sugerencias.length || acabaEnN) return { mal, sugerencias };
  }
  return null;
}
