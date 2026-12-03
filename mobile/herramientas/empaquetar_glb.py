"""
Empaqueta un modelo glTF (scene.gltf + scene.bin + texturas) en UN solo archivo .glb.

Por qué: en el APK de Android cada asset de Metro se copia a res/raw/ usando sólo su nombre
(sin carpeta ni extensión). Dos modelos con "scene.gltf"/"scene.bin" generan recursos duplicados
y falla :app:packageReleaseResources. Además, en el APK un asset no tiene "carpeta hermana":
no se puede buscar scene.bin al lado de scene.gltf. Con un .glb de nombre único no hay ningún problema.

Uso: python3 empaquetar_glb.py <carpeta_con_scene.gltf> <salida.glb>
"""
import json
import mimetypes
import struct
import sys
from pathlib import Path

orig = Path(sys.argv[1])
salida = Path(sys.argv[2])
gltf = json.loads((orig / "scene.gltf").read_text(encoding="utf-8"))

datos = bytearray()


def agregar(b: bytes) -> int:
    """Agrega bytes al buffer único (alineados a 4) y devuelve el offset."""
    while len(datos) % 4:
        datos.append(0)
    off = len(datos)
    datos.extend(b)
    return off


# 1) buffers externos -> se concatenan y se corrigen los bufferViews
offsets = []
for buf in gltf.get("buffers", []):
    offsets.append(agregar((orig / buf["uri"]).read_bytes()))
for bv in gltf.get("bufferViews", []):
    bv["byteOffset"] = bv.get("byteOffset", 0) + offsets[bv["buffer"]]
    bv["buffer"] = 0

# 2) texturas -> bufferViews dentro del mismo buffer
for img in gltf.get("images", []):
    uri = img.pop("uri", None)
    if not uri or uri.startswith("data:"):
        continue
    contenido = (orig / uri).read_bytes()
    off = agregar(contenido)
    gltf["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(contenido)})
    img["bufferView"] = len(gltf["bufferViews"]) - 1
    img["mimeType"] = mimetypes.guess_type(uri)[0] or "image/png"

while len(datos) % 4:
    datos.append(0)
gltf["buffers"] = [{"byteLength": len(datos)}]

js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
js += b" " * ((4 - len(js) % 4) % 4)
total = 12 + 8 + len(js) + 8 + len(datos)
with salida.open("wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, total))
    f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
    f.write(struct.pack("<II", len(datos), 0x004E4942) + bytes(datos))
print(f"{salida}: {total / 1024:.0f} KB")
