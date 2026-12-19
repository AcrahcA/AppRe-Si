//! Grupos libres de alumnos con jerarquía Creador / Administrador / Miembro y chat interno
//! (`GruposController.cs`). Para todo lo de un grupo hay que ser integrante (si no, 404 como si no
//! existiera); editar los datos lo hacen los administradores, o cualquiera si el permiso está habilitado.

use std::sync::LazyLock;

use icu_collator::options::CollatorOptions;
use icu_collator::{Collator, CollatorBorrowed};

use crate::dtos::grupos::{
    GrupoDetalleDto, GrupoResumenDto, MensajeDto, MiembroDto, SolicitudCrearGrupo,
    SolicitudEditarGrupo,
};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::models::{Grupo, Miembro, RolDeLaBase, RolGrupo};
use crate::repositories::grupos::{self, NuevoGrupo};
use crate::services::archivos::{self, ErrorArchivo};
use crate::services::estudiantes::yo;
use crate::utils::fecha;
use crate::utils::formulario::ArchivoSubido;

/// Comparación de textos de .NET (`string.CompareTo`, cultura invariante con ICU, la que tiene la API de
/// C# en el servidor): sin distinguir mayúsculas ni acentos en el primer nivel ("ana" antes que "Beto",
/// "Ángel" junto a "Angel").
static COMPARADOR: LazyLock<CollatorBorrowed<'static>> = LazyLock::new(|| {
    Collator::try_new(Default::default(), CollatorOptions::default())
        .expect("los datos de comparación vienen compilados en el programa")
});

/// Un grupo con sus integrantes, cargado para alguien que es integrante.
struct Cargado {
    grupo: Grupo,
    miembros: Vec<Miembro>,
    /// Posición de quien hace el pedido en `miembros`.
    yo: usize,
}

impl Cargado {
    fn yo(&self) -> &Miembro {
        &self.miembros[self.yo]
    }

    fn mi_rol(&self) -> RolGrupo {
        self.yo().rol.0
    }

    /// Editar datos e imagen: administradores, o cualquiera si los miembros pueden editar.
    fn puedo_editar(&self) -> Resultado<()> {
        if self.mi_rol().administra() || self.grupo.miembros_pueden_editar {
            Ok(())
        } else {
            Err(ErrorApi::SinPermiso)
        }
    }

    fn solo_administradores(&self) -> Resultado<()> {
        if self.mi_rol().administra() {
            Ok(())
        } else {
            Err(ErrorApi::SinPermiso)
        }
    }

    fn detalle(&self) -> GrupoDetalleDto {
        detalle(&self.grupo, &self.miembros, self.mi_rol())
    }
}

/// El grupo y sus integrantes; 404 si no existe o si `estudiante_id` no es integrante.
async fn cargar(app: &EstadoApp, grupo_id: i32, estudiante_id: i32) -> Resultado<Cargado> {
    let grupo = grupos::por_id(&app.pool, grupo_id)
        .await?
        .ok_or(ErrorApi::RecursoNoEncontrado)?;
    let miembros = grupos::miembros(&app.pool, grupo_id).await?;
    let yo = miembros
        .iter()
        .position(|m| m.estudiante_id == estudiante_id)
        .ok_or(ErrorApi::RecursoNoEncontrado)?;
    Ok(Cargado {
        grupo,
        miembros,
        yo,
    })
}

/// Los integrantes van por rol (creador, administradores, miembros) y, dentro de cada rol, por nombre;
/// si dos se llaman igual, en el orden en que vinieron (el ordenamiento es estable, como `OrderBy`).
fn detalle(g: &Grupo, miembros: &[Miembro], mi_rol: RolGrupo) -> GrupoDetalleDto {
    let mut lista: Vec<&Miembro> = miembros.iter().collect();
    lista.sort_by(|a, b| {
        a.rol
            .0
            .cmp(&b.rol.0)
            .then_with(|| COMPARADOR.compare(&a.nombre_completo, &b.nombre_completo))
    });
    GrupoDetalleDto {
        id: g.id,
        nombre: g.nombre.clone(),
        descripcion: g.descripcion.clone(),
        imagen: g.imagen.clone(),
        creador_id: g.creador_id,
        miembros_pueden_editar: g.miembros_pueden_editar,
        mi_rol,
        miembros: lista.into_iter().map(MiembroDto::from).collect(),
    }
}

/// `GET /api/grupos`.
pub async fn mis_grupos(app: &EstadoApp, id: i32) -> Resultado<Vec<GrupoResumenDto>> {
    let lista = grupos::de_alumno(&app.pool, id).await?;
    Ok(lista.into_iter().map(GrupoResumenDto::from).collect())
}

/// `POST /api/grupos`: el grupo queda en la escuela del alumno, que es su creador.
pub async fn crear(
    app: &EstadoApp,
    id: i32,
    s: &SolicitudCrearGrupo,
) -> Resultado<GrupoDetalleDto> {
    let est = yo(app, id).await?;
    let ahora = fecha::ahora_utc();
    let nombre = s.nombre.as_deref().unwrap_or_default().trim();
    let descripcion = s.descripcion.as_deref().map(str::trim).unwrap_or_default();
    let mut tx = app.pool.begin().await?;
    let grupo_id = grupos::crear(
        &mut tx,
        &NuevoGrupo {
            escuela_id: est.escuela_id,
            nombre,
            descripcion,
            imagen: s.imagen.as_deref(),
            creador_id: est.id,
            ahora,
        },
    )
    .await?;
    tx.commit().await?;

    let grupo = Grupo {
        id: grupo_id,
        escuela_id: est.escuela_id,
        nombre: nombre.to_string(),
        descripcion: descripcion.to_string(),
        imagen: s.imagen.clone(),
        creador_id: est.id,
        miembros_pueden_editar: false,
    };
    let creador = Miembro {
        estudiante_id: est.id,
        nombre_completo: est.nombre_completo,
        username: est.username,
        rol: RolDeLaBase(RolGrupo::Creador),
        unido_en: ahora,
        expo_push_token: None,
    };
    Ok(detalle(&grupo, &[creador], RolGrupo::Creador))
}

/// `GET /api/grupos/{id}`.
pub async fn obtener(app: &EstadoApp, id: i32, grupo_id: i32) -> Resultado<GrupoDetalleDto> {
    Ok(cargar(app, grupo_id, id).await?.detalle())
}

/// `PUT /api/grupos/{id}`.
pub async fn editar(
    app: &EstadoApp,
    id: i32,
    grupo_id: i32,
    s: &SolicitudEditarGrupo,
) -> Resultado<GrupoDetalleDto> {
    let mut c = cargar(app, grupo_id, id).await?;
    c.puedo_editar()?;
    if let Some(nombre) = s.nombre.as_deref().filter(|n| !n.trim().is_empty()) {
        c.grupo.nombre = nombre.trim().to_string();
    }
    if let Some(descripcion) = &s.descripcion {
        c.grupo.descripcion = descripcion.trim().to_string();
    }
    if let Some(imagen) = &s.imagen {
        c.grupo.imagen = Some(imagen.clone());
    }
    grupos::guardar_datos(&app.pool, &c.grupo).await?;
    Ok(c.detalle())
}

/// `POST /api/grupos/{id}/imagen`.
pub async fn subir_imagen(
    app: &EstadoApp,
    id: i32,
    grupo_id: i32,
    imagen: ArchivoSubido,
) -> Resultado<GrupoDetalleDto> {
    let mut c = cargar(app, grupo_id, id).await?;
    c.puedo_editar()?;
    let ruta = match archivos::guardar(&app.config.uploads, &imagen.contenido, "grupos").await {
        Ok(ruta) => ruta,
        Err(ErrorArchivo::Invalido(mensaje)) => return Err(ErrorApi::Solicitud(mensaje.into())),
        Err(ErrorArchivo::Disco(e)) => {
            return Err(ErrorApi::Interno(format!(
                "no se pudo guardar la imagen del grupo: {e}"
            )));
        }
    };
    c.grupo.imagen = Some(ruta);
    grupos::guardar_datos(&app.pool, &c.grupo).await?;
    Ok(c.detalle())
}

/// `PUT /api/grupos/{id}/permisos`.
pub async fn permisos(
    app: &EstadoApp,
    id: i32,
    grupo_id: i32,
    miembros_pueden_editar: bool,
) -> Resultado<()> {
    let c = cargar(app, grupo_id, id).await?;
    c.solo_administradores()?;
    grupos::guardar_permiso(&app.pool, grupo_id, miembros_pueden_editar).await?;
    Ok(())
}

/// `POST /api/grupos/{id}/miembros`: sólo administradores, y sólo alumnos activos de la misma escuela.
pub async fn agregar(
    app: &EstadoApp,
    id: i32,
    grupo_id: i32,
    username: &str,
) -> Resultado<GrupoDetalleDto> {
    let mut c = cargar(app, grupo_id, id).await?;
    c.solo_administradores()?;
    let username = username.trim().to_lowercase();
    let nuevo = grupos::alumno_activo_por_username(&app.pool, &username)
        .await?
        .filter(|n| n.escuela_id == c.grupo.escuela_id)
        .ok_or_else(|| {
            ErrorApi::Solicitud("No existe un estudiante con ese usuario en tu escuela".into())
        })?;
    let ya_es = ErrorApi::Conflicto("Ya es integrante del grupo".into());
    if c.miembros.iter().any(|m| m.estudiante_id == nuevo.id) {
        return Err(ya_es);
    }
    let ahora = fecha::ahora_utc();
    if !grupos::agregar_miembro(&app.pool, grupo_id, nuevo.id, ahora).await? {
        return Err(ya_es);
    }

    if let Some(token) = &nuevo.expo_push_token {
        app.push.enviar(
            vec![token.clone()],
            "Re Sí!".into(),
            format!("Te sumaron al grupo {}", c.grupo.nombre),
            grupo_id,
        );
    }
    c.miembros.push(Miembro {
        estudiante_id: nuevo.id,
        nombre_completo: nuevo.nombre_completo,
        username: nuevo.username,
        rol: RolDeLaBase(RolGrupo::Miembro),
        unido_en: ahora,
        expo_push_token: nuevo.expo_push_token,
    });
    Ok(c.detalle())
}

/// `DELETE /api/grupos/{id}/miembros/{estudianteId}`: expulsar (administradores) o salir (uno mismo).
/// Al creador no se lo puede sacar.
pub async fn quitar(app: &EstadoApp, id: i32, grupo_id: i32, estudiante_id: i32) -> Resultado<()> {
    let c = cargar(app, grupo_id, id).await?;
    let objetivo = c
        .miembros
        .iter()
        .find(|m| m.estudiante_id == estudiante_id)
        .ok_or(ErrorApi::RecursoNoEncontrado)?;
    if objetivo.rol.0 == RolGrupo::Creador {
        return Err(ErrorApi::Solicitud(
            "El creador original no puede ser expulsado del grupo".into(),
        ));
    }
    if estudiante_id != id {
        c.solo_administradores()?;
    }
    grupos::quitar_miembro(&app.pool, grupo_id, estudiante_id).await?;
    Ok(())
}

/// `PUT /api/grupos/{id}/miembros/{estudianteId}/rol`: nombrar o sacar administradores (nunca al creador).
pub async fn cambiar_rol(
    app: &EstadoApp,
    id: i32,
    grupo_id: i32,
    estudiante_id: i32,
    rol: RolGrupo,
) -> Resultado<()> {
    let c = cargar(app, grupo_id, id).await?;
    c.solo_administradores()?;
    if rol == RolGrupo::Creador {
        return Err(ErrorApi::Solicitud(
            "El rol de creador no se puede asignar".into(),
        ));
    }
    let objetivo = c
        .miembros
        .iter()
        .find(|m| m.estudiante_id == estudiante_id)
        .ok_or(ErrorApi::RecursoNoEncontrado)?;
    if objetivo.rol.0 == RolGrupo::Creador {
        return Err(ErrorApi::Solicitud(
            "El creador original no puede ser degradado".into(),
        ));
    }
    grupos::cambiar_rol(&app.pool, grupo_id, estudiante_id, rol).await?;
    Ok(())
}

/// `GET /api/grupos/{id}/mensajes`: los últimos 100 (después de `despues_de`, si viene), del más viejo
/// al más nuevo.
pub async fn mensajes(
    app: &EstadoApp,
    id: i32,
    grupo_id: i32,
    despues_de: Option<i64>,
) -> Resultado<Vec<MensajeDto>> {
    if !grupos::es_miembro(&app.pool, grupo_id, id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    let mut lista = grupos::mensajes(&app.pool, grupo_id, despues_de).await?;
    lista.reverse();
    Ok(lista.into_iter().map(MensajeDto::from).collect())
}

/// `POST /api/grupos/{id}/mensajes`: guarda el mensaje y avisa por push al resto de los integrantes.
pub async fn enviar(app: &EstadoApp, id: i32, grupo_id: i32, texto: &str) -> Resultado<MensajeDto> {
    let c = cargar(app, grupo_id, id).await?;
    let texto = texto.trim().to_string();
    let ahora = fecha::ahora_utc();
    let mensaje_id = grupos::insertar_mensaje(&app.pool, grupo_id, id, &texto, ahora).await?;

    let autor = c.yo().nombre_completo.clone();
    let tokens = c
        .miembros
        .iter()
        .filter(|m| m.estudiante_id != id)
        .filter_map(|m| m.expo_push_token.clone())
        .collect();
    app.push.enviar(
        tokens,
        c.grupo.nombre.clone(),
        format!("{autor}: {texto}"),
        grupo_id,
    );

    Ok(MensajeDto {
        id: mensaje_id,
        autor_id: id,
        autor,
        texto,
        enviado_en: ahora,
    })
}

#[cfg(test)]
mod pruebas {
    use std::cmp::Ordering;

    use super::*;

    #[test]
    fn compara_nombres_como_dotnet() {
        let c = |a: &str, b: &str| COMPARADOR.compare(a, b);
        assert_eq!(c("ana", "Beto"), Ordering::Less);
        assert_eq!(c("Ángel", "Beto"), Ordering::Less);
        assert_eq!(c("Angel", "Ángel"), Ordering::Less);
        assert_eq!(c("ana", "Ana"), Ordering::Less);
        assert_eq!(c("Ana María", "Ana Paula"), Ordering::Less);
        assert_eq!(c("zoe", "Zoe"), Ordering::Less);
        assert_eq!(c("Prueba ana", "Prueba ana"), Ordering::Equal);
    }

    fn miembro(id: i32, nombre: &str, rol: RolGrupo) -> Miembro {
        Miembro {
            estudiante_id: id,
            nombre_completo: nombre.into(),
            username: format!("u{id}"),
            rol: RolDeLaBase(rol),
            unido_en: chrono::Utc::now(),
            expo_push_token: None,
        }
    }

    #[test]
    fn los_integrantes_van_por_rol_y_por_nombre() {
        let g = Grupo {
            id: 1,
            escuela_id: 1,
            nombre: "G".into(),
            descripcion: String::new(),
            imagen: None,
            creador_id: 9,
            miembros_pueden_editar: false,
        };
        let miembros = [
            miembro(1, "zoe", RolGrupo::Miembro),
            miembro(2, "Beto", RolGrupo::Administrador),
            miembro(3, "ana", RolGrupo::Miembro),
            miembro(9, "Zulma", RolGrupo::Creador),
            miembro(4, "Álvaro", RolGrupo::Miembro),
        ];
        let d = detalle(&g, &miembros, RolGrupo::Miembro);
        let ids: Vec<i32> = d.miembros.iter().map(|m| m.estudiante_id).collect();
        assert_eq!(ids, [9, 2, 4, 3, 1]);
    }
}
