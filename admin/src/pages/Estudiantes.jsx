import { useState } from 'react';
import { api, TURNOS } from '../api.js';
import { accion, useApi } from '../components/useApi.js';
import { Badge, Cabecera, Estado } from '../components/Ui.jsx';

export default function Estudiantes() {
  const [buscar, setBuscar] = useState('');
  const [filtro, setFiltro] = useState('');
  const { data, error, cargando, recargar } = useApi(`/admin/estudiantes?buscar=${encodeURIComponent(filtro)}`);

  const resetear = (e) => {
    const nueva = prompt(`Nueva contraseña para ${e.username} (mínimo 6 caracteres):`);
    if (nueva) accion(() => api(`/admin/estudiantes/${e.id}/password`, { method: 'PUT', body: { nuevaPassword: nueva } }), () => alert('Contraseña actualizada'));
  };

  return (
    <>
      <Cabecera titulo="Estudiantes">
        <form className="row" onSubmit={(e) => { e.preventDefault(); setFiltro(buscar); }}>
          <input placeholder="Buscar por nombre o usuario" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          <button className="btn">Buscar</button>
        </form>
      </Cabecera>
      <Estado cargando={cargando && !data} error={error} />
      <div className="card">
        <table>
          <thead><tr><th>Nombre</th><th>Usuario</th><th>Escuela</th><th>Curso</th><th>Turno</th><th className="num">XP</th><th className="num">Reciclajes</th><th className="num">Racha</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {data?.map((e) => (
              <tr key={e.id}>
                <td>{e.nombreCompleto}</td>
                <td>@{e.username}</td>
                <td>{e.escuela}</td>
                <td>{e.curso}</td>
                <td>{TURNOS[e.turno]}</td>
                <td className="num">{e.xpBanco}</td>
                <td className="num">{e.totalReciclajes}</td>
                <td className="num">{e.rachaActual} 🔥 / {e.vidasRacha} ❤️</td>
                <td>{e.activo ? <Badge tipo="ok">Activo</Badge> : <Badge tipo="bad">Suspendido</Badge>}</td>
                <td className="acciones">
                  <button className="btn small" onClick={() => resetear(e)}>Contraseña</button>
                  <button className="btn small" onClick={() => accion(() => api(`/admin/estudiantes/${e.id}/activo?valor=${!e.activo}`, { method: 'PUT' }), recargar)}>
                    {e.activo ? 'Suspender' : 'Reactivar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
