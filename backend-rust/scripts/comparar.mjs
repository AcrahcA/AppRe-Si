#!/usr/bin/env node
// Compara la API de C# con la de Rust: levanta las dos contra la MISMA base local, crea datos de prueba,
// manda los mismos pedidos a las dos y compara código HTTP, cabeceras relevantes y JSON. Al final borra
// los datos de prueba y apaga las dos APIs.
//
// Uso (desde la raíz del repo, con las dos APIs ya compiladas: `cargo build` y `dotnet build`):
//   node backend-rust/scripts/comparar.mjs
//
// Credenciales: SÓLO por variables de entorno (no se leen archivos .env):
//   POSTGRES_PASSWORD  (obligatoria)  contraseña del PostgreSQL local
//   JWT_SECRET         (obligatoria)  secreto de prueba, 32 caracteres o más (el mismo para las dos APIs)
//   POSTGRES_USER      (postgres)     POSTGRES_PORT (5432)    POSTGRES_HOST (localhost; sólo local)
//   COMPARAR_DB        (resi_ef_copia) base: resi_ef_copia, resi_ef_ref o resi_pruebas
//   COMPARAR_PSQL      ruta a psql si no está en el PATH ni en C:\Program Files\PostgreSQL\*\bin
//   COMPARAR_RUST_EXE  binario de Rust a usar (por defecto backend-rust/target/debug/resi-api)
//   COMPARAR_SOLO=5    después de registrar a los alumnos, corre sólo las pruebas de la Etapa 5
//   COMPARAR_SOLO=6    corre sólo las pruebas de la Etapa 6 (sitio web, perfil de iOS, Swagger y datos iniciales)
//   COMPARAR_SQL=1     la API de C# anota en su api.log el SQL que arma EF (para copiar la forma de las consultas)
//
// Seguridad: se niega a correr contra un host que no sea local o contra otra base. Cada API arranca en una
// carpeta propia con un .env vacío (la de C# busca un .env hacia arriba y encontraría el de la raíz, que es
// de producción) y sin las claves de servicios externos (Roboflow, Expo, admin).
//
// La Etapa 6 levanta un segundo par de APIs (C# en :5093, Rust en :5092) con el sitio web de
// backend/ReSi.Api/wwwroot, Swagger y un administrador inicial de prueba (con una contraseña al azar de
// esta corrida); el primer par sigue sin sitio, como en producción sin wwwroot, para que las etapas 1 a 5
// vean los 405 y 415 de siempre.

import { spawn, spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { request as pedidoHttp } from 'node:http';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ZONA = 'America/Argentina/Buenos_Aires';
const PUERTO_CS = 5091;
const PUERTO_RS = 5090;
const PUERTO_SITIO_CS = 5093;
const PUERTO_SITIO_RS = 5092;
const BASES_PERMITIDAS = ['resi_ef_copia', 'resi_ef_ref', 'resi_pruebas'];

// ---------- configuración y controles de seguridad ----------

function falla(mensaje) {
  console.error(`\n✗ ${mensaje}`);
  process.exit(2);
}

const env = process.env;
const BD = {
  host: env.POSTGRES_HOST || 'localhost',
  puerto: env.POSTGRES_PORT || '5432',
  usuario: env.POSTGRES_USER || 'postgres',
  clave: env.POSTGRES_PASSWORD,
  base: env.COMPARAR_DB || 'resi_ef_copia',
};
const JWT_SECRET = env.JWT_SECRET;

if (!['localhost', '127.0.0.1', '::1'].includes(BD.host)) falla(`POSTGRES_HOST=${BD.host}: sólo se compara contra un PostgreSQL local.`);
if (!BASES_PERMITIDAS.includes(BD.base)) falla(`COMPARAR_DB=${BD.base}: sólo ${BASES_PERMITIDAS.join(', ')}.`);
if (!BD.clave) falla('Falta la variable de entorno POSTGRES_PASSWORD.');
if (!JWT_SECRET || JWT_SECRET.length < 32) falla('Falta JWT_SECRET (32 caracteres o más).');

function buscarPsql() {
  if (env.COMPARAR_PSQL) return env.COMPARAR_PSQL;
  const enPath = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['psql'], { encoding: 'utf8' });
  if (enPath.status === 0) return enPath.stdout.split(/\r?\n/)[0].trim();
  const base = 'C:/Program Files/PostgreSQL';
  if (existsSync(base)) {
    for (const v of readdirSync(base).sort().reverse()) {
      const p = join(base, v, 'bin', 'psql.exe');
      if (existsSync(p)) return p;
    }
  }
  falla('No encontré psql (definí COMPARAR_PSQL).');
}
const PSQL = buscarPsql();

function buscarDll() {
  const bin = join(RAIZ, 'backend', 'ReSi.Api', 'bin', 'Debug');
  const marco = existsSync(bin) ? readdirSync(bin).filter((d) => d.startsWith('net')).sort().pop() : null;
  const dll = marco && join(bin, marco, 'ReSi.Api.dll');
  if (!dll || !existsSync(dll)) falla('Falta compilar la API de C#: dotnet build backend/ReSi.Api');
  return dll;
}
const DLL_CS = buscarDll();
const EXE_RS = env.COMPARAR_RUST_EXE || join(RAIZ, 'backend-rust', 'target', 'debug', process.platform === 'win32' ? 'resi-api.exe' : 'resi-api');
if (!existsSync(EXE_RS)) falla('Falta compilar la API de Rust: cargo build (en backend-rust)');

// ---------- base de datos (psql, con el SQL por la entrada estándar) ----------

function sql(texto) {
  const r = spawnSync(
    PSQL,
    ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', BD.host, '-p', BD.puerto, '-U', BD.usuario, '-d', BD.base, '-f', '-'],
    { input: texto, encoding: 'utf8', env: { ...env, PGPASSWORD: BD.clave, PGCLIENTENCODING: 'UTF8' } },
  );
  if (r.status !== 0) throw new Error(`psql falló: ${r.stderr}`);
  return r.stdout.trim();
}

// ---------- las dos APIs ----------

const CARPETA = join(RAIZ, 'backend-rust', 'target', 'comparacion');
const procesos = [];

function entornoComun(puerto, carpeta) {
  const e = { ...env };
  // nada de producción ni de servicios externos: lo que no se define acá queda sin definir
  for (const k of Object.keys(e)) {
    if (/^(POSTGRES_|JWT_|VISION_|EXPO_|ADMIN_|SEED_|CORS_|SCHOOL_|UPLOADS_|WWWROOT_|ENABLE_SWAGGER|PORT$|API_PORT$|META_|CANJE_|XP_|ASPNETCORE_|DOTNET_ENVIRONMENT|RUST_LOG|PG)/.test(k)) delete e[k];
  }
  return Object.assign(e, {
    POSTGRES_HOST: BD.host,
    POSTGRES_PORT: BD.puerto,
    POSTGRES_DB: BD.base,
    POSTGRES_USER: BD.usuario,
    POSTGRES_PASSWORD: BD.clave,
    POSTGRES_SSL_MODE: 'Disable',
    POSTGRES_MAX_POOL: '10',
    API_PORT: String(puerto),
    JWT_SECRET,
    JWT_ISSUER: 'resi-api',
    JWT_AUDIENCE: 'resi-clients',
    JWT_EXPIRES_HOURS: '72',
    CORS_ORIGINS: 'http://localhost:5173',
    SCHOOL_TIMEZONE: ZONA,
    META_DIARIA_RESIDUOS: '3',
    CANJE_EXPIRACION_MINUTOS: '30',
    XP_POR_CANJE: '50',
    SEED_DEMO_DATA: 'false',
    ENABLE_SWAGGER: 'false',
    UPLOADS_PATH: join(carpeta, 'uploads'),
    ASPNETCORE_ENVIRONMENT: 'Production',
    RUST_LOG: 'warn',
  });
}

function arrancar(nombre, comando, args, puerto, extra = {}) {
  const carpeta = join(CARPETA, nombre);
  mkdirSync(join(carpeta, 'uploads'), { recursive: true });
  writeFileSync(join(carpeta, '.env'), '# vacío a propósito: corta la búsqueda de .env hacia arriba\n');
  const log = openSync(join(carpeta, 'api.log'), 'w');
  const p = spawn(comando, args, { cwd: carpeta, env: { ...entornoComun(puerto, carpeta), ...extra }, stdio: ['ignore', log, log] });
  p.nombre = nombre;
  p.log = join(carpeta, 'api.log');
  procesos.push(p);
  return p;
}

function apagar() {
  for (const p of procesos) if (p.exitCode === null) p.kill();
}
process.on('SIGINT', () => {
  apagar();
  process.exit(130);
});

async function esperarSalud(p, puerto) {
  const limite = Date.now() + 90_000;
  while (Date.now() < limite) {
    if (p.exitCode !== null) break;
    try {
      const r = await fetch(`http://127.0.0.1:${puerto}/api/health`);
      if (r.status === 200) return;
    } catch {
      /* todavía no escucha */
    }
    await new Promise((ok) => setTimeout(ok, 500));
  }
  const cola = existsSync(p.log) ? readFileSync(p.log, 'utf8').split('\n').slice(-15).join('\n') : '';
  throw new Error(`La API ${p.nombre} no arrancó en el puerto ${puerto}:\n${cola}`);
}

/** ¿Se puede abrir el puerto? (falla si otro proceso lo está usando, sea o no una de las APIs). */
function puertoLibre(puerto) {
  return new Promise((ok) => {
    const s = createServer();
    s.once('error', () => ok(false));
    s.listen(puerto, '0.0.0.0', () => s.close(() => ok(true)));
  });
}

// ---------- pedidos ----------

const BASE = { cs: `http://127.0.0.1:${PUERTO_CS}`, rs: `http://127.0.0.1:${PUERTO_RS}` };

/**
 * Pedido con node:http: entrega la respuesta aunque la API corte la conexión antes de recibir todo el cuerpo
 * (con fetch, un 413 o un 400 que llega mientras se sigue subiendo se pierde y queda como "sin respuesta").
 */
function pedirCrudo(base, ruta, metodo, headers, body, largoDeclarado) {
  return new Promise((ok) => {
    let listo = false;
    const terminar = (r) => {
      if (!listo) ok(r);
      listo = true;
    };
    const largo = largoDeclarado ?? body?.length ?? 0;
    // Con las opciones sueltas (y no una URL) la ruta viaja tal cual: sin resolver `..` ni escapes.
    const { hostname, port } = new URL(base);
    const opciones = { host: hostname, port, path: ruta, method: metodo, headers: { ...headers, 'content-length': largo } };
    const pedido = pedidoHttp(opciones, (res) => {
      const partes = [];
      const fin = () => {
        const cabeceras = new Headers();
        for (const [k, v] of Object.entries(res.headers)) for (const x of [v].flat()) cabeceras.append(k, String(x));
        const bytes = Buffer.concat(partes);
        terminar({ estado: res.statusCode, cabeceras, texto: bytes.toString('utf8'), bytes });
      };
      res.on('data', (c) => partes.push(c));
      res.on('end', fin);
      res.on('close', fin);
      res.on('error', fin);
    });
    pedido.on('error', (e) => terminar({ estado: 0, cabeceras: new Headers(), texto: `(sin respuesta: ${e.code ?? e.message})` }));
    if (largoDeclarado === undefined) {
      pedido.end(body);
    } else {
      // Sólo las cabeceras: la API tiene que responder sin esperar el cuerpo (y sin resetear la conexión).
      pedido.flushHeaders();
      setTimeout(() => {
        terminar({ estado: 0, cabeceras: new Headers(), texto: '(sin respuesta en 10 s: esperaba el cuerpo)' });
        pedido.destroy();
      }, 10_000);
    }
  });
}

async function pedir(api, { metodo = 'GET', ruta, cabeceras = {}, cuerpo, crudo = false, largoDeclarado }) {
  const headers = { ...cabeceras };
  let body;
  if (cuerpo instanceof FormData) {
    // Se serializa entero: si fetch lo manda en streaming, una API que responde (401, 413...) sin leer
    // el cuerpo corta la conexión mientras el cliente todavía escribe, y el pedido falla en Node.
    const serializado = new Response(cuerpo);
    headers['content-type'] = serializado.headers.get('content-type');
    body = Buffer.from(await serializado.arrayBuffer());
  } else if (Buffer.isBuffer(cuerpo)) {
    body = cuerpo; // un Buffer lleva el Content-Type que se indique (o ninguno)
  } else if (cuerpo !== undefined) {
    body = typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo);
    if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) headers['content-type'] = 'application/json';
  }
  if (crudo) {
    const r = await pedirCrudo(BASE[api], ruta, metodo, headers, body, largoDeclarado);
    let json;
    try {
      json = r.texto ? JSON.parse(r.texto) : undefined;
    } catch {
      json = undefined;
    }
    return { ...r, json };
  }
  let r;
  try {
    r = await fetch(BASE[api] + ruta, { method: metodo, headers, body, redirect: 'manual' });
  } catch (e) {
    // p. ej. la API corta la conexión antes de recibir todo el cuerpo
    return { estado: 0, cabeceras: new Headers(), texto: `(sin respuesta: ${e.cause?.code ?? e.message})`, json: undefined };
  }
  let texto;
  let bytes;
  try {
    bytes = Buffer.from(await r.arrayBuffer());
    texto = bytes.toString('utf8');
  } catch (e) {
    return { estado: r.status, cabeceras: r.headers, texto: `(cuerpo cortado: ${e.cause?.code ?? e.message})`, json: undefined };
  }
  let json;
  try {
    json = texto ? JSON.parse(texto) : undefined;
  } catch {
    json = undefined;
  }
  return { estado: r.status, cabeceras: r.headers, texto, bytes, json };
}

/** Token como los de las APIs; `cambios` permite falsearlo (otro secreto, vencido, otra audiencia...). */
function firmarJwt(id, username, rol, cambios = {}) {
  const { secreto = JWT_SECRET, ...claims } = cambios;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const cabeza = b64({ alg: 'HS256', typ: 'JWT' });
  const datos = b64({
    sub: String(id),
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': String(id),
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name': username,
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': rol,
    exp: Math.floor(Date.now() / 1000) + 3600,
    iss: 'resi-api',
    aud: 'resi-clients',
    ...claims,
  });
  const firma = createHmac('sha256', secreto).update(`${cabeza}.${datos}`).digest('base64url');
  return `${cabeza}.${datos}.${firma}`;
}

// ---------- comparación ----------

const CABECERAS = [
  'content-type',
  'www-authenticate',
  'allow',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'access-control-allow-origin',
  'access-control-allow-methods',
  'access-control-allow-headers',
  'access-control-allow-credentials',
];

/** Rutas (a.b[0].c) donde difieren dos valores JSON, sin importar el orden de las claves. */
function diferencias(a, b, ruta = '$') {
  if (a === b) return [];
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object' || Array.isArray(a) !== Array.isArray(b)) {
    return [`${ruta}: C#=${JSON.stringify(a)} Rust=${JSON.stringify(b)}`];
  }
  if (Array.isArray(a)) {
    const salida = a.length !== b.length ? [`${ruta}: largo C#=${a.length} Rust=${b.length}`] : [];
    for (let i = 0; i < Math.min(a.length, b.length); i++) salida.push(...diferencias(a[i], b[i], `${ruta}[${i}]`));
    return salida;
  }
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...claves].flatMap((k) =>
    k in a && k in b ? diferencias(a[k], b[k], `${ruta}.${k}`) : [`${ruta}.${k}: sólo en ${k in a ? 'C#' : 'Rust'} (${JSON.stringify(k in a ? a[k] : b[k]).slice(0, 200)})`],
  );
}

const resultados = [];

/** Diferencia aceptada en Etapa 1: la cabecera `Allow` de un 405. */
const CON_HEAD = 'Axum agrega HEAD a toda ruta GET (Allow: GET,HEAD); ASP.NET no';
/** Diferencia aceptada en Etapa 2: el mensaje de un cuerpo que no se puede leer como JSON. */
const CUERPO_ILEGIBLE =
  'cuerpo que no se puede leer como JSON: ASP.NET da el mensaje de System.Text.Json y agrega "req"; Rust da un mensaje propio en "$"';

/**
 * Manda el mismo pedido a las dos APIs y compara.
 * opciones.pedido: objeto o función (api) => objeto (para usar el token de cada API)
 * opciones.esperado: código HTTP esperado (además de que coincidan)
 * opciones.cabecerasConocidas: { cabecera: motivo } — sólo esas cabeceras pueden diferir (el resto se compara igual)
 * opciones.ajustar(cs, rs): normaliza valores que cambian entre pedidos; devuelve problemas
 * opciones.soloEstado: compara sólo el código HTTP (y muestra los cuerpos)
 * opciones.conocida: explicación de una diferencia conocida y aceptada
 * opciones.cabecerasExtra: más cabeceras a comparar (además de CABECERAS)
 * opciones.normalizar(texto): ajusta los cuerpos que no son JSON antes de compararlos
 * opciones.cuerpoConocido: explicación de una diferencia conocida en el cuerpo (el resto se compara igual)
 */
async function comparar(nombre, opciones) {
  const pedido = (api) => (typeof opciones.pedido === 'function' ? opciones.pedido(api) : opciones.pedido);
  const [cs, rs] = [await pedir('cs', pedido('cs')), await pedir('rs', pedido('rs'))];
  const problemas = [];
  const conocidas = [];

  if (cs.estado !== rs.estado) problemas.push(`código HTTP: C#=${cs.estado} Rust=${rs.estado}`);
  if (opciones.esperado && cs.estado !== opciones.esperado) problemas.push(`C# respondió ${cs.estado}, se esperaba ${opciones.esperado}`);

  if (!opciones.soloEstado) {
    for (const h of [...CABECERAS, ...(opciones.cabecerasExtra ?? [])]) {
      const [a, b] = [cs.cabeceras.get(h), rs.cabeceras.get(h)];
      if ((a ?? '') === (b ?? '')) continue;
      const texto = `cabecera ${h}: C#=${a ?? '(no)'} Rust=${b ?? '(no)'}`;
      if (opciones.cabecerasConocidas?.[h]) conocidas.push(`${texto}  (conocida: ${opciones.cabecerasConocidas[h]})`);
      else problemas.push(texto);
    }
    let [a, b] = [structuredClone(cs.json), structuredClone(rs.json)];
    if (a && typeof a === 'object') delete a.traceId; // diagnóstico de ASP.NET, documentado
    if (opciones.ajustar && a && b) problemas.push(...opciones.ajustar(a, b));
    const delCuerpo = [];
    if (a === undefined && b === undefined) {
      const norma = opciones.normalizar ?? ((t) => t);
      // byte a byte (un archivo binario no siempre es UTF-8 válido), salvo que haya que normalizar
      const iguales = !opciones.normalizar && cs.bytes && rs.bytes ? cs.bytes.equals(rs.bytes) : norma(cs.texto) === norma(rs.texto);
      if (!iguales) {
        const largo = cs.bytes && rs.bytes ? ` (${cs.bytes.length} y ${rs.bytes.length} bytes)` : '';
        delCuerpo.push(`cuerpo${largo}: C#=${JSON.stringify(cs.texto.slice(0, 120))} Rust=${JSON.stringify(rs.texto.slice(0, 120))}`);
      }
    } else {
      const d = diferencias(a, b);
      delCuerpo.push(...d.slice(0, 12));
      if (d.length > 12) delCuerpo.push(`… y ${d.length - 12} diferencias más`);
      if (!d.length && JSON.stringify(a) !== JSON.stringify(b)) {
        delCuerpo.push(`mismo contenido pero distinto orden de claves: C#=${JSON.stringify(a).slice(0, 400)} Rust=${JSON.stringify(b).slice(0, 400)}`);
      }
    }
    if (opciones.cuerpoConocido && delCuerpo.length) conocidas.push(`cuerpos distintos (conocida: ${opciones.cuerpoConocido})`);
    else problemas.push(...delCuerpo);
  }

  const estado = problemas.length === 0 ? (conocidas.length ? 'conocida' : 'ok') : opciones.conocida ? 'conocida' : 'dif';
  resultados.push({ nombre, estado, problemas: [...problemas, ...conocidas], conocida: opciones.conocida });
  const marca = { ok: '✓', conocida: '≈', dif: '✗' }[estado];
  console.log(`${marca} ${nombre}  [${cs.estado}]`);
  for (const p of [...problemas, ...conocidas]) console.log(`      ${p}`);
  if (estado === 'conocida' && problemas.length) console.log(`      (conocida: ${opciones.conocida})`);
  if (opciones.soloEstado) console.log(`      cuerpos: C#=${JSON.stringify(cs.texto.slice(0, 100))} Rust=${JSON.stringify(rs.texto.slice(0, 100))}`);
  return { cs, rs };
}

/** El dashboard trae la hora del servidor y minutos que cambian entre un pedido y otro. */
function ajustarDashboard(a, b) {
  const problemas = [];
  const formato = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,7})?$/; // DateTime "Unspecified" de .NET: sin zona
  const [ra, rb] = [a.recreo ?? a, b.recreo ?? b];
  for (const [quien, r] of [['C#', ra], ['Rust', rb]]) {
    if (!formato.test(r.horaServidor)) problemas.push(`horaServidor de ${quien} con otro formato: ${r.horaServidor}`);
  }
  const segundos = Math.abs(new Date(ra.horaServidor + 'Z') - new Date(rb.horaServidor + 'Z')) / 1000;
  if (!(segundos < 10)) problemas.push(`horaServidor difiere ${segundos} s`);
  ra.horaServidor = rb.horaServidor = '(hora)';
  for (const campo of ['minutosParaProximo', 'minutosRestantes']) {
    if (typeof ra[campo] === 'number' && typeof rb[campo] === 'number' && Math.abs(ra[campo] - rb[campo]) <= 1) {
      ra[campo] = rb[campo] = '(±1)';
    }
  }
  return problemas;
}

// ---------- datos de prueba ----------

const MARCA = `cmp${Date.now().toString(36)}`;

function crearDatos() {
  const fila = sql(`
    INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn") VALUES
      ('${MARCA} Escuela B', 'Calle 2', TRUE, now()),
      ('${MARCA} Escuela A', 'Calle 1', TRUE, now()),
      ('${MARCA} Escuela C', 'Calle 3', FALSE, now());
    INSERT INTO "Cursos" ("EscuelaId", "Nombre")
      SELECT e."Id", c FROM "Escuelas" e, unnest(ARRAY['5° 2°', '1° 1°', '3° 1°']) c
      WHERE e."Nombre" = '${MARCA} Escuela B';
    INSERT INTO "Avatares" ("Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas", "CostoDesbloqueo", "Activo") VALUES
      ('${MARCA} Tomate', 'Verdura', 'De prueba', 'tomate', ARRAY['Semilla', 'Brote'], 500, TRUE),
      ('${MARCA} Oculto', 'Insecto', 'De prueba', 'mariposa', ARRAY['Huevo', 'Larva', 'Pupa', 'Adulto'], 700, FALSE);
    SELECT e."Id" || '|' || (SELECT c."Id" FROM "Cursos" c WHERE c."EscuelaId" = e."Id" ORDER BY c."Nombre" LIMIT 1)
           || '|' || (SELECT a."Id" FROM "Avatares" a WHERE a."Nombre" = '${MARCA} Tomate')
           || '|' || (SELECT o."Id" FROM "Escuelas" o WHERE o."Nombre" = '${MARCA} Escuela A')
    FROM "Escuelas" e WHERE e."Nombre" = '${MARCA} Escuela B';`);
  const [escuela, curso, avatar, otraEscuela] = fila.split('|').map(Number);

  // Tachos: uno activo y uno inactivo en la escuela B, y uno activo en la escuela A.
  sql(`
    INSERT INTO "Tachos" ("EscuelaId", "Ubicacion", "NfcToken", "QrCodigo", "Activo") VALUES
      (${escuela}, 'Patio central', '04A23B${MARCA.toUpperCase()}', 'RESI-${MARCA}', TRUE),
      (${escuela}, 'Buffet', 'INACTIVO${MARCA}', 'QR-INACTIVO-${MARCA}', FALSE),
      (${otraEscuela}, 'Otra escuela', 'AJENO${MARCA}', 'QR-AJENO-${MARCA}', TRUE);`);

  // Recreos (hora local de la escuela): uno en curso ahora, uno más tarde (taller), uno sólo los miércoles,
  // uno de la tarde y uno inactivo.
  const local = `(now() AT TIME ZONE '${ZONA}')`;
  sql(`
    INSERT INTO "Recreos" ("EscuelaId", "Nombre", "Turno", "Modalidad", "HoraInicio", "HoraFin", "DiasSemana", "Activo") VALUES
      (${escuela}, 'En curso', 'Manana', 'Normal', (${local} - interval '10 minutes')::time, (${local} + interval '7 minutes')::time, ARRAY[0,1,2,3,4,5,6], TRUE),
      (${escuela}, 'Taller', 'Manana', 'Taller', (${local} + interval '95 minutes')::time, (${local} + interval '125 minutes')::time, ARRAY[1,2,3,4,5], TRUE),
      (${escuela}, 'Miércoles', 'Manana', 'Normal', '09:00', '09:20', ARRAY[3], TRUE),
      (${escuela}, 'De la tarde', 'Tarde', 'Normal', '17:00', '17:15', ARRAY[1,2,3,4,5], TRUE),
      (${escuela}, 'Suspendido', 'Manana', 'Normal', '11:00', '11:15', ARRAY[1,2,3,4,5], FALSE);`);
  return { escuela, curso, avatar, otraEscuela };
}

function prepararAlumnos(ana, beto) {
  const local = `(now() AT TIME ZONE '${ZONA}')`;
  const lunes = `(date_trunc('week', ${local}) AT TIME ZONE '${ZONA}')`;
  sql(`
    UPDATE "EstudianteAvatares" SET "Nivel" = 5, "XpEnNivel" = 20, "XpTotalInvertida" = 800 WHERE "EstudianteId" = ${ana};
    UPDATE "Estudiantes" SET "XpBanco" = 120, "TotalReciclajes" = 7, "RachaActual" = 4, "RachaMaxima" = 9,
           "UltimoDiaRacha" = ${local}::date, "VidasRacha" = 1 WHERE "Id" = ${ana};
    UPDATE "Estudiantes" SET "AvatarActivoId" = NULL, "Turno" = 'Tarde', "RachaActual" = 3,
           "UltimoDiaRacha" = ${local}::date - 10 WHERE "Id" = ${beto};
    INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "FechaHora", "Estado", "MaterialDetectado", "ConfianzaIA",
                            "MotivoRechazo", "FechaCanje", "ExpiraEn", "XpOtorgada")
    SELECT ${ana}, "EscuelaId", now() - v.n * interval '1 minute', v.estado, 'Papel', 0.875, v.motivo, v.canje, v.expira, 0
    FROM "Estudiantes", (VALUES
      (1, 'Canjeado', NULL, now(), NULL::timestamptz),
      (2, 'Canjeado', NULL, ${lunes} + interval '12 hours', NULL),
      (3, 'Canjeado', NULL, ${lunes} - interval '1 hour', NULL),
      (4, 'Pendiente', NULL, NULL, now() + interval '30 minutes'),
      (5, 'Pendiente', NULL, NULL, now() - interval '1 minute'),
      (6, 'Rechazado', 'Imagen poco clara, acercá más el residuo', NULL, NULL)) AS v(n, estado, motivo, canje, expira)
    WHERE "Id" = ${ana};
    INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "FechaHora", "Estado", "XpOtorgada")
    SELECT ${beto}, "EscuelaId", now(), 'Rechazado', 0 FROM "Estudiantes" WHERE "Id" = ${beto};`);
}

function limpiarDatos() {
  // Los mensajes no tienen clave foránea hacia los grupos: se borran antes que ellos.
  sql(`
    DELETE FROM "Mensajes" WHERE "GrupoId" IN (SELECT "Id" FROM "Grupos" WHERE "Nombre" LIKE '${MARCA}%' OR "EscuelaId" IN (SELECT "Id" FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %'));
    DELETE FROM "Grupos" WHERE "Nombre" LIKE '${MARCA}%' OR "EscuelaId" IN (SELECT "Id" FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %');
    DELETE FROM "Entregas" WHERE "EscuelaId" IN (SELECT "Id" FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %')
       OR "EstudianteId" IN (SELECT "Id" FROM "Estudiantes" WHERE "Username" LIKE '${MARCA}_%');
    DELETE FROM "Estudiantes" WHERE "Username" LIKE '${MARCA}_%' OR "EscuelaId" IN (SELECT "Id" FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %');
    DELETE FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %';
    DELETE FROM "Avatares" WHERE "Nombre" LIKE '${MARCA} %';
    DELETE FROM "Administradores" WHERE "Username" LIKE '${MARCA}_%';`);
  return sql(`
    SELECT (SELECT count(*) FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %')
         + (SELECT count(*) FROM "Avatares" WHERE "Nombre" LIKE '${MARCA} %')
         + (SELECT count(*) FROM "Estudiantes" WHERE "Username" LIKE '${MARCA}_%')
         + (SELECT count(*) FROM "Tachos" WHERE "QrCodigo" LIKE '%${MARCA}')
         + (SELECT count(*) FROM "Grupos" WHERE "Nombre" LIKE '${MARCA}%')
         + (SELECT count(*) FROM "Mensajes" WHERE "Texto" LIKE '%${MARCA}%')
         + (SELECT count(*) FROM "Administradores" WHERE "Username" LIKE '${MARCA}_%');`);
}

// ---------- las pruebas ----------

async function pruebas(ids) {
  const registro = (nombre) => ({
    nombreCompleto: `Prueba ${nombre}`,
    username: `${MARCA}_${nombre}`,
    password: 'clave-de-prueba',
    escuelaId: ids.escuela,
    cursoId: ids.curso,
    turno: 'Manana',
    avatarId: ids.avatar,
  });
  // Los alumnos se registran en C# y entran en Rust: así cada API usa un token propio.
  const alumnos = {};
  for (const nombre of ['ana', 'beto', 'caro']) {
    const r = await pedir('cs', { metodo: 'POST', ruta: '/api/auth/register', cuerpo: registro(nombre) });
    if (r.estado !== 200) throw new Error(`no se pudo registrar a ${nombre}: ${r.estado} ${r.texto}`);
    const l = await pedir('rs', { metodo: 'POST', ruta: '/api/auth/login', cuerpo: { username: registro(nombre).username, password: 'clave-de-prueba' } });
    if (l.estado !== 200) throw new Error(`no se pudo entrar como ${nombre} en Rust: ${l.estado} ${l.texto}`);
    alumnos[nombre] = { id: r.json.usuario.id, cs: `Bearer ${r.json.token}`, rs: `Bearer ${l.json.token}` };
  }
  prepararAlumnos(alumnos.ana.id, alumnos.beto.id);
  if (env.COMPARAR_SOLO === '5') {
    await etapa5(ids, alumnos);
    return undefined;
  }

  console.log('\n— registro que no pasa la validación (no crea alumnos)');
  // Cada caso tiene algo inválido: si un campo se lee mal, la diferencia se ve en los errores.
  for (const [nombre, cambios] of [
    ['textos vacíos', { nombreCompleto: '', username: '', password: '' }],
    ['textos con espacios', { nombreCompleto: '   ', username: '   ', password: '     ' }],
    ['textos null', { nombreCompleto: null, username: null, password: null }],
    ['usuario con espacios en el medio', { username: 'con espacio', password: 'x' }],
    ['turno " Tarde " (con espacios)', { turno: ' Tarde ', password: 'x' }],
    ['turno "1" (número como texto)', { turno: '1', password: 'x' }],
    ['turno "Manana, Tarde" (0 | 1 = Tarde)', { turno: 'Manana, Tarde', password: 'x' }],
    ['propiedades en PascalCase', { NombreCompleto: 'ab', Password: 'x' }],
  ]) {
    await comparar(`POST /api/auth/register ${nombre}`, { pedido: { metodo: 'POST', ruta: '/api/auth/register', cuerpo: { ...registro('nadie'), ...cambios } }, esperado: 400 });
  }
  sql(`DELETE FROM "Estudiantes" WHERE "Id" = ${alumnos.caro.id};`); // su token sigue vigente

  const con = (alumno, pedido) => (api) => ({ ...pedido, cabeceras: { ...pedido.cabeceras, authorization: alumnos[alumno][api] } });
  const admin = `Bearer ${firmarJwt(1, 'admin', 'Admin')}`;

  console.log('\n— /api/public');
  await comparar('GET /api/public/escuelas', { pedido: { ruta: '/api/public/escuelas' }, esperado: 200 });
  await comparar('GET /api/public/avatares', { pedido: { ruta: '/api/public/avatares' }, esperado: 200 });

  console.log('\n— /api/me sin sesión o con otro rol');
  for (const [metodo, ruta] of [['GET', '/api/me'], ['GET', '/api/me/dashboard'], ['PUT', '/api/me/push-token'], ['PUT', '/api/me/tema']]) {
    const cuerpo = metodo === 'PUT' ? { tema: 'azul' } : undefined;
    await comparar(`${metodo} ${ruta} sin token`, { pedido: { metodo, ruta, cuerpo }, esperado: 401 });
    await comparar(`${metodo} ${ruta} token falso`, { pedido: { metodo, ruta, cuerpo, cabeceras: { authorization: 'Bearer x.y.z' } }, esperado: 401 });
    await comparar(`${metodo} ${ruta} token de admin`, { pedido: { metodo, ruta, cuerpo, cabeceras: { authorization: admin } }, esperado: 403 });
  }

  console.log('\n— tokens inválidos');
  const hace = (seg) => Math.floor(Date.now() / 1000) - seg;
  for (const [nombre, cambios] of [
    ['firmado con otro secreto', { secreto: 'otro-secreto-de-prueba-con-mas-de-32-letras' }],
    ['vencido hace una hora', { exp: hace(3600) }],
    ['vencido hace 30 s (dentro del margen de 1 min)', { exp: hace(30) }],
    ['con otra audiencia', { aud: 'otra-audiencia' }],
    ['con otro emisor', { iss: 'otro-emisor' }],
  ]) {
    const token = `Bearer ${firmarJwt(alumnos.ana.id, `${MARCA}_ana`, 'Estudiante', cambios)}`;
    await comparar(`GET /api/me token ${nombre}`, { pedido: { ruta: '/api/me', cabeceras: { authorization: token } } });
  }

  console.log('\n— perfil y dashboard');
  await comparar('GET /api/me (ana)', { pedido: con('ana', { ruta: '/api/me' }), esperado: 200 });
  await comparar('GET /api/me (beto, racha vencida)', { pedido: con('beto', { ruta: '/api/me' }), esperado: 200 });
  await comparar('GET /api/me token de C# en las dos', { pedido: { ruta: '/api/me', cabeceras: { authorization: alumnos.ana.cs } }, esperado: 200 });
  await comparar('GET /api/me token de Rust en las dos', { pedido: { ruta: '/api/me', cabeceras: { authorization: alumnos.ana.rs } }, esperado: 200 });
  const { cs: dash } = await comparar('GET /api/me/dashboard (ana: avatar, canjes, recreo en curso)', {
    pedido: con('ana', { ruta: '/api/me/dashboard' }),
    esperado: 200,
    ajustar: ajustarDashboard,
  });
  await comparar('GET /api/me/dashboard (beto: sin avatar activo ni recreos)', {
    pedido: con('beto', { ruta: '/api/me/dashboard' }),
    esperado: 200,
    ajustar: ajustarDashboard,
  });

  console.log('\n— tema y push token');
  const tema = (cuerpo, cabeceras) => con('ana', { metodo: 'PUT', ruta: '/api/me/tema', cuerpo, cabeceras });
  for (const [nombre, cuerpo, conocida] of [
    ['tema "azul"', { tema: 'azul' }],
    ['tema "Oscuro" (mayúscula)', { tema: 'Oscuro' }],
    ['tema vacío', { tema: '' }],
    ['tema con espacios', { tema: '  ' }],
    ['tema null', { tema: null }],
    ['sin tema', {}],
    ['tema numérico', { tema: 5 }, CUERPO_ILEGIBLE],
    ['JSON roto', '{ roto', CUERPO_ILEGIBLE],
    ['cuerpo vacío', '', CUERPO_ILEGIBLE],
  ]) {
    await comparar(`PUT /api/me/tema ${nombre}`, { pedido: tema(cuerpo), esperado: 400, conocida });
  }
  await comparar('PUT /api/me/tema sin Content-Type', {
    pedido: tema('{"tema":"claro"}', { 'content-type': 'text/plain' }),
    esperado: 415,
  });
  await comparar('PUT /api/me/tema "oscuro"', { pedido: tema({ tema: 'oscuro' }), esperado: 204 });
  await comparar('GET /api/me después de cambiar el tema', { pedido: con('ana', { ruta: '/api/me' }), esperado: 200 });

  const push = (cuerpo) => con('ana', { metodo: 'PUT', ruta: '/api/me/push-token', cuerpo });
  await comparar('PUT /api/me/push-token sin token', { pedido: push({}), esperado: 400 });
  await comparar('PUT /api/me/push-token con espacios', { pedido: push({ token: '  ' }), esperado: 400 });
  await comparar('PUT /api/me/push-token válido', { pedido: push({ token: `ExponentPushToken[${MARCA}]` }), esperado: 204 });
  const guardado = sql(`SELECT "ExpoPushToken" FROM "Estudiantes" WHERE "Id" = ${alumnos.ana.id};`);
  console.log(`${guardado === `ExponentPushToken[${MARCA}]` ? '✓' : '✗'} push token guardado en la base`);

  console.log('\n— casos borde');
  for (const [metodo, ruta, cuerpo] of [['GET', '/api/me'], ['GET', '/api/me/dashboard'], ['PUT', '/api/me/tema', { tema: 'claro' }], ['PUT', '/api/me/push-token', { token: 'x' }]]) {
    await comparar(`${metodo} ${ruta} de un alumno borrado (token vigente)`, {
      pedido: con('caro', { metodo, ruta, cuerpo }),
      esperado: 500,
      conocida: 'error 500: ASP.NET (Production) responde sin cuerpo; Rust responde {"mensaje": ...}, como en todos sus errores internos',
    });
  }
  const conHead = CON_HEAD;
  await comparar('DELETE /api/me (método no permitido)', { pedido: con('ana', { metodo: 'DELETE', ruta: '/api/me' }), conocida: conHead });
  await comparar('POST /api/public/escuelas (método no permitido)', { pedido: { metodo: 'POST', ruta: '/api/public/escuelas', cuerpo: {} }, conocida: conHead });
  const rutaExacta = 'ASP.NET acepta la ruta con barra final y sin distinguir mayúsculas; Rust sólo la exacta (los clientes usan la exacta)';
  await comparar('GET /api/me/ (barra final)', { pedido: con('ana', { ruta: '/api/me/' }), conocida: rutaExacta });
  await comparar('GET /API/ME (mayúsculas)', { pedido: con('ana', { ruta: '/API/ME' }), conocida: rutaExacta });
  await comparar('GET /api/me/no-existe', { pedido: con('ana', { ruta: '/api/me/no-existe' }) });
  await comparar('OPTIONS /api/me/tema (CORS, origen permitido)', {
    pedido: { metodo: 'OPTIONS', ruta: '/api/me/tema', cabeceras: { origin: 'http://localhost:5173', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization,content-type' } },
  });
  // Sin las dos cabeceras del preflight no es preflight: sigue al ruteo como cualquier pedido.
  await comparar('OPTIONS /api/health sin Origin (no es preflight)', { pedido: { metodo: 'OPTIONS', ruta: '/api/health' }, esperado: 405, conocida: CON_HEAD });
  await comparar('OPTIONS /api/health con Origin y sin Access-Control-Request-Method', {
    pedido: { metodo: 'OPTIONS', ruta: '/api/health', cabeceras: { origin: 'http://localhost:5173' } },
    esperado: 405,
    conocida: CON_HEAD,
  });
  await comparar('OPTIONS /api/no-existe sin Origin', { pedido: { metodo: 'OPTIONS', ruta: '/api/no-existe' }, esperado: 404 });
  await comparar('GET /api/public/avatares (CORS, origen no permitido)', {
    pedido: { ruta: '/api/public/avatares', cabeceras: { origin: 'https://otro.example' } },
  });

  await etapa3(ids, alumnos, admin, CUERPO_ILEGIBLE);
  await etapa4(ids, alumnos, admin, CUERPO_ILEGIBLE);
  await etapa5(ids, alumnos);

  console.log('\n— límites');
  // En ASP.NET la autorización corre antes que el limitador: sin sesión es siempre 401, nunca 429.
  const r401 = { cs: 0, rs: 0 };
  for (let i = 0; i < 125; i++) {
    for (const api of ['cs', 'rs']) if ((await pedir(api, { ruta: '/api/me' })).estado === 401) r401[api]++;
  }
  const okLimite = r401.cs === 125 && r401.rs === 125;
  resultados.push({ nombre: '125 pedidos sin sesión a /api/me', estado: okLimite ? 'ok' : 'dif', problemas: [] });
  console.log(`${okLimite ? '✓' : '✗'} 125 pedidos sin sesión a /api/me → 401: C#=${r401.cs} Rust=${r401.rs}`);

  return dash;
}

// ---------- Etapa 3: recreos y entregas ----------

const MATERIALES = ['Plástico PET', 'Cartón', 'Papel', 'Lata de aluminio', 'Vidrio'];
const FORMATO_UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,7})?Z$/; // DateTime UTC de .NET
const FOTO = /^\/uploads\/entregas\/[0-9a-f]{32}\.(jpg|png|webp)$/;
const LOCAL_HOY = `(now() AT TIME ZONE '${ZONA}')::date`;

/** Un "JPEG": la firma y ceros. */
function jpeg(tamano) {
  const b = Buffer.alloc(tamano);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
}

/** Formulario multipart: [{ campo, archivo (nombre; sin él es un campo de texto), contenido }]. */
function formulario(partes) {
  const f = new FormData();
  for (const { campo, archivo, contenido } of partes) {
    if (archivo === undefined) f.append(campo, String(contenido));
    else f.append(campo, new Blob([contenido], { type: 'image/jpeg' }), archivo);
  }
  return f;
}

/** Un alumno creado por SQL (sin pasar por el registro), con su token firmado como el de las APIs. */
function crearAlumno(nombre, escuela, curso, avatar, { turno = 'Manana', ultimoDia = LOCAL_HOY, vidas = 1, nombreCompleto = `Prueba ${nombre}`, activo = true } = {}) {
  const username = `${MARCA}_${nombre}`;
  const id = Number(sql(`
    INSERT INTO "Estudiantes" ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
                               "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "UltimoDiaRacha",
                               "VidasRacha", "AvatarBaseId", "Activo", "CreadoEn")
    VALUES ('${nombreCompleto}', '${username}', 'sin-clave', ${escuela}, ${curso}, '${turno}', 120, 7, 4, 9, ${ultimoDia},
            ${vidas}, ${avatar}, ${activo}, now())
    RETURNING "Id";`));
  return { id, username, token: `Bearer ${firmarJwt(id, username, 'Estudiante')}` };
}

/** Dos alumnos iguales, uno para cada API: así las operaciones que cambian datos parten del mismo estado. */
function gemelos(nombre, ...args) {
  return { cs: crearAlumno(`${nombre}_cs`, ...args), rs: crearAlumno(`${nombre}_rs`, ...args) };
}

/** Una entrega igual para cada alumno (en la misma transacción: mismas fechas). Devuelve los ids. */
function entregas(alumnos, escuela, { estado = 'Pendiente', expira = "now() + interval '20 minutes'" } = {}) {
  const insertar = (id) => `
    INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "FechaHora", "Estado", "MaterialDetectado", "ConfianzaIA",
                            "ExpiraEn", "XpOtorgada")
    VALUES (${id}, ${escuela}, now() - interval '3 minutes', '${estado}', 'Papel', 0.875, ${expira}, 0) RETURNING "Id";`;
  return sql(`BEGIN; ${alumnos.map((a) => insertar(a.id)).join('')} COMMIT;`).split(/\r?\n/).filter(Boolean).map(Number);
}

/** Ids, fechas, foto y material cambian entre las dos entregas (de gemelos): se comparan su forma y cercanía. */
function ajustarEntrega(a, b) {
  const problemas = [];
  if (typeof a?.id === 'number' && typeof b?.id === 'number') a.id = b.id = '(id)';
  for (const campo of ['fechaHora', 'fechaCanje', 'expiraEn']) {
    const [x, y] = [a[campo], b[campo]];
    if (typeof x !== 'string' || typeof y !== 'string') continue;
    for (const [quien, v] of [['C#', x], ['Rust', y]]) if (!FORMATO_UTC.test(v)) problemas.push(`${campo} de ${quien} con otro formato: ${v}`);
    const segundos = Math.abs(new Date(x) - new Date(y)) / 1000;
    if (!(segundos < 20)) problemas.push(`${campo} difiere ${segundos} s`);
    a[campo] = b[campo] = '(fecha)';
  }
  if (FOTO.test(a.fotoUrl) && FOTO.test(b.fotoUrl) && a.fotoUrl.split('.').pop() === b.fotoUrl.split('.').pop()) a.fotoUrl = b.fotoUrl = '(foto)';
  if (MATERIALES.includes(a.materialDetectado) && MATERIALES.includes(b.materialDetectado)) a.materialDetectado = b.materialDetectado = '(material)';
  return problemas;
}
const ajustarCanje = (a, b) => (a.entrega && b.entrega ? ajustarEntrega(a.entrega, b.entrega) : []);

/** conocida: si no da ok, explicación de una diferencia conocida y aceptada (queda como ≈ y no como ✗). */
function verificar(nombre, ok, detalle = '', conocida = undefined) {
  const estado = ok ? 'ok' : conocida ? 'conocida' : 'dif';
  resultados.push({ nombre, estado, problemas: ok ? [] : [detalle], conocida });
  const marca = { ok: '✓', conocida: '≈', dif: '✗' }[estado];
  console.log(`${marca} ${nombre}${ok ? '' : `\n      ${detalle}`}${estado === 'conocida' ? `\n      (conocida: ${conocida})` : ''}`);
}

async function etapa3(ids, alumnos, admin, CUERPO_ILEGIBLE) {
  const { escuela, curso, avatar, otraEscuela } = ids;
  const token = (alumno) => ({ authorization: alumno.token });
  const con = (nombre, pedido) => (api) => ({ ...pedido, cabeceras: { ...pedido.cabeceras, authorization: alumnos[nombre][api] } });

  console.log('\n— /api/recreos/estado');
  await comparar('GET /api/recreos/estado (ana: recreo en curso)', { pedido: con('ana', { ruta: '/api/recreos/estado' }), esperado: 200, ajustar: ajustarDashboard });
  await comparar('GET /api/recreos/estado (beto: turno tarde)', { pedido: con('beto', { ruta: '/api/recreos/estado' }), esperado: 200, ajustar: ajustarDashboard });

  console.log('\n— /api/entregas y /api/recreos sin sesión o con otro rol');
  for (const [metodo, ruta] of [['GET', '/api/recreos/estado'], ['GET', '/api/entregas'], ['GET', '/api/entregas/1'], ['POST', '/api/entregas'], ['POST', '/api/entregas/1/canje']]) {
    const cuerpo = metodo === 'POST' ? (ruta.endsWith('canje') ? { codigo: 'x' } : formulario([{ campo: 'foto', archivo: 'a.jpg', contenido: jpeg(10) }])) : undefined;
    await comparar(`${metodo} ${ruta} sin token`, { pedido: () => ({ metodo, ruta, cuerpo }), esperado: 401 });
    await comparar(`${metodo} ${ruta} token de admin`, { pedido: () => ({ metodo, ruta, cuerpo, cabeceras: { authorization: admin } }), esperado: 403 });
  }

  console.log('\n— orden del ruteo frente a la autenticación (sin token)');
  const allow = { allow: CON_HEAD };
  await comparar('DELETE /api/me sin token (método no permitido)', { pedido: { metodo: 'DELETE', ruta: '/api/me' }, esperado: 405, cabecerasConocidas: allow });
  await comparar('DELETE /api/entregas sin token (método no permitido)', { pedido: { metodo: 'DELETE', ruta: '/api/entregas' }, esperado: 405, cabecerasConocidas: allow });
  await comparar('GET /api/auth/login (método no permitido, sin límite de acceso)', { pedido: { ruta: '/api/auth/login' }, esperado: 405, cabecerasConocidas: allow });
  await comparar('GET /api/entregas/abc sin token (id no numérico)', { pedido: { ruta: '/api/entregas/abc' }, esperado: 404 });
  await comparar('DELETE /api/entregas/abc sin token (el 405 gana al id no numérico)', { pedido: { metodo: 'DELETE', ruta: '/api/entregas/abc' }, esperado: 405, cabecerasConocidas: allow });
  await comparar('POST /api/entregas/abc/canje sin token', { pedido: { metodo: 'POST', ruta: '/api/entregas/abc/canje', cuerpo: { codigo: 'x' } }, esperado: 404 });
  await comparar('POST /api/entregas JSON sin token', { pedido: { metodo: 'POST', ruta: '/api/entregas', cuerpo: {} } });
  await comparar('POST /api/entregas sin Content-Type ni token', { pedido: { metodo: 'POST', ruta: '/api/entregas', cuerpo: Buffer.from('x') } });
  await comparar('POST /api/entregas text/plain con token de admin', {
    pedido: { metodo: 'POST', ruta: '/api/entregas', cuerpo: Buffer.from('x'), cabeceras: { 'content-type': 'text/plain', authorization: admin } },
  });

  console.log('\n— historial y una entrega');
  const historial = (query) => con('ana', { ruta: `/api/entregas${query}` });
  await comparar('GET /api/entregas (ana)', { pedido: historial(''), esperado: 200 });
  for (const query of ['?estado=Canjeado', '?estado=canjeado', '?Estado=Pendiente', '?estado=3', '?estado=', '?estado=%20', '?estado=Pendiente,Canjeado', '?estado=Canjeado&estado=Rechazado']) {
    await comparar(`GET /api/entregas${query}`, { pedido: historial(query), esperado: 200 });
  }
  for (const query of ['?estado=todas', '?estado=7', '?estado=-1', '?estado=x&estado=y', '?estado=Pendiente,']) {
    await comparar(`GET /api/entregas${query}`, { pedido: historial(query), esperado: 400 });
  }
  const [deAna, deBeto] = sql(`
    SELECT (SELECT MIN("Id") FROM "Entregas" WHERE "EstudianteId" = ${alumnos.ana.id} AND "Estado" = 'Canjeado') || '|' ||
           (SELECT MIN("Id") FROM "Entregas" WHERE "EstudianteId" = ${alumnos.beto.id});`).split('|');
  await comparar('GET /api/entregas/{id} (propia)', { pedido: con('ana', { ruta: `/api/entregas/${deAna}` }), esperado: 200 });
  await comparar('GET /api/entregas/{id} (de otro alumno)', { pedido: con('ana', { ruta: `/api/entregas/${deBeto}` }), esperado: 404 });
  for (const id of ['999999999', '-1', '+' + deAna, 'abc', '99999999999', '1.5']) {
    await comparar(`GET /api/entregas/${id}`, { pedido: con('ana', { ruta: `/api/entregas/${encodeURIComponent(id)}` }) });
  }

  console.log('\n— subir la foto');
  // Cada gemelo sube a lo sumo 6 fotos (el límite de escaneo es de 6 por minuto por alumno).
  const enRecreo = gemelos('foto', escuela, curso, avatar);
  const subir = (gemelo, cuerpo, cabeceras = {}) => (api) => ({ metodo: 'POST', ruta: '/api/entregas', cuerpo, cabeceras: { ...cabeceras, ...token(gemelo[api]) } });
  const foto = (contenido, archivo = 'foto.jpg') => formulario([{ campo: 'foto', archivo, contenido }]);
  const { cs: subidaCs, rs: subidaRs } = await comparar('POST /api/entregas foto válida en el recreo', { pedido: subir(enRecreo, foto(jpeg(6_000))), esperado: 200, ajustar: ajustarEntrega });
  for (const [api, r] of [['csharp', subidaCs], ['rust', subidaRs]]) {
    const url = r.json?.fotoUrl ?? '';
    const archivo = join(CARPETA, api, 'uploads', 'entregas', url.split('/').pop() ?? '');
    const ok = FOTO.test(url) && existsSync(archivo) && readFileSync(archivo).equals(jpeg(6_000));
    verificar(`foto guardada por ${api} en uploads/entregas`, ok, `fotoUrl=${url}`);
  }
  await comparar('POST /api/entregas foto chica (la IA la rechaza)', { pedido: subir(enRecreo, foto(jpeg(1_000))), esperado: 200, ajustar: ajustarEntrega });
  await comparar('POST /api/entregas archivo que no es imagen', { pedido: subir(enRecreo, foto(Buffer.from('no es una imagen'))), esperado: 400 });
  await comparar('POST /api/entregas archivo vacío', { pedido: subir(enRecreo, foto(Buffer.alloc(0), 'vacia.jpg')), esperado: 400 });
  const casiGrande = subir(enRecreo, foto(jpeg(8 * 1024 * 1024 + 1)));
  await comparar('POST /api/entregas imagen de 8 MB + 1 byte', { pedido: (api) => ({ ...casiGrande(api), crudo: true }), esperado: 400 });
  await comparar('POST /api/entregas campo FOTO en mayúsculas', { pedido: subir(enRecreo, formulario([{ campo: 'FOTO', archivo: 'a.png', contenido: jpeg(6_000) }])), esperado: 200, ajustar: ajustarEntrega });

  const formularios = gemelos('formulario', escuela, curso, avatar);
  await comparar('POST /api/entregas sin el campo foto', { pedido: subir(formularios, formulario([{ campo: 'imagen', archivo: 'a.jpg', contenido: jpeg(6_000) }])), esperado: 400 });
  await comparar('POST /api/entregas foto como campo de texto', { pedido: subir(formularios, formulario([{ campo: 'foto', contenido: 'hola' }])), esperado: 400 });
  await comparar('POST /api/entregas JSON', { pedido: subir(formularios, {}) });
  await comparar('POST /api/entregas sin Content-Type', { pedido: subir(formularios, Buffer.from('x')) });
  await comparar('POST /api/entregas multipart sin boundary', { pedido: subir(formularios, Buffer.from('x'), { 'content-type': 'multipart/form-data' }) });
  await comparar('POST /api/entregas multipart mal armado', {
    pedido: subir(formularios, Buffer.from('--b\r\nContent-Disposition: form-data; name="foto"; filename="a.jpg"\r\n\r\nsin cierre'), { 'content-type': 'multipart/form-data; boundary=b' }),
  });

  const fuera = gemelos('fuera', otraEscuela, curso, avatar);
  await comparar('POST /api/entregas fuera del recreo (422)', { pedido: subir(fuera, foto(jpeg(6_000))), esperado: 422, ajustar: ajustarEntrega });
  const grande = subir(fuera, foto(jpeg(9 * 1024 * 1024)));
  // Se declaran 9 MB y no se manda el cuerpo: con el cuerpo entero, C# responde y resetea la conexión
  // con datos sin leer, y el cliente pierde la respuesta.
  await comparar('POST /api/entregas Content-Length de 9 MB', { pedido: (api) => ({ ...grande(api), crudo: true, largoDeclarado: 9 * 1024 * 1024 }), esperado: 400 });

  const llenos = gemelos('llenos', escuela, curso, avatar);
  for (let i = 0; i < 5; i++) entregas([llenos.cs, llenos.rs], escuela);
  await comparar('POST /api/entregas con 5 pendientes (409)', { pedido: subir(llenos, foto(jpeg(6_000))), esperado: 409 });

  const apurado = gemelos('apurado', escuela, curso, avatar);
  const codigos = { cs: [], rs: [] };
  for (let i = 0; i < 7; i++) {
    for (const api of ['cs', 'rs']) codigos[api].push((await pedir(api, subir(apurado, formulario([]))(api))).estado);
  }
  verificar('7 fotos seguidas del mismo alumno: la 7ª es 429', JSON.stringify(codigos.cs) === JSON.stringify(codigos.rs) && codigos.cs[6] === 429, `C#=${codigos.cs} Rust=${codigos.rs}`);

  console.log('\n— canje en el tacho');
  const nfc = `04:a2:3b:${MARCA.toLowerCase()}`;
  const canje = (gemelo, ids2, cuerpo) => (api) => ({ metodo: 'POST', ruta: `/api/entregas/${ids2[api]}/canje`, cuerpo, cabeceras: token(gemelo[api]) });
  const porId = (lista) => ({ cs: lista[0], rs: lista[1] });

  const conNfc = gemelos('nfc', escuela, curso, avatar, { ultimoDia: `${LOCAL_HOY} - 1` });
  const entregaNfc = porId(entregas([conNfc.cs, conNfc.rs], escuela));
  await comparar('POST canje por NFC (código con ":" y minúsculas)', { pedido: canje(conNfc, entregaNfc, { metodo: 'NFC', codigo: nfc }), esperado: 200, ajustar: ajustarCanje });
  const estadoAlumnos = sql(`
    SELECT string_agg(concat_ws(',', s."XpBanco", s."TotalReciclajes", s."RachaActual", s."RachaMaxima", s."VidasRacha", s."UltimoDiaRacha",
                                e."Estado", e."TachoId", e."MetodoValidacion", e."XpOtorgada"), '|' ORDER BY s."Id")
    FROM "Estudiantes" s JOIN "Entregas" e ON e."EstudianteId" = s."Id" WHERE s."Id" IN (${conNfc.cs.id}, ${conNfc.rs.id});`).split('|');
  verificar('canje: alumno y entrega quedan igual en la base', estadoAlumnos.length === 2 && estadoAlumnos[0] === estadoAlumnos[1], `C#=${estadoAlumnos[0]} Rust=${estadoAlumnos[1]}`);
  await comparar('POST canje de una entrega ya canjeada', { pedido: canje(conNfc, entregaNfc, { metodo: 'NFC', codigo: nfc }), esperado: 400 });

  const conQr = gemelos('qr', escuela, curso, avatar, { ultimoDia: 'NULL', vidas: 0 });
  const entregaQr = porId(entregas([conQr.cs, conQr.rs], escuela));
  await comparar('POST canje por QR (método 1, sin racha previa)', { pedido: canje(conQr, entregaQr, { metodo: 1, codigo: ` resi-${MARCA} ` }), esperado: 200, ajustar: ajustarCanje });

  const vencido = gemelos('vencido', escuela, curso, avatar);
  const entregaVencida = porId(entregas([vencido.cs, vencido.rs], escuela, { expira: "now() - interval '5 seconds'" }));
  await comparar('POST canje de una entrega vencida', { pedido: canje(vencido, entregaVencida, { codigo: 'x' }), esperado: 400 });
  const vencidas = sql(`SELECT string_agg("Estado" || ':' || coalesce("MotivoRechazo", ''), '|') FROM "Entregas" WHERE "Id" IN (${entregaVencida.cs}, ${entregaVencida.rs});`).split('|');
  verificar('canje vencido: las dos entregas quedan rechazadas', vencidas.length === 2 && vencidas.every((v) => v === 'Rechazado:Expiró el tiempo para validar en el tacho'), vencidas.join(' / '));

  // Sin cambios en la base: el mismo alumno y la misma entrega para las dos APIs.
  const eva = crearAlumno('eva', escuela, curso, avatar);
  const [pendienteEva] = entregas([eva], escuela);
  const mismo = (cuerpo, id = pendienteEva) => () => ({ metodo: 'POST', ruta: `/api/entregas/${id}/canje`, cuerpo, cabeceras: token(eva) });
  for (const [nombre, cuerpo, conocida] of [
    ['código NFC que no es de ningún tacho', { metodo: 'NFC', codigo: 'NO-EXISTE' }],
    ['código QR que no es de ningún tacho', { metodo: 'QR', codigo: 'NO-EXISTE' }],
    ['tacho inactivo', { metodo: 'NFC', codigo: `INACTIVO${MARCA}` }],
    ['tacho de otra escuela', { codigo: `AJENO${MARCA}` }],
    ['código vacío al normalizar', { metodo: 'qr', codigo: ' - : ' }],
    ['sin código', { metodo: 'QR' }],
    ['código con espacios', { codigo: '   ' }],
    ['código null', { codigo: null }],
    ['método "1" (número como texto)', { metodo: '1', codigo: 'NO-EXISTE' }],
    ['método " qr " (con espacios)', { metodo: ' qr ', codigo: 'NO-EXISTE' }],
    ['método "NFC, QR" (0 | 1 = QR)', { metodo: 'NFC, QR', codigo: 'NO-EXISTE' }],
    ['método desconocido', { metodo: 'BLE', codigo: 'x' }, CUERPO_ILEGIBLE],
    ['método 5', { metodo: 5, codigo: 'x' }, 'metodo con un número que no es 0 ni 1: ASP.NET lo acepta (lo trata como QR y guardaría "5"); Rust lo rechaza con 400 de validación'],
    ['método null', { metodo: null, codigo: 'x' }, CUERPO_ILEGIBLE],
    ['JSON roto', '{ roto', CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST canje: ${nombre}`, { pedido: mismo(cuerpo), esperado: 400, conocida });
  }
  await comparar('POST canje sin Content-Type JSON', { pedido: () => ({ ...mismo('{"codigo":"x"}')(), cabeceras: { ...token(eva), 'content-type': 'text/plain' } }), esperado: 415 });
  await comparar('POST canje de una entrega que no existe', { pedido: mismo({ codigo: 'x' }, 0), esperado: 404 });
  await comparar('POST canje de una entrega de otro alumno', { pedido: mismo({ codigo: 'x' }, entregaNfc.cs), esperado: 404 });
  await comparar('POST /api/entregas/abc/canje', { pedido: mismo({ codigo: 'x' }, 'abc') });
  verificar('la entrega de eva sigue pendiente', sql(`SELECT "Estado" FROM "Entregas" WHERE "Id" = ${pendienteEva};`) === 'Pendiente');

  console.log('\n— alumno borrado (token vigente)');
  for (const [metodo, ruta, cuerpo] of [['GET', '/api/recreos/estado'], ['POST', '/api/entregas', formulario([{ campo: 'foto', archivo: 'a.jpg', contenido: jpeg(6_000) }])], ['POST', '/api/entregas/1/canje', { codigo: 'x' }]]) {
    await comparar(`${metodo} ${ruta} de un alumno borrado`, {
      pedido: con('caro', { metodo, ruta, cuerpo }),
      esperado: 500,
      conocida: 'error 500: ASP.NET (Production) responde sin cuerpo; Rust responde {"mensaje": ...}, como en todos sus errores internos',
    });
  }
}

// ---------- Etapa 4: avatares y grupos ----------

const IMAGEN_GRUPO = /^\/uploads\/grupos\/[0-9a-f]{32}\.(jpg|png|webp)$/;
const FECHAS = ['unidoEn', 'enviadoEn', 'ultimoMensajeEn'];
const CUERPO_INTERNO = 'error 500: ASP.NET (Production) responde sin cuerpo; Rust responde {"mensaje": ...}, como en todos sus errores internos';
const ROL_INDEFINIDO =
  'rol con un número que no es 1 ni 2 (o nombres que suman otro valor): ASP.NET lo acepta con 204 y guarda el número como texto en GrupoMiembros.Rol; Rust lo rechaza con 400 de validación y no cambia el rol';
const SIN_CABECERAS_413 = 'el 413 de C# lo arma Kestrel y sale sin las cabeceras de seguridad; Rust las manda en todas sus respuestas';

/**
 * Normaliza lo que es propio de cada gemelo: `pares` = { clave: [{ cs, rs, como }] } (se reemplaza sólo si
 * C# tiene el valor de su gemelo y Rust el del suyo en el mismo lugar), las fechas (formato y cercanía) y
 * la ruta de una imagen subida.
 */
function ajustarGemelos(pares = {}) {
  return (a, b) => {
    const problemas = [];
    const andar = (x, y, ruta) => {
      if (Array.isArray(x) && Array.isArray(y)) {
        for (let i = 0; i < Math.min(x.length, y.length); i++) andar(x[i], y[i], `${ruta}[${i}]`);
        return;
      }
      if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return;
      for (const k of Object.keys(x)) {
        if (!(k in y)) continue;
        if (FECHAS.includes(k) && typeof x[k] === 'string' && typeof y[k] === 'string') {
          for (const [quien, v] of [['C#', x[k]], ['Rust', y[k]]]) if (!FORMATO_UTC.test(v)) problemas.push(`${ruta}.${k} de ${quien} con otro formato: ${v}`);
          const segundos = Math.abs(new Date(x[k]) - new Date(y[k])) / 1000;
          if (!(segundos < 20)) problemas.push(`${ruta}.${k} difiere ${segundos} s`);
          x[k] = y[k] = '(fecha)';
        } else if (pares[k]?.some((p) => p.cs === x[k] && p.rs === y[k])) {
          x[k] = y[k] = pares[k].find((p) => p.cs === x[k] && p.rs === y[k]).como;
        } else if (k === 'imagen' && IMAGEN_GRUPO.test(x[k]) && IMAGEN_GRUPO.test(y[k]) && x[k].split('.').pop() === y[k].split('.').pop()) {
          x[k] = y[k] = '(imagen subida)';
        } else {
          andar(x[k], y[k], `${ruta}.${k}`);
        }
      }
    };
    andar(a, b, '$');
    return problemas;
  };
}

/** Pone el avatar en la colección del alumno; con `activo`, lo deja como avatar activo. Devuelve el id de la fila. */
function darAvatar(alumno, avatar, { nivel = 1, xp = 0, activo = false } = {}) {
  const id = Number(sql(`
    INSERT INTO "EstudianteAvatares" ("EstudianteId", "AvatarId", "Nivel", "XpEnNivel", "XpTotalInvertida", "DesbloqueadoEn")
    VALUES (${alumno.id}, ${avatar}, ${nivel}, ${xp}, 0, now()) RETURNING "Id";`));
  if (activo) sql(`UPDATE "Estudiantes" SET "AvatarActivoId" = ${id} WHERE "Id" = ${alumno.id};`);
  return id;
}

/** Estado de un alumno en la base, para comparar gemelos: banco, avatar activo y colección. */
function estadoAvatares(alumno) {
  return sql(`
    SELECT s."XpBanco" || ';' || coalesce((SELECT ea."AvatarId"::text FROM "EstudianteAvatares" ea WHERE ea."Id" = s."AvatarActivoId"), '-') || ';' ||
           coalesce((SELECT string_agg(concat_ws(',', ea."AvatarId", ea."Nivel", ea."XpEnNivel", ea."XpTotalInvertida"), '|' ORDER BY ea."Id")
                     FROM "EstudianteAvatares" ea WHERE ea."EstudianteId" = s."Id"), '')
    FROM "Estudiantes" s WHERE s."Id" = ${alumno.id};`);
}

function verificarGemelos(nombre, gemelo, leer) {
  const [a, b] = [leer(gemelo.cs), leer(gemelo.rs)];
  verificar(nombre, a === b, `C#=${a} Rust=${b}`);
}

async function etapa4(ids, alumnos, admin, CUERPO_ILEGIBLE) {
  const { escuela, curso, avatar, otraEscuela } = ids;
  const token = (alumno) => ({ authorization: alumno.token });
  const con = (nombre, pedido) => (api) => ({ ...pedido, cabeceras: { ...pedido.cabeceras, authorization: alumnos[nombre][api] } });
  const allow = { allow: CON_HEAD };
  const [girasol, oculto] = sql(`
    INSERT INTO "Avatares" ("Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas", "CostoDesbloqueo", "Activo")
    VALUES ('${MARCA} Girasol', 'Planta', 'De prueba', 'girasol', ARRAY['Semilla', 'Brote', 'Flor'], 300, TRUE);
    SELECT (SELECT "Id" FROM "Avatares" WHERE "Nombre" = '${MARCA} Girasol') || '|' || (SELECT "Id" FROM "Avatares" WHERE "Nombre" = '${MARCA} Oculto');`)
    .split('|')
    .map(Number);

  console.log('\n— /api/avatares y /api/grupos sin sesión o con otro rol');
  for (const [metodo, ruta] of [
    ['GET', '/api/avatares'],
    ['POST', '/api/avatares/1/invertir'],
    ['POST', '/api/avatares/1/activar'],
    ['POST', '/api/avatares/desbloquear/1'],
    ['GET', '/api/grupos'],
    ['POST', '/api/grupos'],
    ['GET', '/api/grupos/1'],
    ['PUT', '/api/grupos/1'],
    ['POST', '/api/grupos/1/imagen'],
    ['PUT', '/api/grupos/1/permisos'],
    ['POST', '/api/grupos/1/miembros'],
    ['DELETE', '/api/grupos/1/miembros/2'],
    ['PUT', '/api/grupos/1/miembros/2/rol'],
    ['GET', '/api/grupos/1/mensajes'],
    ['POST', '/api/grupos/1/mensajes'],
  ]) {
    const cuerpo = ruta.endsWith('/imagen') ? formulario([{ campo: 'imagen', archivo: 'a.jpg', contenido: jpeg(10) }]) : ['POST', 'PUT'].includes(metodo) ? { xp: 0 } : undefined;
    await comparar(`${metodo} ${ruta} sin token`, { pedido: () => ({ metodo, ruta, cuerpo }), esperado: 401 });
    await comparar(`${metodo} ${ruta} token de admin`, { pedido: () => ({ metodo, ruta, cuerpo, cabeceras: { authorization: admin } }), esperado: 403 });
  }

  console.log('\n— orden del ruteo frente a la autenticación (sin token)');
  for (const [metodo, ruta, esperado] of [
    ['POST', '/api/avatares/abc/invertir', 404],
    ['GET', '/api/avatares/abc/invertir', 405],
    ['POST', '/api/avatares/1.5/activar', 404],
    ['POST', '/api/avatares/desbloquear/abc', 404],
    ['POST', '/api/avatares/desbloquear/99999999999', 404],
    ['POST', '/api/avatares/desbloquear/1/2', 404],
    ['GET', '/api/avatares/1/invertir', 405],
    ['DELETE', '/api/avatares', 405],
    ['GET', '/api/grupos/abc', 404],
    ['DELETE', '/api/grupos/abc', 405],
    ['PUT', '/api/grupos/x/permisos', 404],
    ['DELETE', '/api/grupos/1/miembros/abc', 404],
    ['PUT', '/api/grupos/1/miembros/99999999999/rol', 404],
    ['GET', '/api/grupos/1/miembros/abc/rol', 405],
    ['GET', '/api/grupos/abc/mensajes', 404],
    ['DELETE', '/api/grupos', 405],
    ['DELETE', '/api/grupos/1', 405],
    ['GET', '/api/grupos/1/imagen', 405],
    ['GET', '/api/grupos/1/miembros', 405],
    ['GET', '/api/grupos/1/miembros/2', 405],
    ['POST', '/api/grupos/1/miembros/2/rol', 405],
    ['PUT', '/api/grupos/1/mensajes', 405],
  ]) {
    await comparar(`${metodo} ${ruta} sin token`, { pedido: { metodo, ruta }, esperado, cabecerasConocidas: allow });
  }
  await comparar('POST /api/grupos/1/imagen JSON sin token (415)', { pedido: { metodo: 'POST', ruta: '/api/grupos/1/imagen', cuerpo: {} }, esperado: 415 });
  await comparar('POST /api/grupos/abc/imagen JSON sin token (el 415 gana al id no numérico)', { pedido: { metodo: 'POST', ruta: '/api/grupos/abc/imagen', cuerpo: {} }, esperado: 415 });

  // ---------- avatares ----------
  console.log('\n— colección de avatares');
  await comparar('GET /api/avatares (ana: registrada, nivel 5)', { pedido: con('ana', { ruta: '/api/avatares' }), esperado: 200 });
  await comparar('GET /api/avatares (beto: sin avatar activo)', { pedido: con('beto', { ruta: '/api/avatares' }), esperado: 200 });

  console.log('\n— invertir XP');
  const inv = gemelos('inv', escuela, curso, avatar);
  const colInv = { cs: darAvatar(inv.cs, avatar, { activo: true }), rs: darAvatar(inv.rs, avatar, { activo: true }) };
  const paresInv = { id: [{ ...colInv, como: '(colección)' }] };
  const invertir = (cuerpo, gemelo = inv, col = colInv) => (api) => ({ metodo: 'POST', ruta: `/api/avatares/${col[api]}/invertir`, cuerpo, cabeceras: token(gemelo[api]) });
  await comparar('GET /api/avatares (gemelos, nivel 1)', { pedido: (api) => ({ ruta: '/api/avatares', cabeceras: token(inv[api]) }), esperado: 200, ajustar: ajustarGemelos(paresInv) });
  await comparar('POST invertir 100 XP (sube al nivel 2)', { pedido: invertir({ xp: 100 }), esperado: 200, ajustar: ajustarGemelos(paresInv) });
  await comparar('POST invertir 50 XP con 20 en el banco', { pedido: invertir({ xp: 50 }), esperado: 400 });
  sql(`UPDATE "Estudiantes" SET "XpBanco" = 5000 WHERE "Id" IN (${inv.cs.id}, ${inv.rs.id});`);
  await comparar('POST invertir {"XP": "5000"} (completa el avatar; sobra XP)', { pedido: invertir({ XP: '5000' }), esperado: 200, ajustar: ajustarGemelos(paresInv) });
  await comparar('POST invertir en un avatar completo', { pedido: invertir({ xp: 1 }), esperado: 400 });
  verificarGemelos('invertir: los gemelos quedan igual en la base', inv, estadoAvatares);

  // Sin cambios en la base: el mismo alumno para las dos APIs, con 120 XP en el banco.
  const val = crearAlumno('avval', escuela, curso, avatar);
  const colVal = darAvatar(val, avatar, { activo: true });
  const invertirVal = (cuerpo, col = colVal) => () => ({ metodo: 'POST', ruta: `/api/avatares/${col}/invertir`, cuerpo, cabeceras: token(val) });
  for (const [nombre, cuerpo, conocida] of [
    ['sin xp', {}],
    ['xp 0', { xp: 0 }],
    ['xp negativa', { xp: -5 }],
    ['xp 1000001', { xp: 1_000_001 }],
    ['xp 500 (más que el banco)', { xp: 500 }],
    ['xp "500" (número como texto)', { xp: '500' }],
    ['"Xp" en PascalCase', { Xp: 500 }],
    ['xp "+500"', { xp: '+500' }],
    ['xp " 500" (texto con espacio)', { xp: ' 500' }, CUERPO_ILEGIBLE],
    ['xp "abc"', { xp: 'abc' }, CUERPO_ILEGIBLE],
    ['xp 1.5', { xp: 1.5 }, CUERPO_ILEGIBLE],
    ['xp null', { xp: null }, CUERPO_ILEGIBLE],
    ['JSON roto', '{ roto', CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST invertir: ${nombre}`, { pedido: invertirVal(cuerpo), esperado: 400, conocida });
  }
  await comparar('POST invertir sin Content-Type JSON', { pedido: () => ({ ...invertirVal('{"xp":1}')(), cabeceras: { ...token(val), 'content-type': 'text/plain' } }), esperado: 415 });
  await comparar('POST invertir en un avatar de otro alumno', { pedido: invertirVal({ xp: 1 }, colInv.cs), esperado: 404 });
  await comparar('POST invertir en la colección 0', { pedido: invertirVal({ xp: 1 }, 0), esperado: 404 });
  verificar('invertir: el alumno de las validaciones sigue igual', estadoAvatares(val) === `120;${avatar};${avatar},1,0,0`, estadoAvatares(val));

  console.log('\n— activar y desbloquear');
  const act = gemelos('act', escuela, curso, avatar);
  const colAct = { cs: darAvatar(act.cs, avatar, { activo: true }), rs: darAvatar(act.rs, avatar, { activo: true }) };
  const colAct2 = { cs: darAvatar(act.cs, girasol, { nivel: 3, xp: 40 }), rs: darAvatar(act.rs, girasol, { nivel: 3, xp: 40 }) };
  const paresAct = { id: [{ ...colAct, como: '(colección 1)' }, { ...colAct2, como: '(colección 2)' }] };
  await comparar('POST activar el segundo avatar', { pedido: (api) => ({ metodo: 'POST', ruta: `/api/avatares/${colAct2[api]}/activar`, cabeceras: token(act[api]) }), esperado: 204 });
  await comparar('GET /api/avatares después de activar', { pedido: (api) => ({ ruta: '/api/avatares', cabeceras: token(act[api]) }), esperado: 200, ajustar: ajustarGemelos(paresAct) });
  await comparar('POST activar un avatar de otro alumno', { pedido: { metodo: 'POST', ruta: `/api/avatares/${colInv.cs}/activar`, cabeceras: token(val) }, esperado: 404 });
  await comparar('POST activar con cuerpo JSON cualquiera', { pedido: { metodo: 'POST', ruta: `/api/avatares/${colVal}/activar`, cuerpo: '{ roto', cabeceras: token(val) }, esperado: 204 });
  verificarGemelos('activar: los gemelos quedan igual en la base', act, estadoAvatares);

  const des = gemelos('des', escuela, curso, avatar);
  const colDes = { cs: darAvatar(des.cs, avatar, { activo: true }), rs: darAvatar(des.rs, avatar, { activo: true }) };
  const desbloquear = (avatarId) => (api) => ({ metodo: 'POST', ruta: `/api/avatares/desbloquear/${avatarId}`, cabeceras: token(des[api]) });
  await comparar('POST desbloquear con XP insuficiente', { pedido: desbloquear(girasol), esperado: 400 });
  sql(`UPDATE "Estudiantes" SET "XpBanco" = 350 WHERE "Id" IN (${des.cs.id}, ${des.rs.id});`);
  await comparar('POST desbloquear el girasol', { pedido: desbloquear(girasol), esperado: 200 });
  await comparar('POST desbloquear el girasol otra vez (409)', { pedido: desbloquear(girasol), esperado: 409 });
  await comparar('POST desbloquear un avatar que ya tenía (409 antes que la XP)', { pedido: desbloquear(avatar), esperado: 409 });
  await comparar('POST desbloquear un avatar inactivo', { pedido: desbloquear(oculto), esperado: 404 });
  await comparar('POST desbloquear el avatar 0', { pedido: desbloquear(0), esperado: 404 });
  const colNueva = Object.fromEntries(['cs', 'rs'].map((api) => [api, Number(sql(`SELECT "Id" FROM "EstudianteAvatares" WHERE "EstudianteId" = ${des[api].id} AND "AvatarId" = ${girasol};`))]));
  await comparar('GET /api/avatares después de desbloquear', {
    pedido: (api) => ({ ruta: '/api/avatares', cabeceras: token(des[api]) }),
    esperado: 200,
    ajustar: ajustarGemelos({ id: [{ ...colDes, como: '(colección 1)' }, { ...colNueva, como: '(colección 2)' }] }),
  });
  verificarGemelos('desbloquear: los gemelos quedan igual en la base', des, estadoAvatares);

  // ---------- grupos ----------
  console.log('\n— crear y ver grupos');
  const creador = gemelos('gcreador', escuela, curso, avatar, { nombreCompleto: 'Creadora Prueba' });
  // Integrantes compartidos (los mismos en el grupo de cada API), con nombres para probar el orden.
  const m = {};
  for (const [clave, nombre] of [['mario', 'Mario Prueba'], ['beto', 'beto Prueba'], ['angel', 'Ángel Prueba'], ['ana', 'Ana Prueba'], ['angel2', 'angel Prueba'], ['igual1', 'Igual Nombre'], ['igual2', 'Igual Nombre'], ['sale', 'Sale Prueba'], ['echado', 'Echado Prueba'], ['rol', 'Rol Prueba']]) {
    m[clave] = crearAlumno(`g${clave}`, escuela, curso, avatar, { nombreCompleto: nombre });
  }
  const ajeno = crearAlumno('gajeno', escuela, curso, avatar, { nombreCompleto: 'Ajeno Prueba' });
  const deOtra = crearAlumno('gdeotra', otraEscuela, curso, avatar, { nombreCompleto: 'De Otra Escuela' });
  const inactivo = crearAlumno('ginactivo', escuela, curso, avatar, { nombreCompleto: 'Inactivo Prueba', activo: false });

  const pares = {
    id: [],
    creadorId: [{ cs: creador.cs.id, rs: creador.rs.id, como: '(creador)' }],
    estudianteId: [{ cs: creador.cs.id, rs: creador.rs.id, como: '(creador)' }],
    autorId: [{ cs: creador.cs.id, rs: creador.rs.id, como: '(creador)' }],
    username: [{ cs: creador.cs.username, rs: creador.rs.username, como: '(usuario del creador)' }],
  };
  const ajustarGrupo = ajustarGemelos(pares);
  const delCreador = (metodo, ruta, cuerpo) => (api) => ({ metodo, ruta: ruta(api), cuerpo, cabeceras: token(creador[api]) });
  const gid = {};
  const grupo = (resto = '') => (api) => `/api/grupos/${gid[api]}${resto}`;

  const { cs: alta, rs: altaRs } = await comparar('POST /api/grupos (nombre con espacios e imagen del catálogo)', {
    pedido: delCreador('POST', () => '/api/grupos', { nombre: `  ${MARCA} Club  `, imagen: 'catalogo:hoja' }),
    esperado: 200,
    ajustar: (a, b) => {
      if (a.id && b.id) pares.id.push({ cs: a.id, rs: b.id, como: '(grupo)' });
      return ajustarGrupo(a, b);
    },
  });
  [gid.cs, gid.rs] = [alta.json?.id, altaRs.json?.id];
  if (!gid.cs || !gid.rs) throw new Error('no se pudo crear el grupo de prueba');
  await comparar('POST /api/grupos con propiedades en PascalCase', {
    pedido: delCreador('POST', () => '/api/grupos', { Nombre: `${MARCA} Pascal`, Descripcion: '  Otra  ' }),
    esperado: 200,
    ajustar: (a, b) => {
      if (a.id && b.id) pares.id.push({ cs: a.id, rs: b.id, como: '(grupo 2)' });
      return ajustarGrupo(a, b);
    },
  });
  for (const [nombre, cuerpo, conocida] of [
    ['sin nombre', {}],
    ['nombre con espacios', { nombre: '   ' }],
    ['nombre de 1 letra', { nombre: 'a' }],
    ['nombre de 61 letras', { nombre: 'x'.repeat(61) }],
    ['descripción de 301 letras', { nombre: 'Club', descripcion: 'x'.repeat(301) }],
    ['nombre numérico', { nombre: 5 }, CUERPO_ILEGIBLE],
    ['JSON roto', '{ roto', CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST /api/grupos ${nombre}`, { pedido: { metodo: 'POST', ruta: '/api/grupos', cuerpo, cabeceras: token(ajeno) }, esperado: 400, conocida });
  }
  await comparar('POST /api/grupos con Content-Length de 30 MB + 1 (413)', {
    pedido: { metodo: 'POST', ruta: '/api/grupos', cuerpo: '{}', cabeceras: token(ajeno), crudo: true, largoDeclarado: 30_000_001 },
    esperado: 413,
    cabecerasConocidas: { 'x-content-type-options': SIN_CABECERAS_413, 'x-frame-options': SIN_CABECERAS_413, 'referrer-policy': SIN_CABECERAS_413 },
  });
  verificar('ningún grupo del alumno ajeno', sql(`SELECT count(*) FROM "Grupos" WHERE "CreadorId" = ${ajeno.id};`) === '0');

  await comparar('GET /api/grupos (creador, dos grupos)', { pedido: delCreador('GET', () => '/api/grupos'), esperado: 200, ajustar: ajustarGrupo });
  await comparar('GET /api/grupos/{id}', { pedido: delCreador('GET', grupo()), esperado: 200, ajustar: ajustarGrupo });
  await comparar('GET /api/grupos/{id} de quien no es integrante', { pedido: { ruta: `/api/grupos/${gid.cs}`, cabeceras: token(ajeno) }, esperado: 404 });
  await comparar('GET /api/grupos/0', { pedido: { ruta: '/api/grupos/0', cabeceras: token(ajeno) }, esperado: 404 });
  await comparar('GET /api/grupos (sin grupos)', { pedido: { ruta: '/api/grupos', cabeceras: token(ajeno) }, esperado: 200 });

  console.log('\n— integrantes');
  const agregar = (cuerpo, quien = null) => (api) => ({ metodo: 'POST', ruta: grupo('/miembros')(api), cuerpo, cabeceras: token(quien ?? creador[api]) });
  await comparar('POST miembros (usuario en mayúsculas y con espacios)', { pedido: agregar({ username: `  ${m.mario.username.toUpperCase()}  ` }), esperado: 200, ajustar: ajustarGrupo });
  for (const clave of ['beto', 'angel', 'ana', 'angel2', 'igual2', 'igual1', 'sale', 'echado', 'rol']) {
    await comparar(`POST miembros (${clave})`, { pedido: agregar({ Username: m[clave].username }), esperado: 200, ajustar: ajustarGrupo });
  }
  await comparar('POST miembros que ya es integrante (409)', { pedido: agregar({ username: m.beto.username }), esperado: 409 });
  for (const [nombre, cuerpo, conocida] of [
    ['usuario inexistente', { username: `${MARCA}_nadie` }],
    ['alumno de otra escuela', { username: deOtra.username }],
    ['alumno inactivo', { username: inactivo.username }],
    ['sin usuario', {}],
    ['usuario con espacios', { username: '  ' }],
    ['usuario numérico', { username: 5 }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST miembros: ${nombre}`, { pedido: agregar(cuerpo), esperado: 400, conocida });
  }
  await comparar('POST miembros de un miembro (403)', { pedido: agregar({ username: ajeno.username }, m.beto), esperado: 403 });
  await comparar('POST miembros de quien no es integrante (404)', { pedido: agregar({ username: ajeno.username }, ajeno), esperado: 404 });

  console.log('\n— roles');
  const rol = (id, cuerpo, quien = null) => (api) => ({ metodo: 'PUT', ruta: grupo(`/miembros/${id}/rol`)(api), cuerpo, cabeceras: token(quien ?? creador[api]) });
  const rolEnLaBase = (id) => sql(`SELECT string_agg("Rol", '|' ORDER BY "GrupoId") FROM "GrupoMiembros" WHERE "GrupoId" IN (${gid.cs}, ${gid.rs}) AND "EstudianteId" = ${id};`);
  await comparar('PUT rol "administrador" (minúsculas)', { pedido: rol(m.mario.id, { rol: 'administrador' }), esperado: 204 });
  verificar('rol guardado: Administrador en los dos grupos', rolEnLaBase(m.mario.id) === 'Administrador|Administrador', rolEnLaBase(m.mario.id));
  // Lo que cada API hace con otras formas de escribir el rol (siempre sobre el mismo integrante; se repone
  // como Miembro después de cada caso).
  for (const [nombre, cuerpo, conocida] of [
    ['"Rol": 1 (número)', { Rol: 1 }],
    ['rol "1" (número como texto)', { rol: '1' }],
    ['rol " Administrador " (con espacios)', { rol: ' Administrador ' }],
    ['rol "Administrador, Miembro"', { rol: 'Administrador, Miembro' }, ROL_INDEFINIDO],
    ['rol 5 (fuera del enum)', { rol: 5 }, ROL_INDEFINIDO],
    ['rol "5"', { rol: '5' }, ROL_INDEFINIDO],
    ['rol -1', { rol: -1 }, ROL_INDEFINIDO],
    ['rol "Jefe"', { rol: 'Jefe' }, CUERPO_ILEGIBLE],
    ['rol null', { rol: null }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`PUT rol ${nombre}`, { pedido: rol(m.rol.id, cuerpo), conocida });
    const guardado = rolEnLaBase(m.rol.id);
    const [a, b] = guardado.split('|');
    // En los roles indefinidos, sólo es la diferencia conocida si Rust dejó el rol como estaba.
    const rolConocido = conocida === ROL_INDEFINIDO && b === 'Miembro' ? ROL_INDEFINIDO : undefined;
    verificar(`PUT rol ${nombre}: queda igual en los dos grupos (${a})`, a === b, `C#=${a} Rust=${b}`, rolConocido);
    sql(`UPDATE "GrupoMiembros" SET "Rol" = 'Miembro' WHERE "GrupoId" IN (${gid.cs}, ${gid.rs}) AND "EstudianteId" = ${m.rol.id};`);
  }
  for (const [nombre, cuerpo] of [['"Creador"', { rol: 'Creador' }], ['0', { rol: 0 }], ['ausente', {}]]) {
    await comparar(`PUT rol ${nombre} (no se puede asignar)`, { pedido: rol(m.beto.id, cuerpo), esperado: 400 });
  }
  await comparar('PUT rol del creador por un administrador (400)', { pedido: (api) => rol(creador[api].id, { rol: 'Miembro' }, m.mario)(api), esperado: 400 });
  await comparar('PUT rol de quien no es integrante (404)', { pedido: rol(ajeno.id, { rol: 'Miembro' }), esperado: 404 });
  await comparar('PUT rol por un miembro (403)', { pedido: rol(m.ana.id, { rol: 'Administrador' }, m.beto), esperado: 403 });
  await comparar('GET /api/grupos/{id} (orden: rol y nombre)', { pedido: (api) => ({ ruta: grupo()(api), cabeceras: token(m.mario) }), esperado: 200, ajustar: ajustarGrupo });

  console.log('\n— editar y permisos');
  const editar = (cuerpo, quien) => (api) => ({ metodo: 'PUT', ruta: grupo()(api), cuerpo, cabeceras: token(quien ?? creador[api]) });
  const permisos = (cuerpo, quien) => (api) => ({ metodo: 'PUT', ruta: grupo('/permisos')(api), cuerpo, cabeceras: token(quien ?? creador[api]) });
  await comparar('PUT grupo por un miembro sin permiso (403)', { pedido: editar({ nombre: 'Otro' }, m.beto), esperado: 403 });
  await comparar('PUT permisos por un miembro (403)', { pedido: permisos({ miembrosPuedenEditar: true }, m.beto), esperado: 403 });
  await comparar('PUT permisos "true" como texto', { pedido: permisos({ miembrosPuedenEditar: 'true' }), esperado: 400, conocida: CUERPO_ILEGIBLE });
  await comparar('PUT permisos {"MiembrosPuedenEditar": true}', { pedido: permisos({ MiembrosPuedenEditar: true }), esperado: 204 });
  await comparar('PUT grupo por un miembro con permiso', {
    pedido: editar({ nombre: '   ', descripcion: '  Para reciclar  ', imagen: 'catalogo:sol' }, m.beto),
    esperado: 200,
    ajustar: ajustarGrupo,
  });
  await comparar('PUT grupo: nombre nuevo', { pedido: editar({ nombre: `  ${MARCA} Club nuevo ` }), esperado: 200, ajustar: ajustarGrupo });
  for (const [nombre, cuerpo] of [['nombre de 1 letra', { nombre: 'a' }], ['descripción de 301 letras', { descripcion: 'x'.repeat(301) }], ['nombre vacío', { nombre: '' }]]) {
    await comparar(`PUT grupo: ${nombre}`, { pedido: editar(cuerpo), esperado: 400 });
  }
  await comparar('PUT grupo: cuerpo vacío {}', { pedido: editar({}), esperado: 200, ajustar: ajustarGrupo });
  await comparar('PUT grupo de quien no es integrante (404)', { pedido: { metodo: 'PUT', ruta: `/api/grupos/${gid.cs}`, cuerpo: {}, cabeceras: token(ajeno) }, esperado: 404 });
  await comparar('PUT permisos de quien no es integrante (404)', { pedido: { metodo: 'PUT', ruta: `/api/grupos/${gid.cs}/permisos`, cuerpo: {}, cabeceras: token(ajeno) }, esperado: 404 });

  console.log('\n— imagen del grupo');
  const imagen = (cuerpo, quien, cabeceras = {}) => (api) => ({ metodo: 'POST', ruta: grupo('/imagen')(api), cuerpo, cabeceras: { ...cabeceras, ...token(quien ?? creador[api]) } });
  const archivo = (contenido, campo = 'imagen') => formulario([{ campo, archivo: 'grupo.jpg', contenido }]);
  const { cs: conImagen, rs: conImagenRs } = await comparar('POST imagen válida (miembro con permiso)', { pedido: imagen(archivo(jpeg(5_000)), m.beto), esperado: 200, ajustar: ajustarGrupo });
  for (const [api, r] of [['csharp', conImagen], ['rust', conImagenRs]]) {
    const url = r.json?.imagen ?? '';
    const ruta = join(CARPETA, api, 'uploads', 'grupos', url.split('/').pop() ?? '');
    verificar(`imagen guardada por ${api} en uploads/grupos`, IMAGEN_GRUPO.test(url) && existsSync(ruta) && readFileSync(ruta).equals(jpeg(5_000)), `imagen=${url}`);
  }
  await comparar('POST imagen sin el campo imagen', { pedido: imagen(archivo(jpeg(5_000), 'foto')), esperado: 400 });
  await comparar('POST imagen campo IMAGEN en mayúsculas', { pedido: imagen(archivo(jpeg(5_000), 'IMAGEN')), esperado: 200, ajustar: ajustarGrupo });
  await comparar('POST imagen que no es imagen', { pedido: imagen(archivo(Buffer.from('no es una imagen'))), esperado: 400 });
  await comparar('POST imagen vacía', { pedido: imagen(archivo(Buffer.alloc(0))), esperado: 400 });
  await comparar('POST imagen de 8 MB + 1 byte', { pedido: (api) => ({ ...imagen(archivo(jpeg(8 * 1024 * 1024 + 1)))(api), crudo: true }), esperado: 400 });
  await comparar('POST imagen como campo de texto', { pedido: imagen(formulario([{ campo: 'imagen', contenido: 'hola' }])), esperado: 400 });
  await comparar('POST imagen JSON (415)', { pedido: imagen({}), esperado: 415 });
  await comparar('POST imagen sin Content-Type', { pedido: imagen(Buffer.from('x')) });
  await comparar('POST imagen multipart sin boundary', { pedido: imagen(Buffer.from('x'), null, { 'content-type': 'multipart/form-data' }) });
  await comparar('POST imagen con Content-Length de 31 MB', { pedido: (api) => ({ ...imagen(archivo(jpeg(10)))(api), crudo: true, largoDeclarado: 31_000_000 }) });
  await comparar('POST imagen de quien no es integrante (404)', { pedido: { metodo: 'POST', ruta: `/api/grupos/${gid.cs}/imagen`, cuerpo: archivo(jpeg(5_000)), cabeceras: token(ajeno) }, esperado: 404 });
  await comparar('PUT permisos {} (vuelve a false)', { pedido: permisos({}), esperado: 204 });
  await comparar('POST imagen de un miembro sin permiso (403)', { pedido: imagen(archivo(jpeg(5_000)), m.beto), esperado: 403 });
  await comparar('PUT grupo por un miembro sin permiso otra vez (403)', { pedido: editar({}, m.beto), esperado: 403 });

  console.log('\n— mensajes');
  const enviar = (texto, quien) => (api) => ({ metodo: 'POST', ruta: grupo('/mensajes')(api), cuerpo: { texto }, cabeceras: token(quien ?? creador[api]) });
  const mensajeIds = [];
  for (const [texto, quien] of [[`  Hola ${MARCA}  `, null], [`Segundo ${MARCA}`, m.beto], [`Tercero ${MARCA}`, null]]) {
    await comparar(`POST mensaje "${texto.trim().split(' ')[0]}"`, {
      pedido: enviar(texto, quien),
      esperado: 200,
      ajustar: (a, b) => {
        if (a.id && b.id) {
          pares.id.push({ cs: a.id, rs: b.id, como: `(mensaje ${mensajeIds.length + 1})` });
          mensajeIds.push({ cs: a.id, rs: b.id });
        }
        return ajustarGrupo(a, b);
      },
    });
  }
  const leer = (query, quien = m.ana) => (api) => ({ ruta: grupo(`/mensajes${typeof query === 'function' ? query(api) : query}`)(api), cabeceras: token(quien) });
  await comparar('GET mensajes', { pedido: leer(''), esperado: 200, ajustar: ajustarGrupo });
  const primero = (api) => mensajeIds[0]?.[api];
  for (const [nombre, query] of [
    ['despuesDe=primero', (api) => `?despuesDe=${primero(api)}`],
    ['DESPUESDE=primero', (api) => `?DESPUESDE=${primero(api)}`],
    ['despuesDe=" primero "', (api) => `?despuesDe=%20${primero(api)}%20`],
    ['despuesDe=primero&despuesDe=abc', (api) => `?despuesDe=${primero(api)}&despuesDe=abc`],
    ['despuesDe=+primero', (api) => `?despuesDe=%2B${primero(api)}`],
    ['despuesDe vacío', '?despuesDe='],
    ['despuesDe=0', '?despuesDe=0'],
    ['despuesDe=-5', '?despuesDe=-5'],
    ['despuesDe=0x10', '?despuesDe=0x10'],
    ['despuesDe=%2310 (#10)', '?despuesDe=%2310'],
    ['despuesDe=9223372036854775807', '?despuesDe=9223372036854775807'],
    ['despuesDe=%20 (sólo espacios)', '?despuesDe=%20'],
  ]) {
    await comparar(`GET mensajes ?${nombre}`, { pedido: leer(query), esperado: 200, ajustar: ajustarGrupo });
  }
  for (const [nombre, query] of [
    ['despuesDe=abc', '?despuesDe=abc'],
    ['despuesDe=1.5', '?despuesDe=1.5'],
    ['despuesDe=1e3', '?despuesDe=1e3'],
    ['despuesDe=9223372036854775808', '?despuesDe=9223372036854775808'],
    ['despuesDe=abc&despuesDe=1', '?despuesDe=abc&despuesDe=1'],
  ]) {
    await comparar(`GET mensajes ?${nombre}`, { pedido: leer(query) });
  }
  await comparar('GET mensajes de quien no es integrante (404)', { pedido: { ruta: `/api/grupos/${gid.cs}/mensajes`, cabeceras: token(ajeno) }, esperado: 404 });
  await comparar('POST mensaje de quien no es integrante (404)', { pedido: { metodo: 'POST', ruta: `/api/grupos/${gid.cs}/mensajes`, cuerpo: { texto: `hola ${MARCA}` }, cabeceras: token(ajeno) }, esperado: 404 });
  for (const [nombre, cuerpo, conocida] of [
    ['vacío', { texto: '' }],
    ['con espacios', { texto: '   ' }],
    ['sin texto', {}],
    ['de 1001 letras', { texto: 'x'.repeat(1001) }],
    ['numérico', { texto: 5 }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST mensaje ${nombre}`, { pedido: { metodo: 'POST', ruta: `/api/grupos/${gid.cs}/mensajes`, cuerpo, cabeceras: token(m.ana) }, esperado: 400, conocida });
  }
  await comparar('GET /api/grupos (con el último mensaje)', { pedido: (api) => ({ ruta: '/api/grupos', cabeceras: token(creador[api]) }), esperado: 200, ajustar: ajustarGrupo });

  console.log('\n— salir y expulsar');
  const quitar = (id, quien) => (api) => ({ metodo: 'DELETE', ruta: grupo(`/miembros/${typeof id === 'function' ? id(api) : id}`)(api), cabeceras: token(quien ?? creador[api]) });
  await comparar('DELETE a otro integrante siendo miembro (403)', { pedido: quitar(m.echado.id, m.beto), esperado: 403 });
  await comparar('DELETE al creador (él mismo, 400)', { pedido: quitar((api) => creador[api].id), esperado: 400 });
  await comparar('DELETE al creador por un administrador (400)', { pedido: quitar((api) => creador[api].id, m.mario), esperado: 400 });
  await comparar('DELETE salir del grupo', { pedido: quitar(m.sale.id, m.sale), esperado: 204 });
  await comparar('DELETE salir otra vez (404)', { pedido: quitar(m.sale.id, m.sale), esperado: 404 });
  await comparar('DELETE expulsar siendo administrador', { pedido: quitar(m.echado.id, m.mario), esperado: 204 });
  await comparar('DELETE a quien no es integrante (404)', { pedido: quitar(ajeno.id), esperado: 404 });
  await comparar('GET /api/grupos/{id} al final', { pedido: (api) => ({ ruta: grupo()(api), cabeceras: token(creador[api]) }), esperado: 200, ajustar: ajustarGrupo });

  const estadoGrupo = (api) =>
    sql(`
      SELECT g."Nombre" || ';' || g."Descripcion" || ';' || CASE WHEN g."Imagen" ~ '^/uploads/grupos/[0-9a-f]{32}[.]jpg$' THEN '(subida)' ELSE coalesce(g."Imagen", '-') END
             || ';' || g."MiembrosPuedenEditar" || ';' ||
             (SELECT string_agg(CASE WHEN gm."EstudianteId" = g."CreadorId" THEN '(creador)' ELSE gm."EstudianteId"::text END || ':' || gm."Rol", ',' ORDER BY gm."EstudianteId")
              FROM "GrupoMiembros" gm WHERE gm."GrupoId" = g."Id") || ';' ||
             (SELECT string_agg(CASE WHEN x."AutorId" = g."CreadorId" THEN '(creador)' ELSE x."AutorId"::text END || ':' || x."Texto", ',' ORDER BY x."Id")
              FROM "Mensajes" x WHERE x."GrupoId" = g."Id")
      FROM "Grupos" g WHERE g."Id" = ${gid[api]};`);
  const [ga, gb] = [estadoGrupo('cs'), estadoGrupo('rs')];
  verificar('grupos: los dos quedan igual en la base (datos, integrantes, roles y mensajes)', ga === gb, `C#=${ga}\n      Rust=${gb}`);

  console.log('\n— alumno borrado (token vigente)');
  await comparar('GET /api/grupos de un alumno borrado', { pedido: con('caro', { ruta: '/api/grupos' }) });
  for (const [metodo, ruta, cuerpo] of [['GET', '/api/avatares'], ['POST', `/api/avatares/${colVal}/invertir`, { xp: 1 }], ['POST', `/api/avatares/${colVal}/activar`], ['POST', `/api/avatares/desbloquear/${girasol}`], ['POST', '/api/grupos', { nombre: 'Club' }]]) {
    await comparar(`${metodo} ${ruta.replace(/\d+/g, '{id}')} de un alumno borrado`, { pedido: con('caro', { metodo, ruta, cuerpo }), esperado: 500, conocida: CUERPO_INTERNO });
  }
}

// ---------- Etapa 5: panel de administración ----------

const HORA_SIN_ZONA = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,7})?$/; // DateTime "Unspecified" de .NET
const TURNO_INDEFINIDO =
  'turno o modalidad de recreo con un número que no es de la enumeración (5, 7, "-1"): ASP.NET responde 200 y guarda el número como texto en Recreos; Rust lo rechaza con 400 y no crea el recreo';
const CODIGOS_AL_AZAR = [
  [/^NFC-[0-9A-F]{24}$/, '(código NFC al azar)'],
  [/^RESI-TACHO-[0-9A-F]{24}$/, '(código QR al azar)'],
];

/** Las 26 rutas del panel (con id 0 donde va un número). */
const RUTAS_PANEL = [
  ['GET', '/api/admin/estadisticas'],
  ['GET', '/api/admin/escuelas'],
  ['POST', '/api/admin/escuelas'],
  ['GET', '/api/admin/escuelas/0'],
  ['PUT', '/api/admin/escuelas/0'],
  ['DELETE', '/api/admin/escuelas/0'],
  ['POST', '/api/admin/escuelas/0/cursos'],
  ['DELETE', '/api/admin/cursos/0'],
  ['POST', '/api/admin/escuelas/0/recreos'],
  ['PUT', '/api/admin/recreos/0'],
  ['DELETE', '/api/admin/recreos/0'],
  ['GET', '/api/admin/tachos'],
  ['POST', '/api/admin/tachos'],
  ['PUT', '/api/admin/tachos/0'],
  ['POST', '/api/admin/tachos/0/regenerar'],
  ['DELETE', '/api/admin/tachos/0'],
  ['GET', '/api/admin/estudiantes'],
  ['PUT', '/api/admin/estudiantes/0/activo'],
  ['PUT', '/api/admin/estudiantes/0/password'],
  ['GET', '/api/admin/entregas'],
  ['GET', '/api/admin/avatares'],
  ['POST', '/api/admin/avatares'],
  ['PUT', '/api/admin/avatares/0'],
  ['GET', '/api/admin/grupos'],
  ['DELETE', '/api/admin/grupos/0'],
  ['GET', '/api/admin/hora-servidor'],
];

let adminesFirmados = 0;
/** Un administrador distinto en cada pedido: el límite general (120 por minuto) cuenta por usuario. */
function tokenAdmin() {
  adminesFirmados += 1;
  return `Bearer ${firmarJwt(900_000 + adminesFirmados, `${MARCA}_admin`, 'Admin')}`;
}

/**
 * Como ajustarGemelos y además: los códigos al azar (NFC-…, RESI-TACHO-…) se comparan por su forma, y los
 * textos propios de cada gemelo (terminan en -cs y -rs) se comparan sin ese final.
 */
function ajustarPanel(pares = {}) {
  const gemelos = ajustarGemelos(pares);
  return (a, b) => {
    const andar = (x, y) => {
      if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return;
      for (const k of Object.keys(x)) {
        if (!(k in y)) continue;
        const [u, v] = [x[k], y[k]];
        if (typeof u !== 'string' || typeof v !== 'string') {
          andar(u, v);
          continue;
        }
        const azar = CODIGOS_AL_AZAR.find(([forma]) => forma.test(u) && forma.test(v));
        if (azar) x[k] = y[k] = azar[1];
        else if (u.endsWith('-cs') && v.endsWith('-rs') && u.slice(0, -3) === v.slice(0, -3)) x[k] = y[k] = `${u.slice(0, -3)}-(gemelo)`;
      }
    };
    andar(a, b);
    return gemelos(a, b);
  };
}

/** La hora del servidor cambia entre un pedido y otro: se comparan el formato y la cercanía. */
function ajustarHora(a, b) {
  const problemas = [];
  for (const [campo, forma, zona] of [['utc', FORMATO_UTC, ''], ['local', HORA_SIN_ZONA, 'Z']]) {
    for (const [quien, v] of [['C#', a[campo]], ['Rust', b[campo]]]) if (!forma.test(v)) problemas.push(`${campo} de ${quien} con otro formato: ${v}`);
    const segundos = Math.abs(new Date(a[campo] + zona) - new Date(b[campo] + zona)) / 1000;
    if (!(segundos < 10)) problemas.push(`${campo} difiere ${segundos} s`);
  }
  const desfase = (r) => Math.round((new Date(r.local + 'Z') - new Date(r.utc)) / 60_000);
  if (desfase(a) !== desfase(b)) problemas.push(`local - utc: C#=${desfase(a)} min Rust=${desfase(b)} min`);
  a.utc = b.utc = a.local = b.local = '(hora)';
  return problemas;
}

/** Un código de tacho para comparar gemelos: los al azar por su forma, los propios sin el -cs/-rs. */
const codigoTacho = (col) => `CASE WHEN ${col} ~ '^(NFC|RESI-TACHO)-[0-9A-F]{24}$' THEN '(al azar)' ELSE regexp_replace(${col}, '-(cs|rs)$', '') END`;

/** Estado de una escuela en la base (datos, cursos, recreos y tachos, sin ids), para comparar gemelas. */
function estadoEscuela(id) {
  return sql(`
    SELECT e."Nombre" || ';' || e."Direccion" || ';' || e."Activa" || ';' ||
           coalesce((SELECT string_agg(c."Nombre", ',' ORDER BY c."Id") FROM "Cursos" c WHERE c."EscuelaId" = e."Id"), '') || ';' ||
           coalesce((SELECT string_agg(concat_ws('|', r."Nombre", r."Turno", r."Modalidad", r."HoraInicio", r."HoraFin", r."DiasSemana", r."Activo"), ',' ORDER BY r."Id")
                     FROM "Recreos" r WHERE r."EscuelaId" = e."Id"), '') || ';' ||
           coalesce((SELECT string_agg(concat_ws('|', t."Ubicacion", ${codigoTacho('t."NfcToken"')}, ${codigoTacho('t."QrCodigo"')}, t."Activo"), ',' ORDER BY t."Id")
                     FROM "Tachos" t WHERE t."EscuelaId" = e."Id"), '')
    FROM "Escuelas" e WHERE e."Id" = ${id};`);
}

function estadoAvatar(id) {
  return sql(`SELECT concat_ws(';', "Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas"::text, "CostoDesbloqueo", "Activo") FROM "Avatares" WHERE "Id" = ${id};`);
}

async function etapa5(ids, alumnos) {
  const { escuela, curso, avatar } = ids;
  const allow = { allow: CON_HEAD };
  /** El pedido (objeto o función de la API) con un token de administrador nuevo. */
  const adm = (pedido) => (api) => {
    const p = typeof pedido === 'function' ? pedido(api) : pedido;
    return { ...p, cabeceras: { ...p.cabeceras, authorization: tokenAdmin() } };
  };
  const delAlumno = (pedido) => (api) => ({ ...pedido, cabeceras: { ...pedido.cabeceras, authorization: alumnos.ana[api] } });
  const sinBearer = (token) => token.replace(/^Bearer /, '');

  console.log('\n— /api/admin sin sesión o con otro rol');
  for (const [metodo, ruta] of RUTAS_PANEL) {
    const cuerpo = ['POST', 'PUT'].includes(metodo) ? {} : undefined;
    await comparar(`${metodo} ${ruta} sin token`, { pedido: { metodo, ruta, cuerpo }, esperado: 401 });
    await comparar(`${metodo} ${ruta} token de alumno`, { pedido: delAlumno({ metodo, ruta, cuerpo }), esperado: 403 });
    await comparar(`${metodo} ${ruta} alumno en la cookie (sin cabecera anti-CSRF)`, {
      pedido: (api) => ({ metodo, ruta, cuerpo, cabeceras: { cookie: `resi_admin=${sinBearer(alumnos.ana[api])}` } }),
      esperado: 403,
    });
  }

  console.log('\n— orden del ruteo frente a la autenticación (sin token)');
  for (const [metodo, ruta, esperado] of [
    ['GET', '/api/admin/escuelas/abc', 404],
    ['GET', '/api/admin/escuelas/1.5', 404],
    ['GET', '/api/admin/escuelas/99999999999', 404],
    ['GET', '/api/admin/escuelas/-1', 401],
    ['POST', '/api/admin/escuelas/1', 405],
    ['PATCH', '/api/admin/escuelas/1', 405],
    ['DELETE', '/api/admin/escuelas', 405],
    ['GET', '/api/admin/escuelas/abc/cursos', 405],
    ['POST', '/api/admin/escuelas/abc/cursos', 404],
    ['GET', '/api/admin/cursos/1', 405],
    ['DELETE', '/api/admin/cursos/abc', 404],
    ['GET', '/api/admin/escuelas/1/recreos', 405],
    ['GET', '/api/admin/recreos/1', 405],
    ['PUT', '/api/admin/recreos/x', 404],
    ['DELETE', '/api/admin/tachos', 405],
    ['GET', '/api/admin/tachos/1', 405],
    ['GET', '/api/admin/tachos/1/regenerar', 405],
    ['POST', '/api/admin/tachos/abc/regenerar', 404],
    ['POST', '/api/admin/estudiantes', 405],
    ['GET', '/api/admin/estudiantes/1/activo', 405],
    ['PUT', '/api/admin/estudiantes/abc/activo', 404],
    ['PUT', '/api/admin/estudiantes/1.0/password', 404],
    ['POST', '/api/admin/entregas', 405],
    ['DELETE', '/api/admin/avatares', 405],
    ['GET', '/api/admin/avatares/1', 405],
    ['PUT', '/api/admin/avatares/abc', 404],
    ['POST', '/api/admin/grupos', 405],
    ['GET', '/api/admin/grupos/1', 405],
    ['DELETE', '/api/admin/grupos/99999999999', 404],
    ['POST', '/api/admin/hora-servidor', 405],
    ['GET', '/api/admin', 404],
    ['GET', '/api/admin/no-existe', 404],
  ]) {
    await comparar(`${metodo} ${ruta} sin token`, { pedido: { metodo, ruta }, esperado, cabecerasConocidas: allow });
  }
  const textoPlano = { 'content-type': 'text/plain' };
  await comparar('POST /api/admin/escuelas text/plain sin token (401 antes que el 415)', { pedido: { metodo: 'POST', ruta: '/api/admin/escuelas', cuerpo: '{}', cabeceras: textoPlano }, esperado: 401 });
  await comparar('POST /api/admin/escuelas text/plain (415)', { pedido: adm({ metodo: 'POST', ruta: '/api/admin/escuelas', cuerpo: '{}', cabeceras: textoPlano }), esperado: 415 });
  await comparar('POST /api/admin/escuelas sin cuerpo ni Content-Type (415)', { pedido: adm({ metodo: 'POST', ruta: '/api/admin/escuelas' }), esperado: 415 });
  await comparar('PUT /api/admin/escuelas/0 text/plain (415 antes que el 404)', { pedido: adm({ metodo: 'PUT', ruta: '/api/admin/escuelas/0', cuerpo: '{}', cabeceras: textoPlano }), esperado: 415 });
  await comparar('PUT /api/admin/estudiantes/0/activo con un cuerpo cualquiera (no lee el cuerpo)', { pedido: adm({ metodo: 'PUT', ruta: '/api/admin/estudiantes/0/activo?valor=true', cuerpo: '{ roto', cabeceras: textoPlano }), esperado: 404 });

  console.log('\n— sesión del panel en la cookie y control anti-CSRF');
  const conCookie = (pedido, nombre = 'resi_admin', extra = {}) => () => ({ ...pedido, cabeceras: { cookie: `${nombre}=${sinBearer(tokenAdmin())}`, ...extra } });
  const avataresPanel = { ruta: '/api/admin/avatares' };
  await comparar('GET /api/admin/avatares con la cookie resi_admin', { pedido: conCookie(avataresPanel), esperado: 200 });
  await comparar('GET /api/admin/avatares con la cookie __Host-resi_admin (por http)', { pedido: conCookie(avataresPanel, '__Host-resi_admin'), esperado: 200 });
  await comparar('GET /api/admin/avatares con las dos cookies (gana __Host-, que es de alumno)', {
    pedido: (api) => ({ ...avataresPanel, cabeceras: { cookie: `resi_admin=${sinBearer(tokenAdmin())}; __Host-resi_admin=${sinBearer(alumnos.ana[api])}` } }),
    esperado: 403,
  });
  await comparar('GET /api/admin/avatares con una cookie de token falso', { pedido: { ...avataresPanel, cabeceras: { cookie: 'resi_admin=x.y.z' } }, esperado: 401 });
  await comparar('GET /api/admin/avatares con la cookie y "Authorization: Basic" (no se usa la cookie)', {
    pedido: () => ({ ...avataresPanel, cabeceras: { cookie: `resi_admin=${sinBearer(tokenAdmin())}`, authorization: 'Basic eDp5' } }),
    esperado: 401,
  });
  const borrarRecreo0 = { metodo: 'DELETE', ruta: '/api/admin/recreos/0' };
  await comparar('DELETE con la cookie sin cabecera anti-CSRF', { pedido: conCookie(borrarRecreo0), esperado: 403 });
  await comparar('DELETE con la cookie y X-ReSi-Csrf: 1', { pedido: conCookie(borrarRecreo0, 'resi_admin', { 'x-resi-csrf': '1' }), esperado: 404 });
  await comparar('DELETE con la cookie y X-ReSi-Csrf: 0', { pedido: conCookie(borrarRecreo0, 'resi_admin', { 'x-resi-csrf': '0' }), esperado: 403 });
  await comparar('DELETE con la cookie vacía (resi_admin=)', { pedido: { ...borrarRecreo0, cabeceras: { cookie: 'resi_admin=' } } });
  await comparar('DELETE con Bearer de admin y cookie de alumno, sin cabecera (vale el Bearer)', {
    pedido: (api) => ({ ...borrarRecreo0, cabeceras: { authorization: tokenAdmin(), cookie: `resi_admin=${sinBearer(alumnos.ana[api])}` } }),
    esperado: 404,
  });
  await comparar('DELETE con una cookie de otro nombre', { pedido: () => ({ ...borrarRecreo0, cabeceras: { cookie: `otra=${sinBearer(tokenAdmin())}` } }), esperado: 401 });
  await comparar('PUT /api/admin/estudiantes/0/activo con la cookie y la cabecera', { pedido: conCookie({ metodo: 'PUT', ruta: '/api/admin/estudiantes/0/activo?valor=true' }, 'resi_admin', { 'x-resi-csrf': '1' }), esperado: 404 });

  // ---------- datos para las listas ----------
  const panel = Number(sql(`INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn") VALUES ('${MARCA} Panel', 'Calle 5', TRUE, now()) RETURNING "Id";`));
  const cursoPanel = Number(sql(`
    INSERT INTO "Cursos" ("EscuelaId", "Nombre") SELECT ${panel}, c FROM unnest(ARRAY['b', 'B', 'á', 'a', 'Ñ', 'n', '10°', '2°', 'Z', 'é']) c;
    SELECT "Id" FROM "Cursos" WHERE "EscuelaId" = ${panel} AND "Nombre" = 'Z';`));
  sql(`
    INSERT INTO "Recreos" ("EscuelaId", "Nombre", "Turno", "Modalidad", "HoraInicio", "HoraFin", "DiasSemana", "Activo") VALUES
      (${panel}, 'Tarde 2', 'Tarde', 'Normal', '15:00', '15:10', ARRAY[1], TRUE),
      (${panel}, 'Mañana igual 1', 'Manana', 'Normal', '10:00', '10:10', ARRAY[1,2], TRUE),
      (${panel}, 'Mañana temprano', 'Manana', 'Taller', '08:00:30.25', '08:10', ARRAY[]::integer[], FALSE),
      (${panel}, 'Mañana igual 2', 'Manana', 'Normal', '10:00', '10:20', ARRAY[3], TRUE),
      (${panel}, 'Tarde 1', 'Tarde', 'Normal', '13:00', '13:10', ARRAY[0,6], TRUE);
    INSERT INTO "Tachos" ("EscuelaId", "Ubicacion", "NfcToken", "QrCodigo", "Activo") VALUES
      (${panel}, 'patio', 'P1${MARCA}', 'QR-P1-${MARCA}', TRUE),
      (${panel}, 'Patio', 'P2${MARCA}', 'QR-P2-${MARCA}', TRUE),
      (${panel}, 'Árbol', 'P3${MARCA}', 'QR-P3-${MARCA}', FALSE),
      (${panel}, 'aula', 'P4${MARCA}', 'QR-P4-${MARCA}', TRUE),
      (${panel}, 'Aula', 'P5${MARCA}', 'QR-P5-${MARCA}', TRUE);`);
  const [tachoPatio, tachoArbol] = sql(`SELECT string_agg("Id"::text, '|' ORDER BY "NfcToken") FROM "Tachos" WHERE "NfcToken" IN ('P2${MARCA}', 'P3${MARCA}');`).split('|').map(Number);
  const p = {};
  for (const [clave, nombre] of [['barra', 'Con\\Barra Prueba'], ['cien', 'Cien% Prueba'], ['guion', 'Guion_Bajo Prueba'], ['nandu', 'Ñandú Prueba'], ['nandu2', 'nandu prueba'], ['igual1', 'Mismo Nombre'], ['igual2', 'Mismo Nombre']]) {
    p[clave] = crearAlumno(`p${clave}`, panel, cursoPanel, avatar, { nombreCompleto: nombre });
  }
  sql(`
    INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "TachoId", "FechaHora", "Estado", "MaterialDetectado", "ConfianzaIA", "MotivoRechazo",
                            "FotoPath", "MetodoValidacion", "FechaCanje", "XpOtorgada") VALUES
      (${p.barra.id}, ${panel}, ${tachoPatio}, now() - interval '2 days', 'Canjeado', 'Vidrio', 0.1, NULL, '/uploads/entregas/a.jpg', 'NFC', now() - interval '2 days', 50),
      (${p.cien.id}, ${panel}, ${tachoPatio}, now() - interval '3 days', 'Canjeado', 'Vidrio', 1e-7, NULL, NULL, 'QR', now() - interval '3 days', 50),
      (${p.cien.id}, ${panel}, NULL, now() - interval '4 days', 'Canjeado', 'Cartón', 0.123456789012345678, NULL, NULL, NULL, now() - interval '4 days', 50),
      (${p.guion.id}, ${panel}, NULL, now() - interval '5 days', 'EnAnalisis', NULL, NULL, NULL, NULL, NULL, NULL, 0),
      (${p.guion.id}, ${panel}, ${tachoArbol}, now() - interval '6 days', 'Rechazado', 'Papel', 2.5, 'No se ve', NULL, NULL, NULL, 0);
    -- 60 entregas más, de a dos con la misma fecha: empates en el orden y en el corte de cada página
    INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "FechaHora", "Estado", "MotivoRechazo", "XpOtorgada")
    SELECT ${p.nandu.id}, ${panel}, date_trunc('second', now()) - (g / 2) * interval '1 hour', 'Rechazado', 'empate ' || g, 0 FROM generate_series(1, 60) g;
    INSERT INTO "Grupos" ("EscuelaId", "Nombre", "Descripcion", "Imagen", "CreadorId", "MiembrosPuedenEditar", "CreadoEn") VALUES
      (${panel}, '${MARCA} Panel club', 'Con mensajes', '/uploads/grupos/x.jpg', ${p.barra.id}, FALSE, date_trunc('second', now()) - interval '1 hour'),
      (0, '${MARCA} Huérfano', '', NULL, ${p.barra.id}, TRUE, date_trunc('second', now()) - interval '1 hour');
    INSERT INTO "GrupoMiembros" ("GrupoId", "EstudianteId", "Rol", "UnidoEn")
    SELECT g."Id", s, CASE WHEN s = ${p.barra.id} THEN 'Creador' ELSE 'Miembro' END, now() FROM "Grupos" g, unnest(ARRAY[${p.barra.id}, ${p.cien.id}]) s
    WHERE g."Nombre" = '${MARCA} Panel club';
    INSERT INTO "Mensajes" ("GrupoId", "AutorId", "Texto", "EnviadoEn")
    SELECT g."Id", ${p.barra.id}, 'hola ' || n || ' ${MARCA}', now() FROM "Grupos" g, generate_series(1, 3) n WHERE g."Nombre" = '${MARCA} Panel club';`);

  console.log('\n— estadísticas y listas');
  const nombreRuta = (ruta) => ruta.replace(new RegExp(`\\b${panel}\\b`, 'g'), '{panel}').replace(new RegExp(`\\b${escuela}\\b`, 'g'), '{escuela}');
  const leer = (ruta, opciones = {}) => comparar(`GET ${nombreRuta(ruta)}`, { pedido: adm({ ruta }), esperado: 200, ...opciones });
  await leer('/api/admin/estadisticas');
  await leer('/api/admin/escuelas');
  await leer(`/api/admin/escuelas/${panel}`);
  await leer(`/api/admin/escuelas/${escuela}`);
  await leer('/api/admin/escuelas/0', { esperado: 404 });
  await leer('/api/admin/escuelas/-1', { esperado: 404 });
  for (const query of ['', `?escuelaId=${panel}`, '?escuelaId=', '?escuelaId=%20', `?escuelaId=0x${panel.toString(16)}`, `?escuelaId=%20${panel}%20`, '?escuelaId=0', `?EscuelaId=${panel}`, `?escuelaId=${panel}&escuelaId=abc`]) {
    await leer(`/api/admin/tachos${query}`);
  }
  for (const query of ['?escuelaId=abc', '?escuelaId=1.5', '?escuelaId=99999999999', `?escuelaId=abc&escuelaId=${panel}`]) {
    await leer(`/api/admin/tachos${query}`, { esperado: 400 });
  }
  for (const query of [
    '',
    `?escuelaId=${panel}`,
    '?buscar=prueba',
    '?buscar=PRUEBA',
    '?buscar=%5C',
    '?buscar=%25',
    '?buscar=_',
    '?buscar=%C3%B1and%C3%BA',
    `?buscar=%20%20${MARCA}_pi%20`,
    '?buscar=%20',
    '?buscar=',
    `?escuelaId=${panel}&buscar=mismo`,
    '?buscar=mismo&buscar=prueba',
    '?buscar=nadie-se-llama-asi',
  ]) {
    await leer(`/api/admin/estudiantes${query}`);
  }
  await leer('/api/admin/estudiantes?escuelaId=x&buscar=y', { esperado: 400 });
  for (const query of [
    '',
    '?pagina=2',
    '?pagina=3',
    '?pagina=0',
    '?pagina=-3',
    '?pagina=999',
    '?pagina=%2B2',
    '?pagina=0x2',
    '?pagina=2&pagina=abc',
    `?escuelaId=${panel}`,
    `?escuelaId=${panel}&pagina=2`,
    '?estado=Canjeado',
    '?estado=canjeado',
    '?estado=2',
    '?estado=EnAnalisis',
    '?estado=',
    `?estado=Rechazado&escuelaId=${panel}&pagina=2`,
  ]) {
    await leer(`/api/admin/entregas${query}`);
  }
  for (const query of ['?pagina=', '?pagina=%20', '?pagina=abc', '?pagina=1.5', '?pagina=abc&pagina=2', '?pagina=99999999999', '?estado=x', '?estado=7', '?escuelaId=a&estado=x&pagina=b']) {
    await leer(`/api/admin/entregas${query}`, { esperado: 400 });
  }
  await leer('/api/admin/entregas?pagina=2147483647', { esperado: 500, conocida: CUERPO_INTERNO });
  await leer('/api/admin/avatares');
  await leer('/api/admin/grupos');
  await leer('/api/admin/hora-servidor', { ajustar: ajustarHora });

  // ---------- escuelas ----------
  const pares = { id: [], escuelaId: [] };
  const ajustar = ajustarPanel(pares);
  /** ajustar que guarda en `destino` el id que devolvió cada API (y lo suma a los pares). */
  const guardarId = (destino, como) => (a, b) => {
    if (typeof a.id === 'number' && typeof b.id === 'number') {
      Object.assign(destino, { cs: a.id, rs: b.id });
      pares.id.push({ cs: a.id, rs: b.id, como });
    }
    return ajustar(a, b);
  };
  const gemelas = (nombre, a, b) => verificar(nombre, a === b, `C#=${a}\n      Rust=${b}`);

  console.log('\n— escuelas');
  const crearEscuela = (cuerpo) => adm({ metodo: 'POST', ruta: '/api/admin/escuelas', cuerpo });
  for (const [nombre, cuerpo, conocida] of [
    ['{}', {}],
    ['nombre vacío y sin dirección', { nombre: '' }],
    ['nombre con espacios y dirección null', { nombre: '   ', direccion: null }],
    ['nombre de 201 y dirección de 301', { nombre: 'x'.repeat(201), direccion: 'y'.repeat(301) }],
    ['sin dirección', { nombre: `${MARCA} Sin dirección` }],
    ['en PascalCase con dirección de 301', { Nombre: `${MARCA} X`, Direccion: 'y'.repeat(301) }],
    ['nombre numérico', { nombre: 5, direccion: '' }, CUERPO_ILEGIBLE],
    ['activa null', { nombre: `${MARCA} X`, direccion: '', activa: null }, CUERPO_ILEGIBLE],
    ['activa "true" (texto)', { nombre: `${MARCA} X`, direccion: '', activa: 'true' }, CUERPO_ILEGIBLE],
    ['JSON roto', '{ roto', CUERPO_ILEGIBLE],
    ['cuerpo vacío', '', CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST /api/admin/escuelas ${nombre}`, { pedido: crearEscuela(cuerpo), esperado: 400, conocida });
  }
  const esc = {};
  const escVacia = {};
  await comparar('POST /api/admin/escuelas (con espacios, inactiva)', {
    pedido: crearEscuela({ nombre: `  ${MARCA} Gemela  `, direccion: '  Calle 7  ', activa: false }),
    esperado: 200,
    ajustar: guardarId(esc, '(escuela gemela)'),
  });
  await comparar('POST /api/admin/escuelas (dirección vacía, activa por defecto)', {
    pedido: crearEscuela({ nombre: `${MARCA} Vacía`, direccion: '' }),
    esperado: 200,
    ajustar: guardarId(escVacia, '(escuela vacía)'),
  });
  pares.escuelaId.push({ ...esc, como: '(escuela gemela)' });
  const creadas = sql(`SELECT bool_and(abs(extract(epoch FROM now() - "CreadaEn")) < 60) FROM "Escuelas" WHERE "Id" IN (${esc.cs}, ${esc.rs}, ${escVacia.cs}, ${escVacia.rs});`);
  verificar('escuelas: CreadaEn es la hora del alta en las dos', creadas === 't', creadas);
  gemelas('escuelas: las creadas quedan iguales en la base', estadoEscuela(esc.cs), estadoEscuela(esc.rs));
  gemelas('escuelas: las creadas sin dirección quedan iguales en la base', estadoEscuela(escVacia.cs), estadoEscuela(escVacia.rs));

  const editarEscuela = (cuerpo, destino = esc) => adm((api) => ({ metodo: 'PUT', ruta: `/api/admin/escuelas/${destino[api] ?? destino}`, cuerpo }));
  await comparar('PUT /api/admin/escuelas/{id} (activa, dirección con espacios)', { pedido: editarEscuela({ nombre: ` ${MARCA} Gemela editada `, direccion: '   ', activa: true }), esperado: 204 });
  await comparar('PUT /api/admin/escuelas/{id} nombre vacío', { pedido: editarEscuela({ nombre: '', direccion: '' }), esperado: 400 });
  await comparar('PUT /api/admin/escuelas/0', { pedido: editarEscuela({ nombre: `${MARCA} X`, direccion: '' }, 0), esperado: 404 });
  await comparar('PUT /api/admin/escuelas/0 {} (la validación antes que el 404)', { pedido: editarEscuela({}, 0), esperado: 400 });
  gemelas('escuelas: las editadas quedan iguales en la base', estadoEscuela(esc.cs), estadoEscuela(esc.rs));

  console.log('\n— cursos');
  const cursoA = {};
  const crearCurso = (cuerpo, destino = esc) => adm((api) => ({ metodo: 'POST', ruta: `/api/admin/escuelas/${destino[api] ?? destino}/cursos`, cuerpo }));
  await comparar('POST cursos " 3° 1° "', { pedido: crearCurso({ nombre: ' 3° 1° ' }), esperado: 200, ajustar: guardarId({}, '(curso 3° 1°)') });
  await comparar('POST cursos "3° 1°" otra vez (409)', { pedido: crearCurso({ nombre: '3° 1°' }), esperado: 409 });
  await comparar('POST cursos "a"', { pedido: crearCurso({ nombre: 'a' }), esperado: 200, ajustar: guardarId(cursoA, '(curso a)') });
  await comparar('POST cursos "A" (distingue mayúsculas)', { pedido: crearCurso({ Nombre: 'A' }), esperado: 200, ajustar: guardarId({}, '(curso A)') });
  for (const [nombre, cuerpo, conocida] of [
    ['vacío', { nombre: '' }],
    ['sin nombre', {}],
    ['de 21 letras', { nombre: 'x'.repeat(21) }],
    ['de 20 letras con espacios alrededor', { nombre: ` ${'x'.repeat(20)} ` }],
    ['numérico', { nombre: 3 }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST cursos ${nombre}`, { pedido: crearCurso(cuerpo), esperado: 400, conocida });
  }
  await comparar('POST cursos en la escuela 0', { pedido: crearCurso({ nombre: 'b' }, 0), esperado: 404 });
  await comparar('POST cursos en la escuela 0 sin nombre (la validación antes que el 404)', { pedido: crearCurso({}, 0), esperado: 400 });
  await comparar('DELETE /api/admin/cursos/{id} con alumnos', { pedido: adm({ metodo: 'DELETE', ruta: `/api/admin/cursos/${curso}` }), esperado: 400 });
  await comparar('DELETE /api/admin/cursos/{id}', { pedido: adm((api) => ({ metodo: 'DELETE', ruta: `/api/admin/cursos/${cursoA[api]}` })), esperado: 204 });
  await comparar('DELETE /api/admin/cursos/{id} otra vez', { pedido: adm((api) => ({ metodo: 'DELETE', ruta: `/api/admin/cursos/${cursoA[api]}` })), esperado: 404 });
  await comparar('DELETE /api/admin/cursos/0', { pedido: adm({ metodo: 'DELETE', ruta: '/api/admin/cursos/0' }), esperado: 404 });
  gemelas('cursos: las gemelas quedan iguales en la base', estadoEscuela(esc.cs), estadoEscuela(esc.rs));

  console.log('\n— recreos');
  const crearRecreo = (cuerpo, destino = esc) => adm((api) => ({ metodo: 'POST', ruta: `/api/admin/escuelas/${destino[api] ?? destino}/recreos`, cuerpo }));
  const recreoLargo = {};
  for (const [nombre, cuerpo, destino] of [
    ['completo (días repetidos y fuera de rango)', { nombre: ' Largo ', turno: 'Tarde', modalidad: 'Taller', horaInicio: '10:00', horaFin: '10:20:30.5', diasSemana: [5, 5, 1, 7, -1, 3], activo: false }, recreoLargo],
    ['con lo mínimo (valores por defecto)', { nombre: 'Por defecto', horaFin: '0:01' }],
    ['sin días (lunes a viernes)', { nombre: 'Días vacíos', horaInicio: '08:00', horaFin: '08:15', diasSemana: [] }],
    ['con días null', { nombre: 'Días null', horaInicio: '08:00', horaFin: '08:15', diasSemana: null }],
    ['sólo con días fuera de rango (queda sin días)', { nombre: 'Días raros', horaInicio: '08:00', horaFin: '08:15', diasSemana: [7, 9] }],
    ['días como texto', { nombre: 'Días texto', horaInicio: '08:00', horaFin: '08:15', diasSemana: ['1', '2'] }],
    ['turno 1, modalidad "taller" y horas cortas', { nombre: 'Formatos', turno: 1, modalidad: 'taller', horaInicio: '9:5', horaFin: '9:6:7' }],
    ['turno "Manana, Tarde" (0 | 1 = Tarde)', { nombre: 'Combinado', turno: 'Manana, Tarde', horaInicio: '07:05:00.1234567', horaFin: '23:59:59.9999999' }],
    ['en PascalCase', { Nombre: 'Pascal', Turno: 'Manana', HoraInicio: '11:00', HoraFin: '11:30', DiasSemana: [0] }],
  ]) {
    await comparar(`POST recreos ${nombre}`, { pedido: crearRecreo(cuerpo), esperado: 200, ajustar: guardarId(destino ?? {}, `(recreo ${nombre})`) });
  }
  for (const [nombre, cuerpo, conocida] of [
    ['con la misma hora de inicio y fin', { nombre: 'Igual', horaInicio: '10:00', horaFin: '10:00' }],
    ['que termina antes de empezar', { nombre: 'Antes', horaInicio: '10:00', horaFin: '09:59:59.9999999' }],
    ['sin nada (00:00 a 00:00)', { nombre: 'Nada' }],
    ['sin nombre', { horaInicio: '10:00', horaFin: '11:00' }],
    ['nombre con espacios', { nombre: '  ', horaInicio: '10:00', horaFin: '11:00' }],
    ['hora 24:00', { nombre: 'x', horaInicio: '10:00', horaFin: '24:00' }, CUERPO_ILEGIBLE],
    ['hora con espacio al final', { nombre: 'x', horaInicio: '10:00 ', horaFin: '11:00' }, CUERPO_ILEGIBLE],
    ['hora con días (1.10:00)', { nombre: 'x', horaInicio: '1.10:00', horaFin: '11:00' }, CUERPO_ILEGIBLE],
    ['hora numérica', { nombre: 'x', horaInicio: 600, horaFin: '11:00' }, CUERPO_ILEGIBLE],
    ['hora null', { nombre: 'x', horaInicio: null, horaFin: '11:00' }, CUERPO_ILEGIBLE],
    ['hora con 8 decimales', { nombre: 'x', horaInicio: '10:00:00.12345678', horaFin: '11:00' }, CUERPO_ILEGIBLE],
    ['turno "Noche"', { nombre: 'x', turno: 'Noche', horaInicio: '10:00', horaFin: '11:00' }, CUERPO_ILEGIBLE],
    ['días como número suelto', { nombre: 'x', horaInicio: '10:00', horaFin: '11:00', diasSemana: 1 }, CUERPO_ILEGIBLE],
    ['activo null', { nombre: 'x', horaInicio: '10:00', horaFin: '11:00', activo: null }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST recreos ${nombre}`, { pedido: crearRecreo(cuerpo), esperado: 400, conocida });
  }
  await comparar('POST recreos en la escuela 0', { pedido: crearRecreo({ nombre: 'x', horaInicio: '10:00', horaFin: '11:00' }, 0), esperado: 404 });
  await comparar('POST recreos en la escuela 0 con horas al revés (el 404 antes)', { pedido: crearRecreo({ nombre: 'x', horaInicio: '11:00', horaFin: '10:00' }, 0), esperado: 404 });
  await comparar('POST recreos en la escuela 0 sin nombre (la validación antes)', { pedido: crearRecreo({ horaInicio: '10:00', horaFin: '11:00' }, 0), esperado: 400 });
  gemelas('recreos: las gemelas quedan iguales en la base', estadoEscuela(esc.cs), estadoEscuela(esc.rs));

  const editarRecreo = (cuerpo, destino = recreoLargo) => adm((api) => ({ metodo: 'PUT', ruta: `/api/admin/recreos/${destino[api] ?? destino}`, cuerpo }));
  await comparar('PUT /api/admin/recreos/{id}', { pedido: editarRecreo({ nombre: ' Editado ', turno: 'Manana', modalidad: 'Normal', horaInicio: '12:00', horaFin: '12:30', diasSemana: [6, 0] }), esperado: 204 });
  await comparar('PUT /api/admin/recreos/{id} con horas al revés', { pedido: editarRecreo({ nombre: 'x', horaInicio: '12:00', horaFin: '11:00' }), esperado: 400 });
  await comparar('PUT /api/admin/recreos/{id} sin nombre', { pedido: editarRecreo({ horaInicio: '12:00', horaFin: '13:00' }), esperado: 400 });
  await comparar('PUT /api/admin/recreos/0', { pedido: editarRecreo({ nombre: 'x', horaInicio: '12:00', horaFin: '13:00' }, 0), esperado: 404 });
  await comparar('PUT /api/admin/recreos/0 con horas al revés (el 404 antes)', { pedido: editarRecreo({ nombre: 'x', horaInicio: '12:00', horaFin: '11:00' }, 0), esperado: 404 });
  const recreoPorBorrar = pares.id.find((x) => x.como === '(recreo con lo mínimo (valores por defecto))');
  await comparar('DELETE /api/admin/recreos/{id}', { pedido: adm((api) => ({ metodo: 'DELETE', ruta: `/api/admin/recreos/${recreoPorBorrar[api]}` })), esperado: 204 });
  await comparar('DELETE /api/admin/recreos/{id} otra vez', { pedido: adm((api) => ({ metodo: 'DELETE', ruta: `/api/admin/recreos/${recreoPorBorrar[api]}` })), esperado: 404 });
  gemelas('recreos: las gemelas quedan iguales después de editar y borrar', estadoEscuela(esc.cs), estadoEscuela(esc.rs));

  // Números que no son de la enumeración: en una escuela aparte, que se borra enseguida.
  const rara = Number(sql(`INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn") VALUES ('${MARCA} Turno raro', '', TRUE, now()) RETURNING "Id";`));
  for (const [nombre, cuerpo] of [
    ['turno 5', { nombre: 'Raro', turno: 5, horaInicio: '08:00', horaFin: '08:10' }],
    ['modalidad 7', { nombre: 'Raro', modalidad: 7, horaInicio: '08:00', horaFin: '08:10' }],
    ['turno "-1" (texto)', { nombre: 'Raro', turno: '-1', horaInicio: '08:00', horaFin: '08:10' }],
  ]) {
    await comparar(`POST recreos con ${nombre}`, { pedido: crearRecreo(cuerpo, rara), conocida: TURNO_INDEFINIDO });
  }
  const raros = sql(`SELECT string_agg("Turno" || '/' || "Modalidad", ', ' ORDER BY "Id") FROM "Recreos" WHERE "EscuelaId" = ${rara};`);
  console.log(`      (recreos guardados en la escuela aparte: ${raros || 'ninguno'})`);
  sql(`DELETE FROM "Escuelas" WHERE "Id" = ${rara};`);

  console.log('\n— tachos');
  const crearTacho = (cuerpo) => adm((api) => ({ metodo: 'POST', ruta: '/api/admin/tachos', cuerpo: typeof cuerpo === 'function' ? cuerpo(api) : cuerpo }));
  const tachoAzar = {};
  const tachoPropio = {};
  const tachoTexto = {};
  await comparar('POST /api/admin/tachos (códigos al azar)', { pedido: crearTacho((api) => ({ escuelaId: esc[api], ubicacion: ' Patio ' })), esperado: 200, ajustar: guardarId(tachoAzar, '(tacho al azar)') });
  await comparar('POST /api/admin/tachos (códigos propios con espacios, inactivo)', {
    pedido: crearTacho((api) => ({ escuelaId: esc[api], ubicacion: 'Con códigos', nfcToken: ` NFC-${MARCA}-${api} `, qrCodigo: ` QR-${MARCA}-${api} `, activo: false })),
    esperado: 200,
    ajustar: guardarId(tachoPropio, '(tacho propio)'),
  });
  await comparar('POST /api/admin/tachos (códigos en blanco y escuelaId como texto)', {
    pedido: crearTacho((api) => ({ escuelaId: String(esc[api]), ubicacion: 'Espacios', nfcToken: '   ', qrCodigo: '' })),
    esperado: 200,
    ajustar: guardarId(tachoTexto, '(tacho texto)'),
  });
  await comparar('POST /api/admin/tachos con un token NFC repetido (409)', { pedido: crearTacho((api) => ({ escuelaId: esc[api], ubicacion: 'x', nfcToken: `NFC-${MARCA}-${api}` })), esperado: 409 });
  await comparar('POST /api/admin/tachos con un QR repetido (409)', { pedido: crearTacho((api) => ({ escuelaId: esc[api], ubicacion: 'x', qrCodigo: `QR-${MARCA}-${api}` })), esperado: 409 });
  for (const [nombre, cuerpo, conocida] of [
    ['en la escuela 0', { escuelaId: 0, ubicacion: 'x' }],
    ['sin escuela', { ubicacion: 'x' }],
    ['sin ubicación', { escuelaId: escuela }],
    ['con la ubicación en blanco y sin escuela (la validación antes)', { ubicacion: '  ' }],
    ['{}', {}],
    ['escuelaId "abc"', { escuelaId: 'abc', ubicacion: 'x' }, CUERPO_ILEGIBLE],
    ['activo null', { escuelaId: escuela, ubicacion: 'x', activo: null }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST /api/admin/tachos ${nombre}`, { pedido: crearTacho(cuerpo), esperado: 400, conocida });
  }
  const editarTacho = (cuerpo, destino = tachoAzar) => adm((api) => ({ metodo: 'PUT', ruta: `/api/admin/tachos/${destino[api] ?? destino}`, cuerpo: typeof cuerpo === 'function' ? cuerpo(api) : cuerpo }));
  await comparar('PUT /api/admin/tachos/{id} (sin códigos: quedan los de antes)', { pedido: editarTacho((api) => ({ escuelaId: esc[api], ubicacion: ' Pasillo ', activo: false })), esperado: 204 });
  await comparar('PUT /api/admin/tachos/{id} (NFC nuevo, QR en blanco)', { pedido: editarTacho((api) => ({ escuelaId: esc[api], ubicacion: 'Pasillo', nfcToken: ` NFC2-${MARCA}-${api}`, qrCodigo: '  ' })), esperado: 204 });
  await comparar('PUT /api/admin/tachos/{id} con el QR de otro tacho (409)', { pedido: editarTacho((api) => ({ escuelaId: esc[api], ubicacion: 'Pasillo', qrCodigo: `QR-${MARCA}-${api}` })), esperado: 409 });
  await comparar('PUT /api/admin/tachos/{id} a la escuela 0 (409 por la clave foránea)', { pedido: editarTacho({ escuelaId: 0, ubicacion: 'x' }), esperado: 409 });
  await comparar('PUT /api/admin/tachos/0', { pedido: editarTacho({ escuelaId: escuela, ubicacion: 'x' }, 0), esperado: 404 });
  await comparar('PUT /api/admin/tachos/0 {} (la validación antes que el 404)', { pedido: editarTacho({}, 0), esperado: 400 });
  await comparar('POST /api/admin/tachos/{id}/regenerar', { pedido: adm((api) => ({ metodo: 'POST', ruta: `/api/admin/tachos/${tachoPropio[api]}/regenerar` })), esperado: 200, ajustar });
  await comparar('POST /api/admin/tachos/0/regenerar', { pedido: adm({ metodo: 'POST', ruta: '/api/admin/tachos/0/regenerar' }), esperado: 404 });
  gemelas('tachos: las gemelas quedan iguales en la base', estadoEscuela(esc.cs), estadoEscuela(esc.rs));
  // Las dos APIs leen la misma escuela: los empates (recreos del mismo turno y hora) salen en el orden
  // físico de la tabla, que no es igual en las dos gemelas (lo igual en la base ya se verificó arriba).
  const leerGemelas = async (detalle) => {
    for (const api of ['cs', 'rs']) {
      await comparar(`GET /api/admin/tachos?escuelaId={gemela de ${api}}${detalle}`, { pedido: adm({ ruta: `/api/admin/tachos?escuelaId=${esc[api]}` }), esperado: 200 });
      await comparar(`GET /api/admin/escuelas/{gemela de ${api}}${detalle}`, { pedido: adm({ ruta: `/api/admin/escuelas/${esc[api]}` }), esperado: 200 });
    }
  };
  await leerGemelas('');

  // Un tacho con entregas se da de baja; uno sin entregas se borra.
  const conCanje = crearAlumno('pcanje', escuela, curso, avatar);
  sql(`
    INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "TachoId", "FechaHora", "Estado", "XpOtorgada")
    VALUES (${conCanje.id}, ${esc.cs}, ${tachoPropio.cs}, now(), 'Canjeado', 50), (${conCanje.id}, ${esc.rs}, ${tachoPropio.rs}, now(), 'Canjeado', 50);`);
  const borrarTacho = (destino) => adm((api) => ({ metodo: 'DELETE', ruta: `/api/admin/tachos/${destino[api] ?? destino}` }));
  await comparar('DELETE /api/admin/tachos/{id} con entregas (queda inactivo)', { pedido: borrarTacho(tachoPropio), esperado: 204 });
  await comparar('DELETE /api/admin/tachos/{id} sin entregas', { pedido: borrarTacho(tachoTexto), esperado: 204 });
  await comparar('DELETE /api/admin/tachos/{id} otra vez', { pedido: borrarTacho(tachoTexto), esperado: 404 });
  await comparar('DELETE /api/admin/tachos/0', { pedido: borrarTacho(0), esperado: 404 });
  gemelas('tachos: las gemelas quedan iguales después de borrar', estadoEscuela(esc.cs), estadoEscuela(esc.rs));
  await leerGemelas(' (con canjes y un tacho borrado)');

  console.log('\n— borrar escuelas');
  const borrarEscuela = (destino) => adm((api) => ({ metodo: 'DELETE', ruta: `/api/admin/escuelas/${destino[api] ?? destino}` }));
  await comparar('DELETE /api/admin/escuelas/{id} con alumnos', { pedido: borrarEscuela(escuela), esperado: 400 });
  await comparar('DELETE /api/admin/escuelas/{id} con un tacho con entregas (la base lo impide)', { pedido: borrarEscuela(esc), esperado: 500, conocida: CUERPO_INTERNO });
  await comparar('DELETE /api/admin/escuelas/{id}', { pedido: borrarEscuela(escVacia), esperado: 204 });
  await comparar('DELETE /api/admin/escuelas/{id} otra vez', { pedido: borrarEscuela(escVacia), esperado: 404 });
  await comparar('DELETE /api/admin/escuelas/0', { pedido: borrarEscuela(0), esperado: 404 });
  const quedan = sql(`SELECT count(*) FROM "Escuelas" WHERE "Id" IN (${esc.cs}, ${esc.rs}, ${escVacia.cs}, ${escVacia.rs});`);
  verificar('escuelas: quedan las dos gemelas con el tacho con entregas y se borraron las vacías', quedan === '2', quedan);

  console.log('\n— estudiantes');
  const est = gemelos('pest', escuela, curso, avatar);
  const activo = (query, destino = est) => adm((api) => ({ metodo: 'PUT', ruta: `/api/admin/estudiantes/${destino[api]?.id ?? destino}/activo${query}` }));
  const estadoActivo = (alumno) => sql(`SELECT "Activo" FROM "Estudiantes" WHERE "Id" = ${alumno.id};`);
  for (const [query, valor] of [['?valor=false', 'f'], ['?valor=TRUE', 't'], ['?valor=%20false%20', 'f'], ['?valor=true&valor=abc', 't'], ['', 'f'], ['?Valor=True', 't']]) {
    await comparar(`PUT /api/admin/estudiantes/{id}/activo${query}`, { pedido: activo(query), esperado: 204 });
    const [a, b] = [estadoActivo(est.cs), estadoActivo(est.rs)];
    verificar(`estudiantes: Activo queda en ${valor} en los dos`, a === valor && b === valor, `C#=${a} Rust=${b}`);
  }
  for (const query of ['?valor=', '?valor=%20', '?valor=abc', '?valor=1', '?valor=abc&valor=true']) {
    await comparar(`PUT /api/admin/estudiantes/{id}/activo${query}`, { pedido: activo(query), esperado: 400 });
  }
  await comparar('PUT /api/admin/estudiantes/0/activo?valor=true', { pedido: activo('?valor=true', 0), esperado: 404 });
  await comparar('PUT /api/admin/estudiantes/0/activo?valor=abc (el 400 antes que el 404)', { pedido: activo('?valor=abc', 0), esperado: 400 });

  const clave = (cuerpo, destino = est) => adm((api) => ({ metodo: 'PUT', ruta: `/api/admin/estudiantes/${destino[api]?.id ?? destino}/password`, cuerpo }));
  for (const [nombre, cuerpo, conocida] of [
    ['corta', { nuevaPassword: 'corta' }],
    ['sin clave', {}],
    ['de 101 letras', { nuevaPassword: 'x'.repeat(101) }],
    ['de 6 espacios', { nuevaPassword: '      ' }],
    ['numérica', { nuevaPassword: 123456 }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`PUT /api/admin/estudiantes/{id}/password ${nombre}`, { pedido: clave(cuerpo), esperado: 400, conocida });
  }
  await comparar('PUT /api/admin/estudiantes/{id}/password', { pedido: clave({ NuevaPassword: 'nueva clave segura' }), esperado: 204 });
  await comparar('PUT /api/admin/estudiantes/0/password', { pedido: clave({ nuevaPassword: 'nueva clave segura' }, 0), esperado: 404 });
  sql(`UPDATE "Estudiantes" SET "Activo" = TRUE WHERE "Id" IN (${est.cs.id}, ${est.rs.id});`);
  const hashes = sql(`SELECT string_agg(left("PasswordHash", 7), ' ' ORDER BY "Id") FROM "Estudiantes" WHERE "Id" IN (${est.cs.id}, ${est.rs.id});`);
  verificar('estudiantes: las dos claves quedan con bcrypt $2a$11$', hashes === '$2a$11$ $2a$11$', hashes);
  for (const [quien, api, alumno] of [['la clave de C# entra en Rust', 'rs', est.cs], ['la clave de Rust entra en C#', 'cs', est.rs]]) {
    const r = await pedir(api, { metodo: 'POST', ruta: '/api/auth/login', cuerpo: { username: alumno.username, password: 'nueva clave segura' } });
    verificar(`estudiantes: ${quien}`, r.estado === 200, `${r.estado} ${r.texto.slice(0, 120)}`);
  }

  console.log('\n— avatares');
  const crearAvatar = (cuerpo) => adm({ metodo: 'POST', ruta: '/api/admin/avatares', cuerpo });
  const base = { nombre: `${MARCA} Base`, clase: 'Fruta', clave: 'base', descripcion: '', nombresEtapas: ['a', 'b', 'c', 'd'] };
  for (const [nombre, cuerpo, conocida] of [
    ['{}', {}],
    ['textos vacíos y null', { nombre: '', clase: ' ', clave: null, descripcion: null, nombresEtapas: null }],
    ['con 3 etapas', { ...base, nombresEtapas: ['a', 'b', 'c'] }],
    ['con 5 etapas', { ...base, nombresEtapas: ['a', 'b', 'c', 'd', 'e'] }],
    ['sin descripción', { ...base, descripcion: undefined }],
    ['etapas numéricas', { ...base, nombresEtapas: [1, 2, 3, 4] }, CUERPO_ILEGIBLE],
    ['etapas como texto suelto', { ...base, nombresEtapas: 'abcd' }, CUERPO_ILEGIBLE],
    ['costo 1.5', { ...base, costoDesbloqueo: 1.5 }, CUERPO_ILEGIBLE],
  ]) {
    await comparar(`POST /api/admin/avatares ${nombre}`, { pedido: crearAvatar(cuerpo), esperado: 400, conocida });
  }
  const kiwi = {};
  const minimo = {};
  await comparar('POST /api/admin/avatares (espacios, İ, etapa null, costo negativo, inactivo)', {
    pedido: crearAvatar({ nombre: `  ${MARCA} Kiwi  `, clase: ' Fruta ', clave: ' İSTANBUL Kiwi ', descripcion: '  Verde  ', nombresEtapas: ['Semilla', null, ' Flor ', ''], costoDesbloqueo: -5, activo: false }),
    esperado: 200,
    ajustar: guardarId(kiwi, '(avatar kiwi)'),
  });
  await comparar('POST /api/admin/avatares (lo mínimo, costo como texto)', {
    pedido: crearAvatar({ ...base, nombre: `${MARCA} Mínimo`, costoDesbloqueo: '700' }),
    esperado: 200,
    ajustar: guardarId(minimo, '(avatar mínimo)'),
  });
  gemelas('avatares: los creados quedan iguales en la base', `${estadoAvatar(kiwi.cs)} | ${estadoAvatar(minimo.cs)}`, `${estadoAvatar(kiwi.rs)} | ${estadoAvatar(minimo.rs)}`);
  const editarAvatar = (cuerpo, destino = kiwi) => adm((api) => ({ metodo: 'PUT', ruta: `/api/admin/avatares/${destino[api] ?? destino}`, cuerpo }));
  await comparar('PUT /api/admin/avatares/{id}', { pedido: editarAvatar({ ...base, nombre: `${MARCA} Kiwi editado`, clave: 'KIWI', costoDesbloqueo: 300 }), esperado: 204 });
  await comparar('PUT /api/admin/avatares/{id} con 3 etapas', { pedido: editarAvatar({ ...base, nombresEtapas: ['a', 'b', 'c'] }), esperado: 400 });
  await comparar('PUT /api/admin/avatares/{id} sin nombre', { pedido: editarAvatar({ ...base, nombre: undefined }), esperado: 400 });
  await comparar('PUT /api/admin/avatares/0', { pedido: editarAvatar(base, 0), esperado: 404 });
  await comparar('PUT /api/admin/avatares/0 con 3 etapas (el 404 antes)', { pedido: editarAvatar({ ...base, nombresEtapas: ['a', 'b', 'c'] }, 0), esperado: 404 });
  gemelas('avatares: los editados quedan iguales en la base', estadoAvatar(kiwi.cs), estadoAvatar(kiwi.rs));
  await leer('/api/admin/avatares');

  console.log('\n— grupos');
  const grupoGemelo = {};
  for (const api of ['cs', 'rs']) {
    grupoGemelo[api] = Number(sql(`
      INSERT INTO "Grupos" ("EscuelaId", "Nombre", "Descripcion", "Imagen", "CreadorId", "MiembrosPuedenEditar", "CreadoEn")
      VALUES (${api === 'cs' ? panel : 0}, '${MARCA} Por borrar', '', NULL, ${p.igual1.id}, FALSE, now()) RETURNING "Id";`));
    sql(`
      INSERT INTO "GrupoMiembros" ("GrupoId", "EstudianteId", "Rol", "UnidoEn") VALUES (${grupoGemelo[api]}, ${p.igual1.id}, 'Creador', now());
      INSERT INTO "Mensajes" ("GrupoId", "AutorId", "Texto", "EnviadoEn")
      SELECT ${grupoGemelo[api]}, ${p.igual1.id}, 'chau ' || n || ' ${MARCA}', now() FROM generate_series(1, 2) n;`);
  }
  await leer('/api/admin/grupos');
  const borrarGrupo = (destino) => adm((api) => ({ metodo: 'DELETE', ruta: `/api/admin/grupos/${destino[api] ?? destino}` }));
  await comparar('DELETE /api/admin/grupos/{id} (con integrantes y mensajes)', { pedido: borrarGrupo(grupoGemelo), esperado: 204 });
  await comparar('DELETE /api/admin/grupos/{id} otra vez', { pedido: borrarGrupo(grupoGemelo), esperado: 404 });
  await comparar('DELETE /api/admin/grupos/0', { pedido: borrarGrupo(0), esperado: 404 });
  const restosGrupos = sql(`
    SELECT (SELECT count(*) FROM "Grupos" WHERE "Id" IN (${grupoGemelo.cs}, ${grupoGemelo.rs})) || ',' ||
           (SELECT count(*) FROM "GrupoMiembros" WHERE "GrupoId" IN (${grupoGemelo.cs}, ${grupoGemelo.rs})) || ',' ||
           (SELECT count(*) FROM "Mensajes" WHERE "GrupoId" IN (${grupoGemelo.cs}, ${grupoGemelo.rs}));`);
  verificar('grupos: no queda nada de los dos grupos borrados (grupo, integrantes, mensajes)', restosGrupos === '0,0,0', restosGrupos);
  await leer('/api/admin/grupos');
  await leer('/api/admin/estadisticas');

  console.log('\n— límite del panel');
  // El límite general cuenta por usuario: el mismo administrador, 125 pedidos seguidos en cada API.
  const mismo = `Bearer ${firmarJwt(899_999, `${MARCA}_admin`, 'Admin')}`;
  const cuenta = { cs: {}, rs: {} };
  for (let i = 0; i < 125; i++) {
    for (const api of ['cs', 'rs']) {
      const { estado } = await pedir(api, { ruta: '/api/admin/hora-servidor', cabeceras: { authorization: mismo } });
      cuenta[api][estado] = (cuenta[api][estado] ?? 0) + 1;
    }
  }
  verificar('125 pedidos del mismo administrador: 120 pasan y 5 dan 429 en las dos', JSON.stringify(cuenta.cs) === JSON.stringify(cuenta.rs) && cuenta.cs[200] === 120, JSON.stringify(cuenta));
  await comparar('GET /api/admin/hora-servidor pasado el límite', { pedido: { ruta: '/api/admin/hora-servidor', cabeceras: { authorization: mismo } }, esperado: 429 });
}

// ---------- programa ----------

// ---------- Etapa 6: sitio web, perfil de iOS, Swagger y datos iniciales ----------

const WWWROOT = join(RAIZ, 'backend', 'ReSi.Api', 'wwwroot');
const UPLOADS_SITIO = join(CARPETA, 'sitio-uploads');
/** Contraseña del administrador inicial de prueba: al azar en cada corrida (no es un secreto real). */
const CLAVE_ADMIN = `${MARCA}-${randomBytes(9).toString('base64url')}`;
/** Cabeceras propias del sitio y de los archivos (se comparan además de CABECERAS). */
const DEL_SITIO = [
  'cache-control',
  'etag',
  'last-modified',
  'accept-ranges',
  'content-range',
  'content-disposition',
  'content-security-policy',
  'cross-origin-opener-policy',
  'permissions-policy',
  'strict-transport-security',
  'x-robots-tag',
  'service-worker-allowed',
  'location',
  'vary',
];
/** Los archivos, además, con su largo (la navegación de C# va en partes, sin Content-Length). */
const DE_ARCHIVO = [...DEL_SITIO, 'content-length'];
const ORIGEN_EXTRA = 'https://panel.example';
/** Diferencias aceptadas en la Etapa 6: Swagger. */
const SWAGGER_UI =
  'Swagger UI de otro paquete (utoipa-swagger-ui vs Swashbuckle): otro HTML y otros recursos, sin Cache-Control/ETag/Vary en esos archivos';
const SWAGGER_DOC = 'documento OpenAPI de utoipa (3.1.0, con descripciones propias) vs Swashbuckle (3.0.4); las rutas y los métodos coinciden';
const SWAGGER_YAML = 'Rust no publica el documento en YAML (/swagger/v1/swagger.yaml da 404)';
const RUTA_EXACTA = 'ASP.NET acepta la ruta con barra final y sin distinguir mayúsculas; Rust sólo la exacta (los clientes usan la exacta)';
const HEAD_CON_SITIO = `${CON_HEAD}; con el sitio, el HEAD de ASP.NET cae en la navegación (404) y el de Rust responde como el GET`;

/** Arranca el segundo par de APIs: con el sitio, Swagger y un administrador inicial cada una. */
function arrancarConSitio() {
  // Dos orígenes de CORS (el primer par tiene uno): con más de uno, ASP.NET agrega `Vary: Origin`.
  const comun = { ENABLE_SWAGGER: 'true', UPLOADS_PATH: UPLOADS_SITIO, ADMIN_PASSWORD: CLAVE_ADMIN, CORS_ORIGINS: `${ORIGEN_EXTRA}, http://localhost:5173` };
  return [
    arrancar('csharp-sitio', 'dotnet', [DLL_CS], PUERTO_SITIO_CS, { ...comun, ASPNETCORE_WEBROOT: WWWROOT, ADMIN_USERNAME: `${MARCA}_cs` }),
    arrancar('rust-sitio', EXE_RS, [], PUERTO_SITIO_RS, { ...comun, WWWROOT_PATH: WWWROOT, ADMIN_USERNAME: `${MARCA}_rs` }),
  ];
}

/** Los archivos de una carpeta (rutas relativas con `/`), en orden. */
function archivosDe(carpeta, base = '') {
  const salida = [];
  const entradas = readdirSync(join(carpeta, base), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const e of entradas) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) salida.push(...archivosDe(carpeta, rel));
    else salida.push(rel);
  }
  return salida;
}
const comoUrl = (rel) => `/${rel.split('/').map(encodeURIComponent).join('/')}`;

/** Fotos de prueba, iguales para las dos APIs (la misma carpeta y la misma fecha: mismos ETag y Last-Modified). */
function prepararFotos() {
  rmSync(UPLOADS_SITIO, { recursive: true, force: true });
  const fecha = new Date('2026-03-01T12:34:56Z');
  const escribir = (rel, contenido) => {
    const p = join(UPLOADS_SITIO, ...rel.split('/'));
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, contenido);
    utimesSync(p, fecha, fecha);
  };
  escribir(`entregas/${MARCA}.jpg`, jpeg(3000));
  escribir(`entregas/${MARCA}.JPG`, jpeg(10));
  escribir(`entregas/${MARCA}.webp`, Buffer.from('RIFF0000WEBPVP8 '));
  escribir(`entregas/${MARCA}.txt`, 'texto de prueba');
  escribir(`entregas/${MARCA}.xyz`, 'tipo desconocido');
  escribir(`entregas/${MARCA}`, 'sin extensión');
  escribir(`entregas/.${MARCA}.jpg`, jpeg(10));
  escribir(`grupos/${MARCA}.png`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]));
}

async function etapa6() {
  BASE.cs = `http://127.0.0.1:${PUERTO_SITIO_CS}`;
  BASE.rs = `http://127.0.0.1:${PUERTO_SITIO_RS}`;
  const origen = { origin: 'http://localhost:5173' };

  console.log('\n— Etapa 6: archivos del sitio');
  const todos = archivosDe(WWWROOT);
  const elegidos = new Set(['index.html', 'robots.txt', 'descargas/ReSi.apk', 'well-known/assetlinks.json', 'app/index.html', 'app/sw.js']);
  for (const ext of ['js', 'css', 'woff2', 'woff', 'ttf', 'png', 'webp', 'svg', 'glb', 'wasm', 'json', 'ico', 'webmanifest', 'txt', 'html']) {
    for (const prefijo of ['', 'app/']) {
      const f = todos.find((r) => r.startsWith(prefijo) && r.toLowerCase().endsWith(`.${ext}`));
      if (f) elegidos.add(f);
    }
  }
  const conCorchetes = todos.find((r) => r.includes('['));
  if (conCorchetes) elegidos.add(conCorchetes);
  for (const rel of elegidos) {
    await comparar(`GET ${comoUrl(rel)}`, { pedido: { ruta: comoUrl(rel) }, esperado: 200, cabecerasExtra: DE_ARCHIVO });
  }
  if (conCorchetes) {
    const crudo = `/${conCorchetes}`;
    await comparar(`GET ${crudo} (corchetes sin escapar)`, { pedido: { ruta: crudo, crudo: true }, esperado: 200, cabecerasExtra: DE_ARCHIVO });
  }
  await comparar('HEAD /robots.txt', { pedido: { metodo: 'HEAD', ruta: '/robots.txt' }, esperado: 200, cabecerasExtra: DE_ARCHIVO });
  await comparar('HEAD /descargas/ReSi.apk', { pedido: { metodo: 'HEAD', ruta: '/descargas/ReSi.apk' }, esperado: 200, cabecerasExtra: DE_ARCHIVO });
  await comparar('GET /robots.txt con X-Forwarded-Proto: https (HSTS)', {
    pedido: { ruta: '/robots.txt', cabeceras: { 'x-forwarded-proto': 'https' } },
    esperado: 200,
    cabecerasExtra: DE_ARCHIVO,
  });
  await comparar('GET /robots.txt con Origin (los archivos no pasan por CORS)', { pedido: { ruta: '/robots.txt', cabeceras: origen }, esperado: 200, cabecerasExtra: DE_ARCHIVO });

  console.log('\n— Etapa 6: condiciones y rangos (robots.txt)');
  const base = await pedir('cs', { ruta: '/robots.txt' });
  const etag = base.cabeceras.get('etag');
  const fecha = base.cabeceras.get('last-modified');
  const antigua = 'Mon, 01 Jan 2001 00:00:00 GMT';
  for (const [nombre, cabeceras, metodo = 'GET'] of [
    ['If-None-Match igual', { 'if-none-match': etag }],
    ['If-None-Match débil', { 'if-none-match': `W/${etag}` }],
    ['If-None-Match en una lista', { 'if-none-match': `"otro", ${etag}` }],
    ['If-None-Match distinto', { 'if-none-match': '"otro"' }],
    ['If-None-Match: *', { 'if-none-match': '*' }],
    ['If-Modified-Since igual', { 'if-modified-since': fecha }],
    ['If-Modified-Since antigua', { 'if-modified-since': antigua }],
    ['If-Modified-Since inválida', { 'if-modified-since': 'ayer' }],
    ['If-Match igual', { 'if-match': etag }],
    ['If-Match distinto', { 'if-match': '"otro"' }],
    ['If-Match débil', { 'if-match': `W/${etag}` }],
    ['If-Unmodified-Since antigua', { 'if-unmodified-since': antigua }],
    ['If-Unmodified-Since igual', { 'if-unmodified-since': fecha }],
    ['If-None-Match distinto e If-Modified-Since igual', { 'if-none-match': '"otro"', 'if-modified-since': fecha }],
    ['Range bytes=0-9', { range: 'bytes=0-9' }],
    ['Range bytes=-5', { range: 'bytes=-5' }],
    ['Range bytes=5-', { range: 'bytes=5-' }],
    ['Range bytes=0-99999', { range: 'bytes=0-99999' }],
    ['Range fuera del archivo', { range: 'bytes=99999-' }],
    ['Range con otra unidad', { range: 'items=0-3' }],
    ['Range con dos tramos', { range: 'bytes=0-1,3-4' }],
    ['Range inválido', { range: 'bytes=abc' }],
    ['Range con If-Range igual', { range: 'bytes=0-3', 'if-range': etag }],
    ['Range con If-Range distinto', { range: 'bytes=0-3', 'if-range': '"otro"' }],
    ['Range con If-Range de fecha', { range: 'bytes=0-3', 'if-range': fecha }],
    ['Range e If-None-Match igual', { range: 'bytes=0-3', 'if-none-match': etag }],
    ['HEAD con Range', { range: 'bytes=0-3' }, 'HEAD'],
    ['HEAD con If-None-Match igual', { 'if-none-match': etag }, 'HEAD'],
  ]) {
    await comparar(`${metodo} /robots.txt ${nombre}`, { pedido: { metodo, ruta: '/robots.txt', cabeceras }, cabecerasExtra: DE_ARCHIVO });
  }
  await comparar('GET /descargas/ReSi.apk Range bytes=100-199', {
    pedido: { ruta: '/descargas/ReSi.apk', cabeceras: { range: 'bytes=100-199' } },
    esperado: 206,
    cabecerasExtra: DE_ARCHIVO,
  });

  console.log('\n— Etapa 6: lo que no se sirve como archivo');
  for (const [metodo, ruta, crudo = false] of [
    ['GET', '/no-existe.js'],
    ['GET', '/app/no-existe.png'],
    ['POST', '/robots.txt'],
    ['PUT', '/app/sw.js'],
    ['GET', '/robots.txt/'],
    ['GET', '/ROBOTS.TXT'],
    ['GET', '/%72obots.txt'],
    ['GET', '/app/../robots.txt', true],
    ['GET', '/app/%2e%2e/robots.txt', true],
    ['GET', '/app/./sw.js', true],
    ['GET', '/app%2Fsw.js', true],
    ['GET', '/../robots.txt', true],
    ['GET', '/descargas/'],
    ['GET', '/assets'],
    ['GET', '/well-known'],
    ['GET', '/.oculto'],
    ['GET', '/x.'],
    ['GET', '/robots.txt%00', true],
  ]) {
    await comparar(`${metodo} ${ruta}`, { pedido: { metodo, ruta, crudo }, cabecerasExtra: DEL_SITIO });
  }

  console.log('\n— Etapa 6: navegación (las páginas del sitio y de la app)');
  for (const [ruta, cabeceras = {}] of [
    ['/'],
    ['/app'],
    ['/app/'],
    ['/app/escanear'],
    ['/app/grupos/3'],
    ['/APP/escanear'],
    ['/application'],
    ['/admin'],
    ['/admin/estudiantes'],
    ['/administrar'],
    ['/ADMIN'],
    ['/index'],
    ['/con.punto/pagina'],
    ['/swagger-no'],
    ['/apis'],
    ['/', { 'x-forwarded-proto': 'https' }],
    ['/app/escanear', { 'x-forwarded-proto': 'https' }],
    ['/', origen],
  ]) {
    const extra = Object.keys(cabeceras).length ? ` (${Object.entries(cabeceras).map(([k, v]) => `${k}: ${v}`).join(', ')})` : '';
    await comparar(`GET ${ruta}${extra}`, { pedido: { ruta, cabeceras }, esperado: 200, cabecerasExtra: DEL_SITIO });
  }
  await comparar('HEAD /', { pedido: { metodo: 'HEAD', ruta: '/' }, esperado: 200, cabecerasExtra: DEL_SITIO });
  await comparar('HEAD /app/escanear', { pedido: { metodo: 'HEAD', ruta: '/app/escanear' }, esperado: 200, cabecerasExtra: DEL_SITIO });
  for (const [metodo, ruta] of [
    ['POST', '/'],
    ['PUT', '/app/escanear'],
    ['DELETE', '/admin'],
    ['GET', '/api'],
    ['GET', '/API/no-existe'],
    ['GET', '/api/no-existe'],
    ['GET', '/uploads'],
    ['GET', '/uploads/entregas'],
  ]) {
    await comparar(`${metodo} ${ruta}`, { pedido: { metodo, ruta }, esperado: 404, cabecerasExtra: DEL_SITIO });
  }
  await comparar('OPTIONS / (preflight)', {
    pedido: { metodo: 'OPTIONS', ruta: '/', cabeceras: { ...origen, 'access-control-request-method': 'GET' } },
    esperado: 204,
    cabecerasExtra: DEL_SITIO,
  });

  console.log('\n— Etapa 6: con el sitio, el ruteo ya no responde 405 ni 415');
  const json = { 'content-type': 'application/json' };
  for (const [metodo, ruta, cabeceras = {}, cuerpo] of [
    ['POST', '/api/health'],
    ['OPTIONS', '/api/health'],
    ['OPTIONS', '/api/health', origen],
    ['DELETE', '/api/me'],
    ['POST', '/api/entregas', json, '{}'],
    ['GET', '/api/entregas/abc'],
    ['PATCH', '/api/admin/escuelas'],
    ['POST', '/instalar/ReSi.mobileconfig'],
    ['HEAD', '/instalar/ReSi.mobileconfig'],
    ['POST', '/.well-known/assetlinks.json'],
    ['HEAD', '/.well-known/assetlinks.json'],
  ]) {
    await comparar(`${metodo} ${ruta}${cabeceras.origin ? ' (con Origin)' : ''}`, { pedido: { metodo, ruta, cabeceras, cuerpo }, esperado: 404, cabecerasExtra: DEL_SITIO });
  }
  await comparar('HEAD /api/health', { pedido: { metodo: 'HEAD', ruta: '/api/health' }, esperado: 404, cabecerasExtra: DEL_SITIO, conocida: HEAD_CON_SITIO });
  const ajustarSalud = (a, b) => {
    const problemas = [a, b].filter((x) => !FORMATO_UTC.test(x.hora)).map((x) => `hora con otro formato: ${x.hora}`);
    const segundos = Math.abs(new Date(a.hora) - new Date(b.hora)) / 1000;
    if (!(segundos < 10)) problemas.push(`hora difiere ${segundos} s`);
    a.hora = b.hora = '(hora)';
    return problemas;
  };
  await comparar('GET /api/health (con el sitio)', { pedido: { ruta: '/api/health' }, esperado: 200, cabecerasExtra: DEL_SITIO, ajustar: ajustarSalud });

  await comparar('GET /api/health con un origen permitido (Vary: Origin)', {
    pedido: { ruta: '/api/health', cabeceras: { origin: ORIGEN_EXTRA } },
    esperado: 200,
    cabecerasExtra: DEL_SITIO,
    ajustar: ajustarSalud,
  });
  await comparar('GET /api/health con un origen no permitido', { pedido: { ruta: '/api/health', cabeceras: { origin: 'https://otro.example' } }, esperado: 200, cabecerasExtra: DEL_SITIO, ajustar: ajustarSalud });
  await comparar('OPTIONS /api/health (preflight, con dos orígenes)', {
    pedido: { metodo: 'OPTIONS', ruta: '/api/health', cabeceras: { origin: ORIGEN_EXTRA, 'access-control-request-method': 'GET' } },
    esperado: 204,
    cabecerasExtra: DEL_SITIO,
  });

  console.log('\n— Etapa 6: verificación de Android (assetlinks.json)');
  await comparar('GET /.well-known/assetlinks.json', { pedido: { ruta: '/.well-known/assetlinks.json' }, esperado: 200, cabecerasExtra: DEL_SITIO });
  await comparar('GET /.well-known/assetlinks.json (con Origin)', { pedido: { ruta: '/.well-known/assetlinks.json', cabeceras: origen }, esperado: 200, cabecerasExtra: DEL_SITIO });
  await comparar('GET /.WELL-KNOWN/ASSETLINKS.JSON', { pedido: { ruta: '/.WELL-KNOWN/ASSETLINKS.JSON' }, cabecerasExtra: DEL_SITIO, conocida: RUTA_EXACTA });
  await comparar('GET /.well-known/assetlinks.json/', { pedido: { ruta: '/.well-known/assetlinks.json/' }, cabecerasExtra: DEL_SITIO, conocida: RUTA_EXACTA });

  console.log('\n— Etapa 6: perfil de iOS');
  // El perfil de C# sale con los finales de línea del .cs compilado: CRLF en una copia de Windows (git con
  // autocrlf), LF en el repositorio y en Render. Rust usa LF siempre: se compara sin los CR.
  const sinCr = (t) => t.replace(/\r\n/g, '\n');
  for (const [nombre, cabeceras] of [
    ['https, detrás del proxy', { host: 'appre-si.onrender.com', 'x-forwarded-proto': 'https' }],
    ['http, sin proxy', { host: 'localhost:5173' }],
    ['X-Forwarded-Proto con dos valores', { host: 'appre-si.onrender.com', 'x-forwarded-proto': 'https, http' }],
    ['X-Forwarded-Proto inválido', { host: 'appre-si.onrender.com', 'x-forwarded-proto': 'ht tp' }],
    ['host con caracteres que se escapan en XML', { host: "a&b'c.example", 'x-forwarded-proto': 'https' }],
    ['con Origin', { host: 'appre-si.onrender.com', ...origen }],
  ]) {
    await comparar(`GET /instalar/ReSi.mobileconfig (${nombre})`, {
      pedido: { ruta: '/instalar/ReSi.mobileconfig', crudo: true, cabeceras },
      cabecerasExtra: DEL_SITIO,
      normalizar: sinCr,
    });
  }
  await comparar('GET /instalar/resi.mobileconfig (minúsculas)', { pedido: { ruta: '/instalar/resi.mobileconfig' }, cabecerasExtra: DEL_SITIO, conocida: RUTA_EXACTA, normalizar: sinCr });

  console.log('\n— Etapa 6: fotos subidas (/uploads)');
  for (const [metodo, ruta, cabeceras = {}, crudo = false] of [
    ['GET', `/uploads/entregas/${MARCA}.jpg`],
    ['HEAD', `/uploads/entregas/${MARCA}.jpg`],
    ['GET', `/uploads/entregas/${MARCA}.JPG`],
    ['GET', `/uploads/entregas/${MARCA}.webp`],
    ['GET', `/uploads/entregas/${MARCA}.txt`],
    ['GET', `/uploads/grupos/${MARCA}.png`],
    ['GET', `/UPLOADS/grupos/${MARCA}.png`],
    ['GET', `/uploads/entregas/${MARCA}.jpg`, origen],
    ['GET', `/uploads/entregas/${MARCA}.jpg`, { range: 'bytes=0-3' }],
    ['GET', `/uploads/entregas/${MARCA}.jpg`, { 'if-modified-since': 'Sun, 01 Mar 2026 12:34:56 GMT' }],
    ['GET', `/uploads/entregas/${MARCA}.xyz`],
    ['GET', `/uploads/entregas/${MARCA}`],
    ['GET', `/uploads/entregas/.${MARCA}.jpg`],
    ['GET', `/uploads/entregas/no-existe.jpg`],
    ['GET', `/uploads/entregas/${MARCA}.jpg/`],
    ['POST', `/uploads/entregas/${MARCA}.jpg`],
    ['GET', `/uploads/entregas/../grupos/${MARCA}.png`, {}, true],
    ['GET', `/uploads/../robots.txt`, {}, true],
  ]) {
    const extra = Object.keys(cabeceras).length ? ` (${Object.keys(cabeceras).join(', ')})` : '';
    await comparar(`${metodo} ${ruta}${extra}`, { pedido: { metodo, ruta, cabeceras, crudo }, cabecerasExtra: DE_ARCHIVO });
  }

  console.log('\n— Etapa 6: Swagger');
  await comparar('GET /swagger', { pedido: { ruta: '/swagger' }, esperado: 301, cabecerasExtra: DEL_SITIO });
  await comparar('GET /swagger/', { pedido: { ruta: '/swagger/' }, esperado: 301, cabecerasExtra: DEL_SITIO });
  await comparar('GET /swagger/index.html', { pedido: { ruta: '/swagger/index.html' }, esperado: 200, cabecerasExtra: DEL_SITIO, conocida: SWAGGER_UI });
  const { cs: docCs, rs: docRs } = await comparar('GET /swagger/v1/swagger.json', { pedido: { ruta: '/swagger/v1/swagger.json' }, esperado: 200, cabecerasExtra: DEL_SITIO, conocida: SWAGGER_DOC });
  const operaciones = (doc) =>
    new Set(
      Object.entries(doc?.paths ?? {}).flatMap(([ruta, ops]) =>
        Object.keys(ops)
          .filter((m) => ['get', 'post', 'put', 'delete', 'patch'].includes(m))
          .map((m) => `${m.toUpperCase()} ${ruta}`),
      ),
    );
  const [opsCs, opsRs] = [operaciones(docCs.json), operaciones(docRs.json)];
  const soloCs = [...opsCs].filter((o) => !opsRs.has(o));
  const soloRs = [...opsRs].filter((o) => !opsCs.has(o));
  verificar(
    `swagger.json: las mismas rutas y métodos (${opsCs.size} en C#, ${opsRs.size} en Rust)`,
    opsCs.size > 0 && !soloCs.length && !soloRs.length,
    `sólo en C#: ${soloCs.join(', ') || '-'} | sólo en Rust: ${soloRs.join(', ') || '-'}`,
  );
  await comparar('HEAD /swagger/v1/swagger.json', { pedido: { metodo: 'HEAD', ruta: '/swagger/v1/swagger.json' }, esperado: 200, cabecerasExtra: DE_ARCHIVO, conocida: SWAGGER_DOC });
  await comparar('POST /swagger/v1/swagger.json', { pedido: { metodo: 'POST', ruta: '/swagger/v1/swagger.json' }, esperado: 404, cabecerasExtra: DEL_SITIO });
  await comparar('GET /swagger/v2/swagger.json', { pedido: { ruta: '/swagger/v2/swagger.json' }, esperado: 404, cabecerasExtra: DEL_SITIO });
  await comparar('GET /swagger/v1/swagger.yaml', { pedido: { ruta: '/swagger/v1/swagger.yaml' }, cabecerasExtra: DEL_SITIO, conocida: SWAGGER_YAML });
  for (const archivo of ['swagger-ui.css', 'swagger-ui-bundle.js', 'swagger-ui-standalone-preset.js', 'favicon-32x32.png', 'no-existe.js']) {
    await comparar(`GET /swagger/${archivo}`, { pedido: { ruta: `/swagger/${archivo}` }, cabecerasExtra: DEL_SITIO, conocida: archivo === 'no-existe.js' ? undefined : SWAGGER_UI });
  }

  console.log('\n— Etapa 6: datos iniciales');
  const admins = sql(`SELECT "Username" || '|' || "Nombre" || '|' || left("PasswordHash", 7) FROM "Administradores" WHERE "Username" LIKE '${MARCA}%' ORDER BY "Username";`);
  verificar(
    'cada API creó su administrador inicial, con el mismo formato de hash ($2a$, costo 11)',
    admins.split(/\r?\n/).join(' / ') === `${MARCA}_cs|Administrador|$2a$11$ / ${MARCA}_rs|Administrador|$2a$11$`,
    admins.split(/\r?\n/).join(' / '),
  );
  const ajustarAdmin = (a, b) => {
    const problemas = [];
    if (a.usuario?.username !== `${MARCA}_rs`) problemas.push(`C# devolvió el usuario ${a.usuario?.username}`);
    if (b.usuario?.username !== `${MARCA}_cs`) problemas.push(`Rust devolvió el usuario ${b.usuario?.username}`);
    for (const x of [a, b]) if (x.usuario) Object.assign(x.usuario, { id: '(id)', username: '(el de la otra API)' });
    return problemas;
  };
  const loginCruzado = (clave) => (api) => ({
    metodo: 'POST',
    ruta: '/api/auth/admin/login',
    cuerpo: { username: `${MARCA}_${api === 'cs' ? 'rs' : 'cs'}`, password: clave },
  });
  const { cs: entroCs, rs: entroRs } = await comparar('POST /api/auth/admin/login con el administrador que creó la otra API', {
    pedido: loginCruzado(CLAVE_ADMIN),
    esperado: 200,
    ajustar: ajustarAdmin,
  });
  const cookie = (r) => (r.cabeceras.get('set-cookie') ?? '(no)').replace(/^([^=]+)=[^;]*/, '$1=(token)').replace(/expires=[^;]*/i, 'expires=(fecha)');
  verificar('la cookie de la sesión del panel, con los mismos atributos', cookie(entroCs) === cookie(entroRs), `C#=${cookie(entroCs)} Rust=${cookie(entroRs)}`);
  await comparar('POST /api/auth/admin/login con otra contraseña', { pedido: loginCruzado('otra-clave'), esperado: 401 });

  console.log('\n— Etapa 6: límites con el sitio');
  // Una IP propia (X-Forwarded-For): la cuota general de esta prueba empieza en cero en las dos APIs.
  const ip = { 'x-forwarded-for': '203.0.113.60' };
  const cuenta = async (api, pedido, veces) => {
    const codigos = {};
    for (let i = 0; i < veces; i++) {
      const r = await pedir(api, pedido(i));
      codigos[r.estado] = (codigos[r.estado] ?? 0) + 1;
    }
    return JSON.stringify(codigos);
  };
  const navegar = () => ({ ruta: '/app/escanear', cabeceras: ip });
  const [navCs, navRs] = [await cuenta('cs', navegar, 125), await cuenta('rs', navegar, 125)];
  verificar('125 pedidos de navegación: sin límite', navCs === '{"200":125}' && navRs === navCs, `C#=${navCs} Rust=${navRs}`);
  const archivo = (i) => ({ ruta: `/no-existe-${i}.js`, cabeceras: ip });
  const [arCs, arRs] = [await cuenta('cs', archivo, 121), await cuenta('rs', archivo, 121)];
  verificar('121 pedidos a archivos que no existen: cuentan para el límite general', arCs === '{"404":120,"429":1}' && arRs === arCs, `C#=${arCs} Rust=${arRs}`);
  await comparar('GET /api/health con la cuota general agotada', { pedido: { ruta: '/api/health', cabeceras: ip }, esperado: 429, cabecerasExtra: DEL_SITIO });
  await comparar('GET /app/escanear con la cuota general agotada', { pedido: navegar(), esperado: 200, cabecerasExtra: DEL_SITIO });
}

async function main() {
  const soloSitio = env.COMPARAR_SOLO === '6';
  console.log(
    `Comparación C# (:${PUERTO_CS}, con el sitio :${PUERTO_SITIO_CS}) vs Rust (:${PUERTO_RS}, con el sitio :${PUERTO_SITIO_RS}) sobre ${BD.base}@${BD.host}  marca=${MARCA}`,
  );
  if (!existsSync(join(WWWROOT, 'index.html'))) falla(`Falta el sitio web en ${WWWROOT}`);
  for (const puerto of [...(soloSitio ? [] : [PUERTO_CS, PUERTO_RS]), PUERTO_SITIO_CS, PUERTO_SITIO_RS]) {
    if (!(await puertoLibre(puerto))) falla(`El puerto ${puerto} ya está en uso: apagá esa API antes de comparar.`);
  }
  const sqlDeEf = env.COMPARAR_SQL ? { 'Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command': 'Information' } : {};
  const apis = soloSitio
    ? []
    : [
        [arrancar('csharp', 'dotnet', [DLL_CS], PUERTO_CS, sqlDeEf), PUERTO_CS],
        [arrancar('rust', EXE_RS, [], PUERTO_RS), PUERTO_RS],
      ];
  prepararFotos();
  const [csSitio, rsSitio] = arrancarConSitio();
  apis.push([csSitio, PUERTO_SITIO_CS], [rsSitio, PUERTO_SITIO_RS]);
  let ids;
  let restos = '?';
  try {
    await Promise.all(apis.map(([p, puerto]) => esperarSalud(p, puerto)));
    console.log(`Las ${apis.length} APIs están arriba.`);
    if (!soloSitio) {
      ids = crearDatos();
      const dash = await pruebas(ids);
      if (dash?.json) {
        const r = dash.json.recreo;
        console.log(`\n(dashboard de C#: recreo activo=${r.activo}, recreosHoy=${r.recreosHoy}, semana=${JSON.stringify(dash.json.semanaActual)}, pendientes=${dash.json.pendientesDeCanje})`);
      }
    }
    await etapa6();
  } finally {
    try {
      restos = limpiarDatos();
    } catch (e) {
      console.error(`No se pudieron borrar los datos de prueba (${MARCA}): ${e.message}`);
    }
    apagar();
    console.log(`Datos de prueba que quedaron en ${BD.base}: ${restos}`);
  }

  const cuenta = (e) => resultados.filter((r) => r.estado === e).length;
  console.log(`\nResultado: ${cuenta('ok')} iguales, ${cuenta('conocida')} diferencias conocidas, ${cuenta('dif')} diferencias.`);
  process.exit(cuenta('dif') ? 1 : 0);
}

main().catch((e) => {
  apagar();
  console.error(`\n✗ ${e.stack ?? e}`);
  process.exit(2);
});
