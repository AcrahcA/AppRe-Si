/**
 * Pruebas de lo que se guarda en el celular (`npm run test:datos`). Usa la lógica real (boveda y datosSeguros)
 * con el AES-256-GCM de Node en lugar del del teléfono.
 */
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { crearBoveda, DURACION_MS } from '../src/lib/boveda.ts';
import { alRestaurar, CLAVES, filtrar, filtrarPerfil, MAXIMO_HISTORIAL } from '../src/lib/datosSeguros.ts';

let reloj = new Date('2026-12-31T10:00:00').getTime();
const disco = { archivo: null, llave: null };
const piezas = {
  async cifrar(texto, marca) {
    disco.llave ??= randomBytes(32);
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', disco.llave, iv).setAAD(Buffer.from(marca));
    const cuerpo = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
    return Buffer.concat([iv, cuerpo, c.getAuthTag()]).toString('base64');
  },
  async descifrar(cifrado, marca) {
    const b = Buffer.from(cifrado, 'base64');
    const d = createDecipheriv('aes-256-gcm', disco.llave, b.subarray(0, 12)).setAAD(Buffer.from(marca));
    d.setAuthTag(b.subarray(-16));
    return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
  },
  leer: async () => disco.archivo,
  escribir: async (c) => { disco.archivo = c; },
  borrar: async () => { disco.archivo = null; disco.llave = null; },
  claves: CLAVES, filtrarPerfil, filtrar, alRestaurar, ahora: () => reloj,
};

const secretos = ['SECRETO_usuario', '/uploads/entregas/SECRETO.jpg', 'SECRETO mensaje', 'SECRETO_token', 'SECRETO_campo_nuevo'];
const [usuario, foto, mensaje, token, nuevo] = secretos;
const perfil = { id: 7, nombreCompleto: 'Alumno Prueba', username: usuario, escuela: 'E1', token, password: nuevo, xpBanco: 5 };
const avatar = { id: 1, nombre: 'Tomate', clave: 'tomate', interno: nuevo };
const listas = {
  dashboard: { estudiante: perfil, avatarActivo: { id: 3, avatar, token }, hoy: { residuosHoy: 2 }, semanaActual: [true], pendientesDeCanje: 1, recreo: { activo: true }, token },
  coleccion: { xpBanco: 5, coleccion: [{ id: 3, avatar, nivel: 2, token }], bloqueados: [avatar], token },
  historial: Array.from({ length: MAXIMO_HISTORIAL + 20 }, (_, id) => ({ id, fotoUrl: foto, tacho: 'Patio', codigoTacho: nuevo })),
  grupos: [{ id: 1, nombre: 'G', imagen: foto, ultimoMensaje: mensaje, miembros: [{ username: usuario }] }, { id: 2, imagen: 'catalogo:hoja' }],
};

const llenar = async (b, marca = 'sesion-A') => {
  await b.guardarPerfil(marca, perfil);
  for (const [clave, datos] of Object.entries(listas)) await b.guardarLista(clave, datos);
};
const abrir = (marca = 'sesion-A') => crearBoveda(piezas).abrir(marca);
let n = 0;
const prueba = async (nombre, fn) => {
  disco.archivo = disco.llave = null;
  reloj = new Date('2026-12-31T10:00:00').getTime();
  await fn(crearBoveda(piezas));
  console.log('  OK ', nombre);
  n++;
};

await prueba('no entra nada prohibido y el archivo está cifrado', async (b) => {
  await llenar(b);
  const claro = await piezas.descifrar(disco.archivo, 'sesion-A');
  for (const s of secretos) assert.ok(!claro.includes(s), `se guardó ${s}`);
  assert.ok(!Buffer.from(disco.archivo, 'base64').includes('Alumno Prueba'));
});
await prueba('vuelve lo necesario', async (b) => {
  await llenar(b);
  const r = await abrir();
  const l = Object.fromEntries(r.listas.map((x) => [x.clave, x.datos]));
  assert.equal(r.perfil.nombreCompleto, 'Alumno Prueba');
  assert.equal(l.coleccion.coleccion[0].avatar.clave, 'tomate');
  assert.equal(l.historial.length, MAXIMO_HISTORIAL);
  assert.equal(l.historial[0].tacho, 'Patio');
  assert.deepEqual(l.grupos.map((g) => g.imagen), [null, 'catalogo:hoja']);
  assert.equal(l.dashboard.recreo, null);
  assert.equal(l.dashboard.hoy.residuosHoy, 2);
});
await prueba('otro día no muestra lo de "hoy"', async (b) => {
  await llenar(b);
  reloj += 24 * 60 * 60 * 1000;
  const d = (await abrir()).listas.find((x) => x.clave === 'dashboard').datos;
  assert.equal(d.hoy, null);
  assert.equal(d.semanaActual, null);
});
await prueba('a los 7 días se borra', async (b) => {
  await llenar(b);
  reloj += DURACION_MS;
  assert.equal(await abrir(), null);
  assert.equal(disco.archivo, null);
});
await prueba('otra sesión no puede leerlo y se borra', async (b) => {
  await llenar(b);
  assert.equal(await abrir('sesion-B'), null);
  assert.equal(disco.archivo, null);
});
await prueba('un archivo modificado se rechaza y se borra', async (b) => {
  await llenar(b);
  const roto = Buffer.from(disco.archivo, 'base64');
  roto[20] ^= 1;
  disco.archivo = roto.toString('base64');
  assert.equal(await abrir(), null);
  assert.equal(disco.archivo, null);
});
await prueba('cerrar sesión borra archivo y llave, aun con una escritura en curso', async (b) => {
  await llenar(b);
  const atrasada = b.guardarLista('grupos', listas.grupos);
  await Promise.all([b.borrar(), atrasada]);
  await b.guardarLista('historial', listas.historial); // respuesta que llega después de salir
  assert.equal(disco.archivo, null);
  assert.equal(disco.llave, null);
});
await prueba('cambiar de alumno no arrastra las listas del anterior', async (b) => {
  await llenar(b);
  await b.guardarPerfil('sesion-B', { ...perfil, id: 8 });
  const r = await abrir('sesion-B');
  assert.equal(r.perfil.id, 8);
  assert.deepEqual(r.listas, []);
});
await prueba('reabrir y actualizar el perfil conserva las listas', async (b) => {
  await llenar(b);
  const otra = crearBoveda(piezas);
  await otra.abrir('sesion-A');
  await otra.guardarPerfil('sesion-A', perfil);
  assert.equal((await abrir()).listas.length, CLAVES.length);
});
console.log(`TODO OK (${n})`);
