pub mod avatar;
pub mod entrega;
pub mod escuela;
pub mod grupo;
pub mod panel;
pub mod recreo;
pub mod usuario;

pub use avatar::{Avatar, EstudianteAvatar};
pub use entrega::{Entrega, EstadoEntrega, MetodoValidacion, Tacho};
pub use escuela::{Curso, Escuela};
pub use grupo::{Grupo, GrupoResumen, Mensaje, Miembro, RolDeLaBase, RolGrupo};
pub use recreo::{ModalidadRecreo, Recreo};
pub use usuario::{Administrador, Estudiante, Rol, Turno};
