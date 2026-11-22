import { api } from '../api.js';
import { accion, useApi } from '../components/useApi.js';
import { Cabecera, Estado } from '../components/Ui.jsx';

export default function Grupos() {
  const { data, error, cargando, recargar } = useApi('/admin/grupos');
  return (
    <>
      <Cabecera titulo="Grupos (moderación)" />
      <Estado cargando={cargando && !data} error={error} />
      <div className="card">
        <table>
          <thead><tr><th>Nombre</th><th>Escuela</th><th className="num">Miembros</th><th className="num">Mensajes</th><th>Creado</th><th></th></tr></thead>
          <tbody>
            {data?.map((g) => (
              <tr key={g.id}>
                <td>{g.nombre}<div className="muted small">{g.descripcion}</div></td>
                <td>{g.escuela}</td>
                <td className="num">{g.miembros}</td>
                <td className="num">{g.mensajes}</td>
                <td>{new Date(g.creadoEn).toLocaleDateString('es-AR')}</td>
                <td><button className="btn small danger" onClick={() => confirm(`¿Eliminar el grupo ${g.nombre}?`) && accion(() => api(`/admin/grupos/${g.id}`, { method: 'DELETE' }), recargar)}>Eliminar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
