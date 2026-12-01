import { CircleCheck, CirclePause, PawPrint, Pencil, Plus, Save, Sprout, Zap } from 'lucide-react';
import { useState } from 'react';
import { api } from '../services/api.js';
import { accion, useApi } from '../hooks/useApi.js';
import { Badge, Boton, Cabecera, Estado, Modal } from '../components/Ui.jsx';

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
      <Cabecera titulo="Avatares ecológicos" icono={PawPrint} subtitulo="4 etapas de 2 niveles: 8 niveles en total">
        <Boton variante="primary" icono={Plus} onClick={() => setForm(vacio)}>Nuevo avatar</Boton>
      </Cabecera>
      
      <Estado cargando={cargando && !data} error={error} />
      <div className="cards">
        {data?.map((a) => (
          <div className="card hover avatar-card" key={a.id}>
            <h3><Sprout size={20} color="#15803d" /> {a.nombre} <Badge tipo="info">{a.clase}</Badge></h3>
            <p className="muted">{a.descripcion}</p>
            <ol>{a.nombresEtapas.map((n, i) => <li key={i}>{n}</li>)}</ol>
            <p>Desbloqueo: <Badge tipo="warn" icono={Zap}>{a.costoDesbloqueo} XP</Badge> · clave <code>{a.clave}</code></p>
            {a.activo ? <Badge tipo="ok" icono={CircleCheck}>Activo</Badge> : <Badge icono={CirclePause}>Inactivo</Badge>}{' '}
            <Boton small icono={Pencil} onClick={() => setForm(a)}>Editar</Boton>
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
            <Boton variante="primary" icono={Save}>Guardar</Boton>
          </form>
        </Modal>
      )}
    </>
  );
}
