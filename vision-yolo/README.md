# vision-yolo — Servicio YOLO local (opcional)

Re Sí valida las fotos con un **modelo YOLO ya entrenado**. Normalmente se usa el modelo publicado en
**Roboflow** por API key (`VISION_API_URL` + `VISION_API_KEY` en el `.env` de la raíz).

Esta carpeta es una **alternativa local**: un pequeño servidor FastAPI que corre YOLO en tu PC.
Sirve para probar sin internet o con un modelo propio (`best.pt`).

## Ejecutar

```bash
cd vision-yolo
```

```bash
python -m venv .venv && source .venv/bin/activate
```

(en Windows: `.venv\Scripts\activate`)

```bash
pip install -r requirements.txt
```

```bash
uvicorn main:app --host 0.0.0.0 --port 8000
```

Después, en el `.env` de la raíz apuntá la API a este servicio:

```ini
VISION_API_URL=http://localhost:8000/detectar
```

## Detalles

| Variable | Por defecto | Qué hace |
|---|---|---|
| `MODELO_YOLO` | `yolo26n.pt` | Ruta al modelo (`.pt`). Usá tu `best.pt` entrenado. |
| `UMBRAL_CONFIANZA` | `0.40` | Confianza mínima para aceptar la detección. |

- Recibe la foto en el campo `file` (igual que Roboflow) — también acepta `imagen` por compatibilidad.
- Responde `{ "valido", "material", "confianza", "motivo" }`, formato que el backend ya entiende.
- `GET /salud` indica si el servicio está vivo.
- Las clases aceptadas están en `CLASES_PERMITIDAS` dentro de `main.py`.
