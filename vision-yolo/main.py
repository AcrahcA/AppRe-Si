"""
Servicio YOLO local de Re Sí (alternativa a Roboflow, opcional).

Se usa cuando querés correr el modelo en tu propia PC en vez de la API de Roboflow.
El backend C# lo llama si VISION_API_URL apunta acá, ej: http://localhost:8000/detectar

Ejecutar:
    pip install -r requirements.txt
    uvicorn main:app --host 0.0.0.0 --port 8000
"""
import io
import os
from typing import Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image
from ultralytics import YOLO

app = FastAPI(title="ReSi YOLO Vision Service")

# Modelo: por defecto yolo26n.pt (COCO). Para usar uno entrenado propio: MODELO_YOLO=ruta/best.pt
model = YOLO(os.getenv("MODELO_YOLO", "yolo26n.pt"))

# Clases de interés mapeadas a material para ReSi
CLASES_PERMITIDAS = {
    "bottle": "Plástico PET",
}

UMBRAL_CONFIANZA = float(os.getenv("UMBRAL_CONFIANZA", "0.40"))


@app.get("/salud")
def salud():
    return {"ok": True, "modelo": str(model.ckpt_path if hasattr(model, "ckpt_path") else "yolo")}


@app.post("/detectar")
async def detectar(
    file: Optional[UploadFile] = File(None),
    imagen: Optional[UploadFile] = File(None),
):
    # El backend envía el campo "file" (mismo formato que Roboflow); "imagen" se mantiene por compatibilidad
    subida = file or imagen
    if subida is None:
        raise HTTPException(status_code=400, detail="Enviá la foto en el campo 'file'")

    contenido = await subida.read()
    try:
        img = Image.open(io.BytesIO(contenido)).convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="El archivo no es una imagen válida")

    results = model(img, verbose=False)
    mejor = None

    for r in results:
        for box in r.boxes:
            conf = float(box.conf[0])
            nombre_clase = model.names[int(box.cls[0])]
            if nombre_clase in CLASES_PERMITIDAS and conf >= UMBRAL_CONFIANZA:
                if mejor is None or conf > mejor["confianza"]:
                    mejor = {"material": CLASES_PERMITIDAS[nombre_clase], "confianza": round(conf, 4)}

    if mejor is not None:
        return {"valido": True, "material": mejor["material"], "confianza": mejor["confianza"], "motivo": None}

    return {
        "valido": False,
        "material": None,
        "confianza": 0.0,
        "motivo": "No se detectó una botella con suficiente confianza.",
    }
