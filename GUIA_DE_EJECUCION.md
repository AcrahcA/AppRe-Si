# Guía paso a paso para ejecutar Re Sí! 🦭♻️

Esta guía explica **desde cero** cómo poner en marcha todo el proyecto en tu computadora:
la base de datos, la API (backend en C#), el panel web del administrador y la app móvil en tu celular.
La API en Rust (`backend-rust/`, en migración) se explica aparte en la [sección 14](#14-api-en-rust-en-migración).
Al final también explica cómo generar el **APK** para instalar la app en Android.

> Si algo falla, mirá la sección **"Si algo no funciona"** al final.

---

## Índice

1. [Qué vas a levantar](#1-qué-vas-a-levantar)
2. [Instalar los programas necesarios](#2-instalar-los-programas-necesarios)
3. [Descargar el proyecto desde GitHub](#3-descargar-el-proyecto-desde-github)
4. [Configurar las claves (.env)](#4-configurar-las-claves-env)
5. [Levantar la base de datos](#5-levantar-la-base-de-datos-postgresql)
6. [Levantar la API (backend C#)](#6-levantar-la-api-backend-c)
7. [Levantar el panel web del administrador](#7-levantar-el-panel-web-del-administrador)
8. [Abrir la app en el celular con Expo Go](#8-abrir-la-app-en-el-celular-con-expo-go)
9. [Probar el recorrido completo](#9-probar-el-recorrido-completo)
10. [Generar el APK](#10-generar-el-apk-para-android)
11. [Uso diario (resumen rápido)](#11-uso-diario-resumen-rápido)
12. [Si algo no funciona](#12-si-algo-no-funciona)
13. [Sitio web: inicio + panel + app instalable (PWA)](#13-sitio-web-inicio--panel--app-instalable-pwa)
14. [API en Rust (en migración)](#14-api-en-rust-en-migración)

---

## 1. Qué vas a levantar

Re Sí tiene **4 partes** que funcionan juntas. Cada una corre en su propia terminal:

| Parte | Qué es | Dónde se ve |
|---|---|---|
| **Base de datos** | PostgreSQL, guarda toda la información | (no se ve, la usa la API) |
| **API / backend** | Programa en C# que maneja usuarios, recreos, entregas, XP | `http://localhost:5080` |
| **Panel admin** | Página web para el administrador | `http://localhost:5173` |
| **App móvil** | La app de los alumnos (Expo) | En tu celular con **Expo Go** |

```
 Celular (Expo Go) ──┐
                     ├──►  API C# (puerto 5080)  ──►  PostgreSQL (puerto 5432)
 Panel web admin ────┘
```

---

## 2. Instalar los programas necesarios

Instalá esto **una sola vez** en tu computadora.

### 2.1 Git
Para descargar el proyecto de GitHub.
- Descarga: https://git-scm.com/downloads
- Verificá en una terminal:

```bash
git --version
```

### 2.2 Node.js 26.13.1 LTS
Lo usan el panel admin y la app móvil.
- Descarga: https://nodejs.org (elegí la versión **26.13.1 LTS**).
- Si preferís usar **nvm** (permite tener varias versiones), dentro de la carpeta del proyecto ejecutá `nvm install` y luego `nvm use` (lee el archivo `.nvmrc`).
- Verificá:

```bash
node -v
```

Tiene que mostrar `v26.13.1`.

### 2.3 .NET SDK 10
Para ejecutar la API en C#.
- Descarga: https://dotnet.microsoft.com/download/dotnet/10.0 (elegí **SDK**, no "Runtime").
- Verificá:

```bash
dotnet --version
```

Tiene que empezar con `10.`

### 2.4 PostgreSQL (elegí UNA opción)

**Opción A – Docker Desktop (más fácil):**
- Descarga: https://www.docker.com/products/docker-desktop
- Abrilo y dejalo corriendo (ícono de la ballena).
- Verificá:

```bash
docker --version
```

**Opción B – PostgreSQL instalado directamente:**
- Descarga: https://www.postgresql.org/download/ (versión 17).
- Durante la instalación te pide una contraseña para el usuario `postgres`: **anotala**.

### 2.5 En el celular
- Instalá **Expo Go** desde Play Store (Android) o App Store (iPhone).
- El celular y la computadora tienen que estar **conectados a la misma red Wi-Fi**.

### 2.6 Editor (recomendado)
- **Visual Studio Code**: https://code.visualstudio.com

---

## 3. Descargar el proyecto desde GitHub

Abrí una terminal (en Windows: *PowerShell* o la terminal de VS Code) en la carpeta donde quieras guardar el proyecto y ejecutá:

```bash
git clone https://github.com/AcrahcA/AppRe-Si.git
```

```bash
cd AppRe-Si
```

Adentro vas a ver estas carpetas:

```
AppRe-Si/
├── backend/   ← API en C#
├── backend-rust/ ← API en Rust (en migración, opcional; ver sección 14)
├── admin/     ← panel web del administrador
├── mobile/    ← app móvil Expo
├── docs/      ← logo
├── .env.example
├── docker-compose.yml
└── README.md
```

---

## 4. Configurar las claves (.env)

Las contraseñas y claves **no se suben a GitHub**. Cada uno crea sus archivos `.env` a partir de los ejemplos.

### 4.1 Crear los 3 archivos

**Windows (PowerShell):**

```powershell
Copy-Item .env.example .env
```

```powershell
Copy-Item admin/.env.example admin/.env
```

```powershell
Copy-Item mobile/.env.example mobile/.env
```

**Linux / Mac:**

```bash
cp .env.example .env
```

```bash
cp admin/.env.example admin/.env
```

```bash
cp mobile/.env.example mobile/.env
```

### 4.2 Editar `.env` (el de la raíz)

Abrilo con VS Code y cambiá **como mínimo** estas líneas:

```ini
POSTGRES_PASSWORD=una_clave_para_la_base
JWT_SECRET=pega_aca_un_texto_largo_y_aleatorio_de_mas_de_32_caracteres
ADMIN_USERNAME=admin
ADMIN_PASSWORD=la_clave_del_panel_admin
SEED_DEMO_DATA=true
```

- `JWT_SECRET` tiene que tener **32 caracteres o más**. Podés inventar uno largo o generarlo con:

```bash
openssl rand -base64 48
```

- `SEED_DEMO_DATA=true` crea una **escuela de prueba** con cursos, 2 tachos y un recreo abierto todo el día (para poder probar la cámara a cualquier hora).

> Si instalaste PostgreSQL directamente (opción B), `POSTGRES_USER`, `POSTGRES_PASSWORD` y `POSTGRES_DB` tienen que coincidir con el usuario y la base que vas a crear en el paso 5.

**Inteligencia artificial (modelo entrenado en Roboflow):** para validar las fotos con el modelo real completá:

```ini
VISION_API_URL=https://serverless.roboflow.com/<tu-modelo>/<versión>
VISION_API_KEY=tu_api_key_de_roboflow
```

- La API key va **sólo** en el `.env` de la raíz. Nunca la pongas en `appsettings.json`, en `mobile/.env` ni en el código.
- Si dejás `VISION_API_URL` vacío, la API usa un **validador simulado** que aprueba cualquier foto (sirve para probar sin internet).
- Al arrancar, la API avisa en la consola cuál está usando: `Visión artificial: modelo de visión remoto (Roboflow)` o `validador SIMULADO`.

### 4.3 `admin/.env`

No hace falta cambiar nada (desde la v3.2 el panel ya no la usa: le habla a la API por `/api`):

```ini
VITE_API_URL=http://localhost:5080
```

### 4.4 `mobile/.env` ⚠️ importante

El celular **no** puede usar `localhost` (para el celular, "localhost" es el propio celular).
Tenés que poner la **IP de tu computadora en el Wi-Fi**.

**Cómo saber tu IP:**
- **Windows:** ejecutá `ipconfig` y buscá *"Dirección IPv4"* del adaptador Wi-Fi (ej. `192.168.0.15`).
- **Mac:** `ipconfig getifaddr en0`
- **Linux:** `hostname -I`

Y escribila así:

```ini
EXPO_PUBLIC_API_URL=http://192.168.0.15:5080
```

---

## 5. Levantar la base de datos (PostgreSQL)

### Opción A – con Docker

Desde la carpeta raíz `AppRe-Si`:

```bash
docker compose up -d db
```

Verificá que esté corriendo (tiene que decir `healthy`):

```bash
docker compose ps
```

### Opción C – Base en la nube con Supabase

Ver la sección [**5.1 Usar Supabase**](#51-usar-supabase-base-de-datos-en-la-nube). Con Supabase no hace falta instalar PostgreSQL ni Docker.

### Opción B – PostgreSQL instalado

Creá el usuario y la base con los **mismos datos** que pusiste en el `.env`.
Abrí **SQL Shell (psql)** o pgAdmin, conectate con el usuario `postgres` y ejecutá:

```sql
CREATE USER resi_user WITH PASSWORD 'una_clave_para_la_base';
CREATE DATABASE resi OWNER resi_user;
```

> No hace falta crear tablas: la API las crea sola al arrancar.

### 5.1 Usar Supabase (base de datos en la nube)

[Supabase](https://supabase.com) da una base **PostgreSQL** en internet (tiene plan gratuito).
Sirve para que todo el equipo use **la misma base** y para cuando la API se suba a un servidor.
El código no cambia: sólo se completan otros datos en el `.env`.

**1. Crear el proyecto**
1. Entrá a https://supabase.com e iniciá sesión (podés usar tu cuenta de GitHub).
2. **New project** → elegí un nombre (ej. `re-si`), una **contraseña de base de datos** (¡anotala!) y la región más cercana (ej. *South America (São Paulo)*).
3. Esperá un par de minutos a que se cree.

**2. Copiar los datos de conexión**
1. En el proyecto tocá el botón **Connect** (arriba).
2. Elegí la pestaña **Connection string** y en *Method* seleccioná **Session pooler**.
   > Usá el **Session pooler** y no la *Direct connection*: la conexión directa sólo funciona por IPv6 y muchas redes de casa o de escuela no lo tienen.
3. Vas a ver algo así:

```
postgresql://postgres.abcdefghijklmnop:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres
```

De ahí sacás cada dato:

| Parte de la URL | Va en el `.env` |
|---|---|
| `postgres.abcdefghijklmnop` (antes de los `:`) | `POSTGRES_USER` |
| la contraseña que elegiste | `POSTGRES_PASSWORD` |
| `aws-0-sa-east-1.pooler.supabase.com` | `POSTGRES_HOST` |
| `5432` | `POSTGRES_PORT` |
| `postgres` (al final) | `POSTGRES_DB` |

**3. Completar el `.env` de la raíz**

```ini
POSTGRES_HOST=aws-0-sa-east-1.pooler.supabase.com
POSTGRES_PORT=5432
POSTGRES_DB=postgres
POSTGRES_USER=postgres.abcdefghijklmnop
POSTGRES_PASSWORD=la_contraseña_de_la_base
POSTGRES_SSL_MODE=Require
POSTGRES_MAX_POOL=10
```

- `POSTGRES_SSL_MODE=Require` → la conexión va **cifrada** (Supabase lo exige).
- `POSTGRES_MAX_POOL=10` → el plan gratuito tiene un límite de conexiones; con 10 alcanza.
- **No** uses el puerto `6543` (*Transaction pooler*): con esta API usá el `5432` del *Session pooler*.

**4. Arrancar la API** (paso 6) con normalidad. La primera vez crea **todas las tablas** en Supabase
y carga los avatares, el administrador y la escuela demo. Podés verlas en Supabase → **Table Editor**.

> ⚠️ Con Supabase **no** ejecutes `docker compose up -d db`: la base ya está en la nube.

**Cosas a tener en cuenta**
- **Las fotos no se guardan en Supabase.** Las fotos de los residuos y de los grupos se siguen guardando en la carpeta `uploads` de la computadora o servidor donde corre la API (configurable con `UPLOADS_PATH`). La base sólo guarda la ruta de cada foto.
- **Seguridad:** la contraseña de Supabase va sólo en el `.env`, que no se sube a GitHub. Nunca la pongas en `mobile/.env` ni en `admin/.env`. La app y el panel **no** se conectan directo a Supabase: siempre pasan por la API en C#.
- **Si todo el equipo comparte la base:** cada uno arranca su propia API apuntando a la misma Supabase. Todos ven los mismos usuarios y datos. Usen el **mismo `JWT_SECRET`** si quieren que una sesión iniciada sirva en cualquier API.
- **Plan gratuito:** Supabase **pausa** el proyecto después de unos días sin uso. Si la API no conecta, entrá al panel de Supabase y tocá **Restore / Resume project**.
- **Copias de seguridad:** desde Supabase → *Database* → *Backups*, o exportando con `pg_dump`.

**Pasar los datos de tu base local a Supabase** (opcional, si ya cargaste información):

```bash
pg_dump -h localhost -U resi_user -d resi --no-owner --no-privileges -f respaldo.sql
```

```bash
psql "postgresql://postgres.abcdefghijklmnop:CLAVE@aws-0-sa-east-1.pooler.supabase.com:5432/postgres" -f respaldo.sql
```

Hacelo **antes** de arrancar la API contra Supabase por primera vez (con la base de Supabase vacía).

---

## 6. Levantar la API (backend C#)

Abrí una **terminal nueva** (dejala abierta mientras uses el sistema):

```bash
cd backend
```

```bash
dotnet run --project ReSi.Api
```

La primera vez tarda un poco (descarga paquetes). Cuando veas algo como
`Now listening on: http://0.0.0.0:5080`, está lista.

Al arrancar, la API automáticamente:
1. Lee el archivo `.env`.
2. Crea todas las tablas en PostgreSQL.
3. Crea los avatares (Tomate, Mariposa, Hornero), el usuario administrador y la escuela demo.

**Comprobá que funciona** abriendo en el navegador:
- http://localhost:5080/api/health → tiene que mostrar `{"ok":true,"baseDeDatos":"conectada",...}` (si dice `sin conexión`, la base no responde)
- http://localhost:5080/swagger → documentación de todos los endpoints

### Permitir que el celular llegue a la API

**Windows:** la primera vez puede aparecer un aviso del Firewall → elegí **"Permitir acceso"** en *redes privadas*.
Si no apareció, abrí PowerShell **como administrador** y ejecutá:

```powershell
New-NetFirewallRule -DisplayName "ReSi API" -Direction Inbound -Protocol TCP -LocalPort 5080 -Action Allow
```

Desde el navegador del **celular** abrí `http://TU_IP:5080/api/health`. Si se ve `{"ok":true}`, la app va a poder conectarse.

---

## 7. Levantar el panel web del administrador

Abrí **otra terminal nueva**:

```bash
cd admin
```

```bash
npm install
```

(sólo la primera vez)

```bash
npm run dev
```

Abrí http://localhost:5173: es la **página de inicio** pública del proyecto. Arriba a la derecha está
**Iniciar sesión** → entrás al panel (http://localhost:5173/admin) con el `ADMIN_USERNAME` y `ADMIN_PASSWORD` del `.env`.

> El panel le habla a la API a través de Vite (`/api` → `http://localhost:5080`), así la sesión viaja en una
> **cookie segura** que JavaScript no puede leer. Si tu API corre en otra dirección: `API_URL=http://… npm run dev`.
> La variable `VITE_API_URL` de `admin/.env` ya no se usa (podés dejarla, no molesta).

Desde el panel podés:
- **Escuelas y recreos:** crear escuelas, cursos (ej. "5° 1°") y ventanas de recreo por turno (Mañana / Tarde / Taller).
- **Tachos:** crear tachos, ver e **imprimir su QR** y copiar el token NFC.
- **Estudiantes:** buscar, suspender o resetear contraseñas.
- **Entregas:** ver todas las fotos y su estado (auditoría).
- **Avatares y Grupos:** editar avatares y moderar grupos.

---

## 8. Abrir la app en el celular con Expo Go

Abrí **otra terminal nueva**:

```bash
cd mobile
```

```bash
npm install
```

(sólo la primera vez)

```bash
npx expo start
```

Va a aparecer un **código QR** en la terminal:
- **Android:** abrí Expo Go → *Scan QR code*.
- **iPhone:** abrí la cámara y apuntá al QR.

La app se carga en el celular y vas a ver la pantalla de bienvenida con el **lobo marino** (¡tocalo y arrastralo!).

**Si no conecta** (redes de escuela o con aislamiento), usá el modo túnel:

```bash
npx expo start --tunnel
```

**Si cambiaste `mobile/.env`**, reiniciá limpiando la caché:

```bash
npx expo start -c
```

> En Expo Go **no funcionan** el NFC ni las notificaciones push (necesitan el APK). Para validar en el tacho usá el **QR**.

---

## 9. Probar el recorrido completo

Con todo corriendo (base + API + panel + app):

1. **Registrarse** en la app: nombre, usuario, contraseña → escuela *"Escuela Técnica Demo"*, curso y turno → elegí tu avatar (es permanente).
2. En el **Inicio** vas a ver tu avatar, nivel, progreso del día, racha y totales.
3. Tocá el **botón central** (escanear). Como la escuela demo tiene un recreo abierto todo el día, se habilita la cámara.
4. Sacale una foto a una botella / lata / cartón. La IA (el modelo de Roboflow, o el simulado si `VISION_API_URL` está vacío) la analiza → si la aprueba queda **"Por validar"**.
5. Tocá **"Validar en el tacho"** → **"Escanear QR"** (o **"Acercar al sticker"** si usás el APK con NFC).
6. En la computadora, en el panel admin entrá a **Tachos → QR** del tacho *"Patio central"* y escaneá ese QR con la app.
7. Aparece la celebración **+50 XP** con confeti.
8. Andá a **Avatares** y usá **+50 XP** para invertir en tu avatar. Al subir de nivel aparece la animación.
9. En **Grupos** creá un grupo, agregá a otro compañero por su usuario y chateá.
10. En el panel admin, en **Entregas**, vas a ver la foto y el canje registrados.
11. En **Inicio → Minijuegos** probá **Palabra Secreta** y **Lobos en la Costa** (no dan XP; el botón de pista espera unos segundos).
12. En **Perfil → Apariencia** elegí el tema (la app siempre arranca en claro). La elección queda guardada en tu cuenta:
    si cerrás sesión, reinstalás la app o entrás desde otro celular, vuelve a estar el tema que dejaste.

Tachos de la escuela demo (para probar sin imprimir):

| Tacho | Código QR | Token NFC |
|---|---|---|
| Patio central | `RESI-TACHO-DEMO-PATIO` | `NFC-DEMO-PATIO` |
| Pasillo planta alta | `RESI-TACHO-DEMO-PASILLO` | `NFC-DEMO-PASILLO` |

> Para usar en la escuela real: en el panel, **borrá el "Recreo de prueba (demo)"** y cargá los horarios reales.

---

## 10. Generar el APK para Android

El APK es la app instalable (sin Expo Go) y en ella **sí funcionan NFC y notificaciones**.

### 10.1 Preparar (una sola vez)

1. Creá una cuenta gratis en https://expo.dev
2. Instalá la herramienta de compilación:

```bash
npm install -g eas-cli
```

3. Iniciá sesión:

```bash
eas login
```

4. Vinculá el proyecto (esto completa el `projectId` en `mobile/app.json`):

```bash
cd mobile
```

```bash
eas init
```

### 10.2 Indicar la dirección de la API

El APK se compila en los servidores de Expo y **no** se lleva tu `mobile/.env`.
Hay que cargar la URL de la API ahí. Tiene que ser una dirección a la que el celular pueda llegar
(un servidor en internet, o la IP de tu PC si sólo lo vas a probar en tu Wi-Fi):

```bash
eas env:create --name EXPO_PUBLIC_API_URL --value http://192.168.0.15:5080 --environment preview --visibility plaintext
```

> `mobile/eas.json` ya trae `EXPO_PUBLIC_API_URL=https://appre-si.onrender.com` en los perfiles
> `development`, `preview` y `production`. Si la app no encuentra la variable, también usa esa dirección
> (nunca `localhost`, que en el celular es el propio celular).
>
> **Render (plan gratuito):** el servidor se duerme tras ~15 min sin uso y tarda 30–50 s en despertar. La app lo
> despierta al abrirse, espera hasta 65 s y muestra "El servidor se está despertando…". La API toma el puerto de la
> variable `PORT` que pone Render. Ojo: el disco de Render gratis se borra en cada despliegue, así que las fotos
> subidas (`uploads/`) no son permanentes ahí.

### 10.3 Compilar

```bash
npm run build:apk
```

Tarda unos minutos. Al terminar te da un **link y un QR**: abrilo desde el celular Android, descargá el `.apk` e instalalo
(Android puede pedir permitir "instalar apps de orígenes desconocidos").

### 10.4 Grabar los stickers NFC de los tachos

Sirve cualquier sticker NFC común (NTAG213/215/216). Hay **dos formas** de vincularlo a un tacho:

**Opción 1 – Grabar el token (recomendada)**
1. En el panel admin copiá el **token NFC** del tacho.
2. Con la app **NFC Tools** (Play Store) → *Escribir* → *Agregar registro* → **Texto** → pegá el token → *Escribir* y acercá el sticker.
   (También sirve un registro **URL** del tipo `resi://tacho/<token>`.)

**Opción 2 – Usar el número de serie del chip (sticker vacío)**
1. Desde el APK, en "Validar en el tacho" → **"Acercar al sticker"** con el sticker sin grabar.
2. Si todavía no está vinculado, la app muestra **"Código leído: 04A2…"**.
3. En el panel admin, **Editar** el tacho y pegá ese código como *Token NFC*.

Después pegá el sticker en el tacho. Consejos si no lee:
- El NFC del celular tiene que estar **encendido** (la app ofrece el botón **Activar NFC**).
- Apoyá el **centro de la parte de atrás** del celular sobre el sticker y quedate quieto 1 segundo.
- Los stickers sobre metal no funcionan: usá stickers "anti-metal" o pegalos sobre plástico.
- Mayúsculas, espacios, `:` y `-` no importan: `04:a2:3b` y `04A23B` se consideran iguales.

---

## 11. Uso diario (resumen rápido)

Cada vez que quieras trabajar, abrí **3 terminales** en la carpeta `AppRe-Si`:

**Terminal 1 – Base de datos** (sólo con Docker; con Supabase saltealo):

```bash
docker compose up -d db
```

**Terminal 1 – API:**

```bash
cd backend && dotnet run --project ReSi.Api
```

**Terminal 2 – Panel admin:**

```bash
cd admin && npm run dev
```

**Terminal 3 – App móvil:**

```bash
cd mobile && npx expo start
```

Para **detener** cada uno: `Ctrl + C` en su terminal. Para apagar la base de Docker:

```bash
docker compose down
```

Para **traer los últimos cambios** del repositorio:

```bash
git pull
```

Después de un `git pull`, si cambiaron dependencias, volvé a correr `npm install` en `admin/` y `mobile/`.
Para ver qué cambió en cada actualización, leé el [HISTORIAL.md](HISTORIAL.md).

---

## 12. Si algo no funciona

| Qué pasa | Qué hacer |
|---|---|
| `Falta la variable de entorno ...` al iniciar la API | No existe el `.env` en la carpeta raíz o le falta esa línea (paso 4). |
| `JWT_SECRET debe tener al menos 32 caracteres` | Poné un texto más largo en `JWT_SECRET`. |
| La API dice que no puede conectarse a PostgreSQL / `password authentication failed` | La base no está corriendo (paso 5) o el usuario/contraseña del `.env` no coincide con el de PostgreSQL. |
| `dotnet` no se reconoce como comando | Instalá el **SDK** de .NET 10 y cerrá y abrí la terminal. |
| La app dice *"No se pudo conectar con el servidor"* | 1) La API está corriendo. 2) `mobile/.env` tiene la IP de la PC, no `localhost`. 3) El firewall permite el puerto 5080. 4) Celular y PC en el mismo Wi-Fi. 5) Reiniciá con `npx expo start -c`. |
| Expo Go dice que el proyecto usa otro SDK | Actualizá Expo Go desde la tienda. Si persiste, en `mobile/` ejecutá `npx expo install --fix`. |
| El QR de Expo no conecta | Probá `npx expo start --tunnel`. |
| La cámara dice *"La cámara se habilita durante el recreo"* | No hay un recreo activo para tu turno. Revisá los recreos en el panel y que `SCHOOL_TIMEZONE` sea la correcta. |
| La opción NFC dice que no está disponible | Estás en Expo Go, el celular no tiene NFC o lo tenés apagado (tocá **Activar NFC**). Usá el QR o el APK. |
| El NFC lee pero dice "no corresponde a un tacho" | Copiá el **Código leído** que muestra la app y cargalo como token NFC del tacho en el panel (ver 10.4). |
| La IA rechaza todas las fotos | Revisá `VISION_API_URL` y `VISION_API_KEY` en el `.env` y mirá la consola de la API: muestra el error que devolvió el servicio de visión. |
| La app muestra los íconos o letras raras después de actualizar | En `mobile/` corré `npm install` y luego `npx expo start -c`. |
| El panel muestra error de CORS | Agregá la dirección del panel a `CORS_ORIGINS` en `.env` y reiniciá la API. |
| El puerto 5080 / 5173 / 5432 ya está en uso | Cerrá el programa que lo usa o cambiá el puerto en el `.env` (y en `admin/.env` / `mobile/.env`). |
| Con Supabase: `Tenant or user not found` | El `POSTGRES_USER` tiene que incluir el sufijo del proyecto: `postgres.abcdefghijklmnop`. |
| Con Supabase: no conecta / `timeout` | Usá el host del **Session pooler** (`...pooler.supabase.com`), puerto `5432`, y verificá que el proyecto no esté pausado. |
| Con Supabase: `too many connections` / `max clients reached` | Bajá `POSTGRES_MAX_POOL` (ej. 5) y cerrá las APIs que no uses. |
| Quiero borrar todos los datos y empezar de cero (Docker) | `docker compose down -v` y luego `docker compose up -d db`. ⚠️ Borra toda la base. |

Para más detalles técnicos (endpoints, reglas de negocio, contrato de la IA) mirá el [README.md](README.md).

---

## 13. Sitio web: inicio + panel + app instalable (PWA)

Desde la v3.2 hay **un solo sitio web** con tres partes:

| Dirección | Qué es | Quién entra |
|---|---|---|
| `/` | Página de inicio: quiénes somos, el proyecto, la convocatoria y la descarga | Cualquiera |
| `/admin` | Panel de administración | **Sólo** el admin (usuario y contraseña) |
| `/app` | La app de los alumnos como **PWA**: se instala en Android y en iPhone desde el navegador | Alumnos |

### 13.1 Probarlo completo en tu compu (como en producción)

Con la API corriendo (paso 6):

```bash
cd mobile
```

```bash
EXPO_PUBLIC_API_URL=http://localhost:5080 npm run export:web
```

```bash
cd ../admin
```

```bash
npm run build:sitio
```

```bash
npm run servir
```

Abrí http://localhost:8090 (inicio), http://localhost:8090/admin (panel) y http://localhost:8090/app (la app).
Agregá `http://localhost:8090` a `CORS_ORIGINS` en tu `.env` para que la app pueda hablar con la API.

> Para trabajar sólo en la app web con recarga automática: `cd mobile && npm run web`.

### 13.2 Publicarlo en Render (lo único que hay que hacer)

**El sitio completo viaja adentro de la API** (carpeta `backend/ReSi.Api/wwwroot`). No hay que crear nada nuevo:

1. Entrá a **dashboard.render.com** → tu servicio de la API (**appre-si**).
2. Arriba a la derecha: **Manual Deploy** → **Deploy latest commit**. Esperá a que diga **Live**.
3. Abrí **https://appre-si.onrender.com** en el celular: ahí está la página de inicio, el panel (`/admin`)
   y la app (`/app`), y el botón **Descargar** la instala.

> Si alguien cambia algo de la página o de la app, antes de subir hay que correr en `admin/`:
> `npm run publicar` (exporta la app, compila el sitio y lo copia a `wwwroot`). Después `git push` y Deploy.
>
> Si antes crearon un sitio aparte en Render ("resi-web", con Blueprint), ya no se usa: se puede borrar
> (Render → ese servicio → Settings → Delete). La dirección oficial es **https://appre-si.onrender.com**.

### 13.3 Instalar la app (PWA)

- **Android:** botón **Descargar**.
  - Si Chrome ya ofrece instalarla (lo hace recién después de que la persona usó la página unos 30 segundos),
    se abre la ventana de Chrome "Instalar" y queda instalada.
  - Si no, se descarga al instante **ReSi.apk** (< 1 MB): aviso de descarga → **Abrir** → (la primera vez Android
    pide *Permitir de esta fuente*) → **Instalar** → aparece ReSí! en la pantalla. El APK es la misma app web
    empaquetada (carpeta `android-pwa/`, ver su README). Se abre a pantalla completa y siempre muestra la última
    versión publicada, sin volver a descargar nada.
  - La app instalada **no aparece en "Descargas"**: está en la pantalla de inicio o en el menú de apps.
- **iPhone (Safari):** botón **Descargar** → Safari baja un **perfil de instalación** (`/instalar/ReSi.mobileconfig`)
  → el iPhone pide confirmarlo: **Ajustes → Perfil descargado → Instalar** → aparece el ícono de ReSí! y abre a
  pantalla completa como app. El perfil sólo contiene ese acceso directo ("Web Clip"): ningún permiso, VPN ni
  certificado, y se borra desde Ajustes → General → VPN y gestión de dispositivos. iOS lo muestra como
  "No firmado" porque no está firmado con un certificado de Apple; es normal. Alternativa de siempre:
  Compartir → Agregar a inicio. En Chrome/Instagram para iPhone el botón pide abrir la página en Safari.
- Si el navegador no permite instalar (Firefox, el navegador interno de Instagram/WhatsApp), el botón ofrece usar
  la app en el navegador o abrir la página en Chrome. Si configuran `APK_URL`, en Android descarga el APK directo.
- Tiene lo mismo que la app: escanear con la cámara + IA, historial, validar en el tacho, avatares 3D, grupos y perfil.
- **NFC:** sólo en Chrome para Android (Web NFC). En iPhone y en la compu se valida con el **QR** del tacho.
- Para que se pueda instalar desde la página de inicio, el service worker (`/app/sw.js`) cubre todo el sitio:
  necesita la cabecera `Service-Worker-Allowed: /` (la pone la API, `SitioWeb.cs`). Sólo guarda archivos de `/app`.

### 13.4 ¿Y el APK?

Hay dos APK distintos:
- **APK de la app web** (`android-pwa/`, el que baja el botón **Descargar** de la página, ver 13.3): < 1 MB, siempre muestra
  la última versión publicada. Su dirección está en `APK_URL` (`admin/src/pages/inicio/contenido.js`). Se recompila con
  `android-pwa/construir.sh` sólo si cambia el envoltorio (nombre, ícono, colores o dirección).
- **APK nativo de Expo** (sección 10, `npm run build:apk`): la app completa compilada con EAS Build.

### 13.5 Seguridad del sitio

- **Sesión del admin en cookie** `HttpOnly` + `Secure` + `SameSite=Strict` (nombre `__Host-resi_admin`), dura 8 h.
  JavaScript no la puede leer (si alguien lograra inyectar código, no se puede robar la sesión) y otros sitios no
  la pueden usar. Además, cada cambio exige la cabecera anti-CSRF `X-ReSi-Csrf`. Nada se guarda en `localStorage`.
- **CSP estricta**: sólo se ejecutan scripts del propio sitio; sin Google Fonts ni servicios de terceros
  (las tipografías y el lector de QR se sirven desde el sitio). La app no puede conectarse a nada más que a la API.
- No se puede meter el sitio en un iframe de otra página (clickjacking), HTTPS obligatorio (HSTS), y la cámara
  sólo la puede usar la propia app.
- **Cookies:** no hay cookies de publicidad ni de seguimiento. La única es la de la sesión del admin.
- Las fotos del equipo se publicaron **sin datos de ubicación (GPS/EXIF)**.

---

## 14. API en Rust (migración terminada, sin desplegar)

`backend-rust/` es el reemplazo de la API de C#, migrado por etapas con **las mismas rutas, los mismos JSON y la misma
base de datos**. Hoy responde todas las rutas de la API de C#, además del sitio web, las fotos, el perfil de iOS y Swagger,
pero **todavía no se desplegó: Render sigue usando la API de C#**. No hace falta instalarla para usar la app. Se instala
sólo si vas a trabajar en la migración o querés probar la app con ella.

### 14.1 Instalar (una sola vez, Windows)

1. **Visual Studio 2022 Build Tools** con la carga de trabajo *Desarrollo para el escritorio con C++*.
2. **Rustup**: `winget install Rustlang.Rustup` (trae `rustc`, `cargo`, `clippy` y `rustfmt`). Abrí una terminal nueva.
3. Verificá: `rustc --version` y `cargo --version`.

### 14.2 Configurar y correr

Usa **una base local aparte** (nunca la de Supabase) y su **propio** `.env`, no el de la raíz:

```bash
cd backend-rust
```

```bash
cp .env.example .env
```

Completá en `backend-rust/.env` la contraseña de tu PostgreSQL local y un `JWT_SECRET` de al menos 32 caracteres, y creá la base:

```bash
psql -U postgres -c "CREATE DATABASE resi_pruebas;"
```

```bash
cargo run
```

Al arrancar aplica sus migraciones y escucha en el puerto `API_PORT` (5090 en el ejemplo, para poder tener a la vez la
API de C# en el 5080). Probá http://localhost:5090/api/health.

### 14.3 Probar

```bash
cargo fmt --check && cargo check --all-targets && cargo clippy --all-targets -- -D warnings && cargo test
```

Las pruebas usan la base del `.env` y **se niegan a correr si `POSTGRES_HOST` no es local**. Si en Windows aparece
`LNK1105: no se puede cerrar el archivo`, es el antivirus revisando el `.exe`: volvé a correr el comando.

### 14.4 Probar la app con la API de Rust

La app lee la URL de la API de `EXPO_PUBLIC_API_URL`. **Si falta usa producción** (`https://appre-si.onrender.com`), y
`mobile/.env` también apunta ahí, así que hay que definirla al arrancar Expo. En dos terminales (PowerShell):

```powershell
cd backend-rust
$env:ADMIN_PASSWORD = "una-clave-de-prueba"; $env:SEED_DEMO_DATA = "true"; cargo run
```

```powershell
cd mobile
$env:EXPO_PUBLIC_API_URL = "http://192.168.0.15:5090"; npx expo start
```

Reemplazá `192.168.0.15` por la IP de tu PC en la red (`ipconfig`, "Dirección IPv4"); el celular tiene que estar en el
mismo Wi-Fi. Con el emulador de Android usá `http://10.0.2.2:5090`. La base es la local (`resi_pruebas`) y el
administrador del panel es `admin` con la clave que pusiste. **No sirvas el sitio compilado de `wwwroot` desde esta API
para probar**: ese build también apunta a producción.

### 14.5 Compilar y desplegar

`cargo build --release --locked` genera un solo ejecutable. Para Render hay un `Dockerfile` en `backend-rust/` (su contexto
es la raíz del repo). Cambiar Render a Rust es una decisión aparte; leé antes la sección "Compilación y despliegue" de
[`backend-rust/README.md`](backend-rust/README.md) (en especial lo de Supabase y la columna `TemaPreferido`).

Más detalle (etapas, endpoints migrados, autenticación, migraciones) en [`backend-rust/README.md`](backend-rust/README.md).
