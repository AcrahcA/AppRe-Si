import { ClipboardList, LayoutDashboard, Medal, Recycle, School, Trash2, Users, UsersRound } from 'lucide-react';
import { ESTADOS } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { Cabecera, Estado, Stat, Vacio } from '../components/Ui.jsx';

const COLOR_ESTADO = { Canjeado: '#15803d', Pendiente: '#f59e0b', Rechazado: '#dc2626', EnAnalisis: '#0e7490' };

/** Lista de barras horizontales animadas (distribución simple sin librerías). */
function Barras({ filas, color }) {
  const max = Math.max(1, ...filas.map((f) => f.valor));
  if (!filas.length) return <Vacio icono={Recycle} texto="Todavía no hay datos" />;
  return filas.map((f) => (
    <div className="barra-fila" key={f.etiqueta}>
      <span>{f.etiqueta}</span>
      <div className="barra" role="img" aria-label={`${f.etiqueta}: ${f.valor}`}>
        <span style={{ width: `${(f.valor / max) * 100}%`, background: f.color ?? color }} />
      </div>
      <strong className="num">{f.valor}</strong>
    </div>
  ));
}

export default function Dashboard() {
  const { data, error, cargando } = useApi('/admin/estadisticas');
  return (
    <>
      <Cabecera titulo="Resumen general" icono={LayoutDashboard} subtitulo="Cómo viene el reciclaje en todas las escuelas" />
      <Estado cargando={cargando && !data} error={error} />
      {data && (
        <>
          <div className="cards">
            <Stat icono={School} valor={data.escuelas} texto="Escuelas" color="verde" />
            <Stat icono={Users} valor={data.estudiantes} texto="Estudiantes" color="azul" />
            <Stat icono={Trash2} valor={data.tachos} texto="Tachos" color="ambar" />
            <Stat icono={UsersRound} valor={data.grupos} texto="Grupos" color="violeta" />
          </div>
          <div className="grid2">
            <div className="card">
              <h3><ClipboardList size={20} color="#0e7490" /> Entregas por estado</h3>
              <Barras filas={data.entregasPorEstado.map((e) => ({
                etiqueta: ESTADOS[e.estado], valor: e.cantidad, color: COLOR_ESTADO[e.estado],
              }))} />
            </div>
            <div className="card">
              <h3><Recycle size={20} color="#15803d" /> Reciclajes por material</h3>
              <Barras filas={data.reciclajesPorMaterial.map((m) => ({ etiqueta: m.material, valor: m.cantidad }))} />
            </div>
          </div>
          <div className="card">
            <h3><Medal size={20} color="#b45309" /> Ranking de escuelas</h3>
            <table>
              <thead><tr><th>#</th><th>Escuela</th><th className="num">Estudiantes</th><th className="num">Reciclajes</th></tr></thead>
              <tbody>
                {data.rankingEscuelas.map((e, i) => (
                  <tr key={e.id}>
                    <td><span className={`badge ${i === 0 ? 'warn' : 'info'}`}>{i + 1}</span></td>
                    <td><strong>{e.nombre}</strong></td>
                    <td className="num">{e.estudiantes}</td>
                    <td className="num">{e.reciclajes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
