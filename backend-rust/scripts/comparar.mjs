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
//
// Seguridad: se niega a correr contra un host que no sea local o contra otra base. Cada API arranca en una
// carpeta propia con un .env vacío (la de C# busca un .env hacia arriba y encontraría el de la raíz, que es
// de producción) y sin las claves de servicios externos (Roboflow, Expo, admin).

import { spawn, spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { request as pedidoHttp } from 'node:http';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ZONA = 'America/Argentina/Buenos_Aires';
const PUERTO_CS = 5091;
const PUERTO_RS = 5090;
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
    if (/^(POSTGRES_|JWT_|VISION_|EXPO_|ADMIN_|SEED_|CORS_|SCHOOL_|UPLOADS_|ENABLE_SWAGGER|PORT$|API_PORT$|META_|CANJE_|XP_|ASPNETCORE_|DOTNET_ENVIRONMENT|RUST_LOG|PG)/.test(k)) delete e[k];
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

function arrancar(nombre, comando, args, puerto) {
  const carpeta = join(CARPETA, nombre);
  mkdirSync(join(carpeta, 'uploads'), { recursive: true });
  writeFileSync(join(carpeta, '.env'), '# vacío a propósito: corta la búsqueda de .env hacia arriba\n');
  const log = openSync(join(carpeta, 'api.log'), 'w');
  const p = spawn(comando, args, { cwd: carpeta, env: entornoComun(puerto, carpeta), stdio: ['ignore', log, log] });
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
function pedirCrudo(url, metodo, headers, body, largoDeclarado) {
  return new Promise((ok) => {
    let listo = false;
    const terminar = (r) => {
      if (!listo) ok(r);
      listo = true;
    };
    const largo = largoDeclarado ?? body?.length ?? 0;
    const pedido = pedidoHttp(url, { method: metodo, headers: { ...headers, 'content-length': largo } }, (res) => {
      const partes = [];
      const fin = () => {
        const cabeceras = new Headers();
        for (const [k, v] of Object.entries(res.headers)) for (const x of [v].flat()) cabeceras.append(k, String(x));
        terminar({ estado: res.statusCode, cabeceras, texto: Buffer.concat(partes).toString('utf8') });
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
    const r = await pedirCrudo(BASE[api] + ruta, metodo, headers, body, largoDeclarado);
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
  try {
    texto = await r.text();
  } catch (e) {
    return { estado: r.status, cabeceras: r.headers, texto: `(cuerpo cortado: ${e.cause?.code ?? e.message})`, json: undefined };
  }
  let json;
  try {
    json = texto ? JSON.parse(texto) : undefined;
  } catch {
    json = undefined;
  }
  return { estado: r.status, cabeceras: r.headers, texto, json };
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

/**
 * Manda el mismo pedido a las dos APIs y compara.
 * opciones.pedido: objeto o función (api) => objeto (para usar el token de cada API)
 * opciones.esperado: código HTTP esperado (además de que coincidan)
 * opciones.cabecerasConocidas: { cabecera: motivo } — sólo esas cabeceras pueden diferir (el resto se compara igual)
 * opciones.ajustar(cs, rs): normaliza valores que cambian entre pedidos; devuelve problemas
 * opciones.soloEstado: compara sólo el código HTTP (y muestra los cuerpos)
 * opciones.conocida: explicación de una diferencia conocida y aceptada
 */
async function comparar(nombre, opciones) {
  const pedido = (api) => (typeof opciones.pedido === 'function' ? opciones.pedido(api) : opciones.pedido);
  const [cs, rs] = [await pedir('cs', pedido('cs')), await pedir('rs', pedido('rs'))];
  const problemas = [];
  const conocidas = [];

  if (cs.estado !== rs.estado) problemas.push(`código HTTP: C#=${cs.estado} Rust=${rs.estado}`);
  if (opciones.esperado && cs.estado !== opciones.esperado) problemas.push(`C# respondió ${cs.estado}, se esperaba ${opciones.esperado}`);

  if (!opciones.soloEstado) {
    for (const h of CABECERAS) {
      const [a, b] = [cs.cabeceras.get(h), rs.cabeceras.get(h)];
      if ((a ?? '') === (b ?? '')) continue;
      const texto = `cabecera ${h}: C#=${a ?? '(no)'} Rust=${b ?? '(no)'}`;
      if (opciones.cabecerasConocidas?.[h]) conocidas.push(`${texto}  (conocida: ${opciones.cabecerasConocidas[h]})`);
      else problemas.push(texto);
    }
    let [a, b] = [structuredClone(cs.json), structuredClone(rs.json)];
    if (a && typeof a === 'object') delete a.traceId; // diagnóstico de ASP.NET, documentado
    if (opciones.ajustar && a && b) problemas.push(...opciones.ajustar(a, b));
    if (a === undefined && b === undefined) {
      if (cs.texto !== rs.texto) problemas.push(`cuerpo: C#=${JSON.stringify(cs.texto.slice(0, 120))} Rust=${JSON.stringify(rs.texto.slice(0, 120))}`);
    } else {
      const d = diferencias(a, b);
      problemas.push(...d.slice(0, 12));
      if (d.length > 12) problemas.push(`… y ${d.length - 12} diferencias más`);
      if (!d.length && JSON.stringify(a) !== JSON.stringify(b)) problemas.push('mismo contenido pero distinto orden de claves');
    }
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
  sql(`
    DELETE FROM "Entregas" WHERE "EscuelaId" IN (SELECT "Id" FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %')
       OR "EstudianteId" IN (SELECT "Id" FROM "Estudiantes" WHERE "Username" LIKE '${MARCA}_%');
    DELETE FROM "Estudiantes" WHERE "Username" LIKE '${MARCA}_%' OR "EscuelaId" IN (SELECT "Id" FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %');
    DELETE FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %';
    DELETE FROM "Avatares" WHERE "Nombre" LIKE '${MARCA} %';`);
  return sql(`
    SELECT (SELECT count(*) FROM "Escuelas" WHERE "Nombre" LIKE '${MARCA} %')
         + (SELECT count(*) FROM "Avatares" WHERE "Nombre" LIKE '${MARCA} %')
         + (SELECT count(*) FROM "Estudiantes" WHERE "Username" LIKE '${MARCA}_%')
         + (SELECT count(*) FROM "Tachos" WHERE "QrCodigo" LIKE '%${MARCA}');`);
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
  const CUERPO_ILEGIBLE =
    'cuerpo que no se puede leer como JSON: ASP.NET da el mensaje de System.Text.Json y agrega "req"; Rust da un mensaje propio en "$"';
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
  await comparar('GET /api/public/avatares (CORS, origen no permitido)', {
    pedido: { ruta: '/api/public/avatares', cabeceras: { origin: 'https://otro.example' } },
  });

  await etapa3(ids, alumnos, admin, CUERPO_ILEGIBLE);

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
function crearAlumno(nombre, escuela, curso, avatar, { turno = 'Manana', ultimoDia = LOCAL_HOY, vidas = 1 } = {}) {
  const username = `${MARCA}_${nombre}`;
  const id = Number(sql(`
    INSERT INTO "Estudiantes" ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
                               "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "UltimoDiaRacha",
                               "VidasRacha", "AvatarBaseId", "Activo", "CreadoEn")
    VALUES ('Prueba ${nombre}', '${username}', 'sin-clave', ${escuela}, ${curso}, '${turno}', 120, 7, 4, 9, ${ultimoDia},
            ${vidas}, ${avatar}, TRUE, now())
    RETURNING "Id";`));
  return { id, token: `Bearer ${firmarJwt(id, username, 'Estudiante')}` };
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

function verificar(nombre, ok, detalle = '') {
  resultados.push({ nombre, estado: ok ? 'ok' : 'dif', problemas: ok ? [] : [detalle] });
  console.log(`${ok ? '✓' : '✗'} ${nombre}${ok ? '' : `\n      ${detalle}`}`);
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

// ---------- programa ----------

async function main() {
  console.log(`Comparación C# (:${PUERTO_CS}) vs Rust (:${PUERTO_RS}) sobre ${BD.base}@${BD.host}  marca=${MARCA}`);
  for (const puerto of [PUERTO_CS, PUERTO_RS]) {
    if (!(await puertoLibre(puerto))) falla(`El puerto ${puerto} ya está en uso: apagá esa API antes de comparar.`);
  }
  const cs = arrancar('csharp', 'dotnet', [DLL_CS], PUERTO_CS);
  const rs = arrancar('rust', EXE_RS, [], PUERTO_RS);
  let ids;
  let restos = '?';
  try {
    await Promise.all([esperarSalud(cs, PUERTO_CS), esperarSalud(rs, PUERTO_RS)]);
    console.log('Las dos APIs están arriba.');
    ids = crearDatos();
    const dash = await pruebas(ids);
    if (dash?.json) {
      const r = dash.json.recreo;
      console.log(`\n(dashboard de C#: recreo activo=${r.activo}, recreosHoy=${r.recreosHoy}, semana=${JSON.stringify(dash.json.semanaActual)}, pendientes=${dash.json.pendientesDeCanje})`);
    }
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
