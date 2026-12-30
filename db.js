// Base de datos local (IndexedDB): palabras, tandas terminadas y tanda en curso.

const pedir = req => new Promise((ok, mal) => {
  req.onsuccess = () => ok(req.result);
  req.onerror = () => mal(req.error);
});

export async function abrir(nombre = 'vocabulario') {
  const req = indexedDB.open(nombre, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('palabras', { keyPath: 'id', autoIncrement: true });
    req.result.createObjectStore('tandas', { keyPath: 'id', autoIncrement: true });
    req.result.createObjectStore('estado');
  };
  const db = await pedir(req);

  // Todo lo que haga `fn` se guarda entero o no se guarda.
  const escribir = (almacenes, fn) => new Promise((ok, mal) => {
    const tx = db.transaction(almacenes, 'readwrite');
    let res;
    tx.oncomplete = () => ok(res?.result);
    tx.onerror = tx.onabort = () => mal(tx.error);
    res = fn(n => tx.objectStore(n));
  });
  const leer = (almacen, fn) => pedir(fn(db.transaction(almacen).objectStore(almacen)));

  return {
    palabras: () => leer('palabras', s => s.getAll()),
    tandas: () => leer('tandas', s => s.getAll()),
    enCurso: () => leer('estado', s => s.get('enCurso')),
    guardarPalabra: p => escribir(['palabras'], s => s('palabras').put(p)),
    borrarPalabra: id => escribir(['palabras'], s => s('palabras').delete(id)),
    guardarEnCurso: t => escribir(['estado'], s => s('estado').put(t, 'enCurso')),
    borrarEnCurso: () => escribir(['estado'], s => s('estado').delete('enCurso')),
    // Respuesta: contador de la palabra + avance de la tanda + tanda terminada, a la vez.
    guardarRespuesta: (palabra, enCurso, terminada) =>
      escribir(['palabras', 'estado', 'tandas'], s => {
        s('palabras').put(palabra);
        s('estado').put(enCurso, 'enCurso');
        if (terminada) s('tandas').add(terminada);
      }),
    reemplazarTodo: ({ palabras, tandas }) =>
      escribir(['palabras', 'tandas', 'estado'], s => {
        for (const n of ['palabras', 'tandas', 'estado']) s(n).clear();
        for (const p of palabras) s('palabras').put(p);
        for (const t of tandas) s('tandas').put(t);
      }),
    cerrar: () => db.close(),
  };
}

// Comprueba y limpia una copia de seguridad; lanza un error si no lo es.
export function validarCopia(d) {
  const num = n => Number.isInteger(n) && n >= 0;
  const ok = d && d.app === 'vocabulario' && Array.isArray(d.palabras) && Array.isArray(d.tandas) &&
    d.palabras.every(p => num(p.id) && typeof p.de === 'string' && p.de && typeof p.es === 'string' && p.es) &&
    d.tandas.every(t => num(t.id) && num(t.fecha) && num(t.aciertos) && num(t.total) && t.total > 0 && t.aciertos <= t.total);
  if (!ok) throw new Error('El archivo no es una copia válida de esta app.');
  return {
    palabras: d.palabras.map(p => ({ ...p, aciertos: num(p.aciertos) ? p.aciertos : 0, intentos: num(p.intentos) ? p.intentos : 0 })),
    tandas: d.tandas,
  };
}
