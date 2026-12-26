import { Trazo } from "./Menu";

const pct = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0);

// Lo que queda para gastar como número principal, y cómo se repartió lo que entró.
export function ResumenPeriodo({ C, f, disponible, ingresos, gastos, invertido, sobrante, mesAnterior, cantidad, periodo }) {
  const base = ingresos + sobrante;
  const partes = [
    { nombre: "Ingresos", valor: ingresos, color: C.green },
    { nombre: "Gastos", valor: gastos, color: C.red, detalle: `${base > 0 ? `${pct(gastos, base)}% · ` : ""}${cantidad} ${cantidad === 1 ? "movimiento" : "movimientos"}` },
    { nombre: "Invertido", valor: invertido, color: C.purple, detalle: base > 0 && invertido ? `${pct(invertido, base)}%` : "" },
  ];
  const escala = Math.max(base, gastos + Math.max(invertido, 0), 1);
  return (
    <section className="tarjeta" style={{ padding: "20px 22px", marginBottom: 14 }}>
      <div style={{ fontSize: 13, color: C.t2 }}>{disponible >= 0 ? "Disponible" : "Te pasaste"} · {periodo}</div>
      <div className="numero" style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-.03em", lineHeight: 1.25, color: disponible >= 0 ? C.t : C.red }}>{f(disponible)}</div>
      <div style={{ fontSize: 12.5, color: C.t2, lineHeight: 1.5 }}>
        {base <= 0 ? "Todavía no hay ingresos cargados en este período." : disponible >= 0 ? `Te queda el ${pct(disponible, base)}% de lo que tenías.` : "Gastaste e invertiste más de lo que tenías."}
        {sobrante > 0 && <> Incluye <b className="numero" style={{ color: C.t }}>{f(sobrante)}</b> que te sobraron de {mesAnterior}.</>}
      </div>
      <div aria-hidden="true" style={{ display: "flex", gap: 2, height: 10, borderRadius: 6, overflow: "hidden", background: C.bg4, marginTop: 16 }}>
        <div style={{ width: `${(Math.max(gastos, 0) / escala) * 100}%`, background: C.red }} />
        <div style={{ width: `${(Math.max(invertido, 0) / escala) * 100}%`, background: C.purple }} />
      </div>
      <div className="cifras">
        {partes.map((p) => (
          <div key={p.nombre}>
            <span className="cifra-nombre"><span style={{ width: 8, height: 8, borderRadius: 3, background: p.color }} />{p.nombre}{p.detalle && <span style={{ color: C.t3, fontSize: 11.5 }}>{p.detalle}</span>}</span>
            <div className="numero" style={{ fontSize: 17, fontWeight: 600, color: C.t }}>{f(p.valor)}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

// Una fila por categoría; las subcategorías se abren al tocarla.
export function CategoriasPlegables({ C, Ic, f, categorias, total }) {
  if (!categorias.length) return <div style={{ fontSize: 13, color: C.t3, textAlign: "center", padding: "20px 0" }}>Sin gastos en este período.</div>;
  return categorias.map((c) => (
    <details key={c.id} className="categoria">
      <summary>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 30, height: 30, borderRadius: 9, background: c.color + "22", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Ic id={c.icon} size={14} color={c.color} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 13 }}>
              <span className="una-linea" style={{ flex: 1, fontWeight: 500, color: C.t }}>{c.label}</span>
              <span className="numero" style={{ fontWeight: 600, color: C.t }}>{f(c.total)}</span>
              <span className="numero" style={{ width: 32, textAlign: "right", fontSize: 12, color: C.t3 }}>{pct(c.total, total)}%</span>
            </div>
            <div style={{ height: 4, borderRadius: 4, background: C.bg4, overflow: "hidden", marginTop: 6 }}><div style={{ height: "100%", borderRadius: 4, background: c.color, width: `${Math.min(pct(c.total, total), 100)}%` }} /></div>
          </div>
          <span className="flecha"><Trazo id="abajo" size={14} /></span>
        </div>
      </summary>
      <div style={{ padding: "2px 32px 8px 48px" }}>
        {c.subs.map((s) => (
          <div key={s.id} style={{ display: "flex", gap: 8, padding: "5px 0", fontSize: 12.5, color: C.t2 }}>
            <span className="una-linea" style={{ flex: 1 }}>{s.label}</span>
            <span className="numero" style={{ color: C.t }}>{f(s.val)}</span>
            <span className="numero" style={{ width: 32, textAlign: "right", fontSize: 12, color: C.t3 }}>{pct(s.val, c.total)}%</span>
          </div>
        ))}
      </div>
    </details>
  ));
}
