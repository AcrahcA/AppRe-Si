//! Visión artificial: decide si la foto muestra un residuo reciclable (`Services/Vision` en C#).
//! - Con `VISION_API_URL` vacío se usa un validador simulado, para desarrollo.
//! - Si no, el modelo ya entrenado en Roboflow: `VISION_API_URL` = `https://serverless.roboflow.com/<modelo>/<versión>`
//!   y `VISION_API_KEY` = la clave (va como `?api_key=...`). La imagen se manda como multipart en el campo "file".

use std::time::Duration;

use serde::Serialize;
use serde_json::{Map, Value};
use utoipa::ToSchema;

use crate::config::Config;

/// Confianza mínima (0..1) para aceptar un residuo.
pub const CONFIANZA_MINIMA: f64 = 0.25;

/// Lo que puede tardar el servicio de visión en responder.
const TIEMPO_MAXIMO: Duration = Duration::from_secs(20);

const NO_RECICLABLES: [&str; 6] = [
    "trash",
    "garbage",
    "basura",
    "no_reciclable",
    "organico",
    "organic",
];

const MATERIALES_SIMULADOS: [&str; 5] = [
    "Plástico PET",
    "Cartón",
    "Papel",
    "Lata de aluminio",
    "Vidrio",
];

const NO_SE_PUDO_ANALIZAR: &str = "No se pudo analizar la imagen, intentá de nuevo";

/// Resultado normalizado de cualquier proveedor de visión.
#[derive(Debug, Clone, PartialEq)]
pub struct ResultadoVision {
    pub valido: bool,
    pub material: Option<String>,
    pub confianza: f64,
    pub motivo: Option<String>,
}

impl ResultadoVision {
    fn rechazo(material: Option<&str>, confianza: f64, motivo: &str) -> Self {
        Self {
            valido: false,
            material: material.map(str::to_string),
            confianza,
            motivo: Some(motivo.to_string()),
        }
    }

    fn aceptado(material: &str, confianza: f64) -> Self {
        Self {
            valido: true,
            material: Some(material.to_string()),
            confianza,
            motivo: None,
        }
    }
}

/// Lo que puede tardar una consulta de vista previa: si no llega rápido ya no sirve.
const TIEMPO_PREVIA: Duration = Duration::from_secs(6);

/// Fracción mínima del cuadro que debe ocupar el residuo; por debajo se pide acercarlo.
pub const AREA_MINIMA: f64 = 0.08;
/// Fracción máxima del cuadro; por encima se pide alejarlo (se corta o no entra).
pub const AREA_MAXIMA: f64 = 0.85;

/// Recuadro de lo detectado, en fracciones (0 a 1) del ancho y el alto de la foto.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, ToSchema)]
pub struct Caja {
    /// Borde izquierdo.
    pub x: f64,
    /// Borde superior.
    pub y: f64,
    pub ancho: f64,
    pub alto: f64,
}

impl Caja {
    fn area(&self) -> f64 {
        self.ancho * self.alto
    }
}

/// Qué le dice la vista previa al alumno mientras apunta la cámara.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum EstadoPrevia {
    /// Se ve bien: puede apretar el botón.
    Listo,
    Acercar,
    Alejar,
    /// Hay algo, pero la IA no está segura (poca luz, borroso, movido).
    PocoClaro,
    NoReciclable,
    /// No se detecta ningún residuo.
    SinResiduo,
    /// No se pudo consultar (sin servicio, fuera del recreo…): la app no muestra nada.
    Error,
}

/// Resultado de mirar un cuadro de la cámara, sin crear ninguna entrega.
#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Previa {
    pub estado: EstadoPrevia,
    pub material: Option<String>,
    pub confianza: f64,
    pub caja: Option<Caja>,
    /// Texto para mostrarle al alumno.
    pub mensaje: String,
}

impl Previa {
    fn nueva(estado: EstadoPrevia, mensaje: &str) -> Self {
        Self {
            estado,
            material: None,
            confianza: 0.0,
            caja: None,
            mensaje: mensaje.to_string(),
        }
    }

    pub fn sin_servicio(mensaje: &str) -> Self {
        Self::nueva(EstadoPrevia::Error, mensaje)
    }
}

/// Convierte lo que vio el modelo en el aviso para el alumno, con las mismas reglas que `evaluar`
/// (clase no reciclable, confianza mínima) más el tamaño del residuo en el cuadro.
pub fn valorar_previa(clase: &str, confianza: f64, caja: Option<Caja>) -> Previa {
    let resultado = evaluar(clase, confianza);
    let (estado, mensaje) = if !resultado.valido {
        if resultado.motivo.as_deref() == Some("El residuo detectado no es reciclable") {
            (EstadoPrevia::NoReciclable, "Eso no es reciclable")
        } else {
            (
                EstadoPrevia::PocoClaro,
                "Se ve poco claro: probá con más luz y sin mover el celular",
            )
        }
    } else {
        match caja.map(|c| c.area()) {
            Some(area) if area < AREA_MINIMA => (EstadoPrevia::Acercar, "Acercá más el residuo"),
            Some(area) if area > AREA_MAXIMA => (EstadoPrevia::Alejar, "Alejá un poco el celular"),
            _ => (EstadoPrevia::Listo, "¡Listo! Apretá el botón para escanear"),
        }
    };
    Previa {
        estado,
        material: resultado.material,
        confianza: resultado.confianza,
        caja,
        mensaje: mensaje.to_string(),
    }
}

fn sin_residuo() -> Previa {
    Previa::nueva(
        EstadoPrevia::SinResiduo,
        "No detecto ningún residuo: ponelo en el centro, solo y con buena luz",
    )
}

/// La caja de una predicción de Roboflow: `x` e `y` son el centro, en píxeles de `image`.
fn caja_de(prediccion: &Map<String, Value>, imagen: Option<&Map<String, Value>>) -> Option<Caja> {
    let imagen = imagen?;
    let (iw, ih) = (numero(imagen, "width"), numero(imagen, "height"));
    let (w, h) = (numero(prediccion, "width"), numero(prediccion, "height"));
    if iw <= 0.0 || ih <= 0.0 || w <= 0.0 || h <= 0.0 {
        return None;
    }
    let izquierda = ((numero(prediccion, "x") - w / 2.0) / iw).clamp(0.0, 1.0);
    let arriba = ((numero(prediccion, "y") - h / 2.0) / ih).clamp(0.0, 1.0);
    Some(Caja {
        x: izquierda,
        y: arriba,
        ancho: (w / iw).min(1.0 - izquierda),
        alto: (h / ih).min(1.0 - arriba),
    })
}

/// Como `interpretar`, pero para la vista previa: además del veredicto da la caja de lo detectado.
pub fn interpretar_previa(json: &str) -> Result<Option<Previa>, RespuestaIlegible> {
    let raiz: Value = serde_json::from_str(json).map_err(|_| RespuestaIlegible)?;
    let raiz = raiz.as_object().ok_or(RespuestaIlegible)?;

    if let Some(Value::Array(predicciones)) = raiz.get("predictions") {
        let mut mejor: Option<(&Map<String, Value>, f64)> = None;
        for prediccion in predicciones {
            let prediccion = prediccion.as_object().ok_or(RespuestaIlegible)?;
            let confianza = numero(prediccion, "confidence");
            if mejor.is_none_or(|(_, m)| confianza > m) {
                mejor = Some((prediccion, confianza));
            }
        }
        let Some((prediccion, confianza)) = mejor else {
            return Ok(Some(sin_residuo()));
        };
        let imagen = raiz.get("image").and_then(Value::as_object);
        let clase = texto(prediccion, "class").unwrap_or("Plástico");
        return Ok(Some(valorar_previa(
            clase,
            confianza,
            caja_de(prediccion, imagen),
        )));
    }

    if let Some(Value::String(clase)) = raiz.get("top") {
        return Ok(Some(valorar_previa(
            clase,
            numero(raiz, "confidence"),
            None,
        )));
    }
    Ok(None)
}

/// Vista previa simulada (desarrollo): tarda poco y marca un recuadro centrado.
async fn previa_simulada(imagen: &[u8]) -> Previa {
    tokio::time::sleep(Duration::from_millis(150)).await;
    if imagen.len() < 1_000 {
        return sin_residuo();
    }
    let material = MATERIALES_SIMULADOS[rand::random_range(0..MATERIALES_SIMULADOS.len())];
    let caja = Caja {
        x: 0.2,
        y: 0.15,
        ancho: 0.6,
        alto: 0.7,
    };
    Previa {
        material: Some(material.to_string()),
        ..valorar_previa(material, 0.9, Some(caja))
    }
}

/// El proveedor de visión, elegido al arrancar según la configuración.
pub enum Vision {
    Simulada,
    Roboflow(ClienteRoboflow),
}

pub struct ClienteRoboflow {
    /// `None` si no se pudo preparar el cliente HTTP (se avisa en el registro al arrancar).
    http: Option<reqwest::Client>,
    /// Incluye la clave: nunca va al registro.
    endpoint: String,
}

impl Vision {
    pub fn desde_config(config: &Config) -> Self {
        match &config.vision_url {
            None => Self::Simulada,
            Some(url) => Self::Roboflow(ClienteRoboflow::new(url, config.vision_clave.as_deref())),
        }
    }

    pub fn descripcion(&self) -> &'static str {
        match self {
            Self::Simulada => "validador SIMULADO (VISION_API_URL vacío)",
            Self::Roboflow(_) => "modelo de visión remoto (Roboflow)",
        }
    }

    pub async fn analizar(&self, imagen: &[u8], nombre_archivo: &str) -> ResultadoVision {
        match self {
            Self::Simulada => analizar_simulado(imagen).await,
            Self::Roboflow(cliente) => cliente.analizar(imagen, nombre_archivo).await,
        }
    }

    /// Mira un cuadro de la cámara y dice si el residuo se ve bien. No guarda nada.
    pub async fn previsualizar(&self, imagen: &[u8], nombre_archivo: &str) -> Previa {
        match self {
            Self::Simulada => previa_simulada(imagen).await,
            Self::Roboflow(cliente) => cliente.previsualizar(imagen, nombre_archivo).await,
        }
    }
}

/// Validador simulado: tarda un poco, rechaza las imágenes muy chicas y aprueba el resto con un material
/// al azar.
async fn analizar_simulado(imagen: &[u8]) -> ResultadoVision {
    tokio::time::sleep(Duration::from_millis(800)).await;
    if imagen.len() < 5_000 {
        return ResultadoVision::rechazo(None, 0.2, "La imagen es demasiado pequeña o poco clara");
    }
    let material = MATERIALES_SIMULADOS[rand::random_range(0..MATERIALES_SIMULADOS.len())];
    ResultadoVision::aceptado(material, 0.9)
}

impl ClienteRoboflow {
    fn new(url: &str, clave: Option<&str>) -> Self {
        // reqwest usa rustls con el proveedor criptográfico `ring`, el mismo que la conexión a PostgreSQL.
        // rustls lo marca obsoleto porque no trae algoritmos post-cuánticos; la alternativa (aws-lc-rs)
        // obliga a compilar código C. Si ya hay un proveedor instalado, se usa ése.
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
        let http = reqwest::Client::builder()
            .timeout(TIEMPO_MAXIMO)
            .build()
            .inspect_err(|e| tracing::error!(error = %e, "no se pudo preparar el cliente del servicio de visión"))
            .ok();
        Self {
            http,
            endpoint: construir_endpoint(url, clave),
        }
    }

    /// Manda la imagen al modelo y devuelve el JSON crudo, o el rechazo que corresponde si falló.
    async fn consultar(
        &self,
        imagen: &[u8],
        nombre_archivo: &str,
        espera: Duration,
    ) -> Result<String, ResultadoVision> {
        let Some(http) = &self.http else {
            return Err(ResultadoVision::rechazo(None, 0.0, NO_SE_PUDO_ANALIZAR));
        };
        let nombre = if nombre_archivo.trim().is_empty() {
            "foto.jpg"
        } else {
            nombre_archivo
        };
        let parte = reqwest::multipart::Part::bytes(imagen.to_vec())
            .file_name(nombre.to_string())
            .mime_str(tipo_mime(nombre))
            .expect("los tipos MIME fijos son válidos");
        let formulario = reqwest::multipart::Form::new().part("file", parte);

        // Los errores de reqwest se registran sin la URL: lleva la clave.
        let respuesta = match http
            .post(&self.endpoint)
            .timeout(espera)
            .multipart(formulario)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => return Err(error_de_envio(e)),
        };
        let estado = respuesta.status();
        let cuerpo = match respuesta.text().await {
            Ok(c) => c,
            Err(e) => return Err(error_de_envio(e)),
        };
        if !estado.is_success() {
            tracing::error!(estado = estado.as_u16(), cuerpo = %recortar(&cuerpo), "el servicio de visión devolvió un error");
            return Err(ResultadoVision::rechazo(
                None,
                0.0,
                "No se pudo analizar la imagen con la IA",
            ));
        }
        tracing::debug!(cuerpo = %recortar(&cuerpo), "respuesta del servicio de visión");
        Ok(cuerpo)
    }

    async fn analizar(&self, imagen: &[u8], nombre_archivo: &str) -> ResultadoVision {
        let cuerpo = match self.consultar(imagen, nombre_archivo, TIEMPO_MAXIMO).await {
            Ok(c) => c,
            Err(rechazo) => return rechazo,
        };
        match interpretar(&cuerpo) {
            Ok(Some(resultado)) => resultado,
            Ok(None) => {
                tracing::warn!(cuerpo = %recortar(&cuerpo), "respuesta inesperada del servicio de visión");
                ResultadoVision::rechazo(None, 0.0, "Respuesta inesperada del servicio de visión")
            }
            Err(RespuestaIlegible) => {
                tracing::error!(cuerpo = %recortar(&cuerpo), "no se pudo leer la respuesta del servicio de visión");
                ResultadoVision::rechazo(None, 0.0, NO_SE_PUDO_ANALIZAR)
            }
        }
    }

    async fn previsualizar(&self, imagen: &[u8], nombre_archivo: &str) -> Previa {
        let cuerpo = match self.consultar(imagen, nombre_archivo, TIEMPO_PREVIA).await {
            Ok(c) => c,
            Err(rechazo) => {
                return Previa::sin_servicio(
                    rechazo.motivo.as_deref().unwrap_or(NO_SE_PUDO_ANALIZAR),
                );
            }
        };
        match interpretar_previa(&cuerpo) {
            Ok(Some(previa)) => previa,
            _ => Previa::sin_servicio(NO_SE_PUDO_ANALIZAR),
        }
    }
}

fn error_de_envio(e: reqwest::Error) -> ResultadoVision {
    if e.is_timeout() {
        tracing::error!("el servicio de visión no respondió a tiempo");
        return ResultadoVision::rechazo(None, 0.0, "La IA tardó demasiado, intentá de nuevo");
    }
    tracing::error!(error = %e.without_url(), "error consultando el servicio de visión");
    ResultadoVision::rechazo(None, 0.0, NO_SE_PUDO_ANALIZAR)
}

/// La URL del modelo con la clave y el umbral de confianza de Roboflow (si no los trae ya).
fn construir_endpoint(url: &str, clave: Option<&str>) -> String {
    let mut endpoint = url.trim().to_string();
    if let Some(clave) = clave.map(str::trim).filter(|c| !c.is_empty())
        && !contiene_sin_mayusculas(&endpoint, "api_key=")
    {
        agregar_parametro(&mut endpoint, &format!("api_key={}", escapar_dato(clave)));
    }
    // Roboflow filtra las predicciones por debajo de este porcentaje; el umbral final lo aplica `evaluar`.
    if !contiene_sin_mayusculas(&endpoint, "confidence=") {
        agregar_parametro(&mut endpoint, "confidence=10");
    }
    endpoint
}

fn contiene_sin_mayusculas(texto: &str, buscado: &str) -> bool {
    texto.to_lowercase().contains(buscado)
}

fn agregar_parametro(url: &mut String, parametro: &str) {
    url.push(if url.contains('?') { '&' } else { '?' });
    url.push_str(parametro);
}

/// Como `Uri.EscapeDataString`: deja sólo letras, dígitos y `-._~`; el resto va en %XX (UTF-8).
fn escapar_dato(texto: &str) -> String {
    let mut salida = String::with_capacity(texto.len());
    for byte in texto.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            salida.push(byte as char);
        } else {
            salida.push_str(&format!("%{byte:02X}"));
        }
    }
    salida
}

/// Tipo de la imagen según la extensión del nombre (como `Path.GetExtension`).
fn tipo_mime(nombre: &str) -> &'static str {
    let archivo = nombre.rsplit(['/', '\\']).next().unwrap_or(nombre);
    let extension = match archivo.rfind('.') {
        Some(i) if i + 1 < archivo.len() => archivo[i..].to_lowercase(),
        _ => String::new(),
    };
    match extension.as_str() {
        ".png" => "image/png",
        ".webp" => "image/webp",
        _ => "image/jpeg",
    }
}

fn recortar(texto: &str) -> String {
    if texto.chars().count() > 500 {
        format!("{}…", texto.chars().take(500).collect::<String>())
    } else {
        texto.to_string()
    }
}

/// La respuesta del servicio de visión no es un JSON que se pueda recorrer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RespuestaIlegible;

/// Interpreta la respuesta JSON del modelo de Roboflow:
/// 1. detección: `{ "predictions": [ { "class": "...", "confidence": 0.9 } ] }`;
/// 2. clasificación: `{ "top": "...", "confidence": 0.9 }`.
///
/// `Ok(None)` si el JSON no tiene ninguna de las dos formas; `Err` si no se puede leer.
pub fn interpretar(json: &str) -> Result<Option<ResultadoVision>, RespuestaIlegible> {
    let raiz: Value = serde_json::from_str(json).map_err(|_| RespuestaIlegible)?;
    let raiz = raiz.as_object().ok_or(RespuestaIlegible)?;

    if let Some(Value::Array(predicciones)) = raiz.get("predictions") {
        if predicciones.is_empty() {
            return Ok(Some(ResultadoVision::rechazo(
                None,
                0.0,
                "No se detectó ningún residuo válido en la foto",
            )));
        }
        // La de mayor confianza; si empatan, la primera (como OrderByDescending(...).First()).
        let mut mejor: Option<(&Map<String, Value>, f64)> = None;
        for prediccion in predicciones {
            let prediccion = prediccion.as_object().ok_or(RespuestaIlegible)?;
            let confianza = numero(prediccion, "confidence");
            if mejor.is_none_or(|(_, m)| confianza > m) {
                mejor = Some((prediccion, confianza));
            }
        }
        let (prediccion, confianza) = mejor.ok_or(RespuestaIlegible)?;
        let clase = texto(prediccion, "class").unwrap_or("Plástico");
        return Ok(Some(evaluar(clase, confianza)));
    }

    if let Some(Value::String(clase)) = raiz.get("top") {
        return Ok(Some(evaluar(clase, numero(raiz, "confidence"))));
    }
    Ok(None)
}

/// Decide si la clase detectada es un residuo seco válido y la traduce a un material legible.
pub fn evaluar(clase: &str, confianza: f64) -> ResultadoVision {
    let c: String = clase.chars().flat_map(char::to_lowercase).collect();
    if NO_RECICLABLES.iter().any(|n| c.contains(n)) {
        return ResultadoVision::rechazo(
            Some(clase),
            confianza,
            "El residuo detectado no es reciclable",
        );
    }
    if confianza < CONFIANZA_MINIMA {
        return ResultadoVision::rechazo(
            Some(clase),
            confianza,
            "Imagen poco clara, acercá más el residuo",
        );
    }
    // Hay modelos cuyas clases son sólo un número ("13"): al alumno no le dice nada, así que se muestra genérico.
    let sin_nombre = clase.trim().chars().all(|c| c.is_ascii_digit());
    let material = material(&c).unwrap_or(if sin_nombre {
        "Residuo reciclable"
    } else {
        clase
    });
    ResultadoVision::aceptado(material, confianza)
}

fn material(c: &str) -> Option<&'static str> {
    let tiene = |palabras: &[&str]| palabras.iter().any(|p| c.contains(p));
    if tiene(&["plastic", "plastico", "pet", "bottle", "botella"]) {
        Some("Plástico PET")
    } else if tiene(&["can", "lata", "alumin", "metal"]) {
        Some("Lata de aluminio")
    } else if tiene(&["cardboard", "carton"]) {
        Some("Cartón")
    } else if tiene(&["paper", "papel"]) {
        Some("Papel")
    } else if tiene(&["glass", "vidrio"]) {
        Some("Vidrio")
    } else {
        None
    }
}

fn texto<'a>(objeto: &'a Map<String, Value>, propiedad: &str) -> Option<&'a str> {
    objeto.get(propiedad).and_then(Value::as_str)
}

fn numero(objeto: &Map<String, Value>, propiedad: &str) -> f64 {
    objeto.get(propiedad).and_then(Value::as_f64).unwrap_or(0.0)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn deteccion_toma_la_prediccion_de_mayor_confianza() {
        let r = interpretar(
            r#"{"predictions":[{"class":"paper","confidence":0.4},{"class":"plastic_bottle","confidence":0.8},{"class":"glass","confidence":0.8}]}"#,
        );
        assert_eq!(r, Ok(Some(ResultadoVision::aceptado("Plástico PET", 0.8))));
    }

    #[test]
    fn deteccion_sin_predicciones_o_sin_clase() {
        assert_eq!(
            interpretar(r#"{"predictions":[]}"#),
            Ok(Some(ResultadoVision::rechazo(
                None,
                0.0,
                "No se detectó ningún residuo válido en la foto"
            )))
        );
        // sin "class" se toma "Plástico"; sin "confidence" vale 0
        assert_eq!(
            interpretar(r#"{"predictions":[{}]}"#),
            Ok(Some(ResultadoVision::rechazo(
                Some("Plástico"),
                0.0,
                "Imagen poco clara, acercá más el residuo"
            )))
        );
    }

    #[test]
    fn clasificacion_y_respuestas_raras() {
        assert_eq!(
            interpretar(r#"{"top":"Cardboard","confidence":0.3}"#),
            Ok(Some(ResultadoVision::aceptado("Cartón", 0.3)))
        );
        assert_eq!(interpretar(r#"{"otra":"cosa"}"#), Ok(None));
        assert_eq!(interpretar(r#"{"predictions":"no es lista"}"#), Ok(None));
        assert_eq!(interpretar("no es json"), Err(RespuestaIlegible));
        assert_eq!(interpretar("[1, 2]"), Err(RespuestaIlegible));
        assert_eq!(
            interpretar(r#"{"predictions":[1]}"#),
            Err(RespuestaIlegible)
        );
    }

    #[test]
    fn evaluar_rechaza_lo_no_reciclable_y_lo_poco_claro() {
        assert_eq!(
            evaluar("Organic_waste", 0.99),
            ResultadoVision::rechazo(
                Some("Organic_waste"),
                0.99,
                "El residuo detectado no es reciclable"
            )
        );
        assert_eq!(
            evaluar("metal", 0.2),
            ResultadoVision::rechazo(
                Some("metal"),
                0.2,
                "Imagen poco clara, acercá más el residuo"
            )
        );
        assert_eq!(
            evaluar("Lata", 0.25),
            ResultadoVision::aceptado("Lata de aluminio", 0.25)
        );
        assert_eq!(
            evaluar("Vidrio verde", 0.9),
            ResultadoVision::aceptado("Vidrio", 0.9)
        );
        assert_eq!(
            evaluar("tetra", 0.9),
            ResultadoVision::aceptado("tetra", 0.9)
        );
    }

    #[test]
    fn el_endpoint_lleva_la_clave_escapada_y_el_umbral() {
        assert_eq!(
            construir_endpoint(
                " https://serverless.roboflow.com/residuos/3 ",
                Some(" a b/c ")
            ),
            "https://serverless.roboflow.com/residuos/3?api_key=a%20b%2Fc&confidence=10"
        );
        assert_eq!(
            construir_endpoint("https://x/m/1?API_KEY=k&Confidence=40", Some("otra")),
            "https://x/m/1?API_KEY=k&Confidence=40"
        );
        assert_eq!(
            construir_endpoint("https://x/m/1", None),
            "https://x/m/1?confidence=10"
        );
        assert_eq!(escapar_dato("ñ~"), "%C3%B1~");
    }

    #[test]
    fn una_clase_que_es_solo_un_numero_se_muestra_como_residuo_reciclable() {
        assert_eq!(
            evaluar("13", 0.6),
            ResultadoVision::aceptado("Residuo reciclable", 0.6)
        );
        assert_eq!(evaluar("tetra", 0.6).material.as_deref(), Some("tetra"));
    }

    #[test]
    fn la_vista_previa_marca_la_caja_en_fracciones_de_la_foto() {
        let previa = interpretar_previa(
            r#"{"image":{"width":400,"height":300},
                "predictions":[{"x":200,"y":150,"width":200,"height":150,"confidence":0.8,"class":"Plastic bottle"}]}"#,
        )
        .unwrap()
        .unwrap();
        assert_eq!(previa.estado, EstadoPrevia::Listo);
        assert_eq!(previa.material.as_deref(), Some("Plástico PET"));
        assert_eq!(
            previa.caja,
            Some(Caja {
                x: 0.25,
                y: 0.25,
                ancho: 0.5,
                alto: 0.5
            })
        );
    }

    #[test]
    fn la_vista_previa_pide_acercar_o_alejar_segun_el_tamano() {
        let chica = Caja {
            x: 0.4,
            y: 0.4,
            ancho: 0.2,
            alto: 0.2,
        };
        assert_eq!(
            valorar_previa("botella", 0.9, Some(chica)).estado,
            EstadoPrevia::Acercar
        );
        let grande = Caja {
            x: 0.0,
            y: 0.0,
            ancho: 1.0,
            alto: 0.95,
        };
        assert_eq!(
            valorar_previa("botella", 0.9, Some(grande)).estado,
            EstadoPrevia::Alejar
        );
        // sin caja (clasificación) no hay con qué medir: se da por bueno
        assert_eq!(
            valorar_previa("botella", 0.9, None).estado,
            EstadoPrevia::Listo
        );
    }

    #[test]
    fn la_vista_previa_distingue_poco_claro_no_reciclable_y_nada() {
        assert_eq!(
            valorar_previa("botella", 0.1, None).estado,
            EstadoPrevia::PocoClaro
        );
        assert_eq!(
            valorar_previa("organic", 0.9, None).estado,
            EstadoPrevia::NoReciclable
        );
        let nada = interpretar_previa(r#"{"predictions":[]}"#)
            .unwrap()
            .unwrap();
        assert_eq!(nada.estado, EstadoPrevia::SinResiduo);
        assert_eq!(nada.caja, None);
        assert_eq!(interpretar_previa(r#"{"otra":1}"#), Ok(None));
        assert_eq!(interpretar_previa("no es json"), Err(RespuestaIlegible));
    }

    #[test]
    fn una_caja_que_se_sale_de_la_foto_se_recorta() {
        let previa = interpretar_previa(
            r#"{"image":{"width":100,"height":100},
                "predictions":[{"x":95,"y":50,"width":40,"height":40,"confidence":0.9,"class":"can"}]}"#,
        )
        .unwrap()
        .unwrap();
        let caja = previa.caja.unwrap();
        assert!(caja.x + caja.ancho <= 1.0 + f64::EPSILON);
    }

    #[test]
    fn el_tipo_de_la_imagen_sale_de_la_extension() {
        assert_eq!(tipo_mime("foto.PNG"), "image/png");
        assert_eq!(tipo_mime("a.b.webp"), "image/webp");
        assert_eq!(tipo_mime("foto"), "image/jpeg");
        assert_eq!(tipo_mime("foto."), "image/jpeg");
        assert_eq!(tipo_mime("carpeta.png/foto"), "image/jpeg");
    }

    #[tokio::test]
    async fn el_simulado_rechaza_imagenes_chicas() {
        let chica = analizar_simulado(&[0; 100]).await;
        assert_eq!(
            chica,
            ResultadoVision::rechazo(None, 0.2, "La imagen es demasiado pequeña o poco clara")
        );
        let grande = analizar_simulado(&[0; 5_000]).await;
        assert!(grande.valido);
        assert_eq!(grande.confianza, 0.9);
        assert!(MATERIALES_SIMULADOS.contains(&grande.material.as_deref().unwrap()));
    }
}
