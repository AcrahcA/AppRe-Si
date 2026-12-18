/**
 * Pruebas de la lógica de los minijuegos (src/juegos/**), sin dependencias: `npm run test:juegos`.
 * Node 26 ejecuta TypeScript directamente; este hook sólo agrega la extensión .ts a los imports.
 */
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

registerHooks({
  resolve(especificador, contexto, siguiente) {
    try {
      return siguiente(especificador, contexto);
    } catch (e) {
      if (especificador.startsWith('.') && !especificador.endsWith('.ts')) return siguiente(especificador + '.ts', contexto);
      throw e;
    }
  },
});

const palabras = await import('../src/juegos/palabra-secreta/palabras.ts');
const ps = await import('../src/juegos/palabra-secreta/logica.ts');
const lc = await import('../src/juegos/lobos-en-la-costa/logica.ts');

let fallas = 0;
const prueba = (nombre, fn) => {
  try {
    fn();
    console.log(`  ✓ ${nombre}`);
  } catch (e) {
    fallas++;
    console.log(`  ✗ ${nombre}\n    ${e.message}`);
  }
};

console.log('Palabra Secreta');
prueba('todas las palabras tienen 5 letras', () => assert.deepEqual(palabras.palabrasMalFormadas(), []));
prueba('hay suficientes soluciones y todas se aceptan como intento', () => {
  assert.ok(palabras.LISTA_SOLUCIONES.length >= 300, `sólo ${palabras.LISTA_SOLUCIONES.length}`);
  for (const p of palabras.LISTA_SOLUCIONES) assert.ok(palabras.ACEPTADAS.has(p), p);
});
prueba('normaliza tildes y conserva la Ñ', () => {
  assert.equal(palabras.normalizar('árbol'), 'ARBOL');
  assert.equal(palabras.normalizar('otoño'), 'OTOÑO');
});
prueba('evaluar: todas correctas', () => assert.deepEqual(ps.evaluar('PLAYA', 'PLAYA'), Array(5).fill('correcta')));
prueba('evaluar: letras repetidas no dan pistas de más', () => {
  // secreta con una sola A en su lugar: la otra A del intento queda ausente
  assert.deepEqual(ps.evaluar('PALTA', 'PERLA'), ['correcta', 'ausente', 'presente', 'ausente', 'correcta']);
  assert.deepEqual(ps.evaluar('AAAAA', 'ARBOL'), ['correcta', 'ausente', 'ausente', 'ausente', 'ausente']);
  assert.deepEqual(ps.evaluar('LLAMA', 'VALLE'), ['presente', 'presente', 'presente', 'ausente', 'ausente']);
});
prueba('validar: rechaza cortas y desconocidas, acepta plurales', () => {
  assert.equal(ps.validarIntento('ARB').ok, false);
  assert.equal(ps.validarIntento('QQQQQ').ok, false);
  assert.equal(ps.validarIntento('gatos').ok, true);
  assert.equal(ps.validarIntento('árbol').ok, true);
});
prueba('palabra del día: fija por fecha y cambia entre días', () => {
  assert.equal(ps.palabraDelDia('2026-12-18'), ps.palabraDelDia('2026-12-18'));
  assert.notEqual(ps.palabraDelDia('2026-12-18'), ps.palabraDelDia('2026-12-19'));
  assert.ok(palabras.LISTA_SOLUCIONES.includes(ps.palabraDelDia('2025-03-01')));
});
prueba('racha: suma en días seguidos y se corta si pierde', () => {
  let e = ps.ESTADISTICAS_INICIALES;
  e = ps.registrarPartida(e, true, 3, '2026-12-17');
  e = ps.registrarPartida(e, true, 4, '2026-12-18');
  assert.equal(e.rachaActual, 2);
  assert.deepEqual(e.distribucion, [0, 0, 1, 1, 0, 0]);
  e = ps.registrarPartida(e, false, 6, '2026-12-19');
  assert.equal(e.rachaActual, 0);
  assert.equal(e.rachaMaxima, 2);
  assert.equal(e.jugadas, 3);
});

console.log('Lobos en la Costa');
for (const n of lc.TAMANOS) {
  prueba(`${n}×${n}: 30 tableros con solución única, playas conexas y la solución es válida`, () => {
    const t0 = performance.now();
    let peor = 0;
    for (let s = 1; s <= 30; s++) {
      const t1 = performance.now();
      const t = lc.generarTablero(n, s * 7919);
      peor = Math.max(peor, performance.now() - t1);
      assert.equal(lc.contarSoluciones(t.playas, 5), 1);
      // cada playa tiene exactamente un lobo de la solución
      const playasConLobo = new Set(t.solucion.map((c, f) => t.playas[f][c]));
      assert.equal(playasConLobo.size, n);
      // la solución cargada en el tablero cuenta como resuelta
      const casillas = lc.tableroVacio(n);
      t.solucion.forEach((c, f) => (casillas[f][c] = 'lobo'));
      assert.ok(lc.resuelto(t, casillas));
      // playas conexas (BFS)
      for (let p = 0; p < n; p++) {
        const celdas = [];
        t.playas.forEach((fila, f) => fila.forEach((v, c) => v === p && celdas.push(`${f},${c}`)));
        const vistos = new Set([celdas[0]]);
        const cola = [celdas[0]];
        while (cola.length) {
          const [f, c] = cola.pop().split(',').map(Number);
          for (const [a, b] of [[f - 1, c], [f + 1, c], [f, c - 1], [f, c + 1]]) {
            const k = `${a},${b}`;
            if (t.playas[a]?.[b] === p && !vistos.has(k)) vistos.add(k), cola.push(k);
          }
        }
        assert.equal(vistos.size, celdas.length, `playa ${p} cortada`);
      }
    }
    console.log(`    promedio ${((performance.now() - t0) / 30).toFixed(1)} ms, peor ${peor.toFixed(1)} ms`);
  });
}
prueba('misma semilla = mismo tablero', () =>
  assert.deepEqual(lc.generarTablero(6, 42), lc.generarTablero(6, 42)));
prueba('conflictos: misma fila y lobos que se tocan', () => {
  const t = lc.generarTablero(5, 1);
  const c = lc.tableroVacio(5);
  c[0][0] = 'lobo';
  c[1][1] = 'lobo';
  assert.deepEqual([...lc.conflictos(t, c)].sort(), ['0,0', '1,1']);
  assert.equal(lc.resuelto(t, c), false);
});
prueba('pista: primero saca los lobos mal puestos y después agrega uno correcto', () => {
  const t = lc.generarTablero(6, 3);
  let c = lc.tableroVacio(6);
  const mal = (t.solucion[0] + 3) % 6;
  c[0][mal] = 'lobo';
  c = lc.darPista(t, c);
  assert.equal(c[0][mal], 'vacia');
  for (let i = 0; i < 6; i++) c = lc.darPista(t, c);
  assert.ok(lc.resuelto(t, c));
  assert.equal(lc.darPista(t, c), null);
});
prueba('ciclo de toque: vacía → marca → lobo → vacía', () => {
  assert.equal(lc.siguiente('vacia'), 'marca');
  assert.equal(lc.siguiente('marca'), 'lobo');
  assert.equal(lc.siguiente('lobo'), 'vacia');
});

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodas las pruebas pasaron');
process.exit(fallas ? 1 : 0);
