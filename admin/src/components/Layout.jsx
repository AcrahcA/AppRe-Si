import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Boxes, ClipboardList, LayoutDashboard, LogOut, Menu, PawPrint, School, Trash2, Users, UsersRound, X,
} from 'lucide-react';
import { cerrarSesion } from '../services/api.js';

/** Secciones del panel: ruta, texto e ícono (cada pestaña tiene su ícono). */
export const SECCIONES = [
  { to: '/admin', label: 'Resumen', icono: LayoutDashboard },
  { to: '/admin/escuelas', label: 'Escuelas y recreos', icono: School },
  { to: '/admin/tachos', label: 'Tachos', icono: Trash2 },
  { to: '/admin/estudiantes', label: 'Estudiantes', icono: Users },
  { to: '/admin/entregas', label: 'Entregas', icono: ClipboardList },
  { to: '/admin/avatares', label: 'Avatares', icono: PawPrint },
  { to: '/admin/grupos', label: 'Grupos', icono: UsersRound },
];

export default function Layout({ children }) {
  const nav = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const salir = async () => {
    await cerrarSesion().catch(() => {});
    nav('/admin/login', { replace: true });
  };

  return (
    <div className="layout">
      <aside className={`sidebar ${abierto ? 'abierto' : ''}`}>
        <div className="brand">
          <Link to="/" aria-label="Ir a la página de inicio"><img src="/logo.svg" alt="ReSí!" className="brand-logo" /></Link>
          <div>
            <strong>Re Sí!</strong>
            <small>Administración</small>
          </div>
          <button className="btn icono solo-movil" onClick={() => setAbierto(!abierto)} aria-label="Abrir menú">
            {abierto ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        <nav aria-label="Secciones">
          {SECCIONES.map(({ to, label, icono: Icono }) => (
            <NavLink key={to} to={to} end={to === '/admin'} onClick={() => setAbierto(false)}>
              <Icono size={20} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-pie">
          <Boxes size={16} aria-hidden="true" />
          <span>Separá, escaneá, evolucioná</span>
        </div>
        <button className="btn ghost salir" onClick={salir}>
          <LogOut size={18} /> Cerrar sesión
        </button>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
