import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowRight, Camera, CalendarClock, Clock, Cookie, Download, EllipsisVertical, ExternalLink,
  GraduationCap, HandCoins, Heart, Leaf, LogIn, Menu, Moon, QrCode, ScanLine, School, Share, ShieldCheck,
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
            <a className="boton boton-principal" href="#descargar">
              <Download size={20} aria-hidden="true" /> Descargar la app
            </a>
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
function PasosInstalar({ cual }) {
  if (cual === 'iphone') {
    return (
      <ol className="instalar-pasos">
        <li><Smartphone size={18} aria-hidden="true" /> <span>Abrí la app en <strong>Safari</strong> con el botón de abajo.</span></li>
        <li><Share size={18} aria-hidden="true" /> <span>Tocá <strong>Compartir</strong> (el cuadrado con la flecha).</span></li>
        <li><SquarePlus size={18} aria-hidden="true" /> <span>Elegí <strong>Agregar a inicio</strong> y después <strong>Agregar</strong>.</span></li>
        <li><Sprout size={18} aria-hidden="true" /> <span>Listo: ReSí! queda en tu pantalla como cualquier app.</span></li>
      </ol>
    );
  }
  return (
    <ol className="instalar-pasos">
      <li><Smartphone size={18} aria-hidden="true" /> <span>Abrí la app en <strong>Chrome</strong> con el botón de abajo.</span></li>
      <li><Download size={18} aria-hidden="true" /> <span>Tocá <strong>Instalar app</strong> en el aviso que aparece.</span></li>
      <li><EllipsisVertical size={18} aria-hidden="true" /> <span>Si no aparece: menú <strong>⋮</strong> → <strong>Agregar a la pantalla principal</strong>.</span></li>
      <li><Sprout size={18} aria-hidden="true" /> <span>Listo: ReSí! queda en tu pantalla como cualquier app.</span></li>
    </ol>
  );
}

function ModalDescarga({ abierto, cerrar }) {
  const ref = useRef(null);
  const [cual, setCual] = useState('android');
  useEffect(() => {
    const p = plataforma();
    setCual(p === 'iphone' ? 'iphone' : 'android');
  }, []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog
      ref={ref}
      className="ventana"
      aria-labelledby="modal-titulo"
      onClose={cerrar}
      onClick={(e) => e.target === ref.current && cerrar()}
    >
      <div className="ventana-cuerpo">
        <button type="button" className="boton-icono ventana-cerrar" onClick={cerrar} aria-label="Cerrar">
          <X size={20} />
        </button>
        <Logo className="ventana-logo" />
        <h2 id="modal-titulo">Instalá ReSí! en tu celu</h2>
        <p className="ventana-bajada">Es gratis, no ocupa casi espacio y se actualiza sola. Funciona en Android y en iPhone.</p>
        <div className="pestanias" role="tablist" aria-label="Tu celular">
          {[['android', 'Android'], ['iphone', 'iPhone']].map(([id, texto]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={cual === id}
              className={cual === id ? 'activa' : ''}
              onClick={() => setCual(id)}
            >
              {texto}
            </button>
          ))}
        </div>
        <div role="tabpanel"><PasosInstalar cual={cual} /></div>
        <a className="boton boton-principal boton-grande" href="/app/?origen=web">
          Abrir ReSí! <ArrowRight size={20} aria-hidden="true" />
        </a>
        {APK_URL && (
          <a className="boton boton-suave" href={APK_URL} rel="noopener">
            <Download size={18} aria-hidden="true" /> Descargar APK para Android
          </a>
        )}
        <p className="ventana-nota">
          <ShieldCheck size={16} aria-hidden="true" /> Se abre desde este mismo sitio, con conexión segura (https).
          No hace falta tienda de apps.
        </p>
      </div>
    </dialog>
  );
}

function Descarga() {
  const [pantalla, setPantalla] = useState(0);
  const [modal, setModal] = useState(false);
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
            Es una app web instalable (PWA): tiene todo lo de la app y funciona en <strong>Android</strong> y en
            <strong> iPhone</strong>. Mirá cómo se usa cada pantalla:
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
          <button type="button" className="boton boton-principal boton-grande boton-brillo" onClick={() => setModal(true)}>
            <Download size={22} aria-hidden="true" /> Descargar ReSí!
          </button>
          <p className="descarga-nota">
            <Smartphone size={16} aria-hidden="true" /> Android y iPhone · gratis · sin publicidad
          </p>
        </div>
      </div>
      <ModalDescarga abierto={modal} cerrar={() => setModal(false)} />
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
