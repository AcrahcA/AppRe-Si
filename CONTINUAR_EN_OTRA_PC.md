# Continuar en otra PC

Pasos para retomar el proyecto en una computadora nueva (Windows). **Este repositorio es público: ninguna clave va acá.**

## 1. Instalar

| Programa | Para qué | ¿Obligatorio? |
|---|---|---|
| Git | Bajar y subir el código | Sí |
| Node.js 26.13.1 | La app, el panel y Expo | Sí |
| Expo Go (en el celular) | Probar la app | Sí |
| Rust y Visual Studio Build Tools (C++) | Correr la API de Rust en la PC | Sólo para tocar el backend |
| PostgreSQL 17 o más nuevo | Base local para esa API | Sólo para tocar el backend |

## 2. Bajar el código

El trabajo actual está en la rama **`migracion-rust`**, no en la principal:

```powershell
git clone -b migracion-rust https://github.com/AcrahcA/AppRe-Si.git
cd AppRe-Si
git config user.name "tu-usuario"
git config user.email "tu-correo"
cd mobile; npm ci; cd ..
cd admin; npm ci; cd ..
```

## 3. Completar los `.env`

Hay cuatro. Para trabajar en la app **alcanza con el primero**.

### `mobile/.env` (el único necesario para Expo Go)

```powershell
Copy-Item mobile/.env.example mobile/.env
```

```ini
EXPO_PUBLIC_API_URL=https://appre-si-rusr.onrender.com
```

Es la API de Rust en Render. No es secreta. Ojo: usa datos reales; probá con una cuenta de prueba.

### `backend-rust/.env` (sólo para correr la API de Rust en la PC)

```powershell
Copy-Item backend-rust/.env.example backend-rust/.env
```

| Variable | Qué poner |
|---|---|
| `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` | Dejar las del ejemplo: es una base **local** (`resi_pruebas`) |
| `POSTGRES_PASSWORD` | La clave que elegiste al instalar PostgreSQL en esa PC |
| `JWT_SECRET` | Una clave nueva, al menos 32 caracteres (comando abajo) |
| `VISION_API_URL` | Vacía = IA simulada. Para la real: `https://serverless.roboflow.com/<modelo>/<versión>` |
| `VISION_API_KEY` | Roboflow → Settings → API Keys |
| El resto | Dejar como está |

Generar el `JWT_SECRET`:

```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

Crear la base y arrancar:

```powershell
psql -U postgres -c "CREATE DATABASE resi_pruebas;"
cd backend-rust; cargo run
```

Funciona si http://localhost:5090/api/health responde `"ok":true`.
**Nunca poner acá los datos de Supabase:** es la base real, y las pruebas escriben y borran datos.

### `admin/.env` (sólo para correr el panel en la PC)

```ini
VITE_API_URL=http://localhost:5090
```

### `.env` de la raíz (sólo para la API vieja de C#)

No hace falta para seguir con Rust ni con la app. Si algún día se necesita, copiar `.env.example`; la sección 4 de
`GUIA_DE_EJECUCION.md` explica cada variable.

### Dónde están las claves de producción

En Render → el servicio → **Environment** (base de datos, `JWT_SECRET`, administrador y Roboflow). No hace falta
copiarlas a la PC para desarrollar. La contraseña de la base de Supabase no se puede volver a ver en Supabase, sólo cambiar.

## 4. Probar la app

Celular y PC en el mismo Wi-Fi:

```powershell
cd mobile
npx expo start --lan --port 8081 --clear
```

Escanear el QR con Expo Go. Si no conecta, permitir Node.js en el Firewall de Windows (redes privadas).

## 5. En qué quedó el proyecto (26/12/2026)

**Hecho:** API de Rust completa y publicada en Render; vista previa en vivo al escanear, navegación, caché en memoria y
3D sin internet, todo en `migracion-rust` y probado en Expo Go. La API de C# sigue siendo la oficial.

**La optimización de la app (estado al 31/12/2026 y cómo seguirla) está en `consigna.md`.** La lista de abajo es del
26/12 y en ese tema quedó vieja.

**Pendiente, en orden sugerido:**
1. Compilar el APK nativo y compararlo con la PWA en el mismo celular. Antes, cambiar `EXPO_PUBLIC_API_URL` en
   `mobile/eas.json`: todavía apunta a la API de C#.
2. Un solo visor 3D vivo por pantalla; el resto, imágenes fijas.
3. Contratar el servidor propio (se evalúa DonWeb: 4 vCPU, 8 GB de RAM, 120 GB). Falta que confirmen root, Docker, KVM,
   AVX2 y si se puede ampliar.
4. Guardar la caché en el celular (borrándola al cerrar sesión), miniaturas en Historial, frenar animaciones ocultas y
   cargar juegos y cámara recién al abrirlos.
5. Borrar las fotos de entregas a los 30 días: hoy no se borran nunca.
6. Reentrenar la IA: el modelo actual es YOLOv8n (liviano), con clases numéricas y alrededor de 75 % de acierto.
7. Juego de la palabra secreta: faltan palabras, es lento al poner letras y el teclado es chico.
8. Pasar el tráfico de C# a Rust, llevar `migracion-rust` a la rama principal y retirar C#.

**Decisiones tomadas:**
- No migrar el 3D a expo-gl. Si se edita `escena.js`, correr `npm run escena`.
- No desplegar C# desde `migracion-rust`: falla porque Rust ya agregó la columna `TemaPreferido`.
- No tocar a mano `__EFMigrationsHistory`. No eliminar C# hasta terminar el cambio.
- No subir `.claude/` ni `graphify-out/`.
- NFC y notificaciones push no funcionan en Expo Go: se prueban con un APK.
