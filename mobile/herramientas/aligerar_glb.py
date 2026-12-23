"""
Aligera un .glb ya empaquetado, sin tocar la geometría:
  - Índices de 32 a 16 bits donde entran (sin pérdida).
  - Texturas a WebP, con la extensión EXT_texture_webp (la entiende el GLTFLoader de Three.js r128):
    PNG sin pérdida (incluye el color de los píxeles transparentes, para que las hojas no muestren halos);
    JPEG con la calidad indicada.

Uso: python3 aligerar_glb.py <entrada.glb> <salida.glb> [calidad JPEG 1-100, por defecto 85]     (requiere Pillow)
Correrlo una sola vez, sobre el .glb original: volver a comprimir un WebP pierde calidad.
"""
import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image

U16, U32 = 5123, 5125
calidad = int(sys.argv[3]) if len(sys.argv) > 3 else 85
crudo = Path(sys.argv[1]).read_bytes()
largo_json = struct.unpack_from("<I", crudo, 12)[0]
g = json.loads(crudo[20:20 + largo_json])
binario = crudo[20 + largo_json + 8:]

vistas = g["bufferViews"]
partes = [binario[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in vistas]

# 1) índices de 16 bits (65535 queda reservado)
for i in {p["indices"] for m in g["meshes"] for p in m["primitives"] if "indices" in p}:
    acc = g["accessors"][i]
    compartida = sum(a.get("bufferView") == acc["bufferView"] for a in g["accessors"]) > 1
    if acc["componentType"] != U32 or acc.get("byteOffset", 0) or compartida:
        continue
    indices = struct.unpack(f"<{acc['count']}I", partes[acc["bufferView"]][:acc["count"] * 4])
    if max(indices) < 65535:
        partes[acc["bufferView"]] = struct.pack(f"<{len(indices)}H", *indices)
        acc["componentType"] = U16

# 2) texturas en WebP (sólo si ocupan menos)
for n, img in enumerate(g.get("images", [])):
    original = partes[img["bufferView"]]
    if img["mimeType"] == "image/webp":
        continue
    foto = Image.open(io.BytesIO(original))
    foto = foto.convert("RGBA" if "A" in foto.getbands() or "transparency" in foto.info else "RGB")
    sin_perdida = img["mimeType"] == "image/png"
    salida = io.BytesIO()
    foto.save(salida, "WEBP", lossless=sin_perdida, quality=100 if sin_perdida else calidad, method=6, exact=True)
    print(f"textura {n}: {foto.size[0]}x{foto.size[1]} {len(original) / 1024:.0f} KB -> {salida.tell() / 1024:.0f} KB")
    if salida.tell() >= len(original):
        continue
    partes[img["bufferView"]] = salida.getvalue()
    img["mimeType"] = "image/webp"
    for t in g["textures"]:
        if t.get("source") == n:
            del t["source"]
            t["extensions"] = {"EXT_texture_webp": {"source": n}}
if any("EXT_texture_webp" in t.get("extensions", {}) for t in g.get("textures", [])):
    for clave in ("extensionsUsed", "extensionsRequired"):
        g[clave] = sorted({*g.get(clave, []), "EXT_texture_webp"})

# 3) volver a empaquetar, con cada parte alineada a 4 bytes
datos = bytearray()
for v, parte in zip(vistas, partes):
    datos += b"\0" * (-len(datos) % 4)
    v["byteOffset"], v["byteLength"] = len(datos), len(parte)
    datos += parte
datos += b"\0" * (-len(datos) % 4)
g["buffers"] = [{"byteLength": len(datos)}]
js = json.dumps(g, separators=(",", ":")).encode("utf-8")
js += b" " * (-len(js) % 4)
Path(sys.argv[2]).write_bytes(
    struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(datos))
    + struct.pack("<II", len(js), 0x4E4F534A) + js
    + struct.pack("<II", len(datos), 0x004E4942) + datos
)
print(f"{len(crudo) / 1024:.0f} KB -> {(28 + len(js) + len(datos)) / 1024:.0f} KB")
