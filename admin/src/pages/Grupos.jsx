import { MessageCircle, Trash2, Users, UsersRound } from 'lucide-react';
import { api } from '../services/api.js';
import { accion, useApi } from '../hooks/useApi.js';
import { Badge, Boton, Cabecera, Estado, Vacio } from '../components/Ui.jsx';

export default function Grupos() {
  const { data, error, cargando, recargar } = useApi('/admin/grupos');
  return (
    <>
      <Cabecera titulo="Grupos" icono={UsersRound} subtitulo="Moderación de los grupos creados por los alumnos" />
      <Estado cargando={cargando && !data} error={error} />
      <div className="card">
        <table>
          <thead><tr><th>Nombre</th><th>Escuela</th><th className="num">Miembros</th><th className="num">Mensajes</th><th>Creado</th><th></th></tr></thead>
          <tbody>
            {data?.map((g) => (
              <tr key={g.id}>
                <td>{g.nombre}<div className="muted small">{g.descripcion}</div></td>
                <td>{g.escuela}</td>
                <td className="num"><Badge tipo="info" icono={Users}>{g.miembros}</Badge></td>
                <td className="num"><Badge icono={MessageCircle}>{g.mensajes}</Badge></td>
                <td>{new Date(g.creadoEn).toLocaleDateString('es-AR')}</td>
                <td><Boton small variante="danger" icono={Trash2} onClick={() => confirm(`¿Eliminar el grupo ${g.nombre}?`) && accion(() => api(`/admin/grupos/${g.id}`, { method: 'DELETE' }), recargar)}>Eliminar</Boton></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.length === 0 && <Vacio icono={UsersRound} texto="Los alumnos todavía no crearon grupos." />}
      </div>
    </>
  );
}
