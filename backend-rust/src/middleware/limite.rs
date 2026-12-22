//! Límites de frecuencia (seguridad y costos), con los mismos valores que la API de C#:
//! - `acceso`: login y registro, 30 intentos por minuto por IP (frena la fuerza bruta; no es más bajo
//!   porque todo un curso sale a internet por la misma IP de la escuela);
//! - `escaneo`: fotos a la IA, 6 por minuto por alumno (cada análisis tiene costo); se suma al general;
//! - `general`: el resto de la API, 120 pedidos por minuto por usuario (o por IP si no hay sesión).

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::extract::{ConnectInfo, Request, State};
use axum::http::{Extensions, HeaderMap};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::errors::ErrorApi;
use crate::estado::EstadoApp;
use crate::services::sesion_admin::ultimo_valor;
use crate::services::tokens::Sesion;

/// Cuando hay tantas claves guardadas se descartan las que ya vencieron.
const LIMPIEZA_DESDE: usize = 1_000;

/// Ventana fija: hasta `limite` pedidos por clave en cada `ventana` de tiempo.
pub struct VentanaFija {
    limite: u32,
    ventana: Duration,
    cuentas: Mutex<HashMap<String, (Instant, u32)>>,
}

impl VentanaFija {
    pub fn new(limite: u32, ventana: Duration) -> Self {
        Self {
            limite,
            ventana,
            cuentas: Mutex::new(HashMap::new()),
        }
    }

    /// Registra un pedido de `clave`; `false` si ya superó el límite de la ventana actual.
    pub fn permitir(&self, clave: &str) -> bool {
        self.permitir_en(clave, Instant::now())
    }

    fn permitir_en(&self, clave: &str, ahora: Instant) -> bool {
        let mut cuentas = self.cuentas.lock().unwrap_or_else(|e| e.into_inner());
        if cuentas.len() > LIMPIEZA_DESDE {
            cuentas.retain(|_, (inicio, _)| ahora.duration_since(*inicio) < self.ventana);
        }
        let cuenta = cuentas.entry(clave.to_string()).or_insert((ahora, 0));
        if ahora.duration_since(cuenta.0) >= self.ventana {
            *cuenta = (ahora, 0);
        }
        if cuenta.1 >= self.limite {
            return false;
        }
        cuenta.1 += 1;
        true
    }
}

/// Los límites de la API, compartidos por todos los pedidos.
pub struct Limites {
    pub acceso: VentanaFija,
    pub escaneo: VentanaFija,
    pub previa: VentanaFija,
    pub general: VentanaFija,
}

impl Limites {
    pub fn new() -> Self {
        Self {
            acceso: VentanaFija::new(30, Duration::from_secs(60)),
            // En C# es un "token bucket" que se recarga entero cada minuto: lo mismo que 6 por ventana.
            escaneo: VentanaFija::new(6, Duration::from_secs(60)),
            // Vista previa de la cámara: ~1 cuadro cada 1,5 s, con algo de margen.
            previa: VentanaFija::new(50, Duration::from_secs(60)),
            general: VentanaFija::new(120, Duration::from_secs(60)),
        }
    }
}

impl Default for Limites {
    fn default() -> Self {
        Self::new()
    }
}

/// IP real del cliente. Detrás del proxy de Render llega en `X-Forwarded-For`; se toma sólo la última
/// (la que agregó el proxy, que el cliente no puede falsificar). Sin proxy, la IP de la conexión.
pub fn ip_cliente(cabeceras: &HeaderMap, conexion: Option<IpAddr>) -> String {
    ultimo_valor(cabeceras, "x-forwarded-for")
        .and_then(|v| {
            v.parse::<IpAddr>()
                .or_else(|_| v.parse::<SocketAddr>().map(|s| s.ip()))
                .ok()
        })
        .or(conexion)
        .map_or_else(|| "desconocida".to_string(), |ip| ip.to_string())
}

fn ip_de(req: &Request) -> String {
    ip_con(req.headers(), req.extensions())
}

fn ip_con(cabeceras: &HeaderMap, extensiones: &Extensions) -> String {
    let conexion = extensiones
        .get::<ConnectInfo<SocketAddr>>()
        .map(|c| c.0.ip());
    ip_cliente(cabeceras, conexion)
}

/// Límite de login y registro: por IP.
pub async fn acceso(State(app): State<EstadoApp>, req: Request, next: Next) -> Response {
    if !app.limites.acceso.permitir(&format!("ip:{}", ip_de(&req))) {
        return ErrorApi::DemasiadosIntentos.into_response();
    }
    next.run(req).await
}

/// Clave de los límites por usuario: el id si hay sesión, si no la IP.
fn usuario_o_ip(req: &Request) -> String {
    clave_por_usuario(req.headers(), req.extensions())
}

/// Lo mismo, con las partes del pedido.
pub fn clave_por_usuario(cabeceras: &HeaderMap, extensiones: &Extensions) -> String {
    match extensiones.get::<Sesion>() {
        Some(sesion) => format!("u:{}", sesion.id),
        None => format!("ip:{}", ip_con(cabeceras, extensiones)),
    }
}

/// Límite general: por usuario si hay sesión, si no por IP.
pub async fn general(State(app): State<EstadoApp>, req: Request, next: Next) -> Response {
    if !app.limites.general.permitir(&usuario_o_ip(&req)) {
        return ErrorApi::DemasiadosIntentos.into_response();
    }
    next.run(req).await
}

/// Límite de fotos a la IA: por usuario (o IP).
pub async fn escaneo(State(app): State<EstadoApp>, req: Request, next: Next) -> Response {
    if !app.limites.escaneo.permitir(&usuario_o_ip(&req)) {
        return ErrorApi::DemasiadosIntentos.into_response();
    }
    next.run(req).await
}

/// Límite de la vista previa de la cámara: por usuario (o IP). Cada cuadro consulta al modelo de visión.
pub async fn previa(State(app): State<EstadoApp>, req: Request, next: Next) -> Response {
    if !app.limites.previa.permitir(&usuario_o_ip(&req)) {
        return ErrorApi::DemasiadosIntentos.into_response();
    }
    next.run(req).await
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn corta_al_pasar_el_limite_y_reinicia_con_la_ventana() {
        let v = VentanaFija::new(3, Duration::from_secs(60));
        let t0 = Instant::now();
        assert!(v.permitir_en("a", t0));
        assert!(v.permitir_en("a", t0));
        assert!(v.permitir_en("a", t0));
        assert!(!v.permitir_en("a", t0 + Duration::from_secs(59)));
        assert!(v.permitir_en("b", t0));
        assert!(v.permitir_en("a", t0 + Duration::from_secs(60)));
    }

    #[test]
    fn descarta_claves_vencidas() {
        let v = VentanaFija::new(1, Duration::from_secs(60));
        let t0 = Instant::now();
        for i in 0..=LIMPIEZA_DESDE {
            v.permitir_en(&format!("ip:{i}"), t0);
        }
        v.permitir_en("nueva", t0 + Duration::from_secs(120));
        assert_eq!(v.cuentas.lock().unwrap().len(), 1);
    }

    #[test]
    fn la_ip_sale_de_la_ultima_entrada_de_x_forwarded_for() {
        let mut h = HeaderMap::new();
        h.insert(
            "x-forwarded-for",
            HeaderValue::from_static("6.6.6.6, 203.0.113.7"),
        );
        let conexion = Some("10.0.0.1".parse().unwrap());
        assert_eq!(ip_cliente(&h, conexion), "203.0.113.7");
        assert_eq!(ip_cliente(&HeaderMap::new(), conexion), "10.0.0.1");
        assert_eq!(ip_cliente(&HeaderMap::new(), None), "desconocida");
        h.insert(
            "x-forwarded-for",
            HeaderValue::from_static("203.0.113.9:4000"),
        );
        assert_eq!(ip_cliente(&h, conexion), "203.0.113.9");
        h.insert("x-forwarded-for", HeaderValue::from_static("basura"));
        assert_eq!(ip_cliente(&h, conexion), "10.0.0.1");
    }
}
