import { useState } from 'react';
import { ESTADOS, fotoUrl } from '../api.js';
import { useApi } from '../components/useApi.js';
import { Badge, Cabecera, Estado } from '../components/Ui.jsx';

const tipo = { Canjeado: 'ok', Rechazado: 'bad', Pendiente: 'warn', EnAnalisis: 'neutral' };

export default function Entregas() {
  const [estado, setEstado] = useState('');
  const [pagina, setPagina] = useState(1);
  const { data, error, cargando } = useApi(`/admin/entregas?pagina=${pagina}${estado ? `&estado=${estado}` : ''}`);
  const paginas = data ? Math.max(1, Math.ceil(data.total / 50)) : 1;

  return (
    <>
      <Cabecera titulo="Entregas de reciclaje (auditoría)">
        <select value={estado} onChange={(e) => { setEstado(e.target.value); setPagina(1); }}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Cabecera>
      <Estado cargando={cargando && !data} error={error} />
      <div className="card">
        <table>
          <thead><tr><th>Foto</th><th>Fecha</th><th>Estudiante</th><th>Material</th><th>Estado</th><th>Tacho</th><th>Método</th><th className="num">XP</th></tr></thead>
          <tbody>
            {data?.items.map((e) => (
              <tr key={e.id}>
                <td>{e.fotoPath ? <a href={fotoUrl(e.fotoPath)} target="_blank" rel="noreferrer"><img className="thumb" src={fotoUrl(e.fotoPath)} alt="" /></a> : '—'}</td>
                <td>{new Date(e.fechaHora).toLocaleString('es-AR')}</td>
                <td>{e.estudiante} <small className="muted">@{e.usuario}</small></td>
                <td>{e.materialDetectado ?? '—'}{e.confianzaIA != null && <small className="muted"> ({Math.round(e.confianzaIA * 100)}%)</small>}</td>
                <td><Badge tipo={tipo[e.estado]}>{ESTADOS[e.estado]}</Badge>{e.motivoRechazo && <div className="muted small">{e.motivoRechazo}</div>}</td>
                <td>{e.tacho ?? '—'}</td>
                <td>{e.metodoValidacion ?? '—'}</td>
                <td className="num">{e.xpOtorgada}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row pager">
          <button className="btn small" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span>Página {pagina} de {paginas} · {data?.total ?? 0} entregas</span>
          <button className="btn small" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
        </div>
      </div>
    </>
  );
}
