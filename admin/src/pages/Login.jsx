import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CircleAlert, KeyRound, LogIn, ShieldCheck, User } from 'lucide-react';
import { iniciarSesion, verificarSesion } from '../services/api.js';

export default function Login() {
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [saltando, setSaltando] = useState(false);

  // Si ya hay una sesión abierta, directo al panel
  useEffect(() => {
    verificarSesion().then((s) => s && nav('/admin', { replace: true }));
  }, [nav]);

  const entrar = async (e) => {
    e.preventDefault();
    setError('');
    setCargando(true);
    try {
      await iniciarSesion(username.trim(), password);
      setPassword('');
      nav('/admin', { replace: true });
    } catch (err) {
      setError(err.message);
      saltar();
    } finally {
      setCargando(false);
    }
  };

  const saltar = () => {
    setSaltando(true);
    setTimeout(() => setSaltando(false), 700);
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={entrar}>
        <button type="button" className={`login-logo ${saltando ? 'saltar' : ''}`} onClick={saltar} aria-label="Logo de ReSí!">
          <img src="/logo.svg" alt="" />
        </button>
        <div>
          <h1>Re Sí!</h1>
          <p className="muted">Panel de administración · sólo personal autorizado</p>
        </div>
        <label>
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><User size={16} /> Usuario</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required autoComplete="username" />
        </label>
        <label>
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><KeyRound size={16} /> Contraseña</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </label>
        {error && (
          <p className="alerta error" role="alert"><CircleAlert size={18} /> {error}</p>
        )}
        <button className="btn primary" type="submit" disabled={cargando}>
          <LogIn size={18} /> {cargando ? 'Entrando…' : 'Iniciar sesión'}
        </button>
        <p className="login-nota"><ShieldCheck size={16} aria-hidden="true" /> Conexión segura: la sesión se cierra sola a las 8 horas.</p>
        <Link className="login-volver" to="/"><ArrowLeft size={16} aria-hidden="true" /> Volver al inicio</Link>
      </form>
    </div>
  );
}
