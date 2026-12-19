//! Colección de avatares del alumno (`AvataresController.cs`): ver la colección, invertir XP del banco
//! en un avatar, elegir el activo y desbloquear uno nuevo. Lo que gasta XP del banco corre en una
//! transacción que bloquea al alumno: dos pedidos a la vez no gastan la misma XP.

use crate::dtos::avatares::{
    AvatarColeccionDto, AvatarDto, ColeccionDto, DesbloqueoDto, InversionDto,
};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::repositories::{avatares, usuarios};
use crate::services::estudiantes::{alumno_inexistente, yo};
use crate::services::progresion;

/// `GET /api/avatares`.
pub async fn coleccion(app: &EstadoApp, id: i32) -> Resultado<ColeccionDto> {
    let e = yo(app, id).await?;
    let mios = avatares::coleccion_de(&app.pool, e.id).await?;
    let tengo: Vec<i32> = mios.iter().map(|m| m.avatar_id).collect();
    let bloqueados = avatares::bloqueados(&app.pool, &tengo).await?;
    Ok(ColeccionDto {
        xp_banco: e.xp_banco,
        coleccion: mios
            .iter()
            .map(|m| AvatarColeccionDto::desde(m, &e))
            .collect(),
        bloqueados: bloqueados.iter().map(AvatarDto::desde).collect(),
    })
}

/// `POST /api/avatares/{id}/invertir` (`id` es el de la fila de la colección).
pub async fn invertir(
    app: &EstadoApp,
    id: i32,
    coleccion_id: i32,
    xp: i32,
) -> Resultado<InversionDto> {
    let mut tx = app.pool.begin().await?;
    let mut e = usuarios::estudiante_para_actualizar(&mut tx, id)
        .await?
        .ok_or_else(|| alumno_inexistente(id))?;
    let mut av = avatares::de_coleccion_para_actualizar(&mut tx, coleccion_id, e.id)
        .await?
        .ok_or(ErrorApi::RecursoNoEncontrado)?;
    if xp > e.xp_banco {
        return Err(ErrorApi::Solicitud(
            "No tenés suficiente XP en el banco".into(),
        ));
    }
    if av.nivel >= progresion::NIVEL_MAXIMO {
        return Err(ErrorApi::Solicitud("Este avatar ya está completo".into()));
    }

    let resultado = progresion::invertir(&mut av, xp);
    e.xp_banco -= resultado.xp_usada;
    avatares::guardar_progreso(&mut tx, &av).await?;
    usuarios::guardar_xp_banco(&mut tx, e.id, e.xp_banco).await?;
    tx.commit().await?;

    Ok(InversionDto {
        resultado: resultado.into(),
        avatar: AvatarColeccionDto::desde(&av, &e),
        xp_banco: e.xp_banco,
    })
}

/// `POST /api/avatares/{id}/activar`: el avatar que se muestra en el inicio.
pub async fn activar(app: &EstadoApp, id: i32, coleccion_id: i32) -> Resultado<()> {
    let e = yo(app, id).await?;
    if !avatares::es_de_coleccion(&app.pool, coleccion_id, e.id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    let mut conn = app.pool.acquire().await?;
    usuarios::fijar_avatar_activo(&mut conn, e.id, coleccion_id).await?;
    Ok(())
}

/// `POST /api/avatares/desbloquear/{avatarId}`: suma el avatar a la colección pagando su costo.
pub async fn desbloquear(app: &EstadoApp, id: i32, avatar_id: i32) -> Resultado<DesbloqueoDto> {
    let mut tx = app.pool.begin().await?;
    let mut e = usuarios::estudiante_para_actualizar(&mut tx, id)
        .await?
        .ok_or_else(|| alumno_inexistente(id))?;
    let avatar = avatares::activo(&mut tx, avatar_id)
        .await?
        .ok_or(ErrorApi::RecursoNoEncontrado)?;
    if avatares::lo_tiene(&mut tx, e.id, avatar_id).await? {
        return Err(ErrorApi::Conflicto("Ya tenés este avatar".into()));
    }
    if e.xp_banco < avatar.costo_desbloqueo {
        return Err(ErrorApi::Solicitud(format!(
            "Necesitás {} XP para desbloquearlo",
            avatar.costo_desbloqueo
        )));
    }

    e.xp_banco -= avatar.costo_desbloqueo;
    usuarios::guardar_xp_banco(&mut tx, e.id, e.xp_banco).await?;
    usuarios::agregar_avatar_a_coleccion(&mut tx, e.id, avatar_id).await?;
    tx.commit().await?;
    Ok(DesbloqueoDto {
        xp_banco: e.xp_banco,
    })
}
