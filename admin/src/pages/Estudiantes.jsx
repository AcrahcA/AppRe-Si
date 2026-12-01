import { Ban, CircleCheck, Flame, Heart, KeyRound, Search, Users, Zap } from 'lucide-react';
import { useState } from 'react';
import { api, TURNOS } from '../services/api.js';
import { accion, useApi } from '../hooks/useApi.js';
import { Badge, Boton, Cabecera, Estado, Vacio } from '../components/Ui.jsx';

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
      <Cabecera titulo="Estudiantes" icono={Users} subtitulo="Alumnos registrados en la app">
        <form className="row" onSubmit={(e) => { e.preventDefault(); setFiltro(buscar); }}>
          <div className="buscar"><Search size={18} /><input placeholder="Buscar por nombre o usuario" aria-label="Buscar estudiante" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div>
          <Boton icono={Search}>Buscar</Boton>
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
                <td className="num"><Badge tipo="warn" icono={Zap}>{e.xpBanco}</Badge></td>
                <td className="num">{e.totalReciclajes}</td>
                <td className="num"><Badge tipo="warn" icono={Flame}>{e.rachaActual}</Badge> <Badge tipo="bad" icono={Heart}>{e.vidasRacha}</Badge></td>
                <td>{e.activo ? <Badge tipo="ok" icono={CircleCheck}>Activo</Badge> : <Badge tipo="bad" icono={Ban}>Suspendido</Badge>}</td>
                <td className="acciones">
                  <Boton small icono={KeyRound} onClick={() => resetear(e)}>Contraseña</Boton>
                  <Boton small variante={e.activo ? 'danger' : ''} icono={e.activo ? Ban : CircleCheck} onClick={() => accion(() => api(`/admin/estudiantes/${e.id}/activo?valor=${!e.activo}`, { method: 'PUT' }), recargar)}>
                    {e.activo ? 'Suspender' : 'Reactivar'}
                  </Boton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.length === 0 && <Vacio icono={Users} texto="No se encontraron estudiantes." />}
      </div>
    </>
  );
}
