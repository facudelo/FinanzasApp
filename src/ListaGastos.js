import { Trazo } from "./Menu";

// "NETFLIX.COM (compra 15/11/26)" → nombre y dato de la compra por separado.
export function separarDescripcion(desc) {
  const m = (desc || "").match(/^(.*?)\s*\((compra|resumen) (\d\d\/\d\d\/\d\d)\)$/);
  return m ? { nombre: m[1], origen: m[2] === "compra" ? `compra del ${m[3]}` : "cargo del resumen" } : { nombre: desc || "", origen: "" };
}

const orden = (fecha) => (fecha || "").split("/").reverse().map((p) => p.padStart(2, "0")).join("");
export const masNuevosPrimero = (a, b) => orden(b.fecha).localeCompare(orden(a.fecha));

export default function ListaGastos({ C, Ic, grupos, medios, monto, total, editable, onEditar, onBorrar }) {
  const etiqueta = { fontSize: 11, color: C.purple, background: C.purple + "1C", borderRadius: 5, padding: "1px 6px", whiteSpace: "nowrap", flexShrink: 0 };
  return grupos.map(({ cat, items }) => (
    <section key={cat.id} className="tarjeta" style={{ marginBottom: 12, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 16px" }}>
        <span style={{ width: 30, height: 30, borderRadius: 9, background: cat.color + "22", display: "flex", alignItems: "center", justifyContent: "center" }}><Ic id={cat.icon} size={14} color={cat.color} /></span>
        <h3 style={{ fontSize: 14, fontWeight: 600, flex: 1 }}>{cat.label} <span style={{ fontWeight: 400, fontSize: 12, color: C.t3 }}>{items.length}</span></h3>
        <b className="numero" style={{ fontSize: 14 }}>{total(items.reduce((s, g) => s + Number(g.monto), 0))}</b>
      </div>
      {[...items].sort(masNuevosPrimero).map((g) => {
        const medio = medios.find((m) => m.id === (g.medio_pago || "efectivo"));
        const { nombre, origen } = separarDescripcion(g.descripcion);
        const sub = g.sub_label || g.sub || "";
        const titulo = (g.cuota_total ? nombre.replace(/\s+\d{1,2}\/\d{1,2}$/, "") : nombre) || sub || "Sin descripción";
        const [dia, mes, anio] = (g.fecha || "").split("/");
        const fecha = !mes ? "" : editable ? `${dia}/${mes}` : `${dia}/${mes}/${anio.slice(-2)}`;
        const detalle = [titulo.toLowerCase() !== sub.toLowerCase() && sub, origen].filter(Boolean).join(" · ");
        const abrir = editable ? { role: "button", tabIndex: 0, "aria-label": `Editar ${titulo}`, onClick: () => onEditar(g), onKeyDown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) onEditar(g); } } : {};
        return (
          <div key={g.id} className={`fila-gasto ${editable ? "editable" : ""}`} {...abrir}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span className="una-linea" title={titulo} style={{ fontSize: 13.5, color: C.t }}>{titulo}</span>
                {g.cuota_total && <span style={etiqueta}>cuota {g.cuota_num}/{g.cuota_total}</span>}
                {g.recurrente_id && <span style={{ ...etiqueta, color: C.blue, background: C.blue + "1C" }}>recurrente</span>}
              </div>
              {detalle && <div className="una-linea solo-compu" style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>{detalle}</div>}
              <div className="una-linea solo-celu" style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>{[fecha, medio?.label, detalle].filter(Boolean).join(" · ")}</div>
            </div>
            <span className="una-linea solo-compu" style={{ fontSize: 12.5, color: C.t2 }}>{medio && <><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: medio.color, marginRight: 7 }} />{medio.label}</>}</span>
            <span className="numero solo-compu" style={{ fontSize: 12.5, color: C.t2 }}>{fecha}</span>
            <span className="numero" style={{ textAlign: "right", fontWeight: 600, fontSize: 13.5, whiteSpace: "nowrap", color: Number(g.monto) < 0 ? C.green : C.t }}>{monto(g)}</span>
            <span className="solo-compu" style={{ display: "flex", justifyContent: "flex-end" }}>
              {editable && <>
                <button type="button" className="accion" title="Editar" aria-label={`Editar ${titulo}`} onClick={(e) => { e.stopPropagation(); onEditar(g); }}><Trazo id="editar" size={15} /></button>
                <button type="button" className="accion" title="Eliminar" aria-label={`Eliminar ${titulo}`} onClick={(e) => { e.stopPropagation(); onBorrar(g); }}><Trazo id="borrar" size={15} /></button>
              </>}
            </span>
          </div>
        );
      })}
    </section>
  ));
}
