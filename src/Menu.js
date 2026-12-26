import { useEffect, useRef, useState } from "react";

const TRAZOS = {
  puntos: <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>,
  izquierda: <polyline points="15 18 9 12 15 6" />,
  derecha: <polyline points="9 18 15 12 9 6" />,
  abajo: <polyline points="6 9 12 15 18 9" />,
  mas: <><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>,
  editar: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z" /></>,
  borrar: <><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" /><path d="M10 11v6M14 11v6M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" /></>,
  ojo: <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>,
  ojoTachado: <><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" /><line x1="1" y1="1" x2="23" y2="23" /></>,
};

export function Trazo({ id, size = 16 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>{TRAZOS[id]}</svg>;
}

// Botón que abre una lista de acciones. Se cierra al elegir, al tocar afuera o con Escape.
export default function Menu({ C, etiqueta, titulo, items, alerta }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e) => { if (e.key === "Escape" || (e.type === "pointerdown" && !ref.current?.contains(e.target))) setAbierto(false); };
    document.addEventListener("pointerdown", cerrar);
    document.addEventListener("keydown", cerrar);
    return () => { document.removeEventListener("pointerdown", cerrar); document.removeEventListener("keydown", cerrar); };
  }, [abierto]);

  return (
    <div ref={ref} style={{ position: "relative", flexShrink: 0 }}>
      <button type="button" className="boton-suave" aria-label={titulo} title={titulo} aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        {etiqueta && <span>{etiqueta}</span>}<Trazo id={etiqueta ? "abajo" : "puntos"} size={etiqueta ? 13 : 17} />
        {alerta > 0 && <span className="solo-celu" style={{ position: "absolute", top: -5, right: -5, background: C.red, color: "#fff", borderRadius: 9, fontSize: 10, padding: "0 5px", lineHeight: "16px" }}>{alerta}</span>}
      </button>
      {abierto && <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", minWidth: 210, background: C.bg2, border: `1px solid ${C.bd2}`, borderRadius: 11, padding: 5, zIndex: 95, boxShadow: "0 12px 34px rgba(0,0,0,.28)" }}>
        {items.map((it) => (
          <button key={it.label} type="button" role="menuitem" className={`item-menu ${it.clase || ""}`} style={it.peligro ? { color: C.red } : undefined} onClick={() => { setAbierto(false); it.onClick(); }}>{it.label}</button>
        ))}
      </div>}
    </div>
  );
}
