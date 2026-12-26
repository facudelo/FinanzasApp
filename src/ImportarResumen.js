import { useState } from "react";
import { leerLineasPdf } from "./leerPdf";
import { parsearResumen, sugerirCategoria, descripcionGasto, marcarRepetidos, marcarRecurrentes, pagosDeTarjeta, duplicadosImportados, claveComercio, faltaCategoria, resumenesImportados } from "./resumenTarjeta";

const MARCAS = { visa: "Visa", mastercard: "Mastercard" };
const plata = (n, moneda = "ARS") => `${moneda === "USD" ? "USD " : "$"}${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaCorta = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");

// Dólar oficial del día de cierre; si no se consigue, usa el actual de la app.
async function buscarTC(fecha, tcActual) {
  try {
    const r = await fetch(`https://api.argentinadatos.com/v1/cotizaciones/dolares/oficial/${fecha.replace(/-/g, "/")}`);
    const j = await r.json();
    if (r.ok && j.venta > 0) return j.venta;
  } catch {}
  return tcActual;
}

export default function ImportarResumen({ gastos, cats, tc, C, inp, sel, Btn, Modal, onGuardar, onDeshacer, onBorrar, onClose }) {
  const [resumenes, setResumenes] = useState([]);
  const [filas, setFilas] = useState([]);
  const [errores, setErrores] = useState([]);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [soloRevisar, setSoloRevisar] = useState(false);
  const [aDeshacer, setADeshacer] = useState(null);
  const [borrando, setBorrando] = useState(false);
  const [aBorrar, setABorrar] = useState(null);

  // Recalcula lo que depende del tipo de cambio y vuelve a buscar repetidos.
  const recalcular = (lista, rs, existentes = gastos) => {
    const armadas = lista.map((f) => {
      const r = rs.find((x) => x.id === f.resumenId);
      return { ...f, tc: r.tc, montoARS: Math.round((f.moneda === "USD" ? f.monto * r.tc : f.monto) * 100) / 100 };
    });
    const dudosa = (f) => f.repetido || !!f.recurrente;
    return marcarRecurrentes(marcarRepetidos(armadas, existentes), existentes).map((f, i) => ({
      ...f, incluir: dudosa(f) !== dudosa(lista[i]) ? !dudosa(f) : lista[i].incluir,
    }));
  };

  const cargar = async (archivos) => {
    setLeyendo(true);
    const rs = [...resumenes], nuevas = [], errs = [];
    for (const archivo of archivos) {
      try {
        const r = parsearResumen(await leerLineasPdf(archivo));
        const id = `${r.marca}-${r.vencimiento}-${r.controles.map((c) => c.esperado).join("-")}`;
        if (rs.some((x) => x.id === id)) { errs.push(`${archivo.name}: es el mismo resumen que otro ya cargado.`); continue; }
        const enUSD = r.movimientos.some((m) => m.moneda === "USD");
        rs.push({ ...r, id, archivo: archivo.name, enUSD, tc: enUSD ? await buscarTC(r.cierre || r.vencimiento, tc) : tc });
        r.movimientos.forEach((m, i) => nuevas.push({
          ...m, ...sugerirCategoria(m, gastos, cats), id: `${id}-${i}`, resumenId: id, medio: r.marca,
          vencimiento: r.vencimiento, descripcion: descripcionGasto(m, r.vencimiento), incluir: true, repetido: false,
        }));
      } catch (e) {
        errs.push(`${archivo.name}: ${e.message}`);
      }
    }
    rs.sort((a, b) => (a.vencimiento < b.vencimiento ? -1 : 1));
    setResumenes(rs);
    setFilas(recalcular([...filas, ...nuevas], rs));
    setErrores(errs);
    setLeyendo(false);
  };

  const cambiarTC = (id, valor) => {
    const rs = resumenes.map((r) => (r.id === id ? { ...r, tc: parseFloat(valor) || 0 } : r));
    setResumenes(rs);
    setFilas((fs) => recalcular(fs, rs));
  };

  const quitar = (id) => {
    setResumenes((rs) => rs.filter((r) => r.id !== id));
    setFilas((fs) => fs.filter((f) => f.resumenId !== id));
  };

  // La categoría elegida se aplica a todas las compras del mismo comercio, o a todos los cargos.
  const cambiarCategoria = (fila, cat, sub) => {
    const clave = claveComercio(fila.desc);
    setFilas((fs) => fs.map((f) => (f.id === fila.id || (f.tipo === fila.tipo && (f.tipo === "cargo" || (clave.length >= 3 && claveComercio(f.desc) === clave))) ? { ...f, cat, sub } : f)));
  };

  const elegidas = filas.filter((f) => f.incluir);
  const total = elegidas.reduce((s, f) => s + f.montoARS, 0);
  const sinTC = elegidas.some((f) => f.moneda === "USD" && !(f.tc > 0));
  const falta = (f) => faltaCategoria(f, cats);
  const aRevisar = filas.filter((f) => f.incluir && falta(f)).length;
  const repetidas = filas.filter((f) => f.repetido).length;
  const recurrentes = filas.filter((f) => f.recurrente).length;
  const visibles = soloRevisar && aRevisar ? filas.filter((f) => f.incluir && falta(f)) : filas;

  const guardar = async () => {
    setGuardando(true);
    const ok = await onGuardar(elegidas);
    if (!ok) setGuardando(false);
  };

  const importados = resumenesImportados(gastos);
  const duplicados = duplicadosImportados(gastos);

  const borrarDuplicado = async (id) => {
    setBorrando(true);
    if (await onBorrar(id)) setFilas((fs) => recalcular(fs, resumenes, gastos.filter((g) => g.id !== id)));
    setBorrando(false);
    setABorrar(null);
  };
  const botonBorrar = (g) => (aBorrar === g.id
    ? <span>
        <button disabled={borrando} onClick={() => borrarDuplicado(g.id)} style={{ ...enlace(C.red), fontWeight: 600 }}>{borrando ? "Borrando..." : "Sí, borrar ese gasto"}</button>
        <button disabled={borrando} onClick={() => setABorrar(null)} style={enlace(C.t3)}>Cancelar</button>
      </span>
    : <button disabled={borrando || guardando} onClick={() => setABorrar(g.id)} style={enlace(C.red)}>Borrar ese gasto</button>);
  const nombre = (g) => `“${g.descripcion || g.sub_label || "Sin descripción"}” (${g.fecha}, ${plata(Number(g.monto))})`;

  const deshacer = async (grupo) => {
    setBorrando(true);
    if (await onDeshacer(grupo)) setFilas((fs) => recalcular(fs, resumenes, gastos.filter((g) => g.cuota_grupo !== grupo)));
    setBorrando(false);
    setADeshacer(null);
  };
  const enlace = (color) => ({ background: "none", border: "none", color, cursor: "pointer", fontSize: 12, padding: "3px 6px" });

  const chip = (color) => ({ fontSize: 10, color, background: color + "18", borderRadius: 4, padding: "1px 5px", whiteSpace: "nowrap" });
  const chico = { ...sel, padding: "3px 6px", fontSize: 11, minWidth: 0, flex: "1 1 110px" };

  return (
    <Modal title="💳 Importar resumen de tarjeta (PDF)" onClose={onClose} wide>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ background: C.bg3, borderRadius: 8, padding: "10px 14px", fontSize: 12, color: C.t2, lineHeight: 1.6 }}>
          Resúmenes <b>Visa y Mastercard de ICBC</b>. Podés elegir varios a la vez. El PDF se lee en tu dispositivo y no se sube a ningún lado.
          Cada gasto queda en el mes en que <b>vence el resumen</b>, y las cuotas, de a una por mes.
        </div>
        <input type="file" accept="application/pdf,.pdf" multiple disabled={leyendo || guardando} aria-label="Elegir resúmenes en PDF"
          onChange={(e) => { const a = [...e.target.files]; e.target.value = ""; if (a.length) cargar(a); }} style={{ fontSize: 12, color: C.t2, width: "100%" }} />
        {leyendo && <div style={{ textAlign: "center", padding: "12px 0", color: C.t3, fontSize: 13 }}>Leyendo resúmenes...</div>}
        {errores.map((e, i) => <div key={i} style={{ background: C.red + "18", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: C.red }}>{e}</div>)}

        {resumenes.map((r) => (
          <div key={r.id} style={{ border: `1px solid ${r.controlOk ? C.green + "44" : C.amber + "66"}`, borderRadius: 8, padding: "9px 12px", fontSize: 12, color: C.t2 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <b style={{ color: C.t }}>{MARCAS[r.marca]}</b>
              <span>vence {fechaCorta(r.vencimiento)}</span>
              <span style={chip(r.controlOk ? C.green : C.amber)}>{r.controlOk ? "✓ coincide con los totales" : "⚠ no coincide: revisalo antes de importar"}</span>
              {r.enUSD && <label style={{ display: "flex", alignItems: "center", gap: 5 }}>Dólar $
                <input type="number" value={r.tc || ""} onChange={(e) => cambiarTC(r.id, e.target.value)} style={{ ...inp, width: 90, padding: "3px 6px", fontSize: 12 }} /></label>}
              <button onClick={() => quitar(r.id)} style={{ marginLeft: "auto", background: "none", border: "none", color: C.t3, cursor: "pointer", fontSize: 11 }}>Quitar</button>
            </div>
            {!r.controlOk && r.controles.filter((c) => Math.abs(c.esperado - c.leido) >= 0.015).map((c, i) => (
              <div key={i} style={{ color: C.amber, marginTop: 4, fontSize: 11 }}>{c.nombre}: el resumen dice {plata(c.esperado, c.moneda)} y leí {plata(c.leido, c.moneda)}</div>
            ))}
            {pagosDeTarjeta(gastos, r.marca, r.vencimiento, filas.filter((f) => f.resumenId === r.id).reduce((s, f) => s + f.montoARS, 0)).map((g) => (
              <div key={g.id} style={{ color: C.amber, marginTop: 6, lineHeight: 1.5 }}>
                ⚠ {nombre(g)} parece el pago de esta tarjeta. Si importás el resumen y lo dejás, se cuenta dos veces. {botonBorrar(g)}
              </div>
            ))}
          </div>
        ))}

        {filas.length > 0 && <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", fontSize: 12, color: C.t2 }}>
            <span>{filas.length} movimientos</span>
            {repetidas > 0 && <span style={{ color: C.amber }}>{repetidas} ya cargados (desmarcados)</span>}
            {recurrentes > 0 && <span style={{ color: C.amber }}>{recurrentes} {recurrentes === 1 ? "parece un gasto recurrente" : "parecen gastos recurrentes"} (sin marcar)</span>}
            {aRevisar > 0 && <label style={{ display: "flex", gap: 5, alignItems: "center", cursor: "pointer", color: C.purple }}>
              <input type="checkbox" checked={soloRevisar} onChange={(e) => setSoloRevisar(e.target.checked)} />Ver solo los {aRevisar} sin categorizar</label>}
          </div>
          <div style={{ maxHeight: 360, overflowY: "auto", border: `1px solid ${C.bd}`, borderRadius: 8 }}>
            {visibles.map((f) => {
              const cat = cats.find((c) => c.id === f.cat);
              return (
                <div key={f.id} style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "8px 12px", borderBottom: `1px solid ${C.bd}`, alignItems: "center", opacity: f.incluir ? 1 : 0.55 }}>
                  <input type="checkbox" aria-label={`Importar ${f.desc}`} checked={f.incluir} onChange={(e) => setFilas((fs) => fs.map((x) => (x.id === f.id ? { ...x, incluir: e.target.checked } : x)))} style={{ accentColor: C.green }} />
                  <div style={{ flex: "3 1 170px", minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: C.t, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.desc}</div>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 2, fontSize: 10, color: C.t3 }}>
                      <span>{f.fecha ? fechaCorta(f.fecha) : "Cargo del resumen"}</span>
                      {f.cuota && <span style={chip(C.purple)}>cuota {f.cuota.num}/{f.cuota.total}</span>}
                      {f.repetido && <span style={chip(C.amber)}>ya cargado</span>}
                      {f.recurrente && <span style={{ ...chip(C.amber), whiteSpace: "normal" }}>parece tu recurrente {nombre(f.recurrente)}</span>}
                      {falta(f) && <span style={chip(C.purple)}>{f.cat ? "elegí la subcategoría" : "sin categorizar"}</span>}
                    </div>
                  </div>
                  <div style={{ flex: "1 1 95px", textAlign: "right", fontSize: 12, fontWeight: 600, color: f.montoARS < 0 ? C.green : C.t }}>
                    {plata(f.montoARS)}
                    {f.moneda === "USD" && <div style={{ fontSize: 10, fontWeight: 400, color: C.t3 }}>{plata(f.monto, "USD")}</div>}
                  </div>
                  <div style={{ display: "flex", gap: 5, flex: "2 1 230px", minWidth: 0 }}>
                    <select aria-label="Categoría" style={chico} value={f.cat} onChange={(e) => { const its = cats.find((c) => c.id === e.target.value)?.items || []; cambiarCategoria(f, e.target.value, its.length === 1 ? its[0].id : ""); }}>
                      <option value="" disabled>Categoría...</option>
                      {cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    <select aria-label="Subcategoría" style={chico} value={f.sub} onChange={(e) => cambiarCategoria(f, f.cat, e.target.value)}>
                      <option value="" disabled>Subcategoría...</option>
                      {(cat?.items || []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
          {sinTC && <div style={{ fontSize: 12, color: C.red }}>Completá el valor del dólar para importar los consumos en USD.</div>}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: 12, color: C.t2 }}>{elegidas.length} seleccionados · <b style={{ color: C.t }}>{plata(total)}</b></span>
            <Btn primary onClick={guardar} disabled={guardando || leyendo || !elegidas.length || sinTC || aRevisar > 0}>{guardando ? "Guardando..." : aRevisar > 0 ? `Falta categorizar ${aRevisar}` : `Importar ${elegidas.length} gastos`}</Btn>
          </div>
        </>}

        {duplicados.length > 0 && <div style={{ border: `1px solid ${C.amber}66`, borderRadius: 8, padding: "10px 12px", fontSize: 12, color: C.t2, lineHeight: 1.6 }}>
          <b style={{ color: C.amber }}>⚠ Posibles gastos contados dos veces ({duplicados.length})</b>
          {duplicados.map(({ gasto, tipo, resumen }) => (
            <div key={gasto.id} style={{ marginTop: 6 }}>
              {nombre(gasto)}: {tipo === "pago" ? "parece el pago total" : "es un recurrente que parece venir también en el resumen"} de {MARCAS[resumen.medio] || resumen.medio} que vence {fechaCorta(resumen.vencimiento)}. {botonBorrar(gasto)}
            </div>
          ))}
        </div>}

        {importados.length > 0 && <details style={{ borderTop: `1px solid ${C.bd}`, paddingTop: 12, fontSize: 12, color: C.t2 }} open={!filas.length}>
          <summary style={{ cursor: "pointer", color: C.t, fontWeight: 500 }}>Resúmenes importados ({importados.length})</summary>
          <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 8 }}>
            {importados.map((r) => (
              <div key={r.grupo} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "7px 0", borderBottom: `1px solid ${C.bd}` }}>
                <span style={{ flex: "1 1 200px" }}><b style={{ color: C.t }}>{MARCAS[r.medio] || r.medio}</b> · vence {fechaCorta(r.vencimiento)} · {r.cantidad} gastos · {plata(r.total)}</span>
                {aDeshacer === r.grupo
                  ? <span>
                      <button disabled={borrando} onClick={() => deshacer(r.grupo)} style={{ ...enlace(C.red), fontWeight: 600 }}>{borrando ? "Borrando..." : `Sí, borrar ${r.cantidad} gastos`}</button>
                      <button disabled={borrando} onClick={() => setADeshacer(null)} style={enlace(C.t3)}>Cancelar</button>
                    </span>
                  : <button disabled={borrando || guardando} onClick={() => setADeshacer(r.grupo)} style={enlace(C.red)}>↩ Deshacer</button>}
              </div>
            ))}
          </div>
        </details>}
      </div>
    </Modal>
  );
}
