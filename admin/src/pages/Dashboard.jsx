import { ESTADOS } from '../api.js';
import { useApi } from '../components/useApi.js';
import { Cabecera, Estado } from '../components/Ui.jsx';

export default function Dashboard() {
  const { data, error, cargando } = useApi('/admin/estadisticas');
  return (
    <>
      <Cabecera titulo="Resumen general" />
      <Estado cargando={cargando && !data} error={error} />
      {data && (
        <>
          <div className="cards">
            <div className="card stat"><span>{data.escuelas}</span>Escuelas</div>
            <div className="card stat"><span>{data.estudiantes}</span>Estudiantes</div>
            <div className="card stat"><span>{data.tachos}</span>Tachos</div>
            <div className="card stat"><span>{data.grupos}</span>Grupos</div>
          </div>
          <div className="grid2">
            <div className="card">
              <h3>Entregas por estado</h3>
              <table>
                <tbody>
                  {data.entregasPorEstado.map((e) => (
                    <tr key={e.estado}><td>{ESTADOS[e.estado]}</td><td className="num">{e.cantidad}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h3>Reciclajes por material</h3>
              <table>
                <tbody>
                  {data.reciclajesPorMaterial.map((m) => (
                    <tr key={m.material}><td>{m.material}</td><td className="num">{m.cantidad}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <h3>Ranking de escuelas</h3>
            <table>
              <thead><tr><th>Escuela</th><th className="num">Estudiantes</th><th className="num">Reciclajes</th></tr></thead>
              <tbody>
                {data.rankingEscuelas.map((e) => (
                  <tr key={e.id}><td>{e.nombre}</td><td className="num">{e.estudiantes}</td><td className="num">{e.reciclajes}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
