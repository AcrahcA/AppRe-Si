#!/usr/bin/env bash
# Compila el APK de ReSí! (la app web empaquetada para Android) y lo deja en admin/public/descargas/ReSi.apk.
# Necesita: JDK 17+, Android SDK (ANDROID_HOME) y la firma en firma/resi.jks + firma/clave.txt (NO están en GitHub).
# Después: cd ../admin && npm run publicar, git push y Deploy de la API en Render.
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f firma/resi.jks ] || [ ! -f firma/clave.txt ]; then
  echo "✗ Falta la firma (firma/resi.jks y firma/clave.txt). Pedísela a quien la tenga guardada." >&2
  echo "  Si se pierde, hay que crear otra y cada celular tiene que desinstalar la app vieja." >&2
  exit 1
fi
export RESI_KEYSTORE="$PWD/firma/resi.jks"
export RESI_KEYSTORE_PASS="$(cat firma/clave.txt)"
./gradlew assembleRelease --no-daemon -q
cp app/build/outputs/apk/release/app-release.apk ../admin/public/descargas/ReSi.apk
echo "✓ APK listo: admin/public/descargas/ReSi.apk ($(du -h ../admin/public/descargas/ReSi.apk | cut -f1))"
