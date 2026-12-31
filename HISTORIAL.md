# Historial de actualizaciones de Re Sí! 📝

Registro de **todos los cambios** del código, del más nuevo al más viejo.
Cada vez que se haga un cambio importante, agregá una entrada arriba de todo con: fecha, versión, autor y qué cambió.

Formato de cada entrada:
- **Nuevo** → funcionalidades agregadas
- **Mejorado** → cambios en algo que ya existía
- **Corregido** → errores arreglados
- **Seguridad** → cosas relacionadas a claves y datos
- **Acción necesaria** → lo que cada integrante tiene que hacer después de `git pull`

---

## v3.9 — 2026-12-31 · La app abre con lo último que viste

### Nuevo
- **Datos guardados en el celular** (Inicio, Avatares, Historial y Grupos): la app abre sin esperar al servidor y actualiza
  por detrás. Avisa
  "Sin conexión a internet" o "El servidor no está disponible" según el caso, y al volver internet se actualiza sola.

### Seguridad
- Cifrados con AES-256-GCM, con la llave en el almacén seguro del sistema y atados a la sesión.
- Sólo entra una lista de campos permitidos (`datosSeguros.ts`): sin contraseñas, token, nombre de usuario, direcciones de
  fotos ni mensajes. Se borran al cerrar sesión o cambiar de cuenta y vencen a los 7 días. En la web no se guarda nada.

### Corregido
- Abrir la app sin red o con el servidor caído cerraba la sesión. Ahora sólo la cierra un rechazo del servidor.

### Acción necesaria después de `git pull`
- `npm install` en `mobile/` (se sumaron `expo-crypto` y `expo-network`). Para usarlo en un APK hay que compilar uno nuevo.
- Pruebas: `npm run test:datos`.

---

## v3.8 — 2026-12-31 · Avatares: diseño nuevo, vista previa y más velocidad

### Nuevo
- **Avatares con tarjetas inclinadas** (`TarjetaPersonaje.tsx`): el elegido se abre grande, con su modelo 3D para girarlo
  y tocarlo (sin barra de zoom, que sigue en Inicio).
- **El avatar que se usa en Inicio va primero** en la lista.
- **Vista previa de los bloqueados:** se pueden abrir y ver en 3D. Para usarlos en Inicio hay que desbloquearlos, como antes.
- Mientras arranca el 3D se ve la imagen del avatar, en lugar de un indicador de carga.

### Mejorado
- **Cambio de avatar más fluido:** las tarjetas se deslizan a su lugar (`Reubicar`) y el 3D se enciende al terminar la
  animación, para no trabarla.
- **Un solo avatar 3D vivo por lista.** En Avatares y en el registro cada avatar abría su propio visor 3D; ahora sólo lo
  abre el elegido y el resto es una imagen sacada de la misma escena (`AvatarArt` con `fijo`, `assets/avatares/`).
  Si cambian los modelos, las imágenes se regeneran con `mobile/herramientas/fotos_avatares.mjs`.

---

## v3.7 — 2026-12-23 · Avatares 3D más livianos y sin internet

### Mejorado
- **El 3D ya no baja Three.js de internet:** viaja dentro de la app (`mobile/assets/escena3d/visor.html`, unos 0,7 MB).
- **Las escenas se pausan** cuando su pantalla no está a la vista (otra pestaña o el perfil encima) y retoman al volver.
- **Cambiar la forma o el tamaño del avatar no recrea el visor:** la escena se adapta sola.
- `tomatera.glb` pasa de 484 a 387 KB. La textura de las hojas quedó idéntica y la de los tomates, sin diferencia visible.
- Todo el 3D quedó detrás de `Escena3D`, para poder cambiar de motor sin tocar las pantallas.

### Acción necesaria después de `git pull`
- Ninguna para usar la app. Si editás `src/components/escena3d/escena.js` o `public/escena3d/`, corré `npm run escena`.

---

## v3.6 — 2026-12-19 · Detección en vivo al escanear (sólo con la API de Rust)

### Nuevo
- **Recuadro sobre el residuo mientras apuntás la cámara.** La app manda un cuadro chico (~320 px, 15–30 KB) cada
  ~1,2 s a `POST /api/entregas/previsualizar` y muestra el recuadro de la botella con un aviso: «¡Listo! Apretá el
  botón», «Acercá más el residuo», «Alejá un poco el celular», «Se ve poco claro: probá con más luz» o «No detecto
  ningún residuo». El botón de tomar la foto se pone verde cuando está listo, pero nunca se bloquea.
- La vista previa **no crea entregas ni guarda fotos**, y fuera del recreo no consulta a la IA.
- Cuida el costo del modelo: un cuadro a la vez, se frena con la app en segundo plano o al sacar la foto, espacia las
  consultas cuando ya está todo bien, se corta a los 70 cuadros (hay un botón «Seguir detectando») y el servidor
  limita a 50 por minuto por alumno.
- Contra la API vieja de C# (producción) la función se apaga sola (responde 404) y el escaneo sigue como siempre.

### Límites conocidos
- La IA no mide la luz: «poco claro» sale de la confianza del modelo. El aviso de distancia sale del tamaño del
  recuadro. Tiene ~1–2 s de retraso, no es video fluido.

---

## v3.5 — 2026-12-19 · API en Rust terminada (etapas 2 a 7)

### Acción necesaria después de `git pull`
1. **Ninguna para usar la app:** la API de Rust **no se desplegó**; Render sigue usando la de C# y no se eliminó nada de C#.
2. Para probar la app con la API de Rust: sección 14.4 de `GUIA_DE_EJECUCION.md`. Ojo: sin `EXPO_PUBLIC_API_URL` la app
   usa producción.
3. Antes de apuntar Render a Rust, leer "Pasar de C# a Rust" en `backend-rust/README.md`: al arrancar contra Supabase
   Rust agrega la columna `TemaPreferido` si falta (el mismo cambio pendiente de la v3.4) **y después C# ya no arranca**
   sobre esa base hasta registrar esa migración en `__EFMigrationsHistory` (probado en local con una copia). Decisión: desplegar primero la versión actual de C# para que aplique y registre `TemaPreferido`, y recién después pasar a Rust, sin tocar `__EFMigrationsHistory` desde Rust ni a mano.

### Nuevo
- **`backend-rust/` migrada por completo**, con las mismas rutas, JSON, códigos HTTP y base de datos que la de C#:
  - **Etapa 2:** `/api/public` y `/api/me` (perfil, pantalla de inicio, progresión, recreo, push y tema).
  - **Etapa 3:** recreos y entregas (foto con IA, canje por NFC o QR).
  - **Etapa 4:** avatares y grupos (colección, XP, desbloqueos, roles, mensajes, imagen y notificaciones push).
  - **Etapa 5:** panel de administración (`/api/admin`: escuelas, cursos, recreos, tachos, alumnos, auditoría, avatares, grupos).
  - **Etapa 6:** sitio web y PWA, fotos subidas (`/uploads`), perfil de iOS, `assetlinks.json`, Swagger UI y datos iniciales
    (avatares, administrador y escuela demo).
  - **Etapa 7:** `Dockerfile` para Render (contexto: la raíz del repo), documentación final (variables de entorno, pruebas,
    compilación y despliegue) y sección 10 de `consigna.md`.
- **`backend-rust/scripts/comparar.mjs`:** levanta las dos APIs a la vez contra la misma base local y compara código,
  cabeceras y JSON. Última corrida completa (con el binario release): 807 respuestas iguales, 103 diferencias conocidas
  y aceptadas, 0 diferencias nuevas y 0 datos de prueba sobrantes.
- 218 pruebas (127 unitarias y 91 de integración contra PostgreSQL local), con `cargo fmt`, `cargo check` y `cargo clippy`
  sin advertencias.

### Mejorado
- Las diferencias conocidas con la API de C# (cosas que ningún cliente usa) están listadas en `backend-rust/README.md`.

### Pendiente (decisión del equipo)
- Desplegar Rust en Render, usar Supabase con Rust y aplicar `TemaPreferido` en Supabase.
- Eliminar el backend de C#: sólo después de aprobar el reemplazo.
- El `Dockerfile` se construyó y se probó en local contra una base de prueba; falta probarlo contra una copia de la
  base de Supabase y en Render.

---

## v3.4 — 2026-12-18 · Minijuegos, tema persistente, tipografía Nunito, limpieza y API en Rust (etapas 0 y 1)

### Acción necesaria después de `git pull`
1. **Rama `migracion-rust`:** todo esto está en esa rama, no en la principal. La API de Rust **no se despliega en Render**
   todavía: Render sigue usando la API de C#.
2. **Base de datos (importante):** se agregó la columna `TemaPreferido` a `Estudiantes` (migración
   `20261218000000_AgregarTemaPreferido`). La API de C# aplica sus migraciones al arrancar, así que **el primer deploy de
   C# con este código modifica la base de Supabase** (agrega una columna vacía; no toca ni borra datos). Hacerlo a propósito.
3. En `mobile/` y `admin/`: `npm install` (cambiaron dependencias: Nunito en lugar de Buenard/Arimo, Expo 58 alineado).
4. Volver a generar el sitio con `cd admin && npm run publicar` antes del deploy (la PWA incluye la fuente y los juegos).
5. Para la API en Rust (opcional): ver la sección 14 de `GUIA_DE_EJECUCION.md`.

### Nuevo
- **Minijuegos** (tarjeta en Inicio, código 100 % propio y textos en español):
  - **Palabra Secreta**: adivinar la palabra del día (diccionario propio, con Ñ) más modo práctica.
  - **Lobos en la Costa**: puzzle de ubicación por filas, columnas y playas, con solución única.
  - No dan XP ni usan el servidor; el progreso queda en el celular. Pruebas de la lógica: `npm run test:juegos`.
  - El botón de **pista** tiene una espera de 8 s con animación (barra que se llena y foco que late), para que no se use todo el tiempo.
- **Tema claro/oscuro persistente:** la app siempre arranca en **claro**; la elección del alumno (claro, oscuro o
  automático) se guarda en el celular **y en su cuenta** (`PUT /api/me/tema`), así sigue igual al cerrar sesión,
  reinstalar la app o entrar desde otro celular.
- **`backend-rust/`**: la API reescrita en Rust (Axum, SQLx, Tokio, Serde, Utoipa, Validator), con las mismas rutas,
  JSON y códigos HTTP que la de C#.
  - **Etapa 0:** configuración, pool de PostgreSQL con reintentos, migraciones SQL versionadas (esquema idéntico al de
    EF Core, verificado con `pg_dump`), errores centralizados, cabeceras de seguridad, CORS, OpenAPI y `/api/health`.
  - **Etapa 1:** `POST /api/auth/register`, `/login`, `/admin/login`, `GET /admin/sesion`, `POST /admin/logout`; JWT
    compatible (un token de una API lo acepta la otra), BCrypt, cookie del panel, protección anti-CSRF y los mismos
    límites de intentos. Comparada contra la API de C# con las dos corriendo a la vez: 42 verificaciones sin diferencias.
  - 50 pruebas (unitarias y de integración contra PostgreSQL local) + `cargo fmt` y `cargo clippy` sin advertencias.
- `consigna.md` con los requisitos y reglas de la migración.

### Mejorado
- **Tipografía:** toda la app usa **Nunito** (redonda, números claros).
- **Palabra Secreta más rápida:** teclado y tablero memoizados, vibración al tocar y animaciones cortas; las letras
  aparecen al instante y todo tiene más aire entre elementos.
- Expo SDK 58 con las dependencias alineadas (`expo install --fix`).

### Eliminado
- **`vision-yolo/`** (servicio local de IA en Python con `yolo26n.pt`): no se usaba, la IA corre en Roboflow por API key.
  También se quitaron sus referencias en el código, los comentarios, la documentación y `.gitignore`.
- `mobile/dist-test/` (exportación de prueba que se había subido por error) y un archivo suelto llamado `git`.

---

## v3.3 — 2026-12-04 · La app se descarga e instala de verdad en Android (APK de la app web)

### Acción necesaria después de `git pull`
1. En Render, servicio de la API → **Manual Deploy → Deploy latest commit**.
2. Usar siempre **https://appre-si.onrender.com**. El sitio aparte "…-web.onrender.com" (creado con Blueprint) ya no
   se usa y se puede borrar en Render (se quitó `render.yaml`).
3. Guardar en un lugar seguro la firma del APK (`android-pwa/firma/`, se entregó aparte; no está en GitHub).

### Corregido
- **En Android el botón decía "Este navegador no instala apps"** (se vio en un video). Causa: Chrome sólo habilita
  su instalación después de que la persona usó la página ~30 segundos, y el botón se rendía a los 2,5 s.
  Además se estaba probando en el sitio aparte de Render, no en `appre-si.onrender.com`.

### Nuevo
- **APK de la app web** (`android-pwa/`, Trusted Web Activity, paquete `com.resi.web`, < 1 MB): en Android, si Chrome
  todavía no ofrece instalar, el botón **Descargar** baja `ReSi.apk` al instante → Abrir → Instalar → aparece en la
  pantalla. Abre la PWA a pantalla completa y siempre muestra la última versión, sin recompilar.
- `/.well-known/assetlinks.json` (lo sirve la API): Android verifica que la app es de este sitio y la abre sin
  barra de direcciones. El APK se descarga como archivo (`Content-Disposition: attachment`).
- `android-pwa/construir.sh` para recompilar el APK (sólo si cambia nombre, ícono, colores o dirección).

---

## v3.2.3 — 2026-12-04 · Instalar en iPhone con un botón (perfil de Apple)

### Acción necesaria después de `git pull`
1. En Render, servicio de la API → **Manual Deploy → Deploy latest commit**.

### Nuevo
- **iPhone:** el botón **Descargar** baja un perfil de configuración de Apple (`.mobileconfig`) que instala el ícono
  de ReSí! en la pantalla de inicio (Web Clip a pantalla completa). iOS pide confirmarlo en Ajustes → Perfil
  descargado → Instalar (protección obligatoria de Apple). Lo genera la API en `GET /instalar/ReSi.mobileconfig`
  con la dirección del propio sitio. Sólo contiene el acceso directo; se puede borrar cuando se quiera.
- En navegadores de iPhone que no son Safari (Chrome, Instagram) el botón explica que hay que abrir la página en
  Safari y permite copiar el enlace.
- 2 pruebas nuevas del perfil (20 en total).

---

## v3.2.2 — 2026-12-04 · La API sirve el sitio: la app se instala desde appre-si.onrender.com

### Acción necesaria después de `git pull`
1. En Render, servicio de la API → **Manual Deploy → Deploy latest commit**. Nada más (no hace falta crear otro sitio).

### Corregido
- **No se podía instalar la app desde el celular**: el sitio web (inicio + panel + PWA) nunca llegó a publicarse
  (hacía falta crear otro servicio en Render). Ahora **la API sirve el sitio completo** desde `wwwroot`, en la misma
  dirección: `https://appre-si.onrender.com` → inicio, `/admin` → panel, `/app` → la app instalable.
  Chrome la marca como instalable sin errores. Cabeceras de seguridad iguales a las del sitio (`Services/SitioWeb.cs`).

### Mejorado
- La app instalada abre al instante aunque el servidor gratis de Render esté "dormido" (usa la versión guardada si
  la red tarda más de 3 s).
- Nuevo `npm run publicar` (admin): exporta la app, compila el sitio y lo copia a la API.
- La ventana de "¡Listo!" aclara que la app aparece en la pantalla de inicio / menú de apps (no en Descargas).

---

## v3.2.1 — 2026-12-03 · El botón "Descargar" instala la app de verdad

### Acción necesaria después de `git pull`
1. Volver a publicar el sitio en Render (cambió `render.yaml`: cabecera `Service-Worker-Allowed`).

### Corregido
- **La app no se podía instalar desde la página de inicio**: el botón sólo mostraba instrucciones. Causa: la
  instalación (manifest + service worker) existía únicamente dentro de `/app`, así que el navegador no ofrecía
  instalar en `/`. Ahora la página de inicio también es parte de la app instalable (manifest con alcance `/` y
  service worker que cubre todo el sitio, pero sólo guarda archivos de `/app`).

### Mejorado
- **Android / computadora:** "Descargar" abre la ventana del navegador para instalar → "Instalando ReSí!…" →
  "¡Listo! ya está instalada" y aparece el ícono en la pantalla. Después el botón dice "Abrir ReSí!".
  Funciona igual desde el botón de la portada.
- **iPhone:** Apple no deja instalar con un botón; se muestra en una ventanita abajo, con flecha a la barra de
  Safari: Compartir → Agregar a inicio. Si se agrega desde la página de inicio, el ícono abre directo la app.
- Navegadores que no instalan apps: se ofrece usarla en el navegador (o descargar el APK si hay `APK_URL`).

---

## v3.2 — 2026-12-03 · Página de inicio, app instalable (PWA) y panel con sesión segura

### Acción necesaria después de `git pull`
1. `cd admin && npm install` y `cd mobile && npm install` (tipografías locales, `barcode-detector`, `three`).
2. El panel ahora está en **`/admin`** (la raíz `/` es la página de inicio).
3. Redesplegar la **API** en Render (sesión del admin por cookie + protección anti-CSRF).
4. Publicar el sitio: en Render **New → Blueprint** con este repo (usa `render.yaml`) y agregar la dirección del
   sitio a `CORS_ORIGINS` de la API. Detalle en `GUIA_DE_EJECUCION.md`, sección 13.
5. Los `.env` no cambiaron (`VITE_API_URL` del admin ya no se usa).

### Nuevo
- **Página de inicio pública** (`admin/src/pages/Inicio.jsx`): quiénes somos (ET 20 y ET 37), de qué trata ReSí!,
  cómo funciona, la historia del proyecto con las fotos del equipo (al bajar, cada foto aparece y la anterior se
  desvanece), la convocatoria **Jóvenes por la Acción Climática** y quién la financia (Bloomberg Philanthropies ·
  Youth Climate Action Fund), lo que viene y el agradecimiento a **Escuelas Verdes**.
  Modo **claro y oscuro** con botón sol/luna (recuerda la elección), animaciones suaves (se apagan si el sistema pide
  menos movimiento), tipografías Bricolage Grotesque + Figtree (+ Buenard de la app) servidas desde el sitio.
  Textos editables en `admin/src/pages/inicio/contenido.js`.
- **Sección de descarga** con capturas de cada pantalla de la app y botón llamativo: abre una ventana con los pasos
  para Android o iPhone (detecta el celular) y el botón "Abrir ReSí!".
- **La app como PWA** en `/app`: se instala desde el navegador en Android y en iPhone, con todo lo de la app
  (cámara + IA, historial, validación en el tacho, avatares 3D, grupos, perfil). Funciona sin conexión para abrirse,
  se actualiza sola, y muestra una tarjeta "Instalar app" (bienvenida y perfil).
  - Validación por **QR** con la cámara en cualquier celular; **NFC** en Chrome para Android (Web NFC).
  - Visor 3D web en un iframe aislado con Three.js servido desde el sitio.
  - El APK sigue igual; además la PWA se puede empaquetar como APK con PWABuilder.
- `render.yaml`: publica inicio + panel + PWA como un solo sitio estático gratis, con las cabeceras de seguridad.
- `npm run build:sitio` y `npm run servir` (admin) para compilar y probar todo junto como en producción.

### Seguridad
- **Sesión del admin en cookie** `__Host-resi_admin`: `HttpOnly` (JavaScript no la puede leer), `Secure`,
  `SameSite=Strict`, 8 horas. Ya no se guarda el token en `localStorage`. Cerrar sesión la borra en el servidor.
- **Anti-CSRF:** con la cookie, todo cambio exige la cabecera `X-ReSi-Csrf: 1` (otros sitios no la pueden mandar).
- Nuevos endpoints: `GET /api/auth/admin/sesion` y `POST /api/auth/admin/logout`.
- **CSP estricta** en el inicio, el panel y la PWA: sólo scripts propios, sin Google Fonts ni CDNs
  (el lector de QR en WebAssembly también se sirve desde el sitio: `'wasm-unsafe-eval'` permite sólo compilar WASM).
- Anti-clickjacking, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (sólo cámara para la app).
- `robots.txt` y `noindex` para `/admin`. Fotos publicadas sin datos GPS/EXIF.
- 5 pruebas nuevas de la sesión del admin (18 en total).

### Mejorado
- Textos: "separar residuos" / "escanear" en lugar de "reciclar" (panel, app y descripción del avatar mariposa).
  Las bases ya creadas conservan la descripción anterior del avatar (se cambia desde el panel → Avatares).
- Se borraron dos archivos `.whl` de Python que se habían subido por error en la v3.1.

---

## v3.1.2 — 2026-12-03 · Causa real del formulario que saltaba de campo en campo

### Corregido
- **El foco saltaba solo al campo siguiente** (login: de Usuario a Contraseña y se cerraba el teclado; registro: daba
  vueltas por todos los campos). Se vio en un video en Expo Go (Android).
  Causa: al enfocar un `Campo` se le agregaba sombra (`shadowColor` + `elevation`). En la nueva arquitectura de
  React Native (Fabric) eso convierte la caja en otro tipo de vista nativa ("stacking context") y el `TextInput` se
  vuelve a montar dentro de ella. Android le quita el foco y se lo pasa al campo siguiente, que hace lo mismo → bucle.
  Solución: el foco ahora sólo cambia colores (borde y fondo) y la caja es siempre una vista propia (`collapsable={false}`).
  **Regla para el equipo:** nunca agregar/quitar sombra, `elevation`, `opacity`, `transform` o `zIndex` en el contenedor
  de un `TextInput` según el foco.

---

## v3.1.1 — 2026-12-03 · Arreglo definitivo del teclado en login y registro

### Acción necesaria después de `git pull`
1. Generar un APK nuevo (`npm run build:apk`): cambió `softwareKeyboardLayoutMode` en `app.json`.

### Corregido
- **La pantalla "se volvía loca" al pasar de un campo a otro** (login y registro, Android). Causa: con la app dibujada
  detrás de las barras del sistema (edge-to-edge), el modo `"pan"` corría la ventana entera en cada campo enfocado y la
  devolvía a su lugar al cambiar de campo. En iOS se corregía dos veces (`KeyboardAvoidingView` + insets automáticos).
- Nuevo `FormularioTeclado` (`src/components/ui/FormularioTeclado.tsx`): la ventana queda quieta (`"resize"`),
  se agrega abajo un espacio del alto del teclado y **sólo si el campo enfocado queda tapado** se desplaza lo justo
  para verlo. Si el campo ya se ve, no se mueve nada. En iOS lo resuelve el sistema. `Campo` avisa solo cuando se enfoca.

---

## v3.1 — 2026-12-03 · Logo nuevo, conexión con Render, teclado en Android y modelos 3D en el APK

### Acción necesaria después de `git pull`
1. En `mobile/`: `npx expo start -c` (cambió `metro.config.js` y los modelos 3D ahora son `.glb`).
2. Generar un APK nuevo (`npm run build:apk`): cambian el ícono, la pantalla de inicio y `softwareKeyboardLayoutMode`.
3. Redesplegar la API en Render (ahora escucha en la variable `PORT` y lee la IP real del alumno).
4. Los `.env` no cambiaron.

### Nuevo
- **Logo nuevo** (flechas de reciclaje con el pájaro y la mariposa), vectorizado y **sin fondo**.
  Principal = colores originales. Variantes: `marca`, `negativo` (fondos oscuros), `turquesa`, `verde`, `blanco`, `negro`
  en `docs/logos/` (SVG + PNG 1024 px, vista previa en `muestras.png`).
- Componente `src/components/marca/Logo.tsx` (elige solo la variante principal o negativa según el modo claro/oscuro).
  Se usa en bienvenida, login y registro. Ícono, ícono adaptativo y splash del APK regenerados (fondo verde claro `#E9F5E1`).
  En el panel admin: favicon, barra lateral y login. El lobo marino sigue como **mascota** interactiva.
- `despertarServidor()`: la app "despierta" el servidor de Render apenas se abre (bienvenida/login).
- Aviso "El servidor se está despertando, puede tardar hasta 1 minuto" si el login/registro tarda más de 6 s.

### Corregido
- **Teclado en Android (login/registro)**: el scroll y el foco "saltaban" solos. Causas: `KeyboardAvoidingView` desactivado
  en Android + RN 0.88 edge-to-edge sin `softwareKeyboardLayoutMode`, y el contenido centrado verticalmente que se
  re-centraba cada vez que el teclado cambiaba el alto. Ahora: `"softwareKeyboardLayoutMode": "pan"`, contenido alineado
  arriba, `KeyboardAvoidingView` sólo en iOS, `automaticallyAdjustKeyboardInsets`, y el lobo marino memoizado
  (no se vuelve a dibujar con cada tecla).
- **Conexión con la API**: si faltaba `EXPO_PUBLIC_API_URL` se usaba `http://localhost:5080` (en el celular eso es el propio
  celular). Ahora el respaldo es `https://appre-si.onrender.com`, y `eas.json` define la URL en los 3 perfiles (antes sólo `preview`).
- **Arranque en frío de Render (30–50 s)**: el tiempo máximo era 20 s → ahora 65 s; reintentos automáticos ante 502/503/504
  (Render todavía arrancando) y ante errores de red en consultas GET (los POST no se reintentan para no duplicar acciones).
  Mensajes de error reales (sin conexión, demasiado lento, 429, 5xx con su código).
- Login y registro **bloquean el doble envío** (también el botón "Atrás" mientras se crea la cuenta).
- **Modelos 3D en el APK**: `scene.gltf`/`scene.bin` de dos modelos se copiaban a `res/raw/` con el mismo nombre
  (falla `:app:packageReleaseResources`) y leer `scene.bin` "al lado" del gltf no funciona en el APK. Ahora cada modelo
  es **un solo `.glb`** con nombre único (`assets/models/tomatera.glb`, `mariposa.glb`) con texturas adentro;
  se generan con `mobile/herramientas/empaquetar_glb.py`. Licencias en `assets/models/licencias/`.
- **API en Render**: escucha en `PORT` (variable que pone Render; en local sigue `API_PORT`/5080) y usa
  `X-Forwarded-For` para ver la IP real (antes todos los alumnos compartían el límite de intentos del proxy).
  Límite de login: 30/min por IP (toda una escuela sale por la misma IP).

## v3.0 — 2026-12-01 · Modo oscuro, avatares interactivos (maceta, hornero) y escaneo seguro

### Acción necesaria después de `git pull`
1. En `mobile/`: `npm install` (nueva dependencia `expo-image-manipulator`) y `npx expo start -c`.
2. Generar un APK nuevo para probar en el celular (la app ahora respeta el modo oscuro del sistema).
3. Los `.env` no cambiaron.

### Nuevo
- **Modo oscuro** con la paleta del manual invertida (contrastes ≥ 4.5:1). Se elige en *Perfil → Apariencia*:
  Claro, Oscuro o Automático. Todos los estilos pasan por `crearEstilos()` / `useColores()` (`src/theme/tema.tsx`).
- **Tomate con maceta** de barro y **sacudida**: con 3 toques seguidos la planta se sacude y suelta hojitas
  y tomatitos que caen al piso con física simple (rebotan). A la tercera sacudida se le caen todos los tomates.
- **Mariposa que se asusta**: al tocarla aletea rápido y vuela en zigzag; después vuelve a su lugar.
- **Hornero nuevo** construido en 3D por código: pájaro hornero con su **casita de barro** (cúpula con entrada)
  sobre un poste. Respira, mira, picotea, da saltitos y mueve la cola; al tocarlo vuela alrededor de la casita.
- **Zoom**: línea fina casi invisible a la izquierda del avatar para agrandarlo y achicarlo.
- **Botoncito de reinicio** camuflado que vuelve el avatar a su estado normal.
- **Selector de forma desplegable** en Inicio: se ve la forma actual y al tocarla aparecen las otras dos.
- **Historial con menú desplegable** para filtrar (Todos, Por validar, Canjeados, Rechazados) con la cantidad de cada uno.

### Mejorado
- **Inicio**: sin la etiqueta "Tu avatar · giralo con el dedo"; toda la tarjeta del recreo es un botón al escáner.
- **Avatares**: vuelve al diseño anterior (barra superior, tarjeta con el modelo a la derecha, botón "Bloqueado"),
  manteniendo el encuadre nuevo (la mariposa y el hornero se ven completos y centrados).
- **Textos**: "Reciclar" se reemplazó por "Escanear" en botones y mensajes.
- **Escaneo más rápido y claro para la IA**: la foto se toma con buena calidad, se achica a 1280 px y se
  recomprime (pasa de 3–5 MB a ~200 KB: sube unas 10 veces más rápido), con la orientación ya corregida.
  Enfoque automático continuo y consejo en pantalla para sacar una buena foto.
- El código de la escena 3D se separó en `src/components/escena3d/escena3d.ts`.

### Seguridad
- **Privacidad**: al recomprimir la foto se eliminan los metadatos EXIF (ubicación GPS, modelo del celular).
- **Validación de archivos por su firma** (JPEG/PNG/WebP): un archivo que no es imagen se rechaza aunque se llame `.jpg`.
- **Límites de frecuencia** (ASP.NET Core Rate Limiting): login/registro 10 intentos por minuto por IP (fuerza bruta),
  escaneos 6 por minuto por alumno (abuso del servicio de IA, que tiene costo), resto de la API 120 por minuto.
- **Máximo 5 entregas pendientes** de canje por alumno.
- **Cabeceras de seguridad**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- Tiempo máximo de espera de la IA: 20 s.
- 5 pruebas nuevas (13 en total).

---

## v2.5 — 2026-12-01 · Limpieza de claves del historial de GitHub

### Seguridad
- Se **reescribió el historial de git** con `git filter-repo` para borrar la API key de Roboflow que se había
  subido el 30/11 en `backend/ReSi.Api/appsettings.Development.json`. En ese commit ahora dice
  `CLAVE_ELIMINADA_POR_SEGURIDAD`. Se revisó todo el historial: no hay otras claves (lo demás son textos de ejemplo).
- También se quitó de los mensajes de commit el enlace a la sesión de Claude Code.
- Los archivos actuales del proyecto **no cambiaron** (el árbol de archivos es idéntico); sólo cambiaron los
  identificadores de los commits.

### Acción necesaria (MUY IMPORTANTE)
1. **Regenerar la API key de Roboflow** (en Roboflow → Settings → API Keys) y poner la nueva sólo en el `.env`.
   El repo es público y la clave estuvo visible desde el 30/11: hay que darla por comprometida.
2. **Todos los que tengan el proyecto clonado** tienen que actualizar así (NO hacer `git pull` ni `git push`
   con la copia vieja, porque volvería a subir la clave):
   ```bash
   git fetch origin
   git reset --hard origin/claude/charming-euler-lasiaj
   ```
   (antes guardar aparte cualquier cambio sin subir), o directamente volver a clonar el repositorio.
3. GitHub todavía puede mostrar el commit viejo `9d329d9` si alguien entra con su identificador exacto.
   Para que lo borre del todo, pedirlo a GitHub Support ("Remove sensitive data / cached views") indicando el
   repositorio `AcrahcA/AppRe-Si` y el commit `9d329d9a778be27913f47dcecae5addcb9fbc26d`.

---

## v2.4 — 2026-12-01 · Avatares centrados, forma elegible y encabezado sin barra

### Nuevo
- **Forma del avatar a elección**: en Inicio y en Avatares hay una botonera para ver el modelo 3D en
  **círculo**, **cuadrado** o **rectángulo completo** (todo el ancho). La elección se guarda en el celular
  (`src/context/PreferenciasContext.tsx`, `src/components/SelectorForma.tsx`).
- En **Inicio** el avatar ya no está dentro de un botón: se puede **girar con el dedo y tocar** igual que en
  Avatares. Para ir a la colección se toca el nombre del avatar.

### Mejorado
- **Encuadre automático del visor 3D**: mide el alto y el radio reales del modelo y aleja la cámara lo justo para
  que entre **completo y centrado** en cualquier ángulo de giro y en cualquier forma de marco. Arregla la
  **mariposa** de las tarjetas chicas, que salía cortada y descentrada.
- **Encabezado sin barra verde**: arriba sólo quedan el botón de **perfil** y la píldora de **XP**
  (o el botón de volver). En las demás pantallas el título va como texto sobre el fondo claro.
- En "Por desbloquear" el botón "BLOQUEADO" se cambió por un candado, así el nombre del avatar no se corta.

### Corregido
- En modo rectángulo el visor no aparecía porque no se llegaba a medir el ancho al cambiar de forma.

---

## v2.3 — 2026-12-01 · Modelos 3D optimizados y mejorados

### Mejorado
- **Tomatera: 2,26 MB → 0,49 MB (−78 %)**, con el mismo aspecto. Texturas de 2048 a 1024 px (el modelo se muestra
  a menos de 200 px), *alpha bleeding* en las hojas para que no aparezcan halos blancos al reducir, PNG con paleta
  de 256 colores y se quitaron coordenadas UV que ningún material usaba. Como el visor embebe el modelo en cada
  avatar, ahora carga más rápido y usa mucha menos memoria.
- **Mariposa**: se veía "plana" porque el material brillaba solo (emisión al 100 %) e ignoraba la luz; ahora tiene
  emisión moderada y sin metalizado, así se ve el volumen de las alas. Se quitó la lámpara que sobraba de la
  exportación y se le dio una pose de 3/4 con las alas abiertas.
- **Visor 3D**: la cámara ahora apunta al centro del modelo (antes la tomatera quedaba cortada abajo) y en lugar
  de girar sin parar hace un vaivén suave alrededor de la mejor pose (la mariposa ya no queda de canto).
  Arrastrar y tocar siguen funcionando.

### Corregido
- La mariposa original tenía **4 errores** según el validador oficial de glTF (Khronos) en su animación.
  Ahora los dos modelos pasan el validador **sin errores ni avisos**.

### Nuevo
- `mobile/herramientas/optimizar_modelos.py`: script que aplica estas optimizaciones (sirve para modelos nuevos).
- **Créditos de los modelos 3D** en la pantalla Perfil y en el README, y nota de modificaciones en cada
  `license.txt`, como exige la licencia CC BY 4.0 de Sketchfab.

---

## v2.2 — 2026-12-01 · Vuelven los modelos 3D en todos los avatares

### Corregido
- En la v2.0 los avatares chicos (listas de avatares, registro) y el **hornero** se habían pasado a íconos 2D.
  Ahora **todos los avatares se muestran con su modelo 3D**, como en la v1.2:
  `tomate` → tomatera, `mariposa` y `hornero` → mariposa (hasta que el hornero tenga modelo propio).
- Las tarjetas chicas se agrandaron (76 px en Avatares, 84 px en el registro) para que el modelo se vea bien,
  y tocar el modelo también selecciona la tarjeta.
- Se mantiene el caché del modelo (se arma una sola vez). Sólo en la versión web, donde el visor 3D no funciona,
  se muestra un ícono de respaldo.
- Se quitó el último emoji que quedaba (en una frase del lobo marino).
- Los modelos 3D ahora también se ven en la **versión web** (`npx expo start --web`): el visor usa un iframe en el
  navegador y `fetch` para leer los modelos. En el celular sigue funcionando igual (WebView).

---

## v2.1 — 2026-12-01 · Diseño de la app móvil según el Manual de Marca

### Acción necesaria después de `git pull`
1. En `mobile/`: `npm install` (se agregaron las fuentes Buenard y Arimo y se quitaron Fredoka y Nunito).
2. Reiniciar Expo limpiando caché: `npx expo start -c`.
3. Los `.env` no cambiaron.

### Mejorado — identidad visual del manual de marca
- **Paleta oficial** en `mobile/src/theme/tokens.ts`: Dark Turquoise `#0A2F22`, Cyan `#1F9188`, Green `#81CB7A`
  y Blanco, sobre el fondo blanco cálido del manual (`#F8F5F2`).
  (En el PDF el cyan figura como `#01F9188`, con un dígito de más; se usó `#1F9188`, que coincide con la muestra.)
- **Reglas de contraste** documentadas en los tokens: el verde de marca sólo como fondo con texto turquesa oscuro
  (7.5:1); el cyan para íconos y textos grandes y `#177A72` para textos chicos (5.2:1).
- **Tipografías del manual**: Buenard (principal: títulos y botones) y Arial (secundaria: textos), esta última a través
  de **Arimo**, su equivalente libre con las mismas medidas, para que se vea igual en Android e iOS.
- Como Buenard sólo trae números "de estilo antiguo" (el 0 parece una O), los **números se dibujan automáticamente
  con Arimo** dentro de los títulos (`Texto.tsx`), así XP, niveles y horarios se leen bien.
- **Botones del manual**: píldora, texto en MAYÚSCULAS con Buenard, relleno turquesa oscuro o contorno.
  Variantes nuevas `contorno`, `claro` y `contornoClaro` (para fondos oscuros); se quitaron los degradados.
- **Bienvenida y login** con el estilo de la portada del manual: fondo turquesa oscuro y "ReSí!" en Buenard verde.
- **Encabezado** turquesa oscuro, **barra inferior** con pestaña activa en verde de marca y botón "RECICLAR" central.
- **Inicio**: tarjeta del avatar en turquesa oscuro con acentos verdes; recreo activo en verde de marca.
- Colores de avatares, grupos, estados y chat derivados de la paleta (sin ámbar, violeta ni rosa).

### Nuevo — animaciones
- `ContadorAnimado`: XP, reciclajes, racha y residuos del día "cuentan" hasta su valor.
- `SegmentosNivel`: los 8 niveles se llenan uno por uno con rebote.
- Días de la racha semanal que aparecen en cascada.
- `FondoOrganico`: hojas y símbolos de reciclaje que flotan lento en la bienvenida y el login.
- `Esqueleto` / `EsqueletoPantalla`: placeholders con brillo mientras cargan Inicio, Avatares, Historial y Grupos.
- Todas se desactivan con "Reducir movimiento".

### Pendiente
- El **logo** del manual (símbolo de reciclaje + "ReSí!") todavía no se aplicó: se mantiene el lobo marino como mascota.
- El **panel admin** sigue con la paleta de la v2.0.

---

## v2.0 — 2026-12-01 · Rediseño UI/UX, arquitectura, NFC y visión YOLO

### Acción necesaria después de `git pull`
1. Instalar las dependencias nuevas:
   ```bash
   cd mobile && npm install
   ```
   ```bash
   cd admin && npm install
   ```
2. Reiniciar Expo limpiando caché: `npx expo start -c`.
3. **Los archivos `.env` no cambiaron**: no hay variables nuevas.
4. Para probar el NFC hay que generar un **APK nuevo** (`npm run build:apk`), porque cambió la configuración nativa de NFC en `app.json`.

### Nuevo
- **Sistema de diseño "Bosque, sol y mar"** (elegido con la skill *ui-ux-pro-max*): verde bosque `#15803D` (reciclaje),
  ámbar `#F59E0B` (XP y premios), turquesa `#0E7490` (el mar del lobo marino) y marrón `#8B5A2B` (el lobo).
  Fondo menta en lugar de blanco/gris. Tokens en `mobile/src/theme/tokens.ts`.
- **Tipografías** Fredoka (títulos) + Nunito (texto), en la app y en el panel.
- **Íconos Lucide** en toda la app y el panel, **un ícono por pestaña**: Inicio (casa), Avatares (huella),
  Reciclar (escáner, botón central), Historial (reloj), Grupos (personas). Se quitaron los emojis usados como íconos.
- **Kit de componentes** en `mobile/src/components/ui/`: Boton (degradado, ícono, carga), Campo (etiqueta visible,
  ícono, mostrar/ocultar contraseña, error junto al campo), Tarjeta, Chip, Insignia, BarraProgreso animada, Texto,
  TituloSeccion, Presionable (efecto "squish" + vibración), Aparecer (entrada escalonada), Cargando / EstadoVacio / MensajeError.
- **Animaciones**: entrada escalonada de tarjetas, botón central "Reciclar" con halo que late, pestaña activa con
  píldora animada, línea de escaneo mientras la IA analiza, ondas al leer NFC, confeti con íconos al subir de nivel.
  Todas respetan la opción de accesibilidad **"Reducir movimiento"**.
- **Encabezado con degradado** verde→turquesa y píldora de XP; **barra inferior** redondeada con etiquetas.
- **Historial con filtros** (Todos / Por validar / Canjeados / Rechazados) y total de XP ganada.
- **Inicio** con aviso de recreo en curso (con botón "Reciclar") o minutos para el próximo recreo.
- **Panel admin rediseñado**: barra lateral con degradado e íconos por sección, tarjetas de estadísticas de colores,
  gráficos de barras animados, insignias con íconos, buscador, estados vacíos, modales animados y menú para celular.
- **Capa de servicios** en la app (`mobile/src/api/servicios.ts`): una función tipada por endpoint.
- **Hooks** `useCarga` (carga + "tirar para actualizar") y `useMovimientoReducido`.
- **Backend:** `EntregaService` (lógica de entregas fuera del controller), carpeta `Services/Vision/`,
  `CodigoTacho` (normalización de códigos) y proyecto de **pruebas xUnit** `backend/ReSi.Tests` (8 pruebas).
- **`/api/health`** ahora informa si la base de datos responde (`baseDeDatos: conectada / sin conexión`), útil con Supabase.
- `vision-yolo/README.md` y `requirements.txt` para el servicio YOLO local.
- Documentación nueva: [ESTRUCTURA.md](ESTRUCTURA.md) y este [HISTORIAL.md](HISTORIAL.md).

### Corregido
- **Lector NFC** (`mobile/src/lib/nfc.ts`):
  - Sólo pedía tecnología NDEF: los stickers vacíos o con otro formato **nunca se detectaban** y la lectura quedaba
    esperando para siempre. Ahora acepta NDEF, NfcA, NfcV, IsoDep y Mifare, y si el sticker está vacío usa el **ID del chip**.
  - Los registros **URL** (los que graba NFC Tools como "URL") se decodificaban como texto y llegaba basura. Ahora se
    decodifican bien (`resi://tacho/<token>` o `?t=<token>`).
  - Se agregó **límite de 30 s**, mensajes claros, cancelación de lecturas colgadas y `start()` una sola vez.
  - Detecta si el NFC está **apagado** y ofrece el botón **Activar NFC** (abre los ajustes); se actualiza solo al volver.
  - iOS: se habilitó el permiso de lectura NDEF (`includeNdefEntitlement: true` en `app.json`; antes estaba en `false`).
  - Backend: los códigos se comparan **normalizados** (mayúsculas, sin espacios, `:` ni `-`), así `04:a2:3b` = `04A23B`.
  - Si el sticker no está vinculado, la app muestra el **"Código leído"** para cargarlo en el panel.
- **Servicio YOLO local**: el backend envía la foto en el campo `file` pero `vision-yolo/main.py` esperaba `imagen`
  y su respuesta (`valido`) no era entendida por el backend. Ahora acepta ambos campos y el backend entiende los tres formatos.
- **Visor 3D**: cada avatar armaba de nuevo el modelo (varios MB) y había varios WebGL abiertos a la vez.
  Ahora hay **caché** por modelo y los avatares chicos usan ícono 2D; el 3D se usa sólo en tamaños grandes.
  El **hornero** (sin modelo propio) ya no muestra la mariposa: usa su ícono 2D hasta que tenga modelo.
- Error de tipos de `react-native-webview` con React 19 en `Modelo3DViewer.tsx`.
- Botones dentro de filas no se estiraban (`flex`), e ítems informativos aparecían semitransparentes.
- La subida de fotos fallaba en la versión web (usa `FormData` en web y el uploader nativo en el celular).
- Las peticiones a la API no tenían tiempo máximo: ahora cortan a los 20 s con un mensaje claro.

### Mejorado (Supabase y robustez)
- Reintentos automáticos de la conexión a PostgreSQL ante cortes de red (`EnableRetryOnFailure`), pensado para Supabase.
- Si la base no responde al arrancar, la API explica en el log qué revisar (por ejemplo, proyecto de Supabase pausado).
- Al arrancar, la API indica si usa el **modelo YOLO remoto** o el **validador simulado**.
- Los logs de la IA ya no imprimen la URL completa (que incluye la API key).
- El material detectado se traduce mejor (Plástico PET, Lata de aluminio, Cartón, Papel, Vidrio).

### Seguridad
- ⚠️ `backend/ReSi.Api/appsettings.Development.json` tenía una **API key real de Roboflow** subida al repositorio
  (commit del 30/11). Se quitó la sección `Roboflow` de ambos `appsettings` (el código nunca la leía: la clave se toma
  del `.env`). **Como quedó en el historial de git, hay que regenerar esa API key en Roboflow** y ponerla sólo en el `.env`.

### Eliminado
- `vision-yolo/__pycache__/` (archivos generados por Python), `vision-yolo/python` (archivo vacío) y el
  `package-lock.json` vacío de la raíz. Se agregaron `__pycache__/`, `*.pyc` y `.venv/` al `.gitignore`.

---

## v1.2 — 2026-11-30 · Conexión con IA entrenada y modelos 3D *(AcrahcA)*

### Nuevo
- Conexión del backend con un modelo YOLO entrenado en **Roboflow** (`HttpVisionService` con `api_key` y `confidence`).
- Servicio local `vision-yolo/` (FastAPI + Ultralytics) con el modelo `yolo26n.pt`.
- **Avatares en 3D** (`Modelo3DViewer.tsx`) con los modelos `tomatera_cg` y `butterfly` en formato glTF.
- Subida de fotos con el uploader nativo de Expo (`expo-file-system`).
- Fotos de la cámara más livianas (calidad 0.45, sin procesamiento).

---

## v1.1 — 2026-11-22 · Supabase y guía de ejecución

### Nuevo
- Soporte para **Supabase**: variables `POSTGRES_SSL_MODE` y `POSTGRES_MAX_POOL`; la cadena de conexión se arma de forma segura.
- [GUIA_DE_EJECUCION.md](GUIA_DE_EJECUCION.md): paso a paso completo (instalación, `.env`, base, API, panel, app, APK, NFC).

---

## v1.0 — 2026-11-22 · Estructura inicial

### Nuevo
- **Backend** ASP.NET Core (.NET 10) + EF Core + PostgreSQL: autenticación JWT, recreos por turno, entregas con IA,
  canje NFC/QR, banco de XP, 8 niveles de avatar, racha con vidas, grupos con roles y chat con push.
- **Panel admin** (React + Vite): escuelas, cursos, recreos, tachos con QR imprimible, estudiantes, entregas, avatares y grupos.
- **App móvil** (Expo SDK 58): bienvenida, login con el **lobo marino animado**, registro en 3 pasos, inicio,
  avatares, cámara por recreo, canje, historial, grupos y chat.
- `docker-compose.yml`, `.env.example` por proyecto y `README.md`.
