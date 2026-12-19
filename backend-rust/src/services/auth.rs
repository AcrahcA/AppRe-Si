//! Registro e inicio de sesión (misma lógica y mismos mensajes que `AuthController.cs`).

use crate::dtos::auth::{AdministradorDto, RespuestaAuth, SolicitudLogin, SolicitudRegistro};
use crate::dtos::estudiante::EstudianteDto;
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::models::Rol;
use crate::repositories::usuarios::{self, NuevoEstudiante};
use crate::services::{contrasena, sesion_admin, tokens};
use crate::utils::fecha;

const CREDENCIALES_INCORRECTAS: &str = "Usuario o contraseña incorrectos";

/// Los nombres de usuario de los alumnos se guardan recortados y en minúsculas.
fn normalizar(username: &str) -> String {
    username.trim().to_lowercase()
}

/// Registro de un alumno. La elección del avatar inicial es permanente.
pub async fn registrar(app: &EstadoApp, solicitud: SolicitudRegistro) -> Resultado<RespuestaAuth> {
    let username = normalizar(solicitud.username.as_deref().unwrap_or_default());
    if usuarios::username_existe(&app.pool, &username).await? {
        return Err(conflicto_de_usuario());
    }

    let curso = usuarios::curso_de_escuela(&app.pool, solicitud.curso_id, solicitud.escuela_id)
        .await?
        .filter(|c| c.escuela_activa)
        .ok_or_else(|| ErrorApi::Solicitud("La escuela o el curso no son válidos".into()))?;

    if !usuarios::avatar_activo_existe(&app.pool, solicitud.avatar_id).await? {
        return Err(ErrorApi::Solicitud("El avatar elegido no existe".into()));
    }

    let hash = contrasena::hashear(solicitud.password.unwrap_or_default()).await?;
    let nombre_completo = solicitud
        .nombre_completo
        .as_deref()
        .unwrap_or_default()
        .trim();

    // Alumno, colección de avatares y avatar activo se crean juntos o no se crea nada.
    let mut tx = app.pool.begin().await?;
    let id = usuarios::crear_estudiante(
        &mut tx,
        &NuevoEstudiante {
            nombre_completo,
            username: &username,
            password_hash: &hash,
            escuela_id: solicitud.escuela_id,
            curso_id: solicitud.curso_id,
            turno: solicitud.turno.como_texto(),
            avatar_id: solicitud.avatar_id,
        },
    )
    .await
    .map_err(|e| {
        // Dos registros a la vez con el mismo usuario: gana uno y el otro recibe el mismo 409.
        if e.as_database_error()
            .is_some_and(|d| d.is_unique_violation())
        {
            conflicto_de_usuario()
        } else {
            e.into()
        }
    })?;
    let coleccion_id =
        usuarios::agregar_avatar_a_coleccion(&mut tx, id, solicitud.avatar_id).await?;
    usuarios::fijar_avatar_activo(&mut tx, id, coleccion_id).await?;
    tx.commit().await?;

    let token = tokens::crear(&app.config, id, &username, Rol::Estudiante, None)?;
    let estudiante = EstudianteDto {
        id,
        nombre_completo: nombre_completo.to_string(),
        username,
        escuela_id: solicitud.escuela_id,
        escuela: curso.escuela,
        curso_id: solicitud.curso_id,
        curso: curso.curso,
        turno: solicitud.turno,
        xp_banco: 0,
        total_reciclajes: 0,
        racha_actual: 0,
        racha_maxima: 0,
        vidas_racha: 0,
        avatar_base_id: solicitud.avatar_id,
        avatar_activo_id: Some(coleccion_id),
        tema_preferido: None,
    };
    respuesta(token, Rol::Estudiante, &estudiante)
}

/// Inicio de sesión de un alumno.
pub async fn login(app: &EstadoApp, solicitud: SolicitudLogin) -> Resultado<RespuestaAuth> {
    let username = normalizar(&solicitud.username);
    let alumno = usuarios::estudiante_por_username(&app.pool, &username).await?;
    let hash = alumno.as_ref().map(|a| a.password_hash.clone());
    let clave_ok = contrasena::verificar(solicitud.password, hash).await?;

    let alumno = alumno
        .filter(|a| a.activo && clave_ok)
        .ok_or_else(|| ErrorApi::NoAutorizado(CREDENCIALES_INCORRECTAS.into()))?;

    let token = tokens::crear(
        &app.config,
        alumno.id,
        &alumno.username,
        Rol::Estudiante,
        None,
    )?;
    let hoy = fecha::hoy_local(app.config.zona);
    respuesta(token, Rol::Estudiante, &EstudianteDto::desde(&alumno, hoy))
}

/// Inicio de sesión del administrador: devuelve la respuesta y el token para la cookie.
pub async fn login_admin(
    app: &EstadoApp,
    solicitud: SolicitudLogin,
) -> Resultado<(RespuestaAuth, String)> {
    // A diferencia de los alumnos, el usuario del admin se compara tal cual (sólo se recortan espacios).
    let admin = usuarios::administrador_por_username(&app.pool, solicitud.username.trim()).await?;
    let hash = admin.as_ref().map(|a| a.password_hash.clone());
    let clave_ok = contrasena::verificar(solicitud.password, hash).await?;

    let admin = admin
        .filter(|_| clave_ok)
        .ok_or_else(|| ErrorApi::NoAutorizado(CREDENCIALES_INCORRECTAS.into()))?;

    let token = tokens::crear(
        &app.config,
        admin.id,
        &admin.username,
        Rol::Admin,
        Some(sesion_admin::HORAS),
    )?;
    let datos = AdministradorDto {
        id: admin.id,
        username: admin.username,
        nombre: admin.nombre,
    };
    // El token viaja sólo en la cookie HttpOnly: el cuerpo lo deja vacío.
    Ok((respuesta(String::new(), Rol::Admin, &datos)?, token))
}

/// Datos del administrador de una sesión abierta; `None` si su cuenta ya no existe.
pub async fn datos_admin(app: &EstadoApp, id: i32) -> Resultado<Option<AdministradorDto>> {
    Ok(usuarios::administrador_por_id(&app.pool, id)
        .await?
        .map(|a| AdministradorDto {
            id: a.id,
            username: a.username,
            nombre: a.nombre,
        }))
}

fn conflicto_de_usuario() -> ErrorApi {
    ErrorApi::Conflicto("Ese nombre de usuario ya está en uso".into())
}

fn respuesta(token: String, rol: Rol, usuario: &impl serde::Serialize) -> Resultado<RespuestaAuth> {
    Ok(RespuestaAuth {
        token,
        rol: rol.como_texto(),
        usuario: serde_json::to_value(usuario)
            .map_err(|e| ErrorApi::Interno(format!("no se pudo armar la respuesta: {e}")))?,
    })
}
