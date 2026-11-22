import { useState } from 'react';
import { api } from '../api.js';
import { accion, useApi } from '../components/useApi.js';
import { Badge, Cabecera, Estado, Modal } from '../components/Ui.jsx';

const vacio = { nombre: '', clase: '', clave: '', descripcion: '', nombresEtapas: ['', '', '', ''], costoDesbloqueo: 500, activo: true };

export default function Avatares() {
  const { data, error, cargando, recargar } = useApi('/admin/avatares');
  const [form, setForm] = useState(null);

  const guardar = (e) => {
    e.preventDefault();
    const body = { ...form, costoDesbloqueo: Number(form.costoDesbloqueo) };
    accion(
      () => (form.id ? api(`/admin/avatares/${form.id}`, { method: 'PUT', body }) : api('/admin/avatares', { method: 'POST', body })),
      () => {
        setForm(null);
        recargar();
      },
    );
  };

  const etapa = (i, v) => {
    const n = [...form.nombresEtapas];
    n[i] = v;
    setForm({ ...form, nombresEtapas: n });
  };

  return (
    <>
      <Cabecera titulo="Avatares ecológicos">
        <button className="btn primary" onClick={() => setForm(vacio)}>+ Nuevo avatar</button>
      </Cabecera>
      <p className="muted">Cada avatar tiene 4 etapas de 2 niveles (8 niveles en total).</p>
      <Estado cargando={cargando && !data} error={error} />
      <div className="cards">
        {data?.map((a) => (
          <div className="card" key={a.id}>
            <h3>{a.nombre} <Badge>{a.clase}</Badge></h3>
            <p className="muted">{a.descripcion}</p>
            <ol>{a.nombresEtapas.map((n, i) => <li key={i}>{n}</li>)}</ol>
            <p>Desbloqueo: <strong>{a.costoDesbloqueo} XP</strong> · clave <code>{a.clave}</code></p>
            {a.activo ? <Badge tipo="ok">Activo</Badge> : <Badge>Inactivo</Badge>}{' '}
            <button className="btn small" onClick={() => setForm(a)}>Editar</button>
          </div>
        ))}
      </div>
      {form && (
        <Modal titulo={form.id ? 'Editar avatar' : 'Nuevo avatar'} onClose={() => setForm(null)}>
          <form className="form" onSubmit={guardar}>
            <div className="row">
              <label>Nombre<input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required /></label>
              <label>Clase<input value={form.clase} placeholder="Verdura, Insecto…" onChange={(e) => setForm({ ...form, clase: e.target.value })} required /></label>
            </div>
            <label>Clave de imágenes en la app<input value={form.clave} onChange={(e) => setForm({ ...form, clave: e.target.value })} required /></label>
            <label>Descripción<input value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} /></label>
            <div className="row">
              {form.nombresEtapas.map((n, i) => (
                <label key={i}>Etapa {i + 1}<input value={n} onChange={(e) => etapa(i, e.target.value)} required /></label>
              ))}
            </div>
            <label>Costo de desbloqueo (XP)<input type="number" min="0" value={form.costoDesbloqueo} onChange={(e) => setForm({ ...form, costoDesbloqueo: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} /> Activo</label>
            <button className="btn primary">Guardar</button>
          </form>
        </Modal>
      )}
    </>
  );
}
