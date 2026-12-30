// Pasado (Präteritum, 3.ª persona) y participio de los verbos alemanes, sin conexión.

import { CONJUGACIONES } from './conjugaciones.js';

// infinitivo pasado participio
const TABLA = `
backen backte gebacken
befehlen befahl befohlen
beginnen begann begonnen
beißen biss gebissen
bergen barg geborgen
bersten barst geborsten
biegen bog gebogen
bieten bot geboten
binden band gebunden
bitten bat gebeten
blasen blies geblasen
bleiben blieb geblieben
braten briet gebraten
brechen brach gebrochen
brennen brannte gebrannt
bringen brachte gebracht
denken dachte gedacht
dreschen drosch gedroschen
dringen drang gedrungen
dürfen durfte gedurft
empfehlen empfahl empfohlen
erlöschen erlosch erloschen
erschaffen erschuf erschaffen
erschrecken erschrak erschrocken
erwägen erwog erwogen
essen aß gegessen
fahren fuhr gefahren
fallen fiel gefallen
fangen fing gefangen
fechten focht gefochten
finden fand gefunden
flechten flocht geflochten
fliegen flog geflogen
fliehen floh geflohen
fließen floss geflossen
fressen fraß gefressen
frieren fror gefroren
gären gor gegoren
gebären gebar geboren
geben gab gegeben
gedeihen gedieh gediehen
gehen ging gegangen
gelingen gelang gelungen
gelten galt gegolten
genesen genas genesen
genießen genoss genossen
geschehen geschah geschehen
gewinnen gewann gewonnen
gießen goss gegossen
gleichen glich geglichen
gleiten glitt geglitten
graben grub gegraben
greifen griff gegriffen
haben hatte gehabt
halten hielt gehalten
hängen hing gehangen
hauen haute gehauen
heben hob gehoben
heißen hieß geheißen
helfen half geholfen
kennen kannte gekannt
klingen klang geklungen
kneifen kniff gekniffen
kommen kam gekommen
können konnte gekonnt
kriechen kroch gekrochen
laden lud geladen
lassen ließ gelassen
laufen lief gelaufen
leiden litt gelitten
leihen lieh geliehen
lesen las gelesen
liegen lag gelegen
lügen log gelogen
mahlen mahlte gemahlen
meiden mied gemieden
melken molk gemolken
messen maß gemessen
misslingen misslang misslungen
mögen mochte gemocht
müssen musste gemusst
nehmen nahm genommen
nennen nannte genannt
pfeifen pfiff gepfiffen
preisen pries gepriesen
quellen quoll gequollen
raten riet geraten
reiben rieb gerieben
reißen riss gerissen
reiten ritt geritten
rennen rannte gerannt
riechen roch gerochen
ringen rang gerungen
rinnen rann geronnen
rufen rief gerufen
salzen salzte gesalzen
saufen soff gesoffen
scheiden schied geschieden
scheinen schien geschienen
scheren schor geschoren
schieben schob geschoben
schießen schoss geschossen
schlafen schlief geschlafen
schlagen schlug geschlagen
schleichen schlich geschlichen
schleifen schliff geschliffen
schließen schloss geschlossen
schlingen schlang geschlungen
schmeißen schmiss geschmissen
schmelzen schmolz geschmolzen
schneiden schnitt geschnitten
schreiben schrieb geschrieben
schreien schrie geschrien
schreiten schritt geschritten
schweigen schwieg geschwiegen
schwellen schwoll geschwollen
schwimmen schwamm geschwommen
schwinden schwand geschwunden
schwingen schwang geschwungen
schwören schwor geschworen
sehen sah gesehen
sein war gewesen
singen sang gesungen
sinken sank gesunken
sinnen sann gesonnen
sitzen saß gesessen
sollen sollte gesollt
spalten spaltete gespalten
spinnen spann gesponnen
sprechen sprach gesprochen
springen sprang gesprungen
stechen stach gestochen
stehen stand gestanden
stehlen stahl gestohlen
steigen stieg gestiegen
sterben starb gestorben
stinken stank gestunken
stoßen stieß gestoßen
streichen strich gestrichen
streiten stritt gestritten
tragen trug getragen
treffen traf getroffen
treiben trieb getrieben
treten trat getreten
trinken trank getrunken
trügen trog getrogen
tun tat getan
verderben verdarb verdorben
vergessen vergaß vergessen
verlieren verlor verloren
verschleißen verschliss verschlissen
wachsen wuchs gewachsen
waschen wusch gewaschen
weichen wich gewichen
weisen wies gewiesen
werben warb geworben
werden wurde geworden
werfen warf geworfen
wiegen wog gewogen
winden wand gewunden
wissen wusste gewusst
wollen wollte gewollt
wringen wrang gewrungen
zeihen zieh geziehen
ziehen zog gezogen
zwingen zwang gezwungen
bereiten bereitete bereitet
begleiten begleitete begleitet
bescheren bescherte beschert
erweichen erweichte erweicht
beinhalten beinhaltete beinhaltet
prophezeien prophezeite prophezeit
miauen miaute miaut
recyceln recycelte recycelt`;

// Parecen llevar prefijo, pero son regulares de una pieza.
const SIN_PREFIJO = new Set(('antworten beugen beulen beichten beizen geigen geizen geifern geistern ' +
  'herbergen').split(' '));

const SEPARABLES = ('ab an auf aus auseinander bei bekannt bereit bevor bloß dabei daran dar davon dazu ' +
  'durcheinander ein empor entgegen entlang entzwei fehl fern fertig fest fort frei gegenüber gleich ' +
  'heim her herab heran herauf heraus herbei herein herüber herum herunter hervor hin hinab hinauf ' +
  'hinaus hinein hinterher hinüber hinunter hinzu hoch kaputt kennen klar krank leid los mit nach nahe ' +
  'nieder rad rauf raus rein rüber rum runter sicher ski spazieren stand statt still teil tot überein ' +
  'übrig umher vor voran voraus vorbei vorher vorüber wahr weg weh weiter zu zurecht zurück zusammen').split(' ');
const INSEPARABLES = ['be', 'emp', 'ent', 'er', 'ge', 'miss', 'ver', 'zer'];
// Prefijos que pueden ser las dos cosas: comportamiento por defecto y excepciones.
const MIXTOS = {
  über: { sep: false, salvo: ['kochen', 'schwappen', 'streifen'] },
  unter: { sep: false, salvo: ['bringen', 'gehen', 'kommen', 'tauchen', 'ordnen'] },
  hinter: { sep: false, salvo: [] },
  wider: { sep: false, salvo: ['spiegeln', 'hallen'] },
  voll: { sep: false, salvo: ['tanken', 'machen', 'schreiben', 'stopfen'] },
  wieder: { sep: true, salvo: ['holen'] },
  um: { sep: true, salvo: ['armen', 'geben', 'fassen', 'kreisen', 'zingeln', 'ringen', 'schreiben', 'klammern', 'hüllen'] },
  durch: { sep: true, salvo: ['queren', 'suchen', 'schauen', 'dringen', 'leben', 'laufen'] },
};
const PREFIJOS = [...SEPARABLES, ...INSEPARABLES, ...Object.keys(MIXTOS)].sort((a, b) => b.length - a.length);

// Verbos en -ieren: los de origen extranjero no llevan ge-.
const IEREN_NATIVOS = new Set(['zieren', 'schmieren', 'gieren', 'stieren']);
const IEREN_CON_PREFIJO = new Set(('probieren kopieren sortieren markieren radieren marschieren rasieren ' +
  'montieren telefonieren trainieren studieren kassieren quartieren transportieren diskutieren ' +
  'spazieren schmieren zieren').split(' '));

export const plano = s => s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const IRREGULARES = new Map();
for (const linea of TABLA.trim().split('\n')) {
  const [inf, past, part] = linea.split(' ');
  IRREGULARES.set(plano(inf), { past, part });
}
const EXCEPCIONES = new Map(CONJUGACIONES.trim().split('\n').map(l => {
  const [v, past, part] = l.split('|');
  const [forma, ...prefijo] = past.split(' ');
  return [plano(v), { past: forma, prefijo: prefijo.join(' '), part }];
}));
const irregular = v => IRREGULARES.get(plano(v));

// ¿Lo que queda tras quitar el prefijo puede ser un verbo? (evita be|ten, hin|dern, ein|igen)
function restoValido(r) {
  if (irregular(r)) return true;
  if (r.startsWith('ig')) return false;
  return /[aeiouäöüy]/.test(r.replace(/(eln|ern|en)$/, '')) && /(en|eln|ern)$/.test(r);
}

function regular(v, conGe) {
  const raiz = /(eln|ern)$/.test(v) ? v.slice(0, -1) : v.replace(/e?n$/, '');
  const e = /([td]|ch[mn]|[^aeiouäöüylrhmn][mn])$/.test(raiz) ? 'e' : '';
  return { past: raiz + e + 'te', part: (conGe ? 'ge' : '') + raiz + e + 't' };
}

function conjugar(v, puedeSeparar = true) {
  const irr = irregular(v);
  if (irr) return irr;
  if (SIN_PREFIJO.has(v)) return regular(v, true);
  const ieren = v.endsWith('ieren');
  if (IEREN_NATIVOS.has(v)) return regular(v, true);

  for (const p of PREFIJOS) {
    if (!v.startsWith(p)) continue;
    const resto = v.slice(p.length);
    if (!restoValido(resto)) continue;
    if (ieren && !irregular(resto) && !IEREN_CON_PREFIJO.has(resto)) continue;
    let separa = SEPARABLES.includes(p);
    const mixto = MIXTOS[p];
    if (mixto) separa = mixto.salvo.includes(resto) ? !mixto.sep : mixto.sep;
    if (separa) {
      if (!puedeSeparar) continue;
      const r = conjugar(resto, false);
      return { past: r.past, prefijo: p, part: p + r.part };
    }
    const base = irregular(resto);
    const r = base ? { past: base.past, part: base.part.replace(/^ge/, '') } : regular(resto, false);
    return { past: p + r.past, part: p + r.part };
  }
  return regular(v, !ieren);
}

// "sich die Hände waschen" -> { past: "wusch sich die Hände", part: "die Hände gewaschen" }
export function formasVerbo(aleman) {
  const texto = aleman.normalize('NFC').split(/[,;]/)[0].replace(/\([^)]*\)/g, ' ').trim();
  const palabras = texto.split(/\s+/);
  const verbo = palabras.pop().toLowerCase().replace(/^ueber/, 'über').replace(/^zurueck/, 'zurück');
  if (!/n$/.test(verbo)) return null;
  const sich = palabras.some(p => p.toLowerCase() === 'sich') ? 'sich' : '';
  const extra = palabras.filter(p => p.toLowerCase() !== 'sich').join(' ');
  const c = EXCEPCIONES.get(plano(verbo)) || conjugar(verbo);
  const unir = (...x) => x.filter(Boolean).join(' ');
  return { past: unir(c.past, sich, extra, c.prefijo), part: unir(extra, c.part) };
}

const NO_INFINITIVOS = new Set(('ayer anteayer mujer mar bar par lugar hogar militar familiar similar particular ' +
  'popular regular azucar taller primer tercer alfiler celular solar escolar cualquier lider ejemplar ' +
  'pilar collar dolar altar caracter cancer cadaver poster').split(' '));

// ¿Está en la tabla, o es un prefijo + un verbo conocido (según `conocido`)?
export function esVerboConocido(v, conocido = x => !!irregular(x)) {
  return conocido(v) || !!irregular(v) || EXCEPCIONES.has(plano(v)) ||
    PREFIJOS.some(p => v.startsWith(p) && v.length - p.length >= 5 && conocido(v.slice(p.length)));
}

export function pareceVerbo(aleman, espanol) {
  const de = aleman.replace(/\([^)]*\)/g, ' ').trim().toLowerCase();
  if (/^(der|die|das|ein|eine)\s/.test(de)) return false;
  if (!/(en|eln|ern|ein|tun)$/.test(de.split(/[,;]/)[0].trim())) return false;
  return esInfinitivoEspanol(espanol);
}

export function esInfinitivoEspanol(espanol) {
  return espanol.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ').split(/[,;]/)
    .some(v => {
      const primera = v.trim().replace(/^no\s+/, '').split(/\s+/)[0];
      return /(ar|er|ir)(se)?$/.test(primera) && !NO_INFINITIVOS.has(primera);
    });
}

// Formas que hay que enseñar para una palabra guardada; null si no es verbo.
// Lo corregido a mano (verbo, pasado, participio) prevalece.
export function formasDePalabra(p) {
  if (p.verbo === 'no') return null;
  if (p.verbo !== 'si' && !p.pasado && !p.participio && !pareceVerbo(p.de, p.es)) return null;
  const auto = formasVerbo(p.de);
  const past = p.pasado || auto?.past, part = p.participio || auto?.part;
  return past || part ? { past: past || '—', part: part || '—' } : null;
}
