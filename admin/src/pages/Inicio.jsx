import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowRight, Camera, CalendarClock, Clock, Cookie, Download, ExternalLink,
  GraduationCap, HandCoins, Heart, Leaf, LogIn, Menu, Moon, QrCode, ScanLine, School, Share,
  Smartphone, Sparkles, SquarePlus, Sprout, Sun, Trophy, Users, X,
} from 'lucide-react';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import '@fontsource/buenard/700.css';
import './inicio/inicio.css';
import {
  APK_URL, CONVOCATORIA_URL, ESCUELAS, ETAPAS, HISTORIA, PANTALLAS, PASOS, PILARES,
} from './inicio/contenido.js';

const ICONOS = {
  qr: QrCode, equipo: Users, hoja: Leaf, escuela: School,
  camara: Camera, reloj: Clock, escanear: ScanLine, brote: Sprout,
};

const reducirMovimiento = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ */
/* Tema claro / oscuro (lo aplica /tema.js antes de pintar; acá se cambia) */
/* ------------------------------------------------------------------ */
function temaActual() {
  const t = document.documentElement.getAttribute('data-tema');
  if (t) return t;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
}

function useTema() {
  const [tema, setTema] = useState(temaActual);
  useEffect(() => {
    // si la persona no eligió, seguimos al sistema
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const alCambiar = () => !document.documentElement.getAttribute('data-tema') && setTema(temaActual());
    mq?.addEventListener?.('change', alCambiar);
    return () => mq?.removeEventListener?.('change', alCambiar);
  }, []);
  const cambiar = () => {
    const nuevo = tema === 'oscuro' ? 'claro' : 'oscuro';
    document.documentElement.setAttribute('data-tema', nuevo);
    try {
      localStorage.setItem('resi_tema', nuevo);
    } catch {
      /* sin almacenamiento: vale sólo para esta visita */
    }
    setTema(nuevo);
  };
  return [tema, cambiar];
}

/** Hace aparecer suavemente los bloques marcados con data-aparecer cuando entran en pantalla. */
function useAparecer() {
  useEffect(() => {
    const els = document.querySelectorAll('.inicio [data-aparecer]');
    if (reducirMovimiento() || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('visible'));
      return undefined;
    }
    const io = new IntersectionObserver(
      (entradas) => entradas.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('visible');
          io.unobserve(e.target);
        }
      }),
      { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/** Detecta el celular para mostrar primero los pasos que correspondan. */
function plataforma() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/i.test(ua)) return 'android';
  return 'otro';
}

/** En iPhone sólo Safari puede instalar el perfil (Chrome, Firefox o el navegador de Instagram no). */
function esSafariIos() {
  const ua = navigator.userAgent || '';
  return !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Line\/|Twitter|TikTok|WhatsApp/i.test(ua);
}

/* ------------------------------------------------------------------ */
function Logo({ className = '' }) {
  return (
    <span className={`logo ${className}`}>
      <img className="logo-claro" src="/logo.svg" alt="" width="777" height="727" />
      <img className="logo-oscuro" src="/logo-negativo.svg" alt="" width="777" height="727" />
    </span>
  );
}

function Encabezado({ tema, cambiarTema }) {
  const [menu, setMenu] = useState(false);
  const [scrolleado, setScrolleado] = useState(false);
  useEffect(() => {
    const alScrollear = () => setScrolleado(window.scrollY > 12);
    alScrollear();
    window.addEventListener('scroll', alScrollear, { passive: true });
    return () => window.removeEventListener('scroll', alScrollear);
  }, []);
  const enlaces = [
    ['#proyecto', 'El proyecto'],
    ['#historia', 'Nuestra historia'],
    ['#equipo', 'Quiénes somos'],
    ['#convocatoria', 'La convocatoria'],
    ['#descargar', 'Descargar'],
  ];
  const oscuro = tema === 'oscuro';
  return (
    <header className={`encabezado ${scrolleado ? 'con-fondo' : ''}`}>
      <div className="contenedor encabezado-fila">
        <a className="marca" href="#arriba" aria-label="ReSí!, ir al principio">
          <Logo />
          <span className="marca-texto">Re<span>Sí!</span></span>
        </a>
        <nav className={`nav ${menu ? 'abierta' : ''}`} aria-label="Secciones de la página">
          {enlaces.map(([href, texto]) => (
            <a key={href} href={href} onClick={() => setMenu(false)}>{texto}</a>
          ))}
          <Link className="boton boton-borde solo-menu" to="/admin/login">
            <LogIn size={18} aria-hidden="true" /> Iniciar sesión
          </Link>
        </nav>
        <div className="encabezado-acciones">
          <button
            type="button"
            className="boton-icono tema"
            onClick={cambiarTema}
            aria-label={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            title={oscuro ? 'Modo claro' : 'Modo oscuro'}
          >
            <Sun className="icono-sol" size={20} aria-hidden="true" />
            <Moon className="icono-luna" size={20} aria-hidden="true" />
          </button>
          <Link className="boton boton-borde sin-menu" to="/admin/login" title="Ingreso sólo para administradores">
            <LogIn size={18} aria-hidden="true" /> Iniciar sesión
          </Link>
          <button
            type="button"
            className="boton-icono menu-boton"
            onClick={() => setMenu(!menu)}
            aria-expanded={menu}
            aria-label={menu ? 'Cerrar menú' : 'Abrir menú'}
          >
            {menu ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
    </header>
  );
}

function Portada() {
  return (
    <section className="portada" id="arriba">
      <div className="portada-fondo" aria-hidden="true">
        <span className="burbuja b1" /><span className="burbuja b2" /><span className="burbuja b3" />
      </div>
      <div className="contenedor portada-grilla">
        <div className="portada-texto">
          <p className="insignia"><Trophy size={16} aria-hidden="true" /> Proyecto ganador · Jóvenes por la Acción Climática</p>
          <h1>
            Separar residuos en la escuela, <em>ahora se juega en equipo.</em>
          </h1>
          <p className="bajada">
            ReSí! es una app hecha por estudiantes de la <strong>ET 20</strong> y la <strong>ET 37</strong> de la
            Ciudad de Buenos Aires. Escaneás lo que tirás, lo dejás en el tacho correcto durante el recreo y tu
            avatar crece. Así aprendemos a separar bien, entre todos.
          </p>
          <div className="portada-botones">
            <BotonInstalar texto="Descargar la app" />
            <a className="boton boton-suave" href="#proyecto">
              Conocer el proyecto <ArrowDown size={18} aria-hidden="true" />
            </a>
          </div>
          <p className="portada-gracias">
            <Heart size={16} aria-hidden="true" /> Gracias a <strong>Escuelas Verdes</strong>
          </p>
        </div>
        <div className="portada-visual" aria-hidden="true">
          <div className="telefono flotar">
            <img src="/capturas/inicio.webp" alt="" width="390" height="844" />
          </div>
          <Logo className="portada-logo" />
          <span className="globo globo-a"><ScanLine size={16} /> 2–3 segundos</span>
          <span className="globo globo-b"><Users size={16} /> Colaborar sí, competir no</span>
        </div>
      </div>
    </section>
  );
}

function Proyecto() {
  return (
    <section className="seccion" id="proyecto">
      <div className="contenedor">
        <div className="titulo-seccion" data-aparecer>
          <p className="antetitulo">El proyecto</p>
          <h2>Una app para ejercitar, jugando y en grupo, cómo separar los residuos de tu escuela</h2>
          <p>
            En muchas escuelas hay tachos para separar, pero los residuos se siguen mezclando. ReSí! convierte
            separar bien en un hábito: una etiqueta con <strong>QR o NFC</strong> en el tacho verde, una app con
            <strong> inteligencia artificial</strong> y el seguimiento en tiempo real para la escuela.
          </p>
        </div>
        <div className="pilares">
          {PILARES.map(({ icono, titulo, texto }, i) => {
            const Icono = ICONOS[icono];
            return (
              <article className="tarjeta pilar" key={titulo} data-aparecer style={{ '--retraso': `${i * 80}ms` }}>
                <span className="pilar-icono"><Icono size={26} aria-hidden="true" /></span>
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </article>
            );
          })}
        </div>

        <div className="como" id="como-funciona">
          <h3 className="como-titulo" data-aparecer>Cómo funciona</h3>
          <ol className="pasos">
            {PASOS.map(({ icono, titulo, texto }, i) => {
              const Icono = ICONOS[icono];
              return (
                <li className="paso" key={titulo} data-aparecer style={{ '--retraso': `${i * 90}ms` }}>
                  <span className="paso-numero" aria-hidden="true">{i + 1}</span>
                  <span className="paso-icono"><Icono size={24} aria-hidden="true" /></span>
                  <h4>{titulo}</h4>
                  <p>{texto}</p>
                </li>
              );
            })}
          </ol>
          <p className="beneficios" data-aparecer>
            <span><GraduationCap size={18} aria-hidden="true" /> Para estudiantes: aprender jugando</span>
            <span><School size={18} aria-hidden="true" /> Para la escuela: 100 % autónomo y con métricas</span>
            <span><Leaf size={18} aria-hidden="true" /> Para recuperadores urbanos: residuos más limpios</span>
          </p>
        </div>
      </div>
    </section>
  );
}

/**
 * Historia con fotos: la foto queda fija mientras bajás; al llegar a cada paso,
 * la foto nueva aparece y la anterior se desvanece (fundido cruzado).
 */
function Historia() {
  const [activa, setActiva] = useState(0);
  const pasosRef = useRef([]);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(
      (entradas) => entradas.forEach((e) => e.isIntersecting && setActiva(Number(e.target.dataset.indice))),
      // en el celular la foto ocupa la parte de arriba: el texto "activo" es el que está en la parte de abajo
      { rootMargin: window.matchMedia('(max-width: 900px)').matches ? '-55% 0px -35% 0px' : '-45% 0px -45% 0px', threshold: 0 },
    );
    pasosRef.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <section className="historia" id="historia" aria-labelledby="historia-titulo">
      <div className="contenedor titulo-seccion" data-aparecer>
        <p className="antetitulo">Nuestra historia</p>
        <h2 id="historia-titulo">De una idea en el aula a proyecto ganador</h2>
      </div>
      <div className="contenedor historia-grilla">
        <div className="escenario" aria-hidden="true">
          <div className="escenario-marco">
            {HISTORIA.map(({ foto }, i) => (
              <img
                key={foto}
                className={`escenario-foto ${i === activa ? 'activa' : ''}`}
                src={`/fotos/${foto}-1600.webp`}
                srcSet={`/fotos/${foto}-800.webp 800w, /fotos/${foto}-1600.webp 1600w`}
                sizes="(max-width: 860px) 100vw, 50vw"
                alt=""
                loading={i === 0 ? 'eager' : 'lazy'}
                decoding="async"
              />
            ))}
            <div className="escenario-puntos">
              {HISTORIA.map(({ foto }, i) => <span key={foto} className={i === activa ? 'activo' : ''} />)}
            </div>
          </div>
        </div>
        <ol className="historia-pasos">
          {HISTORIA.map(({ foto, alt, etiqueta, titulo, texto }, i) => (
            <li
              key={foto}
              ref={(el) => { pasosRef.current[i] = el; }}
              data-indice={i}
              className={`historia-paso ${i === activa ? 'activo' : ''}`}
            >
              <div className="tarjeta historia-tarjeta">
                <p className="antetitulo">{String(i + 1).padStart(2, '0')} · {etiqueta}</p>
                <h3>{titulo}</h3>
                <p>{texto}</p>
                <p className="solo-lectores">Foto: {alt}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function iniciales(nombre) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

function Equipo() {
  return (
    <section className="seccion seccion-alt" id="equipo">
      <div className="contenedor">
        <div className="titulo-seccion" data-aparecer>
          <p className="antetitulo">Quiénes somos</p>
          <h2>Estudiantes de dos escuelas técnicas de la Ciudad</h2>
          <p>
            Somos chicas y chicos de 5.º y 6.º año, de Mataderos y Floresta, de las especialidades de TICs,
            Computación y Producción Multimedial. Juntamos lo que sabemos de programación, diseño y comunicación
            para cuidar el ambiente desde nuestra escuela.
          </p>
        </div>
        <div className="escuelas">
          {ESCUELAS.map(({ sigla, nombre, integrantes }, i) => (
            <article className="tarjeta escuela" key={sigla} data-aparecer style={{ '--retraso': `${i * 120}ms` }}>
              <header className="escuela-cabecera">
                <span className="escuela-sigla">{sigla}</span>
                <h3>{nombre}</h3>
              </header>
              <ul className="integrantes">
                {integrantes.map(({ nombre: n, area }) => (
                  <li key={n}>
                    <span className="inicial" aria-hidden="true">{iniciales(n)}</span>
                    <span>
                      <strong>{n}</strong>
                      <small>{area}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Convocatoria() {
  return (
    <section className="seccion" id="convocatoria">
      <div className="contenedor convocatoria-grilla">
        <div data-aparecer>
          <p className="antetitulo">La convocatoria</p>
          <h2>Jóvenes por la Acción Climática</h2>
          <p>
            Es una convocatoria del <strong>Ministerio de Educación de la Ciudad de Buenos Aires</strong>, a través
            del <strong>Programa Escuelas Verdes</strong> y la <strong>Escuela de Líderes Climáticos</strong>, con el
            apoyo de la Agencia de Habilidades para el Futuro. Invita a jóvenes de 15 a 24 años que estudian en la
            Ciudad a transformar sus ideas en proyectos concretos frente al cambio climático.
          </p>
          <p>
            Nos presentamos en el eje <strong>Economía Circular y Gestión de Residuos</strong>, y ReSí! fue uno de
            los proyectos elegidos.
          </p>
          <a className="enlace-externo" href={CONVOCATORIA_URL} target="_blank" rel="noopener noreferrer">
            Leer la convocatoria oficial <ExternalLink size={16} aria-hidden="true" />
          </a>
        </div>
        <div className="financian" data-aparecer style={{ '--retraso': '120ms' }}>
          <article className="tarjeta financia">
            <span className="financia-icono"><HandCoins size={24} aria-hidden="true" /></span>
            <div>
              <h3>¿Quién lo financia?</h3>
              <p>
                <strong>Bloomberg Philanthropies</strong> eligió a Buenos Aires para su
                <strong> Youth Climate Action Fund</strong> (Fondo de Acción Climática Juvenil). Los proyectos
                ganadores reciben una <strong>micro-subvención</strong>, que administra una organización
                patrocinadora.
              </p>
            </div>
          </article>
          <article className="tarjeta financia">
            <span className="financia-icono"><Sparkles size={24} aria-hidden="true" /></span>
            <div>
              <h3>¿Y además?</h3>
              <p>
                <strong>Mentoría y acompañamiento</strong> del equipo de Escuelas Verdes y la Escuela de Líderes
                Climáticos para llevar el proyecto a la realidad.
              </p>
            </div>
          </article>
          <article className="tarjeta financia destacada">
            <span className="financia-icono"><Heart size={24} aria-hidden="true" /></span>
            <div>
              <h3>Gracias a Escuelas Verdes</h3>
              <p>Sin su programa, sus talleres y su confianza en nosotros, ReSí! no existiría.</p>
            </div>
          </article>
        </div>
      </div>

      <div className="contenedor">
        <h3 className="como-titulo" data-aparecer><CalendarClock size={22} aria-hidden="true" /> Lo que viene</h3>
        <ol className="etapas">
          {ETAPAS.map(({ cuando, titulo, texto }, i) => (
            <li key={titulo} className="etapa" data-aparecer style={{ '--retraso': `${i * 90}ms` }}>
              <span className="etapa-cuando">{cuando}</span>
              <h4>{titulo}</h4>
              <p>{texto}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Descarga                                                           */
/* ------------------------------------------------------------------ */
const CLAVE_INSTALADA = 'resi_instalada';

function leerInstalada() {
  try {
    return localStorage.getItem(CLAVE_INSTALADA) === '1';
  } catch {
    return false;
  }
}

/**
 * Instalación de verdad de la app (PWA):
 *  - Android / computadora (Chrome, Edge, Samsung Internet): el navegador avisa que la app se puede instalar
 *    (evento `beforeinstallprompt`, lo captura /app/registrar-sw.js). Al tocar el botón se abre la ventana
 *    del propio navegador "¿Instalar ReSí!?" → Instalar → se descarga e instala y aparece en la pantalla.
 *  - iPhone: Apple no deja que ninguna página se instale sola; sólo se puede desde el botón Compartir de Safari.
 */
function useInstalacion() {
  const [evento, setEvento] = useState(() => (typeof window !== 'undefined' ? window.__resiInstalar || null : null));
  const [instalada, setInstalada] = useState(leerInstalada);
  useEffect(() => {
    const disponible = () => setEvento(window.__resiInstalar || null);
    const lista = () => {
      setEvento(null);
      setInstalada(true);
    };
    window.addEventListener('resi-instalable', disponible);
    window.addEventListener('resi-instalada', lista);
    return () => {
      window.removeEventListener('resi-instalable', disponible);
      window.removeEventListener('resi-instalada', lista);
    };
  }, []);

  /** Devuelve: 'aceptada' | 'rechazada' | 'iphone' | 'sin-soporte' */
  const instalar = async () => {
    if (plataforma() === 'iphone') return 'iphone';
    let e = window.__resiInstalar;
    // En Android, si Chrome todavía no habilitó su instalación, se baja el APK al instante (sin esperar)
    if (!e && plataforma() === 'android' && APK_URL) return 'apk';
    if (!e) {
      // a veces el navegador habilita la instalación recién después del primer toque: esperamos un poquito
      e = await new Promise((ok) => {
        const t = setTimeout(() => ok(null), 2500);
        window.addEventListener('resi-instalable', () => {
          clearTimeout(t);
          ok(window.__resiInstalar);
        }, { once: true });
      });
    }
    if (!e) return 'sin-soporte';
    e.prompt();
    const { outcome } = await e.userChoice.catch(() => ({ outcome: 'dismissed' }));
    window.__resiInstalar = null; // el navegador da un solo intento por evento
    setEvento(null);
    return outcome === 'accepted' ? 'aceptada' : 'rechazada';
  };

  return { evento, instalada, instalar };
}

function BotonCopiar() {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/#descargar`);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };
  return (
    <button type="button" className="boton boton-principal boton-grande" onClick={copiar}>
      {copiado ? '¡Enlace copiado!' : 'Copiar enlace'}
    </button>
  );
}

/** Botón "Descargar / Instalar ReSí!" (portada y sección de descarga) con su ventanita de estado. */
function BotonInstalar({ className = '', texto = 'Descargar ReSí!' }) {
  const { evento, instalada, instalar } = useInstalacion();
  const [hoja, setHoja] = useState(null); // null | 'preparando' | 'instalando' | 'lista' | 'iphone' | 'sin-soporte'
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (hoja && hoja !== 'preparando' && !d.open) d.showModal();
    if (!hoja && d.open) d.close();
  }, [hoja]);
  // cuando el navegador termina de instalar, avisamos
  useEffect(() => {
    if (instalada && hoja === 'instalando') setHoja('lista');
  }, [instalada, hoja]);

  const alTocar = async () => {
    if (instalada && !evento) {
      window.location.assign('/app/?origen=web');
      return;
    }
    setHoja('preparando');
    const r = await instalar();
    if (r === 'iphone') {
      if (!esSafariIos()) {
        setHoja('iphone-safari');
        return;
      }
      // Safari descarga el perfil de instalación y muestra "Se descargó un perfil de configuración"
      window.location.assign('/instalar/ReSi.mobileconfig');
      setHoja('iphone');
      return;
    }
    if (r === 'apk') {
      window.location.assign(APK_URL); // el celular muestra "Descargando ReSi.apk…"
      setHoja('apk');
      return;
    }
    if (r === 'aceptada') setHoja(leerInstalada() ? 'lista' : 'instalando');
    else if (r === 'rechazada') setHoja(null);
    else setHoja(r);
  };

  const etiqueta = hoja === 'preparando' ? 'Preparando…' : instalada && !evento ? 'Abrir ReSí!' : texto;
  return (
    <>
      <button
        type="button"
        className={`boton boton-principal ${className}`}
        onClick={alTocar}
        disabled={hoja === 'preparando'}
        aria-busy={hoja === 'preparando'}
      >
        {instalada && !evento ? <ArrowRight size={22} aria-hidden="true" /> : <Download size={22} aria-hidden="true" />}
        {etiqueta}
      </button>
      <dialog
        ref={ref}
        className="ventana"
        aria-labelledby="ventana-titulo"
        onClose={() => setHoja(null)}
        onClick={(e) => e.target === ref.current && setHoja(null)}
      >
        <div className="ventana-cuerpo">
          <button type="button" className="boton-icono ventana-cerrar" onClick={() => setHoja(null)} aria-label="Cerrar">
            <X size={20} />
          </button>
          <Logo className="ventana-logo" />
          {hoja === 'instalando' && (
            <>
              <h2 id="ventana-titulo">Instalando ReSí!…</h2>
              <div className="progreso" role="progressbar" aria-label="Instalando"><span /></div>
              <p className="ventana-bajada">En unos segundos aparece en la pantalla de tu celular, como cualquier app.</p>
            </>
          )}
          {hoja === 'lista' && (
            <>
              <h2 id="ventana-titulo">¡Listo! ReSí! ya está instalada</h2>
              <p className="ventana-bajada">La encontrás en la pantalla de inicio o en el menú de apps de tu celular (no en Descargas).</p>
              <a className="boton boton-principal boton-grande" href="/app/?origen=web">
                Abrir ReSí! <ArrowRight size={20} aria-hidden="true" />
              </a>
            </>
          )}
          {hoja === 'iphone' && (
            <>
              <h2 id="ventana-titulo">¡ReSí! se descargó!</h2>
              <p className="ventana-bajada">
                Si Safari pregunta, tocá <strong>Permitir</strong>. Para terminar de instalarla, el iPhone pide
                confirmarlo (es una protección de Apple):
              </p>
              <ol className="iphone-pasos">
                <li><span className="iphone-num">1</span> <span>Abrí <strong>Ajustes</strong></span></li>
                <li><span className="iphone-num">2</span> <span>Tocá <strong>Perfil descargado</strong> (arriba de todo)</span></li>
                <li><span className="iphone-num">3</span> <span>Tocá <strong>Instalar</strong> y listo: ReSí! aparece en tu pantalla</span></li>
              </ol>
              <p className="ventana-nota">
                El perfil sólo agrega el ícono de la app: no cambia nada más del iPhone y se puede borrar cuando quieras.
              </p>
              <button type="button" className="boton boton-suave" onClick={() => window.location.assign('/instalar/ReSi.mobileconfig')}>
                <Download size={18} aria-hidden="true" /> Descargar de nuevo
              </button>
              <p className="ventana-nota">
                Otra forma: <Share size={15} aria-label="Compartir" /> <strong>Compartir</strong> → <strong>Agregar a inicio</strong>.
              </p>
            </>
          )}
          {hoja === 'apk' && (
            <>
              <h2 id="ventana-titulo">Descargando ReSí!…</h2>
              <div className="progreso" role="progressbar" aria-label="Descargando"><span /></div>
              <ol className="iphone-pasos">
                <li><span className="iphone-num">1</span> <span>Cuando termine, tocá <strong>Abrir</strong> en el aviso de descarga</span></li>
                <li><span className="iphone-num">2</span> <span>Si Android pregunta, tocá <strong>Configuración</strong> → <strong>Permitir de esta fuente</strong></span></li>
                <li><span className="iphone-num">3</span> <span>Tocá <strong>Instalar</strong> y listo: ReSí! aparece en tu pantalla</span></li>
              </ol>
              <p className="ventana-nota">
                Si Chrome avisa que el archivo puede ser dañino, tocá <strong>Descargar de todos modos</strong>: es la app
                oficial de ReSí! (pesa menos de 1 MB) y viene de este mismo sitio.
              </p>
              <a className="boton boton-suave" href={APK_URL}>
                <Download size={18} aria-hidden="true" /> Descargar de nuevo
              </a>
            </>
          )}
          {hoja === 'iphone-safari' && (
            <>
              <h2 id="ventana-titulo">Abrí esta página en Safari</h2>
              <p className="ventana-bajada">
                En iPhone, las apps se instalan desde <strong>Safari</strong>. Copiá el enlace, pegalo en Safari y tocá
                de nuevo <strong>Descargar</strong>.
              </p>
              <BotonCopiar />
            </>
          )}
          {hoja === 'sin-soporte' && (
            <>
              <h2 id="ventana-titulo">Este navegador no instala apps</h2>
              <p className="ventana-bajada">
                Abrí esta página en <strong>Google Chrome</strong> y tocá de nuevo <strong>Descargar</strong>.
                {' '}Mientras tanto, podés usar ReSí! desde acá mismo.
              </p>
              <a className="boton boton-principal boton-grande" href="/app/?origen=web">
                Usar ReSí! en el navegador <ArrowRight size={20} aria-hidden="true" />
              </a>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

function Descarga() {
  const [pantalla, setPantalla] = useState(0);
  const pausado = useRef(false);
  // las capturas van pasando solas (se frena si la persona elige una o si pidió menos movimiento)
  useEffect(() => {
    if (reducirMovimiento()) return undefined;
    const t = setInterval(() => {
      if (!pausado.current && document.visibilityState === 'visible') setPantalla((p) => (p + 1) % PANTALLAS.length);
    }, 4200);
    return () => clearInterval(t);
  }, []);
  const elegir = (i) => {
    pausado.current = true;
    setPantalla(i);
  };
  const actual = PANTALLAS[pantalla];
  return (
    <section className="seccion descarga" id="descargar">
      <div className="contenedor descarga-grilla">
        <div className="descarga-galeria" data-aparecer>
          <div className="telefono telefono-grande">
            {PANTALLAS.map(({ id, titulo }, i) => (
              <img
                key={id}
                className={`captura ${i === pantalla ? 'activa' : ''}`}
                src={`/capturas/${id}.webp`}
                alt={i === pantalla ? `Pantalla «${titulo}» de la app ReSí!` : ''}
                aria-hidden={i === pantalla ? undefined : true}
                width="390"
                height="844"
                loading="lazy"
                decoding="async"
              />
            ))}
          </div>
        </div>
        <div className="descarga-texto" data-aparecer style={{ '--retraso': '120ms' }}>
          <p className="antetitulo">Descargá la app</p>
          <h2>Todo ReSí!, en tu celular</h2>
          <p>
            Tocá <strong>Descargar</strong> y se instala en tu celular como cualquier app: tiene todo lo de ReSí! y
            funciona en <strong>Android</strong> y en <strong>iPhone</strong>. Mirá cómo se usa cada pantalla:
          </p>
          <div className="pantallas" role="tablist" aria-label="Pantallas de la app">
            {PANTALLAS.map(({ id, titulo }, i) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={i === pantalla}
                className={i === pantalla ? 'activa' : ''}
                onClick={() => elegir(i)}
              >
                {titulo}
              </button>
            ))}
          </div>
          <p className="pantalla-texto" aria-live="polite">
            <strong>{actual.titulo}.</strong> {actual.texto}
          </p>
          <BotonInstalar className="boton-grande boton-brillo" />
          <p className="descarga-nota">
            <Smartphone size={16} aria-hidden="true" /> Android y iPhone · gratis · sin publicidad
          </p>
        </div>
      </div>
    </section>
  );
}

function Pie() {
  return (
    <footer className="pie">
      <div className="contenedor pie-grilla">
        <div className="pie-marca">
          <Logo />
          <div>
            <p className="pie-nombre">ReSí!</p>
            <p className="pie-lema">¿Y si jugamos a cuidar lo que tenemos?</p>
          </div>
        </div>
        <div>
          <p>
            Hecho por estudiantes de la ET 20 “Carolina Muzilli” y la ET 37 D.E. 11 “Hogar Naval Stella Maris”.
            Gracias a <strong>Escuelas Verdes</strong> y a la <strong>Escuela de Líderes Climáticos</strong>.
          </p>
          <p className="pie-privacidad">
            <Cookie size={16} aria-hidden="true" /> Esta página no usa cookies de publicidad ni de seguimiento.
            La única cookie es la de la sesión del panel de administración: protegida y sólo para el personal autorizado.
          </p>
        </div>
        <div className="pie-enlaces">
          <a href="#descargar"><Download size={16} aria-hidden="true" /> Descargar la app</a>
          <Link to="/admin/login"><LogIn size={16} aria-hidden="true" /> Ingreso administradores</Link>
          <p className="pie-copy">© {new Date().getFullYear()} ReSí!</p>
        </div>
      </div>
    </footer>
  );
}

export default function Inicio() {
  const [tema, cambiarTema] = useTema();
  useAparecer();
  useEffect(() => {
    document.body.classList.add('en-inicio');
    return () => document.body.classList.remove('en-inicio');
  }, []);
  return (
    <div className="inicio">
      <a className="saltar-contenido" href="#proyecto">Saltar al contenido</a>
      <Encabezado tema={tema} cambiarTema={cambiarTema} />
      <main>
        <Portada />
        <Proyecto />
        <Historia />
        <Equipo />
        <Convocatoria />
        <Descarga />
      </main>
      <Pie />
    </div>
  );
}
