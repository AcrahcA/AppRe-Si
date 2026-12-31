# Optimización de la app

**Objetivo:** que la app siga viéndose y funcionando igual, pero más rápida y fluida, hasta que el APK vaya tan bien
como la PWA.

`[x]` hecho · `[ ]` pendiente

## Instrucciones para la IA que continúe

### Antes de empezar

1. Leé este archivo completo, `CLAUDE.md`, `ESTRUCTURA.md`, las últimas entradas de `HISTORIAL.md` y
   `CONTINUAR_EN_OTRA_PC.md` (instalación y `.env`).
2. Partí de `migracion-rust` actualizada. No es `claude/charming-euler-lasiaj`, la rama principal del repositorio.
3. Hacé la primera etapa pendiente. Una etapa por vez.

### Reglas

- Respondé en español rioplatense, claro y corto, sin asumir el género de la persona.
- Antes de cambiar código en una etapa, contá el plan y esperá la aprobación.
- Una rama por etapa: `perf/<nombre-corto>`. Commit, push, merge y PR sólo cuando te lo pidan.
- No cambies el diseño ni el funcionamiento. Si una mejora obliga a cambiar algo visible, preguntá primero.
- No toques producción, Render, la base de datos, `backend/` (C#) ni el perfil `production` de `mobile/eas.json`.
- El repositorio es **público**: nunca subas `.env`, claves ni copias de la base, y no muestres sus valores.
  No uses el `.env` de la raíz: apunta a producción.
- No subas `.claude/` ni `graphify-out/`.
- Después de cambiar código corré `graphify update .` (si graphify está instalado).
- No hace falta migrar el 3D a otro motor. Si editás `mobile/src/components/escena3d/escena.js` o
  `mobile/public/escena3d/`, corré `npm run escena`.
- No controles el celular de la persona (adb). Probá en el navegador y pedile que pruebe en el celular.
- No agregues librerías si alcanza con lo que hay. Si hace falta una, explicá por qué y usá `npx expo install`.
- Si algo falla o no lo pudiste probar, decilo.

### Cómo trabajar cada etapa

1. **Medí antes** y anotá el número. Sin un antes y un después no se puede decir que mejoró.
2. Cambiá lo mínimo para lograrlo.
3. Verificá, desde `mobile/`:
   - `npx tsc --noEmit`
   - `npm run test:datos`
   - `npm run test:juegos`, si tocaste los juegos
   - Probá en el navegador lo que cambiaste. No hay pruebas de pantalla guardadas en el repositorio: hay que
     escribirlas. La web carga cada pantalla recién al abrirla, así que abrilas antes de cortar la red.
4. Levantá Expo (`npx expo start --lan --port 8081 --clear`), pasá la dirección `exp://<IP de la PC>:8081`, decí qué
   mirar y apagalo cuando confirme.
5. **Medí después** y compará.

### Cuándo una etapa está terminada

- El número medido mejoró (o quedó explicado por qué no valía la pena).
- Las verificaciones pasan.
- La persona la probó en el celular y dijo que anda bien.
- Están marcadas las casillas de este archivo y hay una entrada en `HISTORIAL.md` (y en `ESTRUCTURA.md` si hay
  archivos nuevos).

## Antes de este plan

- [x] Navegación corregida: pestañas que se abrían solas y perfil duplicado.
- [x] Caché en memoria: al cambiar de pestaña no se vuelve a pedir todo.
- [x] 3D más liviano, incluido en la app (no baja nada de internet) y en pausa cuando no se ve.

## Etapa 1: un solo avatar 3D activo (hecha, PR #5)

- [x] En Avatares y Registro sólo el avatar elegido es 3D; los demás son una imagen.
- [x] Diseño nuevo de Avatares, con vista previa de los bloqueados.
- [x] El avatar elegido va primero, sin zoom en esa pestaña y con un cambio más fluido. El zoom sigue en Inicio.
- [x] Probado en el celular con Expo Go.

## Etapa 2: datos guardados en el celular (hecha, PR #6)

- [x] Inicio, Avatares, Historial y Grupos abren con lo último que se vio.
- [x] Datos cifrados, sin contraseñas, token ni fotos; se borran al cerrar sesión y vencen a los 7 días.
- [x] Avisos distintos para "sin internet" y "servidor no disponible".
- [x] Al volver internet los datos se actualizan solos.
- [x] Un error de red ya no cierra la sesión.
- [x] Probado en el celular con Expo Go.

No agregar campos a lo que se guarda (`mobile/src/lib/datosSeguros.ts`) sin preguntar.

## Etapa 3: Historial más liviano (pendiente)

**Archivo:** `mobile/app/(tabs)/historial.tsx` (ya usa `FlatList`; cada foto se muestra en 60 × 60).

- [ ] Medir: tamaño de cada foto descargada y cuánto tarda en abrir y deslizar con 20 escaneos o más.
- [ ] Que Android achique cada foto al leerla (probar primero `resizeMethod="resize"` en `Image`, sin librerías nuevas).
- [ ] Ajustar cuántas filas arma la lista (`initialNumToRender`, `windowSize`) y evitar redibujar las que no cambiaron.
- [ ] Revisar qué guarda Android en su caché de imágenes; no agregar guardado de fotos en disco.
- [ ] Probar en el celular.

Si hicieran falta miniaturas generadas por el servidor, preguntar antes: es un cambio en `backend-rust/`.

## Etapa 4: frenar lo que no se ve (pendiente)

**Archivos:** en `mobile/`: `src/components/TabBar.tsx` (halo del botón de escanear), `FondoOrganico.tsx`,
`LoboMarino.tsx`, `MarcoCamara.tsx`, `ui/Esqueleto.tsx`, `app/canje/[id].tsx` y `src/juegos/comun/BotonPista.tsx`.

- [ ] Contar qué animaciones siguen corriendo cuando su pantalla está tapada por otra.
- [ ] Frenarlas al perder el foco (`useIsFocused` de `expo-router`) y retomarlas al volver, como hace `Escena3D.tsx`.
- [ ] Medir cuánto cuesta cargar los juegos al abrir la app; cargarlos aparte sólo si la diferencia se nota.
- [x] La cámara se enciende sólo al entrar a Escanear.
- [ ] Probar en el celular.

## Etapa 5: APK nuevo y comparación (al terminar la mayoría de los pasos)

Pedir permiso antes de compilar: usa la cuenta de Expo de la persona.

- [ ] Compilar, desde `mobile/`: `npx eas-cli build -p android --profile preview` (usa la API de Rust).
- [ ] Instalarlo y compararlo con la PWA en el mismo celular: apertura, cambio de pestañas, Avatares e Historial.
- [ ] Probar en el APK: sin internet, cerrar sesión y entrar con otra cuenta.
- [ ] Anotar qué sigue lento y decidir si hace falta algo más.

## Fuera de la optimización (no se tocan sin decidirlo antes)

- [ ] Pasar el tráfico de producción a la API de Rust (hoy `production` sigue en C#).
- [ ] Retirar el backend en C#, recién después de aprobar el reemplazo.
- [ ] Las fotos de los escaneos se abren sin iniciar sesión si se tiene la dirección: corregir antes de producción.
- [ ] La PWA guarda la sesión en el navegador sin cifrar.
