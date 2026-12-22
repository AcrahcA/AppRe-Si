# backend-rust: la API de ReSí! en Rust

Reemplazo, módulo por módulo, de la API de C# (`backend/`). Mantiene **las mismas rutas, los mismos
JSON, los mismos códigos HTTP y la misma base PostgreSQL**, así la app y el panel no cambian.
La API de C# sigue siendo la oficial hasta que todos los módulos estén migrados y verificados.

| Etapa | Contenido | Estado |
|---|---|---|
| 0 | Base: configuración, pool de PostgreSQL, migraciones, errores, cabeceras, CORS, `/api/health` | ✅ |
| 1 | Autenticación (JWT compatible, BCrypt, cookie de admin, anti-CSRF, límites de frecuencia) | ✅ |
| 2 | `/api/public` y `/api/me` (perfil, pantalla de inicio, progresión, recreo, push y tema) | ✅ |
| 3 | Recreos y entregas (IA, fotos, canje NFC/QR) | ✅ |
| 4 | Avatares y grupos (colección, XP, desbloqueos, grupos, roles, mensajes, imagen, push) | ✅ |
| 5 | Panel de administración (`/api/admin`: escuelas, cursos, recreos, tachos, alumnos, auditoría, avatares, grupos) | ✅ |
| 6 | Sitio web y PWA, perfil de iOS, fotos subidas, Swagger UI, datos iniciales (el push quedó en la Etapa 4) | ✅ |
| 7 | Cierre: pruebas completas, comparación con C# de todas las etapas, documentación final y Dockerfile | ✅ |

## Tecnologías

Rust 1.100 (edición 2024) · Axum 0.8 · Tokio · SQLx 0.9 (PostgreSQL) · Serde · Utoipa 6 (OpenAPI) ·
Tracing · Validator · tower-http (CORS y cabeceras) · chrono / chrono-tz · jsonwebtoken 12 (JWT HS256) ·
bcrypt (contraseñas) · reqwest 0.13 (cliente HTTP para Roboflow, con rustls y el proveedor criptográfico
`ring`, que compila sin C ni CMake en Windows) · uuid (nombres de las fotos) · rand.

## Arquitectura (`src/`)

| Carpeta | Responsabilidad |
|---|---|
| `config/` | Variables de entorno (mismos nombres y valores por defecto que la API de C#) |
| `database/` | Pool de conexiones, reintentos y migraciones |
| `routes/` | Tabla de rutas y orden de las capas (CORS, cabeceras, anti-CSRF, autenticación, límites) |
| `handlers/` | Capa HTTP: lee el pedido y arma la respuesta |
| `services/` | Lógica de negocio |
| `repositories/` | Consultas SQL parametrizadas (`$1`, `$2`…), escritas como texto fijo |
| `models/` | Entidades de la base (filas de las tablas) |
| `dtos/` | Formatos JSON de entrada y salida |
| `middleware/` | Cabeceras de seguridad, CORS, anti-CSRF, autenticación (extractores por rol), límites de frecuencia, reglas del ruteo de ASP.NET (`{id:int}`, `[Consumes]`, 405/415 y la navegación del sitio) y archivos estáticos como `StaticFileMiddleware` (ETag, condiciones y rangos) |
| `errors/` | Errores centralizados: `{ "mensaje": ... }` y validación con el formato de ASP.NET |
| `utils/` | Fechas, horas y números con el formato de .NET, textos como .NET (orden ICU, `ToLowerInvariant`), lectura del JSON, del formulario con archivo y del query string, reglas de validación con los mensajes de ASP.NET, la ruta como la decodifica Kestrel y la tabla de tipos MIME de .NET |
| `docs.rs` | Documento OpenAPI (en `/swagger/v1/swagger.json`, con Swagger UI en `/swagger`, si `ENABLE_SWAGGER=true`) |

## Instalación (Windows)

1. Visual Studio 2022 Build Tools con la carga de trabajo **Desarrollo para el escritorio con C++** (VCTools).
2. Rustup: `winget install Rustlang.Rustup` (instala `rustc`, `cargo`, `clippy` y `rustfmt`).
3. PostgreSQL local (para desarrollo y pruebas).

Comprobá: `rustc --version` y `cargo --version`.

## Configuración

Copiá `.env.example` como `.env` en esta carpeta y completalo. **Sólo se lee el `.env` de esta carpeta**
(no el de la raíz del repo, que apunta a producción). Las variables ya definidas en el sistema (Render,
Docker) tienen prioridad sobre el archivo. Las variables son las mismas que las de la API de C#.

Además de las de C#, Rust lee `WWWROOT_PATH`: la carpeta del sitio web (por defecto `wwwroot`, relativa a la
carpeta desde la que se arranca; en C# es la `wwwroot` de la API o `ASPNETCORE_WEBROOT`). En local,
`WWWROOT_PATH=../backend/ReSi.Api/wwwroot`. Si la carpeta no tiene `index.html`, la API funciona sin sitio, como
la de C#.

### Variables de entorno

| Variable | Por defecto | Qué es |
|---|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | (obligatorias) | Base, usuario y contraseña de PostgreSQL |
| `POSTGRES_HOST`, `POSTGRES_PORT` | `localhost`, `5432` | Servidor de PostgreSQL |
| `POSTGRES_SSL_MODE` | `Prefer` | `Disable`, `Allow`, `Prefer`, `Require` (Supabase), `VerifyCA` o `VerifyFull` |
| `POSTGRES_MAX_POOL` | `20` | Conexiones del pool (de 1 a 1000) |
| `JWT_SECRET` | (obligatoria) | Secreto de los tokens, de 32 caracteres o más; el mismo que la API de C# |
| `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_EXPIRES_HOURS` | `resi-api`, `resi-clients`, `72` | Emisor, audiencia y duración (de alumnos) del token |
| `PORT` o `API_PORT` | `5080` | Puerto (Render define `PORT`; tiene prioridad) |
| `CORS_ORIGINS` | `http://localhost:5173` | Orígenes permitidos, separados por comas |
| `SCHOOL_TIMEZONE` | `America/Argentina/Buenos_Aires` | Zona horaria de las escuelas (una zona que no existe vale UTC) |
| `META_DIARIA_RESIDUOS`, `XP_POR_CANJE`, `CANJE_EXPIRACION_MINUTOS` | `3`, `50`, `30` | Reglas del reciclaje |
| `VISION_API_URL`, `VISION_API_KEY` | (vacías) | Roboflow; sin `VISION_API_URL` se usa el validador simulado |
| `EXPO_ACCESS_TOKEN` | (vacía) | Token opcional para las notificaciones push |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | `admin`, (vacía) | Administrador inicial; sólo se crea si hay `ADMIN_PASSWORD` y el usuario no existe |
| `SEED_DEMO_DATA` | `false` | `true` carga una escuela demo si no hay escuelas |
| `UPLOADS_PATH` | `uploads` | Carpeta de las fotos subidas (`/uploads/...`) |
| `WWWROOT_PATH` | `wwwroot` | Carpeta del sitio web (sólo Rust; sin `index.html` la API va sin sitio) |
| `ENABLE_SWAGGER` | `false` | `true` publica Swagger UI en `/swagger` |
| `RUST_LOG` | `info,sqlx=warn,tower_http=info` | Filtro de los registros (`tracing`) |

La base de desarrollo es `resi_pruebas` en el PostgreSQL local:

```sql
CREATE DATABASE resi_pruebas;
```

## Ejecutar

```bash
cd backend-rust
cargo run
```

Al arrancar aplica las migraciones pendientes, carga los datos iniciales que falten (ver abajo), crea la
carpeta de `UPLOADS_PATH` y escucha en `API_PORT` (5090 en el `.env` local, para poder
correr a la vez la API de C# en el 5080). Probá http://localhost:5090/api/health.

### Probar la app móvil contra esta API

La app lee la URL de la API de `EXPO_PUBLIC_API_URL`; **si falta, usa producción** (`https://appre-si.onrender.com`),
y `mobile/.env` también apunta ahí. Para probar con la base local hay que definir la variable al arrancar Expo:

```powershell
# terminal 1, en backend-rust: la API con un administrador y una escuela demo en la base local
$env:ADMIN_PASSWORD = "una-clave-de-prueba"; $env:SEED_DEMO_DATA = "true"; cargo run
# terminal 2, en mobile: la app apuntando a la API local (la IP de tu PC en la red; ver `ipconfig`)
$env:EXPO_PUBLIC_API_URL = "http://192.168.0.15:5090"; npx expo start
```

Con el emulador de Android la dirección es `http://10.0.2.2:5090`, y con la versión web, `http://localhost:5090`.
No sirvas el sitio compilado de `wwwroot` desde la API local para probar: ese build también apunta a producción.

## Endpoints migrados

| Método y ruta | Qué hace | Límite |
|---|---|---|
| `GET /api/health` | Estado de la API y de la base (200 o 503) | general |
| `POST /api/auth/register` | Registro de alumno → `{ token, rol, usuario }` | acceso + general |
| `POST /api/auth/login` | Login de alumno → `{ token, rol, usuario }` | acceso + general |
| `POST /api/auth/admin/login` | Login del panel: token sólo en cookie HttpOnly | acceso + general |
| `GET /api/auth/admin/sesion` | ¿Hay sesión de admin? (401 sin sesión, 403 si es de alumno) | sin límite |
| `POST /api/auth/admin/logout` | Cierra la sesión (borra la cookie) → 204 | sin límite |
| `GET /api/public/escuelas` | Escuelas activas (por nombre) con sus cursos (por nombre), para el registro | general |
| `GET /api/public/avatares` | Avatares activos (por id), para el registro | general |
| `GET /api/me` | Perfil del alumno (racha vigente a hoy) | alumno + general |
| `GET /api/me/dashboard` | Pantalla de inicio: alumno, avatar activo, progreso de hoy, semana actual (lunes a viernes), pendientes de canje y estado del recreo | alumno + general |
| `PUT /api/me/push-token` | Guarda el token de notificaciones de Expo → 204 | alumno + general |
| `PUT /api/me/tema` | Guarda el tema: `claro`, `oscuro` o `sistema` → 204 | alumno + general |
| `GET /api/recreos/estado` | Estado del recreo de la escuela y el turno del alumno | alumno + general |
| `GET /api/entregas?estado=` | Historial del alumno (más nueva primero, hasta 200); antes vence las pendientes | alumno + general |
| `GET /api/entregas/{id}` | Una entrega del alumno (404 "problem details" si no existe o es de otro) | alumno + general |
| `POST /api/entregas` | Foto (`multipart/form-data`, campo `foto`, hasta 8 MB) → IA → `Pendiente` o `Rechazado` | alumno + general + escaneo |
| `POST /api/entregas/previsualizar` | **Nuevo, sólo en Rust.** Vista previa de la cámara: un cuadro chico (hasta 1 MB) → `{ estado, material, confianza, caja, mensaje }` con el recuadro del residuo y el aviso (`listo`, `acercar`, `alejar`, `pocoClaro`, `noReciclable`, `sinResiduo`, `error`). Consulta a la IA pero no guarda la foto ni crea entrega; fuera del recreo no consulta | alumno + general + 50 por minuto |
| `POST /api/entregas/{id}/canje` | Canje en el tacho por NFC o QR → `{ entrega, xpBanco, rachaActual, totalReciclajes }` | alumno + general |
| `GET /api/avatares` | Colección del alumno (por id), banco de XP y avatares activos que le faltan | alumno + general |
| `POST /api/avatares/{id}/invertir` | Invierte XP del banco (1 a 1.000.000) en un avatar de la colección → `{ resultado, avatar, xpBanco }` | alumno + general |
| `POST /api/avatares/{id}/activar` | Elige el avatar activo → 204 | alumno + general |
| `POST /api/avatares/desbloquear/{avatarId}` | Desbloquea un avatar pagando su costo → `{ xpBanco }` | alumno + general |
| `GET /api/grupos` | Grupos del alumno con su rol, cantidad de integrantes y último mensaje | alumno + general |
| `POST /api/grupos` | Crea un grupo en la escuela del alumno (queda como creador) | alumno + general |
| `GET /api/grupos/{id}` | Grupo con sus integrantes (por rol y por nombre) | alumno + general |
| `PUT /api/grupos/{id}` | Cambia nombre, descripción o imagen (administradores, o todos si el grupo lo permite) | alumno + general |
| `POST /api/grupos/{id}/imagen` | Imagen propia (`multipart/form-data`, campo `imagen`, hasta 8 MB) | alumno + general |
| `PUT /api/grupos/{id}/permisos` | Si los miembros pueden editar el grupo → 204 (administradores) | alumno + general |
| `POST /api/grupos/{id}/miembros` | Suma a un alumno activo de la escuela por su usuario (administradores) | alumno + general |
| `DELETE /api/grupos/{id}/miembros/{estudianteId}` | Expulsar (administradores) o salir (uno mismo) → 204; al creador no | alumno + general |
| `PUT /api/grupos/{id}/miembros/{estudianteId}/rol` | `Administrador` o `Miembro` → 204 (administradores; el creador no cambia) | alumno + general |
| `GET /api/grupos/{id}/mensajes?despuesDe=` | Últimos 100 mensajes (o los posteriores a un id), del más viejo al más nuevo | alumno + general |
| `POST /api/grupos/{id}/mensajes` | Envía un mensaje y avisa por push al resto de los integrantes | alumno + general |
| `GET /api/admin/estadisticas` | Totales (escuelas, alumnos, tachos, grupos), entregas por estado, reciclajes por material y ranking de escuelas | admin + general |
| `GET /api/admin/escuelas` | Escuelas (por nombre) con la cantidad de cursos, recreos y tachos | admin + general |
| `GET /api/admin/escuelas/{id}` | Una escuela con sus cursos, recreos y tachos | admin + general |
| `POST /api/admin/escuelas` | Crea una escuela → `{ id }` | admin + general |
| `PUT /api/admin/escuelas/{id}` | Cambia nombre, dirección y si está activa → 204 | admin + general |
| `DELETE /api/admin/escuelas/{id}` | Borra una escuela sin alumnos (con sus cursos, recreos y tachos) → 204 | admin + general |
| `POST /api/admin/escuelas/{escuelaId}/cursos` | Agrega un curso → `{ id }` (409 si ya existe) | admin + general |
| `DELETE /api/admin/cursos/{id}` | Borra un curso sin alumnos → 204 | admin + general |
| `POST /api/admin/escuelas/{escuelaId}/recreos` | Agrega un recreo → `{ id }` | admin + general |
| `PUT /api/admin/recreos/{id}` | Cambia un recreo → 204 | admin + general |
| `DELETE /api/admin/recreos/{id}` | Borra un recreo → 204 | admin + general |
| `GET /api/admin/tachos?escuelaId=` | Tachos (por escuela y ubicación) con su cantidad de canjes | admin + general |
| `POST /api/admin/tachos` | Crea un tacho; los códigos que no vienen se generan al azar → `{ id, nfcToken, qrCodigo }` | admin + general |
| `PUT /api/admin/tachos/{id}` | Cambia un tacho (los códigos, sólo si vienen) → 204 | admin + general |
| `POST /api/admin/tachos/{id}/regenerar` | Códigos NFC y QR nuevos → `{ nfcToken, qrCodigo }` | admin + general |
| `DELETE /api/admin/tachos/{id}` | Borra el tacho, o lo desactiva si tiene entregas → 204 | admin + general |
| `GET /api/admin/estudiantes?escuelaId=&buscar=` | Alumnos (por nombre, hasta 500), por escuela y por nombre o usuario | admin + general |
| `PUT /api/admin/estudiantes/{id}/activo?valor=` | Activa o desactiva a un alumno → 204 | admin + general |
| `PUT /api/admin/estudiantes/{id}/password` | Contraseña nueva (6 a 100 caracteres) → 204 | admin + general |
| `GET /api/admin/entregas?escuelaId=&estado=&pagina=` | Auditoría: 50 entregas por página, la más nueva primero → `{ total, pagina, items }` | admin + general |
| `GET /api/admin/avatares` | Todos los avatares (por id), también los inactivos | admin + general |
| `POST /api/admin/avatares` | Crea un avatar con los nombres de sus 4 etapas → `{ id }` | admin + general |
| `PUT /api/admin/avatares/{id}` | Cambia un avatar → 204 | admin + general |
| `GET /api/admin/grupos` | Grupos (el más nuevo primero) con su escuela y la cantidad de integrantes y mensajes | admin + general |
| `DELETE /api/admin/grupos/{id}` | Borra un grupo con sus integrantes y mensajes → 204 | admin + general |
| `GET /api/admin/hora-servidor` | Hora del servidor → `{ utc, local, zona }` | admin + general |
| `GET /instalar/ReSi.mobileconfig` | Perfil de iOS que agrega la app a la pantalla de inicio (descarga) | general |
| `GET /.well-known/assetlinks.json` | Verificación de la app de Android (sólo con el sitio) | sin límite |
| `GET /uploads/...` | Fotos de entregas y de grupos guardadas en `UPLOADS_PATH` | sin límite |
| `GET /...` (sitio) | Archivos del sitio (`WWWROOT_PATH`) y navegación: `index.html` o `app/index.html` (sólo con el sitio) | sin límite (un archivo que no existe: general) |
| `GET /swagger`, `/swagger/v1/swagger.json` | Swagger UI y documento OpenAPI (sólo con `ENABLE_SWAGGER=true`) | sin límite |

"Alumno": sin sesión 401, con sesión de admin 403. Como en ASP.NET, eso se revisa **antes** del límite de
frecuencia (un pedido sin sesión no consume el cupo) y antes de leer el cuerpo. Lo que en ASP.NET resuelve el
ruteo va **antes** de la sesión y responde sin cuerpo, en este orden: un método que la ruta no tiene (405,
aunque el id no sea un número); en las rutas que reciben un archivo (`POST /api/entregas` y
`POST /api/grupos/{id}/imagen`), un pedido con otro Content-Type que no sea `multipart/form-data` (415; ASP.NET
le infiere `[Consumes]` a la acción por recibir un `IFormFile`); y un parámetro de ruta (`{id}`, `{avatarId}`,
`{estudianteId}`) que no es un entero (404). Sin Content-Type el pedido sí pasa y, con sesión, responde que falta
el archivo. Un formulario que no se puede leer (sin `boundary`, cortado o más grande que el límite) da 400 de
validación con clave vacía y el mensaje de .NET (`"Failed to read the request form. ..."`), como MVC; si el
`Content-Length` ya pasa el límite, ni se lee. El límite es 8 MB + 64 KB para la foto de una entrega y
30.000.000 bytes (el de Kestrel) para el resto: un JSON más grande responde 413 sin cuerpo.

**Reglas portadas:** progresión de avatares (`services/progresion.rs`: 4 etapas × 2 niveles, costo
`100 + 50·(nivel-1)` XP) y estado del recreo (`services/recreos.rs`: recreo en curso, próximo en los 7 días
siguientes, minutos redondeados hacia arriba), todo con la hora local de `SCHOOL_TIMEZONE`. Las horas de los
recreos salen como `TimeOnly` de .NET (`10:30:00`) y `horaServidor` como fecha local sin zona.

**Reglas portadas en la Etapa 3:**
- *Foto* (`services/entregas.rs`): máximo 5 pendientes sin canjear (409); fuera del recreo se guarda una entrega
  `Rechazado` y se responde 422 con ella; la foto se valida por su firma (JPG, PNG o WebP, hasta 8 MB) y se
  guarda en `uploads/entregas/{uuid}.ext` (`services/archivos.rs`); después la IA decide `Pendiente` (vence a
  los `CANJE_EXPIRACION_MINUTOS`) o `Rechazado`.
- *IA* (`services/vision.rs`): con `VISION_API_URL` vacío, el validador simulado de C# (800 ms, una foto de
  menos de 5000 bytes se rechaza, si no un material al azar con 0.9); si no, Roboflow (campo `file`, `api_key`
  y `confidence=10` en la URL, 20 s), con el mismo umbral (0.25), lista de no reciclables y nombres de
  materiales. La clave nunca sale en los registros.
- *Canje* (`services/entregas.rs` y `services/codigo_tacho.rs`): códigos normalizados (sin espacios, `:` ni
  `-`, en mayúsculas); primero el código del método elegido y después el otro; sólo tachos activos de la
  escuela del alumno. Suma `XP_POR_CANJE`, un reciclaje y la racha del día (`services/racha.rs`). Corre en una
  transacción que bloquea al alumno y a la entrega: dos canjes simultáneos de la misma entrega dan la
  experiencia una sola vez.
- *Límite de escaneo:* 6 fotos por minuto por alumno (en C# es un token bucket; acá una ventana fija de 6
  por minuto), además del general.
- Las fotos guardadas se sirven en `/uploads/...` (Etapa 6).

**Reglas portadas en la Etapa 4:**
- *Avatares* (`services/avatares.rs`): la colección va por id de la fila; los bloqueados son los avatares
  activos que el alumno no tiene, sin orden (como la consulta de C#). Invertir: 404 si el avatar no es de la
  colección, después "No tenés suficiente XP en el banco" y "Este avatar ya está completo" (400); la XP que
  sobra al llegar al nivel 8 queda en el banco. Desbloquear: 404 si no existe o está inactivo, 409 si ya lo
  tiene y 400 si no alcanza la XP. Lo que gasta XP corre en una transacción que bloquea al alumno: dos pedidos
  a la vez no gastan la misma XP.
- *Grupos* (`services/grupos.rs`): para todo lo de un grupo hay que ser integrante (si no, 404 como si no
  existiera). Editar e imagen: administradores (el creador también lo es) o cualquiera si
  `miembrosPuedenEditar`; permisos, sumar integrantes y roles: sólo administradores (si no, 403 sin cuerpo).
  Los integrantes salen por rol (creador, administradores, miembros) y después por nombre con la comparación
  de textos de .NET (ICU, cultura invariante, la que tiene la API de C# en el servidor: "ana" antes que
  "Beto", "angel" antes que "Ángel"); los de igual nombre, en orden de id. La lista de grupos del alumno sale
  sin orden, como en C#. Usuario a sumar: recortado y en minúsculas, activo y de la misma escuela.
- *Mensajes*: el texto se guarda recortado; se leen los últimos 100 (o los de id mayor a `despuesDe`). El
  parámetro se lee como en ASP.NET: sin distinguir mayúsculas en el nombre, vale el primero si viene repetido,
  vacío o con espacios es como si no viniera, y acepta los formatos de .NET (`+5`, ` 5 `, hexadecimal `0x10`).
- *Push* (`services/push.rs`): a Expo (`EXPO_ACCESS_TOKEN` opcional, como `Authorization: Bearer`), en segundo
  plano (no demora la respuesta), sólo a tokens `ExponentPushToken…`/`ExpoPushToken…`: al sumar a alguien
  ("Te sumaron al grupo …") y al resto de los integrantes con cada mensaje ("{autor}: {texto}"). Si Expo
  falla queda en el registro, sin los tokens.

**Reglas portadas en la Etapa 5** (`services/admin.rs`):
- *Panel*: sin sesión 401 y con sesión de alumno 403, sin cuerpo; la sesión puede venir en la cookie del panel
  (y entonces, para cambiar datos, con `X-ReSi-Csrf: 1`). Como el resto, primero la sesión y después el límite
  general (120 por minuto por administrador). Las consultas copian la forma de las que arma EF Core (subconsultas,
  `LIMIT` antes de los `JOIN`): así las filas empatadas en el `ORDER BY` salen en el mismo orden que en C#.
- *Escuelas*: nombre obligatorio (hasta 200) y dirección (hasta 300), recortados; activa por defecto. La
  dirección vacía vale, pero `null` o ausente da "The Direccion field is required." (en C# es `string` sin `?`
  y ASP.NET le agrega `[Required]` con textos vacíos permitidos). No se borra una escuela con alumnos ("…desactivala
  en lugar de borrarla", 400); si tiene un tacho con entregas la base lo impide (500, como en C#). El detalle ordena
  los cursos por nombre (ICU, como .NET), los recreos por turno y hora de inicio y los tachos por ubicación; los
  empates quedan en el orden en que los trae la base.
- *Cursos*: nombre obligatorio de hasta 20 (cuentan los espacios de antes de recortar); 409 "El curso ya existe"
  (distingue mayúsculas); no se borra un curso con alumnos (400).
- *Recreos*: las horas se leen como `TimeOnly` de System.Text.Json (`9:5`, `10:20:30.5`, hasta 7 decimales;
  `24:00`, con espacios o con días es un JSON inválido); el fin tiene que ser posterior al inicio (400; al editar,
  primero el 404). Días sin repetir y entre 0 y 6: si no vienen o vienen vacíos, de lunes a viernes; si todos están
  fuera de rango, queda sin días. Turno `Manana` y modalidad `Normal` por defecto.
- *Tachos*: un código que no viene o viene en blanco se genera al azar (`NFC-` y `RESI-TACHO-` + 24 hexadecimales
  en mayúsculas); "Escuela inválida" (400) al crear en una escuela que no existe. Un código repetido da 409 "El
  token NFC o el código QR ya existen", y también editar hacia una escuela que no existe (como en C#: es la misma
  falla de la base). Al borrar, un tacho con entregas se desactiva.
- *Alumnos*: la búsqueda es `ILIKE '%texto%' ESCAPE ''`, como `EF.Functions.ILike` de Npgsql (la barra invertida
  es una letra más; `%` y `_` siguen siendo comodines). `valor` se lee como el `bool` de ASP.NET: sin él es
  `false`; vacío o inválido, 400. La contraseña nueva se guarda con BCrypt.
- *Auditoría*: 50 por página; `pagina` se devuelve como vino (menor que 1 es la primera) y `estado` se lee como
  enum de ASP.NET. Con una página enorme el salto da negativo y la base lo rechaza (500, igual que en C#).
- *Avatares*: exactamente 4 nombres de etapa (400 "Debe indicar el nombre de las 4 etapas"; al editar, primero el
  404), y alguno puede ser `null`. Clave recortada y en minúsculas como `ToLowerInvariant` de .NET (letra por
  letra; la `İ` queda igual); un costo negativo queda en 0.
- *Grupos*: borrar un grupo borra sus mensajes (que no tienen clave foránea) y sus integrantes, en una
  transacción.
- *Hora del servidor*: `utc` con `Z`, `local` sin zona (la de `SCHOOL_TIMEZONE`) y `zona` con su nombre IANA.

**Reglas portadas en la Etapa 6:**
- *Orden de las capas* (`routes/mod.rs`), como el `Program.cs` de C#: primero Swagger, después los archivos del
  sitio y las fotos (sin las cabeceras de seguridad generales, sin CORS y sin límite), después las cabeceras de
  seguridad, CORS, anti-CSRF, sesión, límites y rutas. Las cabeceras de seguridad no pisan las que puso el
  handler (como en C#, que las agrega antes de llamar al resto).
- *Archivos* (`middleware/archivos.rs`), como `StaticFileMiddleware`: sólo `GET` y `HEAD`; `ETag` (la fecha de
  modificación en ticks de Windows, en segundos, XOR el largo, en hexadecimal), `Last-Modified` y
  `Accept-Ranges: bytes`; `If-Match`, `If-None-Match` (las dos con comparación fuerte, como ASP.NET),
  `If-Modified-Since` e `If-Unmodified-Since` (304 y 412); un solo rango (206 o 416; varios rangos o un rango
  inválido dan el archivo entero; no se revisa la unidad) e `If-Range`. No se sirven los archivos que empiezan
  con punto ni los ocultos o de sistema, ni nada fuera de la carpeta. El tipo sale de la tabla de .NET
  (`utils/tipos_mime.rs`, 382 extensiones); una extensión que no está da 404.
- *Sitio* (`handlers/sitio.rs`), como `SitioWeb.cs`: los archivos llevan `X-Content-Type-Options`, la CSP del
  sitio, `Referrer-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy`; lo que empieza con `/app` puede
  ir en un marco del mismo sitio (`SAMEORIGIN`), el resto no (`DENY`); `/admin…` lleva `X-Robots-Tag`;
  `/app/sw.js`, `Service-Worker-Allowed: /`; HSTS sólo detrás de HTTPS (`X-Forwarded-Proto`). El caché: un año
  (`immutable`) para `/assets/` y `/app/_expo/static/` (llevan hash), `no-cache` para las páginas y los
  `.html`, `.js`, `.css` y `.webmanifest`, y un día para el resto. El `.apk` se
  descarga como `ReSi.apk` y tiene otros tipos propios (`.webmanifest`, `.wasm`, `.glb`, fuentes, `.webp`).
- *Navegación*: una ruta que no parece un archivo (su último segmento no tiene un punto seguido de algo) y no es
  de la API (`/api`, `/uploads`, `/swagger`) responde `app/index.html` si empieza con `/app` y si no
  `index.html`, sin límite; con otro método que no sea `GET` o `HEAD`, 404. Por eso, **con el sitio, el ruteo ya
  no responde 405 ni 415** (como en ASP.NET, donde la navegación acepta cualquier método): un método o un
  Content-Type que no corresponden dan 404 sin cuerpo. Un pedido que no llega a ninguna ruta (o la ruta no
  acepta el método) consume el límite general, salvo la navegación.
- *Fotos subidas*: `/uploads/...` desde `UPLOADS_PATH`, con la tabla de tipos de .NET por defecto y sin
  cabeceras de seguridad ni CORS (como en C#).
- *Perfil de iOS* (`handlers/instalar.rs`): el mismo plist que C#, con la URL
  `{esquema}://{host}/app/?origen=ios` (el esquema de `X-Forwarded-Proto`) y el ícono
  `app/iconos/apple-touch-icon.png` del sitio en base64 (sin sitio, sin ícono); `no-store`, descarga como
  `ReSi.mobileconfig`.
- *Swagger* (`handlers/swagger.rs`): en las mismas direcciones que Swashbuckle (`/swagger` y `/swagger/`
  redirigen a `index.html`; `/swagger/v1/swagger.json`; otro documento da 404), con Swagger UI incluido en el
  ejecutable (no se descarga nada al compilar) y el esquema `Bearer` para probar con un token.
- *Datos iniciales* (`services/semillas.rs`), como `Seeder.cs`: los tres avatares si no hay ninguno; el
  administrador `ADMIN_USERNAME` si hay `ADMIN_PASSWORD` y no existe (BCrypt, nombre "Administrador"); y la
  escuela demo con cursos, recreos y tachos si `SEED_DEMO_DATA=true` y no hay escuelas.
- *Kestrel*: una ruta con un carácter nulo (`%00`) da 400 sin cuerpo y cierra la conexión. Los `%XX` se
  decodifican como Kestrel (salvo `%2F`) y se quitan los segmentos `.` y `..` antes de buscar un archivo.
- *CORS*: sólo es preflight un `OPTIONS` con `Origin` y `Access-Control-Request-Method`; otro `OPTIONS` sigue al
  ruteo (405, o 404 con el sitio). `Vary: Origin` sólo con un origen permitido y más de un origen en
  `CORS_ORIGINS`, como ASP.NET.

**JSON de los pedidos** (todos los endpoints, `utils/json_web.rs` y `utils/enumeracion.rs`): se lee como
System.Text.Json en MVC: los nombres de las propiedades sin distinguir mayúsculas (`"Xp"`, `"XP"`), los números
también escritos como texto (`"10"`) y los enums como `Enum.TryParse` (nombre sin distinguir mayúsculas ni
espacios alrededor, número como texto o varios nombres separados por comas). `[Required]` y `[StringLength]` se
revisan los dos, como ASP.NET: un texto vacío da los dos mensajes; uno que falta, sólo el de obligatorio. En
`errors` los campos salen en el orden de ASP.NET, que los guarda (`ModelStateDictionary`) ordenados por el largo
del nombre y después alfabéticamente sin distinguir mayúsculas: en el registro, `Password`, `Username`,
`NombreCompleto`; en la auditoría, `estado`, `pagina`, `escuelaId`.

## Autenticación

- **JWT HS256** con el mismo emisor, audiencia, secreto (`JWT_SECRET`) y nombres de claims que C#: un token
  emitido por cualquiera de las dos APIs funciona en la otra (las sesiones abiertas de la app no se cortan al
  cambiar de API). Alumnos: 72 h (`JWT_EXPIRES_HOURS`); panel: 8 h.
- **Contraseñas BCrypt** (costo 11, formato `$2a$`, igual que BCrypt.Net): los hashes que ya hay en la base
  sirven, y los que crea Rust también los acepta C#. Si el usuario no existe se verifica igual contra un hash
  de relleno, así el tiempo de respuesta no delata qué usuarios existen.
- **Panel:** cookie `resi_admin` (local) o `__Host-resi_admin` (HTTPS, detectado por `X-Forwarded-Proto`),
  HttpOnly + SameSite=Strict. Todo pedido que modifica datos con esa cookie debe traer `X-ReSi-Csrf: 1`.
- **Límites:** `acceso` 30/min por IP y `general` 120/min por usuario o IP, con el mismo mensaje 429 que C#. El
  429 y el 403 anti-CSRF van con `Content-Type: application/json` sin charset, como los escribe C#.
  La IP sale del último valor de `X-Forwarded-For` (el que agrega el proxy de Render).
- Sin sesión, una ruta protegida responde **401 sin cuerpo** con `WWW-Authenticate: Bearer`; con otro rol,
  **403 sin cuerpo** (igual que `[Authorize]` de ASP.NET). Si el pedido traía un token que no sirve, la
  cabecera dice `Bearer error="invalid_token"` y, como ASP.NET, el motivo (`error_description`: firma,
  vencimiento, emisor o audiencia).
- Los errores de validación (400) y el 415 de un cuerpo que no es JSON van con
  `Content-Type: application/problem+json`, como ASP.NET (el 415 de la foto va sin cuerpo; ver arriba).
- CORS: el preflight responde 204 y devuelve el método y las cabeceras que pidió el navegador.
- En las pruebas de integración (`tests/comun`) la API arranca sin sitio, para que las rutas den los 405 y 415
  de siempre; `tests/sitio.rs` arma un sitio de prueba en una carpeta temporal.

## Diferencias conocidas con la API de C#

Ningún cliente (app ni panel) depende de estas diferencias:

- En los errores de validación ASP.NET agrega `traceId` (identificador de diagnóstico); Rust no.
- Un cuerpo que no se puede leer como JSON (roto, vacío o con un tipo equivocado) da 400 en las dos, pero
  ASP.NET usa el mensaje de System.Text.Json (con línea y posición) y agrega `"req"`; Rust da un mensaje propio
  en `"$"`.
- ASP.NET acepta las rutas con barra final (`/api/me/`) y sin distinguir mayúsculas (`/API/ME`); Rust sólo la
  ruta exacta, que es la que usan los clientes (lo demás da 404).
- Axum responde `HEAD` en las rutas `GET`, así que el 405 dice `Allow: GET,HEAD` (ASP.NET: `Allow: GET`).
- Un error 500 inesperado: ASP.NET lo devuelve sin cuerpo; Rust con `{ "mensaje": ... }`. Pasa, por ejemplo, con
  el token vigente de un alumno que se borró.
- Canje con `metodo` numérico que no es 0 (NFC) ni 1 (QR), por ejemplo `5`: ASP.NET lo acepta, lo trata como QR
  y, si el código coincide, guarda `"5"` en `MetodoValidacion`; Rust lo rechaza con 400 de validación. La app
  sólo manda `"NFC"` o `"QR"`.
- Cambio de rol en un grupo con un valor que no es 1 (Administrador) ni 2 (Miembro), por ejemplo `5`, `"5"`, `-1`
  o `"Administrador, Miembro"` (que .NET suma y toma como 3): ASP.NET responde 204 y guarda el número como texto
  en `GrupoMiembros.Rol`; Rust lo rechaza con 400 de validación y no cambia el rol. La app sólo manda
  `"Administrador"` o `"Miembro"`.
- Turno o modalidad de un recreo del panel con un número que no es de la enumeración, por ejemplo `turno: 5`,
  `modalidad: 7` o `turno: "-1"`: ASP.NET responde 200 y guarda el número como texto en `Recreos`; Rust lo
  rechaza con 400 de validación y no crea el recreo. El panel sólo manda `"Manana"`/`"Tarde"` y
  `"Normal"`/`"Taller"`.
- Un cuerpo de más de 30 MB da 413 sin cuerpo en las dos, pero el de ASP.NET (lo arma Kestrel) no lleva las
  cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`); Rust las manda en
  todas sus respuestas.
- Con el sitio, un `HEAD` a una ruta `GET` de la API: ASP.NET cae en la navegación y da 404; Rust responde como
  el `GET` (es la misma diferencia del `HEAD` de arriba).
- Swagger (sólo para desarrollo, `ENABLE_SWAGGER=true`): Swagger UI viene de otro paquete (utoipa-swagger-ui), con
  otro HTML y otros recursos, y esos archivos van sin `Cache-Control`, `ETag` ni `Vary`; el documento lo arma
  utoipa (OpenAPI 3.1.0, con descripciones propias) en lugar de Swashbuckle (3.0.4), con las mismas rutas y
  métodos; y no hay versión YAML (`/swagger/v1/swagger.yaml` da 404).

## Base de datos y migraciones

- Están en `migrations/` (SQL versionado, se incluyen en el ejecutable al compilar).
- `0001_esquema_inicial.sql` reproduce exactamente el esquema que crea EF Core; `0002_tema_preferido.sql`
  agrega la columna `TemaPreferido`.
- Todo usa `IF NOT EXISTS`: sobre una base que ya creó la API de C# (como producción) **no cambia nada ni
  borra datos**; sólo registra las migraciones en la tabla `_sqlx_migrations`. La tabla
  `__EFMigrationsHistory` de C# no se toca, así se puede volver a la API de C# en cualquier momento.
- Cada conexión del pool usa `plan_cache_mode = force_custom_plan`: PostgreSQL planifica cada consulta con los
  valores del pedido, como con Npgsql (que no prepara las consultas). sqlx sí las prepara y, desde la sexta vez,
  PostgreSQL puede pasar a un plan genérico que desempata distinto las filas iguales en el `ORDER BY` (se vio en la
  auditoría del panel, con entregas de la misma fecha).

## Pruebas

```bash
cargo fmt --check
cargo check --all-targets
cargo clippy --all-targets -- -D warnings
cargo test
```

- **Unitarias** (`src/`, dentro de cada módulo): configuración, fechas y números con el formato de .NET, textos,
  JSON, validaciones, contraseñas y tokens, progresión de avatares, recreos, racha, límites de frecuencia,
  archivos estáticos (ETag, condiciones y rangos), tabla de tipos MIME y ruta de Kestrel.
- **De integración** (`tests/`, contra PostgreSQL y el router completo, sin abrir puertos): `auth`, `estudiantes`,
  `publico`, `entregas`, `avatares`, `grupos`, `admin`, `salud` (cabeceras, CORS, 404 y OpenAPI), `sitio` (archivos,
  navegación, perfil de iOS y Swagger), `semillas` (datos iniciales), `vision` y `base_de_datos` (conexión, pool y
  migraciones).
- **De compatibilidad con la app y el panel:** `scripts/comparar.mjs` (ver abajo) manda los mismos pedidos a la
  API de C# y a la de Rust y compara código, cabeceras y JSON.

Las pruebas de integración usan la base del `.env` y **se niegan a correr si `POSTGRES_HOST` no es local**.
Cada prueba crea su propia escuela, curso, avatar y usuarios, y los borra al terminar. Las de grupos levantan
un servidor local que hace de Expo (nunca se llama al servicio real) y revisan cada notificación.

> Si en Windows aparece `LNK1105: no se puede cerrar el archivo`, es el antivirus revisando el `.exe` mientras
> se compila: volvé a ejecutar el comando, o agregá la carpeta `backend-rust\target` a las exclusiones de
> Windows Defender. El mismo antivirus a veces retiene un `.exe` recién compilado al ejecutarlo (el proceso
> queda con un solo hilo y no arranca): esperá o recompilá.

## Comparar con la API de C#

`scripts/comparar.mjs` levanta las dos APIs a la vez contra la **misma base local** (C# en el 5091, Rust en
el 5090, con el mismo `JWT_SECRET`), crea datos de prueba (escuelas, cursos, avatares, alumnos, recreos y
entregas, grupos, tachos), manda los mismos pedidos a las dos y compara código HTTP, cabeceras relevantes y JSON. Al terminar
borra los datos que creó y apaga las dos APIs.

```bash
cargo build                      # en backend-rust
dotnet build backend/ReSi.Api    # en la raíz del repo
# credenciales sólo por variables de entorno (no se leen archivos .env):
export POSTGRES_PASSWORD=...  JWT_SECRET=...   # POSTGRES_USER, POSTGRES_PORT y COMPARAR_DB son opcionales
node backend-rust/scripts/comparar.mjs
```

- Sólo corre contra un PostgreSQL local y contra `resi_ef_copia` (por defecto), `resi_ef_ref` o `resi_pruebas`.
- Cada API arranca en su propia carpeta (`target/comparacion/`) con un `.env` vacío: la de C# busca un `.env`
  hacia arriba y, desde el repo, encontraría el de la raíz (producción). Tampoco reciben las claves de
  servicios externos (Roboflow, Expo, admin). Los registros de cada API quedan en `target/comparacion/*/api.log`.
- Termina con código 0 si no hay diferencias nuevas; las diferencias conocidas (de arriba) se marcan con `≈`.
- La Etapa 6 levanta un segundo par (C# en el 5093, Rust en el 5092) con el sitio de `backend/ReSi.Api/wwwroot`,
  Swagger, dos orígenes de CORS, fotos de prueba en `target/comparacion/sitio-uploads` y un administrador inicial
  por API (`<marca>_cs` y `<marca>_rs`, con una contraseña al azar de esa corrida, que se borran al final). Los
  administradores entran cruzados: el que creó una API inicia sesión en la otra. El primer par sigue sin sitio.
  `COMPARAR_SOLO=6` corre sólo esa parte.
- `COMPARAR_SOLO=5` corre sólo las pruebas del panel (después de registrar a los alumnos). `COMPARAR_SQL=1` hace
  que la API de C# anote en su `api.log` el SQL que arma EF Core, para copiar la forma de sus consultas.
- En Windows, de vez en cuando la API de Rust no arranca con `os error 10048` (puerto en uso) aunque el
  script acababa de comprobar que el 5090 estaba libre. No se encontró qué lo ocupa; volver a correr alcanza.
- El Web Shield de Avast/AVG puede marcar como "contenido malicioso" (falso positivo) las respuestas de
  `http://127.0.0.1:5090/api/entregas` y `:5091` y bloquearlas: responde él un 403 con su propio JSON o corta la
  conexión, y la comparación muestra diferencias que no son de las APIs. Hace falta una excepción para
  `127.0.0.1` en el antivirus (lo decide quien administra la máquina).

## Compilación y despliegue

### Compilar

```bash
cargo build --release --locked
```

Genera `target/release/resi-api` (`resi-api.exe` en Windows): un solo ejecutable que ya incluye las migraciones
y Swagger UI. Sólo necesita las variables de entorno y, si se quiere servir el sitio, la carpeta de `WWWROOT_PATH`.
Al arrancar aplica las migraciones pendientes, carga los datos iniciales que falten y escucha en `PORT`/`API_PORT`.

### Docker y Render

El `Dockerfile` está en esta carpeta, pero su contexto es **la raíz del repo**, porque la imagen también lleva el
sitio web de `backend/ReSi.Api/wwwroot`. `Dockerfile.dockerignore` deja entrar al contexto sólo lo necesario (nada de
`.env`, `node_modules` ni `target`).

```bash
# desde la raíz del repo
docker build -f backend-rust/Dockerfile -t resi-api-rust .
docker run --rm -p 5090:5090 --env-file backend-rust/.env -e POSTGRES_HOST=host.docker.internal resi-api-rust
```

En Render, un servicio de tipo Docker con **Dockerfile Path** `backend-rust/Dockerfile` y **Docker Build Context
Directory** `.` (la raíz). Las variables son las de la tabla de arriba; Render define `PORT` solo. La imagen ya trae
`WWWROOT_PATH=/app/wwwroot` y `UPLOADS_PATH=/app/uploads` (en Render gratis el disco se borra en cada despliegue,
igual que con la API de C#). El proceso corre sin privilegios (usuario `app`).

> La imagen se construyó con Docker (182 MB) y se probó contra una base local (nunca contra Supabase): arranca como
> usuario `app`, aplica las migraciones y responde `/api/health`, el sitio, `assetlinks.json`, el perfil de iOS, Swagger
> y `/api/public/avatares`. El binario release pasó además la comparación con C#.

### Pasar de C# a Rust

Esta carpeta no cambia nada del servicio que hoy corre en Render. El cambio es una decisión aparte, y conviene
saber que:

- Rust usa **la misma base** y las mismas variables que C#. Sus migraciones son `IF NOT EXISTS`: no borran ni
  reinician nada, sólo agregan lo que falta (la columna `TemaPreferido`) y crean la tabla `_sqlx_migrations`. La
  tabla `__EFMigrationsHistory` de C# no se toca.
- **Ojo con Supabase:** al arrancar contra una base que todavía no tiene la columna `TemaPreferido`, Rust la agrega
  solo (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) y crea `_sqlx_migrations`. Es el mismo cambio que hoy está
  pendiente de aplicar en Supabase: decidilo antes de apuntar Rust a esa base.
- Con el mismo `JWT_SECRET`, las sesiones abiertas de la app siguen valiendo.
- **Volver a C# después de Rust falla si la base todavía no tiene la migración `AgregarTemaPreferido` de C#.** Probado
  en local con la copia del backup de Supabase: Rust agrega la columna `TemaPreferido`, pero no registra esa migración en
  `__EFMigrationsHistory`; al arrancar, C# intenta agregarla otra vez y muere con `42701: ya existe la columna
  "TemaPreferido"`. Con la fila cargada a mano en el historial (`INSERT INTO "__EFMigrationsHistory" ("MigrationId",
  "ProductVersion") VALUES ('20261218000000_AgregarTemaPreferido', '10.0.15')`) C# arranca bien, igual que si C#
  hubiera migrado primero.
  **Decisión:** desplegar primero la versión actual de C# en Render, para que aplique `TemaPreferido` y registre su
  migración en `__EFMigrationsHistory`, y recién después pasar a Rust. No se agrega ningún código en Rust que toque
  `__EFMigrationsHistory` ni se cargan filas a mano.
- La API de C# **no se elimina** hasta que se apruebe el reemplazo.
