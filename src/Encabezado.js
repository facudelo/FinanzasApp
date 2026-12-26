import { useEffect, useRef } from "react";
import Menu, { Trazo } from "./Menu";

export const MESES_LARGOS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

export const GRUPOS = [
  { id: "inicio", label: "Inicio", icon: "home", tabs: ["dashboard"] },
  { id: "movimientos", label: "Movimientos", icon: "zap", tabs: ["gastos", "ingresos"] },
  { id: "inversiones", label: "Inversiones", icon: "trend", tabs: ["inversiones"] },
  { id: "reportes", label: "Reportes", icon: "activity", tabs: ["reporte", "cuotas", "gráficos", "inflación", "dólar"] },
  { id: "ajustes", label: "Ajustes", icon: "tool", tabs: ["categorías", "presupuesto", "medios", "tipos", "copia", "ayuda"] },
];
const NOMBRES = {
  gastos: "Gastos", ingresos: "Ingresos", reporte: "Resumen", cuotas: "Cuotas", gráficos: "Gráficos", inflación: "Inflación", dólar: "Dólar",
  categorías: "Categorías", presupuesto: "Presupuesto", medios: "Medios de pago", tipos: "Tipos de ingreso", copia: "Copia de seguridad", ayuda: "Ayuda",
};

const Globo = ({ n, C }) => (n > 0 ? <span style={{ background: C.red, color: "#fff", borderRadius: 9, fontSize: 10, padding: "0 5px", lineHeight: "16px", fontWeight: 600 }}>{n}</span> : null);

function Fecha({ mes, anio, anios, onMes, onAnio }) {
  return <>
    <select aria-label="Mes" className="fecha" value={mes} onChange={(e) => onMes(+e.target.value)} style={{ width: `calc(${MESES_LARGOS[mes].length}ch + 10px)` }}>
      {MESES_LARGOS.map((m, i) => <option key={m} value={i}>{m}</option>)}
    </select>
    <select aria-label="Año" className="fecha" value={anio} onChange={(e) => onAnio(+e.target.value)} style={{ width: "calc(4ch + 10px)" }}>
      {anios.map((a) => <option key={a}>{a}</option>)}
    </select>
  </>;
}

export default function Encabezado({ C, Ic, logo, tab, irA, vista, onVista, periodo, anios, moneda, onMoneda, dolar, dolarManual, dolarAbierto, onDolar, oculto, onOcultar, excedidos, acciones, onNuevo }) {
  const activo = GRUPOS.find((g) => g.tabs.includes(tab));
  const solapas = useRef(null);
  useEffect(() => {
    const barra = solapas.current, boton = barra?.querySelector(".activo");
    if (boton) barra.scrollLeft = boton.offsetLeft - barra.offsetLeft - (barra.clientWidth - boton.offsetWidth) / 2;
  }, [tab]);
  const { mes, anio, mesFin, anioFin, setMes, setAnio, setMesFin, setAnioFin } = periodo;
  const mover = (n) => {
    if (vista === "year") return setAnio(anio + n);
    const m = anio * 12 + mes + n;
    setAnio(Math.floor(m / 12)); setMes(m % 12);
  };
  const enlace = (g, clase) => (
    <button key={g.id} type="button" className={`${clase} ${g === activo ? "activo" : ""}`} aria-current={g === activo ? "page" : undefined} onClick={() => irA(g.tabs[0])}>
      <Ic id={g.icon} size={clase === "nav-celu" ? 19 : 15} /><span>{g.label}</span>{g.id === "ajustes" && <Globo n={excedidos} C={C} />}
    </button>
  );

  return <>
    <header translate="no" style={{ background: C.bg2, borderBottom: `1px solid ${C.bd}` }}>
      <div className="ancho" style={{ display: "flex", alignItems: "center", gap: 8, height: 54 }}>
        <img src={logo} alt="" width={28} height={28} style={{ borderRadius: 8 }} />
        <span className="marca">FinanzasApp</span>
        <nav className="solo-compu" aria-label="Principal" style={{ display: "flex", gap: 2, marginLeft: 14, alignSelf: "stretch" }}>{GRUPOS.map((g) => enlace(g, "nav-compu"))}</nav>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" className="boton-suave" aria-expanded={dolarAbierto} title="Ver cotizaciones y elegir el valor del dólar" onClick={onDolar}>
            <span>Dólar <b style={{ color: dolarManual ? C.amber : C.t }}>${dolar.toLocaleString("es-AR")}</b></span><Trazo id="abajo" size={13} />
          </button>
          <button type="button" className="boton-suave" aria-label={oculto ? "Mostrar montos" : "Ocultar montos"} title={oculto ? "Mostrar montos" : "Ocultar montos"} onClick={onOcultar} style={oculto ? { color: C.amber } : undefined}><Trazo id={oculto ? "ojoTachado" : "ojo"} /></button>
          <Menu C={C} titulo="Más opciones" alerta={excedidos} items={[{ label: "Ajustes", clase: "solo-celu", onClick: () => irA("categorías") }, ...acciones]} />
          <button type="button" className="boton-nuevo solo-compu" onClick={onNuevo}><Trazo id="mas" size={15} />Cargar</button>
        </div>
      </div>

      <div className="ancho barra-periodo">
        <div className="periodo">
          <div className="segmento solo-compu">
            {[["month", "Mes"], ["range", "Rango"], ["year", "Año"]].map(([v, l]) => <button key={v} type="button" aria-pressed={vista === v} className={vista === v ? "activo" : ""} onClick={() => onVista(v)}>{l}</button>)}
          </div>
          <select className="segmento vista solo-celu" aria-label="Período" value={vista} onChange={(e) => onVista(e.target.value)}>
            <option value="month">Mes</option><option value="range">Rango</option><option value="year">Año</option>
          </select>
          <div className="mes">
            {vista !== "range" && <button type="button" aria-label="Anterior" onClick={() => mover(-1)}><Trazo id="izquierda" /></button>}
            {vista === "year"
              ? <select aria-label="Año" className="fecha" value={anio} onChange={(e) => setAnio(+e.target.value)} style={{ width: "calc(4ch + 10px)" }}>{anios.map((a) => <option key={a}>{a}</option>)}</select>
              : <Fecha mes={mes} anio={anio} anios={anios} onMes={setMes} onAnio={setAnio} />}
            {vista === "range" && <><span style={{ color: C.t3 }}>a</span><Fecha mes={mesFin} anio={anioFin} anios={anios} onMes={setMesFin} onAnio={setAnioFin} /></>}
            {vista !== "range" && <button type="button" aria-label="Siguiente" onClick={() => mover(1)}><Trazo id="derecha" /></button>}
          </div>
          <div className="segmento">
            {["ARS", "USD"].map((m) => <button key={m} type="button" aria-pressed={moneda === m} className={moneda === m ? "activo" : ""} onClick={() => onMoneda(m)}>{m}</button>)}
          </div>
        </div>
        {activo?.tabs.length > 1 && <nav ref={solapas} className="subsolapas" aria-label={activo.label}>
          {activo.tabs.map((t) => <button key={t} type="button" className={t === tab ? "activo" : ""} aria-current={t === tab ? "page" : undefined} onClick={() => irA(t)}>{NOMBRES[t]}{t === "presupuesto" && <Globo n={excedidos} C={C} />}</button>)}
        </nav>}
      </div>
    </header>

    <nav className="barra-celu solo-celu" aria-label="Principal" translate="no">
      {GRUPOS.slice(0, 2).map((g) => enlace(g, "nav-celu"))}
      <button type="button" className="mas-celu" aria-label="Cargar gasto o ingreso" onClick={onNuevo}><Trazo id="mas" size={24} /></button>
      {GRUPOS.slice(2, 4).map((g) => enlace(g, "nav-celu"))}
    </nav>
  </>;
}

export const estilosBase = (C) => `
:root{color-scheme:${C.oscuro ? "dark" : "light"}}
button,select,input{font-family:inherit}
button:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible,[role=button]:focus-visible{outline:2px solid ${C.blue};outline-offset:2px}
.ancho{max-width:1280px;margin:0 auto;padding-left:20px;padding-right:20px}
.contenido{padding-top:20px;padding-bottom:48px}
.marca{font-weight:700;font-size:15px;letter-spacing:-.01em}
.boton-suave{position:relative;display:inline-flex;align-items:center;gap:5px;height:34px;padding:0 10px;background:${C.bg3};border:1px solid ${C.bd};border-radius:9px;color:${C.t2};font-size:12.5px;cursor:pointer;white-space:nowrap}
.boton-suave:hover,.item-menu:hover{background:${C.bg4};color:${C.t}}
.item-menu{display:block;width:100%;text-align:left;padding:9px 11px;border:none;border-radius:7px;background:none;color:${C.t};font-size:13px;cursor:pointer}
.boton-nuevo{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;background:${C.boton};color:#fff;border:none;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer}
.nav-compu{display:flex;align-items:center;gap:6px;padding:0 11px;background:none;border:none;border-bottom:2px solid transparent;border-top:2px solid transparent;color:${C.t2};font-size:13px;cursor:pointer;white-space:nowrap}
.nav-compu:hover{color:${C.t}}.nav-compu.activo{color:${C.t};font-weight:600;border-bottom-color:${C.blue}}
.barra-periodo{display:flex;flex-wrap:wrap-reverse;align-items:center;justify-content:space-between;gap:8px 16px;padding-bottom:9px}
.periodo{display:flex;align-items:center;gap:8px;order:2;margin-left:auto}
.segmento{display:flex;background:${C.bg3};border:1px solid ${C.bd};border-radius:9px;padding:2px;height:34px}
.segmento button{border:none;background:none;color:${C.t2};font-size:12px;padding:0 10px;border-radius:7px;cursor:pointer}
.segmento button.activo{background:${C.oscuro ? C.bg4 : C.bg2};color:${C.t};font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.15)}
.segmento.vista{color:${C.t};font-size:12.5px;padding:0 4px;outline-offset:2px}
.mes{display:flex;align-items:center;background:${C.bg3};border:1px solid ${C.bd};border-radius:9px;height:34px;padding:0 2px}
.mes button{display:flex;align-items:center;justify-content:center;width:30px;height:30px;border:none;background:none;color:${C.t2};cursor:pointer;border-radius:7px}
.mes button:hover{background:${C.bg4};color:${C.t}}
.fecha{appearance:none;-webkit-appearance:none;background:transparent;border:none;color:${C.t};font-weight:600;font-size:13px;text-align:center;text-align-last:center;cursor:pointer;height:30px;padding:0}
.fecha option,.vista option{background:${C.bg3};color:${C.t};font-weight:400}
.subsolapas{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;order:1;min-width:0}
.subsolapas::-webkit-scrollbar{display:none}
.subsolapas button{display:flex;align-items:center;gap:5px;border:none;background:none;color:${C.t2};font-size:13px;padding:7px 11px;border-radius:8px;cursor:pointer;white-space:nowrap}
.subsolapas button:hover{color:${C.t}}.subsolapas button.activo{background:${C.blue}22;color:${C.t};font-weight:600}
.tarjeta{background:${C.bg2};border:1px solid ${C.bd};border-radius:14px}
.titulo-tarjeta{font-size:13px;font-weight:600;color:${C.t}}
.filtros{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.numero{font-variant-numeric:tabular-nums}
.fila-gasto{display:grid;grid-template-columns:minmax(0,1fr) 170px 76px 130px 68px;gap:12px;align-items:center;padding:10px 16px;border-top:1px solid ${C.bd}}
.fila-gasto.editable{cursor:pointer}.fila-gasto.editable:hover{background:${C.bg3}}
.una-linea{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.accion{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border:none;background:none;border-radius:8px;color:${C.t3};cursor:pointer}
.accion:hover{background:${C.bg4};color:${C.t}}
details.categoria>summary{list-style:none;cursor:pointer;border-radius:10px;padding:8px}
details.categoria>summary::-webkit-details-marker{display:none}
details.categoria>summary:hover{background:${C.bg3}}
details.categoria .flecha{transition:transform .15s;color:${C.t3};display:flex}details.categoria[open] .flecha{transform:rotate(180deg)}
.cifras{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:16px}
.cifra-nombre{display:flex;align-items:center;gap:7px;font-size:12.5px;color:${C.t2}}
.barra-celu{position:fixed;left:0;right:0;bottom:0;z-index:90;display:grid;grid-template-columns:repeat(5,1fr);align-items:center;background:${C.bg2};border-top:1px solid ${C.bd2};padding:5px 4px calc(5px + env(safe-area-inset-bottom))}
.nav-celu{display:flex;flex-direction:column;align-items:center;gap:3px;border:none;background:none;color:${C.t3};font-size:10.5px;padding:6px 0;cursor:pointer}
.nav-celu.activo{color:${C.blue};font-weight:600}
.mas-celu{justify-self:center;display:flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:50%;border:none;background:${C.boton};color:#fff;cursor:pointer}
@media(min-width:1001px){.solo-celu{display:none!important}}
@media(max-width:1000px){
.solo-compu{display:none!important}
.ancho{padding-left:14px;padding-right:14px}
.contenido{padding-top:14px;padding-bottom:104px}
.barra-periodo{flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:8px}
.grafico text{font-size:14px}
.filtros{display:grid;grid-template-columns:1fr 1fr}.filtros>*{width:100%!important;min-width:0}.filtros>:first-child{grid-column:1/-1}
.periodo{order:1;margin:0;justify-content:space-between;flex-wrap:wrap}.subsolapas{order:2;margin:0 -14px;padding:0 14px}
.fila-gasto{grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:11px 14px}
.cifras{grid-template-columns:1fr;gap:9px}.cifras>div{display:flex;justify-content:space-between;align-items:baseline}
}
@media(max-width:385px){.periodo{gap:5px}.segmento button{padding:0 7px}.mes button{width:25px}.segmento.vista{padding:0}}`;
