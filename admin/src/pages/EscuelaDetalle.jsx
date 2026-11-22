import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, DIAS, TURNOS } from '../api.js';
import { accion, useApi } from '../components/useApi.js';
import { Badge, Cabecera, Estado, Modal } from '../components/Ui.jsx';
import { TachoQr } from './Tachos.jsx';

const hhmm = (t) => t?.slice(0, 5);
const recreoVacio = { nombre: '', turno: 'Manana', modalidad: 'Normal', horaInicio: '09:00', horaFin: '09:15', diasSemana: [1, 2, 3, 4, 5], activo: true };

export default function EscuelaDetalle() {
  const { id } = useParams();
  const { data, error, cargando, recargar } = useApi(`/admin/escuelas/${id}`);
  const [curso, setCurso] = useState('');
  const [recreo, setRecreo] = useState(null);
  const [tacho, setTacho] = useState(null);
  const [qr, setQr] = useState(null);

  const agregarCurso = (e) => {
    e.preventDefault();
    accion(() => api(`/admin/escuelas/${id}/cursos`, { method: 'POST', body: { nombre: curso } }), () => {
      setCurso('');
      recargar();
    });
  };

  const guardarRecreo = (e) => {
    e.preventDefault();
    const body = { ...recreo, horaInicio: `${hhmm(recreo.horaInicio)}:00`, horaFin: `${hhmm(recreo.horaFin)}:00` };
    accion(
      () => (recreo.id ? api(`/admin/recreos/${recreo.id}`, { method: 'PUT', body }) : api(`/admin/escuelas/${id}/recreos`, { method: 'POST', body })),
      () => {
        setRecreo(null);
        recargar();
      },
    );
  };

  const guardarTacho = (e) => {
    e.preventDefault();
    const body = { ...tacho, escuelaId: Number(id) };
    accion(
      () => (tacho.id ? api(`/admin/tachos/${tacho.id}`, { method: 'PUT', body }) : api('/admin/tachos', { method: 'POST', body })),
      () => {
        setTacho(null);
        recargar();
      },
    );
  };

  const toggleDia = (d) =>
    setRecreo({ ...recreo, diasSemana: recreo.diasSemana.includes(d) ? recreo.diasSemana.filter((x) => x !== d) : [...recreo.diasSemana, d].sort() });

  if (!data) return <Estado cargando={cargando} error={error} />;

  return (
    <>
      <Cabecera titulo={data.nombre} />
      <p className="muted">{data.direccion}</p>

      <div className="card">
        <h3>Cursos habilitados</h3>
        <div className="chips">
          {data.cursos.map((c) => (
            <span className="chip" key={c.id}>
              {c.nombre}
              <button onClick={() => confirm(`¿Borrar ${c.nombre}?`) && accion(() => api(`/admin/cursos/${c.id}`, { method: 'DELETE' }), recargar)}>✕</button>
            </span>
          ))}
        </div>
        <form className="row" onSubmit={agregarCurso}>
          <input placeholder='Ej: 5° 1°' value={curso} onChange={(e) => setCurso(e.target.value)} required />
          <button className="btn">Agregar curso</button>
        </form>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Ventanas de recreo</h3>
          <button className="btn primary small" onClick={() => setRecreo(recreoVacio)}>+ Recreo</button>
        </div>
        <table>
          <thead><tr><th>Nombre</th><th>Turno</th><th>Modalidad</th><th>Horario</th><th>Días</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {data.recreos.map((r) => (
              <tr key={r.id}>
                <td>{r.nombre}</td>
                <td>{TURNOS[r.turno]}</td>
                <td>{r.modalidad === 'Taller' ? 'Taller' : 'Normal'}</td>
                <td>{hhmm(r.horaInicio)} – {hhmm(r.horaFin)}</td>
                <td>{r.diasSemana.map((d) => DIAS[d]).join(', ')}</td>
                <td>{r.activo ? <Badge tipo="ok">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                <td className="acciones">
                  <button className="btn small" onClick={() => setRecreo(r)}>Editar</button>
                  <button className="btn small danger" onClick={() => confirm('¿Borrar recreo?') && accion(() => api(`/admin/recreos/${r.id}`, { method: 'DELETE' }), recargar)}>Borrar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Tachos</h3>
          <button className="btn primary small" onClick={() => setTacho({ ubicacion: '', nfcToken: '', qrCodigo: '', activo: true })}>+ Tacho</button>
        </div>
        <table>
          <thead><tr><th>Ubicación</th><th>Token NFC</th><th>Código QR</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {data.tachos.map((t) => (
              <tr key={t.id}>
                <td>{t.ubicacion}</td>
                <td><code>{t.nfcToken}</code></td>
                <td><code>{t.qrCodigo}</code></td>
                <td>{t.activo ? <Badge tipo="ok">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                <td className="acciones">
                  <button className="btn small" onClick={() => setQr(t)}>Ver QR</button>
                  <button className="btn small" onClick={() => setTacho(t)}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {recreo && (
        <Modal titulo={recreo.id ? 'Editar recreo' : 'Nuevo recreo'} onClose={() => setRecreo(null)}>
          <form className="form" onSubmit={guardarRecreo}>
            <label>Nombre<input value={recreo.nombre} onChange={(e) => setRecreo({ ...recreo, nombre: e.target.value })} required /></label>
            <div className="row">
              <label>Turno
                <select value={recreo.turno} onChange={(e) => setRecreo({ ...recreo, turno: e.target.value })}>
                  <option value="Manana">Mañana</option><option value="Tarde">Tarde</option>
                </select>
              </label>
              <label>Modalidad
                <select value={recreo.modalidad} onChange={(e) => setRecreo({ ...recreo, modalidad: e.target.value })}>
                  <option value="Normal">Normal</option><option value="Taller">Taller</option>
                </select>
              </label>
            </div>
            <div className="row">
              <label>Inicio<input type="time" value={hhmm(recreo.horaInicio)} onChange={(e) => setRecreo({ ...recreo, horaInicio: e.target.value })} required /></label>
              <label>Fin<input type="time" value={hhmm(recreo.horaFin)} onChange={(e) => setRecreo({ ...recreo, horaFin: e.target.value })} required /></label>
            </div>
            <div className="chips">
              {DIAS.map((d, i) => (
                <button type="button" key={d} className={`chip ${recreo.diasSemana.includes(i) ? 'on' : ''}`} onClick={() => toggleDia(i)}>{d}</button>
              ))}
            </div>
            <label className="check"><input type="checkbox" checked={recreo.activo} onChange={(e) => setRecreo({ ...recreo, activo: e.target.checked })} /> Activo</label>
            <button className="btn primary">Guardar</button>
          </form>
        </Modal>
      )}

      {tacho && (
        <Modal titulo={tacho.id ? 'Editar tacho' : 'Nuevo tacho'} onClose={() => setTacho(null)}>
          <form className="form" onSubmit={guardarTacho}>
            <label>Ubicación<input value={tacho.ubicacion} onChange={(e) => setTacho({ ...tacho, ubicacion: e.target.value })} required /></label>
            <label>Token NFC (vacío = generar automáticamente)<input value={tacho.nfcToken} onChange={(e) => setTacho({ ...tacho, nfcToken: e.target.value })} /></label>
            <label>Código QR (vacío = generar automáticamente)<input value={tacho.qrCodigo} onChange={(e) => setTacho({ ...tacho, qrCodigo: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={tacho.activo} onChange={(e) => setTacho({ ...tacho, activo: e.target.checked })} /> Activo</label>
            <button className="btn primary">Guardar</button>
          </form>
        </Modal>
      )}

      {qr && <TachoQr tacho={qr} onClose={() => setQr(null)} />}
    </>
  );
}
