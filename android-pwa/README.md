# android-pwa — la app web de ReSí! como APK de Android

Es la **misma app web** (`https://appre-si.onrender.com/app/`) empaquetada como app de Android con
**Trusted Web Activity**, la forma oficial de Google para publicar una PWA como app (así se suben PWAs a Play Store).

- Pesa menos de 1 MB. Se abre a pantalla completa con el Chrome del celular: cámara, NFC y todo lo de la app.
- No hay que volver a compilarla cuando cambia la app: siempre abre la última versión publicada.
- Paquete `com.resi.web` (distinto de la app nativa de Expo `com.resi.app`: pueden convivir).
- El sitio publica `/.well-known/assetlinks.json` con la huella de la firma: así Android confía en la app y no
  muestra la barra de direcciones. Si cambia la firma, hay que actualizar `admin/public/well-known/assetlinks.json`.

## Compilar

Requisitos: JDK 17 o más nuevo y Android SDK (plataforma 36, build-tools 35).

```bash
export ANDROID_HOME=/ruta/al/android-sdk
./construir.sh
```

Deja el APK en `admin/public/descargas/ReSi.apk`. Después: `cd ../admin && npm run publicar`, `git push` y Deploy.

Sólo hace falta recompilar si cambia algo del "envoltorio": nombre, ícono, colores, dirección del sitio
(`gradle.properties` → `sitio`). Al hacerlo, subí `versionCode` en `app/build.gradle`.

## La firma (¡importante!)

`firma/resi.jks` y `firma/clave.txt` **no se suben a GitHub** (están en `.gitignore`). Guárdenlas en un lugar
seguro (por ejemplo un pendrive o el Drive del equipo). Sin ellas no se puede publicar una actualización del APK
con la misma firma: cada celular tendría que desinstalar la app y volver a instalarla.
