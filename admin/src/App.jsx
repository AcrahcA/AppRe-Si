import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { RUTA_LOGIN, verificarSesion } from './services/api.js';
import Inicio from './pages/Inicio.jsx';

// El panel se descarga recién cuando alguien entra a /admin (la página de inicio queda liviana)
const Layout = lazy(() => import('./components/Layout.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Escuelas = lazy(() => import('./pages/Escuelas.jsx'));
const EscuelaDetalle = lazy(() => import('./pages/EscuelaDetalle.jsx'));
const Tachos = lazy(() => import('./pages/Tachos.jsx'));
const Estudiantes = lazy(() => import('./pages/Estudiantes.jsx'));
const Entregas = lazy(() => import('./pages/Entregas.jsx'));
const Avatares = lazy(() => import('./pages/Avatares.jsx'));
const Grupos = lazy(() => import('./pages/Grupos.jsx'));

function Cargando() {
  return <div className="cargando-panel" role="status">Cargando…</div>;
}

/** Sólo deja pasar si la API confirma que hay una sesión de admin válida (cookie HttpOnly). */
function Privada({ children }) {
  const [estado, setEstado] = useState('verificando');
  const { pathname } = useLocation();
  useEffect(() => {
    let vivo = true;
    verificarSesion().then((s) => vivo && setEstado(s ? 'ok' : 'no'));
    return () => {
      vivo = false;
    };
  }, [pathname]);
  if (estado === 'verificando') return <Cargando />;
  if (estado === 'no') return <Navigate to={RUTA_LOGIN} replace />;
  return <Layout>{children}</Layout>;
}

const RUTAS = [
  ['', Dashboard],
  ['escuelas', Escuelas],
  ['escuelas/:id', EscuelaDetalle],
  ['tachos', Tachos],
  ['estudiantes', Estudiantes],
  ['entregas', Entregas],
  ['avatares', Avatares],
  ['grupos', Grupos],
];

export default function App() {
  return (
    <Suspense fallback={<Cargando />}>
      <Routes>
        <Route path="/" element={<Inicio />} />
        <Route path="/login" element={<Navigate to={RUTA_LOGIN} replace />} />
        <Route path={RUTA_LOGIN} element={<Login />} />
        {RUTAS.map(([path, Pagina]) => (
          <Route key={path} path={`/admin/${path}`} element={<Privada><Pagina /></Privada>} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
