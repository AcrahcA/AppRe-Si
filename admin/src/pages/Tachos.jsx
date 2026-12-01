import { Ban, CircleCheck, CirclePause, Info, Printer, QrCode, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../services/api.js';
import { accion, useApi } from '../hooks/useApi.js';
import { Badge, Boton, Cabecera, Estado, Modal, Vacio } from '../components/Ui.jsx';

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
      <Boton variante="primary" icono={Printer} className="btn primary no-print" onClick={() => window.print()}>Imprimir</Boton>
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
      <Cabecera titulo="Tachos inteligentes" icono={Trash2} subtitulo="Validación presencial por NFC o código QR" />
      <p className="muted" style={{ marginBottom: 12 }}><Info size={16} style={{ verticalAlign: -3 }} /> Para crear tachos entrá a la escuela correspondiente.</p>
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
                <td>{t.activo ? <Badge tipo="ok" icono={CircleCheck}>Activo</Badge> : <Badge icono={CirclePause}>Inactivo</Badge>}</td>
                <td className="acciones">
                  <Boton small icono={QrCode} onClick={() => setQr(t)}>QR</Boton>
                  <Boton small icono={RefreshCw} onClick={() => regenerar(t)}>Regenerar</Boton>
                  <Boton small variante="danger" icono={Ban} onClick={() => baja(t)}>Baja</Boton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.length === 0 && <Vacio icono={Trash2} texto="No hay tachos todavía." />}
      </div>
      {qr && <TachoQr tacho={qr} onClose={() => setQr(null)} />}
    </>
  );
}
