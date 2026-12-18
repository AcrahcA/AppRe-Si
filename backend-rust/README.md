# backend-rust: la API de ReSí! en Rust

Reemplazo, módulo por módulo, de la API de C# (`backend/`). Mantiene **las mismas rutas, los mismos
JSON, los mismos códigos HTTP y la misma base PostgreSQL**, así la app y el panel no cambian.
La API de C# sigue siendo la oficial hasta que todos los módulos estén migrados y verificados.

| Etapa | Contenido | Estado |
|---|---|---|
| 0 | Base: configuración, pool de PostgreSQL, migraciones, errores, cabeceras, CORS, `/api/health` | ✅ |
| 1 | Autenticación (JWT compatible, BCrypt, cookie de admin, anti-CSRF, límites de frecuencia) | ✅ |
| 2 | `/api/public` y `/api/me` (perfil, pantalla de inicio, progresión, recreo, push y tema) | ✅ |
| 3 | Recreos y entregas (IA, fotos, canje NFC/QR) | pendiente |
| 4 | Avatares y grupos | pendiente |
| 5 | Panel de administración (`/api/admin`) | pendiente |
| 6 | Sitio web y PWA, push, perfil de iOS, Swagger UI, datos iniciales | pendiente |
| 7 | Pruebas completas, comparación con C# y documentación final | pendiente |

## Tecnologías

Rust 1.100 (edición 2024) · Axum 0.8 · Tokio · SQLx 0.9 (PostgreSQL) · Serde · Utoipa 6 (OpenAPI) ·
Tracing · Validator · tower-http (CORS y cabeceras) · chrono / chrono-tz · jsonwebtoken 12 (JWT HS256) ·
bcrypt (contraseñas).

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
| `middleware/` | Cabeceras de seguridad, CORS, anti-CSRF, autenticación (extractores por rol) y límites de frecuencia |
| `errors/` | Errores centralizados: `{ "mensaje": ... }` y validación con el formato de ASP.NET |
| `utils/` | Fechas con el formato de .NET, lectura del JSON y reglas de validación con los mensajes de ASP.NET |
| `docs.rs` | Documento OpenAPI en `/swagger/v1/swagger.json` |

## Instalación (Windows)

1. Visual Studio 2022 Build Tools con la carga de trabajo **Desarrollo para el escritorio con C++** (VCTools).
2. Rustup: `winget install Rustlang.Rustup` (instala `rustc`, `cargo`, `clippy` y `rustfmt`).
3. PostgreSQL local (para desarrollo y pruebas).

Comprobá: `rustc --version` y `cargo --version`.

## Configuración

Copiá `.env.example` como `.env` en esta carpeta y completalo. **Sólo se lee el `.env` de esta carpeta**
(no el de la raíz del repo, que apunta a producción). Las variables ya definidas en el sistema (Render,
Docker) tienen prioridad sobre el archivo. Las variables son las mismas que las de la API de C#.

La base de desarrollo es `resi_pruebas` en el PostgreSQL local:

```sql
CREATE DATABASE resi_pruebas;
```

## Ejecutar

```bash
cd backend-rust
cargo run
```

Al arrancar aplica las migraciones pendientes y escucha en `API_PORT` (5090 en el `.env` local, para poder
correr a la vez la API de C# en el 5080). Probá http://localhost:5090/api/health.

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

"Alumno": sin sesión 401, con sesión de admin 403. Como en ASP.NET, eso se revisa **antes** del límite de
frecuencia (un pedido sin sesión no consume el cupo) y antes de leer el cuerpo.

**Reglas portadas:** progresión de avatares (`services/progresion.rs`: 4 etapas × 2 niveles, costo
`100 + 50·(nivel-1)` XP) y estado del recreo (`services/recreos.rs`: recreo en curso, próximo en los 7 días
siguientes, minutos redondeados hacia arriba), todo con la hora local de `SCHOOL_TIMEZONE`. Las horas de los
recreos salen como `TimeOnly` de .NET (`10:30:00`) y `horaServidor` como fecha local sin zona.

## Autenticación

- **JWT HS256** con el mismo emisor, audiencia, secreto (`JWT_SECRET`) y nombres de claims que C#: un token
  emitido por cualquiera de las dos APIs funciona en la otra (las sesiones abiertas de la app no se cortan al
  cambiar de API). Alumnos: 72 h (`JWT_EXPIRES_HOURS`); panel: 8 h.
- **Contraseñas BCrypt** (costo 11, formato `$2a$`, igual que BCrypt.Net): los hashes que ya hay en la base
  sirven, y los que crea Rust también los acepta C#. Si el usuario no existe se verifica igual contra un hash
  de relleno, así el tiempo de respuesta no delata qué usuarios existen.
- **Panel:** cookie `resi_admin` (local) o `__Host-resi_admin` (HTTPS, detectado por `X-Forwarded-Proto`),
  HttpOnly + SameSite=Strict. Todo pedido que modifica datos con esa cookie debe traer `X-ReSi-Csrf: 1`.
- **Límites:** `acceso` 30/min por IP y `general` 120/min por usuario o IP, con el mismo mensaje 429 que C#.
  La IP sale del último valor de `X-Forwarded-For` (el que agrega el proxy de Render).
- Sin sesión, una ruta protegida responde **401 sin cuerpo** con `WWW-Authenticate: Bearer`; con otro rol,
  **403 sin cuerpo** (igual que `[Authorize]` de ASP.NET). Si el pedido traía un token que no sirve, la
  cabecera dice `Bearer error="invalid_token"` y, como ASP.NET, el motivo (`error_description`: firma,
  vencimiento, emisor o audiencia).
- Los errores de validación (400) y el 415 van con `Content-Type: application/problem+json`, como ASP.NET.
- CORS: el preflight responde 204 y devuelve el método y las cabeceras que pidió el navegador.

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

## Base de datos y migraciones

- Están en `migrations/` (SQL versionado, se incluyen en el ejecutable al compilar).
- `0001_esquema_inicial.sql` reproduce exactamente el esquema que crea EF Core; `0002_tema_preferido.sql`
  agrega la columna `TemaPreferido`.
- Todo usa `IF NOT EXISTS`: sobre una base que ya creó la API de C# (como producción) **no cambia nada ni
  borra datos**; sólo registra las migraciones en la tabla `_sqlx_migrations`. La tabla
  `__EFMigrationsHistory` de C# no se toca, así se puede volver a la API de C# en cualquier momento.

## Pruebas

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Las pruebas de integración usan la base del `.env` y **se niegan a correr si `POSTGRES_HOST` no es local**.
Cada prueba crea su propia escuela, curso, avatar y usuarios, y los borra al terminar.

> Si en Windows aparece `LNK1105: no se puede cerrar el archivo`, es el antivirus revisando el `.exe` mientras
> se compila: volvé a ejecutar el comando, o agregá la carpeta `backend-rust\target` a las exclusiones de
> Windows Defender. El mismo antivirus a veces retiene un `.exe` recién compilado al ejecutarlo (el proceso
> queda con un solo hilo y no arranca): esperá o recompilá.

## Comparar con la API de C#

`scripts/comparar.mjs` levanta las dos APIs a la vez contra la **misma base local** (C# en el 5091, Rust en
el 5090, con el mismo `JWT_SECRET`), crea datos de prueba (escuelas, cursos, avatares, alumnos, recreos y
entregas), manda los mismos pedidos a las dos y compara código HTTP, cabeceras relevantes y JSON. Al terminar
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
- En Windows, de vez en cuando la API de Rust no arranca con `os error 10048` (puerto en uso) aunque el
  script acababa de comprobar que el 5090 estaba libre. No se encontró qué lo ocupa; volver a correr alcanza.
