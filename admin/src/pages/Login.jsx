import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleAlert, KeyRound, LogIn, User } from 'lucide-react';
import { api, setToken } from '../services/api.js';

export default function Login() {
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [saltando, setSaltando] = useState(false);

  const entrar = async (e) => {
    e.preventDefault();
    setError('');
    setCargando(true);
    try {
      const r = await api('/auth/admin/login', { method: 'POST', body: { username, password } });
      setToken(r.token);
      nav('/');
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
        <button type="button" className={`login-logo ${saltando ? 'saltar' : ''}`} onClick={saltar} aria-label="Lobo marino de Re Sí">
          <img src="/lobo-marino.svg" alt="" />
        </button>
        <div>
          <h1>Re Sí!</h1>
          <p className="muted">Panel de administración</p>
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
      </form>
    </div>
  );
}
