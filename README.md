# Re Sí! ♻️🦭

> 📘 **¿Primera vez?** Seguí la [Guía paso a paso de ejecución](GUIA_DE_EJECUCION.md).
> 🗂️ **¿Dónde está cada cosa?** Mirá [ESTRUCTURA.md](ESTRUCTURA.md).
> 📝 **¿Qué cambió?** Está todo en el [HISTORIAL.md](HISTORIAL.md).

Plataforma gamificada para que estudiantes de escuelas técnicas **separen residuos secos**.
El alumno saca una foto del residuo durante el recreo, una **IA** la valida, y al tirarlo en un
**tacho inteligente** (NFC o QR) libera **+50 XP** para hacer evolucionar sus avatares ecológicos.

| Parte | Tecnología | Carpeta |
|---|---|---|
| App móvil (alumnos) | Expo SDK 58 · React Native · TypeScript · expo-router · Lucide · diseño según Manual de Marca | [`mobile/`](mobile) |
| Panel web (administrador) | React 19 + Vite · Lucide | [`admin/`](admin) |
| API REST (oficial) | C# · ASP.NET Core (.NET 10 LTS) · Entity Framework Core · xUnit | [`backend/`](backend) |
| API REST (migrada a Rust; la oficial en Render sigue siendo la de C#) | Rust · Axum · Tokio · SQLx · Serde · Utoipa · jsonwebtoken · bcrypt | [`backend-rust/`](backend-rust) |
| Base de datos | PostgreSQL 17 (local, Docker o **Supabase**) | `docker-compose.yml` |
| Visión artificial | Modelo de detección entrenado, alojado en **Roboflow** (por API key) | `backend/ReSi.Api/Services/Vision/` |

<p align="center"><img src="docs/logos/logo-principal.svg" width="150" alt="Logo de ReSí!"></p>

---

> ¿Vas a seguir en otra computadora? Mirá [CONTINUAR_EN_OTRA_PC.md](CONTINUAR_EN_OTRA_PC.md).

## 1. Requisitos

| Herramienta | Versión | Para qué |
|---|---|---|
| [Node.js](https://nodejs.org) | **26.13.1 LTS** (ver `.nvmrc`) | App móvil y panel admin |
| [.NET SDK](https://dotnet.microsoft.com/download) | **10.0** | Backend C# |
| [PostgreSQL](https://www.postgresql.org/download/) **o** [Docker](https://www.docker.com/) | 17 | Base de datos |
| [Rust](https://rustup.rs) (y, en Windows, *Visual Studio Build Tools* con C++) | 1.100 | Sólo para la API en Rust (`backend-rust/`); opcional por ahora |
| App **Expo Go** en el celular | la última de la tienda | Probar la app sin compilar |
| Cuenta gratuita en [expo.dev](https://expo.dev) | — | Generar el APK con EAS Build |

Con [nvm](https://github.com/nvm-sh/nvm) podés usar la versión exacta de Node:

```bash
nvm install
```

```bash
nvm use
```

---

## 2. Estructura del repositorio

Resumen (el detalle carpeta por carpeta está en **[ESTRUCTURA.md](ESTRUCTURA.md)**):

```
AppRe-Si/
├── backend/        ← API REST en C# (controllers delgados + servicios de negocio + pruebas xUnit)
├── backend-rust/   ← API REST en Rust: migración de backend/ por etapas, mismos contratos (ver su README)
├── admin/          ← panel web del administrador (React + Vite)
├── mobile/         ← app de los alumnos (Expo / React Native)
├── docs/           ← logos (docs/logos: principal + variantes de color), mascota y PDF del servidor
├── .env.example    ← variables del backend y de la base
├── consigna.md     ← requisitos y reglas de la migración del backend a Rust
└── docker-compose.yml
```

---

## 3. Variables de entorno (`.env`)

Las claves **nunca** se suben al repo: los archivos `.env` están en `.gitignore`. Cada parte trae un `.env.example`.

```bash
cp .env.example .env
```

```bash
cp admin/.env.example admin/.env
```

```bash
cp mobile/.env.example mobile/.env
```

### `.env` (raíz) — backend y base de datos

| Variable | Descripción |
|---|---|
| `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | Conexión a PostgreSQL (local, Docker o [Supabase](GUIA_DE_EJECUCION.md#51-usar-supabase-base-de-datos-en-la-nube)) |
| `POSTGRES_SSL_MODE` / `POSTGRES_MAX_POOL` | Cifrado SSL (`Require` para Supabase) y máximo de conexiones |
| `API_PORT` | Puerto de la API (por defecto `5080`) |
| `JWT_SECRET` | Clave para firmar los tokens. **Mínimo 32 caracteres aleatorios** |
| `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_EXPIRES_HOURS` | Configuración del JWT |
| `CORS_ORIGINS` | Orígenes web permitidos (panel admin y Expo web), separados por coma |
| `SCHOOL_TIMEZONE` | Zona horaria usada para calcular los recreos (`America/Argentina/Buenos_Aires`) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Administrador que se crea solo al iniciar la API |
| `SEED_DEMO_DATA` | `true` crea una escuela demo con cursos, 2 tachos y un recreo de prueba **siempre abierto** |
| `VISION_API_URL` / `VISION_API_KEY` | Modelo entrenado en Roboflow y su API key. Vacío = validador simulado. Ver [sección 9](#9-visión-artificial-roboflow) |
| `CANJE_EXPIRACION_MINUTOS` | Minutos para validar en el tacho antes de que la entrega expire |
| `XP_POR_CANJE` | XP que libera cada canje (50) |
| `META_DIARIA_RESIDUOS` | Meta diaria que se muestra en el inicio (3) |
| `EXPO_ACCESS_TOKEN` | Opcional, sólo si activás "enhanced push security" en Expo |
| `UPLOADS_PATH` | Carpeta de las fotos subidas |

> La API de Rust usa **las mismas variables**, pero lee su propio `backend-rust/.env` (copiá `backend-rust/.env.example`) y
> nunca el de la raíz, que apunta a producción. Su base de desarrollo es una base local aparte (`resi_pruebas`).

Para generar un `JWT_SECRET` seguro:

```bash
openssl rand -base64 48
```

### `admin/.env`

```
VITE_API_URL=http://localhost:5080
```

> Desde la v3.2 ya no se usa: el panel le habla a la API por `/api` (en desarrollo lo reenvía Vite).

### `mobile/.env`

```
EXPO_PUBLIC_API_URL=http://192.168.0.15:5080
```

> ⚠️ Desde el celular **no** sirve `localhost`: poné la **IP de tu PC en la red Wi-Fi**
> (Windows: `ipconfig`, Linux/Mac: `ip a` o `ifconfig`). El celular y la PC tienen que estar en la misma red.
> Las variables `EXPO_PUBLIC_*` quedan dentro de la app compilada: **nunca** pongas secretos ahí.

---

## 4. Levantar todo en desarrollo

### 4.1 Base de datos

**Opción A — Docker (recomendado):**

```bash
docker compose up -d db
```

**Opción C — Supabase (en la nube):** ver [la guía](GUIA_DE_EJECUCION.md#51-usar-supabase-base-de-datos-en-la-nube).

**Opción B — PostgreSQL instalado:** creá el usuario y la base con los mismos datos del `.env`:

```bash
sudo -u postgres psql -c "CREATE USER resi_user WITH PASSWORD 'tu_clave';" -c "CREATE DATABASE resi OWNER resi_user;"
```

### 4.2 Backend (API REST C#)

```bash
cd backend
```

```bash
dotnet run --project ReSi.Api
```

Al arrancar, la API:
1. Lee el `.env` de la raíz.
2. Aplica las **migraciones** de Entity Framework (crea todas las tablas).
3. Carga los avatares (Tomate, Mariposa, Hornero), el administrador y la escuela demo.

Probalo en `http://localhost:5080/api/health`: responde `{"ok":true,"baseDeDatos":"conectada"}`
(si dice `sin conexión`, revisá los datos de PostgreSQL/Supabase del `.env`).
La documentación interactiva **Swagger** está en `http://localhost:5080/swagger` (en modo Development, o con `ENABLE_SWAGGER=true`).

Para que el celular llegue a la API, permití el puerto **5080** en el firewall de tu PC.

### 4.3 Panel web del administrador

```bash
cd admin
```

```bash
npm install
```

```bash
npm run dev
```

Abrí `http://localhost:5173`: es la **página de inicio** pública. Con **Iniciar sesión** (o en `/admin`) entrás al
panel con `ADMIN_USERNAME` / `ADMIN_PASSWORD`. La sesión es una cookie `HttpOnly` + `SameSite=Strict` (8 h).
Desde ahí se gestionan escuelas, cursos, **recreos por turno** (mañana / tarde / taller), tachos (con **QR imprimible** y token NFC), estudiantes, entregas (auditoría con foto), avatares y grupos.

Compilar el sitio completo (inicio + panel + app PWA en `/app`; antes: `cd mobile && npm run export:web`):

```bash
npm run build:sitio
```

Probarlo como en producción: `npm run servir` → http://localhost:8090. Para publicarlo: `npm run publicar` y Deploy de la API
(ver la sección 13 de `GUIA_DE_EJECUCION.md`).

### 4.4 App móvil con Expo Go

```bash
cd mobile
```

```bash
npm install
```

```bash
npx expo start
```

Escaneá el QR de la terminal con **Expo Go** (Android) o con la cámara (iPhone).
Si el celular no está en la misma red, probá con túnel:

```bash
npx expo start --tunnel
```

Tras cambiar `mobile/.env`, reiniciá limpiando caché:

```bash
npx expo start -c
```

**Limitaciones de Expo Go** (todo funciona en el APK):
- **NFC**: requiere módulo nativo → en Expo Go se usa el **QR** del tacho.
- **Notificaciones push** remotas: no están disponibles en Expo Go para Android.

---

## 5. Generar el APK (Expo / EAS Build)

1. Instalá la CLI de EAS e iniciá sesión:

```bash
npm install -g eas-cli
```

```bash
eas login
```

2. Vinculá el proyecto (completa `extra.eas.projectId` en `app.json`, necesario también para push):

```bash
cd mobile
```

```bash
eas init
```

3. Cargá la URL **pública** de la API para los builds (el `.env` no se sube a EAS porque está en `.gitignore`):

```bash
eas env:create --name EXPO_PUBLIC_API_URL --value https://tu-servidor.com --environment preview --visibility plaintext
```

4. Compilá el APK instalable (perfil `preview` de `eas.json`):

```bash
npm run build:apk
```

Al terminar, EAS te da un link/QR para descargar el `.apk` e instalarlo en Android.
Para publicar en Play Store usá `npm run build:aab` (genera `.aab`).

**Alternativa: build local** (requiere Android Studio + JDK 17):

```bash
npx expo prebuild -p android
```

```bash
cd android && ./gradlew assembleRelease
```

El APK queda en `android/app/build/outputs/apk/release/`.

---

## 6. Producción con Docker (API + base)

```bash
docker compose --profile full up -d --build
```

Levanta PostgreSQL y la API en el puerto `API_PORT`, con las fotos guardadas en un volumen.
Poné la API detrás de HTTPS (Nginx, Caddy o el proxy de tu hosting) antes de usarla con alumnos reales.

---

## 7. Cómo se juega (flujo completo)

1. **Registro**: nombre, usuario único, contraseña, escuela, curso, turno y **avatar inicial (permanente)**.
2. **Recreo**: la cámara sólo se habilita si la **hora del servidor** está dentro de un recreo activo del turno del alumno. Fuera de horario la app muestra los minutos que faltan.
3. **Foto**: sólo cámara en vivo, **sin galería** (antifraude). La entrega pasa por **En análisis → Pendiente / Rechazado** según la IA.
4. **Canje en el tacho**: acercar el celular al **sticker NFC** o escanear el **QR**. El backend verifica que el tacho esté activo y sea de la misma escuela → **Canjeado**, +50 XP, +1 reciclaje y racha actualizada. Si pasa `CANJE_EXPIRACION_MINUTOS`, la entrega expira (Rechazado).
5. **Banco de XP**: el alumno decide en qué avatar invertir. Al subir de nivel o de etapa aparece una **pantalla de celebración** animada. Con 500 XP se desbloquean avatares nuevos.
6. **Grupos**: chat interno con notificaciones push, roles Creador / Administrador / Integrante.
7. **Historial**: toda entrega canjeada o rechazada queda guardada (auditoría).
8. **Minijuegos** (tarjeta en Inicio): **Palabra Secreta** (adivinar la palabra del día, con pistas) y **Lobos en la Costa**
   (puzzle de ubicación). Son de código propio, no dan XP, no usan el servidor y guardan el progreso en el celular.
   El botón de pista tiene una espera de unos segundos para que no se pueda usar todo el tiempo.

### Datos demo (`SEED_DEMO_DATA=true`)

- Escuela **"Escuela Técnica Demo"** con cursos 5° 1° … 7° 1°.
- Recreo de prueba abierto todo el día (para probar la cámara a cualquier hora; borralo desde el panel en producción).
- Tachos: QR `RESI-TACHO-DEMO-PATIO` / NFC `NFC-DEMO-PATIO`, y `RESI-TACHO-DEMO-PASILLO` / `NFC-DEMO-PASILLO`.

Para probar el QR, abrí el tacho en el panel admin → **Ver QR** y escanealo con la app.

### Grabar los stickers NFC

Cada tacho tiene un **token NFC** (panel admin → Tachos). Hay dos formas de vincular un sticker:

1. **Grabar el token** (recomendado): con *NFC Tools* → *Escribir* → registro de **Texto** (o URL `resi://tacho/<token>`) con el token del panel.
2. **Usar el número de serie del chip**: dejá el sticker vacío, leelo una vez con la app (si falla, la pantalla muestra
   *"Código leído: …"*) y pegá ese número como token NFC del tacho en el panel.

El backend compara los códigos **sin importar mayúsculas, espacios, `:` ni `-`** (`04:A2:3B` = `04a23b`).
El NFC funciona en el **APK**; en Expo Go se usa el QR.

---

## 8. Reglas de negocio implementadas

| # | Regla | Dónde |
|---|---|---|
| 1 | Avatar inicial permanente como avatar base | `AuthController.Register`, `Estudiante.AvatarBaseId` |
| 2 | Cámara sólo en recreo activo (hora del servidor) | `RecreoService`, `EntregasController.Crear`, `app/(tabs)/escanear.tsx` |
| 3 | Prohibido cargar fotos de la galería al escanear | `escanear.tsx` usa sólo `CameraView` |
| 4 | Sin XP hasta IA aprobada + validación NFC/QR | `EntregasController.Canjear` |
| 5 | Banco de XP global e inversión manual por avatar | `AvataresController.Invertir`, `Progresion` |
| 6 | Minijuegos (sin XP y sin límite diario) | `mobile/src/juegos/`, `mobile/app/juegos/` (la regla "1 vez por día" de la especificación quedó descartada) |
| 7 | Creador del grupo irrevocable | `GruposController.Quitar` / `CambiarRol` |
| 8 | Integrantes comunes no agregan, expulsan ni cambian roles | `GruposController` |
| 9 | Historial completo de entregas | `Entrega` nunca se borra; `GET /api/entregas` |

**Progresión de avatares:** la especificación define 4 etapas con los niveles 1-2, 3-4, 5-6 y 7-8, así que se usan
**8 niveles (2 por etapa)**, igual que el diseño ("Nivel 8 · 4/4 etapas · ¡Completo!"). Subir del nivel *n* al *n+1*
cuesta `100 + 50·(n-1)` XP. Se cambia en `backend/ReSi.Api/Services/ProgresionService.cs`.

**Racha:** días hábiles (lunes a viernes) consecutivos con al menos un canje. Cada 5 días se gana una **vida de racha** (máx. 3), que cubre un día hábil perdido.

---

## 9. Visión artificial (Roboflow)

La validación de las fotos usa un **modelo de detección ya entrenado, alojado en Roboflow**, consumido por **API key**
(no hay ningún servicio de IA propio ni local que mantener).
La configuración está sólo en el `.env` de la raíz (no hay claves en el código ni en `appsettings.json`):

| Variable | Ejemplo | Qué es |
|---|---|---|
| `VISION_API_URL` | `https://serverless.roboflow.com/<modelo>/<versión>` | Endpoint del modelo |
| `VISION_API_KEY` | `rf_xxxxxxxx` | API key del proveedor (se envía como `?api_key=…`) |

El backend envía la foto como `multipart/form-data` en el campo **`file`** y entiende los dos formatos de respuesta de Roboflow
(`backend/ReSi.Api/Services/Vision/RespuestaVisionParser.cs`):

```json
{ "predictions": [ { "class": "plastic_bottle", "confidence": 0.91 } ] }   // Roboflow detección
{ "top": "plastic", "confidence": 0.88 }                                     // Roboflow clasificación
```

- Se rechaza si no hay predicciones, si la clase es basura/no reciclable o si la confianza es menor a **25 %**.
- La clase se traduce a un material legible (Plástico PET, Lata de aluminio, Cartón, Papel, Vidrio).
- Si `VISION_API_URL` está vacío se usa un **validador simulado** (aprueba cualquier foto mayor a 5 KB) para desarrollo.

---

## 10. Endpoints principales de la API

| Método | Ruta | Rol |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | público |
| POST | `/api/auth/admin/login` (cookie de sesión) | público |
| GET / POST | `/api/auth/admin/sesion`, `/api/auth/admin/logout` | admin |
| GET | `/api/health` | público |
| GET | `/api/public/escuelas`, `/api/public/avatares` | público |
| GET | `/api/me`, `/api/me/dashboard` · PUT `/api/me/push-token`, `/api/me/tema` | estudiante |
| GET | `/api/recreos/estado` | estudiante |
| GET/POST | `/api/entregas` · POST `/api/entregas/{id}/canje` | estudiante |
| GET | `/api/avatares` · POST `/{id}/invertir`, `/{id}/activar`, `/desbloquear/{avatarId}` | estudiante |
| GET/POST/PUT | `/api/grupos`, `/api/grupos/{id}`, `/miembros`, `/permisos`, `/mensajes`, `/imagen` | estudiante |
| * | `/api/admin/...` (escuelas, cursos, recreos, tachos, estudiantes, entregas, avatares, grupos, estadísticas) | admin |

El detalle completo está en Swagger. La API de Rust (`backend-rust/`) ya responde **todas estas rutas**, el sitio web, las
fotos subidas, el perfil de iOS y Swagger, con el mismo formato que la de C# (un token emitido por una lo acepta la otra).
Todavía no se desplegó: Render sigue usando la API de C#. Ver `backend-rust/README.md`.

---

## 11. Desarrollo

Crear una migración después de cambiar los modelos:

```bash
cd backend
```

```bash
dotnet tool restore
```

```bash
dotnet ef migrations add NombreDelCambio -p ReSi.Api -o Data/Migrations
```

Correr las pruebas del backend (reglas de negocio, parser de la IA, códigos NFC):

```bash
cd backend && dotnet test
```

Chequear tipos de la app móvil y probar la lógica de los minijuegos:

```bash
cd mobile && npm run typecheck
```

```bash
cd mobile && npm run test:juegos
```

Formato, análisis y pruebas de la API de Rust (las pruebas necesitan un PostgreSQL local y se niegan a correr contra
una base remota):

```bash
cd backend-rust && cargo fmt --check && cargo check --all-targets && cargo clippy --all-targets -- -D warnings && cargo test
```

### Sistema de diseño (Manual de Marca)

La app móvil sigue el **Manual de Marca de ReSí!**:

| Elemento | Valor |
|---|---|
| Colores | Dark Turquoise `#0A2F22` · Cyan `#1F9188` · Green `#81CB7A` · Blanco `#FFFFFF` (fondo cálido `#F8F5F2`) |
| Tipografía | **Nunito** en toda la app de celular (redonda, con números claros y muy legible en pantallas chicas) |
| Tema | Arranca siempre en **claro**; el alumno elige claro, oscuro o automático y se guarda también en su cuenta (`Estudiante.TemaPreferido`), así sobrevive a reinstalar la app |
| Botones | Píldora, texto en MAYÚSCULAS, relleno turquesa oscuro o contorno |
| Íconos | Lucide (trazo uniforme) |

Los tokens están en `mobile/src/theme/tokens.ts` (incluye las reglas de contraste). Usá siempre esos tokens: nada de colores sueltos.
Las animaciones (entradas escalonadas, contadores, niveles que se llenan, esqueletos de carga, hojas flotantes) duran
150–300 ms y se desactivan si el sistema tiene activado "Reducir movimiento".
**Modo oscuro**: se elige en *Perfil → Apariencia* (Claro, Oscuro o Automático según el celular). Las dos paletas están en
`mobile/src/theme/tokens.ts` (`paletaClara` y `paletaOscura`, contrastes ≥ 4.5:1). En los componentes se usa
`useColores()` y `crearEstilos((colores) => ({...}))` para que todo cambie al instante.
El panel admin todavía usa la paleta anterior (`admin/src/styles.css`).

### Personalizar el arte de los avatares

`mobile/src/components/AvatarArt.tsx` dibuja **siempre el avatar en 3D** (Three.js en un WebView; en web, un iframe)
en todas las pantallas: inicio, avatares, registro y celebración. Todo el 3D está detrás del componente
`Escena3D` (`mobile/src/components/escena3d/`): para cambiar de motor sólo hay que reemplazar `VisorEscena.tsx` (celular)
y `VisorEscena.web.tsx` (web). La escena se edita en `escena.js` y **después hay que correr `npm run escena`**, que
arma `assets/escena3d/visor.html` con Three.js incluido: el 3D no necesita internet. Se pausa sola en pantallas ocultas.

| Avatar | Modelo | Al tocarlo |
|---|---|---|
| Tomate | `assets/models/tomatera.glb` + **maceta de barro** generada por código | 3 toques seguidos: se **sacude** y suelta hojitas y tomatitos (a la 3ª sacudida se le caen todos) |
| Mariposa | `assets/models/mariposa.glb` | Se **asusta** y vuela rápido en zigzag; después vuelve a su lugar |
| Hornero | **Construido por código**: pájaro hornero (rojizo, pecho claro, garganta blanca) sobre su **casita de barro** en un poste | **Vuela** alrededor de la casita y aterriza. En reposo respira, mira, picotea, da saltitos y mueve la cola |

Controles en las vistas grandes:
- **Arrastrar** para girarlo; vuelve solo a la mejor pose con un vaivén suave.
- **Línea fina a la izquierda** (casi invisible): deslizar hacia arriba lo agranda, hacia abajo lo achica.
- **Botoncito ↺** (camuflado arriba a la derecha, o a la derecha en el círculo): vuelve todo a la normalidad
  (zoom, giro, hojas y tomates caídos, vuelos).
- En Inicio se elige la **forma del marco** (círculo, cuadrado o rectángulo completo) con un selector desplegable.
- El encuadre es automático: el avatar entra completo y centrado en cualquier forma.

**Modelos optimizados** (`mobile/herramientas/optimizar_modelos.py`):

| Modelo | Antes | Después | Cambios |
|---|---|---|---|
| Tomatera | 2,26 MB | 0,39 MB | Texturas 2048→1024 px con *alpha bleeding* (sin halos), PNG con paleta, UV sin uso eliminadas; después, índices de 16 bits y texturas WebP (`aligerar_glb.py`) |
| Mariposa | 0,20 MB | 0,20 MB | Sin emisión al 100 % ni metalizado (ahora tiene volumen), sin lámpara sobrante, pose de 3/4, animación corregida (tenía 4 errores del validador glTF) |

Los dos pasaron el validador oficial de Khronos sin errores (la tomatera, antes de `aligerar_glb.py`). Para optimizar un modelo nuevo descargado de Sketchfab:

```bash
python3 mobile/herramientas/optimizar_modelos.py <carpeta_con_los_originales> <carpeta_de_salida>
```

(requiere `pip install pillow numpy`; el script tiene una sección por modelo que se puede copiar para uno nuevo).

Para sumar un modelo nuevo: agregá el `.glb` en `assets/models/`, registralo en `escena3d/tipos.ts` y `escena3d/modelos.ts`,
mapeá la clave en `modeloDe()` (`AvatarArt.tsx`) y agregá sus créditos en `src/constantes/creditos.ts`.
La `clave` de cada avatar se edita en el panel admin.

### Créditos de los modelos 3D (CC BY 4.0)

La licencia exige nombrar a los autores e indicar que los modelos se modificaron. Los créditos se muestran en la
pantalla **Perfil** de la app y están en `mobile/assets/models/licencias/`.
Cada modelo es un único `.glb` (geometría + texturas) para que el APK compile sin recursos duplicados
(se arma con `mobile/herramientas/empaquetar_glb.py`):

- "[Tomatera Cg](https://sketchfab.com/3d-models/tomatera-cg-5c50f9f9e9e24fe3b0c65c459cd452bd)" de Gnomotario — CC BY 4.0, modificado.
- "[Butterfly](https://sketchfab.com/3d-models/butterfly-9e17d5737d564d2e92338c80c8324b78)" de Erina eka syaharani — CC BY 4.0, modificado.

### El logo

El logo oficial son las **flechas de reciclaje con el pájaro y la mariposa**, sin fondo, en `docs/logos/`:

| Variante | Uso |
|---|---|
| `logo-principal` | **Logo principal** (colores originales) sobre fondos claros |
| `logo-negativo` | Sobre fondos oscuros (turquesa oscuro, modo oscuro) |
| `logo-marca` | Con los colores del manual de marca |
| `logo-turquesa`, `logo-verde` | Monocromos de color |
| `logo-blanco`, `logo-negro` | Para estampar / imprimir en un solo color |

En la app: `mobile/src/components/marca/Logo.tsx`. En el panel: `admin/public/logo.svg`.

### La mascota (lobo marino)

`mobile/src/components/LoboMarino.tsx`: lobo marino 2D marroncito dibujado con `react-native-svg`.
- **Tocalo** → salta, aplaude con la aleta, vibra y dice una frase.
- **Arrastralo** → se inclina siguiendo el dedo y vuelve con efecto resorte.
- Mientras escribís el **usuario** su ojo sigue el texto; al escribir la **contraseña** cierra los ojos y levanta la aleta ("¡No miro!").
- Además respira y parpadea solo.

---

## 12. Problemas frecuentes

| Problema | Solución |
|---|---|
| La app tarda en entrar la primera vez / "El servidor se está despertando" | Normal en Render gratis: el servidor se duerme tras 15 min sin uso y tarda 30–50 s en arrancar. La app espera hasta 65 s y reintenta sola. |
| La app dice "No se pudo conectar con el servidor" | `EXPO_PUBLIC_API_URL` debe usar la IP de la PC (no `localhost`), la API debe estar corriendo y el puerto 5080 abierto en el firewall. Reiniciá con `npx expo start -c`. |
| Expo Go dice que el proyecto es de otra versión de SDK | Actualizá Expo Go o alineá dependencias con `npx expo install --fix`. |
| `Falta la variable de entorno ...` al iniciar la API | Falta el `.env` en la raíz o la variable indicada. |
| `JWT_SECRET debe tener al menos 32 caracteres` | Generá uno con `openssl rand -base64 48`. |
| La cámara dice que no hay recreo | Revisá los recreos del turno del alumno en el panel y la `SCHOOL_TIMEZONE`. |
| La tarjeta NFC dice que no está disponible | Estás en Expo Go, el celular no tiene NFC o está apagado (la app ofrece **Activar NFC**). Usá el QR o el APK. |
| El NFC lee pero dice "no corresponde a un tacho" | Copiá el *Código leído* que muestra la app y cargalo como token NFC del tacho en el panel. |
| `/api/health` dice `sin conexión` | La base no responde: revisá `POSTGRES_*` o, con Supabase, que el proyecto no esté pausado. |
| La IA rechaza todo | Revisá `VISION_API_URL`/`VISION_API_KEY` y mirá el log de la API (muestra el estado HTTP de Roboflow). |
| Error de CORS en el panel | Agregá la URL del panel a `CORS_ORIGINS` y reiniciá la API. |
