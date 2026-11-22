export function Cabecera({ titulo, children }) {
  return (
    <header className="page-head">
      <h1>{titulo}</h1>
      <div className="row">{children}</div>
    </header>
  );
}

export function Estado({ cargando, error }) {
  if (error) return <p className="error">{error}</p>;
  if (cargando) return <p className="muted">Cargando…</p>;
  return null;
}

export function Badge({ children, tipo = 'neutral' }) {
  return <span className={`badge ${tipo}`}>{children}</span>;
}

export function Modal({ titulo, onClose, children }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{titulo}</h2>
          <button className="btn ghost" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
