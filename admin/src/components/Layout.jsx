import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Boxes, ClipboardList, LayoutDashboard, LogOut, Menu, PawPrint, School, Trash2, Users, UsersRound, X,
} from 'lucide-react';
import { setToken } from '../services/api.js';

/** Secciones del panel: ruta, texto e ícono (cada pestaña tiene su ícono). */
export const SECCIONES = [
  { to: '/', label: 'Resumen', icono: LayoutDashboard },
  { to: '/escuelas', label: 'Escuelas y recreos', icono: School },
  { to: '/tachos', label: 'Tachos', icono: Trash2 },
  { to: '/estudiantes', label: 'Estudiantes', icono: Users },
  { to: '/entregas', label: 'Entregas', icono: ClipboardList },
  { to: '/avatares', label: 'Avatares', icono: PawPrint },
  { to: '/grupos', label: 'Grupos', icono: UsersRound },
];

export default function Layout({ children }) {
  const nav = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const salir = () => {
    setToken(null);
    nav('/login');
  };

  return (
    <div className="layout">
      <aside className={`sidebar ${abierto ? 'abierto' : ''}`}>
        <div className="brand">
          <img src="/lobo-marino.svg" alt="" className="brand-logo" />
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
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setAbierto(false)}>
              <Icono size={20} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-pie">
          <Boxes size={16} aria-hidden="true" />
          <span>Separá, reciclá, evolucioná</span>
        </div>
        <button className="btn ghost salir" onClick={salir}>
          <LogOut size={18} /> Cerrar sesión
        </button>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
