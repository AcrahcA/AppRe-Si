import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { getToken, setToken } from './api.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Escuelas from './pages/Escuelas.jsx';
import EscuelaDetalle from './pages/EscuelaDetalle.jsx';
import Tachos from './pages/Tachos.jsx';
import Estudiantes from './pages/Estudiantes.jsx';
import Entregas from './pages/Entregas.jsx';
import Avatares from './pages/Avatares.jsx';
import Grupos from './pages/Grupos.jsx';

function Layout({ children }) {
  const nav = useNavigate();
  const salir = () => {
    setToken(null);
    nav('/login');
  };
  const links = [
    ['/', 'Inicio'],
    ['/escuelas', 'Escuelas y recreos'],
    ['/tachos', 'Tachos'],
    ['/estudiantes', 'Estudiantes'],
    ['/entregas', 'Entregas'],
    ['/avatares', 'Avatares'],
    ['/grupos', 'Grupos'],
  ];
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <img src="/lobo-marino.svg" alt="" className="brand-logo" />
          <div>
            <strong>Re Sí!</strong>
            <small>Administración</small>
          </div>
        </div>
        <nav>
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>
              {label}
            </NavLink>
          ))}
        </nav>
        <button className="btn ghost" onClick={salir}>
          Cerrar sesión
        </button>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}

function Privada({ children }) {
  return getToken() ? <Layout>{children}</Layout> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Privada><Dashboard /></Privada>} />
      <Route path="/escuelas" element={<Privada><Escuelas /></Privada>} />
      <Route path="/escuelas/:id" element={<Privada><EscuelaDetalle /></Privada>} />
      <Route path="/tachos" element={<Privada><Tachos /></Privada>} />
      <Route path="/estudiantes" element={<Privada><Estudiantes /></Privada>} />
      <Route path="/entregas" element={<Privada><Entregas /></Privada>} />
      <Route path="/avatares" element={<Privada><Avatares /></Privada>} />
      <Route path="/grupos" element={<Privada><Grupos /></Privada>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
