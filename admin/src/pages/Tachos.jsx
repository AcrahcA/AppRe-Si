import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../api.js';
import { accion, useApi } from '../components/useApi.js';
import { Badge, Cabecera, Estado, Modal } from '../components/Ui.jsx';

/** Muestra el QR imprimible para pegar en el tacho físico. */
export function TachoQr({ tacho, onClose }) {
  return (
    <Modal titulo={`QR · ${tacho.ubicacion}`} onClose={onClose}>
      <div className="qr-print">
        <img src="/lobo-marino.svg" alt="" width="60" />
        <h2>Re Sí! · Tacho de reciclaje</h2>
        <QRCodeSVG value={tacho.qrCodigo} size={240} level="M" />
        <p><strong>{tacho.ubicacion}</strong></p>
        <code>{tacho.qrCodigo}</code>
        <p className="muted">Token NFC para grabar en el sticker: <code>{tacho.nfcToken}</code></p>
      </div>
      <button className="btn primary no-print" onClick={() => window.print()}>Imprimir</button>
    </Modal>
  );
}

export default function Tachos() {
  const { data, error, cargando, recargar } = useApi('/admin/tachos');
  const [qr, setQr] = useState(null);

  const regenerar = (t) =>
    confirm('Se invalidarán el QR y el sticker NFC actuales. ¿Continuar?') &&
    accion(() => api(`/admin/tachos/${t.id}/regenerar`, { method: 'POST' }), recargar);

  const baja = (t) =>
    confirm('¿Dar de baja el tacho?') && accion(() => api(`/admin/tachos/${t.id}`, { method: 'DELETE' }), recargar);

  return (
    <>
      <Cabecera titulo="Tachos inteligentes" />
      <p className="muted">Para crear tachos entrá a la escuela correspondiente.</p>
      <Estado cargando={cargando && !data} error={error} />
      <div className="card">
        <table>
          <thead><tr><th>Escuela</th><th>Ubicación</th><th>Token NFC</th><th>QR</th><th className="num">Canjes</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {data?.map((t) => (
              <tr key={t.id}>
                <td>{t.escuela}</td>
                <td>{t.ubicacion}</td>
                <td><code>{t.nfcToken}</code></td>
                <td><code>{t.qrCodigo}</code></td>
                <td className="num">{t.canjes}</td>
                <td>{t.activo ? <Badge tipo="ok">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                <td className="acciones">
                  <button className="btn small" onClick={() => setQr(t)}>QR</button>
                  <button className="btn small" onClick={() => regenerar(t)}>Regenerar</button>
                  <button className="btn small danger" onClick={() => baja(t)}>Baja</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {qr && <TachoQr tacho={qr} onClose={() => setQr(null)} />}
    </>
  );
}
