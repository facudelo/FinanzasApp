import { useMemo } from "react";
import { proyectarCuotas } from "./resumenTarjeta";

export default function CuotasFuturas({ gastos, medios, meses, C, formato }) {
  const futuras = useMemo(() => proyectarCuotas(gastos), [gastos]);
  const total = futuras.reduce((s, m) => s + m.total, 0);
  const maximo = Math.max(...futuras.map((m) => m.total), 1);
  const caja = { background: C.bg2, border: `1px solid ${C.bd}`, borderRadius: 12, padding: "14px 18px", marginBottom: 12 };

  return (
    <>
      <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>💳 Cuotas futuras</div>
      <div style={{ fontSize: 12, color: C.t3, marginBottom: 16, lineHeight: 1.6 }}>
        Lo que ya tenés comprometido. Las cuotas proyectadas son un cálculo y no se guardan como gastos: cuando importás el resumen, se reemplazan por las reales.
      </div>
      {!futuras.length && <div style={{ ...caja, textAlign: "center", color: C.t3, fontSize: 12 }}>No hay cuotas pendientes. Importá tu último resumen de tarjeta para verlas acá.</div>}
      {futuras.length > 0 && <div style={caja}>
        <div style={{ fontSize: 11, color: C.t3 }}>Total comprometido</div>
        <div style={{ fontSize: 22, fontWeight: 700, color: C.purple }}>{formato(total)}</div>
        <div style={{ fontSize: 11, color: C.t3 }}>Terminás de pagar en {meses[futuras[futuras.length - 1].mes]} {futuras[futuras.length - 1].anio}</div>
      </div>}
      {futuras.map((m, i) => (
        <details key={`${m.anio}-${m.mes}`} open={i === 0} style={caja}>
          <summary style={{ cursor: "pointer", fontSize: 13, color: C.t }}>
            <b>{meses[m.mes]} {m.anio}</b> · {m.items.length} cuota{m.items.length !== 1 ? "s" : ""}
            <b style={{ float: "right" }}>{formato(m.total)}</b>
          </summary>
          <div style={{ height: 4, borderRadius: 4, background: C.bg4, margin: "10px 0", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${Math.max(0, m.total / maximo) * 100}%`, background: C.purple }} />
          </div>
          {m.items.map((it, j) => (
            <div key={j} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${C.bd}`, fontSize: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: C.t, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.desc}</div>
                <div style={{ fontSize: 10, color: C.t3 }}>cuota {it.num}/{it.total} · {medios.find((x) => x.id === it.medio)?.label || it.medio} · {it.cargada ? "ya cargada" : "proyectada"}</div>
              </div>
              <span style={{ fontWeight: 600, color: C.t }}>{formato(it.monto)}</span>
            </div>
          ))}
        </details>
      ))}
    </>
  );
}
