//! Reglas de evolución de avatares (`ProgresionService.cs`): 4 etapas × 2 niveles = 8 niveles
//! (Etapa 1 = niveles 1-2, Etapa 2 = 3-4, Etapa 3 = 5-6, Etapa 4 = 7-8).

use crate::models::EstudianteAvatar;

pub const NIVELES_POR_ETAPA: i32 = 2;
pub const ETAPAS: i32 = 4;
pub const NIVEL_MAXIMO: i32 = NIVELES_POR_ETAPA * ETAPAS;

/// Etapa (1 a 4) que corresponde a un nivel.
pub fn etapa_de(nivel: i32) -> i32 {
    ETAPAS.min((nivel - 1) / NIVELES_POR_ETAPA + 1)
}

/// XP necesaria para pasar del nivel indicado al siguiente (0 en el nivel máximo).
pub fn xp_para_siguiente(nivel: i32) -> i32 {
    if nivel >= NIVEL_MAXIMO {
        0
    } else {
        100 + 50 * (nivel - 1)
    }
}

/// Resultado de invertir XP en un avatar.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResultadoInversion {
    pub xp_usada: i32,
    pub nivel_anterior: i32,
    pub nivel_nuevo: i32,
    pub subio_nivel: bool,
    pub cambio_etapa: bool,
}

/// Invierte XP en un avatar, subiendo de nivel las veces que corresponda. La XP que sobra al llegar
/// al nivel máximo no se usa.
pub fn invertir(av: &mut EstudianteAvatar, mut xp: i32) -> ResultadoInversion {
    let nivel_anterior = av.nivel;
    let mut usada = 0;
    while xp > 0 && av.nivel < NIVEL_MAXIMO {
        let falta = xp_para_siguiente(av.nivel) - av.xp_en_nivel;
        let aporte = falta.min(xp);
        av.xp_en_nivel += aporte;
        xp -= aporte;
        usada += aporte;
        if av.xp_en_nivel >= xp_para_siguiente(av.nivel) {
            av.nivel += 1;
            av.xp_en_nivel = 0;
        }
    }
    av.xp_total_invertida += usada;
    ResultadoInversion {
        xp_usada: usada,
        nivel_anterior,
        nivel_nuevo: av.nivel,
        subio_nivel: av.nivel > nivel_anterior,
        cambio_etapa: etapa_de(av.nivel) > etapa_de(nivel_anterior),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::models::Avatar;

    fn avatar(nivel: i32) -> EstudianteAvatar {
        EstudianteAvatar {
            id: 1,
            estudiante_id: 1,
            avatar_id: 1,
            nivel,
            xp_en_nivel: 0,
            xp_total_invertida: 0,
            avatar: Avatar {
                id: 1,
                nombre: "Tomate".into(),
                clase: "Verdura".into(),
                descripcion: String::new(),
                clave: "tomate".into(),
                nombres_etapas: vec![],
                costo_desbloqueo: 500,
                activo: true,
            },
        }
    }

    #[test]
    fn etapas_y_costos_por_nivel() {
        let etapas: Vec<i32> = (1..=8).map(etapa_de).collect();
        assert_eq!(etapas, [1, 1, 2, 2, 3, 3, 4, 4]);
        assert_eq!(etapa_de(9), 4);
        let costos: Vec<i32> = (1..=8).map(xp_para_siguiente).collect();
        assert_eq!(costos, [100, 150, 200, 250, 300, 350, 400, 0]);
    }

    /// Misma prueba que `ReglasTests.Progresion_sube_niveles_y_detecta_cambio_de_etapa` en C#.
    #[test]
    fn sube_niveles_y_detecta_cambio_de_etapa() {
        let mut av = avatar(1);
        let r = invertir(&mut av, 100 + 150); // nivel 1→2 (100) y 2→3 (150)
        assert_eq!(av.nivel, 3);
        assert!(r.cambio_etapa);
        assert!(r.subio_nivel);
        assert_eq!(r.xp_usada, 250);
        assert_eq!(av.xp_total_invertida, 250);
    }

    #[test]
    fn xp_parcial_queda_en_el_nivel_y_no_pasa_del_maximo() {
        let mut av = avatar(1);
        let r = invertir(&mut av, 60);
        assert_eq!((av.nivel, av.xp_en_nivel), (1, 60));
        assert!(!r.subio_nivel && !r.cambio_etapa);

        let r = invertir(&mut av, 50); // completa el nivel 1 (40) y quedan 10 en el 2
        assert_eq!((av.nivel, av.xp_en_nivel, r.xp_usada), (2, 10, 50));
        assert!(r.subio_nivel && !r.cambio_etapa);

        let mut av = avatar(7);
        let r = invertir(&mut av, 1_000);
        assert_eq!((av.nivel, av.xp_en_nivel), (NIVEL_MAXIMO, 0));
        assert_eq!(r.xp_usada, 400);
        let r = invertir(&mut av, 10);
        assert_eq!(r.xp_usada, 0);
        assert_eq!(av.xp_total_invertida, 400);
    }
}
