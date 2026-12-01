import { CircleAlert, LoaderCircle, X } from 'lucide-react';

export function Cabecera({ titulo, icono: Icono, subtitulo, children }) {
  return (
    <header className="page-head">
      <div className="page-title">
        {Icono && (
          <span className="page-icon" aria-hidden="true">
            <Icono size={24} />
          </span>
        )}
        <div>
          <h1>{titulo}</h1>
          {subtitulo && <p className="muted">{subtitulo}</p>}
        </div>
      </div>
      <div className="row">{children}</div>
    </header>
  );
}

export function Estado({ cargando, error }) {
  if (error)
    return (
      <p className="alerta error" role="alert">
        <CircleAlert size={18} /> {error}
      </p>
    );
  if (cargando)
    return (
      <p className="muted cargando">
        <LoaderCircle size={18} className="girar" /> Cargando…
      </p>
    );
  return null;
}

export function Badge({ children, tipo = 'neutral', icono: Icono }) {
  return (
    <span className={`badge ${tipo}`}>
      {Icono && <Icono size={13} aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Botón con ícono opcional. variante: primary | danger | ghost | (vacío = secundario). */
export function Boton({ children, icono: Icono, variante = '', small, ...props }) {
  return (
    <button className={`btn ${variante} ${small ? 'small' : ''}`} {...props}>
      {Icono && <Icono size={small ? 15 : 18} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Modal({ titulo, onClose, children }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{titulo}</h2>
          <button className="btn icono" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Tarjeta de estadística con ícono y color. */
export function Stat({ icono: Icono, valor, texto, color = 'verde' }) {
  return (
    <div className={`card stat stat-${color}`}>
      <span className="stat-icon" aria-hidden="true">
        <Icono size={24} />
      </span>
      <div>
        <span className="stat-valor">{valor}</span>
        <span className="stat-texto">{texto}</span>
      </div>
    </div>
  );
}

export function Vacio({ icono: Icono, texto }) {
  return (
    <div className="vacio">
      {Icono && <Icono size={36} aria-hidden="true" />}
      <p>{texto}</p>
    </div>
  );
}
