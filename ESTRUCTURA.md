# Estructura del proyecto Re Sí! 🗂️

Este documento explica **cómo está organizada toda la carpeta**, **dónde vive cada código** y **cómo se conectan las partes**.
Para ejecutar el proyecto mirá la [Guía de ejecución](GUIA_DE_EJECUCION.md); para los cambios, el [Historial](HISTORIAL.md).

---

## 1. Vista general

```
AppRe-Si/
├── backend/          API REST en C# (.NET 10) — reglas de negocio y acceso a la base (la oficial por ahora)
├── backend-rust/     API REST en Rust (Axum + SQLx) — migración de backend/ por etapas, mismos contratos
├── admin/            Panel web del administrador (React + Vite)
├── mobile/           App de los alumnos (Expo / React Native)
├── docs/             Recursos de diseño: logos/ (logo principal + variantes, SVG y PNG), lobo-marino.svg (mascota)
├── .env.example      Plantilla de variables del backend y de la base (copiar a .env)
├── .nvmrc            Versión de Node.js del proyecto (26.13.1)
├── .gitignore        Archivos que nunca se suben (.env, node_modules, bin/obj, __pycache__…)
├── docker-compose.yml  PostgreSQL local (y la API con el perfil "full")
├── consigna.md       Requisitos y reglas de la migración del backend a Rust
├── README.md         Descripción técnica general
├── GUIA_DE_EJECUCION.md  Paso a paso para levantar todo
├── ESTRUCTURA.md     Este archivo
└── HISTORIAL.md      Registro de todas las actualizaciones
```

### Cómo se comunican

```
 ┌───────────────┐      HTTPS + JWT       ┌──────────────────────┐     Npgsql      ┌──────────────────────┐
 │ mobile (Expo) │ ─────────────────────► │                      │ ──────────────► │ PostgreSQL           │
 └───────────────┘                        │  backend (ASP.NET)   │                 │ (local / Docker /    │
 ┌───────────────┐      HTTPS + JWT       │  /api/...            │                 │  Supabase)           │
 │ admin (Vite)  │ ─────────────────────► │                      │                 └──────────────────────┘
 └───────────────┘                        │                      │  foto + API key ┌──────────────────────┐
                                          │                      │ ──────────────► │ Modelo de visión     │
                                          └──────────────────────┘                 │ (Roboflow, por       │
                                                    │ push                          │  API key)            │
                                                    ▼                               └──────────────────────┘
                                             Expo Push Service
```

- **Nadie más que el backend** habla con la base de datos y con la IA. La app y el panel sólo conocen la URL de la API.
- Las claves (base, JWT, IA) viven **sólo** en el `.env` de la raíz. La API de Rust lee su propio `backend-rust/.env`
  (nunca el de la raíz, que apunta a producción) y las dos usan las mismas variables.

---

## 2. `backend/` — API REST en C#

```
backend/
├── ReSi.slnx                     Solución (API + pruebas)
├── Dockerfile / .dockerignore    Imagen de producción de la API
├── .config/dotnet-tools.json     Herramienta dotnet-ef (migraciones)
├── ReSi.Api/
│   ├── Program.cs                Arranque: lee .env, registra servicios, JWT, CORS, Swagger,
│   │                             aplica migraciones y datos iniciales
│   ├── appsettings*.json         Sólo logging (las claves NO van acá)
│   ├── Controllers/              Endpoints HTTP (delgados: validan, llaman a servicios y responden)
│   │   ├── AuthController.cs        registro y login (alumnos y admin)
│   │   ├── PublicController.cs      escuelas/avatares para el registro + /api/health
│   │   ├── EstudiantesController.cs /api/me, dashboard, token de push
│   │   ├── RecreosController.cs     ¿hay recreo activo?
│   │   ├── EntregasController.cs    fotos, historial y canje NFC/QR
│   │   ├── AvataresController.cs    colección, invertir XP, activar, desbloquear
│   │   ├── GruposController.cs      grupos, roles, miembros y chat
│   │   └── AdminController.cs       todo el panel de administración
│   ├── Services/                 Lógica de negocio (no depende de HTTP)
│   │   ├── AppConfig.cs             lee las variables del .env (incluye SSL para Supabase)
│   │   ├── TokenService.cs          genera los JWT
│   │   ├── RecreoService.cs         calcula recreo activo / próximo según la hora del servidor
│   │   ├── ProgresionService.cs     niveles y etapas de avatares (8 niveles)
│   │   ├── RachaService.cs          racha diaria y vidas
│   │   ├── CodigoTacho.cs           normaliza códigos NFC/QR (mayúsculas, sin ":" "-" ni espacios)
│   │   ├── ArchivoService.cs        guarda fotos en disco (carpeta uploads)
│   │   ├── PushService.cs           notificaciones push de Expo
│   │   ├── Entregas/
│   │   │   └── EntregaService.cs    ciclo de vida de una entrega: crear, validar IA, canjear, expirar
│   │   └── Vision/                  integración con el modelo de visión (Roboflow, por API key)
│   │       ├── IVisionService.cs        contrato + ResultadoVision
│   │       ├── HttpVisionService.cs     llama a Roboflow con la API key
│   │       ├── RespuestaVisionParser.cs interpreta las respuestas (detección, clasificación)
│   │       └── MockVisionService.cs     validador simulado si VISION_API_URL está vacío
│   ├── Models/                   Entidades de la base (Escuela, Curso, Recreo, Tacho, Estudiante,
│   │                             Avatar, EstudianteAvatar, Entrega, Grupo, GrupoMiembro, Mensaje)
│   ├── Data/
│   │   ├── AppDbContext.cs          mapeo EF Core (índices, enums como texto, relaciones)
│   │   ├── Seeder.cs                avatares, admin inicial y escuela demo
│   │   └── Migrations/              migraciones generadas (no editar a mano)
│   └── Dtos/                     Objetos que entran/salen por la API + Mapper
└── ReSi.Tests/                   Pruebas xUnit de las reglas puras (parser IA, NFC, progresión, racha)
```

**Regla de la arquitectura:** un controller **no** contiene lógica de negocio compleja; la delega en `Services/`.
Así las reglas se pueden probar en `ReSi.Tests` sin levantar la API ni la base.

---

## 2b. `backend-rust/` — API REST en Rust (migración terminada, sin desplegar)

Reemplaza, módulo por módulo, a `backend/`: **mismas rutas, mismos JSON, mismos códigos HTTP y la misma base de datos**,
así la app y el panel no cambian. Están migradas **todas las rutas** (etapas 0 a 6: base, autenticación, datos
públicos y perfil, recreos y entregas, avatares y grupos, panel de administración, sitio web, fotos, perfil de iOS,
Swagger y datos iniciales) y la etapa 7 cerró las pruebas, la documentación y el Dockerfile. Pero **la API de C# sigue
siendo la oficial**: Rust todavía no se desplegó ni se eliminó nada de C#. El plan y el estado de cada etapa están en
[`backend-rust/README.md`](backend-rust/README.md); las reglas, en [`consigna.md`](consigna.md).

```
backend-rust/
├── Cargo.toml / Cargo.lock       Dependencias (Axum, Tokio, SQLx, Serde, Utoipa, Validator, jsonwebtoken, bcrypt…)
├── .env.example                  Variables (las mismas que la API de C#); el .env real no se sube a GitHub
├── Dockerfile / Dockerfile.dockerignore   Imagen para Render (contexto: la raíz del repo; lleva también el sitio)
├── scripts/comparar.mjs          Levanta C# y Rust a la vez, manda los mismos pedidos y compara las respuestas
├── migrations/                   SQL versionado: 0001 esquema inicial (idéntico al de EF Core), 0002 TemaPreferido
├── src/
│   ├── main.rs / lib.rs          arranque (lee sólo backend-rust/.env) y módulos
│   ├── config/                   variables de entorno (mismos nombres y valores por defecto que C#)
│   ├── database/                 pool de conexiones con reintentos y aplicación de las migraciones
│   ├── routes/                   tabla de rutas y orden de los middlewares
│   ├── handlers/                 capa HTTP: lee el pedido y arma la respuesta (auth, alumnos, recreos, entregas, avatares, grupos, admin, sitio, swagger, instalar)
│   ├── services/                 lógica de negocio: auth, JWT, BCrypt, racha, recreos, entregas, visión (Roboflow), avatares, grupos, push, panel, datos iniciales
│   ├── repositories/             consultas SQL parametrizadas ($1, $2…)
│   ├── models/                   filas de las tablas (Estudiante, Administrador…)
│   ├── dtos/                     JSON de entrada y salida
│   ├── middleware/               cabeceras de seguridad, CORS, anti-CSRF, autenticación por rol, límites de frecuencia, reglas del ruteo y archivos estáticos
│   ├── errors/                   errores centralizados con el mismo formato que la API de C#
│   ├── utils/                    fechas con el formato de .NET, lectura del JSON, validación con mensajes de ASP.NET, tipos MIME y ruta de Kestrel
│   └── docs.rs                   documento OpenAPI (Swagger UI en /swagger con ENABLE_SWAGGER=true)
└── tests/                        pruebas de integración contra PostgreSQL local (se niegan a correr contra una base remota)
```

**Regla de la arquitectura:** `handlers/` sólo traduce HTTP; la lógica va en `services/` y el SQL en `repositories/`.

---

## 3. `admin/` — Sitio web: página de inicio + panel del administrador

```
admin/
├── index.html                Página base (sin scripts en línea, para la CSP)
├── vite.config.js            Puerto 5173 · reenvía /api y /uploads a la API · agrega la CSP al compilar
├── scripts/
│   ├── cabeceras.mjs           Cabeceras de seguridad (CSP, HSTS, etc.) — las mismas que SitioWeb.cs de la API
│   ├── unir-pwa.mjs            Copia la PWA (mobile/dist) a dist/app  → npm run build:sitio
│   └── servir.mjs              Servidor de prueba como producción (puerto 8090) → npm run servir
├── public/
│   ├── logo.svg · logo-negativo.svg · lobo-marino.svg
│   ├── tema.js                 Aplica el modo claro/oscuro elegido antes de pintar (sin parpadeo)
│   ├── fotos/                  Fotos del equipo (WebP, sin datos GPS)
│   ├── capturas/               Capturas de la app para la sección de descarga
│   └── robots.txt              Que los buscadores no indexen /admin
└── src/
    ├── main.jsx              Punto de entrada (Router, tipografías locales y estilos)
    ├── App.jsx               Rutas: "/" inicio · "/admin/login" · "/admin/…" panel (se carga aparte)
    ├── styles.css            Estilos del panel
    ├── services/api.js       Cliente HTTP (cookie de sesión + cabecera anti-CSRF) y constantes
    ├── hooks/useApi.js       Cargar datos de la API + helper accion()
    ├── components/
    │   ├── Layout.jsx           barra lateral con íconos por sección + menú móvil
    │   └── Ui.jsx               Cabecera, Boton, Badge, Modal, Stat, Estado, Vacio
    └── pages/
        ├── Inicio.jsx           PÁGINA DE INICIO (portada, proyecto, historia con fotos, equipo, convocatoria, descarga)
        ├── inicio/contenido.js  todos los textos de la página de inicio (para corregirlos fácil)
        ├── inicio/inicio.css    estilos de la página de inicio (modo claro y oscuro)
        ├── Login.jsx            ingreso al panel
        ├── Dashboard.jsx        estadísticas y gráficos de barras
        ├── Escuelas.jsx / EscuelaDetalle.jsx  escuelas, cursos, recreos y tachos
        ├── Tachos.jsx           tachos + QR imprimible
        ├── Estudiantes.jsx      búsqueda, suspensión y reseteo de contraseña
        ├── Entregas.jsx         auditoría con fotos y filtros
        ├── Avatares.jsx         catálogo de avatares
        └── Grupos.jsx           moderación
```

Para agregar una sección del panel: crear `pages/Nueva.jsx`, sumarla a `RUTAS` en `App.jsx` (queda en `/admin/…`) y a `SECCIONES` en `components/Layout.jsx` (con su ícono de `lucide-react`).

---

## 4. `mobile/` — App de los alumnos (Expo)

```
mobile/
├── app.json / eas.json       Configuración de Expo y de los builds (APK)
├── metro.config.js           Permite empaquetar modelos 3D (.glb)
├── .env.example              EXPO_PUBLIC_API_URL
├── assets/                   Ícono, splash y modelos 3D (assets/models/<modelo>.glb + licencias/)
│                             assets/escena3d/visor.html: visor 3D del celular (generado, no editar a mano)
├── public/                   VERSIÓN WEB / PWA (se sirve en /app)
│   ├── index.html               página base: manifest, íconos, metadatos de iPhone
│   ├── manifest.webmanifest     nombre, íconos, colores y accesos directos de la app instalable
│   ├── sw.js · registrar-sw.js  service worker (funciona sin conexión; nunca guarda datos de la API)
│   ├── iconos/                  íconos de la PWA (Android, iPhone, favicon)
│   └── escena3d/                visor 3D para la web (iframe aislado; escena.js y vendor/ se generan)
├── scripts/
│   ├── preparar-escena.mjs      arma la escena 3D del celular y de la web    → npm run escena
│   ├── preparar-web.mjs         lo anterior + copia el lector de QR (zxing) a public/
│   ├── post-export-web.mjs      agrega la CSP y completa el service worker  → npm run export:web
│   └── probar-juegos.mjs        pruebas de la lógica de los minijuegos      → npm run test:juegos
├── herramientas/
│   ├── aligerar_glb.py       Achica un .glb ya empaquetado (índices de 16 bits, texturas WebP)
│   ├── optimizar_modelos.py  Optimiza modelos glTF (texturas, datos sin uso, materiales, orientación)
│   └── empaquetar_glb.py     Junta gltf + bin + texturas en un solo .glb (necesario para el APK)
├── app/                      PANTALLAS (expo-router: cada archivo es una ruta)
│   ├── _layout.tsx              raíz: fuentes (Nunito), tema, sesión (AuthProvider) y navegación
│   ├── index.tsx                redirige a bienvenida o a las pestañas
│   ├── bienvenida.tsx           pantalla inicial con el lobo
│   ├── login.tsx                inicio de sesión (lobo interactivo)
│   ├── registro.tsx             registro en 3 pasos
│   ├── perfil.tsx               datos del alumno y cerrar sesión
│   ├── (tabs)/                  pestañas inferiores
│   │   ├── _layout.tsx             usa la TabBar propia
│   │   ├── index.tsx               Inicio (avatar, recreo, progreso, racha)
│   │   ├── avatares.tsx            colección e inversión de XP
│   │   ├── escanear.tsx            cámara (sólo en recreo) + análisis IA
│   │   ├── historial.tsx           entregas con filtros
│   │   └── grupos.tsx              grupos y creación
│   ├── canje/[id].tsx           validación en el tacho por NFC o QR
│   ├── juegos/                  MINIJUEGOS (se abren desde la tarjeta "Minijuegos" de Inicio)
│   │   ├── index.tsx               lista de juegos (sale de src/juegos/comun/catalogo.ts)
│   │   ├── palabra-secreta.tsx     adivinar la palabra: desafío del día + práctica
│   │   └── lobos-en-la-costa.tsx   puzzle de ubicación por filas, columnas y playas
│   └── grupo/[id]/              chat (index.tsx) y ajustes/roles (ajustes.tsx)
└── src/                      CÓDIGO REUTILIZABLE
    ├── theme/
    │   ├── tokens.ts            tokens del MANUAL DE MARCA: paleta clara y oscura, tipografía (Nunito), espaciado, sombras
    │   ├── tema.tsx             modo claro/oscuro: TemaProvider, useColores(), crearEstilos(). Arranca en claro y recuerda la elección
    │   └── SincronizarTema.tsx  guarda la elección también en la cuenta del alumno (PUT /api/me/tema) y la restaura al iniciar sesión
    ├── api/
    │   ├── client.ts               cliente HTTP base (timeouts, errores, subida de fotos)
    │   ├── servicios.ts            una función tipada por endpoint (authApi, entregasApi, gruposApi…)
    │   └── types.ts                tipos de los datos de la API
    ├── context/
    │   ├── AuthContext.tsx         sesión del alumno (token en SecureStore)
    │   └── PreferenciasContext.tsx preferencias visuales (forma del avatar), guardadas en el celular
    ├── hooks/
    │   ├── useCarga.ts             carga datos al enfocar la pantalla + "tirar para actualizar"
    │   ├── useConexion.ts          detecta si hay internet y avisa cuando vuelve
    │   ├── useServidorLento.ts     avisa cuando el servidor (Render) tarda en despertar
    │   └── useMovimientoReducido.ts respeta la opción de accesibilidad "Reducir movimiento"
    ├── lib/
    │   ├── nfc.ts                  lectura de stickers NFC (texto, URI o ID del chip)
    │   ├── push.ts                 registro de notificaciones push
    │   ├── foto.ts                 achica y recomprime la foto antes de mandarla a la IA
    │   ├── almacen.ts              guardado clave/valor (SecureStore o localStorage)
    │   ├── cache.ts                caché en memoria de las pestañas
    │   ├── datosGuardados.ts       copia cifrada en el celular (en la web, datosGuardados.web.ts no guarda nada)
    │   ├── datosSeguros.ts         lista de campos que se pueden guardar
    │   ├── boveda.ts               vencimiento y borrado de esa copia (npm run test:datos)
    │   └── entorno.ts              detecta Expo Go / web
    ├── juegos/                  LÓGICA Y COMPONENTES DE LOS MINIJUEGOS (código 100 % propio)
    │   ├── comun/                  azar.ts (semillas, fecha del día) · progreso.ts (guarda en el celular) · catalogo.ts
    │   │                           · BotonPista.tsx (botón de pista con espera de 8 s y animación)
    │   ├── palabra-secreta/        logica.ts · palabras.ts (diccionario propio) · Tablero.tsx · Teclado.tsx
    │   │                           (teclado y tablero memoizados para que cada letra aparezca al instante)
    │   └── lobos-en-la-costa/      logica.ts (generador con solución única + solucionador) · Tablero.tsx · IconoLobo.tsx
    ├── constantes/
    │   ├── roles.ts             cómo se muestra cada rol de grupo
    │   └── creditos.ts          créditos de los modelos 3D (los exige la licencia CC BY)
    └── components/
        ├── ui/                     KIT DE COMPONENTES BASE (usar siempre estos)
        │   ├── Boton, Campo, Tarjeta, Chip/Insignia, BarraProgreso, Texto, TituloSeccion
        │   ├── Presionable            efecto "squish" + vibración al tocar
        │   ├── Aparecer               animación de entrada escalonada
        │   ├── FormularioTeclado      scroll de formularios que no salta con el teclado (login, registro)
        │   ├── ContadorAnimado        números que cuentan hasta su valor (XP, racha…)
        │   ├── Esqueleto              placeholders con brillo mientras carga
        │   └── Estados                Cargando, EstadoVacio, MensajeError
        ├── Encabezado.tsx          parte superior sin barra: botón de perfil/volver + píldora de XP
        ├── SelectorForma.tsx       elegir ver el avatar en círculo, cuadrado o rectángulo
        ├── FondoOrganico.tsx       hojas flotantes decorativas (bienvenida / login)
        ├── SegmentosNivel.tsx      los 8 niveles que se llenan uno por uno
        ├── TabBar.tsx              barra inferior con íconos y botón central "Reciclar"
        ├── LoboMarino.tsx          mascota animada e interactiva
        ├── marca/Logo.tsx          logo oficial (variante principal / negativa según el tema)
        ├── AvatarArt.tsx           avatar con su modelo 3D, o su imagen con `fijo` (en todas las pantallas)
        ├── TarjetaPersonaje.tsx    tarjetas inclinadas de Avatares (abierta en 3D / cerrada)
        ├── escena3d/Escena3D.tsx   única entrada al 3D (modelo, etapa, tamaño, activa, onTocar); se pausa sola
        │   ├── VisorEscena(.web).tsx   motor de cada plataforma: WebView en el celular, iframe en la web
        │   ├── modelos.ts · tipos.ts   archivo de cada modelo · contrato entre la app y el motor
        │   └── escena.js               la escena: maceta, hornero, zoom, sacudida, vuelos (después: npm run escena)
        ├── MarcoCamara.tsx         marco de cámara con esquinas y línea de escaneo
        ├── Celebracion.tsx         modal de festejo con confeti
        └── GrupoImagen.tsx         imagen de grupo (catálogo de íconos o foto)
```

**Reglas de la arquitectura móvil**
1. Las pantallas (`app/`) **no** arman URLs: llaman a `src/api/servicios.ts`.
2. Los colores, fuentes y espacios salen de `src/theme` (nada de `#hex` sueltos en pantallas).
3. Los botones, campos y tarjetas salen de `src/components/ui` para que todo se vea igual.
4. Íconos: siempre de `lucide-react-native` (no emojis como íconos).

---

## 4b. `android-pwa/` — la app web como APK de Android

Proyecto Android mínimo (Trusted Web Activity) que abre `https://appre-si.onrender.com/app/` a pantalla completa.
`construir.sh` lo compila y deja `admin/public/descargas/ReSi.apk`. La firma (`firma/`) no está en GitHub.
Ver `android-pwa/README.md`.

---

### Minijuegos

- Separación: `src/juegos/<juego>/logica.ts` es TypeScript puro (sin React) y se prueba con `npm run test:juegos`;
  los componentes y la pantalla sólo dibujan. Para sumar un juego: carpeta en `src/juegos/`, pantalla en `app/juegos/`
  y una entrada en `catalogo.ts`.
- No usan el servidor ni dan XP: el progreso (estadísticas, racha, partida en curso) queda en el celular.
- **Origen y licencias:** todo el código, el diccionario y los tableros son propios de Re Sí. No se copió código ni listas
  de otros juegos, así que no hay licencias de terceros que cumplir. Las mecánicas (adivinar palabras con pistas, puzzle
  de ubicación tipo "Star Battle") son libres; por eso los juegos tienen nombre y diseño propios y no usan marcas ajenas.
- Diccionario: `palabras.ts` (5 letras, sin tildes, con Ñ). Para sumar palabras, agregalas ahí y corré `npm run test:juegos`.

---

## 5. Dónde tocar según lo que quieras cambiar

| Quiero… | Archivo(s) |
|---|---|
| Cambiar colores / tipografías de la app | `mobile/src/theme/tokens.ts` (respetar el Manual de Marca); la fuente (Nunito) se carga en `mobile/app/_layout.tsx` |
| Cambiar el tema con el que arranca la app | `mobile/src/theme/tema.tsx` (hoy: claro) |
| Cambiar colores del panel | variables `:root` en `admin/src/styles.css` |
| Cambiar cuánta XP da un canje o el tiempo de canje | `.env` → `XP_POR_CANJE`, `CANJE_EXPIRACION_MINUTOS` |
| Cambiar la curva de niveles | `backend/ReSi.Api/Services/ProgresionService.cs` |
| Aceptar más materiales / cambiar umbral de la IA | `backend/ReSi.Api/Services/Vision/RespuestaVisionParser.cs` |
| Cambiar cómo se lee el NFC | `mobile/src/lib/nfc.ts` (app) y `Services/CodigoTacho.cs` (backend) |
| Agregar un endpoint (API de C#) | `Controllers/` + lógica en `Services/` + función en `mobile/src/api/servicios.ts` |
| Agregar un endpoint (API de Rust) | `backend-rust/src/`: ruta en `routes/`, `handlers/`, lógica en `services/`, SQL en `repositories/` |
| Agregar una tabla/campo | `Models/` + `AppDbContext.cs` + nueva migración (`dotnet ef migrations add …`) **y** un archivo nuevo en `backend-rust/migrations/` (SQL con `IF NOT EXISTS`) |
| Agregar una pantalla en la app | nuevo archivo en `mobile/app/` |
| Agregar una pestaña inferior | `mobile/app/(tabs)/` + `PESTANAS` en `src/components/TabBar.tsx` |
| Agregar un avatar 3D | `mobile/assets/models/` + `tipos.ts` y `modelos.ts` en `src/components/escena3d/` + `modeloDe()` en `AvatarArt.tsx` |
