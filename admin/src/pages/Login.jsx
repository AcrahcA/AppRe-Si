import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setToken } from '../api.js';

export default function Login() {
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saltando, setSaltando] = useState(false);

  const entrar = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const r = await api('/auth/admin/login', { method: 'POST', body: { username, password } });
      setToken(r.token);
      nav('/');
    } catch (err) {
      setError(err.message);
    }
  };

  const saltar = () => {
    setSaltando(true);
    setTimeout(() => setSaltando(false), 700);
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={entrar}>
        <img
          src="/lobo-marino.svg"
          alt="Lobo marino Re Sí"
          className={`login-logo ${saltando ? 'saltar' : ''}`}
          onClick={saltar}
        />
        <h1>Re Sí!</h1>
        <p className="muted">Panel de administración</p>
        <label>
          Usuario
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required />
        </label>
        <label>
          Contraseña
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" type="submit">Iniciar sesión</button>
      </form>
    </div>
  );
}
