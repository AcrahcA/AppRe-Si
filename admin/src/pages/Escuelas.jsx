import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { accion, useApi } from '../components/useApi.js';
import { Badge, Cabecera, Estado, Modal } from '../components/Ui.jsx';

export default function Escuelas() {
  const { data, error, cargando, recargar } = useApi('/admin/escuelas');
  const [form, setForm] = useState(null);

  const guardar = (e) => {
    e.preventDefault();
    accion(
      () =>
        form.id
          ? api(`/admin/escuelas/${form.id}`, { method: 'PUT', body: form })
          : api('/admin/escuelas', { method: 'POST', body: form }),
      () => {
        setForm(null);
        recargar();
      },
    );
  };

  const borrar = (id) =>
    confirm('¿Borrar la escuela?') && accion(() => api(`/admin/escuelas/${id}`, { method: 'DELETE' }), recargar);

  return (
    <>
      <Cabecera titulo="Escuelas">
        <button className="btn primary" onClick={() => setForm({ nombre: '', direccion: '', activa: true })}>
          + Nueva escuela
        </button>
      </Cabecera>
      <Estado cargando={cargando && !data} error={error} />
      <div className="card">
        <table>
          <thead>
            <tr><th>Nombre</th><th>Dirección</th><th className="num">Cursos</th><th className="num">Recreos</th><th className="num">Tachos</th><th>Estado</th><th></th></tr>
          </thead>
          <tbody>
            {data?.map((e) => (
              <tr key={e.id}>
                <td><Link to={`/escuelas/${e.id}`}>{e.nombre}</Link></td>
                <td>{e.direccion}</td>
                <td className="num">{e.cursos}</td>
                <td className="num">{e.recreos}</td>
                <td className="num">{e.tachos}</td>
                <td>{e.activa ? <Badge tipo="ok">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                <td className="acciones">
                  <button className="btn small" onClick={() => setForm(e)}>Editar</button>
                  <button className="btn small danger" onClick={() => borrar(e.id)}>Borrar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {form && (
        <Modal titulo={form.id ? 'Editar escuela' : 'Nueva escuela'} onClose={() => setForm(null)}>
          <form onSubmit={guardar} className="form">
            <label>Nombre<input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required /></label>
            <label>Dirección<input value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} /></label>
            <label className="check">
              <input type="checkbox" checked={form.activa} onChange={(e) => setForm({ ...form, activa: e.target.checked })} /> Activa
            </label>
            <button className="btn primary">Guardar</button>
          </form>
        </Modal>
      )}
    </>
  );
}
