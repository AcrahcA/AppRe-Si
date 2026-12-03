import { CircleCheck, CirclePause, Pencil, Plus, Save, School, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { accion, useApi } from '../hooks/useApi.js';
import { Badge, Boton, Cabecera, Estado, Modal, Vacio } from '../components/Ui.jsx';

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
      <Cabecera titulo="Escuelas" icono={School} subtitulo="Instituciones adheridas, sus cursos, recreos y tachos">
        <Boton variante="primary" icono={Plus} onClick={() => setForm({ nombre: '', direccion: '', activa: true })}>
          Nueva escuela
        </Boton>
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
                <td><Link to={`/admin/escuelas/${e.id}`}>{e.nombre}</Link></td>
                <td>{e.direccion}</td>
                <td className="num">{e.cursos}</td>
                <td className="num">{e.recreos}</td>
                <td className="num">{e.tachos}</td>
                <td>{e.activa ? <Badge tipo="ok" icono={CircleCheck}>Activa</Badge> : <Badge icono={CirclePause}>Inactiva</Badge>}</td>
                <td className="acciones">
                  <Boton small icono={Pencil} onClick={() => setForm(e)}>Editar</Boton>
                  <Boton small variante="danger" icono={Trash2} onClick={() => borrar(e.id)}>Borrar</Boton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.length === 0 && <Vacio icono={School} texto="Todavía no hay escuelas. Creá la primera." />}
      </div>
      {form && (
        <Modal titulo={form.id ? 'Editar escuela' : 'Nueva escuela'} onClose={() => setForm(null)}>
          <form onSubmit={guardar} className="form">
            <label>Nombre<input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required /></label>
            <label>Dirección<input value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} /></label>
            <label className="check">
              <input type="checkbox" checked={form.activa} onChange={(e) => setForm({ ...form, activa: e.target.checked })} /> Activa
            </label>
            <Boton variante="primary" icono={Save}>Guardar</Boton>
          </form>
        </Modal>
      )}
    </>
  );
}
