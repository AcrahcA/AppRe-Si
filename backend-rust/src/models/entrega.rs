//! Entidades de entregas (fotos de residuos y su canje). Por ahora sólo el estado; las filas completas
//! se suman con el módulo de recreos y entregas.

/// Estado de una entrega. En la base se guarda con estos mismos nombres.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EstadoEntrega {
    EnAnalisis,
    Pendiente,
    Canjeado,
    Rechazado,
}

impl EstadoEntrega {
    pub fn como_texto(self) -> &'static str {
        match self {
            Self::EnAnalisis => "EnAnalisis",
            Self::Pendiente => "Pendiente",
            Self::Canjeado => "Canjeado",
            Self::Rechazado => "Rechazado",
        }
    }
}
