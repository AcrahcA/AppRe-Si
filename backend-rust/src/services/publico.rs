//! Datos públicos para el registro (`PublicController.cs`): escuelas con sus cursos y avatares.

use std::collections::HashMap;

use crate::dtos::avatares::AvatarDto;
use crate::dtos::publico::{CursoDto, EscuelaPublicaDto};
use crate::errors::Resultado;
use crate::estado::EstadoApp;
use crate::repositories::{avatares, escuelas};

/// Escuelas activas por nombre, cada una con sus cursos por nombre.
pub async fn escuelas(app: &EstadoApp) -> Resultado<Vec<EscuelaPublicaDto>> {
    let lista = escuelas::activas(&app.pool).await?;
    let ids: Vec<i32> = lista.iter().map(|e| e.id).collect();
    let mut cursos: HashMap<i32, Vec<CursoDto>> = HashMap::new();
    for c in escuelas::cursos_de(&app.pool, &ids).await? {
        cursos.entry(c.escuela_id).or_default().push(CursoDto {
            id: c.id,
            nombre: c.nombre,
        });
    }
    Ok(lista
        .into_iter()
        .map(|e| EscuelaPublicaDto {
            cursos: cursos.remove(&e.id).unwrap_or_default(),
            id: e.id,
            nombre: e.nombre,
            direccion: e.direccion,
        })
        .collect())
}

/// Avatares activos por id (los que se pueden elegir al registrarse).
pub async fn avatares(app: &EstadoApp) -> Resultado<Vec<AvatarDto>> {
    Ok(avatares::activos(&app.pool)
        .await?
        .iter()
        .map(AvatarDto::desde)
        .collect())
}
