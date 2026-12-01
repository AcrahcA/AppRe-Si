import { Navigate, Route, Routes } from 'react-router-dom';
import { getToken } from './services/api.js';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Escuelas from './pages/Escuelas.jsx';
import EscuelaDetalle from './pages/EscuelaDetalle.jsx';
import Tachos from './pages/Tachos.jsx';
import Estudiantes from './pages/Estudiantes.jsx';
import Entregas from './pages/Entregas.jsx';
import Avatares from './pages/Avatares.jsx';
import Grupos from './pages/Grupos.jsx';

function Privada({ children }) {
  return getToken() ? <Layout>{children}</Layout> : <Navigate to="/login" replace />;
}

const RUTAS = [
  ['/', Dashboard],
  ['/escuelas', Escuelas],
  ['/escuelas/:id', EscuelaDetalle],
  ['/tachos', Tachos],
  ['/estudiantes', Estudiantes],
  ['/entregas', Entregas],
  ['/avatares', Avatares],
  ['/grupos', Grupos],
];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {RUTAS.map(([path, Pagina]) => (
        <Route key={path} path={path} element={<Privada><Pagina /></Privada>} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
