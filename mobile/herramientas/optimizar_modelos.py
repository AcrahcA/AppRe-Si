"""
Optimiza los modelos 3D de ReSí! (glTF de Sketchfab, licencia CC-BY-4.0).

Uso: python3 optimizar_modelos.py <originales> <salida> [suave|sin_brillo] [paleta si|no] [rx] [ry]
Después empaquetá cada carpeta en un .glb único (es lo que usa la app):
  python3 empaquetar_glb.py <salida>/tomatera_cg ../assets/models/tomatera.glb
  python3 empaquetar_glb.py <salida>/butterfly ../assets/models/mariposa.glb

Tomatera:
  - Texturas 2048 -> 1024 px (el visor las muestra a ~170 px: no se pierde calidad visible).
  - Hojas: "alpha bleeding" antes de reducir (sin halos blancos) y paleta de 256 colores.
  - Se quitan TEXCOORD_1/2 que ningún material usa y se reempaqueta el .bin.
Mariposa:
  - Se quita la lámpara sobrante de la exportación.
  - Material: sin emisión al 100 % (ignoraba la luz y se veía plana) y sin metalizado (no hay entorno que reflejar).
  - Orientación base en 3/4 para que de entrada se vean las alas abiertas.
"""
import json
import math
import shutil
import struct
import sys
from pathlib import Path

from PIL import Image

ORIG = Path(sys.argv[1])
SAL = Path(sys.argv[2])
VARIANTE = sys.argv[3] if len(sys.argv) > 3 else "suave"
PALETA = (sys.argv[4] if len(sys.argv) > 4 else "si") == "si"
RX = float(sys.argv[5]) if len(sys.argv) > 5 else -0.35
RY = float(sys.argv[6]) if len(sys.argv) > 6 else 0.30

COMP_BYTES = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
TIPO_N = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


def reempaquetar(g, binario):
    """Deja en el .bin sólo los accessors que se usan (un bufferView compacto por accessor)."""
    usados = set()
    for m in g.get("meshes", []):
        for p in m["primitives"]:
            usados.update(p["attributes"].values())
            if "indices" in p:
                usados.add(p["indices"])
            for t in p.get("targets", []):
                usados.update(t.values())
    for a in g.get("animations", []):
        for s in a["samplers"]:
            usados.update([s["input"], s["output"]])
    for s in g.get("skins", []):
        if "inverseBindMatrices" in s:
            usados.add(s["inverseBindMatrices"])

    nuevo = bytearray()
    vistas, accs, mapa = [], [], {}
    for i in sorted(usados):
        acc = dict(g["accessors"][i])
        vista = g["bufferViews"][acc["bufferView"]]
        tam_elem = COMP_BYTES[acc["componentType"]] * TIPO_N[acc["type"]]
        paso = vista.get("byteStride", tam_elem)
        ini = vista.get("byteOffset", 0) + acc.get("byteOffset", 0)
        datos = bytearray()
        for k in range(acc["count"]):
            datos += binario[ini + k * paso: ini + k * paso + tam_elem]
        while len(nuevo) % 4:
            nuevo += b"\0"
        nv = {"buffer": 0, "byteOffset": len(nuevo), "byteLength": len(datos)}
        uso_vista = vista.get("target")
        if uso_vista:
            nv["target"] = uso_vista
        nuevo += datos
        vistas.append(nv)
        acc["bufferView"] = len(vistas) - 1
        acc.pop("byteOffset", None)
        mapa[i] = len(accs)
        accs.append(acc)

    for m in g.get("meshes", []):
        for p in m["primitives"]:
            p["attributes"] = {k: mapa[v] for k, v in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = mapa[p["indices"]]
    for a in g.get("animations", []):
        for s in a["samplers"]:
            s["input"], s["output"] = mapa[s["input"]], mapa[s["output"]]

    g["accessors"], g["bufferViews"] = accs, vistas
    g["buffers"] = [{"uri": "scene.bin", "byteLength": len(nuevo)}]
    return bytes(nuevo)


def reducir_con_alfa(img, lado):
    """
    Achica una textura con transparencia sin halos ("alpha bleeding"):
    el color de los píxeles transparentes se reemplaza por el promedio de las hojas vecinas
    (en radios crecientes), así al reducir los bordes no se mezclan con blanco.
    """
    import numpy as np
    from PIL import ImageFilter

    img = img.convert("RGBA")
    rgba = np.asarray(img, dtype=np.float32)
    rgb, alfa = rgba[..., :3].copy(), rgba[..., 3]
    cubierto = (alfa > 0).astype(np.float32)
    for radio in (2, 4, 8, 16, 32, 64):
        mascara = Image.fromarray((cubierto * 255).astype("uint8"))
        suma = Image.fromarray((rgb * cubierto[..., None]).clip(0, 255).astype("uint8")).filter(ImageFilter.BoxBlur(radio))
        cobertura = np.asarray(mascara.filter(ImageFilter.BoxBlur(radio)), dtype=np.float32)
        promedio = np.asarray(suma, dtype=np.float32) * 255.0 / np.maximum(cobertura, 1)[..., None]
        nuevos = (cubierto == 0) & (cobertura > 0)
        rgb[nuevos] = promedio[nuevos]
        cubierto[nuevos] = 1
    salida = np.dstack([rgb.clip(0, 255), alfa]).astype("uint8")
    return Image.fromarray(salida, "RGBA").resize((lado, lado), Image.LANCZOS)


def quitar_nodos(g, quitar):
    """Elimina nodos (y reindexa hijos, escenas y animaciones)."""
    quedan = [i for i in range(len(g["nodes"])) if i not in quitar]
    mapa = {v: k for k, v in enumerate(quedan)}
    nodos = []
    for i in quedan:
        n = dict(g["nodes"][i])
        if "children" in n:
            n["children"] = [mapa[c] for c in n["children"] if c in mapa]
            if not n["children"]:
                del n["children"]
        nodos.append(n)
    g["nodes"] = nodos
    for s in g["scenes"]:
        s["nodes"] = [mapa[n] for n in s["nodes"] if n in mapa]
    for a in g.get("animations", []):
        for c in a["channels"]:
            c["target"]["node"] = mapa[c["target"]["node"]]


def quat_euler_xyz(x, y, z):
    """Cuaternión de un Euler en orden XYZ (misma convención que three.js)."""
    c1, c2, c3 = math.cos(x / 2), math.cos(y / 2), math.cos(z / 2)
    s1, s2, s3 = math.sin(x / 2), math.sin(y / 2), math.sin(z / 2)
    return [
        s1 * c2 * c3 + c1 * s2 * s3,
        c1 * s2 * c3 - s1 * c2 * s3,
        c1 * c2 * s3 + s1 * s2 * c3,
        c1 * c2 * c3 - s1 * s2 * s3,
    ]


def agregar_raiz_orientacion(g, rx, ry):
    """Agrega un nodo raíz con la orientación de presentación (no toca la geometría)."""
    g["nodes"].append({"name": "ReSi_orientacion", "rotation": quat_euler_xyz(rx, ry, 0), "children": list(g["scenes"][0]["nodes"])})
    g["scenes"][0]["nodes"] = [len(g["nodes"]) - 1]


def guardar(g, binario, carpeta, notas):
    g.setdefault("asset", {}).setdefault("extras", {})["modificaciones"] = notas
    (carpeta / "scene.gltf").write_text(json.dumps(g, indent=1, ensure_ascii=False))
    (carpeta / "scene.bin").write_bytes(binario)


# ---------------------------------------------------------------- Tomatera
o, s = ORIG / "tomatera_cg", SAL / "tomatera_cg"
if s.exists():
    shutil.rmtree(s)
(s / "textures").mkdir(parents=True)
shutil.copy(o / "license.txt", s / "license.txt")
g = json.loads((o / "scene.gltf").read_text())
binario = (o / "scene.bin").read_bytes()

for m in g["meshes"]:
    for p in m["primitives"]:
        for extra in ("TEXCOORD_1", "TEXCOORD_2"):
            p["attributes"].pop(extra, None)
# Las hojas mantienen alphaMode BLEND (como el original): con MASK se afinaban y aparecían halos.
binario = reempaquetar(g, binario)

Image.open(o / "textures/tomate_baseColor.jpeg").convert("RGB").resize((1024, 1024), Image.LANCZOS).save(
    s / "textures/tomate_baseColor.jpeg", quality=86, optimize=True, progressive=True)
hoja = reducir_con_alfa(Image.open(o / "textures/tomatera_baseColor.png"), 1024)
if PALETA:
    hoja = hoja.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
hoja.save(s / "textures/tomatera_baseColor.png", optimize=True)

guardar(g, binario, s, "ReSí!: texturas 1024 px (alpha bleeding, paleta), sin UV extra sin uso.")

# ---------------------------------------------------------------- Mariposa
o, s = ORIG / "butterfly", SAL / "butterfly"
if s.exists():
    shutil.rmtree(s)
(s / "textures").mkdir(parents=True)
shutil.copy(o / "license.txt", s / "license.txt")
shutil.copy(o / "textures/mat1_baseColor.jpeg", s / "textures/mat1_baseColor.jpeg")
g = json.loads((o / "scene.gltf").read_text())
binario = (o / "scene.bin").read_bytes()

lamparas = {i for i, n in enumerate(g["nodes"]) if n.get("name") == "Lamp"}
quitar_nodos(g, lamparas)

mat = g["materials"][0]
pbr = mat["pbrMetallicRoughness"]
pbr["metallicFactor"] = 0.0
pbr["roughnessFactor"] = 0.6
if VARIANTE == "sin_brillo":
    mat.pop("emissiveTexture", None)
    mat.pop("emissiveFactor", None)
elif VARIANTE == "suave":
    # Un poco de emisión mantiene los colores vivos sin aplanar el volumen
    mat["emissiveFactor"] = [0.25, 0.25, 0.25]
mat["doubleSided"] = True  # las alas son planos: se tienen que ver de los dos lados

agregar_raiz_orientacion(g, rx=RX, ry=RY)
binario = reempaquetar(g, binario)
guardar(g, binario, s, "ReSí!: sin lámpara de exportación, material sin metalizado y con emisión moderada, orientación de presentación.")

for f in sorted(SAL.rglob("*")):
    if f.is_file():
        print(f"{f.relative_to(SAL)}: {f.stat().st_size / 1024:.0f} KB")
