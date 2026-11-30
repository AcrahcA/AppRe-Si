import io
from fastapi import FastAPI, File, UploadFile
from PIL import Image
from ultralytics import YOLO

app = FastAPI(title="ReSi YOLO Vision Service")

# Descarga y carga automáticamente el modelo oficial liviano (detecta "bottle", entre otras clases COCO)
model = YOLO("yolo26n.pt")

# Clases de interés mapeadas a material para ReSi
CLASES_PERMITIDAS = {
    "bottle": "Botella / Reciclable",
}

UMBRAL_CONFIANZA = 0.40


@app.post("/detectar")
async def detectar(imagen: UploadFile = File(...)):
    contenido = await imagen.read()
    img = Image.open(io.BytesIO(contenido)).convert("RGB")

    results = model(img, verbose=False)
    mejor_deteccion = None

    for r in results:
        for box in r.boxes:
            conf = float(box.conf[0])
            cls_id = int(box.cls[0])
            nombre_clase = model.names[cls_id]

            if nombre_clase in CLASES_PERMITIDAS and conf >= UMBRAL_CONFIANZA:
                if mejor_deteccion is None or conf > mejor_deteccion["confianza"]:
                    mejor_deteccion = {
                        "clase": nombre_clase,
                        "material": CLASES_PERMITIDAS[nombre_clase],
                        "confianza": round(conf, 4),
                    }

    if mejor_deteccion is not None:
        return {
            "valido": True,
            "material": mejor_deteccion["material"],
            "confianza": mejor_deteccion["confianza"],
            "motivo": None,
        }

    return {
        "valido": False,
        "material": None,
        "confianza": 0.0,
        "motivo": "No se detectó una botella con suficiente confianza.",
    }