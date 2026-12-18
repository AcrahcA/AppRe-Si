# backend-rust: la API de ReSí! en Rust

Reemplazo, módulo por módulo, de la API de C# (`backend/`). Mantiene **las mismas rutas, los mismos
JSON, los mismos códigos HTTP y la misma base PostgreSQL**, así la app y el panel no cambian.
La API de C# sigue siendo la oficial hasta que todos los módulos estén migrados y verificados.

| Etapa | Contenido | Estado |
|---|---|---|
| 0 | Base: configuración, pool de PostgreSQL, migraciones, errores, cabeceras, CORS, `/api/health` | ✅ |
| 1 | Autenticación (JWT compatible, BCrypt, cookie de admin, anti-CSRF, límites de frecuencia) | pendiente |
| 2 | `/api/public` y `/api/me` (racha y progresión) | pendiente |
| 3 | Recreos y entregas (IA, fotos, canje NFC/QR) | pendiente |
| 4 | Avatares y grupos | pendiente |
| 5 | Panel de administración (`/api/admin`) | pendiente |
| 6 | Sitio web y PWA, push, perfil de iOS, Swagger UI, datos iniciales | pendiente |
| 7 | Pruebas completas, comparación con C# y documentación final | pendiente |

## Tecnologías

Rust 1.100 (edición 2024) · Axum 0.8 · Tokio · SQLx 0.9 (PostgreSQL) · Serde · Utoipa 6 (OpenAPI) ·
Tracing · Validator · tower-http (CORS y cabeceras) · chrono / chrono-tz.

## Arquitectura (`src/`)

| Carpeta | Responsabilidad |
|---|---|
| `config/` | Variables de entorno (mismos nombres y valores por defecto que la API de C#) |
| `database/` | Pool de conexiones, reintentos y migraciones |
| `routes/` | Tabla de rutas y capas (cabeceras, CORS, registro de pedidos) |
| `handlers/` | Capa HTTP: lee el pedido y arma la respuesta |
| `services/` | Lógica de negocio |
| `repositories/` | Consultas SQL parametrizadas (desde la Etapa 1) |
| `models/` | Entidades de la base (desde la Etapa 1) |
| `dtos/` | Formatos JSON de entrada y salida |
| `middleware/` | Cabeceras de seguridad, CORS (y autenticación desde la Etapa 1) |
| `errors/` | Errores centralizados: `{ "mensaje": ... }` y validación con el formato de ASP.NET |
| `utils/` | Utilidades (fechas con el formato JSON de .NET) |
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

> Si en Windows aparece `LNK1105: no se puede cerrar el archivo`, es el antivirus revisando el `.exe` mientras
> se compila: volvé a ejecutar el comando, o agregá la carpeta `backend-rust\target` a las exclusiones de
> Windows Defender.
